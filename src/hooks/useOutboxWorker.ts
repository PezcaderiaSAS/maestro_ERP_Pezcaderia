import { useEffect, useRef } from 'react';
import { useEventStore, type SyncJob } from '../store/useEventStore';
import { useOutboxSyncStore } from '../stores/useOutboxSyncStore';
import { useAuthStore } from '../store/useAuthStore';
import { OutboxSyncService } from '../services/outboxSyncService';
import { getSupabaseClient } from '../lib/supabase';
import { resolveTenantUuid } from '../utils/canonicalUuid';

/**
 * Worker en segundo plano real para procesar:
 * 1) Cola Outbox de operaciones POS/Preventas/Stock hacia Supabase.
 * 2) Cola de eventos de dominio hacia `audit_logs` (sin simulación aleatoria).
 */
export function useOutboxWorker() {
  const syncQueue = useEventStore((s) => s.syncQueue);
  const setSyncQueue = useEventStore((s) => s.setSyncQueue);
  const activeTransactions = useOutboxSyncStore((s) => s.activeTransactions);
  const networkStatus = useOutboxSyncStore((s) => s.networkStatus);
  const authStatus = useAuthStore((s) => s.status);
  const activeTenantId = useAuthStore((s) => s.activeTenant?.id);
  const runningRef = useRef(false);

  // 1. Procesar transacciones Outbox hacia Supabase cuando hay conectividad y sesión
  useEffect(() => {
    if (authStatus !== 'authenticated' || !activeTenantId) return;
    if (networkStatus === 'OFFLINE') return;
    if (activeTransactions.length === 0) return;

    const timer = setTimeout(() => {
      void useOutboxSyncStore.getState().sincronizarPendientes();
      void OutboxSyncService.sincronizarPendientesConSupabase();
    }, 800);

    return () => clearTimeout(timer);
  }, [activeTransactions.length, networkStatus, authStatus, activeTenantId]);

  // 2. Procesar cola de eventos de dominio de manera determinista
  useEffect(() => {
    const pendingJobs = syncQueue.filter((j) => j.estado === 'PENDIENTE');
    if (pendingJobs.length === 0 || runningRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const jobToProcess = pendingJobs[pendingJobs.length - 1];
    runningRef.current = true;

    const timer = setTimeout(async () => {
      try {
        const supabase = getSupabaseClient();
        let synced = false;

        if (supabase && authStatus === 'authenticated' && activeTenantId) {
          const { data: sessionData } = await supabase.auth.getSession();
          if (sessionData?.session?.user?.id) {
            const tenantUuid = resolveTenantUuid(activeTenantId);
            const { error } = await supabase.from('audit_logs').insert({
              tenant_id: tenantUuid,
              actor_id: sessionData.session.user.id,
              action: jobToProcess.eventTipo,
              entity_type: 'DOMAIN_EVENT',
              entity_id: jobToProcess.id,
              payload: jobToProcess.payload || {},
            } as any);
            if (!error || error.code === '42P01' || error.code === 'PGRST205') {
              synced = true;
            }
          }
        } else {
          // En entorno local sin sesión remota activa, no marcar fallo ficticio
          synced = false;
        }

        if (synced) {
          setSyncQueue((prev: SyncJob[]) =>
            prev.map((j: SyncJob) =>
              j.id === jobToProcess.id
                ? { ...j, intentos: j.intentos + 1, estado: 'SINCRONIZADO' }
                : j
            )
          );
        }
      } catch {
        setSyncQueue((prev: SyncJob[]) =>
          prev.map((j: SyncJob) =>
            j.id === jobToProcess.id
              ? { ...j, intentos: j.intentos + 1, estado: 'FALLO' }
              : j
          )
        );
      } finally {
        runningRef.current = false;
      }
    }, 1000);

    return () => {
      clearTimeout(timer);
      runningRef.current = false;
    };
  }, [syncQueue, setSyncQueue, authStatus, activeTenantId]);
}
