import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Swal from 'sweetalert2';
import {
  Users,
  ShoppingBag,
  CheckCircle2,
  Package,
  PlusCircle,
  FileCheck,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { Cliente } from '../../types/erp.types';
import { Producto, useInventoryStore } from '../../store/useInventoryStore';
import { useClientStore } from '../../store/useClientStore';
import { LineaVentaExternaInput } from '../../contracts/b2b.contracts';
import { Pedido } from '../../types/orders.types';
import { b2bIntegrationService } from '../../services/b2bIntegrationService';
import { useAuthStore } from '../../store/useAuthStore';
import { getTenantConfig } from '../../config/tenantConfig';
import {
  filterClientsForTenant,
  filterProductsForTenant,
  resolveB2BProductPrice,
} from '../../services/b2bPricingHelper';
import { B2BClientSelectorStep } from './components/B2BClientSelectorStep';
import { B2BProductCatalogStep } from './components/B2BProductCatalogStep';
import { B2BCartSummaryStep } from './components/B2BCartSummaryStep';

export interface B2BExternalSalesViewProps {
  initialClientes?: Cliente[];
  initialProducts?: Producto[];
  initialStock?: Record<string, Record<string, number>>;
  vendedorId?: string;
  vendedorNombre?: string;
  onNavigateToKanban?: () => void;
}

export const B2BExternalSalesView: React.FC<B2BExternalSalesViewProps> = ({
  initialClientes,
  initialProducts,
  initialStock,
  vendedorId = 'vend-01',
  vendedorNombre = 'Carlos Vendedor',
  onNavigateToKanban,
}) => {
  const activeTenant = useAuthStore((s) => s.activeTenant);
  const tenantId = activeTenant?.id || 'tenant-01';
  const tenantRubro = (activeTenant as any)?.rubro;
  const tenantConfig = getTenantConfig(tenantId, tenantRubro);

  const filteredInitialClientes = useMemo(
    () =>
      initialClientes
        ? filterClientsForTenant(initialClientes, tenantId, tenantRubro, tenantConfig.vertical)
        : undefined,
    [initialClientes, tenantId, tenantRubro, tenantConfig.vertical]
  );

  const filteredInitialProducts = useMemo(
    () =>
      initialProducts
        ? filterProductsForTenant(initialProducts, tenantId, tenantRubro, tenantConfig.vertical)
        : undefined,
    [initialProducts, tenantId, tenantRubro, tenantConfig.vertical]
  );

  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [selectedCliente, setSelectedCliente] = useState<Cliente | null>(null);
  const [formaPago, setFormaPago] = useState<'CONTADO' | 'CREDITO'>('CREDITO');
  const [cartItems, setCartItems] = useState<LineaVentaExternaInput[]>([]);

  // Fecha por defecto mañana
  const defaultFechaEntrega = new Date(Date.now() + 86400000).toISOString().split('T')[0];
  const [fechaEntrega, setFechaEntrega] = useState<string>(defaultFechaEntrega);
  const [jornada, setJornada] = useState<'MANANA' | 'TARDE'>('MANANA');
  const [observaciones, setObservaciones] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [createdOrder, setCreatedOrder] = useState<Pedido | null>(null);
  const [showCancelModal, setShowCancelModal] = useState<boolean>(false);

  const createdOrderRef = useRef<Pedido | null>(null);
  createdOrderRef.current = createdOrder;

  const prevTenantIdRef = useRef<string>(tenantId);

  // Reiniciar flujo para nuevo pedido
  const handleResetForNewOrder = () => {
    setCreatedOrder(null);
    setCurrentStep(1);
    setSelectedCliente(null);
    setCartItems([]);
    setObservaciones('');
    setFormaPago('CREDITO');
    setShowCancelModal(false);
  };

  // Cleanup al desmontar /ventas_b2b si el pedido no fue completado (TASK-067-31)
  useEffect(() => {
    return () => {
      if (!createdOrderRef.current) {
        setCurrentStep(1);
        setSelectedCliente(null);
        setCartItems([]);
        setObservaciones('');
        setFormaPago('CREDITO');
      }
    };
  }, []);

  // Limpiar estado transitorio si cambia el tenant activo durante el flujo
  useEffect(() => {
    if (prevTenantIdRef.current !== tenantId) {
      prevTenantIdRef.current = tenantId;
      handleResetForNewOrder();
    }
  }, [tenantId]);

  // Selección de cliente y recálculo inmediato de precios del carrito (TASK-067-25)
  const handleSelectCliente = (nextCliente: Cliente | null) => {
    setSelectedCliente(nextCliente);
    if (!nextCliente) return;

    setCartItems((prev) => {
      if (prev.length === 0) return prev;
      const catalog = filteredInitialProducts ?? useInventoryStore.getState().products;
      const lastClientPrices = useClientStore.getState().lastClientPrices;

      return prev.map((item) => {
        const matchedProduct = catalog.find(
          (p) => p.sku === item.sku || p.id === item.productoId
        );
        if (!matchedProduct) return item;

        const priceRes = resolveB2BProductPrice(matchedProduct, nextCliente, lastClientPrices);
        if (priceRes.precioUnitario > 0) {
          return {
            ...item,
            precioPactado: priceRes.precioUnitario,
          };
        }
        return item;
      });
    });
  };

  // Manejo de productos en carrito
  const handleAddItem = (item: LineaVentaExternaInput) => {
    setCartItems((prev) => {
      const idx = prev.findIndex((i) => i.sku === item.sku);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = item;
        return updated;
      }
      return [...prev, item];
    });
  };

  const handleRemoveItem = (sku: string) => {
    setCartItems((prev) => prev.filter((i) => i.sku !== sku));
  };

  // Confirmar y Transmitir Pedido
  const handleConfirmOrder = async () => {
    if (!selectedCliente) return;
    if (cartItems.length === 0) return;

    try {
      setIsSubmitting(true);
      const nuevoPedido = await b2bIntegrationService.crearPedidoVentaExternaB2B({
        vendedorId,
        vendedorNombre,
        clienteId: selectedCliente.id,
        clienteNombre: selectedCliente.nombre,
        cliente: selectedCliente,
        bodegaId: '1', // Bodega Principal mandatoria
        formaPago,
        fechaEntrega,
        jornada,
        observaciones,
        lineas: cartItems,
      });

      setCreatedOrder(nuevoPedido);
    } catch (err) {
      console.error('Error al crear pedido de venta externa B2B:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatCOP = (val: number) => {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(val);
  };

  const showCancelButton =
    !createdOrder && (selectedCliente !== null || cartItems.length > 0 || currentStep > 1);
  const isStep2Blocked = !selectedCliente;
  const isStep3Blocked = !selectedCliente || cartItems.length === 0;
  const isStep3Ready = currentStep !== 3 && Boolean(selectedCliente) && cartItems.length > 0;

  return (
    <div className="w-full min-h-screen bg-[#070A10] text-slate-100 p-3 md:p-6 flex flex-col gap-5">
      {/* Barra Superior de la Terminal Móvil */}
      <div className="w-full max-w-4xl mx-auto flex items-center justify-between gap-3 p-4 bg-slate-900/60 backdrop-blur-xl rounded-2xl shadow-xl border border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-sky-500/90 text-slate-950 flex items-center justify-center font-bold shadow-md shadow-sky-500/20 border border-sky-400/20 shrink-0">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg md:text-xl font-black text-white leading-tight truncate">
              Terminal Venta Externa B2B
            </h1>
            <p className="text-xs text-slate-400 font-medium truncate">
              Vendedor: <strong className="text-slate-200">{vendedorNombre}</strong> • Bodega Principal
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {showCancelButton && (
            <button
              type="button"
              data-testid="b2b-btn-cancel-order"
              onClick={() => setShowCancelModal(true)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-rose-500/50 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 font-bold text-xs flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              <span>Cancelar Pedido</span>
            </button>
          )}

          {createdOrder ? (
            <button
              type="button"
              onClick={handleResetForNewOrder}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-300 font-bold text-xs flex items-center gap-1.5 hover:bg-sky-500/25 active:scale-95 transition-all cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Nuevo Pedido</span>
            </button>
          ) : (
            <span className="text-xs font-bold px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>En Línea</span>
            </span>
          )}
        </div>
      </div>

      {/* Pantalla de Confirmación Exitosa (Post-Envío) */}
      {createdOrder ? (
        <div className="w-full max-w-2xl mx-auto p-6 md:p-8 bg-slate-900/60 backdrop-blur-xl rounded-3xl shadow-2xl border border-emerald-500/30 flex flex-col items-center text-center gap-5 animate-in zoom-in-95">
          <div className="w-20 h-20 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shadow-inner">
            <CheckCircle2 className="w-12 h-12" />
          </div>

          <div>
            <span className="text-xs font-bold text-emerald-400 uppercase bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/30">
              {createdOrder.estado === 'PAUSADO_POR_CREDITO'
                ? 'Pendiente de Aprobación de Cartera'
                : 'Enviado a Bodega Principal'}
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-white mt-2">
              Pedido Creado con Éxito
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Consecutivo oficial generado e inmutablemente registrado.
            </p>
          </div>

          <div className="w-full bg-slate-950/60 p-5 rounded-2xl border border-white/10 flex flex-col gap-2.5 text-left text-sm">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-slate-400 font-medium">Número de Pedido:</span>
              <strong className="text-base font-black text-cyan-400">{createdOrder.numeroPedido}</strong>
            </div>
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-slate-400 font-medium">Cliente:</span>
              <strong className="text-slate-200">{selectedCliente?.nombre}</strong>
            </div>
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-slate-400 font-medium">Total Factura Estimado:</span>
              <strong className="text-base font-black font-mono text-emerald-400">
                {formatCOP(createdOrder.totalFinal)}
              </strong>
            </div>
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-slate-400 font-medium">Fecha de Entrega:</span>
              <strong className="text-slate-200">
                {createdOrder.fechaEntrega} ({createdOrder.jornada})
              </strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-medium">Estado Inicial:</span>
              <span
                className={`text-xs font-black px-2.5 py-0.5 rounded-full ${
                  createdOrder.estado === 'PAUSADO_POR_CREDITO'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                    : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                }`}
              >
                {createdOrder.estado}
              </span>
            </div>
          </div>

          <div className="w-full flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={handleResetForNewOrder}
              className="flex-1 h-14 rounded-2xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-black text-base flex items-center justify-center gap-2 shadow-lg shadow-cyan-600/30 active:scale-95 transition-all cursor-pointer"
            >
              <PlusCircle className="w-5 h-5" />
              <span>REGISTRAR OTRO PEDIDO</span>
            </button>

            {onNavigateToKanban && (
              <button
                type="button"
                onClick={onNavigateToKanban}
                className="h-14 px-6 rounded-2xl border border-white/10 bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer"
              >
                <span>VER TABLERO</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Stepper Táctil Superior (3 Pasos) */}
          <div className="w-full max-w-4xl mx-auto grid grid-cols-3 gap-2">
            {[
              { step: 1, label: '1. Cliente', testId: 'b2b-stepper-step-1', icon: Users },
              { step: 2, label: '2. Catálogo', testId: 'b2b-stepper-step-2', icon: Package },
              { step: 3, label: '3. Resumen', testId: 'b2b-stepper-step-3', icon: FileCheck },
            ].map((s) => {
              const Icon = s.icon;
              const isCurrent = currentStep === s.step;
              const isDone = currentStep > s.step;
              const isBlocked =
                (s.step === 2 && isStep2Blocked) || (s.step === 3 && isStep3Blocked);
              const isStep3Highlighted = s.step === 3 && isStep3Ready;

              return (
                <button
                  key={s.step}
                  data-testid={s.testId}
                  type="button"
                  disabled={s.step === 2 && isStep2Blocked}
                  aria-disabled={s.step === 3 ? isStep3Blocked : undefined}
                  onClick={() => {
                    if (s.step === 1) {
                      setCurrentStep(1);
                      return;
                    }
                    if (s.step === 2) {
                      if (selectedCliente) setCurrentStep(2);
                      return;
                    }
                    if (s.step === 3) {
                      if (isStep3Blocked) {
                        Swal.fire({
                          toast: true,
                          position: 'top-end',
                          icon: 'warning',
                          title: 'Agregue al menos un producto para continuar',
                          showConfirmButton: false,
                          timer: 2500,
                        });
                        return;
                      }
                      setCurrentStep(3);
                    }
                  }}
                  className={`min-h-[48px] p-2.5 md:p-3 rounded-xl border font-bold text-xs md:text-sm flex items-center justify-center gap-2 transition-all ${
                    isCurrent
                      ? 'border-sky-500/80 bg-sky-950/40 text-sky-200 shadow-md shadow-sky-900/20 cursor-pointer'
                      : isDone
                      ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300 cursor-pointer'
                      : isStep3Highlighted
                      ? 'border-sky-500/60 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 cursor-pointer'
                      : isBlocked
                      ? 'border-white/10 bg-slate-900/40 text-slate-500 opacity-60 cursor-not-allowed'
                      : 'border-white/10 bg-slate-900/40 text-slate-400 hover:text-slate-200 cursor-pointer'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{s.label}</span>
                  {isDone && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                </button>
              );
            })}
          </div>

          {/* Renderizado del Paso Activo */}
          {currentStep === 1 && (
            <B2BClientSelectorStep
              selectedCliente={selectedCliente}
              onSelectCliente={handleSelectCliente}
              formaPago={formaPago}
              onChangeFormaPago={setFormaPago}
              onNext={() => setCurrentStep(2)}
              clientesList={filteredInitialClientes}
            />
          )}

          {currentStep === 2 && (
            <B2BProductCatalogStep
              selectedCliente={selectedCliente}
              cartItems={cartItems}
              onAddItem={handleAddItem}
              onRemoveItem={handleRemoveItem}
              onNext={() => setCurrentStep(3)}
              onBack={() => setCurrentStep(1)}
              productsList={filteredInitialProducts}
              stockMap={initialStock}
            />
          )}

          {currentStep === 3 && selectedCliente && (
            <B2BCartSummaryStep
              selectedCliente={selectedCliente}
              cartItems={cartItems}
              formaPago={formaPago}
              fechaEntrega={fechaEntrega}
              onChangeFechaEntrega={setFechaEntrega}
              jornada={jornada}
              onChangeJornada={setJornada}
              observaciones={observaciones}
              onChangeObservaciones={setObservaciones}
              onRemoveItem={handleRemoveItem}
              onBack={() => setCurrentStep(2)}
              onConfirmOrder={handleConfirmOrder}
              isSubmitting={isSubmitting}
            />
          )}
        </>
      )}

      {/* Modal Portalizado de Confirmación de Cancelación (TASK-067-32) */}
      {showCancelModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="b2b-modal-cancel-order"
            className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div className="bg-[#111827] border border-white/15 rounded-2xl max-w-md w-full p-5 md:p-6 shadow-2xl text-slate-100 flex flex-col gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-white">¿Cancelar Pedido en Curso?</h3>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    Se descartará el cliente seleccionado, los productos del carrito y las
                    observaciones actuales, regresando al Paso 1.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  data-testid="b2b-btn-keep-order"
                  onClick={() => setShowCancelModal(false)}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-white/15 bg-slate-900 hover:bg-slate-800 text-slate-200 font-bold text-sm cursor-pointer"
                >
                  Seguir Editando
                </button>
                <button
                  type="button"
                  data-testid="b2b-btn-confirm-cancel-order"
                  onClick={() => {
                    handleResetForNewOrder();
                    setShowCancelModal(false);
                  }}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-sm cursor-pointer"
                >
                  Sí, Cancelar Pedido
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
