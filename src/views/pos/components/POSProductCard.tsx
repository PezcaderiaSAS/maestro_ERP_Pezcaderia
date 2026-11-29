import React from 'react';
import { Card } from '../../../components/ui/Card';
import { ProductAvatar } from '../../../components/common/ProductAvatar';

export interface POSProductCardProps {
  product: any;
  price: number;
  stockPrincipal: number;
  stockSecundaria: number;
  stockAverias: number;
  cliente: any | null;
  dynamicFields: any[];
  isExpandedStock: boolean;
  onToggleStock: (sku: string, e: React.MouseEvent) => void;
  onAddProduct: (product: any) => void;
  /** Indica si la empresa / tenant activo cuenta con báscula digital configurada (default: true) */
  hasWeighingScale?: boolean;
}

export const POSProductCard: React.FC<POSProductCardProps> = ({
  product,
  price,
  stockPrincipal,
  stockSecundaria,
  stockAverias,
  cliente,
  dynamicFields,
  isExpandedStock,
  onToggleStock,
  onAddProduct,
  hasWeighingScale = true,
}) => {
  const totalStock = stockPrincipal + stockSecundaria;
  const isOutOfStock = totalStock <= 0;
  const isZeroPrice = !price || price <= 0;
  const isDisabled = isOutOfStock || isZeroPrice;
  const unidadNormalizada = (product.unidadMedida || product.unidad || '').toString().trim().toUpperCase();
  const isPesableUnit =
    unidadNormalizada === 'KG' ||
    unidadNormalizada === 'KILO' ||
    unidadNormalizada === 'KILOS' ||
    unidadNormalizada === 'LB' ||
    unidadNormalizada === 'LIBRAS' ||
    unidadNormalizada === 'G' ||
    unidadNormalizada === 'GR' ||
    unidadNormalizada === 'GRAMOS';

  // TASK-066-08 / ERP-UX-008: Si el tenant o producto no maneja pesaje, ocultar controles de báscula
  const isWeight = hasWeighingScale && isPesableUnit;
  const unitLabel = isWeight ? 'kg' : 'und';

  return (
    <Card
      glass
      className={`product-card pos-product-card min-h-[72px] sm:min-h-[110px] flex flex-col p-0 overflow-hidden cursor-pointer active:scale-95 transition-all duration-200 bg-slate-900/80 border border-white/10 hover:border-emerald-500/50 rounded-xl shadow-md ${
        isDisabled ? 'opacity-50 grayscale pointer-events-none' : ''
      }`}
      onClick={() => {
        if (!isDisabled) {
          onAddProduct(product);
        }
      }}
    >
      {/* Cabecera compacta sin recuadro azul de iniciales (TASK-066-23: libera ~35% del espacio vertical para el título) */}
      <div
        data-testid="product-card-compact-header"
        className="product-card-header flex items-center justify-between gap-1.5 px-2.5 pt-2 pb-1.5 bg-slate-950/40 border-b border-white/5"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <ProductAvatar
            nombre={product.nombre}
            categoria={product.categoria}
            imagen={product.imagen}
            size="xs"
            vectorOnly={true}
            darkTheme={true}
            className="!w-5 !h-5 rounded-md shrink-0"
            alt={product.nombre}
          />
          {isZeroPrice ? (
            <span
              data-testid="badge-zero-price"
              style={{
                fontSize: '9px',
                fontWeight: 800,
                padding: '1.5px 6px',
                borderRadius: '5px',
                backgroundColor: 'rgba(245, 158, 11, 0.25)',
                color: '#FCD34D',
                border: '1px solid rgba(245, 158, 11, 0.5)',
                boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
              }}
              title="Producto sin precio configurado ($0). Bloqueado para facturación."
            >
              ⚠️ Sin precio
            </span>
          ) : isWeight ? (
            <span
              style={{
                fontSize: '9px',
                fontWeight: 800,
                padding: '1.5px 6px',
                borderRadius: '5px',
                backgroundColor: '#0284C7',
                color: '#FFFFFF',
                border: '1px solid #38BDF8',
                boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
              }}
              title="Producto vendido por peso en kilos (pesaje balanza)"
            >
              ⚖️ KILOS
            </span>
          ) : (
            <span
              style={{
                fontSize: '9px',
                fontWeight: 800,
                padding: '1.5px 6px',
                borderRadius: '5px',
                backgroundColor: '#059669',
                color: '#FFFFFF',
                border: '1px solid #34D399',
                boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
              }}
              title="Producto vendido por unidades (conteo entero)"
            >
              📦 UNIDAD
            </span>
          )}
        </div>

        {/* Semáforo de Stock usando buffer_seguridad dinámico */}
        <div
          data-testid={
            stockPrincipal === 0
              ? 'stock-badge-red'
              : stockPrincipal <= (product.buffer_seguridad || 4)
              ? 'stock-badge-yellow'
              : 'stock-badge-green'
          }
          style={{
            width: '10px',
            height: '10px',
            borderRadius: '50%',
            backgroundColor:
              stockPrincipal === 0
                ? '#EF4444'
                : stockPrincipal <= (product.buffer_seguridad || 4)
                ? '#F59E0B'
                : '#10B981',
            border: '1.5px solid white',
            flexShrink: 0,
          }}
        />
      </div>

      {/* Panel Inferior de Información y Precios (SPEC-066 / TASK-066-05: Especificaciones y medidas 100% legibles sin truncamiento destructivo) */}
      <div className="product-info-panel p-2 sm:p-2.5 bg-transparent flex flex-col justify-between flex-1 overflow-hidden min-w-0">
        <span
          className="product-card-name text-xs sm:text-sm font-bold text-white line-clamp-2 sm:line-clamp-3 leading-snug drop-shadow-sm tracking-tight break-words"
          title={product.nombre}
        >
          {product.nombre}
        </span>

        {/* Fila de Precio y Categoría de Cliente (TASK-066-06: Advertencia visible en $0) */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: '2px', marginTop: '2px' }}>
          {isZeroPrice ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span
                data-testid="zero-price-tag"
                className="font-bold text-xs text-amber-400 bg-amber-500/15 px-2 py-0.5 rounded border border-amber-500/30"
              >
                ⚠️ Sin precio
              </span>
              <span className="font-mono text-xs text-slate-500 font-bold">$0</span>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '3px' }}>
              <span className="product-card-price-tag font-mono font-black text-sm sm:text-base text-emerald-400">
                ${(Math.round(price) || 0).toLocaleString('es-CO')}
              </span>
              <span style={{ fontSize: '10px', color: isWeight ? '#38BDF8' : '#34D399', fontWeight: 700 }}>
                / {unitLabel}
              </span>
            </div>
          )}
          {cliente && (cliente.tipoPrecio === 'RESTAURANTE' || cliente.tipoPrecio === 'MAYORISTA') && (
            <span style={{ fontSize: '9px', backgroundColor: 'var(--primary-light)', color: 'var(--primary-color)', padding: '2px 6px', borderRadius: '4px', fontWeight: 'bold' }}>
              {cliente.tipoPrecio}
            </span>
          )}
        </div>

        {/* Campos dinámicos de producto si existen */}
        {dynamicFields && dynamicFields.map((field) => {
          const val = product.metadata?.[field.key] || field.defaultValue;
          return (
            <div key={field.key} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-secondary)', width: '100%', marginTop: '2px' }}>
              <span style={{ fontWeight: 600 }}>{field.label}:</span>
              <span style={{ backgroundColor: 'var(--primary-light)', color: 'var(--primary-color)', padding: '1px 6px', borderRadius: '3px', fontWeight: 'bold' }}>{val}</span>
            </div>
          );
        })}

        {/* Stock Consolidado y Desglose Modular (Ley de Miller) */}
        <div style={{ width: '100%', marginTop: '6px', borderTop: '1px dashed rgba(255, 255, 255, 0.12)', paddingTop: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ color: '#94A3B8', fontWeight: 600 }}>Stock Total:</span>
              <span
                data-testid={`stock-total-${product.sku}`}
                style={{
                  fontWeight: 700,
                  color:
                    totalStock === 0
                      ? '#EF4444'
                      : totalStock <= (product.buffer_seguridad || 4)
                      ? '#F59E0B'
                      : '#10B981',
                }}
              >
                {totalStock} {unitLabel}
              </span>
            </div>
            <button
              type="button"
              data-testid={`btn-toggle-stock-${product.sku}`}
              onClick={(e) => onToggleStock(product.sku, e)}
              className="min-h-[44px] min-w-[44px] px-2.5 text-[10px] text-cyan-400 hover:text-cyan-300 font-semibold rounded bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/20 transition-all cursor-pointer inline-flex items-center justify-center"
              title="Ver desglose por bodegas"
            >
              {isExpandedStock ? 'Ocultar ▲' : 'Bodegas ▼'}
            </button>
          </div>

          {/* Desglose colapsable bajo demanda */}
          {isExpandedStock && (
            <div
              data-testid={`stock-breakdown-${product.sku}`}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
                width: '100%',
                marginTop: '4px',
                paddingLeft: '6px',
                borderLeft: '2px solid rgba(6, 182, 212, 0.4)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px' }}>
                <span style={{ color: '#94A3B8', fontWeight: 500 }}>Bod. Principal:</span>
                <span
                  style={{
                    fontWeight: 700,
                    color: stockPrincipal === 0 ? '#EF4444' : stockPrincipal <= (product.buffer_seguridad || 4) ? '#F59E0B' : '#10B981',
                  }}
                >
                  {stockPrincipal} {unitLabel}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px' }}>
                <span style={{ color: '#94A3B8', fontWeight: 500 }}>Bod. Secundaria:</span>
                <span style={{ color: '#CBD5E1', fontWeight: 600 }}>
                  {stockSecundaria} {unitLabel}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px' }}>
                <span style={{ color: '#94A3B8', fontWeight: 500 }}>Bod. Averías:</span>
                <span style={{ color: '#FB7185', fontWeight: 600 }}>
                  {stockAverias} {unitLabel}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
};
