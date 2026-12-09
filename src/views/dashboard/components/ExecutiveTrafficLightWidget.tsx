import React, { useMemo } from 'react';
import {
  Wallet,
  Truck,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  CheckCircle,
  Clock,
} from 'lucide-react';
import { useAppStore } from '../../../store/useAppStore';
import { useOrderStore } from '../../../store/useOrderStore';
import { useInventoryStore } from '../../../store/useInventoryStore';
import { useCashStore } from '../../../store/useCashStore';
import { cashService, calcularResumenContableTurno } from '../../../services/cashService';
import { AppRouteId } from '../../../routes/AppRoute';
import { useAuthStore } from '../../../store/useAuthStore';
import { getTenantConfig } from '../../../config/tenantConfig';

export interface ExecutiveTrafficLightWidgetProps {
  cajaDisponibleOverride?: number;
  pedidosListosOverride?: number;
  pedidosEnRutaOverride?: number;
  stockCriticoOverride?: number;
  onNavigate?: (route: AppRouteId) => void;
}

function formatMontoCOP(valor: number): string {
  const limpio = Math.abs(valor) < 0.005 ? 0 : Math.round(valor);
  return `$${limpio.toLocaleString('es-CO')}`;
}

export function ExecutiveTrafficLightWidget({
  cajaDisponibleOverride,
  pedidosListosOverride,
  pedidosEnRutaOverride,
  stockCriticoOverride,
  onNavigate,
}: ExecutiveTrafficLightWidgetProps) {
  const setCurrentView = useAppStore((s) => s.setCurrentView);
  const activeTenant = useAuthStore((s) => s.activeTenant);
  const quotations = useOrderStore((s) => s.quotations);
  const ventasStore = useOrderStore((s) => s.ventas);
  const turnoActivoStore = useCashStore((s) => s.turnoActivo);
  const products = useInventoryStore((s) => s.products);
  const stock = useInventoryStore((s) => s.stock);

  const tenantCfg = getTenantConfig(activeTenant?.id, (activeTenant as any)?.rubro);

  const handleNavigate = (route: AppRouteId) => {
    if (onNavigate) {
      onNavigate(route);
    } else {
      setCurrentView(route);
    }
  };

  // 1. Cálculo y Conciliación de Caja Disponible (Base + Ventas - Egresos)
  const { cajaDisponible, baseInicial, ventasTurno, egresosTurno } = useMemo(() => {
    try {
      const turnos = cashService.getTurnos();
      const turnoActivo =
        (turnoActivoStore && turnoActivoStore.estado === 'ABIERTO' ? turnoActivoStore : null) ||
        turnos.find((t) => t.estado === 'ABIERTO');
      if (turnoActivo) {
        const movimientos =
          typeof cashService.getMovimientos === 'function'
            ? cashService.getMovimientos(turnoActivo.id)
            : [];
        const resumen = calcularResumenContableTurno(turnoActivo, movimientos);
        const saldoTurno =
          turnoActivo.saldoTeoricoGlobal ||
          turnoActivo.totalEfectivo ||
          turnoActivo.baseInicial ||
          resumen.saldoTeoricoEsperado ||
          0;

        if (movimientos.length > 0) {
          return {
            cajaDisponible: cajaDisponibleOverride !== undefined ? cajaDisponibleOverride : saldoTurno,
            baseInicial: resumen.baseInicial,
            ventasTurno: resumen.totalIngresos,
            egresosTurno: resumen.totalEgresos,
          };
        }

        const baseFallback = turnoActivo.baseInicial ?? 0;
        const egresosFallback = 0;
        const ventasFallback = Math.max(0, saldoTurno - baseFallback);

        return {
          cajaDisponible: cajaDisponibleOverride !== undefined ? cajaDisponibleOverride : saldoTurno,
          baseInicial: baseFallback,
          ventasTurno: ventasFallback,
          egresosTurno: egresosFallback,
        };
      }
    } catch {
      // Fallback seguro
    }

    const totalFallback = cajaDisponibleOverride !== undefined ? cajaDisponibleOverride : 0;
    return {
      cajaDisponible: totalFallback,
      baseInicial: 0,
      ventasTurno: totalFallback,
      egresosTurno: 0,
    };
  }, [cajaDisponibleOverride, turnoActivoStore]);

  // 2. Cálculo de Pedidos Listos y En Ruta
  const { pedidosListos, pedidosEnRuta, totalTransito } = useMemo(() => {
    if (pedidosListosOverride !== undefined && pedidosEnRutaOverride !== undefined) {
      return {
        pedidosListos: pedidosListosOverride,
        pedidosEnRuta: pedidosEnRutaOverride,
        totalTransito: pedidosListosOverride + pedidosEnRutaOverride,
      };
    }
    const seenIds = new Set<string>();
    const combinedOrders: Array<{ id?: string; estado?: string }> = [];
    for (const q of quotations) {
      if (q?.id) seenIds.add(q.id);
      combinedOrders.push(q);
    }
    for (const v of ventasStore) {
      if ((v as any)?.id && seenIds.has((v as any).id)) continue;
      combinedOrders.push(v as any);
    }

    const listos = combinedOrders.filter((q) => q.estado && ['LISTO', 'Listo', 'listo'].includes(q.estado)).length;
    const enRuta = combinedOrders.filter((q) =>
      q.estado && ['EN_DESPACHO', 'En Despacho', 'en_despacho'].includes(q.estado)
    ).length;
    return {
      pedidosListos: listos,
      pedidosEnRuta: enRuta,
      totalTransito: listos + enRuta,
    };
  }, [quotations, ventasStore, pedidosListosOverride, pedidosEnRutaOverride]);

  // 3. Cálculo de Productos con Stock Crítico
  const stockCriticoCount = useMemo(() => {
    if (stockCriticoOverride !== undefined) {
      return stockCriticoOverride;
    }
    if (!products || products.length === 0) return 0;

    let criticos = 0;
    products.forEach((p) => {
      if (!p.activo || p.control_inventario === false) return;
      const buffer = p.buffer_seguridad ?? 10;
      const totalStock = Object.values(stock || {}).reduce(
        (acc, bodegaMap) => acc + (bodegaMap[p.sku] || 0),
        0
      );
      if (totalStock <= buffer) {
        criticos++;
      }
    });
    return criticos;
  }, [products, stock, stockCriticoOverride]);

  return (
    <div
      data-testid="executive-traffic-light-widget"
      className="bg-slate-900/85 backdrop-blur-2xl border border-white/12 rounded-2xl p-3.5 md:p-4 shadow-xl flex flex-col gap-3 animate-fade-in text-slate-200"
    >
      {/* Cabecera del Semáforo */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 border-b border-white/10 pb-2">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-cyan-500/10 text-cyan-400 rounded-lg border border-cyan-500/20 shadow-xs">
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <h3 className="text-sm md:text-base font-black text-white tracking-tight m-0">
              Semáforo Operativo Ejecutivo
            </h3>
            <p className="text-[11px] text-slate-400 font-medium m-0">
              Monitoreo ejecutivo de caja, despachos e inventario en tiempo real.
            </p>
          </div>
        </div>
      </div>

      {/* Grid de 3 Tarjetas de Semáforo Táctil (>= 56px de altura táctil) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 md:gap-3">
        {/* SEMÁFORO 1: CAJA DISPONIBLE HOY */}
        <button
          type="button"
          data-testid="traffic-light-caja"
          onClick={() => handleNavigate(AppRouteId.CASH_DESK)}
          className="min-h-[100px] p-3.5 rounded-xl border border-white/10 bg-slate-900/60 hover:bg-slate-800/80 hover:border-white/20 transition-all cursor-pointer touch-manipulation active:scale-95 text-left flex flex-col justify-between group shadow-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center border shadow-xs shrink-0 ${
                  cajaDisponible > 0
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20'
                    : 'bg-amber-500/15 text-amber-400 border-amber-500/20'
                }`}
              >
                <Wallet className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 block">
                  1. Caja Disponible Hoy
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    cajaDisponible > 0
                      ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                      : 'bg-amber-500/10 text-amber-300 border border-amber-500/20'
                  }`}
                >
                  {cajaDisponible > 0 ? (
                    <>
                      <CheckCircle className="w-3 h-3 text-emerald-400" /> Caja Operativa
                    </>
                  ) : (
                    <>
                      <Clock className="w-3 h-3 text-amber-400" /> Sin Movimientos
                    </>
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="my-2">
            <div className="text-xl sm:text-2xl font-black font-sans tabular-nums text-white tracking-tight">
              {formatMontoCOP(cajaDisponible)}
            </div>
            <span
              data-testid="caja-disponible-desglose"
              className="text-[11px] text-slate-400 font-medium font-sans tabular-nums block truncate"
              title={`Base: ${formatMontoCOP(baseInicial)} · Ventas: ${formatMontoCOP(ventasTurno)} · Egresos: ${formatMontoCOP(egresosTurno)}`}
            >
              Base: {formatMontoCOP(baseInicial)} · Ventas: {formatMontoCOP(ventasTurno)} · Egresos: {formatMontoCOP(egresosTurno)}
            </span>
          </div>

          <div
            data-testid="traffic-light-caja-cta"
            className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] font-bold text-emerald-400 group-hover:underline"
          >
            <span>Abrir Arqueo & Caja</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform shrink-0" />
          </div>
        </button>

        {/* SEMÁFORO 2: PEDIDOS B2B LISTOS / EN RUTA */}
        <button
          type="button"
          data-testid="traffic-light-despachos"
          onClick={() => handleNavigate(AppRouteId.ORDERS_KANBAN)}
          className="min-h-[100px] p-3.5 rounded-xl border border-white/10 bg-slate-900/60 hover:bg-slate-800/80 hover:border-white/20 transition-all cursor-pointer touch-manipulation active:scale-95 text-left flex flex-col justify-between group shadow-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center border shadow-xs shrink-0 ${
                  totalTransito > 0
                    ? 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30'
                    : 'bg-white/5 text-slate-300 border-white/10'
                }`}
              >
                <Truck className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 block">
                  2. Despachos B2B
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    totalTransito > 0
                      ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  }`}
                >
                  {totalTransito > 0 ? (
                    <>
                      <Clock className="w-3 h-3 text-indigo-400" /> En Alistamiento / Ruta
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3 h-3 text-emerald-400" /> Despachos al Día
                    </>
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="my-2">
            <div className="text-xl sm:text-2xl font-black font-sans tabular-nums text-white tracking-tight">
              {totalTransito} Pedidos
            </div>
            <span className="text-[11px] text-slate-400 font-medium font-sans tabular-nums block">
              {tenantCfg.labels.transitSummary(pedidosListos, pedidosEnRuta)}
            </span>
          </div>

          <div
            data-testid="traffic-light-despachos-cta"
            className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] font-bold text-indigo-400 group-hover:underline"
          >
            <span>Ir a Despachos</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform shrink-0" />
          </div>
        </button>

        {/* SEMÁFORO 3: ALERTAS DE STOCK CRÍTICO (WCAG 2.2 AAA HIGH CONTRAST) */}
        <button
          type="button"
          data-testid="traffic-light-stock"
          onClick={() => handleNavigate(AppRouteId.INVENTORY)}
          className={`min-h-[100px] p-3.5 rounded-xl border transition-all cursor-pointer touch-manipulation active:scale-95 text-left flex flex-col justify-between group shadow-md bg-slate-900/90 backdrop-blur-xl ${
            stockCriticoCount > 0
              ? 'border-rose-500/40 hover:border-rose-400/60'
              : 'border-emerald-500/40 hover:border-emerald-400/60'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center border shadow-xs shrink-0 ${
                  stockCriticoCount > 0
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                }`}
              >
                {stockCriticoCount > 0 ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : (
                  <CheckCircle className="w-4 h-4" />
                )}
              </div>
              <div>
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-300 block">
                  3. Stock en {tenantCfg.vertical === 'seafood' ? 'Cuarto Frío' : 'Bodega'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    stockCriticoCount > 0
                      ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  }`}
                >
                  {stockCriticoCount > 0 ? (
                    <>
                      <AlertTriangle className="w-3 h-3 text-rose-300" /> Reposición Requerida
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-3 h-3 text-emerald-400" /> Nivel Óptimo
                    </>
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="my-2">
            <div className="text-xl sm:text-2xl font-black font-sans tabular-nums tracking-tight text-white">
              {stockCriticoCount > 0
                ? `${stockCriticoCount} Productos Bajo Buffer`
                : 'Sin Quiebres de Stock'}
            </div>
            <span className="text-[11px] text-slate-300 font-medium font-sans block">
              {stockCriticoCount > 0
                ? 'Requieren compra o traslado urgente'
                : 'Inventario suficiente para operación'}
            </span>
          </div>

          <div
            data-testid="traffic-light-stock-cta"
            className={`pt-2 border-t border-white/10 flex items-center justify-between text-[11px] font-bold group-hover:underline ${
              stockCriticoCount > 0 ? 'text-rose-300' : 'text-emerald-400'
            }`}
          >
            <span>Inspeccionar {tenantCfg.vertical === 'seafood' ? 'Cuarto Frío' : 'Bodega'}</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform shrink-0" />
          </div>
        </button>
      </div>
    </div>
  );
}
