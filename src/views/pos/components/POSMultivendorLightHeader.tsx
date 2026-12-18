import React, { useRef, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { 
  Barcode, 
  Search, 
  User, 
  Receipt, 
  ChevronDown, 
  X, 
  ClipboardList,
  Wallet,
  Calculator,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { Product } from '../../../types/erp.types';
import { useAuthStore } from '../../../store/useAuthStore';
import { TenantDropdownPopover } from '../../../components/layout/TenantDropdownPopover';
import { SellerAccordionSelector } from './SellerAccordionSelector';

export interface VendorOption {
  id: string;
  nombre: string;
  corto: string;
  rol?: string;
  pendingComandasCount?: number;
}

export interface POSMultivendorLightHeaderProps {
  vendedores: VendorOption[];
  selectedVendorId?: string;
  vendedorSeleccionadoId?: string;
  onSelectVendor?: (id: string) => void;
  onSelectVendedor?: (id: string) => void;
  pendingCountBySellerId?: Record<string, number>;
  barcodeInput: string;
  onBarcodeChange: (val: string) => void;
  onBarcodeSubmit: () => void;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  clienteSeleccionado?: any;
  onOpenClientModal: () => void;
  comandasPendientesCount?: number;
  onOpenComandasQueue?: () => void;
  isModoCajero?: boolean;
  onToggleModoCajero?: () => void;
  onOpenManualProduct?: () => void;
  onOpenCashControl?: () => void;
  onNavigateCaja?: () => void;
  onClearFilters?: () => void;
  onClearCart?: () => void;
  cartCount?: number;
  suggestions?: Product[];
  onSelectSuggestion?: (product: Product) => void;
  stockMap?: Record<string, number>;
  externalSearchInputRef?: React.RefObject<HTMLInputElement>;
}

export const POSMultivendorLightHeader: React.FC<POSMultivendorLightHeaderProps> = ({
  vendedores,
  selectedVendorId,
  vendedorSeleccionadoId,
  onSelectVendor,
  onSelectVendedor,
  pendingCountBySellerId,
  barcodeInput,
  onBarcodeChange,
  onBarcodeSubmit,
  searchQuery,
  onSearchChange,
  clienteSeleccionado,
  onOpenClientModal,
  comandasPendientesCount = 0,
  onOpenComandasQueue,
  isModoCajero = false,
  onToggleModoCajero,
  onOpenManualProduct,
  onOpenCashControl,
  onNavigateCaja,
  onClearFilters,
  onClearCart,
  cartCount = 0,
  suggestions = [],
  onSelectSuggestion,
  stockMap,
  externalSearchInputRef,
}) => {
  const activeVendorId = selectedVendorId ?? vendedorSeleccionadoId ?? vendedores[0]?.id ?? '';
  const handleSelectVendor = onSelectVendor ?? onSelectVendedor ?? (() => {});

  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const internalSearchInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = externalSearchInputRef || internalSearchInputRef;
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const [isTenantMenuOpen, setIsTenantMenuOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [moreMenuPos, setMoreMenuPos] = useState<{ left: number; top: number } | null>(null);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [dropdownRect, setDropdownRect] = useState<{ left: number; top: number; width: number } | null>(null);

  const activeTenant = useAuthStore((s) => s.activeTenant);
  const isFerreteria =
    activeTenant?.id === 'tenant-03' ||
    activeTenant?.razonSocial?.toLowerCase().includes('josase') ||
    activeTenant?.razonSocial?.toLowerCase().includes('ferreter');
  const tenantRazonSocial =
    activeTenant?.razonSocial || activeTenant?.nombre || 'La Pezcadería';

  // Auto-foco inicial en el buscador al montar el POS (TASK-066-22 / CH-KEY-03)
  useEffect(() => {
    if (!isModoCajero && searchInputRef.current) {
      searchInputRef.current.focus();
      setIsSearchFocused(true);
    }
  }, [isModoCajero, searchInputRef]);

  // Resetear índice resaltado al cambiar sugerencias
  useEffect(() => {
    setHighlightedIndex(0);
  }, [searchQuery, suggestions.length]);

  const showAutocomplete = isSearchFocused && searchQuery.trim().length > 0 && suggestions.length > 0;

  // Calcular coordenadas del portal para evitar recorte por overflow-hidden del header
  useEffect(() => {
    if (!showAutocomplete || !searchInputRef.current) return;
    const updatePosition = () => {
      if (!searchInputRef.current) return;
      const rect = searchInputRef.current.getBoundingClientRect();
      setDropdownRect({
        left: rect.left,
        top: rect.bottom + 4,
        width: Math.max(rect.width, 320),
      });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [showAutocomplete, searchInputRef]);

  // Escuchar atajos globales de teclado F8 (Búsqueda) y F9 (Caja Única)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F8') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [searchInputRef]);

  // Posicionamiento y cierre limpio para menú portal "Más" (sin transform inline)
  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const updateMorePos = () => {
      if (!moreButtonRef.current) return;
      const rect = moreButtonRef.current.getBoundingClientRect();
      const menuWidth = 224;
      const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const left = Math.max(8, Math.min(rect.right - menuWidth, viewportW - menuWidth - 8));
      setMoreMenuPos({ left, top: rect.bottom + 6 });
    };
    updateMorePos();
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        moreButtonRef.current?.contains(target) ||
        moreMenuRef.current?.contains(target)
      ) {
        return;
      }
      setIsMoreMenuOpen(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMoreMenuOpen(false);
      }
    };
    window.addEventListener('resize', updateMorePos);
    window.addEventListener('scroll', updateMorePos, true);
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('resize', updateMorePos);
      window.removeEventListener('scroll', updateMorePos, true);
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isMoreMenuOpen]);

  const handleBarcodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onBarcodeSubmit();
    }
  };

  const handlePickSuggestion = (product: Product) => {
    const price = product.precio_venta_pos || (product as any).precioVenta || (product as any).precio || 0;
    if (!price || price <= 0) return;
    onSelectSuggestion?.(product);
    setHighlightedIndex(0);
    searchInputRef.current?.focus();
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && suggestions.length > 0) {
      e.preventDefault();
      setIsSearchFocused(true);
      setHighlightedIndex((prev) => (prev + 1) % suggestions.length);
      return;
    }
    if (e.key === 'ArrowUp' && suggestions.length > 0) {
      e.preventDefault();
      setIsSearchFocused(true);
      setHighlightedIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
      return;
    }
    if (e.key === 'Enter' && showAutocomplete && onSelectSuggestion) {
      e.preventDefault();
      const chosen = suggestions[highlightedIndex] || suggestions[0];
      if (chosen) {
        handlePickSuggestion(chosen);
      }
      return;
    }
    if (e.key === 'Escape' && showAutocomplete) {
      e.stopPropagation();
      setIsSearchFocused(false);
    }
  };

  return (
    <header 
      data-testid="pos-multivendor-light-header"
      className="min-h-14 h-auto sm:min-h-16 py-1.5 sm:py-0 px-2 sm:px-3 bg-slate-900 text-white flex flex-wrap lg:flex-nowrap items-center justify-between gap-1.5 sm:gap-2 shadow-md shrink-0 select-none z-20 border-b border-slate-800 w-full min-w-0"
    >
      {/* SECCIÓN 1: Identidad Corporativa y Selector Acordeón de Asesor Mostrador */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
        <div className="relative shrink-0 min-w-0">
          <button
            type="button"
            data-testid="pos-header-tenant-selector"
            onClick={() => setIsTenantMenuOpen((prev) => !prev)}
            className="flex items-center gap-1.5 pr-1.5 sm:pr-2 border-r border-slate-700/60 shrink-0 min-w-0 text-left cursor-pointer hover:bg-white/10 rounded-lg p-1 transition-colors"
            title="Clic para conmutar empresa"
            aria-expanded={isTenantMenuOpen}
          >
            <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center font-black text-white text-sm shadow-inner shrink-0">
              {isFerreteria ? '🔧' : '🐟'}
            </div>
            <div className="hidden lg:block leading-tight min-w-0 lg:max-w-[220px] xl:max-w-none">
              <span 
                data-testid="pos-header-tenant-name"
                className="text-[11px] font-black uppercase tracking-wider text-slate-100 block truncate whitespace-nowrap"
                title={tenantRazonSocial}
              >
                {tenantRazonSocial}
              </span>
              <span className="text-[9px] font-semibold text-slate-400 hidden 2xl:block truncate">
                {isFerreteria ? 'Terminal Ferretería ▾' : 'Terminal Mostrador ▾'}
              </span>
            </div>
          </button>

          {/* Menú Popover Flotante Ergonómico */}
          <TenantDropdownPopover
            isOpen={isTenantMenuOpen}
            onClose={() => setIsTenantMenuOpen(false)}
          />
        </div>

        {/* Selector Acordeón Compacto de Vendedor */}
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 hidden 2xl:inline shrink-0">
            Asesor:
          </span>
          <SellerAccordionSelector
            sellers={vendedores}
            selectedSellerId={activeVendorId}
            onSelectSeller={handleSelectVendor}
            pendingCountBySellerId={pendingCountBySellerId}
          />
        </div>
      </div>

      {/* SECCIÓN 2: Inputs Operativos — Pistola de Código de Barras & Buscador de Productos (SPEC-066 / TASK-066-04) */}
      <div className="flex-1 flex items-center gap-2 min-w-0 mx-1 sm:mx-2">
        {/* Input Código de Barras (Pistola Escáner) */}
        <div className="relative w-[160px] min-w-[160px] sm:w-[172px] shrink-0">
          <Barcode className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={15} />
          <input
            ref={barcodeInputRef}
            type="text"
            id="pos-light-barcode-input"
            data-testid="pos-light-barcode-input"
            value={barcodeInput}
            onChange={(e) => onBarcodeChange(e.target.value)}
            onKeyDown={handleBarcodeKeyDown}
            placeholder="Código barras..."
            className="w-full min-h-[38px] sm:min-h-[42px] pl-8 pr-2 py-1.5 rounded-lg bg-white text-slate-900 text-xs sm:text-sm font-mono placeholder-slate-400 border border-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:border-slate-400 shadow-xs"
          />
        </div>

        {/* Input Buscador de Productos (flex-1 min-w-[220px] sin truncamiento en 1280px/1440px) */}
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={15} />
          <input
            ref={searchInputRef}
            type="text"
            id="pos-light-product-search-input"
            data-testid="pos-light-product-search-input"
            value={searchQuery}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setIsSearchFocused(false)}
            onChange={(e) => {
              setIsSearchFocused(true);
              onSearchChange(e.target.value);
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder="Buscar productos (F8)..."
            aria-autocomplete="list"
            aria-expanded={showAutocomplete}
            className="w-full min-h-[38px] sm:min-h-[42px] pl-8 pr-7 py-1.5 rounded-lg bg-white text-slate-900 text-xs sm:text-sm font-medium placeholder-slate-400 border border-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:border-slate-400 shadow-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 rounded-full cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* SECCIÓN 3: Selector de Cliente y Acciones Rápidas (Preservación estricta sin recortes) */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 relative z-10">
        {/* Selector de Cliente Rápido */}
        <button
          type="button"
          id="btn-header-seleccionar-cliente"
          data-testid="btn-header-seleccionar-cliente"
          onClick={onOpenClientModal}
          className="min-h-[44px] px-2 sm:px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold border border-slate-700/80 flex items-center gap-1.5 cursor-pointer transition-all shadow-xs active:scale-95 shrink-0"
          title="Seleccionar o cambiar cliente asignado"
        >
          <User size={15} className="text-slate-300 shrink-0" />
          <span
            data-testid="pos-header-client-badge"
            className="max-w-[120px] xl:max-w-[160px] truncate font-bold text-left"
          >
            {clienteSeleccionado ? (clienteSeleccionado.nombre || clienteSeleccionado.razonSocial || clienteSeleccionado.razonSocialONombre) : 'CONSUMIDOR FINAL'}
          </span>
          <ChevronDown size={13} className="text-slate-300 shrink-0" />
        </button>

        {/* Acceso a Comandas en Espera (Caja Central) */}
        {onOpenComandasQueue && (
          <button
            type="button"
            id="btn-open-comandas-drawer"
            data-testid="btn-open-comandas-drawer"
            onClick={onOpenComandasQueue}
            className="relative min-h-[44px] px-2 sm:px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold border border-slate-700/80 flex items-center gap-1.5 cursor-pointer transition-all shadow-xs active:scale-95 shrink-0"
            title="Ver cola central de comandas y preventas"
          >
            <ClipboardList size={16} className="text-slate-300 shrink-0" />
            <span className="hidden lg:inline">Comandas</span>
            {comandasPendientesCount > 0 && (
              <span className="bg-amber-400 text-slate-950 text-[10px] font-black px-1.5 py-0.2 rounded-full shadow-xs">
                {comandasPendientesCount}
              </span>
            )}
          </button>
        )}

        {/* Toggle Modo Cajero Único (F9) */}
        {onToggleModoCajero && (
          <button
            type="button"
            id="btn-toggle-modo-cajero"
            data-testid="btn-toggle-modo-cajero"
            onClick={onToggleModoCajero}
            className={`min-h-[44px] px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all shadow-xs active:scale-95 shrink-0 ${
              isModoCajero
                ? 'bg-amber-400 text-slate-950 font-black shadow-md'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80'
            }`}
            title="Alternar entre modo Mostrador (Preventa F6) y Caja Única (Cobro F9)"
          >
            <Receipt size={15} className="shrink-0" />
            <span className="hidden xl:inline">{isModoCajero ? 'Caja Única' : 'Mostrador'}</span>
            <kbd className="px-1 py-0.2 text-[9px] font-mono bg-black/40 rounded text-slate-200 hidden sm:inline">
              F9
            </kbd>
          </button>
        )}

        {/* Dropdown de Más Acciones (SPEC-043 / M2) */}
        <div data-testid="pos-more-actions-dropdown" className="relative shrink-0">
          <button
            ref={moreButtonRef}
            type="button"
            data-testid="pos-more-actions-trigger"
            aria-haspopup="menu"
            aria-expanded={isMoreMenuOpen}
            onClick={() => setIsMoreMenuOpen((prev) => !prev)}
            className="min-h-[44px] px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold border border-slate-700/80 flex items-center gap-1 cursor-pointer transition-all shadow-xs active:scale-95"
            title="Más Opciones del POS"
          >
            <span className="hidden sm:inline">Más</span>
            <ChevronDown size={13} className={`text-slate-300 transition-transform ${isMoreMenuOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {isMoreMenuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={moreMenuRef}
            role="menu"
            data-testid="pos-more-actions-menu"
            style={{
              position: 'fixed',
              left: moreMenuPos ? `${moreMenuPos.left}px` : '16px',
              top: moreMenuPos ? `${moreMenuPos.top}px` : '68px',
              width: '224px',
              zIndex: 80,
            }}
            className="rounded-xl bg-slate-900 border border-slate-700/80 shadow-2xl p-1.5 text-slate-100 flex flex-col gap-0.5"
          >
            <button
              type="button"
              role="menuitem"
              data-testid="pos-more-action-cash-control"
              onClick={() => {
                setIsMoreMenuOpen(false);
                onOpenCashControl?.();
              }}
              className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-100 hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
            >
              <Calculator size={14} className="text-cyan-400 shrink-0" />
              <span>Abrir / Arqueo de Caja</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid="pos-more-action-go-caja"
              onClick={() => {
                setIsMoreMenuOpen(false);
                onNavigateCaja?.();
              }}
              className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-100 hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
            >
              <Wallet size={14} className="text-emerald-400 shrink-0" />
              <span>Ir a Caja (CAJ)</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid="pos-more-action-clear-filters"
              onClick={() => {
                setIsMoreMenuOpen(false);
                onBarcodeChange('');
                onSearchChange('');
                onClearFilters?.();
              }}
              className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-100 hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw size={14} className="text-amber-400 shrink-0" />
              <span>Limpiar Búsqueda y Filtros</span>
            </button>
            {cartCount > 0 && onClearCart && (
              <button
                type="button"
                role="menuitem"
                data-testid="pos-more-action-clear-cart"
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onClearCart();
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-rose-300 hover:bg-rose-500/15 flex items-center gap-2 cursor-pointer border-t border-slate-800 mt-0.5 pt-2"
              >
                <Trash2 size={14} className="text-rose-400 shrink-0" />
                <span>Vaciar Carrito</span>
              </button>
            )}
          </div>,
          document.body
        )}

      {showAutocomplete &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="pos-search-autocomplete-list"
            role="listbox"
            style={{
              position: 'fixed',
              left: dropdownRect ? `${dropdownRect.left}px` : '16px',
              top: dropdownRect ? `${dropdownRect.top}px` : '68px',
              width: dropdownRect ? `${dropdownRect.width}px` : '340px',
              zIndex: 70,
            }}
            className="max-h-72 overflow-y-auto rounded-xl bg-[#111827] border border-[#1E293B] shadow-2xl p-1.5 text-slate-100"
          >
            {suggestions.map((item, idx) => {
              const name = item.nombre || (item as any).name || 'Producto';
              const sku = item.sku || (item as any).codigo || item.id;
              const price = item.precio_venta_pos || (item as any).precioVenta || (item as any).precio || 0;
              const stockVal = stockMap?.[item.id] ?? stockMap?.[item.sku] ?? null;
              const isZero = !price || price <= 0;
              const isHighlighted = idx === highlightedIndex;

              return (
                <button
                  key={item.id || sku}
                  type="button"
                  role="option"
                  aria-selected={isHighlighted}
                  disabled={isZero}
                  data-testid={`pos-autocomplete-option-${sku}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handlePickSuggestion(item);
                  }}
                  className={`w-full px-3 py-2 rounded-lg text-left flex items-center justify-between gap-2 transition-colors ${
                    isZero
                      ? 'opacity-45 cursor-not-allowed'
                      : isHighlighted
                      ? 'bg-sky-500/20 text-sky-200 border border-sky-500/40 cursor-pointer'
                      : 'hover:bg-[#1E293B] text-slate-100 cursor-pointer'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-bold block truncate">{name}</span>
                    <span className="text-[10px] font-mono text-slate-400">
                      SKU: {sku}
                      {stockVal !== null ? ` · Stock: ${stockVal}` : ''}
                    </span>
                  </div>
                  <span className="text-xs font-mono font-black text-emerald-400 shrink-0 tabular-nums">
                    {isZero ? 'Sin precio' : `$${price.toLocaleString('es-CO')}`}
                  </span>
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </header>
  );
};

