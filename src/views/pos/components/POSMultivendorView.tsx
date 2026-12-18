import React, { useState, useMemo, useRef, useCallback } from 'react';
import { Search, ShoppingCart } from 'lucide-react';
import type { Product, Cliente } from '../../../types/erp.types';
import { 
  POSMultivendorLightHeader, 
  type VendorOption 
} from './POSMultivendorLightHeader';
import { POSMultivendorCatalog } from './POSMultivendorCatalog';
import { 
  POSMultivendorCart, 
  type MultivendorCartItem 
} from './POSMultivendorCart';
import { ManualWeightModal } from './ManualWeightModal';
import { usePOSKeyboardShortcuts } from '../../../hooks/usePOSKeyboardShortcuts';
import type { BodegaStockItem } from '../posWarehouseStock.utils';
import {
  buildProductSearchIndex,
  getAutocompleteSuggestions,
  focusPosSearchInput,
} from '../../../services/productSearchService';
import { useInventoryStore } from '../../../store/useInventoryStore';
import { useWarehouseStore } from '../../../store/useWarehouseStore';
import { getNetAvailableStock } from '../../../services/stockAvailabilityService';
import { resolveWarehouseKey, resolveWarehouseStockBucket } from '../../../utils/warehouseKeyResolver';

/**
 * Función canónica para determinar si un producto es pesable (Balanza / KG)
 */
export const isProductPesable = (p: Product): boolean => {
  if (!p) return false;
  if ((p as any).es_pesable === true || (p as any).esPesable === true) return true;
  if ((p as any).es_pesable === false || (p as any).esPesable === false) return false;
  if ((p as any).tipo_venta === 'granel' || (p as any).tipo_venta === 'balanza' || (p as any).tipo_venta === 'peso') return true;
  if ((p as any).tipo_venta === 'unidad' || (p as any).tipo_venta === 'empaque') return false;

  const rawUnit = (p.unidadMedida || (p as any).unidad_medida || (p as any).unidad || '').toString().toLowerCase().trim();
  if (['kg', 'kilo', 'kilos', 'kilogramo', 'kilogramos', 'gr', 'g', 'gramo', 'gramos', 'lb', 'libra', 'libras'].includes(rawUnit)) {
    return true;
  }
  if (['und', 'unidad', 'unidades', 'pz', 'pieza', 'piezas', 'pq', 'paquete', 'paquetes', 'lata', 'latas', 'caja', 'cajas'].includes(rawUnit)) {
    return false;
  }
  return false;
};

export interface POSMultivendorViewProps {
  products: Product[];
  stockMap: Record<string, number>;
  warehouseStockMap?: Record<string, BodegaStockItem[]>;
  cartItems: MultivendorCartItem[];
  onAddToCart: (product: Product, cantidad?: number) => void;
  onUpdateQuantity: (index: number, delta: number) => void;
  onSetQuantity?: (index: number, quantity: number) => void;
  onUpdatePrice?: (index: number, newPrice: number) => void;
  onUpdateDiscount?: (index: number, discountPct: number) => void;
  onRemoveItem: (index: number) => void;
  onClearCart: () => void;
  subtotal: number;
  descuento?: number;
  total: number;
  descuentoGlobalTipo?: 'porcentaje' | 'monto';
  descuentoGlobalValor?: number;
  onApplyGlobalDiscount?: (tipo: 'porcentaje' | 'monto', valor: number) => void;
  onRemoveGlobalDiscount?: () => void;
  onEmitirComanda: () => void;
  onCobrarCaja?: () => void;
  selectedVendorId: string;
  onSelectVendor: (id: string) => void;
  vendedores: VendorOption[];
  pendingCountBySellerId?: Record<string, number>;
  cliente?: any;
  onOpenClientModal: () => void;
  comandasPendientesCount?: number;
  onOpenComandasQueue?: () => void;
  isModoCajero?: boolean;
  onToggleModoCajero?: () => void;
  onOpenCashControl?: () => void;
  onNavigateCaja?: () => void;
  onOpenScaleModal?: (product: Product) => void;
  notasDespacho?: string;
  onNotasDespachoChange?: (val: string) => void;
  isSubmitting?: boolean;
  modoCajeroWorkspace?: React.ReactNode;
  // Props Hito M4 (Atajos Globales de Teclado):
  onSaveDraft?: () => void;
  onToggleView?: () => void;
  onCheckout?: () => void;
  isKeyboardShortcutsEnabled?: boolean;
  onEscape?: () => void;
  searchInputRef?: React.RefObject<HTMLInputElement>;
}

export const POSMultivendorView: React.FC<POSMultivendorViewProps> = ({
  products,
  stockMap,
  warehouseStockMap,
  cartItems,
  onAddToCart,
  onUpdateQuantity,
  onSetQuantity,
  onUpdatePrice,
  onUpdateDiscount,
  onRemoveItem,
  onClearCart,
  subtotal,
  descuento = 0,
  total,
  descuentoGlobalTipo,
  descuentoGlobalValor,
  onApplyGlobalDiscount,
  onRemoveGlobalDiscount,
  onEmitirComanda,
  onCobrarCaja,
  selectedVendorId,
  onSelectVendor,
  vendedores,
  pendingCountBySellerId,
  cliente,
  onOpenClientModal,
  comandasPendientesCount = 0,
  onOpenComandasQueue,
  isModoCajero = false,
  onToggleModoCajero,
  onOpenCashControl,
  onNavigateCaja,
  onOpenScaleModal,
  notasDespacho = '',
  onNotasDespachoChange,
  isSubmitting = false,
  modoCajeroWorkspace,
  onSaveDraft: propsOnSaveDraft,
  onToggleView: propsOnToggleView,
  onCheckout: propsOnCheckout,
  isKeyboardShortcutsEnabled = true,
  onEscape: propsOnEscape,
  searchInputRef,
}) => {
  const [barcodeInput, setBarcodeInput] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [mobileTab, setMobileTab] = useState<'catalogo' | 'carrito'>('catalogo');
  const [scaleModalProduct, setScaleModalProduct] = useState<Product | null>(null);
  const [isSupervisorModalOpen, setIsSupervisorModalOpen] = useState(false);
  const internalSearchRef = useRef<HTMLInputElement>(null);
  const activeSearchRef = searchInputRef || internalSearchRef;
  const storeStock = useInventoryStore((s) => s.stock);
  const stockReserved = useInventoryStore((s) => s.stockReserved);
  const stockMutationBatch = useInventoryStore((s) => s.stockMutationBatch);
  const lastUpdatedSkus = useInventoryStore((s) => s.lastUpdatedSkus);
  const rawBodegas = useWarehouseStore((s) => s?.bodegas);
  const bodegas = Array.isArray(rawBodegas) ? rawBodegas : [];
  const activaId = useWarehouseStore((s) => s?.activaId);
  const getPrimaryBodega = useWarehouseStore((s) => s?.getPrimaryBodega);

  const activeWarehouseDescriptor = useMemo(
    () =>
      activaId ||
      (typeof getPrimaryBodega === 'function' ? getPrimaryBodega() : undefined) ||
      'Bodega Principal',
    [activaId, getPrimaryBodega]
  );
  const resolvedActiveWarehouse = useMemo(
    () => resolveWarehouseKey(activeWarehouseDescriptor, bodegas),
    [activeWarehouseDescriptor, bodegas]
  );

  const productLookupByKey = useMemo(() => {
    const map = new Map<string, Product>();
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      if (!p) continue;
      if (p.id) map.set(p.id, p);
      if (p.sku) map.set(p.sku, p);
    }
    return map;
  }, [products]);

  const netStockCacheRef = useRef<{
    map: Record<string, number>;
    productsRef: Product[];
    stockMapRef: Record<string, number>;
    whKey: string;
    batch: number;
    storeStockRef: Record<string, Record<string, number>>;
    reservedRef: Record<string, Record<string, number>>;
  } | null>(null);

  const netStockMap = useMemo(() => {
    const hasAnyStoreStock = Boolean(storeStock && Object.keys(storeStock).length > 0);

    const computeNetForProduct = (prod: Product): number => {
      if (prod.control_inventario === false || (prod as any).controlInventario === false) {
        return Infinity;
      }
      // Si el store de inventario tiene stock cargado, respetar estrictamente la bodega activa
      // (los SKUs ausentes en esta bodega deben resolver a 0 / Agotado sin filtrar de otras bodegas).
      const stockSource = hasAnyStoreStock
        ? storeStock
        : { [resolvedActiveWarehouse.canonicalKey]: stockMap || {} };

      return getNetAvailableStock(
        stockSource,
        stockReserved,
        prod,
        activeWarehouseDescriptor,
        bodegas
      );
    };

    const computeNetForRawKey = (key: string): number => {
      const matched = productLookupByKey.get(key);
      if (matched) return computeNetForProduct(matched);
      const stockSource = hasAnyStoreStock
        ? storeStock
        : { [resolvedActiveWarehouse.canonicalKey]: stockMap || {} };
      return getNetAvailableStock(
        stockSource,
        stockReserved,
        key,
        activeWarehouseDescriptor,
        bodegas
      );
    };

    const prev = netStockCacheRef.current;
    const canSurgicalPatch =
      prev !== null &&
      prev.productsRef === products &&
      prev.whKey === resolvedActiveWarehouse.canonicalKey &&
      stockMutationBatch === prev.batch + 1 &&
      Array.isArray(lastUpdatedSkus) &&
      lastUpdatedSkus.length > 0;

    if (canSurgicalPatch && prev) {
      const next = { ...prev.map };
      for (let i = 0; i < lastUpdatedSkus.length; i++) {
        const key = lastUpdatedSkus[i];
        if (!key) continue;
        const prod = productLookupByKey.get(key);
        if (prod) {
          const val = computeNetForProduct(prod);
          if (prod.id) next[prod.id] = val;
          if (prod.sku) next[prod.sku] = val;
        } else {
          next[key] = computeNetForRawKey(key);
        }
      }
      netStockCacheRef.current = {
        map: next,
        productsRef: products,
        stockMapRef: stockMap,
        whKey: resolvedActiveWarehouse.canonicalKey,
        batch: stockMutationBatch,
        storeStockRef: storeStock,
        reservedRef: stockReserved,
      };
      return next;
    }

    const canReservedOnlyPatch =
      prev !== null &&
      prev.productsRef === products &&
      prev.stockMapRef === stockMap &&
      prev.storeStockRef === storeStock &&
      prev.whKey === resolvedActiveWarehouse.canonicalKey &&
      prev.reservedRef !== stockReserved;

    if (canReservedOnlyPatch && prev) {
      const next = { ...prev.map };
      const { bucket: prevResBucket } = resolveWarehouseStockBucket(
        prev.reservedRef,
        activeWarehouseDescriptor,
        bodegas
      );
      const { bucket: currResBucket } = resolveWarehouseStockBucket(
        stockReserved,
        activeWarehouseDescriptor,
        bodegas
      );
      const affectedKeys = new Set<string>([
        ...Object.keys(prevResBucket || {}),
        ...Object.keys(currResBucket || {}),
      ]);
      for (const key of affectedKeys) {
        const prod = productLookupByKey.get(key);
        if (prod) {
          const val = computeNetForProduct(prod);
          if (prod.id) next[prod.id] = val;
          if (prod.sku) next[prod.sku] = val;
        } else {
          next[key] = computeNetForRawKey(key);
        }
      }
      netStockCacheRef.current = {
        map: next,
        productsRef: products,
        stockMapRef: stockMap,
        whKey: resolvedActiveWarehouse.canonicalKey,
        batch: stockMutationBatch,
        storeStockRef: storeStock,
        reservedRef: stockReserved,
      };
      return next;
    }

    const next: Record<string, number> = {};
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      if (!p) continue;
      const val = computeNetForProduct(p);
      if (p.id) next[p.id] = val;
      if (p.sku) next[p.sku] = val;
    }
    if (stockMap) {
      for (const key of Object.keys(stockMap)) {
        if (!Object.prototype.hasOwnProperty.call(next, key)) {
          next[key] = computeNetForRawKey(key);
        }
      }
    }

    netStockCacheRef.current = {
      map: next,
      productsRef: products,
      stockMapRef: stockMap,
      whKey: resolvedActiveWarehouse.canonicalKey,
      batch: stockMutationBatch,
      storeStockRef: storeStock,
      reservedRef: stockReserved,
    };
    return next;
  }, [
    products,
    stockMap,
    storeStock,
    stockReserved,
    stockMutationBatch,
    lastUpdatedSkus,
    activeWarehouseDescriptor,
    resolvedActiveWarehouse.canonicalKey,
    bodegas,
    productLookupByKey,
  ]);

  const productSearchIndex = useMemo(() => buildProductSearchIndex(products), [products]);
  const autocompleteSuggestions = useMemo(
    () => getAutocompleteSuggestions(productSearchIndex, searchQuery, 8),
    [productSearchIndex, searchQuery]
  );

  const refocusSearchInput = useCallback(() => {
    focusPosSearchInput(activeSearchRef);
  }, [activeSearchRef]);

  const handleAddToCartAndFocus = useCallback(
    (product: Product, cantidad = 1) => {
      onAddToCart(product, cantidad);
      refocusSearchInput();
    },
    [onAddToCart, refocusSearchInput]
  );

  const handleEmitirComandaAndFocus = useCallback(() => {
    onEmitirComanda();
    refocusSearchInput();
  }, [onEmitirComanda, refocusSearchInput]);

  const handleCobrarCajaAndFocus = useCallback(() => {
    onCobrarCaja?.();
    refocusSearchInput();
  }, [onCobrarCaja, refocusSearchInput]);

  // Hook central de atajos de teclado POS (Hito M4: F8, Ctrl+K, F6, F4, F2, F9, Esc)
  const handleToggleViewAction = () => {
    if (propsOnToggleView) {
      propsOnToggleView();
    } else if (onToggleModoCajero) {
      onToggleModoCajero();
    } else if (onOpenComandasQueue) {
      onOpenComandasQueue();
    } else {
      setMobileTab((prev) => (prev === 'catalogo' ? 'carrito' : 'catalogo'));
    }
  };

  const handleSaveDraftAction = () => {
    if (propsOnSaveDraft) {
      propsOnSaveDraft();
      return;
    }
    if (cartItems.length > 0 && !isSubmitting) {
      onEmitirComanda();
    }
  };

  const handleCheckoutAction = () => {
    if (propsOnCheckout) {
      propsOnCheckout();
      return;
    }
    if (cartItems.length > 0 && !isSubmitting) {
      if (onCobrarCaja) {
        onCobrarCaja();
      } else if (propsOnSaveDraft) {
        propsOnSaveDraft();
      } else {
        onEmitirComanda();
      }
    }
  };

  usePOSKeyboardShortcuts(
    {
      onFocusSearch: () => {
        if (mobileTab !== 'catalogo') {
          setMobileTab('catalogo');
        }
        const el =
          searchInputRef?.current ||
          document.querySelector<HTMLInputElement>('#pos-light-product-search-input') ||
          document.querySelector<HTMLInputElement>('[data-testid="pos-light-product-search-input"]') ||
          document.querySelector<HTMLInputElement>('#pos-light-barcode-input');
        if (el) {
          el.focus();
          el.select?.();
        }
      },
      onToggleView: handleToggleViewAction,
      onF9: handleToggleViewAction,
      onCtrlK: handleToggleViewAction,
      onOpenCustomerSelector: () => {
        onOpenClientModal();
      },
      onSaveDraft: handleSaveDraftAction,
      onF6: handleSaveDraftAction,
      onCheckout: handleCheckoutAction,
      onF2: handleCheckoutAction,
      onEscape: () => {
        // Prioridad 1: Cerrar modal de balanza si está abierto
        if (scaleModalProduct) {
          setScaleModalProduct(null);
          return;
        }
        // Prioridad 2: Callback personalizado si fue inyectado
        if (propsOnEscape) {
          propsOnEscape();
          return;
        }
        // Prioridad 3: Limpiar buscador y pistola si tienen contenido
        if (searchQuery || barcodeInput) {
          setSearchQuery('');
          setBarcodeInput('');
          return;
        }
        // Prioridad 4: Desenfocar input activo y normalizar vista
        if (document.activeElement && typeof (document.activeElement as HTMLElement).blur === 'function') {
          (document.activeElement as HTMLElement).blur();
        }
      },
    },
    {
      isEnabled: isKeyboardShortcutsEnabled,
      isModalOpen: Boolean(scaleModalProduct || isSupervisorModalOpen),
      customerSelectorKey: 'F3',
    }
  );

  // Obtener nombre corto del asesor activo
  const activeVendor = vendedores.find((v) => v.id === selectedVendorId);
  const activeVendorName = activeVendor ? activeVendor.corto : 'Asesor Mostrador';

  // Manejar apertura de pesaje manual (Hito M3): evitar doble modal si el host delega externamente
  const handleOpenScaleModal = (product: Product) => {
    if (onOpenScaleModal) {
      onOpenScaleModal(product);
      return;
    }
    setScaleModalProduct(product);
  };

  // Manejar escaneo de código de barras
  const handleBarcodeSubmit = () => {
    if (!barcodeInput.trim()) return;
    const cleanCode = barcodeInput.trim().toLowerCase();
    const found = products.find((p) => {
      const code = (p.codigo_barras || (p as any).barcode || '').toLowerCase();
      const sku = (p.sku || '').toLowerCase();
      return code === cleanCode || sku === cleanCode;
    });

    if (found) {
      if (isProductPesable(found)) {
        handleOpenScaleModal(found);
      } else {
        onAddToCart(found, 1);
        refocusSearchInput();
      }
      setBarcodeInput('');
    } else {
      // Si no es coincidencia exacta, pasar al filtro de búsqueda
      setSearchQuery(barcodeInput.trim());
      setBarcodeInput('');
      refocusSearchInput();
    }
  };

  const handleSelectAutocomplete = (product: Product) => {
    if (isProductPesable(product)) {
      handleOpenScaleModal(product);
    } else {
      onAddToCart(product, 1);
    }
    setSearchQuery('');
    refocusSearchInput();
  };

  return (
    <div 
      data-testid="pos-multivendor-saas-root"
      className="h-full w-full flex-1 min-h-0 min-w-0 flex flex-col rounded-xl bg-slate-100 text-slate-900 font-sans overflow-hidden select-none"
    >
      {/* 1. CABECERA ÚNICA COMPACTA (56px) — Elimina las 5 barras apiladas */}
      <POSMultivendorLightHeader
        vendedores={vendedores}
        selectedVendorId={selectedVendorId}
        onSelectVendor={onSelectVendor}
        pendingCountBySellerId={pendingCountBySellerId}
        barcodeInput={barcodeInput}
        onBarcodeChange={setBarcodeInput}
        onBarcodeSubmit={handleBarcodeSubmit}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        clienteSeleccionado={cliente}
        onOpenClientModal={onOpenClientModal}
        comandasPendientesCount={comandasPendientesCount}
        onOpenComandasQueue={onOpenComandasQueue}
        isModoCajero={isModoCajero}
        onToggleModoCajero={onToggleModoCajero}
        onOpenCashControl={onOpenCashControl}
        onNavigateCaja={onNavigateCaja}
        onClearFilters={() => {
          setSearchQuery('');
          setBarcodeInput('');
        }}
        onClearCart={onClearCart}
        cartCount={cartItems.length}
        suggestions={autocompleteSuggestions}
        onSelectSuggestion={handleSelectAutocomplete}
        stockMap={netStockMap}
        externalSearchInputRef={activeSearchRef}
      />

      {/* 2. PESTAÑAS MÓVILES (Solo visibles en pantallas pequeñas < 1024px) */}
      <div 
        data-testid="pos-mobile-switcher"
        className="flex lg:hidden bg-white border-b border-slate-200 p-1 shrink-0"
      >
        <button
          role="tab"
          type="button"
          aria-selected={mobileTab === 'catalogo'}
          data-testid="pos-mobile-tab-catalogo"
          onClick={() => setMobileTab('catalogo')}
          className={`flex-1 min-h-[44px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
            mobileTab === 'catalogo'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Search size={15} />
          <span>Catálogo</span>
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={mobileTab === 'carrito'}
          data-testid="pos-mobile-tab-carrito"
          onClick={() => setMobileTab('carrito')}
          className={`flex-1 min-h-[44px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
            mobileTab === 'carrito'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <ShoppingCart size={15} />
          <span>Carrito ({cartItems.length})</span>
        </button>
      </div>

      {/* 3. ESPACIO DE TRABAJO PRINCIPAL (75% Catálogo / 25% Carrito o Modo Cajero) */}
      {isModoCajero && modoCajeroWorkspace ? (
        modoCajeroWorkspace
      ) : (
        <main className="flex-1 flex flex-row overflow-hidden min-h-0">
          {/* COLUMNA CATÁLOGO (75% de ancho en Desktop) */}
          <div 
            data-testid="pos-catalog-glass-card"
            className={`flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden ${
              mobileTab === 'catalogo' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <POSMultivendorCatalog
              products={products}
              stockMap={netStockMap}
              warehouseStockMap={warehouseStockMap}
              onAddToCart={handleAddToCartAndFocus}
              onOpenScaleModal={handleOpenScaleModal}
              searchFilter={searchQuery}
            />
          </div>

          {/* COLUMNA CARRITO (25% / 400px en Desktop) */}
          <div 
            className={`h-full min-h-0 overflow-hidden ${
              mobileTab === 'carrito' ? 'flex flex-1 w-full' : 'hidden lg:flex'
            }`}
          >
            <POSMultivendorCart
              items={cartItems}
              onUpdateQuantity={onUpdateQuantity}
              onSetQuantity={onSetQuantity}
              onUpdatePrice={onUpdatePrice}
              onUpdateDiscount={onUpdateDiscount}
              onRemoveItem={onRemoveItem}
              onClearCart={onClearCart}
              subtotal={subtotal}
              descuento={descuento}
              total={total}
              descuentoGlobalTipo={descuentoGlobalTipo}
              descuentoGlobalValor={descuentoGlobalValor}
              onApplyGlobalDiscount={onApplyGlobalDiscount}
              onRemoveGlobalDiscount={onRemoveGlobalDiscount}
              onEmitirComanda={handleEmitirComandaAndFocus}
              onCobrarCaja={onCobrarCaja ? handleCobrarCajaAndFocus : undefined}
              isSubmitting={isSubmitting}
              activeVendorName={activeVendorName}
              cliente={cliente}
              notasDespacho={notasDespacho}
              onNotasDespachoChange={onNotasDespachoChange}
              isModoCajero={isModoCajero}
              onSupervisorModalChange={setIsSupervisorModalOpen}
            />
          </div>
        </main>
      )}

      {/* 4. MODAL TÁCTIL DE PESAJE MANUAL (Hito M3: Trigger Balanza KG) */}
      {scaleModalProduct && (
        <ManualWeightModal
          isOpen={Boolean(scaleModalProduct)}
          producto={scaleModalProduct}
          precioUnitario={
            scaleModalProduct
              ? Number(
                  scaleModalProduct.precio_venta_pos ||
                  (scaleModalProduct as any).precioVenta ||
                  (scaleModalProduct as any).precio ||
                  0
                )
              : 0
          }
          pesoInicial={1.0}
          onClose={() => setScaleModalProduct(null)}
          onConfirm={(product, pesoKg) => {
            onAddToCart(product, pesoKg);
            setScaleModalProduct(null);
            refocusSearchInput();
          }}
        />
      )}
    </div>
  );
};
