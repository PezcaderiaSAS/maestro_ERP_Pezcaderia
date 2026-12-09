import React, { useEffect, useMemo, useState } from 'react';
import { Wifi, WifiOff, UploadCloud, ShoppingCart, AlertCircle, CheckCircle2, Package } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { useInventoryStore } from '../../store/useInventoryStore';
import { useCashStore } from '../../store/useCashStore';
import { useWarehouseStore } from '../../store/useWarehouseStore';
import { useOutboxSyncStore } from '../../stores/useOutboxSyncStore';
import { cashService } from '../../services/cashService';
import { saleLifecycleService } from '../../services/saleLifecycleService';
import { filterProductsForTenant } from '../../services/b2bPricingHelper';
import { getTenantConfig } from '../../config/tenantConfig';
import { getWarehouseStockQuantity, resolveWarehouseKey } from '../../utils/warehouseKeyResolver';

export const PosDashboard: React.FC = () => {
  const activeTenant = useAuthStore((s) => s.activeTenant);
  const currentUser = useAuthStore((s) => s.currentUser);
  const rawProducts = useInventoryStore((s) => s.products);
  const stock = useInventoryStore((s) => s.stock);
  const stockReserved = useInventoryStore((s) => s.stockReserved);
  const turnoActivo = useCashStore((s) => s.turnoActivo);
  const bodegas = useWarehouseStore((s) => s.bodegas);
  const primaryBodega = useWarehouseStore((s) => s.getPrimaryBodega());

  const activeTransactions = useOutboxSyncStore((s) => s.activeTransactions);
  const dlqTransactions = useOutboxSyncStore((s) => s.dlqTransactions);
  const networkStatus = useOutboxSyncStore((s) => s.networkStatus);
  const isSyncing = useOutboxSyncStore((s) => s.isSyncing);

  const tenantId = activeTenant?.id || 'tenant-01';
  const tenantRubro = (activeTenant as any)?.rubro;
  const tenantConfig = useMemo(() => getTenantConfig(tenantId, tenantRubro), [tenantId, tenantRubro]);
  const resolvedWh = useMemo(
    () => resolveWarehouseKey(primaryBodega, bodegas),
    [primaryBodega, bodegas]
  );
  const realTurno = useMemo(
    () =>
      (turnoActivo && turnoActivo.estado === 'ABIERTO' ? turnoActivo : null) ||
      cashService.getTurnos().find((t) => t.estado === 'ABIERTO') ||
      null,
    [turnoActivo]
  );

  const tenantProducts = useMemo(
    () =>
      filterProductsForTenant(rawProducts || [], tenantId, tenantRubro, tenantConfig.vertical).filter(
        (p) => p.activo !== false && Number(p.precio_venta_pos || 0) > 0
      ),
    [rawProducts, tenantId, tenantRubro, tenantConfig.vertical]
  );

  const [selectedSku, setSelectedSku] = useState<string>('');
  const [cantidad, setCantidad] = useState<number>(1);
  const [metodoPago, setMetodoPago] = useState<'EFECTIVO' | 'DATAFONO' | 'TRANSFERENCIA'>('EFECTIVO');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    void useOutboxSyncStore.getState().init(tenantId);
  }, [tenantId]);

  useEffect(() => {
    if (tenantProducts.length > 0 && !tenantProducts.some((p) => p.sku === selectedSku)) {
      setSelectedSku(tenantProducts[0].sku);
    }
  }, [tenantProducts, selectedSku]);

  const selectedProduct = useMemo(
    () => tenantProducts.find((p) => p.sku === selectedSku) || null,
    [tenantProducts, selectedSku]
  );

  const availableNetStock = useMemo(() => {
    if (!selectedProduct) return 0;
    if (selectedProduct.control_inventario === false) return 9999;
    const phys = getWarehouseStockQuantity(stock, selectedProduct.sku, resolvedWh.bodegaNombre, bodegas);
    const res = getWarehouseStockQuantity(stockReserved, selectedProduct.sku, resolvedWh.bodegaNombre, bodegas);
    return Math.max(0, phys - res);
  }, [selectedProduct, stock, stockReserved, resolvedWh.bodegaNombre, bodegas]);

  const computedTotal = useMemo(() => {
    if (!selectedProduct) return 0;
    return Math.round(Number(selectedProduct.precio_venta_pos || 0) * Math.max(0, cantidad));
  }, [selectedProduct, cantidad]);

  const isOnline = networkStatus !== 'OFFLINE' && (typeof navigator === 'undefined' || navigator.onLine !== false);
  const pendingCount = activeTransactions.length;

  const handleVenta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || !selectedProduct || cantidad <= 0) return;

    if (!realTurno?.id) {
      setStatusMessage('Debe abrir un Turno de Caja antes de registrar ventas.');
      return;
    }

    if (selectedProduct.control_inventario !== false && availableNetStock < cantidad) {
      setStatusMessage(`Stock insuficiente para ${selectedProduct.nombre}. Disponible: ${availableNetStock}`);
      return;
    }

    setIsSubmitting(true);
    try {
      const vendedorId = currentUser?.id || 'usr-pos-offline';
      const vendedorNombre = currentUser?.nombre || 'Cajero POS';
      const unitPrice = Number(selectedProduct.precio_venta_pos || 0);
      const idempotencyKey = `pos-off-${tenantId}-${selectedProduct.sku}-${cantidad}-${Date.now()}`;

      const saleRes = await saleLifecycleService.confirmarVentaUnificada({
        idempotencyKey,
        tenantId,
        origen: 'POS_DIRECTO',
        bodegaId: resolvedWh.bodegaId,
        bodegaNombre: resolvedWh.bodegaNombre,
        cajaId: realTurno.cajaId,
        turnoId: realTurno.id,
        terminalId: 'POS-OFFLINE-01',
        vendedorId,
        vendedorNombre,
        cajeroId: vendedorId,
        cajeroNombre: vendedorNombre,
        clienteNombre: 'Consumidor Final',
        clienteIdentificacion: '22222222',
        items: [
          {
            productoId: selectedProduct.id,
            sku: selectedProduct.sku,
            nombre: selectedProduct.nombre,
            cantidad,
            precioLista: unitPrice,
            descuentoPct: 0,
            precioFinal: unitPrice,
            subtotal: computedTotal,
            costoUnitario: Number(selectedProduct.precio_compra || 0),
            unidad: (selectedProduct.unidadMedida || 'kg') as any,
          },
        ],
        subtotal: computedTotal,
        descuentoTotal: 0,
        totalFinal: computedTotal,
        pagos: [{ metodoPago, monto: computedTotal }],
        efectivoRecibido: metodoPago === 'EFECTIVO' ? computedTotal : undefined,
        isMockMode: import.meta.env.MODE === 'test' ? undefined : false,
      });

      if (!saleRes.ok) {
        setStatusMessage(saleRes.error || 'No se pudo registrar la venta en POS Offline.');
        return;
      }

      if (!isOnline && saleRes.ventaId) {
        await useOutboxSyncStore.getState().encolarTransaccion('VENTA_POS_DIRECTA', saleRes.ventaId, {
          tenantId,
          turnoId: realTurno.id,
          terminalId: 'POS-OFFLINE-01',
          vendedorId,
          vendedorNombre,
          bodegaId: resolvedWh.bodegaId,
          bodegaNombre: resolvedWh.bodegaNombre,
          montoTotal: computedTotal,
          metodoPago,
          pagos: [{ metodoPago, monto: computedTotal }],
          items: [
            {
              productoId: selectedProduct.id,
              sku: selectedProduct.sku,
              nombre: selectedProduct.nombre,
              cantidad,
              precioLista: unitPrice,
              precioFinal: unitPrice,
              subtotal: computedTotal,
            },
          ],
        });
      }

      setStatusMessage(
        `Venta ${saleRes.consecutivoFactura || ''} (${selectedProduct.nombre} x ${cantidad}) registrada por $${computedTotal.toLocaleString('es-CO')}`
      );
      setCantidad(1);

      if (isOnline && useOutboxSyncStore.getState().activeTransactions.length > 0) {
        await handleTriggerSync();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTriggerSync = async () => {
    const res = await useOutboxSyncStore.getState().sincronizarPendientes();
    if (res.processed > 0) {
      setStatusMessage(
        `Sincronización: ${res.succeeded} exitosas, ${res.retriable} en reintento, ${res.dlq} en DLQ.`
      );
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto p-6 bg-slate-50 min-h-screen" data-testid="pos-offline-dashboard">
      {/* Header / Network Status */}
      <header className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-sm mb-6">
        <div className="flex items-center space-x-3">
          <div className="p-2 bg-indigo-50 rounded-xl border border-indigo-100">
            <ShoppingCart className="w-6 h-6 text-indigo-600" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">POS Resiliente Offline</h1>
            <p className="text-xs text-slate-500">
              {activeTenant?.razonSocial || tenantId} • Cola Outbox IndexedDB
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-2">
            {isOnline ? (
              <span className="flex items-center text-sm font-medium text-emerald-600 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                <Wifi className="w-4 h-4 mr-1.5" /> En línea
              </span>
            ) : (
              <span className="flex items-center text-sm font-medium text-rose-600 bg-rose-50 px-3 py-1 rounded-full border border-rose-200">
                <WifiOff className="w-4 h-4 mr-1.5 animate-pulse" /> Fuera de línea
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleTriggerSync()}
            disabled={pendingCount === 0 || isSyncing || !isOnline}
            className={`flex items-center px-4 py-2 rounded-xl font-medium text-sm transition-all min-h-[44px] ${
              pendingCount > 0 && isOnline
                ? 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-md shadow-indigo-500/20'
                : 'bg-slate-100 text-slate-400 cursor-not-allowed'
            }`}
          >
            <UploadCloud className={`w-4 h-4 mr-2 ${isSyncing ? 'animate-bounce' : ''}`} />
            {isSyncing ? 'Sincronizando...' : `Sincronizar (${pendingCount})`}
          </button>
        </div>
      </header>

      {statusMessage && (
        <div className="mb-4 p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-sm text-indigo-900 font-medium">
          {statusMessage}
        </div>
      )}

      {!realTurno && (
        <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-300 text-sm text-amber-900 font-semibold">
          ⚠ Caja cerrada: abre un Turno de Caja para registrar ventas en POS Offline.
        </div>
      )}

      {/* Main Content */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Formulario de Venta Real Offline-First */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xl">
          <h2 className="text-lg font-bold text-slate-900 mb-4">Registrar Venta en Cola Outbox</h2>

          {tenantProducts.length === 0 ? (
            <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center text-slate-500 space-y-2">
              <Package className="w-8 h-8 mx-auto text-slate-400" />
              <p className="text-sm font-medium">No hay productos cargados en el catálogo del tenant.</p>
            </div>
          ) : (
            <form onSubmit={(e) => void handleVenta(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-slate-700">Producto ({tenantProducts.length})</label>
                <select
                  value={selectedSku}
                  onChange={(e) => setSelectedSku(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                >
                  {tenantProducts.map((p) => (
                    <option key={p.sku} value={p.sku}>
                      {p.nombre} ({p.sku}) — ${Number(p.precio_venta_pos || 0).toLocaleString('es-CO')}
                    </option>
                  ))}
                </select>
                {selectedProduct && (
                  <p className="text-xs text-slate-500">
                    Stock neto disponible: <strong>{availableNetStock}</strong> {selectedProduct.unidadMedida || 'und'}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700">Cantidad</label>
                  <input
                    type="number"
                    value={cantidad}
                    onChange={(e) => setCantidad(Math.max(1, Number(e.target.value)))}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900 font-mono text-base"
                    min="1"
                    step="1"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700">Método</label>
                  <select
                    value={metodoPago}
                    onChange={(e) => setMetodoPago(e.target.value as any)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900 text-sm"
                  >
                    <option value="EFECTIVO">Efectivo</option>
                    <option value="DATAFONO">Datáfono</option>
                    <option value="TRANSFERENCIA">Transferencia</option>
                  </select>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-600">Total Venta</span>
                <span className="text-xl font-bold font-mono text-emerald-700">
                  ${computedTotal.toLocaleString('es-CO')}
                </span>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !realTurno || !selectedProduct || computedTotal <= 0}
                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-base shadow-md shadow-emerald-500/20 transition-all disabled:opacity-50 min-h-[44px]"
              >
                {isSubmitting ? 'Procesando...' : 'Registrar y Encolar Venta'}
              </button>
            </form>
          )}
        </div>

        {/* Panel de Estado Offline/Outbox */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xl flex flex-col justify-between space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 mb-4">Estado del Motor Offline</h2>
            <div className="space-y-3">
              <div className="flex items-start p-4 bg-slate-50 border border-slate-100 rounded-xl">
                <CheckCircle2 className="w-5 h-5 text-indigo-500 mt-0.5 mr-3 flex-shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-slate-800">Outbox Multi-Tenant Activo</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Tenant: <span className="font-mono">{tenantId}</span> • Persistencia IndexedDB
                  </p>
                </div>
              </div>

              <div className="flex items-start p-4 bg-amber-50 border border-amber-100 rounded-xl">
                <AlertCircle className="w-5 h-5 text-amber-500 mt-0.5 mr-3 flex-shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-amber-800">Transacciones Pendientes: {pendingCount}</p>
                  <p className="text-xs text-amber-700 mt-1">
                    {dlqTransactions.length > 0
                      ? `${dlqTransactions.length} transacción(es) aisladas en DLQ para revisión.`
                      : 'Se sincronizarán automáticamente con Supabase al recuperar red.'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {activeTransactions.length > 0 && (
            <div className="border-t border-slate-200 pt-3">
              <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Cola Reciente</p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {activeTransactions.slice(0, 5).map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="font-mono text-slate-700">{tx.tipoOperacion}</span>
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">{tx.estado}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
