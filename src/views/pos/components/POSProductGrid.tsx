import React, { useState } from 'react';
import { PackageOpen, LayoutGrid, ListFilter } from 'lucide-react';
import { POSProductCard } from './POSProductCard';
import { useAuthStore } from '../../../store/useAuthStore';
import { getTenantConfig } from '../../../config/tenantConfig';

export interface POSProductGridProps {
  products: any[];
  cliente: any | null;
  dynamicFields: any[];
  expandedStockSkus: Record<string, boolean>;
  onToggleStock: (sku: string, e: React.MouseEvent) => void;
  getProductPrice: (product: any) => number;
  getProductStock: (sku: string, bodega: string) => number;
  onAddProduct: (product: any) => void;
  initialViewMode?: 'grid' | 'table';
  hasWeighingScale?: boolean;
}

export const POSProductGrid: React.FC<POSProductGridProps> = ({
  products,
  cliente,
  dynamicFields,
  expandedStockSkus,
  onToggleStock,
  getProductPrice,
  getProductStock,
  onAddProduct,
  initialViewMode,
  hasWeighingScale,
}) => {
  const activeTenant = useAuthStore((s) => s.activeTenant);
  const tenantConfig = React.useMemo(() => {
    return getTenantConfig(activeTenant?.id, (activeTenant as any)?.rubro);
  }, [activeTenant?.id, (activeTenant as any)?.rubro]);

  const effectiveHasWeighingScale = typeof hasWeighingScale === 'boolean'
    ? hasWeighingScale
    : tenantConfig.hasWeighingScale;

  // Deduplicación preventiva de SKUs repetidos (TASK-066-06 / ERP-UX-006)
  const displayProducts = React.useMemo(() => {
    const seen = new Set<string>();
    return products.filter((item) => {
      if (!item) return false;
      const key = item.sku || item.id;
      if (!key) return true;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [products]);

  // Para catálogos grandes (>500 ítems), se activa por defecto la tabla densa escaneable (SPEC-066 / TASK-066-05)
  const [viewMode, setViewMode] = useState<'grid' | 'table'>(
    initialViewMode || (displayProducts.length > 500 ? 'table' : 'grid')
  );

  if (displayProducts.length === 0) {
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
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Barra de alternancia de visualización (Grilla de 3-4 cols vs. Tabla Densa) */}
      <div className="flex items-center justify-between pb-2 px-1 text-xs text-slate-400 shrink-0">
        <span className="font-semibold text-[11px] text-slate-300">
          Mostrando {displayProducts.length} productos
        </span>
        <div className="flex items-center gap-1 bg-slate-900/80 p-0.5 rounded-lg border border-white/10">
          <button
            type="button"
            data-testid="btn-pos-view-grid"
            onClick={() => setViewMode('grid')}
            className={`min-h-[44px] px-3 py-1 rounded text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
            title="Vista Cuadrícula (3-4 Columnas)"
          >
            <LayoutGrid size={13} />
            <span className="hidden sm:inline">Grilla</span>
          </button>
          <button
            type="button"
            data-testid="btn-pos-view-table"
            onClick={() => setViewMode('table')}
            className={`min-h-[44px] px-3 py-1 rounded text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
              viewMode === 'table'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
            title="Vista Tabla Densa Escaneable"
          >
            <ListFilter size={13} />
            <span className="hidden sm:inline">Tabla Densa</span>
          </button>
        </div>
      </div>

      {viewMode === 'table' ? (
        <div
          data-testid="product-dense-table-container"
          className="flex-1 overflow-y-auto min-h-0 bg-slate-900/60 rounded-xl border border-white/10"
        >
          <table data-testid="product-dense-table" className="w-full text-left text-xs text-slate-200">
            <thead className="text-[11px] font-black uppercase tracking-wider text-slate-400 bg-slate-950/80 sticky top-0 z-10 border-b border-white/10">
              <tr>
                <th className="py-2.5 px-3">Producto / Especificación</th>
                <th className="py-2.5 px-3">SKU</th>
                <th className="py-2.5 px-3 text-center">Unidad</th>
                <th className="py-2.5 px-3 text-right">Stock</th>
                <th className="py-2.5 px-3 text-right">Precio Unitario</th>
                <th className="py-2.5 px-3 text-center">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {displayProducts.map((prod) => {
                const stockPrincipal = getProductStock(prod.sku, 'Bodega Principal');
                const price = getProductPrice(prod);
                const isOutOfStock = stockPrincipal <= 0;
                const isZeroPrice = !price || price <= 0;
                const isDisabled = isOutOfStock || isZeroPrice;
                const unidadNormalizada = (prod.unidadMedida || prod.unidad || '').toString().trim().toUpperCase();
                const isPesableUnit =
                  unidadNormalizada === 'KG' ||
                  unidadNormalizada === 'KILO' ||
                  unidadNormalizada === 'KILOS' ||
                  unidadNormalizada === 'LB' ||
                  unidadNormalizada === 'LIBRAS' ||
                  unidadNormalizada === 'G' ||
                  unidadNormalizada === 'GR' ||
                  unidadNormalizada === 'GRAMOS';
                const isWeight = effectiveHasWeighingScale && isPesableUnit;
                const unitLabel = isWeight ? 'kg' : 'und';

                return (
                  <tr
                    key={prod.id || prod.sku}
                    data-testid={`dense-product-row-${prod.sku}`}
                    className={`hover:bg-white/5 transition-colors cursor-pointer ${
                      isDisabled ? 'opacity-40 grayscale pointer-events-none' : ''
                    }`}
                    onClick={() => {
                      if (!isDisabled) onAddProduct(prod);
                    }}
                  >
                    <td className="py-2.5 px-3">
                      <span className="font-bold text-white block break-words" title={prod.nombre}>
                        {prod.nombre}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-400 text-[11px]">{prod.sku}</td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${
                          isWeight ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        }`}
                      >
                        {unitLabel.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold">
                      <span className={stockPrincipal === 0 ? 'text-rose-400' : 'text-emerald-400'}>
                        {stockPrincipal} {unitLabel}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-black text-sm">
                      {isZeroPrice ? (
                        <span className="text-amber-400 font-bold text-xs bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">
                          ⚠️ Sin precio
                        </span>
                      ) : (
                        <span className="text-emerald-400">
                          ${(Math.round(price) || 0).toLocaleString('es-CO')}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        disabled={isDisabled}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!isDisabled) onAddProduct(prod);
                        }}
                        className={`min-h-[44px] px-3.5 py-1 rounded-lg font-bold text-xs transition-all shadow-xs ${
                          isDisabled
                            ? 'bg-slate-700/50 text-slate-500 cursor-not-allowed pointer-events-none'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer active:scale-95'
                        }`}
                      >
                        {isZeroPrice ? 'Sin precio' : '+ Agregar'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          data-testid="product-grid"
          className="pos-products-grid grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3 overflow-y-auto flex-1 pb-2 min-h-0"
        >
          {displayProducts.map((prod) => {
            const stockPrincipal = getProductStock(prod.sku, 'Bodega Principal');
            const stockSecundaria = getProductStock(prod.sku, 'Bodega Secundaria');
            const stockAverias = getProductStock(prod.sku, 'Bodega Averías');
            const price = getProductPrice(prod);
            const isExpandedStock = !!expandedStockSkus[prod.sku];

            return (
              <POSProductCard
                key={prod.id || prod.sku}
                product={prod}
                price={price}
                stockPrincipal={stockPrincipal}
                stockSecundaria={stockSecundaria}
                stockAverias={stockAverias}
                cliente={cliente}
                dynamicFields={dynamicFields}
                isExpandedStock={isExpandedStock}
                onToggleStock={onToggleStock}
                onAddProduct={onAddProduct}
                hasWeighingScale={effectiveHasWeighingScale}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
