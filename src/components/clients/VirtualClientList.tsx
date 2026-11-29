import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Cliente } from '../../types/erp.types';
import { calculateVirtualGrid } from '../../hooks/useVirtualGrid';
import { Card } from '../ui/Card';

const DEFAULT_ROW_HEIGHT = 108;
const DEFAULT_CONTAINER_HEIGHT = 540;
const MIN_CONTAINER_HEIGHT = 240;
const MAX_CONTAINER_HEIGHT = 720;
const DEFAULT_OVERSCAN = 3;
const DEFAULT_PAGE_SIZE = 30;
const MAX_DOM_CARDS = 30;

function clampHeight(height: number): number {
  return Math.max(MIN_CONTAINER_HEIGHT, Math.min(MAX_CONTAINER_HEIGHT, height));
}

export interface VirtualClientListProps {
  clients: Cliente[];
  selectedClientId: string | null;
  onSelectClient: (cliente: Cliente) => void;
  getClienteDeuda: (clienteId: string) => number;
  resetScrollKey?: string;
  rowHeight?: number;
  containerHeight?: number;
  pageSize?: number;
}

/**
 * Lista virtualizada de clientes (O(1) nodos DOM, <= 30 tarjetas simultáneas)
 * con soporte de paginación rápida en bloques sin dependencias externas.
 */
export const VirtualClientList: React.FC<VirtualClientListProps> = ({
  clients,
  selectedClientId,
  onSelectClient,
  getClienteDeuda,
  resetScrollKey = '',
  rowHeight = DEFAULT_ROW_HEIGHT,
  containerHeight = DEFAULT_CONTAINER_HEIGHT,
  pageSize = DEFAULT_PAGE_SIZE,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const prevSelectedIdRef = useRef<string | null>(null);
  const scrollTopRef = useRef(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [prevResetKey, setPrevResetKey] = useState(resetScrollKey);
  const [measuredHeight, setMeasuredHeight] = useState<number>(() => clampHeight(containerHeight));

  if (prevResetKey !== resetScrollKey) {
    setPrevResetKey(resetScrollKey);
    if (scrollTop !== 0) {
      setScrollTop(0);
    }
  }

  useEffect(() => {
    setMeasuredHeight(clampHeight(containerHeight));
  }, [containerHeight]);

  const hasClients = clients.length > 0;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver((entries) => {
      const observedHeight = entries[0]?.contentRect?.height;
      if (typeof observedHeight === 'number' && observedHeight > 0) {
        setMeasuredHeight(clampHeight(observedHeight));
      }
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasClients]);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, [resetScrollKey]);

  const maxScrollTop = Math.max(0, clients.length * rowHeight - measuredHeight);
  const effectiveScrollTop = Math.min(scrollTop, maxScrollTop);
  scrollTopRef.current = effectiveScrollTop;

  useEffect(() => {
    if (prevSelectedIdRef.current === selectedClientId) return;
    prevSelectedIdRef.current = selectedClientId;

    if (!selectedClientId) return;
    const selectedIndex = clients.findIndex((c) => c.id === selectedClientId);
    if (selectedIndex < 0) return;

    const itemTop = selectedIndex * rowHeight;
    const itemBottom = itemTop + rowHeight;
    const domScrollTop = containerRef.current ? containerRef.current.scrollTop : 0;
    const currentTop = domScrollTop > 0 ? domScrollTop : scrollTopRef.current;

    let nextTop: number | null = null;
    if (itemTop < currentTop) {
      nextTop = Math.max(0, Math.min(maxScrollTop, itemTop));
    } else if (itemBottom > currentTop + measuredHeight) {
      nextTop = Math.max(0, Math.min(maxScrollTop, itemBottom - measuredHeight));
    }

    if (nextTop !== null && nextTop !== currentTop) {
      scrollTopRef.current = nextTop;
      setScrollTop(nextTop);
      if (containerRef.current) {
        containerRef.current.scrollTop = nextTop;
      }
    }
  }, [selectedClientId, clients, rowHeight, measuredHeight, maxScrollTop]);

  const { totalHeight, virtualItems } = useMemo(
    () =>
      calculateVirtualGrid({
        totalItems: clients.length,
        columnsCount: 1,
        rowHeight,
        containerHeight: measuredHeight,
        scrollTop: effectiveScrollTop,
        overscan: DEFAULT_OVERSCAN,
      }),
    [clients.length, rowHeight, measuredHeight, effectiveScrollTop]
  );

  const cappedVirtualItems = useMemo(
    () => virtualItems.slice(0, MAX_DOM_CARDS),
    [virtualItems]
  );

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const nextTop = e.currentTarget.scrollTop;
    scrollTopRef.current = nextTop;
    setScrollTop(nextTop);
  }, []);

  const handleListKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (clients.length === 0) return;
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') {
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      const currentIndex = selectedClientId
        ? clients.findIndex((c) => c.id === selectedClientId)
        : -1;

      let nextIndex = 0;
      if (e.key === 'ArrowDown') {
        nextIndex = currentIndex < 0 ? 0 : Math.min(clients.length - 1, currentIndex + 1);
      } else if (e.key === 'ArrowUp') {
        nextIndex = currentIndex < 0 ? 0 : Math.max(0, currentIndex - 1);
      } else if (e.key === 'End') {
        nextIndex = clients.length - 1;
      }

      const targetClient = clients[nextIndex];
      if (targetClient) {
        onSelectClient(targetClient);
      }
    },
    [clients, selectedClientId, onSelectClient]
  );

  const totalPages = Math.max(1, Math.ceil(clients.length / pageSize));
  const firstVisibleIndex =
    clients.length > 0
      ? Math.min(clients.length - 1, Math.floor(effectiveScrollTop / rowHeight))
      : 0;
  const currentPage = Math.min(totalPages, Math.floor(firstVisibleIndex / pageSize) + 1);
  const rangeStart = (currentPage - 1) * pageSize + 1;
  const rangeEnd = Math.min(clients.length, currentPage * pageSize);

  const jumpToPage = useCallback(
    (targetPage: number) => {
      const clampedPage = Math.max(1, Math.min(totalPages, targetPage));
      const nextTop = Math.min(maxScrollTop, Math.max(0, (clampedPage - 1) * pageSize * rowHeight));
      setScrollTop(nextTop);
      if (containerRef.current) {
        containerRef.current.scrollTop = nextTop;
      }
    },
    [totalPages, maxScrollTop, pageSize, rowHeight]
  );

  if (clients.length === 0) {
    return (
      <Card glass style={{ padding: '24px', textAlign: 'center' }}>
        <span className="text-secondary text-sm">No se encontraron clientes.</span>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-2 w-full min-w-0">
      <div
        ref={containerRef}
        data-testid="virtual-client-list"
        role="listbox"
        aria-label="Lista de clientes"
        aria-activedescendant={selectedClientId ? `client-card-${selectedClientId}` : undefined}
        tabIndex={0}
        onKeyDown={handleListKeyDown}
        onScroll={handleScroll}
        className="relative w-full overflow-y-auto overflow-x-hidden pr-0.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
        style={{ height: 'min(calc(100vh - 300px), 620px)', minHeight: '280px' }}
      >
        <div
          className="relative w-full"
          style={{ height: `${totalHeight}px`, minHeight: '100%' }}
        >
          {cappedVirtualItems.map((vItem) => {
            const c = clients[vItem.index];
            if (!c) return null;

            const deuda = getClienteDeuda(c.id);
            const isSelected = selectedClientId === c.id;

            return (
              <div
                key={c.id}
                className="absolute left-0 right-0 pb-2 box-border"
                style={{
                  top: `${vItem.top}px`,
                  height: `${rowHeight}px`,
                }}
              >
                <Card
                  glass
                  id={`client-card-${c.id}`}
                  data-testid={`client-card-${c.id}`}
                  role="option"
                  aria-selected={isSelected}
                  data-active={isSelected ? 'true' : 'false'}
                  onClick={() => {
                    containerRef.current?.focus({ preventScroll: true });
                    onSelectClient(c);
                  }}
                  className="h-full flex flex-col justify-between gap-1.5 overflow-hidden"
                  style={{
                    padding: '10px 14px',
                    backgroundColor: isSelected ? 'var(--client-card-active-bg, #1E293B)' : 'var(--color-surface)',
                    borderTop: `1px solid ${isSelected ? 'rgba(14, 165, 233, 0.45)' : 'var(--border-strong)'}`,
                    borderRight: `1px solid ${isSelected ? 'rgba(14, 165, 233, 0.45)' : 'var(--border-strong)'}`,
                    borderBottom: `1px solid ${isSelected ? 'rgba(14, 165, 233, 0.45)' : 'var(--border-strong)'}`,
                    borderLeft: isSelected ? '3px solid #0EA5E9' : '1px solid var(--border-strong)',
                    cursor: 'pointer',
                    boxShadow: isSelected ? '0 4px 12px rgba(14, 165, 233, 0.14)' : 'none',
                    opacity: c.activo ? 1 : 0.6,
                  }}
                >
                  <div className="w-full min-w-0">
                    <span
                      data-testid={`client-card-name-${c.id}`}
                      title={c.nombre}
                      className="block font-bold text-sm text-primary line-clamp-2 overflow-hidden text-ellipsis leading-snug"
                    >
                      {c.nombre}
                    </span>
                  </div>
                  <div
                    data-testid={`client-item-footer-${c.id}`}
                    className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-1.5 border-t border-[var(--border-color)]/60 shrink-0 min-w-0"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        data-testid={`client-item-doc-${c.id}`}
                        className="text-xs text-secondary font-mono font-semibold whitespace-nowrap tabular-nums shrink-0"
                      >
                        {c.tipoIdentificacion} {c.identificacion}
                      </span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[var(--primary-light)] text-primary border border-[var(--border-color)] shrink-0">
                        {c.tipoPrecio}
                      </span>
                    </div>
                    <span
                      data-testid={`client-item-debt-${c.id}`}
                      className="text-xs font-bold whitespace-nowrap tabular-nums shrink-0"
                      style={{
                        color: deuda > 0 ? 'var(--error-color)' : 'var(--success-color)',
                      }}
                    >
                      {deuda > 0 ? `Deuda: $${deuda.toLocaleString()}` : 'Sin Deuda'}
                    </span>
                  </div>
                </Card>
              </div>
            );
          })}
        </div>
      </div>

      {clients.length > pageSize && (
        <div
          data-testid="virtual-client-pagination"
          className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[var(--color-surface)] border border-[var(--border-strong)] text-xs text-secondary"
        >
          <span className="truncate font-medium tabular-nums">
            Mostrando {rangeStart}–{rangeEnd} de {clients.length.toLocaleString()}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="btn-clients-prev-page"
              onClick={() => jumpToPage(currentPage - 1)}
              disabled={currentPage <= 1}
              aria-label="Página anterior"
              className="p-1.5 rounded border border-[var(--border-color)] text-primary hover:bg-[var(--primary-light)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="px-1.5 font-semibold text-primary tabular-nums">
              Pág {currentPage}/{totalPages}
            </span>
            <button
              type="button"
              data-testid="btn-clients-next-page"
              onClick={() => jumpToPage(currentPage + 1)}
              disabled={currentPage >= totalPages}
              aria-label="Página siguiente"
              className="p-1.5 rounded border border-[var(--border-color)] text-primary hover:bg-[var(--primary-light)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
