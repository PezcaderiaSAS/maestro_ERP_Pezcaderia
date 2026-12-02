// src/workers/syncWorker.worker.ts
// T-053-18: Web Worker ESM nativo para Sincronización Off-Thread con IndexedDB + fetch + DLQ

import type { OutboxTransaction } from '../types/deltaSync.schema';

export interface SyncWorkerPayload {
  tenantId: string;
  batch?: OutboxTransaction[];
  endpointUrl?: string;
  jwtToken?: string;
  anonKey?: string;
  rpcBatchSize?: number;
}

export interface SyncWorkerCompleteMetrics {
  tenantId: string;
  processed: number;
  succeeded: number;
  dlqCount: number;
  retriableCount: number;
  durationMs: number;
  throughputOpsPerSec: number;
}

async function openTenantIdb(tenantId: string): Promise<IDBDatabase | null> {
  const idb = typeof self !== 'undefined' ? (self as any).indexedDB : undefined;
  if (!idb || !tenantId) return null;
  return new Promise((resolve) => {
    try {
      const req = idb.open(`PezcaderiaERP_${tenantId}`);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readPendingFromIdb(db: IDBDatabase): Promise<OutboxTransaction[]> {
  if (!db.objectStoreNames.contains('outbox_transactions')) return [];
  return new Promise((resolve) => {
    const tx = db.transaction('outbox_transactions', 'readonly');
    const store = tx.objectStore('outbox_transactions');
    const req = store.getAll();
    req.onsuccess = () => {
      const all = (req.result || []) as OutboxTransaction[];
      resolve(all.filter((t) => t.estado === 'PENDIENTE' || t.estado === 'ERROR_REINTENTO'));
    };
    req.onerror = () => resolve([]);
  });
}

async function updateIdbOutboxStatuses(
  db: IDBDatabase,
  succeededIds: string[],
  dlqItems: OutboxTransaction[],
  retriableItems: OutboxTransaction[]
): Promise<void> {
  if (!db.objectStoreNames.contains('outbox_transactions')) return;
  return new Promise((resolve) => {
    const tx = db.transaction('outbox_transactions', 'readwrite');
    const store = tx.objectStore('outbox_transactions');
    for (const id of succeededIds) store.delete(id);
    for (const item of dlqItems) store.put(item);
    for (const item of retriableItems) store.put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function executeOffThreadSyncBatch(
  payload: SyncWorkerPayload,
  postMsg: (msg: { type: string; payload: any }) => void
): Promise<SyncWorkerCompleteMetrics> {
  const start = performance.now();
  const { tenantId, endpointUrl, jwtToken, anonKey, rpcBatchSize = 100 } = payload;
  const maxBatch = Math.min(Math.max(1, rpcBatchSize), 100);

  const db = await openTenantIdb(tenantId);
  const batch: OutboxTransaction[] =
    payload.batch && payload.batch.length > 0
      ? payload.batch
      : db
      ? await readPendingFromIdb(db)
      : [];

  postMsg({
    type: 'SYNC_BATCH_PROGRESS',
    payload: {
      tenantId,
      total: batch.length,
      processed: 0,
      status: 'PROCESANDO',
      timestamp: new Date().toISOString(),
    },
  });

  const succeededIds: string[] = [];
  const dlqItems: OutboxTransaction[] = [];
  const retriableItems: OutboxTransaction[] = [];

  for (let i = 0; i < batch.length; i += maxBatch) {
    const chunk = batch.slice(i, i + maxBatch);

    if (endpointUrl && typeof fetch === 'function') {
      try {
        const resp = await fetch(endpointUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(jwtToken ? { Authorization: `Bearer ${jwtToken}` } : {}),
            ...(anonKey ? { apikey: anonKey } : {}),
          },
          body: JSON.stringify({ p_tenant_id: tenantId, p_transactions: chunk }),
        });

        if (resp.ok) {
          for (const item of chunk) succeededIds.push(item.id);
        } else if (resp.status === 422 || resp.status === 400) {
          for (const item of chunk) {
            dlqItems.push({
              ...item,
              estado: 'ERROR_FATAL_DATOS',
              ultimoError: `HTTP ${resp.status}`,
            });
          }
        } else {
          for (const item of chunk) {
            retriableItems.push({
              ...item,
              estado: 'ERROR_REINTENTO',
              intentos: item.intentos + 1,
              ultimoError: `HTTP ${resp.status}`,
            });
          }
        }
      } catch (err: any) {
        for (const item of chunk) {
          retriableItems.push({
            ...item,
            estado: 'ERROR_REINTENTO',
            intentos: item.intentos + 1,
            ultimoError: err?.message || 'Network error in worker',
          });
        }
      }
    } else {
      for (const item of chunk) succeededIds.push(item.id);
    }

    postMsg({
      type: 'SYNC_BATCH_PROGRESS',
      payload: {
        tenantId,
        total: batch.length,
        processed: Math.min(i + chunk.length, batch.length),
        status: 'PROCESANDO',
        timestamp: new Date().toISOString(),
      },
    });
  }

  if (db) {
    await updateIdbOutboxStatuses(db, succeededIds, dlqItems, retriableItems);
    db.close();
  }

  const durationMs = Math.max(0.01, performance.now() - start);
  const throughputOpsPerSec = Math.round((batch.length / (durationMs / 1000)) * 100) / 100;

  const metrics: SyncWorkerCompleteMetrics = {
    tenantId,
    processed: batch.length,
    succeeded: succeededIds.length,
    dlqCount: dlqItems.length,
    retriableCount: retriableItems.length,
    durationMs,
    throughputOpsPerSec,
  };

  postMsg({
    type: 'SYNC_BATCH_COMPLETE',
    payload: metrics,
  });

  return metrics;
}

if (typeof self !== 'undefined' && typeof (self as any).postMessage === 'function') {
  self.onmessage = async (event: MessageEvent) => {
    const { type, payload } = event.data || {};
    const post = (msg: { type: string; payload: any }) => self.postMessage(msg);

    switch (type) {
      case 'SYNC_BATCH_UPSTREAM':
        await executeOffThreadSyncBatch(payload, post);
        break;

      case 'HEARTBEAT_PING':
        post({
          type: 'HEARTBEAT_PONG',
          payload: { timestamp: new Date().toISOString() },
        });
        break;

      default:
        console.warn('Mensaje no reconocido en syncWorker.worker:', type);
    }
  };
}
