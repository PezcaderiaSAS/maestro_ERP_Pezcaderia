import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';
import { normalizeSearchText } from '../../../services/productSearchService';

export interface SellerAccordionOption {
  id: string;
  nombre: string;
  corto: string;
  rol?: string;
  pendingComandasCount?: number;
}

export interface SellerAccordionSelectorProps {
  sellers: SellerAccordionOption[];
  selectedSellerId: string;
  onSelectSeller: (sellerId: string) => void;
  pendingCountBySellerId?: Record<string, number>;
  disabled?: boolean;
  className?: string;
}

export const SellerAccordionSelector: React.FC<SellerAccordionSelectorProps> = ({
  sellers,
  selectedSellerId,
  onSelectSeller,
  pendingCountBySellerId,
  disabled = false,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [panelRect, setPanelRect] = useState<{ left: number; top: number; width: number } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedSeller = useMemo(() => {
    return sellers.find((s) => s.id === selectedSellerId) || sellers[0] || null;
  }, [sellers, selectedSellerId]);

  const showSearch = sellers.length > 6;

  const filteredSellers = useMemo(() => {
    if (!showSearch || !filterText.trim()) return sellers;
    const query = normalizeSearchText(filterText);
    if (!query) return sellers;
    return sellers.filter((s) => {
      const nombreNorm = normalizeSearchText(s.nombre);
      const cortoNorm = normalizeSearchText(s.corto);
      return nombreNorm.includes(query) || cortoNorm.includes(query);
    });
  }, [sellers, showSearch, filterText]);

  // Calcular coordenadas del portal para evitar recorte por overflow-hidden del header
  useEffect(() => {
    if (!isOpen) return;

    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const panelWidth = Math.max(rect.width, 280);
      const maxLeft = typeof window !== 'undefined' ? Math.max(8, window.innerWidth - panelWidth - 8) : rect.left;
      setPanelRect({
        left: Math.max(8, Math.min(rect.left, maxLeft)),
        top: rect.bottom + 4,
        width: panelWidth,
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen]);

  // Enfoque automático en filtro rápido cuando hay > 6 vendedores
  useEffect(() => {
    if (!isOpen || !showSearch) return undefined;
    const id = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(id);
  }, [isOpen, showSearch]);

  // Cierre por clic fuera y tecla Escape en fase de captura (sin limpiar carrito)
  useEffect(() => {
    if (!isOpen) return;

    const handleMouseDownOutside = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        setIsOpen(false);
        setFilterText('');
      }
    };

    const handleKeyDownCapture = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        setIsOpen(false);
        setFilterText('');
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleMouseDownOutside);
    document.addEventListener('keydown', handleKeyDownCapture, { capture: true });
    return () => {
      document.removeEventListener('mousedown', handleMouseDownOutside);
      document.removeEventListener('keydown', handleKeyDownCapture, { capture: true });
    };
  }, [isOpen]);

  const handleToggle = () => {
    if (disabled) return;
    setIsOpen((prev) => {
      const next = !prev;
      if (!next) setFilterText('');
      return next;
    });
  };

  const handleSelect = (sellerId: string) => {
    onSelectSeller(sellerId);
    setIsOpen(false);
    setFilterText('');
  };

  const displayLabel = selectedSeller?.corto || selectedSeller?.nombre || 'Seleccionar asesor';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid="seller-accordion-trigger"
        disabled={disabled}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        onClick={handleToggle}
        title={selectedSeller ? `Asesor activo: ${selectedSeller.nombre}` : 'Seleccionar asesor'}
        className={`max-w-[200px] min-h-[44px] px-2.5 sm:px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold border border-slate-700/80 flex items-center gap-1.5 cursor-pointer transition-all shadow-xs active:scale-95 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
      >
        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
        <span className="truncate font-bold text-left">{displayLabel}</span>
        <ChevronDown
          size={14}
          className={`text-slate-300 shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panelRef}
            data-testid="seller-accordion-panel"
            role="listbox"
            aria-label="Seleccionar asesor de ventas"
            style={{
              position: 'fixed',
              left: panelRect ? `${panelRect.left}px` : '12px',
              top: panelRect ? `${panelRect.top}px` : '60px',
              width: panelRect ? `${panelRect.width}px` : '280px',
              zIndex: 70,
            }}
            className="max-h-80 opacity-100 transition-all duration-200 ease-out overflow-hidden rounded-xl bg-slate-900 border border-slate-700/90 shadow-2xl text-slate-100 flex flex-col"
          >
            {showSearch && (
              <div className="p-2 border-b border-slate-800 shrink-0">
                <div className="relative">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    data-testid="seller-accordion-search"
                    value={filterText}
                    onChange={(e) => setFilterText(e.target.value)}
                    placeholder="Filtrar vendedor..."
                    className="w-full min-h-[34px] pl-8 pr-2.5 py-1 rounded-lg bg-slate-800 text-slate-100 text-xs placeholder-slate-400 border border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
                  />
                </div>
              </div>
            )}

            <div className="overflow-y-auto p-1.5 space-y-1">
              {filteredSellers.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-slate-400">
                  No se encontraron vendedores coincidentes
                </div>
              ) : (
                filteredSellers.map((seller) => {
                  const isSelected = seller.id === selectedSeller?.id;
                  const pendingCount =
                    pendingCountBySellerId?.[seller.id] ?? seller.pendingComandasCount ?? 0;
                  const showFullName =
                    Boolean(seller.nombre) &&
                    normalizeSearchText(seller.nombre) !== normalizeSearchText(seller.corto);

                  return (
                    <button
                      key={seller.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      id={`btn-vendedor-${seller.id}`}
                      data-testid={`btn-vendedor-${seller.id}`}
                      onClick={() => handleSelect(seller.id)}
                      className={`w-full min-h-[40px] px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-500/20 text-white border border-emerald-500/40'
                          : 'hover:bg-slate-800 text-slate-200 border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isSelected ? 'bg-emerald-400' : 'bg-slate-500'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <span className="text-xs font-bold block truncate">
                            {seller.corto || seller.nombre}
                          </span>
                          {showFullName && (
                            <span className="text-[10px] text-slate-400 block truncate">
                              {seller.nombre}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {pendingCount > 0 && (
                          <span
                            data-testid={`seller-pending-count-${seller.id}`}
                            className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-400/20 text-amber-300 border border-amber-400/40 tabular-nums"
                            title={`${pendingCount} comandas pendientes`}
                          >
                            {pendingCount}
                          </span>
                        )}
                        {isSelected && <Check size={14} className="text-emerald-400 shrink-0" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
