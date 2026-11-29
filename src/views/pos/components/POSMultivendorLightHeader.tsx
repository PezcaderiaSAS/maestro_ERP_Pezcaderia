import React, { useRef, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { 
  Barcode, 
  Search, 
  User, 
  Users, 
  Receipt, 
  ChevronDown, 
  X, 
  Zap, 
  ClipboardList 
} from 'lucide-react';
import type { Cliente, Product } from '../../../types/erp.types';
import { useAuthStore } from '../../../store/useAuthStore';
import { TenantDropdownPopover } from '../../../components/layout/TenantDropdownPopover';

export interface VendorOption {
  id: string;
  nombre: string;
  corto: string;
}

export interface POSMultivendorLightHeaderProps {
  vendedores: VendorOption[];
  selectedVendorId: string;
  onSelectVendor: (id: string) => void;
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
  suggestions?: Product[];
  onSelectSuggestion?: (product: Product) => void;
  stockMap?: Record<string, number>;
  externalSearchInputRef?: React.RefObject<HTMLInputElement>;
}

export const POSMultivendorLightHeader: React.FC<POSMultivendorLightHeaderProps> = ({
  vendedores,
  selectedVendorId,
  onSelectVendor,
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
  suggestions = [],
  onSelectSuggestion,
  stockMap,
  externalSearchInputRef,
}) => {
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const internalSearchInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = externalSearchInputRef || internalSearchInputRef;
  const [isTenantMenuOpen, setIsTenantMenuOpen] = useState(false);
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
      className="h-14 sm:h-16 px-2 sm:px-3 bg-emerald-600 text-white flex items-center justify-between gap-1.5 sm:gap-2 shadow-md shrink-0 select-none z-20 border-b border-emerald-700/40 w-full min-w-0 overflow-hidden"
    >
      {/* SECCIÓN 1: Identidad Corporativa y Selector de Asesor Mostrador */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0 max-w-[36%] lg:max-w-[38%]">
        <div className="relative shrink-0 min-w-0">
          <button
            type="button"
            data-testid="pos-header-tenant-selector"
            onClick={() => setIsTenantMenuOpen((prev) => !prev)}
            className="flex items-center gap-1.5 pr-1.5 sm:pr-2 border-r border-emerald-500/50 shrink-0 min-w-0 text-left cursor-pointer hover:bg-white/10 rounded-lg p-1 transition-colors"
            title="Clic para conmutar empresa"
            aria-expanded={isTenantMenuOpen}
          >
            <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center font-black text-white text-sm shadow-inner shrink-0">
              {isFerreteria ? '🔧' : '🐟'}
            </div>
            <div className="hidden lg:block leading-tight min-w-0 max-w-[130px] xl:max-w-[180px]">
              <span 
                data-testid="pos-header-tenant-name"
                className="text-[11px] font-black uppercase tracking-wider text-emerald-100 block truncate"
                title={tenantRazonSocial}
              >
                {tenantRazonSocial}
              </span>
              <span className="text-[9px] font-semibold text-emerald-200 hidden 2xl:block truncate">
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

        {/* Chips de Asesores de Mostrador (Scroll Táctil Suave y Flexible sin recortes rígidos) */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 scroll-smooth min-w-0">
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-200 hidden 2xl:inline pr-1 shrink-0">
            Asesor:
          </span>
          {vendedores.map((v) => {
            const isSelected = v.id === selectedVendorId;
            return (
              <button
                key={v.id}
                type="button"
                id={`btn-vendedor-${v.id}`}
                data-testid={`btn-vendedor-${v.id}`}
                onClick={() => onSelectVendor(v.id)}
                className={`min-h-[44px] px-3.5 py-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap active:scale-95 flex items-center gap-1.5 shrink-0 ${
                  isSelected
                    ? 'bg-white text-emerald-900 shadow-md font-black ring-2 ring-emerald-300'
                    : 'bg-emerald-700/60 hover:bg-emerald-700 text-emerald-100 border border-emerald-500/40'
                }`}
                title={`Emitir preventa como ${v.nombre}`}
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${isSelected ? 'bg-emerald-600' : 'bg-emerald-300/60'}`} />
                <span>{v.corto}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SECCIÓN 2: Inputs Operativos — Pistola de Código de Barras & Buscador de Productos (SPEC-066 / TASK-066-04) */}
      <div className="flex-1 flex items-center gap-1.5 sm:gap-2 min-w-[200px] sm:min-w-[280px] md:min-w-[320px] max-w-2xl mx-1 sm:mx-2">
        {/* Input Código de Barras (Pistola Escáner) */}
        <div className="relative w-28 sm:w-36 lg:w-40 shrink-0">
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
            className="w-full min-h-[38px] sm:min-h-[42px] pl-7 sm:pl-8 pr-2 py-1.5 rounded-lg bg-white text-slate-900 text-xs sm:text-sm font-mono placeholder-slate-400 border border-emerald-400/60 focus:outline-none focus:ring-2 focus:ring-white focus:border-white shadow-xs"
          />
        </div>

        {/* Input Buscador de Productos (min-w garantizado para evitar truncamiento 'Q Bu') */}
        <div className="relative flex-1 min-w-[80px] sm:min-w-[160px] md:min-w-[220px] lg:min-w-[280px]">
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
            className="w-full min-h-[38px] sm:min-h-[42px] pl-7 sm:pl-8 pr-7 py-1.5 rounded-lg bg-white text-slate-900 text-xs sm:text-sm font-medium placeholder-slate-400 border border-emerald-400/60 focus:outline-none focus:ring-2 focus:ring-white focus:border-white shadow-xs"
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
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {/* Selector de Cliente Rápido */}
        <button
          type="button"
          id="btn-header-seleccionar-cliente"
          data-testid="btn-header-seleccionar-cliente"
          onClick={onOpenClientModal}
          className="min-h-[44px] px-2 sm:px-2.5 py-1.5 rounded-lg bg-emerald-700/80 hover:bg-emerald-700 text-white text-xs font-semibold border border-emerald-500/50 flex items-center gap-1.5 cursor-pointer transition-all shadow-xs active:scale-95 shrink-0"
          title="Seleccionar o cambiar cliente asignado"
        >
          <User size={15} className="text-emerald-200 shrink-0" />
          <span
            data-testid="pos-header-client-badge"
            className="max-w-[130px] sm:max-w-[170px] xl:max-w-[220px] truncate font-bold text-left"
          >
            {clienteSeleccionado ? (clienteSeleccionado.nombre || clienteSeleccionado.razonSocial || clienteSeleccionado.razonSocialONombre) : 'CONSUMIDOR FINAL'}
          </span>
          <ChevronDown size={13} className="text-emerald-200 shrink-0" />
        </button>

        {/* Acceso a Comandas en Espera (Caja Central) */}
        {onOpenComandasQueue && (
          <button
            type="button"
            id="btn-open-comandas-drawer"
            data-testid="btn-open-comandas-drawer"
            onClick={onOpenComandasQueue}
            className="relative min-h-[44px] px-2 sm:px-2.5 py-1.5 rounded-lg bg-emerald-700/80 hover:bg-emerald-700 text-white text-xs font-bold border border-emerald-500/50 flex items-center gap-1.5 cursor-pointer transition-all shadow-xs active:scale-95 shrink-0"
            title="Ver cola central de comandas y preventas"
          >
            <ClipboardList size={16} className="text-emerald-200 shrink-0" />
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
                : 'bg-emerald-800/80 hover:bg-emerald-800 text-emerald-100 border border-emerald-500/40'
            }`}
            title="Alternar entre modo Mostrador (Preventa F6) y Caja Única (Cobro F9)"
          >
            <Receipt size={15} className="shrink-0" />
            <span className="hidden xl:inline">{isModoCajero ? 'Caja Única' : 'Mostrador'}</span>
            <kbd className="px-1 py-0.2 text-[9px] font-mono bg-black/30 rounded text-emerald-100 hidden sm:inline">
              F9
            </kbd>
          </button>
        )}

        {/* Dropdown de Más Acciones (SPEC-043 / M2) */}
        <div data-testid="pos-more-actions-dropdown" className="relative shrink-0">
          <button
            type="button"
            className="min-h-[44px] px-2 py-1.5 rounded-lg bg-emerald-700/80 hover:bg-emerald-700 text-white text-xs font-bold border border-emerald-500/50 flex items-center gap-1 cursor-pointer transition-all shadow-xs active:scale-95"
            title="Más Opciones del POS"
          >
            <span className="hidden sm:inline">Más</span>
            <ChevronDown size={13} className="text-emerald-200" />
          </button>
        </div>
      </div>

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

