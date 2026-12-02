// src/views/pos/components/VirtualCatalogGrid.tsx
// Grilla Virtualizada de Catálogo Masivo para POS (Dark Glassmorphism V8)
// Renderiza exactamente los elementos visibles en el viewport (12-24 tarjetas) a 120 FPS.

import React, { useState, useRef, useCallback, useEffect } from 'react';
import type { Producto } from '../../../store/useInventoryStore';
import { useVirtualGrid } from '../../../hooks/useVirtualGrid';
import { Plus, Tag, PackageOpen } from 'lucide-react';
import { ProductAvatar } from '../../../components/common/ProductAvatar';

export interface VirtualCatalogGridProps {
  products: Producto[];
  onSelectProduct?: (product: Producto) => void;
  onAddToCart?: (product: Producto) => void;
  onAddProduct?: (product: any) => void;
  getProductPrice?: (product: any) => number;
  getProductStock?: (sku: string, bodega: string) => number;
  hasWeighingScale?: boolean;
  containerHeight?: number;
  columnsCount?: number;
  rowHeight?: number;
}

export const VirtualCatalogGrid: React.FC<VirtualCatalogGridProps> = ({
  products,
  onSelectProduct,
  onAddToCart,
  onAddProduct,
  getProductPrice,
  getProductStock,
  hasWeighingScale = true,
  containerHeight,
  columnsCount,
  rowHeight = 148,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [expandedStockSkus, setExpandedStockSkus] = useState<Record<string, boolean>>({});
  const [measuredSize, setMeasuredSize] = useState<{ width: number; height: number }>({
    width: 960,
    height: containerHeight ?? 600,
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        setMeasuredSize({
          width: rect.width || 960,
          height: containerHeight ?? (rect.height > 120 ? rect.height : 600),
        });
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [containerHeight]);

  const effectiveHeight = containerHeight ?? measuredSize.height;
  const effectiveColumns =
    columnsCount ??
    (measuredSize.width < 640 ? 2 : measuredSize.width < 1024 ? 3 : 4);

  // Manejador de scroll con requestAnimationFrame para 120 FPS
  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    requestAnimationFrame(() => {
      setScrollTop(target.scrollTop);
    });
  }, []);

  const { totalHeight, virtualItems } = useVirtualGrid({
    totalItems: products.length,
    columnsCount: effectiveColumns,
    rowHeight,
    containerHeight: effectiveHeight,
    scrollTop,
    overscan: 1,
  });

  if (products.length === 0) {
    return (
      <div
        data-testid="product-grid"
        className="pos-products-grid flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 bg-slate-950/30 rounded-2xl border border-white/5 min-h-[220px]"
      >
        <PackageOpen size={48} className="text-slate-500 mb-3 opacity-60" />
        <h4 className="text-base font-bold text-slate-200 mb-1">No se encontraron productos</h4>
        <p className="text-xs text-slate-400 max-w-sm">
          Intente ajustando la búsqueda, seleccionando otra categoría o habilitando la opción &quot;Ver agotados&quot;.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid="virtual-catalog-grid"
      onScroll={handleScroll}
      className="pos-products-grid relative w-full flex-1 min-h-0 overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-thumb-white/10"
      style={containerHeight ? { height: `${containerHeight}px` } : undefined}
    >
      {/* Contenedor fantasma que da la altura virtual completa del scroll */}
      <div
        className="w-full relative"
        style={{ height: `${totalHeight}px`, minHeight: '100%' }}
      >
        {virtualItems.map((vItem) => {
          const product = products[vItem.index];
          if (!product) return null;

          const precioDetal = getProductPrice
            ? getProductPrice(product)
            : product.precio_venta_pos || 0;
          const precioMayorista =
            (product as any).precio_venta_mayorista || (product as any).precioMayorista || precioDetal;
          const tieneMayorista = precioMayorista > 0 && precioMayorista < precioDetal;
          const stockPrincipal = getProductStock ? getProductStock(product.sku, 'Bodega Principal') : 10;
          const stockSecundaria = getProductStock ? getProductStock(product.sku, 'Bodega Secundaria') : 0;
          const stockAverias = getProductStock ? getProductStock(product.sku, 'Bodega Averías') : 0;
          const stockDisponible = getProductStock ? stockPrincipal + stockSecundaria : undefined;
          const isExpandedStock = !!expandedStockSkus[product.sku];
          const isZeroPrice = getProductPrice ? (!precioDetal || precioDetal <= 0) : false;
          const isOutOfStock = stockDisponible !== undefined && stockDisponible <= 0;
          const isDisabled = isZeroPrice || isOutOfStock;
          const unidadNorm = ((product as any).unidadMedida || (product as any).unidad || '').toString().trim().toUpperCase();
          const isPesable = ['KG', 'KILO', 'KILOS', 'LB', 'LIBRAS', 'G', 'GR', 'GRAMOS'].includes(unidadNorm);
          const isWeight = hasWeighingScale && isPesable;

          const handleCardAdd = () => {
            if (isDisabled) return;
            onAddProduct?.(product);
            onAddToCart?.(product);
            onSelectProduct?.(product);
          };

          return (
            <div
              key={product.sku || product.id || vItem.index}
              data-testid="virtual-product-card"
              className="absolute p-1.5 box-border"
              style={{
                top: `${vItem.top}px`,
                left: `${vItem.leftPercent}%`,
                width: `${vItem.widthPercent}%`,
                height: `${rowHeight}px`,
              }}
            >
              <div
                onClick={handleCardAdd}
                className={`product-card pos-product-card w-full h-full min-h-[72px] p-2.5 rounded-xl bg-slate-900/60 border border-white/10 hover:border-cyan-500/50 hover:bg-slate-800/80 transition-all flex flex-col justify-between cursor-pointer active:scale-95 group shadow-sm hover:shadow-cyan-500/10 text-slate-100 ${isDisabled ? 'opacity-50 grayscale pointer-events-none' : ''
                  }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[10px] font-mono text-cyan-400 bg-cyan-950/40 px-1.5 py-0.5 rounded border border-cyan-800/40 truncate max-w-[90px]">
                      {product.sku}
                    </span>
                    {stockDisponible !== undefined ? (
                      <span className="text-[10px] font-mono text-slate-300">
                        {stockDisponible} ud
                      </span>
                    ) : tieneMayorista ? (
                      <span className="text-[9px] font-bold text-amber-300 bg-amber-950/50 px-1 py-0.5 rounded border border-amber-800/40 flex items-center gap-0.5">
                        <Tag className="w-2.5 h-2.5" /> MAYORISTA
                      </span>
                    ) : null}
                    <div className="flex items-center gap-1 min-w-0">
                      <ProductAvatar
                        nombre={product.nombre}
                        categoria={product.categoria}
                        size="xs"
                        vectorOnly={true}
                        darkTheme={true}
                        className="!w-5 !h-5 rounded-md shrink-0"
                        alt={product.nombre}
                      />
                      {isZeroPrice ? (
                        <span
                          data-testid="badge-zero-price"
                          className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 border border-amber-500/50"
                        >
                          ⚠️ Sin precio
                        </span>
                      ) : isWeight ? (
                        <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-sky-600 text-white border border-sky-400">
                          ⚖️ KILOS
                        </span>
                      ) : (
                        <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-600 text-white border border-emerald-400">
                          📦 UNIDAD
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {stockDisponible !== undefined && (
                        <span
                          data-testid={`stock-total-${product.sku}`}
                          className="text-[10px] font-mono text-slate-300"
                        >
                          {stockDisponible} {isWeight ? 'kg' : 'und'}
                        </span>
                      )}
                      <div
                        data-testid={
                          stockPrincipal === 0
                            ? 'stock-badge-red'
                            : stockPrincipal <= (product.buffer_seguridad || 4)
                              ? 'stock-badge-yellow'
                              : 'stock-badge-green'
                        }
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${stockPrincipal === 0
                          ? 'bg-red-500'
                          : stockPrincipal <= (product.buffer_seguridad || 4)
                            ? 'bg-amber-400'
                            : 'bg-emerald-500'
                          }`}
                      />
                    </div>
                  </div>
                  <h4
                    className="product-card-name text-xs font-semibold text-white line-clamp-1 leading-snug group-hover:text-cyan-300 transition-colors"
                    title={product.nombre}
                  >
                    {product.nombre}
                  </h4>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-white/5 mt-1 gap-1">
                  <div>
                    <span className="text-xs font-black text-emerald-400 font-mono">
                      ${(Math.round(precioDetal) || 0).toLocaleString('es-CO')}
                    </span>
                    {tieneMayorista && (
                      <span className="block text-[9px] text-slate-400 font-mono">
                        May: ${precioMayorista.toLocaleString('es-CO')}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {getProductStock && (
                      <button
                        type="button"
                        data-testid={`btn-toggle-stock-${product.sku}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedStockSkus((prev) => ({
                            ...prev,
                            [product.sku]: !prev[product.sku],
                          }));
                        }}
                        className="text-[10px] font-semibold text-slate-400 hover:text-cyan-300 px-1 py-0.5 rounded cursor-pointer"
                      >
                        Bodegas {isExpandedStock ? '▲' : '▼'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isDisabled}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCardAdd();
                      }}
                      aria-label={`Agregar ${product.nombre}`}
                      className="p-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500 text-cyan-300 hover:text-black transition-all cursor-pointer active:scale-95"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {isExpandedStock && (
                  <div
                    data-testid={`stock-breakdown-${product.sku}`}
                    onClick={(e) => e.stopPropagation()}
                    className="mt-1 pt-1 border-t border-white/10 text-[9px] text-slate-300 flex flex-wrap gap-x-2"
                  >
                    <span>Bod. Principal: {stockPrincipal}</span>
                    <span>Bod. Secundaria: {stockSecundaria}</span>
                    <span>Bod. Averías: {stockAverias}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
