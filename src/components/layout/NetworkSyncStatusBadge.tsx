import React, { useState, useEffect, useCallback } from 'react';
import { WifiOff, RefreshCw, Activity } from 'lucide-react';
import { useEventStore } from '../../store/useEventStore';
import { PosDraftService } from '../../services/posDraftService';
import { OutboxSyncService } from '../../services/outboxSyncService';
import { BackgroundSyncWorker } from '../../services/backgroundSyncWorker';
import { useNetworkHeartbeat } from '../../hooks/useNetworkHeartbeat';
import { getSupabaseClient } from '../../lib/supabase';
import Swal from 'sweetalert2';
import { useOutboxSyncStore } from '../../stores/useOutboxSyncStore';

export type NetworkSyncState = 'online' | 'degraded' | 'offline' | 'syncing';

interface NetworkSyncStatusBadgeProps {
  className?: string;
  onSyncTrigger?: () => Promise<void> | void;
}

export const NetworkSyncStatusBadge: React.FC<NetworkSyncStatusBadgeProps> = ({
  className = '',
  onSyncTrigger,
}) => {
  const { status: heartbeatStatus, isOnline: heartbeatOnline, isDegraded: heartbeatDegraded, checkNow } = useNetworkHeartbeat();
  
  const [isOnlineState, setIsOnlineState] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(new Date());
  const [outboxPendingCount, setOutboxPendingCount] = useState<number>(0);
  const dlqTransactions = useOutboxSyncStore((s) => s.dlqTransactions);

  const syncQueue = useEventStore((s) => s.syncQueue);
  const pendingJobs = syncQueue.filter((j) => j.estado === 'PENDIENTE');

  const triggerSync = useCallback(async (userInitiated: boolean = false) => {
    if (!navigator.onLine || !isOnlineState) {
      if (userInitiated) {
        Swal.fire({
          toast: true,
          position: 'top-end',
          icon: 'warning',
          title: 'Sin conexión a Internet',
          text: 'No es posible sincronizar en este momento. Operando en modo local.',
          timer: 2500,
          showConfirmButton: false,
        });
      }
      return;
    }

    setIsSyncing(true);
    try {
      if (onSyncTrigger) {
        await onSyncTrigger();
      } else {
        await BackgroundSyncWorker.syncNow();
        await PosDraftService.fetchRemoteDrafts();
        const supabase = getSupabaseClient();
        if (supabase) {
          await supabase.from('empresas').select('id').limit(1);
        }
      }
      await checkNow();
      const pendientes = await OutboxSyncService.obtenerPendientes();
      setOutboxPendingCount(pendientes.length);
      setLastSyncTime(new Date());

      if (userInitiated) {
        Swal.fire({
          toast: true,
          position: 'top-end',
          icon: 'success',
          title: 'Sincronización Completa',
          text: 'Todos los datos están al día con Supabase Cloud y la cola Outbox procesada.',
          timer: 2000,
          showConfirmButton: false,
        });
      }
    } catch (err) {
      console.warn('[NetworkSyncStatus] Error durante la sincronización:', err);
      if (userInitiated) {
        Swal.fire({
          toast: true,
          position: 'top-end',
          icon: 'info',
          title: 'Sincronización Parcial',
          text: 'Se mantuvo el respaldo local mientras se reconecta el servidor.',
          timer: 2500,
          showConfirmButton: false,
        });
      }
    } finally {
      setIsSyncing(false);
    }
  }, [checkNow, isOnlineState, onSyncTrigger]);

  // Sincronizar con el heartbeat y listeners nativos de red
  useEffect(() => {
    setIsOnlineState(heartbeatOnline);
  }, [heartbeatOnline]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnlineState(true);
      triggerSync(false);
    };
    const handleOffline = () => {
      setIsOnlineState(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [triggerSync]);

  // Monitoreo periódico de ítems pendientes en Outbox v2
  useEffect(() => {
    let isMounted = true;
    const fetchPendingOutbox = async () => {
      try {
        const pendientes = await OutboxSyncService.obtenerPendientes();
        if (isMounted) {
          setOutboxPendingCount(pendientes.length);
        }
      } catch {
        // Fallback resiliente
      }
    };

    fetchPendingOutbox();
    const interval = setInterval(fetchPendingOutbox, 10000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  const totalPendientes = pendingJobs.length + outboxPendingCount;


  const handleBadgeClick = () => {
    const timeFormatted = lastSyncTime
      ? lastSyncTime.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      : 'No registrado';

    Swal.fire({
      title: isOnlineState ? 'Conexión a la Nube Estable' : 'Modo Fuera de Línea Activo',
      html: `
        <div style="text-align: left; font-size: 13px; color: #94a3b8; display: flex; flex-direction: column; gap: 8px;">
          <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 6px;">
            <span>Estado de Red:</span>
            <strong style="color: ${isOnlineState ? '#34d399' : heartbeatDegraded ? '#fbbf24' : '#f59e0b'};">
              ${isOnlineState ? '🟢 En Línea' : heartbeatDegraded ? '🟡 Conexión Inestable' : '🟠 Fuera de Línea'}
            </strong>
          </div>
          <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 6px;">
            <span>Motor de Base de Datos:</span>
            <strong style="color: #38bdf8;">Supabase / PostgreSQL 15</strong>
          </div>
          <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 6px;">
            <span>Transacciones en Espera (Outbox):</span>
            <strong style="color: #f8fafc;">${totalPendientes} pendientes</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span>Última Sincronización:</span>
            <strong style="color: #cbd5e1;">${timeFormatted}</strong>
          </div>
        </div>
      `,
      icon: isOnlineState ? 'info' : 'warning',
      showCancelButton: true,
      confirmButtonText: '🔄 Sincronizar Ahora',
      cancelButtonText: 'Cerrar',
      confirmButtonColor: '#0EA5E9',
    }).then((res) => {
      if (res.isConfirmed) {
        triggerSync(true);
      }
    });
  };

  // Determinar estado actual
  const currentState: NetworkSyncState = !isOnlineState
    ? 'offline'
    : isSyncing
    ? 'syncing'
    : heartbeatDegraded
    ? 'degraded'
    : 'online';

  const isMinimalOnline = currentState === 'online' && dlqTransactions.length === 0;

  const buttonAppearanceClass = isMinimalOnline
    ? 'relative inline-flex items-center justify-center w-8 h-8 rounded-full bg-transparent border border-transparent hover:bg-white/10 transition-colors cursor-pointer select-none active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400'
    : currentState === 'online'
    ? 'relative inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full text-xs font-bold border bg-red-500/15 text-red-300 border-red-500/40 hover:bg-red-500/25 transition-all cursor-pointer select-none active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400'
    : currentState === 'syncing'
    ? 'relative inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full text-xs font-bold border bg-cyan-500/15 text-cyan-300 border-cyan-500/40 hover:bg-cyan-500/25 animate-pulse transition-all cursor-pointer select-none active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400'
    : currentState === 'degraded'
    ? 'relative inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full text-xs font-bold border bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25 transition-all cursor-pointer select-none active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400'
    : 'relative inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full text-xs font-bold border bg-rose-500/20 text-rose-200 border-rose-500/50 hover:bg-rose-500/30 transition-all cursor-pointer select-none active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400';

  return (
    <button
      type="button"
      data-testid="network-sync-indicator"
      onClick={handleBadgeClick}
      className={`${buttonAppearanceClass} ${className}`}
      title={
        currentState === 'online'
          ? 'Conectado · Servidor Supabase sincronizado en tiempo real. Clic para detalles o sincronizar.'
          : currentState === 'syncing'
          ? 'Sincronizando transacciones con Supabase Cloud y Outbox...'
          : currentState === 'degraded'
          ? 'Conexión a Internet inestable o lenta. Operación protegida por Outbox.'
          : 'Sin conexión · Modo Offline activo. Clic para ver cola Outbox.'
      }
      aria-label={
        currentState === 'online'
          ? 'Estado de sincronización: ONLINE (Conectado)'
          : `Estado de sincronización: ${currentState.toUpperCase()}`
      }
    >
      {currentState === 'online' && (
        <span
          data-testid="network-status-dot"
          className="block w-2 h-2 rounded-full bg-emerald-500 shadow-xs shadow-emerald-500/40"
          aria-hidden="true"
        />
      )}

      {currentState === 'syncing' && (
        <>
          <RefreshCw size={14} className="text-cyan-400 animate-spin shrink-0" />
          <span className="font-mono text-[11px] tracking-wide whitespace-nowrap">
            Sincronizando
          </span>
        </>
      )}

      {currentState === 'degraded' && (
        <>
          <Activity size={14} className="text-amber-400 shrink-0" />
          <span className="font-mono text-[11px] tracking-wide whitespace-nowrap">
            Red Lenta{totalPendientes > 0 ? ` (${totalPendientes})` : ''}
          </span>
        </>
      )}

      {currentState === 'offline' && (
        <span
          data-testid="network-offline-pill"
          className="inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <span
            className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0"
            aria-hidden="true"
          />
          <WifiOff size={14} className="text-rose-400 shrink-0" />
          <span className="font-mono text-[11px] tracking-wide">
            Modo Offline{totalPendientes > 0 ? ` (${totalPendientes})` : ''}
          </span>
        </span>
      )}
      {dlqTransactions.length > 0 && (
        <span
          className="ml-1 px-1.5 py-0.5 text-[10px] font-black rounded-full bg-red-500/20 text-red-300 border border-red-500/40"
          title={`${dlqTransactions.length} transacciones en Dead-Letter Queue`}
        >
          DLQ: {dlqTransactions.length}
        </span>
      )}
    </button>
  );
};
