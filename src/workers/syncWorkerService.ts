// src/workers/syncWorkerService.ts
// Servicio de Coordinación de Sincronización en Lotes Off-Thread y Backoff (SPEC-041 / TASK-041-03)

import type { OutboxTransaction } from '../types/deltaSync.schema';

/**
 * Calcula el intervalo de backoff exponencial en milisegundos
 * Secuencia: 1s, 2s, 4s, 8s, 16s, 32s, hasta un máximo de 60s
 */
export function calcularBackoffMs(intentos: number): number {
  if (intentos < 0) return 1000;
  const backoff = 1000 * Math.pow(2, intentos);
  return Math.min(backoff, 60000);
}

export interface BatchTransmissionResult {
  succeeded: OutboxTransaction[];
  dlqFatal: OutboxTransaction[];
  retriable: OutboxTransaction[];
  chunkSizes?: number[];
  rpcBatchCount?: number;
}

export const MAX_OUTBOX_CHUNK_SIZE = 500;
export const MAX_RPC_BATCH_SIZE = 100;

export class SyncWorkerService {
  private worker: Worker | null = null;
  private isProcessing = false;
  private telemetryListeners = new Set<(event: { type: string; payload: any }) => void>();

  constructor() {
    // Inicialización de Worker nativo si existe entorno de navegador
    if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(
          new URL('./syncWorker.worker.ts', import.meta.url),
          { type: 'module' }
        );
        this.worker.onmessage = (event: MessageEvent) => {
          const msg = event.data;
          if (!msg) return;
          if (msg.type === 'SYNC_BATCH_COMPLETE') {
            this.isProcessing = false;
          }
          for (const cb of this.telemetryListeners) {
            cb(msg);
          }
        };
      } catch {
        this.worker = null;
      }
    }
  }

  public onWorkerTelemetry(cb: (event: { type: string; payload: any }) => void): () => void {
    this.telemetryListeners.add(cb);
    return () => {
      this.telemetryListeners.delete(cb);
    };
  }

  public dispatchOffThreadSync(payload: {
    tenantId: string;
    batch?: OutboxTransaction[];
    endpointUrl?: string;
    jwtToken?: string;
    anonKey?: string;
  }): boolean {
    if (!this.worker) return false;
    this.isProcessing = true;
    this.worker.postMessage({
      type: 'SYNC_BATCH_UPSTREAM',
      payload,
    });
    return true;
  }

  /**
   * Divide un array de transacciones en fragmentos homogéneos de tamaño máximo `size` (por defecto 500)
   */
  public chunkTransactions<T>(items: T[], size = 500): T[][] {
    if (!items || items.length === 0) return [];
    const chunks: T[][] = [];
    for (let i = 0; i < items.length; i += size) {
      chunks.push(items.slice(i, i + size));
    }
    return chunks;
  }

  /**
   * Transmite un lote de transacciones a Supabase, clasificando éxitos, errores recuperables y DLQ
   */
  public async transmitBatch(
    batch: OutboxTransaction[],
    transmitterFn: (item: OutboxTransaction) => Promise<any>
  ): Promise<BatchTransmissionResult> {
    const succeeded: OutboxTransaction[] = [];
    const dlqFatal: OutboxTransaction[] = [];
    const retriable: OutboxTransaction[] = [];

    for (const item of batch) {
      try {
        await transmitterFn(item);
        succeeded.push({
          ...item,
          estado: 'SINCRONIZADO',
          sincronizadoEn: new Date().toISOString(),
        });
      } catch (err: any) {
        // Errores HTTP 422 o violaciones irrecuperables de esquema se aíslan en DLQ
        const isFatal =
          err?.status === 422 ||
          err?.code === 'PGRST116' ||
          err?.message?.toLowerCase().includes('schema mismatch') ||
          err?.message?.toLowerCase().includes('unprocessable');

        if (isFatal) {
          dlqFatal.push({
            ...item,
            estado: 'ERROR_FATAL_DATOS',
            ultimoError: err?.message || 'Error fatal de datos / 422',
          });
        } else {
          retriable.push({
            ...item,
            estado: 'ERROR_REINTENTO',
            intentos: item.intentos + 1,
            proximoReintentoEn: new Date(
              Date.now() + calcularBackoffMs(item.intentos)
            ).toISOString(),
            ultimoError: err?.message || 'Fallo de red transitorio',
          });
        }
      }
    }

    return {
      succeeded,
      dlqFatal,
      retriable,
    };
  }

  /**
   * T-053-17: Agrupa transacciones por entidadId preservando causalidad FIFO estricta
   * y construye olas disjuntas (ninguna entidad se ejecuta en paralelo consigo misma).
   */
  public buildCausalWaves(items: OutboxTransaction[]): OutboxTransaction[][] {
    const perEntity = new Map<string, OutboxTransaction[]>();
    let maxDepth = 0;

    for (let i = 0; i < items.length; i++) {
      const tx = items[i];
      const key = tx.entidadId || tx.id;
      let queue = perEntity.get(key);
      if (!queue) {
        queue = [];
        perEntity.set(key, queue);
      }
      queue.push(tx);
      if (queue.length > maxDepth) maxDepth = queue.length;
    }

    const waves: OutboxTransaction[][] = [];
    for (let depth = 0; depth < maxDepth; depth++) {
      const wave: OutboxTransaction[] = [];
      for (const queue of perEntity.values()) {
        if (depth < queue.length) {
          wave.push(queue[depth]);
        }
      }
      if (wave.length > 0) waves.push(wave);
    }
    return waves;
  }

  /**
   * T-053-17: Pipelining concurrente acotado:
   * - Fragmenta colas grandes en chunks de <= 500 registros (ej. 1750 -> [500, 500, 500, 250])
   * - Respeta causalidad FIFO por entidadId (olas secuenciales por entidad)
   * - Limita cada llamada RPC a bulk_sync_outbox a un máximo de 100 transacciones
   */
  public async transmitCausalPipelined(
    items: OutboxTransaction[],
    bulkTransmitterFn: (batch: OutboxTransaction[]) => Promise<any>,
    options: { concurrency?: number; chunkSize?: number; rpcBatchSize?: number } = {}
  ): Promise<BatchTransmissionResult> {
    const chunkSize = Math.min(options.chunkSize ?? MAX_OUTBOX_CHUNK_SIZE, MAX_OUTBOX_CHUNK_SIZE);
    const rpcBatchSize = Math.min(options.rpcBatchSize ?? MAX_RPC_BATCH_SIZE, MAX_RPC_BATCH_SIZE);
    const concurrency = Math.max(1, Math.min(options.concurrency ?? 4, 8));

    const chunks = this.chunkTransactions(items, chunkSize);
    const chunkSizes = chunks.map((c) => c.length);
    const succeeded: OutboxTransaction[] = [];
    const dlqFatal: OutboxTransaction[] = [];
    const retriable: OutboxTransaction[] = [];
    let rpcBatchCount = 0;

    for (const chunk of chunks) {
      const waves = this.buildCausalWaves(chunk);

      for (const wave of waves) {
        const rpcBatches = this.chunkTransactions(wave, rpcBatchSize);

        for (let i = 0; i < rpcBatches.length; i += concurrency) {
          const slice = rpcBatches.slice(i, i + concurrency);
          await Promise.all(
            slice.map(async (batch) => {
              rpcBatchCount += 1;
              try {
                await bulkTransmitterFn(batch);
                const nowIso = new Date().toISOString();
                for (const item of batch) {
                  succeeded.push({
                    ...item,
                    estado: 'SINCRONIZADO',
                    sincronizadoEn: nowIso,
                  });
                }
              } catch (err: any) {
                const isFatal =
                  err?.status === 422 ||
                  err?.code === 'PGRST116' ||
                  err?.message?.toLowerCase().includes('schema mismatch') ||
                  err?.message?.toLowerCase().includes('unprocessable');

                for (const item of batch) {
                  if (isFatal) {
                    dlqFatal.push({
                      ...item,
                      estado: 'ERROR_FATAL_DATOS',
                      ultimoError: err?.message || 'Error fatal de datos / 422',
                    });
                  } else {
                    retriable.push({
                      ...item,
                      estado: 'ERROR_REINTENTO',
                      intentos: item.intentos + 1,
                      proximoReintentoEn: new Date(
                        Date.now() + calcularBackoffMs(item.intentos)
                      ).toISOString(),
                      ultimoError: err?.message || 'Fallo de red transitorio',
                    });
                  }
                }
              }
            })
          );
        }
      }
    }

    return {
      succeeded,
      dlqFatal,
      retriable,
      chunkSizes,
      rpcBatchCount,
    };
  }

  public getIsProcessing(): boolean {
    return this.isProcessing;
  }
}

export const syncWorkerService = new SyncWorkerService();

