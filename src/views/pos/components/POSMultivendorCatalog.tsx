import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Package,
  Scale,
  LayoutGrid,
  ListFilter
} from 'lucide-react';
import type { Product } from '../../../types/erp.types';
import { POSProductBodegaStock } from './POSProductBodegaStock';
import { POSCatalogSkeletonGrid } from './POSCatalogSkeletonGrid';
import type { BodegaStockItem } from '../posWarehouseStock.utils';
import { useAuthStore } from '../../../store/useAuthStore';
import { useInventoryStore } from '../../../store/useInventoryStore';
import { getTenantConfig } from '../../../config/tenantConfig';
import {
  buildProductSearchIndex,
  searchIndexedProducts,
  focusPosSearchInput,
  deduplicateCategories,
  normalizeSearchText,
} from '../../../services/productSearchService';
import {
  prioritizeBillableProducts,
  countCatalogBillability,
} from '../posCatalogFilter.utils';

export interface POSMultivendorCatalogProps {
  products: Product[];
  stockMap: Record<string, number>;
  warehouseStockMap?: Record<string, BodegaStockItem[]>;
  onAddToCart: (product: Product, cantidad?: number) => void;
  onOpenScaleModal?: (product: Product) => void;
  searchFilter: string;
  isSwitchingCatalog?: boolean;
  targetCatalogName?: string;
}

const ITEMS_PER_PAGE = 18; // Matriz 6x3 canónica de alta densidad

export const POSMultivendorCatalog: React.FC<POSMultivendorCatalogProps> = ({
  products,
  stockMap,
  warehouseStockMap,
  onAddToCart,
  onOpenScaleModal,
  searchFilter,
  isSwitchingCatalog: propIsSwitching,
  targetCatalogName: propTargetName,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('TODOS');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [onlyBillableMode, setOnlyBillableMode] = useState<'auto' | 'on' | 'off'>('auto');
  const [canScrollLeft, setCanScrollLeft] = useState<boolean>(false);
  const [canScrollRight, setCanScrollRight] = useState<boolean>(true);
  const categoryContainerRef = useRef<HTMLDivElement>(null);
  const storeIsSwitching = useInventoryStore((s) => s.isSwitchingCatalog);
  const storeTargetName = useInventoryStore((s) => s.targetCatalogName);
  const authIsSwitching = useAuthStore((s) => (s as any).isSwitchingCatalog);
  const authTargetName = useAuthStore((s) => (s as any).targetCatalogName);
  const activeTenant = useAuthStore((s) => s.activeTenant);
  const tenantConfig = useMemo(() => {
    return getTenantConfig(activeTenant?.id, (activeTenant as any)?.rubro);
  }, [activeTenant?.id, (activeTenant as any)?.rubro]);

  const isFerreteria =
    activeTenant?.id === 'tenant-03' ||
    activeTenant?.razonSocial?.toLowerCase().includes('josase') ||
    (activeTenant as any)?.nombre?.toLowerCase().includes('josase') ||
    activeTenant?.razonSocial?.toLowerCase().includes('ferreter');

  // Detección heurística de discrepancia de catálogo para defensa en profundidad
  const hasFishProducts = products.some((p) => p.sku === 'PES-ENT-001' || p.sku === 'FIL-LIM-002');
  const hasHardwareProducts = products.some((p) => p.sku === '0000' || p.sku === '#125478');
  const isCatalogMismatched = (isFerreteria && hasFishProducts) || (!isFerreteria && hasHardwareProducts);

  const isSwitching = propIsSwitching ?? (storeIsSwitching || authIsSwitching || false);
  const shouldShowSkeleton = Boolean(isSwitching || isCatalogMismatched);

  const displayCatalogName =
    propTargetName ||
    storeTargetName ||
    authTargetName ||
    (isFerreteria ? 'Ferretería Josase' : 'La Pezcadería');

  // Deduplicación preventiva por SKU / ID (TASK-066-06 / ERP-UX-006)
  const deduplicatedProducts = useMemo(() => {
    const seen = new Set<string>();
    return products.filter((p) => {
      if (!p) return false;
      const key = (p.sku || (p as any).codigo || p.id || '').trim();
      if (!key) return true;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [products]);

  // Extraer categorías únicas deduplicadas (TASK-066-23: absorbe duplicados ej. SERVICIOS vs Servicios & Alquiler)
  const categories = useMemo(() => {
    return deduplicateCategories(
      deduplicatedProducts.map((p) => p.categoria || (p as any).category),
      { includeAll: true }
    );
  }, [deduplicatedProducts]);

  // Si la categoría seleccionada no existe en el catálogo actual tras conmutación, resetear a 'TODOS'
  useEffect(() => {
    const selNorm = normalizeSearchText(selectedCategory);
    if (selNorm && selNorm !== 'todos' && !categories.some((c) => normalizeSearchText(c) === selNorm)) {
      setSelectedCategory('TODOS');
      setCurrentPage(1);
    }
  }, [categories, selectedCategory]);

  const checkScrollability = useCallback(() => {
    const el = categoryContainerRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 2);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 2);
  }, []);

  useEffect(() => {
    checkScrollability();
    window.addEventListener('resize', checkScrollability);
    return () => window.removeEventListener('resize', checkScrollability);
  }, [checkScrollability, categories]);

  const handleScrollLeft = () => {
    categoryContainerRef.current?.scrollBy({ left: -200, behavior: 'smooth' });
  };

  const handleScrollRight = () => {
    categoryContainerRef.current?.scrollBy({ left: 200, behavior: 'smooth' });
  };

  // Índice pre-normalizado para filtrado < 200ms sobre 5.351+ SKUs (TASK-066-22)
  const productSearchIndex = useMemo(() => {
    return buildProductSearchIndex(deduplicatedProducts);
  }, [deduplicatedProducts]);

  // Reset automático a página 1 al cambiar el filtro de búsqueda
  useEffect(() => {
    setCurrentPage(1);
  }, [searchFilter]);

  // Resetear modo "Solo facturables" a automático al conmutar de tenant
  useEffect(() => {
    setOnlyBillableMode('auto');
    setCurrentPage(1);
  }, [activeTenant?.id]);

  // Estadísticas de facturabilidad sobre el catálogo deduplicado
  const billabilityStats = useMemo(() => {
    return countCatalogBillability(deduplicatedProducts, stockMap, warehouseStockMap);
  }, [deduplicatedProducts, stockMap, warehouseStockMap]);

  const autoOnlyBillable = billabilityStats.billableCount > 0 && billabilityStats.zeroPriceCount > 0;
  const isOnlyBillableActive =
    onlyBillableMode === 'on'
      ? true
      : onlyBillableMode === 'off'
        ? false
        : autoOnlyBillable;

  // Filtrar productos por búsqueda indexada y categoría, priorizando siempre facturables (precio > 0 y stock > 0)
  const filteredProducts = useMemo(() => {
    const matched = searchIndexedProducts(productSearchIndex, searchFilter, {
      category: selectedCategory,
    });
    const hasExplicitSearch = searchFilter.trim().length > 0;
    const shouldFilterOnlyBillable =
      onlyBillableMode === 'on'
        ? true
        : onlyBillableMode === 'off'
          ? false
          : autoOnlyBillable && !hasExplicitSearch;

    return prioritizeBillableProducts(matched, stockMap, warehouseStockMap, {
      onlyBillable: shouldFilterOnlyBillable,
    });
  }, [
    productSearchIndex,
    searchFilter,
    selectedCategory,
    onlyBillableMode,
    autoOnlyBillable,
    stockMap,
    warehouseStockMap,
  ]);

  const handleToggleOnlyBillable = () => {
    setOnlyBillableMode(isOnlyBillableActive ? 'off' : 'on');
    setCurrentPage(1);
  };

  // Paginación
  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / ITEMS_PER_PAGE));
  const validCurrentPage = Math.min(currentPage, totalPages);

  const paginatedProducts = useMemo(() => {
    const start = (validCurrentPage - 1) * ITEMS_PER_PAGE;
    return filteredProducts.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredProducts, validCurrentPage]);

  // Reset a página 1 cuando cambia el filtro
  const handleSelectCategory = (cat: string) => {
    setSelectedCategory(cat);
    setCurrentPage(1);
  };

  const getProductPrice = (p: Product) => {
    return p.precio_venta_pos || (p as any).precioVenta || (p as any).precio || 0;
  };

  const getProductName = (p: Product) => {
    return p.nombre || (p as any).name || 'Producto';
  };

  const getProductUnit = (p: Product) => {
    return p.unidadMedida || (p as any).unidad || (isFerreteria ? 'und' : 'kg');
  };

  const getProductStockInfo = (product: Product) => {
    const bodegasStock = warehouseStockMap?.[product.id] || warehouseStockMap?.[product.sku] || [];
    const skuStock = product.sku ? stockMap?.[product.sku] : undefined;
    const idStock = product.id ? stockMap?.[product.id] : undefined;

    let rawStock = 0;
    if (typeof skuStock === 'number' && Number.isFinite(skuStock)) {
      rawStock = skuStock;
    } else if (typeof idStock === 'number' && Number.isFinite(idStock)) {
      rawStock = idStock;
    } else if (bodegasStock.length > 0) {
      rawStock = bodegasStock.reduce((acc, b) => acc + (b.cantidad || 0), 0);
    }

    const stockDisponible = Number.isFinite(rawStock) ? rawStock : 0;
    const minStock =
      product.buffer_seguridad ??
      (product as any).min_stock_alert ??
      (product as any).stock_minimo ??
      5;
    const isNoControl =
      product.control_inventario === false || (product as any).controlInventario === false;
    const sinStock = !isNoControl && stockDisponible <= 0;
    const isLowStock = !isNoControl && stockDisponible > 0 && stockDisponible <= minStock;
    const isOkStock = !isNoControl && stockDisponible > minStock;
    const badgeKey = product.sku || product.id;

    return {
      bodegasStock,
      stockDisponible,
      minStock,
      isNoControl,
      sinStock,
      isLowStock,
      isOkStock,
      badgeKey,
    };
  };

  const isProductPesable = (p: Product) => {
    if (!tenantConfig.hasWeighingScale) return false;
    const u = getProductUnit(p).toUpperCase();
    return (
      u === 'KG' ||
      u === 'KILO' ||
      u === 'KILOS' ||
      u === 'LB' ||
      u === 'LIBRAS' ||
      u === 'G' ||
      u === 'GR' ||
      u === 'GRAMOS'
    );
  };

  return (
    <section
      data-testid="pos-multivendor-catalog"
      className="flex-1 min-w-0 flex flex-col bg-slate-50 border-r border-slate-200 overflow-hidden select-none"
    >
      {/* 1. BARRA DE CATEGORÍAS O MICRO-INDICADOR DE CARGA (CLS = 0) */}
      <div className="relative min-h-[52px] py-1 bg-white border-b border-slate-200 flex items-center shrink-0 overflow-hidden">
        {shouldShowSkeleton ? (
          <div
            data-testid="pos-catalog-micro-indicator"
            role="status"
            aria-live="polite"
            className="w-full h-full px-4 flex items-center justify-center gap-2 bg-slate-50/90 text-slate-800"
          >
            <div className="w-2 h-2 rounded-full bg-emerald-600 animate-ping shrink-0" />
            <span className="text-xs font-bold text-slate-800 tracking-tight">
              Cargando catálogo de {displayCatalogName}...
            </span>
            <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider font-mono">
              (Sincronizando)
            </span>
          </div>
        ) : (
          <>
            {/* Botón Scroll Izquierdo */}
            <button
              type="button"
              data-testid="btn-category-scroll-left"
              aria-label="Desplazar categorías a la izquierda"
              onClick={handleScrollLeft}
              className={`absolute left-0 z-10 min-w-[44px] min-h-[44px] h-full px-1.5 flex items-center justify-center bg-white/95 hover:bg-slate-100 text-slate-600 hover:text-emerald-700 shadow-xs border-r border-slate-200/80 transition-all cursor-pointer ${canScrollLeft ? 'opacity-100 visible' : 'opacity-0 invisible pointer-events-none'
                }`}
            >
              <ChevronLeft size={16} />
            </button>

            {/* Contenedor desplazable de Categorías */}
            <div
              ref={categoryContainerRef}
              data-testid="pos-category-tabs-container"
              onScroll={checkScrollability}
              className="h-full px-12 flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth"
            >
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 mr-1 hidden sm:inline shrink-0">
                Categoría:
              </span>
              {categories.map((cat) => {
                const isSelected = normalizeSearchText(selectedCategory) === normalizeSearchText(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    data-testid={`btn-cat-${cat}`}
                    onClick={() => handleSelectCategory(cat)}
                    title={cat}
                    className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap active:scale-95 shrink-0 max-w-[200px] truncate flex items-center justify-center ${isSelected
                        ? 'bg-emerald-600 text-white shadow-xs font-black'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200/80'
                      }`}
                  >
                    <span className="truncate">{cat}</span>
                  </button>
                );
              })}
            </div>

            {/* Botón Scroll Derecho */}
            <button
              type="button"
              data-testid="btn-category-scroll-right"
              aria-label="Desplazar categorías a la derecha"
              onClick={handleScrollRight}
              className={`absolute right-0 z-10 min-w-[44px] min-h-[44px] h-full px-1.5 flex items-center justify-center bg-white/95 hover:bg-slate-100 text-slate-600 hover:text-emerald-700 shadow-xs border-l border-slate-200/80 transition-all cursor-pointer ${canScrollRight ? 'opacity-100 visible' : 'opacity-0 invisible pointer-events-none'
                }`}
            >
              <ChevronRight size={16} />
            </button>
          </>
        )}
      </div>

      {/* 2. BARRA DE HERRAMIENTAS Y VISTA (Conmutador Solo Facturables + Grilla / Tabla Densa >= 44px y Conteo) */}
      <div className="min-h-[52px] py-1 px-3 bg-slate-100/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[11px] text-slate-600">
            Mostrando {paginatedProducts.length} de {filteredProducts.length} productos
          </span>
          {billabilityStats.billableCount > 0 && (
            <button
              type="button"
              data-testid="btn-pos-only-billable"
              aria-pressed={isOnlyBillableActive}
              onClick={handleToggleOnlyBillable}
              title={
                isOnlyBillableActive
                  ? 'Mostrando únicamente productos facturables (precio > 0 y stock disponible). Clic para ver todo el catálogo.'
                  : 'Mostrando todo el catálogo (incluye agotados o sin precio). Clic para filtrar solo facturables.'
              }
              className={`min-h-[44px] px-3 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 border transition-all cursor-pointer whitespace-nowrap ${
                isOnlyBillableActive
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 shadow-2xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isOnlyBillableActive ? 'bg-emerald-600' : 'bg-slate-400'
                }`}
              />
              <span>Solo facturables</span>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/80 border border-slate-200/80 text-slate-700">
                {billabilityStats.billableCount}
              </span>
            </button>
          )}
        </div>
        <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200 shadow-2xs">
          <button
            type="button"
            data-testid="btn-pos-view-grid"
            onClick={() => setViewMode('grid')}
            className={`min-h-[44px] px-3 py-1 rounded text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${viewMode === 'grid'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
              }`}
            title="Vista Cuadrícula"
          >
            <LayoutGrid size={12} />
            <span className="hidden sm:inline">Grilla</span>
          </button>
          <button
            type="button"
            data-testid="btn-pos-view-table"
            onClick={() => setViewMode('table')}
            className={`min-h-[44px] px-3 py-1 rounded text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${viewMode === 'table'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
              }`}
            title="Vista Tabla Densa Escaneable"
          >
            <ListFilter size={12} />
            <span className="hidden sm:inline">Tabla Densa</span>
          </button>
        </div>
      </div>

      {/* 3. MATRIZ DE PRODUCTOS O SKELETON LOADER (Grilla de Tarjetas o Tabla Densa) */}
      <div className="flex-1 p-2 sm:p-2.5 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-300 hover:scrollbar-thumb-slate-400">
        {shouldShowSkeleton ? (
          <POSCatalogSkeletonGrid cardsCount={18} />
        ) : paginatedProducts.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-500 p-8 text-center">
            <Package size={48} className="mb-2 opacity-30 text-slate-500" />
            <p className="text-sm font-semibold text-slate-700">No se encontraron productos coincidentes</p>
            <p className="text-xs text-slate-600 mt-1">Prueba con otro término de búsqueda o selecciona "TODOS"</p>
          </div>
        ) : viewMode === 'table' ? (
          <div data-testid="product-dense-table-container" className="h-full overflow-y-auto bg-white rounded-xl border border-slate-200">
            <table data-testid="product-dense-table" className="w-full text-left text-xs text-slate-700">
              <thead className="text-[11px] font-black uppercase tracking-wider text-slate-500 bg-slate-50 sticky top-0 z-10 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Producto / Especificación</th>
                  <th className="py-2.5 px-3">SKU</th>
                  <th className="py-2.5 px-3 text-center">Unidad</th>
                  <th className="py-2.5 px-3 text-right">Stock</th>
                  <th className="py-2.5 px-3 text-right">Precio Unitario</th>
                  <th className="py-2.5 px-3 text-center">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedProducts.map((product) => {
                  const name = getProductName(product);
                  const price = getProductPrice(product);
                  const unit = getProductUnit(product);
                  const pesable = isProductPesable(product);
                  const {
                    stockDisponible,
                    isNoControl,
                    sinStock,
                    isLowStock,
                    badgeKey,
                  } = getProductStockInfo(product);
                  const isZeroPrice = !price || price <= 0;
                  const isDisabled = sinStock || isZeroPrice;

                  return (
                    <tr
                      key={product.id || product.sku}
                      data-testid={`dense-product-row-${badgeKey}`}
                      aria-disabled={isDisabled}
                      className={`hover:bg-slate-50 transition-colors ${isDisabled ? 'opacity-50 grayscale pointer-events-none' : 'cursor-pointer'
                        }`}
                      onClick={() => {
                        if (isDisabled) return;
                        if (pesable && onOpenScaleModal) {
                          onOpenScaleModal(product);
                        } else {
                          onAddToCart(product, 1);
                          focusPosSearchInput();
                        }
                      }}
                    >
                      <td className="py-2.5 px-3">
                        <span className="font-bold text-slate-900 block break-words" title={name}>
                          {name}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-500 text-[11px]">{product.sku}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                          {unit}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {isNoControl ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                            Venta libre
                          </span>
                        ) : sinStock ? (
                          <span
                            data-testid={`badge-agotado-${badgeKey}`}
                            className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-rose-100 text-rose-700 border border-rose-200"
                          >
                            Agotado
                          </span>
                        ) : isLowStock ? (
                          <span
                            data-testid={`badge-stock-low-${badgeKey}`}
                            className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-100 text-amber-800 border border-amber-300"
                          >
                            Stock: {stockDisponible} {unit}
                          </span>
                        ) : (
                          <span
                            data-testid={`badge-stock-ok-${badgeKey}`}
                            className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800 border border-emerald-200"
                          >
                            Stock: {stockDisponible} {unit}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-black text-sm">
                        {isZeroPrice ? (
                          <span className="text-amber-600 font-bold text-xs bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                            ⚠️ Sin precio ($0)
                          </span>
                        ) : (
                          <span className="text-emerald-600">
                            ${price.toLocaleString('es-CO')}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          disabled={isDisabled}
                          data-testid={`btn-add-dense-${badgeKey}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isDisabled) return;
                            if (pesable && onOpenScaleModal) {
                              onOpenScaleModal(product);
                            } else {
                              onAddToCart(product, 1);
                              focusPosSearchInput();
                            }
                          }}
                          className={`min-h-[44px] px-3.5 py-1 rounded-lg font-bold text-xs transition-all shadow-xs ${isDisabled
                              ? 'bg-slate-200 text-slate-400 cursor-not-allowed pointer-events-none'
                              : 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer active:scale-95'
                            }`}
                        >
                          {isZeroPrice ? 'Sin precio' : sinStock ? 'Agotado' : '+ Agregar'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-2.5">
            {paginatedProducts.map((product) => {
              const name = getProductName(product);
              const price = getProductPrice(product);
              const unit = getProductUnit(product);
              const pesable = isProductPesable(product);
              const {
                bodegasStock,
                stockDisponible,
                isNoControl,
                sinStock,
                isLowStock,
                badgeKey,
              } = getProductStockInfo(product);
              const isZeroPrice = !price || price <= 0;
              const isDisabled = sinStock || isZeroPrice;

              return (
                <div
                  key={product.id || product.sku}
                  data-testid={`product-card-${badgeKey}`}
                  aria-disabled={isDisabled}
                  onClick={() => {
                    if (isDisabled) return;
                    if (pesable && onOpenScaleModal) {
                      onOpenScaleModal(product);
                    } else {
                      onAddToCart(product, 1);
                      focusPosSearchInput();
                    }
                  }}
                  className={`bg-white border rounded-xl p-2 flex flex-col justify-between transition-all shadow-xs min-h-[120px] sm:min-h-[130px] relative group ${isDisabled
                      ? 'border-slate-200 opacity-50 grayscale pointer-events-none cursor-not-allowed'
                      : 'border-slate-200 cursor-pointer active:scale-98 hover:shadow-md hover:border-emerald-500'
                    }`}
                  title={`${name} - $${price.toLocaleString('es-CO')} / ${unit}`}
                >
                  {/* Badge de Unidad, Modo Pesaje y Estado de Stock */}
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                      {unit}
                    </span>
                    <div className="flex flex-wrap items-center justify-end gap-1 min-w-0">
                      {isZeroPrice && (
                        <span
                          data-testid={`badge-zero-price-${badgeKey}`}
                          className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 tracking-wider shadow-2xs flex items-center gap-0.5"
                        >
                          ⚠️ Sin precio
                        </span>
                      )}
                      {pesable && !isZeroPrice && (
                        <span className="text-[8px] font-bold px-1 py-0.5 rounded bg-cyan-50 text-cyan-700 border border-cyan-200 flex items-center gap-0.5">
                          <Scale size={9} /> Balanza
                        </span>
                      )}
                      {!isZeroPrice && isNoControl && (
                        <span className="text-[8px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                          Venta libre
                        </span>
                      )}
                      {!isZeroPrice && sinStock && (
                        <span
                          data-testid={`badge-agotado-${badgeKey}`}
                          className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-200 tracking-wider shadow-2xs"
                        >
                          Agotado
                        </span>
                      )}
                      {!isZeroPrice && isLowStock && (
                        <span
                          data-testid={`badge-stock-low-${badgeKey}`}
                          className="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 shadow-2xs"
                        >
                          {bodegasStock.length >= 1 ? `${stockDisponible} ${unit}` : `Stock: ${stockDisponible} ${unit}`}
                        </span>
                      )}
                      {!isZeroPrice && !isNoControl && !sinStock && !isLowStock && (
                        <span
                          data-testid={`badge-stock-ok-${badgeKey}`}
                          className="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 shadow-2xs"
                        >
                          {bodegasStock.length >= 1 ? `${stockDisponible} ${unit}` : `Stock: ${stockDisponible} ${unit}`}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Nombre del Producto y SKU con espacio recuperado (sin recuadro azul de iniciales CYI/CYS - TASK-066-23) */}
                  <div className="flex-1 flex flex-col justify-center my-1 min-w-0">
                    <h3 className="text-slate-800 text-[11px] sm:text-xs font-bold text-left line-clamp-3 leading-snug group-hover:text-emerald-700 transition-colors break-words">
                      {name}
                    </h3>
                    {product.sku && (
                      <span className="mt-0.5 text-[10px] font-mono text-slate-600 truncate">
                        {product.sku}
                      </span>
                    )}
                  </div>

                  {/* Mini-Pills de Stock por Bodega (sólo cuando hay > 1 bodega y hay control de inventario) */}
                  {bodegasStock.length > 1 && !sinStock && !isZeroPrice && !isNoControl && (
                    <POSProductBodegaStock
                      bodegas={bodegasStock}
                      unit={unit}
                      maxVisible={3}
                    />
                  )}

                  {/* Precio Grande Destacado en Esmeralda & Stock Consolidado */}
                  <div className="mt-0.5 pt-0.5 border-t border-slate-100 flex items-end justify-between">
                    <div className="flex flex-col">
                      {(isZeroPrice || bodegasStock.length === 1) && (
                        <span className="text-[8px] sm:text-[9px] font-medium text-slate-600">
                          {isZeroPrice
                            ? 'No facturable'
                            : `Stock ${bodegasStock[0].bodegaAbrev}.: ${stockDisponible} ${unit}`}
                        </span>
                      )}
                      {isZeroPrice ? (
                        <span className="text-amber-600 font-mono font-black text-xs sm:text-sm leading-none">
                          $0 / Sin precio
                        </span>
                      ) : (
                        <span className="text-emerald-600 font-mono font-black text-xs sm:text-sm leading-none">
                          ${price.toLocaleString('es-CO')}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={isDisabled}
                      data-testid={`btn-add-product-${badgeKey}`}
                      aria-label={`Agregar ${name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isDisabled) return;
                        if (pesable && onOpenScaleModal) {
                          onOpenScaleModal(product);
                        } else {
                          onAddToCart(product, 1);
                          focusPosSearchInput();
                        }
                      }}
                      className={`w-6 h-6 rounded-lg flex items-center justify-center transition-all ${isDisabled
                          ? 'bg-slate-100 text-slate-300 cursor-not-allowed'
                          : 'bg-emerald-50 group-hover:bg-emerald-600 text-emerald-600 group-hover:text-white cursor-pointer'
                        }`}
                    >
                      <Plus size={13} className="stroke-[3]" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. PAGINACIÓN INFERIOR (Estilo Sistema POS Maduro con targets >= 44px) */}
      <footer className="min-h-[56px] py-1.5 px-4 bg-white border-t border-slate-200 flex items-center justify-between shrink-0">
        {shouldShowSkeleton ? (
          <>
            <div className="text-xs text-slate-600 font-medium flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
              <span>Sincronizando inventario...</span>
            </div>
            <div className="flex items-center gap-1 opacity-40 pointer-events-none select-none">
              <div className="h-7 w-20 bg-slate-100 rounded-lg" />
            </div>
          </>
        ) : (
          <>
            <div className="text-xs text-slate-600 font-medium">
              Mostrando <span className="font-bold text-slate-800">{paginatedProducts.length}</span> de <span className="font-bold text-slate-800">{filteredProducts.length}</span> productos
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                data-testid="btn-catalog-prev-page"
                disabled={validCurrentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="min-h-[44px] min-w-[44px] px-3 py-1 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
              >
                <ChevronLeft size={14} />
                <span className="hidden sm:inline">Anterior</span>
              </button>

              {/* Números de página */}
              <div className="flex items-center gap-1 px-1">
                {Array.from({ length: totalPages }).map((_, idx) => {
                  const pageNum = idx + 1;
                  // Mostrar máximo 5 botones numéricos
                  if (pageNum < validCurrentPage - 2 || pageNum > validCurrentPage + 2) return null;
                  const isActive = pageNum === validCurrentPage;
                  return (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setCurrentPage(pageNum)}
                      className={`min-w-[44px] min-h-[44px] rounded-lg text-xs font-bold transition-all cursor-pointer ${isActive
                          ? 'bg-emerald-600 text-white shadow-xs font-black'
                          : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                    >
                      {pageNum}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                data-testid="btn-catalog-next-page"
                disabled={validCurrentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="min-h-[44px] min-w-[44px] px-3 py-1 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
              >
                <span className="hidden sm:inline">Siguiente</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </>
        )}
      </footer>
    </section>
  );
};

