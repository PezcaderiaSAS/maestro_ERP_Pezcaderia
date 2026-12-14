import React, { useState, useEffect, useMemo } from 'react';
import {
  Wallet,
  Sparkles,
  ArrowRightLeft,
  Upload,
  Download,
  Lock,
  Unlock,
  AlertTriangle,
  Truck,
  Fish,
  Snowflake,
  ShoppingCart,
  Receipt,
  Filter,
  Layers,
  Eye,
  User,
  FileText,
} from 'lucide-react';
import {
  cashService,
  getCategoriasGastos,
  calcularResumenContableTurno,
  evaluarAntiguedadTurno,
  esMismoDiaLocal,
} from '../../services/cashService';
import { Caja, TurnoCaja, MovimientoCaja, CajaMovimiento, CategoriaGastoConfig, FlujoCajaTurnoResumen } from '../../types/cash.types';
import Swal from 'sweetalert2';
import ArqueoCajaModal from './components/ArqueoCajaModal';
import TrasladoDineroModal from './components/TrasladoDineroModal';
import { EgresoOperativoModal } from './components/EgresoOperativoModal';
import { RegisterCashOutflowModal } from './components/RegisterCashOutflowModal';
import { CashFlowPanel } from './components/CashFlowPanel';
import { AperturaCajaModal } from '../pos/components/AperturaCajaModal';
import { CashierKanbanView } from '../pos/components/CashierKanbanView';
import { useWarehouseStore } from '../../store/useWarehouseStore';
import { useCashStore } from '../../store/useCashStore';

const EMPTY_CAJA_MOVIMIENTOS: CajaMovimiento[] = [];

const LOCAL_EMPTY_FLUJO_CAJA_RESUMEN: FlujoCajaTurnoResumen = {
  baseInicial: 0,
  ingresosEfectivo: 0,
  egresosEfectivo: 0,
  egresosNoEfectivo: 0,
  totalIngresos: 0,
  totalGastosYSalidas: 0,
  efectivoTeoricoEnCaja: 0,
  flujoNetoTurno: 0,
  cantidadIngresosActivos: 0,
  cantidadEgresosActivos: 0,
  cantidadAnulados: 0,
};
import { useAppStore } from '../../store/useAppStore';
import { useAuthStore } from '../../store/useAuthStore';
import { getTenantConfig, type CashRegisterMode } from '../../config/tenantConfig';
import { formatCOP, formatIngresoCOP, formatEgresoCOP } from '../../utils/formatters';

export interface CashRegisterModeState {
  isSingleCashMode: boolean;
  isMultiCaja: boolean;
  showBodegaSelector: boolean;
  showCajaSelector: boolean;
  showTransferAction: boolean;
}

/**
 * Resuelve la coherencia entre el modo Caja Única vs Multi-Caja según la configuración
 * del tenant y las cajas/bodegas activas disponibles (TASK-066-28 / ERP-UX-028 / CH-TEN-05).
 */
export function resolveCashRegisterMode(
  cajasActivas: readonly Caja[],
  bodegasActivas: readonly { activa?: boolean }[],
  configuredMode: CashRegisterMode = 'auto'
): CashRegisterModeState {
  const activeWarehousesCount = bodegasActivas.filter((b) => b.activa !== false).length;
  if (configuredMode === 'single') {
    return {
      isSingleCashMode: true,
      isMultiCaja: false,
      showBodegaSelector: activeWarehousesCount > 1,
      showCajaSelector: false,
      showTransferAction: false,
    };
  }
  if (configuredMode === 'multi') {
    return {
      isSingleCashMode: false,
      isMultiCaja: true,
      showBodegaSelector: true,
      showCajaSelector: true,
      showTransferAction: true,
    };
  }
  const isMultiCaja = cajasActivas.length > 1;
  return {
    isSingleCashMode: !isMultiCaja,
    isMultiCaja,
    showBodegaSelector: activeWarehousesCount > 1 || isMultiCaja,
    showCajaSelector: isMultiCaja,
    showTransferAction: isMultiCaja,
  };
}

export function resolveMovimientoCajero(
  mov: MovimientoCaja,
  turnoActivo: TurnoCaja | null
): string {
  const candidate =
    mov.metadata?.cajeroNombre ||
    mov.metadata?.usuarioNombre ||
    mov.createdBy ||
    turnoActivo?.cajeroId ||
    'Sistema';
  return String(candidate).trim() || 'Sistema';
}

export function resolveMovimientoSoporte(mov: MovimientoCaja): string | null {
  const candidate =
    mov.referenciaId ||
    mov.metadata?.numeroSoporte ||
    mov.metadata?.numeroGuia ||
    mov.metadata?.consecutivoRecepcion ||
    mov.metadata?.comprobante ||
    '';
  const clean = String(candidate).trim();
  return clean.length > 0 ? clean : null;
}

export default function CashFlowView() {
  const activeTenant = useAuthStore((s) => s.activeTenant);
  const tenantCfg = getTenantConfig(activeTenant?.id, (activeTenant as any)?.rubro);

  // Dominio de caja → useCashStore (Task 3.4 + M3/M5, seguro ante mocks parciales)
  const cashStoreSlice = (useCashStore() || {}) as Partial<ReturnType<typeof useCashStore.getState>>;
  const isLoading = Boolean(cashStoreSlice.isLoading);
  const storeTurnoActivo = cashStoreSlice.turnoActivo ?? null;
  const storeCajaMovimientos = Array.isArray(cashStoreSlice.cajaMovimientos)
    ? cashStoreSlice.cajaMovimientos
    : EMPTY_CAJA_MOVIMIENTOS;
  const storeFlujoResumen = cashStoreSlice.flujoCajaResumen ?? LOCAL_EMPTY_FLUJO_CAJA_RESUMEN;
  const cargarFlujoCajaTurno = cashStoreSlice.cargarFlujoCajaTurno;
  const syncTurnoFromService = cashStoreSlice.syncTurnoFromService;
  const anularCajaMovimientoAction = cashStoreSlice.anularCajaMovimientoAction;
  const isSaldoEnmascaradoStore = useCashStore((s) => s?.isSaldoEnmascarado);
  const currentUser = useAuthStore((s) => s.currentUser);
  // userRole vive en useAppStore (dominio de sesión, no de caja — correcto)
  const { userRole } = useAppStore();
  const usuarioId = userRole;
  // Enmascarar saldo teórico si el rol activo es cajero durante arqueo ciego (TASK-066-12 / ERP-UX-012)
  const isCajeroRole = typeof isSaldoEnmascaradoStore === 'function'
    ? (isSaldoEnmascaradoStore(userRole) || isSaldoEnmascaradoStore(currentUser?.rol))
    : (userRole?.toLowerCase() === 'cajero' || currentUser?.rol?.toLowerCase() === 'cajero');
  const warehouseSlice = (useWarehouseStore() || {}) as Partial<ReturnType<typeof useWarehouseStore.getState>>;
  const bodegas = Array.isArray(warehouseSlice.bodegas) ? warehouseSlice.bodegas : [];
  const getPrimaryBodega = warehouseSlice.getPrimaryBodega;
  const primaryBodega =
    (typeof getPrimaryBodega === 'function' ? getPrimaryBodega()?.nombre : undefined) ||
    'Bodega Principal';
  
  const [bodegaSeleccionada, setBodegaSeleccionada] = useState<string>(primaryBodega); 
  
  const [cajas, setCajas] = useState<Caja[]>([]);
  const [cajaSeleccionada, setCajaSeleccionada] = useState<string>('');
  
  const [turnoActivo, setTurnoActivo] = useState<TurnoCaja | null>(null);
  const [movimientos, setMovimientos] = useState<MovimientoCaja[]>([]);

  // Modales
  const [showCierreModal, setShowCierreModal] = useState(false);
  const [cierreTurnoSnapshot, setCierreTurnoSnapshot] = useState<TurnoCaja | null>(null);
  const [showTrasladoModal, setShowTrasladoModal] = useState(false);
  const [showEgresoModal, setShowEgresoModal] = useState(false);
  const [showRegisterOutflowModal, setShowRegisterOutflowModal] = useState(false);
  const [showAperturaModal, setShowAperturaModal] = useState(false);

  // Filtro de movimientos diario (admite presets y categorías personalizadas)
  const [filtroTab, setFiltroTab] = useState<string>('TODO');
  // Separación explícita Turno Actual vs Movimientos de Hoy (ERP-UX-014)
  const [alcanceTiempo, setAlcanceTiempo] = useState<'TURNO' | 'HOY'>('TURNO');

  // Subvista Caja Única: Flujo de Caja y Turnos vs Kanban de Preventas Mostrador (F9)
  const [vistaActiva, setVistaActiva] = useState<'flujo' | 'preventas_kanban'>('flujo');

  // Atajo de teclado F9 para alternar a vista Kanban de preventas (sin secuestrar F9 cuando Kanban ya está activo)
  useEffect(() => {
    if (vistaActiva === 'preventas_kanban') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault();
        setVistaActiva('preventas_kanban');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [vistaActiva]);
  const isMountedRef = React.useRef(true);
  const prevStoreTurnoRef = React.useRef<TurnoCaja | null>(storeTurnoActivo);
  const initialTenantIdRef = React.useRef<string | null | undefined>(undefined);
  if (initialTenantIdRef.current === undefined) {
    initialTenantIdRef.current =
      typeof (cashService as unknown as { getExplicitTenantId?: () => string | null }).getExplicitTenantId === 'function'
        ? (cashService as unknown as { getExplicitTenantId: () => string | null }).getExplicitTenantId()
        : null;
  }

  // Cargar Cajas por tenant y bodega
  useEffect(() => {
    if (!isMountedRef.current) return;
    if (activeTenant?.id) {
      cashService.setTenantId(activeTenant.id);
    }
    // Si no existen cajas en la BD, inyectamos unas de prueba por primera vez
    let cajasGuardadas = cashService.getCajas();
    if (cajasGuardadas.length === 0) {
      cashService.guardarCaja({ id: 'CAJA-1', bodegaId: primaryBodega, nombre: 'Caja POS Principal',          tipo: 'MENOR', activa: true });
      cashService.guardarCaja({ id: 'CAJA-2', bodegaId: primaryBodega, nombre: 'Caja Fuerte Administrativa', tipo: 'MAYOR', activa: true });
      cashService.guardarCaja({ id: 'CAJA-3', bodegaId: primaryBodega, nombre: 'Caja POS Secundaria',         tipo: 'MENOR', activa: true });
      cajasGuardadas = cashService.getCajas();
    }
    
    const bodegaObj = bodegas.find(b => b.nombre === bodegaSeleccionada || b.id === bodegaSeleccionada);
    const cajasBodega = cajasGuardadas.filter(c => 
      (c.bodegaId === bodegaSeleccionada || (bodegaObj && c.bodegaId === bodegaObj.id) || (!bodegaObj && c.activa)) && c.activa
    );
    setCajas(cajasBodega);
    
    if (cajasBodega.length > 0) {
      setCajaSeleccionada(cajasBodega[0].id);
    } else {
      setCajaSeleccionada('');
      setTurnoActivo(null);
      setMovimientos([]);
    }
  }, [bodegaSeleccionada, primaryBodega, activeTenant?.id]);

  // Cargar Turno Activo y sincronizar con useCashStore
  const loadData = () => {
    if (!isMountedRef.current) return;
    if (activeTenant?.id) {
      cashService.setTenantId(activeTenant.id);
    }
    const turno =
      (cajaSeleccionada ? cashService.getTurnoActivo(cajaSeleccionada) : null) ||
      cashService.getTurnoActivoGlobal();
    setTurnoActivo(turno);
    if (turno) {
      setMovimientos(cashService.getMovimientos(turno.id));
      syncTurnoFromService?.(turno, activeTenant?.id);
      void cargarFlujoCajaTurno?.(turno.id, activeTenant?.id);
    } else {
      setMovimientos([]);
      syncTurnoFromService?.(null, activeTenant?.id);
    }
  };

  useEffect(() => {
    loadData();
  }, [cajaSeleccionada, activeTenant?.id]);

  // Mantener estado local sincronizado en vivo cuando useCashStore muta (p. ej. RegisterCashOutflowModal o anulación ADMIN)
  useEffect(() => {
    const prevStoreTurno = prevStoreTurnoRef.current;
    prevStoreTurnoRef.current = storeTurnoActivo;

    if (!isMountedRef.current) return;

    if (storeTurnoActivo) {
      const isOpenStore = ['ABIERTO', 'ABIERTA', 'OPEN'].includes(
        String(storeTurnoActivo.estado || '').trim().toUpperCase()
      );
      if (activeTenant?.id) {
        cashService.setTenantId(activeTenant.id);
      }
      const freshStoreTurno =
        typeof cashService.getTurnoPorId === 'function'
          ? cashService.getTurnoPorId(storeTurnoActivo.id)
          : null;
      if (
        isOpenStore &&
        freshStoreTurno?.estado === 'ABIERTO' &&
        (!turnoActivo || storeTurnoActivo.id === turnoActivo.id)
      ) {
        setTurnoActivo(storeTurnoActivo);
        setMovimientos(cashService.getMovimientos(storeTurnoActivo.id));
      }
    } else if (turnoActivo) {
      if (activeTenant?.id) {
        cashService.setTenantId(activeTenant.id);
      }
      const fresh =
        typeof cashService.getTurnoPorId === 'function'
          ? cashService.getTurnoPorId(turnoActivo.id)
          : null;
      const transitionedFromOpenStore = prevStoreTurno !== null && storeTurnoActivo === null;
      const explicitlyClosedInService =
        fresh !== null && fresh !== undefined && fresh.estado !== 'ABIERTO';
      if (transitionedFromOpenStore || explicitlyClosedInService) {
        setTurnoActivo(null);
        setMovimientos([]);
      }
    }
  }, [storeTurnoActivo, storeCajaMovimientos]);

  // Restaurar activeTenantId previo al desmontar para evitar fugas entre vistas/pruebas
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (initialTenantIdRef.current !== undefined) {
        cashService.setTenantId(initialTenantIdRef.current);
      }
    };
  }, []);

  const isTurnoAbierto = Boolean(
    turnoActivo &&
      ['ABIERTA', 'ABIERTO', 'OPEN'].includes(String(turnoActivo.estado || '').trim().toUpperCase())
  );

  useEffect(() => {
    setAlcanceTiempo('TURNO');
  }, [turnoActivo?.id]);

  const handleApertura = () => {
    setShowAperturaModal(true);
  };

  const handleEgresoRapido = () => {
    if (!turnoActivo) return;
    setShowEgresoModal(true);
  };

  const handleVerAuditoriaMovimiento = (mov: MovimientoCaja) => {
    const esIngreso = mov.tipo.startsWith('INGRESO');
    const cajeroResp = resolveMovimientoCajero(mov, turnoActivo);
    const soporte = resolveMovimientoSoporte(mov);
    const montoFmt = esIngreso
      ? formatIngresoCOP(mov.monto, { withCurrencyCode: true })
      : formatEgresoCOP(mov.monto, { withCurrencyCode: true });

    Swal.fire({
      icon: 'info',
      title: `Auditoría de Movimiento`,
      html: `<div class="text-left text-xs space-y-2">
        <p><strong>ID:</strong> <span class="font-mono">${mov.id}</span></p>
        <p><strong>Fecha y Hora:</strong> ${new Date(mov.createdAt).toLocaleString('es-CO')}</p>
        <p><strong>Tipo / Medio:</strong> ${mov.tipo} · ${mov.metodoPago}</p>
        <p><strong>Cajero responsable:</strong> ${cajeroResp}</p>
        <p><strong>N° Soporte:</strong> <span class="font-mono">${soporte || 'Sin soporte'}</span></p>
        <p><strong>Concepto:</strong> ${mov.concepto}</p>
        ${mov.metadata?.placaCamion ? `<p><strong>Placa Furgón:</strong> <span class="font-mono">${mov.metadata.placaCamion}</span></p>` : ''}
        ${mov.metadata?.proveedorNombre ? `<p><strong>Proveedor:</strong> ${mov.metadata.proveedorNombre}</p>` : ''}
        <p class="pt-2 border-t border-slate-700 text-sm font-mono font-bold"><strong>Monto:</strong> ${montoFmt}</p>
      </div>`,
      confirmButtonText: 'Cerrar',
      background: '#0F172A',
      color: '#F8FAFC',
    });
  };

  // Catálogo persistente de categorías configuradas
  const catalogoCategorias = useMemo(() => {
    return getCategoriasGastos();
  }, [movimientos]);

  // Antigüedad del turno y alcance temporal en fecha local (ERP-UX-014 / local-dates)
  const antiguedadTurno = useMemo(
    () => (turnoActivo ? evaluarAntiguedadTurno(turnoActivo.fechaApertura) : null),
    [turnoActivo]
  );

  const esTurnoMultidia = Boolean(
    antiguedadTurno && (antiguedadTurno.esTurnoAntiguo || !antiguedadTurno.esMismoDiaLocal)
  );

  const movimientosDeHoy = useMemo(() => {
    const hoyLocal = new Date();
    return movimientos.filter((m) => esMismoDiaLocal(new Date(m.createdAt), hoyLocal));
  }, [movimientos]);

  const movimientosEnAlcance = useMemo(
    () => (esTurnoMultidia && alcanceTiempo === 'HOY' ? movimientosDeHoy : movimientos),
    [esTurnoMultidia, alcanceTiempo, movimientosDeHoy, movimientos]
  );

  // Extraer categorías dinámicas que tienen movimientos registrados en el alcance activo
  const categoriasConMovimientos = useMemo(() => {
    const conteo = new Map<string, number>();
    movimientosEnAlcance.forEach(m => {
      if (m.tipo.startsWith('EGRESO') && m.categoriaEgreso) {
        conteo.set(m.categoriaEgreso, (conteo.get(m.categoriaEgreso) || 0) + 1);
      }
    });

    return Array.from(conteo.entries()).map(([catKey, count]) => {
      const match = catalogoCategorias.find(c =>
        (c.nombre || '').toLowerCase() === catKey.toLowerCase() ||
        (c.id || '').toLowerCase() === catKey.toLowerCase()
      );
      return {
        key: catKey,
        nombre: match?.nombre || catKey,
        icono: match?.icono || '🏷️',
        colorBadge: match?.colorBadge || 'rose',
        count,
      };
    });
  }, [movimientosEnAlcance, catalogoCategorias]);

  const movimientosFiltrados = useMemo(() => {
    return movimientosEnAlcance.filter(mov => {
      if (filtroTab === 'TODO') return true;
      if (filtroTab === 'VENTAS') return mov.tipo === 'INGRESO_VENTA';
      if (filtroTab === 'FLETES') {
        const cat = (mov.categoriaEgreso || '').toLowerCase();
        const conc = (mov.concepto || '').toLowerCase();
        return cat.includes('flete') || conc.includes('flete');
      }
      if (filtroTab === 'PESCADO') {
        const cat = (mov.categoriaEgreso || '').toLowerCase();
        const conc = (mov.concepto || '').toLowerCase();
        return cat.includes('pescado') || conc.includes('pescado') || conc.includes('proveedor');
      }
      if (filtroTab === 'GASTOS') {
        return mov.tipo.startsWith('EGRESO');
      }
      // Filtro dinámico por categoría exacta o coincidencia de concepto
      const cat = (mov.categoriaEgreso || '').toLowerCase();
      const conc = (mov.concepto || '').toLowerCase();
      const filtro = filtroTab.toLowerCase();
      return cat === filtro || cat.includes(filtro) || conc.includes(filtro);
    });
  }, [movimientosEnAlcance, filtroTab]);

  // Ordenamiento memoizado no mutante (F14)
  const movimientosOrdenados = useMemo(() => {
    return [...movimientosFiltrados].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [movimientosFiltrados]);

  // Resumen contable sin doble conteo de Base Inicial en Total Ingresos (ERP-UX-013 + flujo unificado)
  const resumenContable = useMemo(() => {
    if (!turnoActivo) {
      return { baseInicial: 0, totalIngresos: 0, totalEgresos: 0, saldoTeoricoEsperado: 0, cuadraIdentidad: true };
    }
    if (storeCajaMovimientos.length > 0) {
      return {
        baseInicial: storeFlujoResumen.baseInicial,
        totalIngresos: storeFlujoResumen.totalIngresos,
        totalEgresos: storeFlujoResumen.totalGastosYSalidas,
        saldoTeoricoEsperado: storeFlujoResumen.efectivoTeoricoEnCaja,
        cuadraIdentidad: true,
      };
    }
    return calcularResumenContableTurno(turnoActivo, movimientos);
  }, [turnoActivo, movimientos, storeCajaMovimientos.length, storeFlujoResumen]);

  // Coherencia Caja Única vs Multi-Caja · [Sede] (TASK-066-28 / ERP-UX-028)
  const activeBodegas = useMemo(() => bodegas.filter((b) => b.activa), [bodegas]);
  const cashMode = useMemo(
    () => resolveCashRegisterMode(cajas, activeBodegas, tenantCfg.cashRegisterMode),
    [cajas, activeBodegas, tenantCfg.cashRegisterMode]
  );

  return (
    <div className="p-4 md:p-6 bg-slate-950/40 text-slate-100 min-h-full flex-1 overflow-y-auto">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">Gestión de Cajas</h1>
            <span
              data-testid="badge-modo-caja"
              className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-400 border border-cyan-500/20"
            >
              {cashMode.isMultiCaja ? `Multi-Caja · ${bodegaSeleccionada}` : 'Caja Única'}
            </span>
          </div>
          <p className="text-slate-400 text-sm mt-0.5">
            {cashMode.isMultiCaja
              ? 'Control de flujo de efectivo multi-caja por sede y recaudo centralizado'
              : 'Control de flujo de efectivo en caja unificada y recaudo centralizado'}
          </p>
        </div>

        {/* Selectores coherentes con el modo activo o badge compacto en Caja Única (CH-TEN-05) */}
        {cashMode.showBodegaSelector || cashMode.showCajaSelector ? (
          <div data-testid="caja-header-selectors" className="flex flex-wrap items-center gap-2.5 bg-slate-900/60 backdrop-blur-md border border-white/10 p-2 rounded-xl shadow-lg w-full sm:w-auto">
            {cashMode.showBodegaSelector && (
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider shrink-0">Bodega:</span>
                <select
                  className="border border-white/12 bg-slate-950/80 text-slate-100 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 font-medium px-3 py-2 min-h-[44px] outline-none flex-1 sm:flex-initial min-w-0"
                  value={bodegaSeleccionada}
                  onChange={(e) => setBodegaSeleccionada(e.target.value)}
                >
                  {activeBodegas.map((b) => (
                    <option key={b.id} value={b.nombre} className="bg-slate-900 text-slate-100">{b.nombre}</option>
                  ))}
                </select>
              </div>
            )}

            {cashMode.showCajaSelector && (
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider shrink-0 sm:ml-2">Caja:</span>
                <select
                  className="border border-white/12 bg-slate-950/80 text-slate-100 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 font-medium px-3 py-2 min-h-[44px] outline-none flex-1 sm:flex-initial min-w-0"
                  value={cajaSeleccionada}
                  onChange={(e) => setCajaSeleccionada(e.target.value)}
                >
                  {cajas.map((c) => (
                    <option key={c.id} value={c.id} className="bg-slate-900 text-slate-100">{c.nombre}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
        ) : (
          <div
            data-testid="caja-unica-context-badge"
            className="inline-flex items-center gap-2 bg-slate-900/60 backdrop-blur-md border border-white/10 px-3.5 py-2 rounded-xl shadow-lg text-xs font-semibold text-slate-200"
          >
            <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0" />
            <span>{bodegaSeleccionada} · {cajas[0]?.nombre || 'Caja Principal'}</span>
          </div>
        )}
      </div>

      {/* Barra Persistente de Acciones y Subvistas: visible incluso cuando !turnoActivo */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-1.5 p-1 bg-slate-900/80 border border-white/10 rounded-2xl w-full sm:w-fit">
          <button
            type="button"
            data-testid="tab-caja-flujo"
            onClick={() => setVistaActiva('flujo')}
            className={`min-h-[44px] flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              vistaActiva === 'flujo'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                : 'text-slate-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Wallet size={16} />
            <span>Flujo de Caja</span>
          </button>
          <button
            type="button"
            data-testid="tab-caja-kanban"
            onClick={() => setVistaActiva('preventas_kanban')}
            className={`min-h-[44px] flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              vistaActiva === 'preventas_kanban'
                ? 'bg-cyan-600 text-white shadow-md shadow-cyan-600/30'
                : 'text-slate-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Layers size={16} />
            <span>Comandas & Preventas (Kanban)</span>
          </button>
        </div>

        <button
          type="button"
          data-testid="btn-registrar-gasto-salida"
          disabled={!isTurnoAbierto}
          onClick={() => setShowRegisterOutflowModal(true)}
          title={
            !isTurnoAbierto
              ? 'Abre un turno de caja para registrar movimientos'
              : 'Registrar gasto operativo o salida de dinero'
          }
          aria-label={
            !isTurnoAbierto
              ? 'Abre un turno de caja para registrar movimientos'
              : 'Registrar Gasto / Salida'
          }
          className="min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/35 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0"
        >
          <span>- Registrar Gasto / Salida</span>
        </button>
      </div>

      {vistaActiva === 'preventas_kanban' ? (
        <div data-testid="caja-kanban-container" className="flex-1 min-h-[600px] h-[calc(100vh-250px)] rounded-2xl overflow-hidden border border-white/10 bg-slate-950/60 shadow-xl">
          <CashierKanbanView onOpenFlujoCaja={() => setVistaActiva('flujo')} />
        </div>
      ) : !turnoActivo ? (
        <div className="bg-slate-900/60 backdrop-blur-xl border border-white/10 rounded-3xl shadow-2xl p-10 text-center max-w-xl mx-auto mt-10">
          <div className="w-16 h-16 bg-blue-500/10 border border-blue-500/20 text-blue-400 rounded-2xl flex items-center justify-center mx-auto mb-5 shadow-inner">
            <Wallet size={36} />
          </div>
          <h2 className="text-2xl font-bold text-white mb-2">La caja está cerrada</h2>
          <p className="text-slate-400 text-sm mb-7 max-w-md mx-auto leading-relaxed">
            Debe abrir un turno para procesar ventas y registrar movimientos de efectivo en esta caja.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mt-4">
            <button 
              data-testid="btn-abrir-turno"
              onClick={handleApertura}
              className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold py-3 px-6 rounded-xl shadow-lg shadow-blue-500/25 transition active:scale-95 flex items-center gap-2 cursor-pointer text-xs sm:text-sm min-h-[44px]"
            >
              <Unlock size={18} />
              <span>Abrir Turno Manual</span>
            </button>
            <button 
              type="button"
              data-testid="btn-abrir-turno-express"
              id="btn-abrir-turno-express"
              onClick={() => {
                const res = cashService.abrirTurno(
                  cajaSeleccionada || 'CAJA-1',
                  usuarioId || 'usr-cajero-demo',
                  100000,
                  undefined,
                  'Apertura Express Demo ($100.000)'
                );
                if (res.data || res.datos) {
                  loadData();
                  Swal.fire({
                    toast: true,
                    position: 'top-end',
                    icon: 'success',
                    title: 'Turno Abierto ($100.000)',
                    text: 'Caja lista para procesar cobros y preventas.',
                    showConfirmButton: false,
                    timer: 2500,
                  });
                }
              }}
              className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold py-3 px-6 rounded-xl shadow-lg shadow-emerald-500/20 transition active:scale-95 flex items-center gap-2 cursor-pointer text-xs sm:text-sm min-h-[44px]"
              title="Apertura inmediata con saldo base de $100.000 para pruebas"
            >
              <Sparkles size={18} className="text-yellow-300 animate-pulse" />
              <span>⚡ Apertura Rápida Demo ($ 100.000)</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {antiguedadTurno?.esTurnoAntiguo && (
            <div
              data-testid="banner-turno-antiguo"
              role="alert"
              className={`mb-5 rounded-2xl border p-4 flex items-start gap-3 shadow-lg backdrop-blur-md ${
                antiguedadTurno.nivelAlerta === 'critical'
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-100'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-100'
              }`}
            >
              <AlertTriangle
                size={20}
                className={`shrink-0 mt-0.5 ${
                  antiguedadTurno.nivelAlerta === 'critical' ? 'text-rose-400' : 'text-amber-400'
                }`}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold leading-snug">
                  ⚠️ Turno abierto hace {antiguedadTurno.etiquetaDias} (desde {antiguedadTurno.fechaAperturaFormateada})
                </p>
                <p className="text-xs opacity-90 mt-1">
                  Este turno supera las 24 horas continuas. Realiza el arqueo y cierre de caja para cuadrar el periodo.
                </p>
              </div>
            </div>
          )}

          <div className="mb-6">
            <CashFlowPanel
              turnoActivo={turnoActivo}
              movimientos={storeCajaMovimientos}
              resumen={storeFlujoResumen}
              tenantId={activeTenant?.id}
              userRole={userRole}
              ocultarTeorico={isCajeroRole}
              includeLegacyInLedger={false}
              onOpenRegistrarSalida={() => setShowRegisterOutflowModal(true)}
              onAnularMovimiento={async (movimientoId, motivo) => {
                if (!anularCajaMovimientoAction) {
                  return { ok: false, error: 'Acción de anulación no disponible en el store actual' };
                }
                const res = await anularCajaMovimientoAction({
                  movimientoId,
                  motivo,
                  tenantId: activeTenant?.id,
                  actorId: currentUser?.id || usuarioId,
                  actorRol: userRole || currentUser?.rol,
                });
                if (res.ok) {
                  loadData();
                }
                return res;
              }}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Panel Izquierdo: Resumen y Acciones */}
          <div className="lg:col-span-1 space-y-6">
            <div className="bg-slate-900/60 backdrop-blur-xl rounded-2xl shadow-xl border border-white/10 overflow-hidden mb-6">
              <div className="bg-gradient-to-br from-blue-600/90 via-blue-700/90 to-indigo-800/90 p-5 text-white text-center relative overflow-hidden border-b border-white/10">
                <div className="absolute top-0 right-0 p-4 opacity-15 pointer-events-none">
                  <Wallet size={80} />
                </div>
                <p className="text-blue-100 text-xs uppercase font-bold tracking-wider mb-1 relative z-10">Saldo Teórico Global</p>
                <h2
                  data-testid="saldo-teorico-global"
                  className="text-3xl sm:text-4xl font-extrabold relative z-10 font-mono tabular-nums tracking-tight text-white"
                >
                  {isCajeroRole ? '$ ••••••' : formatCOP(turnoActivo.saldoTeoricoGlobal)}
                </h2>
                <div className="mt-3 inline-flex items-center gap-1.5 bg-black/30 backdrop-blur-md px-3 py-1 rounded-full text-xs font-semibold text-blue-100 border border-white/15 relative z-10">
                  <span className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse"></span>
                  Turno Abierto
                </div>
              </div>
              
              {/* Desglose por Medio de Pago (Control de Cuadre) */}
              <div className="grid grid-cols-3 bg-slate-950/60 border-b border-white/10">
                <div className="p-3 text-center border-r border-white/10">
                  <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider mb-1">Efectivo</p>
                  <p
                    data-testid="desglose-efectivo"
                    className="text-xs sm:text-sm font-black font-mono tabular-nums text-emerald-400"
                  >
                    {isCajeroRole ? '$ ••••••' : formatCOP(turnoActivo.totalEfectivo ?? 0)}
                  </p>
                </div>
                <div className="p-3 text-center border-r border-white/10">
                  <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider mb-1">Datáfono</p>
                  <p
                    data-testid="desglose-datafono"
                    className="text-xs sm:text-sm font-black font-mono tabular-nums text-blue-400"
                  >
                    {isCajeroRole ? '$ ••••••' : formatCOP(turnoActivo.totalDatafono ?? 0)}
                  </p>
                </div>
                <div className="p-3 text-center">
                  <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider mb-1">Transf.</p>
                  <p
                    data-testid="desglose-transferencias"
                    className="text-xs sm:text-sm font-black font-mono tabular-nums text-purple-400"
                  >
                    {isCajeroRole ? '$ ••••••' : formatCOP(turnoActivo.totalTransferencias ?? 0)}
                  </p>
                </div>
              </div>

              <div className="p-5">
                <div className="space-y-3.5 mb-5">
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-slate-400 font-medium">Base Inicial:</span>
                    <span data-testid="resumen-base-inicial" className="font-mono tabular-nums font-bold text-slate-200">
                      {formatCOP(resumenContable.baseInicial)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-slate-400 font-medium">Total Ingresos:</span>
                    <span
                      data-testid="resumen-total-ingresos"
                      className={`font-mono tabular-nums font-bold ${
                        resumenContable.totalIngresos > 0 ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {formatIngresoCOP(resumenContable.totalIngresos)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-slate-400 font-medium">Total Egresos:</span>
                    <span
                      data-testid="resumen-total-egresos"
                      className={`font-mono tabular-nums font-bold ${
                        resumenContable.totalEgresos > 0 ? 'text-rose-400' : 'text-slate-400'
                      }`}
                    >
                      {formatEgresoCOP(resumenContable.totalEgresos)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5 pt-5 border-t border-white/10">
                  <button 
                    data-testid="btn-egreso-rapido"
                    onClick={handleEgresoRapido}
                    className="w-full min-h-[46px] bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 font-bold py-2.5 px-4 rounded-xl border border-rose-500/30 flex items-center justify-center gap-2.5 transition active:scale-95 cursor-pointer shadow-sm"
                  >
                    <Upload size={18} className="text-rose-400" />
                    <span>Salida de Dinero (Flete / Compra)</span>
                  </button>
                  {cashMode.showTransferAction && (
                    <button 
                      data-testid="btn-traslado-dinero"
                      onClick={() => setShowTrasladoModal(true)}
                      className="w-full min-h-[46px] bg-slate-800/60 hover:bg-slate-800/90 text-slate-200 font-bold py-2.5 px-4 rounded-xl border border-white/10 flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer"
                    >
                      <ArrowRightLeft size={18} className="text-blue-400" />
                      <span>Traslado entre Cajas</span>
                    </button>
                  )}
                  <button 
                    data-testid="btn-cierre-caja"
                    onClick={() => {
                      setCierreTurnoSnapshot(turnoActivo);
                      setShowCierreModal(true);
                    }}
                    className="w-full min-h-[48px] bg-red-600 hover:bg-red-500 text-white font-black py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-red-600/30 transition active:scale-95 mt-3 cursor-pointer"
                  >
                    <Lock size={18} />
                    <span>Cerrar Turno (Arqueo Ciego)</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Panel Derecho: Historial de Movimientos */}
          <div className="lg:col-span-2">
            <div className="bg-slate-900/60 backdrop-blur-xl rounded-2xl shadow-xl border border-white/10 h-full flex flex-col overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-white/10 flex flex-col gap-3 bg-slate-950/40">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0">
                  <div className="min-w-0">
                    <h3 data-testid="caja-movimientos-titulo" className="text-base sm:text-lg font-bold text-white tracking-tight">
                      {esTurnoMultidia && alcanceTiempo === 'TURNO' && antiguedadTurno
                        ? `Movimientos del Turno (desde ${antiguedadTurno.fechaAperturaFormateada})`
                        : 'Movimientos de Hoy'}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {antiguedadTurno
                        ? `Turno abierto desde ${antiguedadTurno.fechaAperturaFormateada} · Control de entradas y salidas en tiempo real`
                        : 'Control de entradas y salidas en tiempo real'}
                    </p>
                  </div>

                  {esTurnoMultidia && (
                    <div
                      data-testid="caja-alcance-toggle"
                      className="flex flex-nowrap items-center gap-1.5 p-1 bg-slate-950/80 rounded-xl border border-white/10 w-fit max-w-full shrink-0"
                    >
                      <button
                        type="button"
                        data-testid="alcance-btn-turno"
                        onClick={() => setAlcanceTiempo('TURNO')}
                        className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer flex items-center justify-center ${
                          alcanceTiempo === 'TURNO'
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                        }`}
                      >
                        Turno Actual ({movimientos.length})
                      </button>
                      <button
                        type="button"
                        data-testid="alcance-btn-hoy"
                        onClick={() => setAlcanceTiempo('HOY')}
                        className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer flex items-center justify-center ${
                          alcanceTiempo === 'HOY'
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                        }`}
                      >
                        Movimientos de Hoy ({movimientosDeHoy.length})
                      </button>
                    </div>
                  )}
                </div>

                {/* Pestañas Táctiles de Filtrado en 1 Sola Fila Compacta (TASK-066-27 / Fitts >=44px) */}
                <div
                  data-testid="caja-filtro-tabs"
                  className="flex flex-nowrap items-center gap-1.5 p-1 bg-slate-950/80 rounded-xl border border-white/10 overflow-x-auto no-scrollbar w-full"
                >
                  <button
                    data-testid="filtro-tab-TODO"
                    onClick={() => setFiltroTab('TODO')}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer flex items-center justify-center ${
                      filtroTab === 'TODO' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                    }`}
                  >
                    Todo ({movimientosEnAlcance.length})
                  </button>
                  <button
                    data-testid="filtro-tab-VENTAS"
                    onClick={() => setFiltroTab('VENTAS')}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      filtroTab === 'VENTAS' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                    }`}
                  >
                    <ShoppingCart size={14} />
                    <span>Ventas</span>
                  </button>
                  <button
                    data-testid="filtro-tab-FLETES"
                    onClick={() => setFiltroTab('FLETES')}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      filtroTab === 'FLETES' ? 'bg-amber-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                    }`}
                  >
                    <Truck size={14} />
                    <span>Fletes</span>
                  </button>
                  {tenantCfg.hasPescadoCashFilter && (
                    <button
                      data-testid="filtro-tab-PESCADO"
                      onClick={() => setFiltroTab('PESCADO')}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        filtroTab === 'PESCADO' ? 'bg-cyan-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                      }`}
                    >
                      <Fish size={14} />
                      <span>Pescado</span>
                    </button>
                  )}

                  {/* Pestañas dinámicas de categorías con movimientos en el turno actual */}
                  {categoriasConMovimientos
                    .filter(c => !(c.nombre || '').toLowerCase().includes('flete') && !(c.nombre || '').toLowerCase().includes('pescado'))
                    .map(cat => {
                      const isActive = filtroTab.toLowerCase() === (cat.nombre || '').toLowerCase() || filtroTab === cat.key;
                      return (
                        <button
                          key={cat.key}
                          data-testid={`filtro-tab-${cat.key}`}
                          onClick={() => setFiltroTab(cat.nombre)}
                          className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 transition cursor-pointer ${
                            isActive
                              ? 'bg-rose-600 text-white shadow-sm'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                          }`}
                        >
                          <span>{cat.icono}</span>
                          <span>{cat.nombre}</span>
                          <span className="text-[10px] px-1.5 py-0.5 bg-white/10 text-slate-200 rounded-full font-mono">{cat.count}</span>
                        </button>
                      );
                    })}

                  <button
                    data-testid="filtro-tab-GASTOS"
                    onClick={() => setFiltroTab('GASTOS')}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      filtroTab === 'GASTOS' ? 'bg-slate-800 text-white shadow-sm border border-white/10' : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                    }`}
                  >
                    <Receipt size={14} />
                    <span>Todos Egresos</span>
                  </button>
                </div>
              </div>

              {/* Contenedor responsivo de la tabla de movimientos (F12 + TASK-066-27 Auditoría Completa) */}
              <div data-testid="caja-movimientos-container" className="p-0 flex-1 overflow-x-auto w-full custom-scrollbar">
                {movimientosOrdenados.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-64 text-slate-400">
                    <AlertTriangle size={32} className="mb-2 opacity-50 text-amber-400" />
                    <p className="text-sm">No hay transacciones en este filtro.</p>
                  </div>
                ) : (
                  <table data-testid="caja-movimientos-table" className="w-full text-left border-collapse min-w-[500px]">
                    <thead className="bg-slate-950/90 sticky top-0 border-b border-white/10 backdrop-blur-md z-10">
                      <tr>
                        <th className="px-3 sm:px-5 py-2.5 sm:py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Hora</th>
                        <th className="px-3 sm:px-5 py-2.5 sm:py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Categoría</th>
                        <th className="px-3 sm:px-5 py-2.5 sm:py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">Detalle</th>
                        <th className="px-3 sm:px-5 py-2.5 sm:py-3 text-xs font-bold text-slate-400 uppercase tracking-wider whitespace-nowrap">Cajero</th>
                        <th className="px-3 sm:px-5 py-2.5 sm:py-3 text-xs font-bold text-slate-400 uppercase tracking-wider whitespace-nowrap">N° Soporte</th>
                        <th className="px-3 sm:px-5 py-2.5 sm:py-3 text-xs font-bold text-slate-400 uppercase tracking-wider text-right">Monto</th>
                        <th className="px-3 sm:px-5 py-2.5 sm:py-3 text-xs font-bold text-slate-400 uppercase tracking-wider text-center">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {movimientosOrdenados.map(mov => {
                          const esIngreso = mov.tipo.startsWith('INGRESO');
                          const catNombre = (mov.categoriaEgreso || '').toLowerCase();
                          const concNombre = (mov.concepto || '').toLowerCase();
                          const esFlete = catNombre.includes('flete') || concNombre.includes('flete');
                          const esPescado = catNombre.includes('pescado') || concNombre.includes('pescado');
                          const esHielo = catNombre.includes('hielo') || concNombre.includes('hielo');

                          // Buscar coincidencia en catálogo de categorías
                          const catConfig = catalogoCategorias.find(c =>
                            (c.nombre || '').toLowerCase() === catNombre ||
                            (c.id || '').toLowerCase() === catNombre
                          );

                          return (
                            <tr key={mov.id} className="hover:bg-white/[0.03] transition">
                              <td className="px-3 sm:px-5 py-2.5 sm:py-3.5 whitespace-nowrap text-xs text-slate-400">
                                <div className="flex flex-col font-mono">
                                  <span className="text-slate-200 font-bold">{new Date(mov.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                  <span className="text-[10px] text-slate-500">{new Date(mov.createdAt).toLocaleDateString()}</span>
                                </div>
                              </td>
                              <td className="px-3 sm:px-5 py-2.5 sm:py-3.5 whitespace-nowrap">
                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${
                                  esIngreso
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                    : esFlete
                                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                    : esPescado
                                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                                    : esHielo
                                    ? 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                                    : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                                }`}>
                                  {esIngreso ? (
                                    <>
                                      <Download size={12} />
                                      <span>{mov.tipo.replace('INGRESO_', '').replace('_', ' ')}</span>
                                    </>
                                  ) : catConfig ? (
                                    <>
                                      <span>{catConfig.icono}</span>
                                      <span>{catConfig.nombre}</span>
                                    </>
                                  ) : esFlete ? (
                                    <>
                                      <Truck size={12} />
                                      <span>Flete Camión</span>
                                    </>
                                  ) : esPescado ? (
                                    <>
                                      <Fish size={12} />
                                      <span>Compra Pescado</span>
                                    </>
                                  ) : esHielo ? (
                                    <>
                                      <Snowflake size={12} />
                                      <span>Hielo / Frío</span>
                                    </>
                                  ) : (
                                    <>
                                      <span>🏷️</span>
                                      <span>{mov.categoriaEgreso || mov.tipo.replace('EGRESO_', '').replace('_', ' ')}</span>
                                    </>
                                  )}
                                </span>
                                <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-slate-300 border border-white/15 font-mono font-bold uppercase">
                                  {mov.metodoPago}
                                </span>
                              </td>
                              <td className="px-3 sm:px-5 py-2.5 sm:py-3.5 text-xs text-slate-300">
                                <div className="font-semibold text-slate-100">{mov.concepto}</div>
                                {mov.metadata?.placaCamion && (
                                  <span className="text-[10px] text-amber-400 font-mono font-bold">
                                    Furgón: {mov.metadata.placaCamion}
                                  </span>
                                )}
                              </td>
                              <td className="px-3 sm:px-5 py-2.5 sm:py-3.5 whitespace-nowrap text-xs text-slate-300">
                                <span
                                  data-testid={`mov-cajero-${mov.id}`}
                                  className="inline-flex items-center gap-1.5 font-medium text-slate-200"
                                >
                                  <User size={12} className="text-slate-400 shrink-0" />
                                  <span>{resolveMovimientoCajero(mov, turnoActivo)}</span>
                                </span>
                              </td>
                              <td className="px-3 sm:px-5 py-2.5 sm:py-3.5 whitespace-nowrap text-xs">
                                {(() => {
                                  const soporte = resolveMovimientoSoporte(mov);
                                  return soporte ? (
                                    <span
                                      data-testid={`mov-soporte-${mov.id}`}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800/80 border border-white/10 text-slate-200 font-mono tabular-nums text-[11px]"
                                    >
                                      <FileText size={11} className="text-sky-400 shrink-0" />
                                      <span>{soporte}</span>
                                    </span>
                                  ) : (
                                    <span
                                      data-testid={`mov-soporte-${mov.id}`}
                                      className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-900/60 border border-white/5 text-slate-500 text-[11px]"
                                    >
                                      Sin soporte
                                    </span>
                                  );
                                })()}
                              </td>
                              <td
                                className={`px-3 sm:px-5 py-2.5 sm:py-3.5 whitespace-nowrap text-sm font-black font-mono tabular-nums text-right ${
                                  mov.monto === 0
                                    ? 'text-slate-400'
                                    : esIngreso
                                    ? 'text-emerald-400'
                                    : 'text-rose-400'
                                }`}
                              >
                                {esIngreso
                                  ? formatIngresoCOP(mov.monto, { withCurrencyCode: true })
                                  : formatEgresoCOP(mov.monto, { withCurrencyCode: true })}
                              </td>
                              <td className="px-3 sm:px-5 py-2.5 sm:py-3.5 whitespace-nowrap text-center">
                                <button
                                  type="button"
                                  data-testid={`btn-ver-auditoria-${mov.id}`}
                                  aria-label={`Ver auditoría del movimiento ${mov.id}`}
                                  title="Ver detalle de auditoría y soporte"
                                  onClick={() => handleVerAuditoriaMovimiento(mov)}
                                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-white/10 transition-colors cursor-pointer"
                                >
                                  <Eye size={15} />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
          </div>
        </>
      )}

      {/* Render Modales */}
      {showAperturaModal && (
        <AperturaCajaModal
          userRole={userRole}
          bodegaActiva={bodegaSeleccionada}
          onSuccess={() => {
            setShowAperturaModal(false);
            loadData();
          }}
          onCancel={() => setShowAperturaModal(false)}
        />
      )}

      {showCierreModal && (cierreTurnoSnapshot || turnoActivo) && (
        <ArqueoCajaModal 
          turnoActivo={(cierreTurnoSnapshot || turnoActivo)!}
          usuarioId={usuarioId}
          esAdmin={!isCajeroRole}
          onClose={() => {
            setShowCierreModal(false);
            setCierreTurnoSnapshot(null);
            loadData();
          }}
          onSuccess={() => {
            if (!cierreTurnoSnapshot && turnoActivo) {
              setCierreTurnoSnapshot(turnoActivo);
            }
            loadData(); // Refrescará el estado de turno en el fondo sin desmontar el resumen de cierre
          }}
        />
      )}

      {cashMode.showTransferAction && showTrasladoModal && turnoActivo && (
        <TrasladoDineroModal
          turnoOrigen={turnoActivo}
          usuarioId={usuarioId}
          onClose={() => setShowTrasladoModal(false)}
          onSuccess={() => {
            setShowTrasladoModal(false);
            loadData(); // Refrescará para mostrar el nuevo egreso
          }}
        />
      )}

      {showEgresoModal && turnoActivo && (
        <EgresoOperativoModal
          turnoActivo={turnoActivo}
          usuarioId={usuarioId}
          onClose={() => setShowEgresoModal(false)}
          onSuccess={() => {
            setShowEgresoModal(false);
            loadData();
          }}
        />
      )}

      {showRegisterOutflowModal && (
        <RegisterCashOutflowModal
          isOpen={showRegisterOutflowModal}
          onClose={() => setShowRegisterOutflowModal(false)}
          turnoActivo={turnoActivo}
          tenantId={activeTenant?.id}
          tenantRubro={(activeTenant as any)?.rubro}
          usuarioId={currentUser?.id || usuarioId}
          usuarioNombre={currentUser?.nombre || usuarioId}
          efectivoTeoricoActual={storeFlujoResumen.efectivoTeoricoEnCaja}
          onSuccess={() => {
            loadData();
          }}
        />
      )}
    </div>
  );
}
