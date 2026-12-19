import {
  Caja, TurnoCaja, MovimientoCaja, TrasladoDinero,
  TipoMovimientoCaja, MetodoPago, DetalleArqueo, CategoriaEgresoOperativo,
  CategoriaGastoConfig, CajaMovimiento, MedioPagoCajaMovimiento, FlujoCajaTurnoResumen
} from '../types/cash.types';
import { ResultadoOperacion } from '../types/common.types';
import * as localDb from './localDb';
import type { IDataService } from '../types/services.types';
import { LocalDataService } from './LocalDataService';
import { getSupabaseClient } from '../lib/supabase';
import { isValidUuid, resolveTenantUuid, toCanonicalUuid } from '../utils/canonicalUuid';

const generateId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 5)}`;

/** Catálogo semilla predeterminado de categorías operativas de egreso. */
export const CATEGORIAS_SEMILLA_GASTOS: CategoriaGastoConfig[] = [
  { id: 'cat-flete', nombre: 'Flete Camión', icono: '🚚', colorBadge: 'amber', descripcion: 'Transporte y furgón refrigerado', esFrecuente: true, vecesUsada: 0, activa: true },
  { id: 'cat-pescado', nombre: 'Pago Pescado', icono: '🐟', colorBadge: 'cyan', descripcion: 'Compra contado proveedor costa', esFrecuente: true, vecesUsada: 0, activa: true },
  { id: 'cat-hielo', nombre: 'Hielo / Cavas', icono: '🧊', colorBadge: 'blue', descripcion: 'Conservación en frío y empaque', esFrecuente: true, vecesUsada: 0, activa: true },
  { id: 'cat-insumos', nombre: 'Insumos Bodega', icono: '📦', colorBadge: 'purple', descripcion: 'Bolsas, cajas, cinta, empaques', esFrecuente: true, vecesUsada: 0, activa: true },
  { id: 'cat-domicilios', nombre: 'Pago Domicilios', icono: '🛵', colorBadge: 'emerald', descripcion: 'Mensajería y fletes urbanos', esFrecuente: true, vecesUsada: 0, activa: true },
  { id: 'cat-cafeteria', nombre: 'Cafetería / Refrigerios', icono: '☕', colorBadge: 'rose', descripcion: 'Alimentación y tintos operarios', esFrecuente: false, vecesUsada: 0, activa: true },
  { id: 'cat-aseo', nombre: 'Aseo y Limpieza', icono: '🧹', colorBadge: 'teal', descripcion: 'Desinfección de cuartos y planta', esFrecuente: false, vecesUsada: 0, activa: true },
  { id: 'cat-menor', nombre: 'Gasto Operativo Menor', icono: '🏷️', colorBadge: 'slate', descripcion: 'Otros imprevistos menores', esFrecuente: false, vecesUsada: 0, activa: true }
];

// ── Callbacks de integración ─────────────────────────────────────────────────
// El servicio NO importa stores ni otros servicios directamente.
// La UI/store inyecta callbacks opcionalmente para reaccionar a eventos.
export interface CashServiceCallbacks {
  onTurnoActivo?: (turno: TurnoCaja | null) => void;
  onAjusteContable?: (params: {
    categoryKey: string; amount: number; referenceType: string;
    referenceId: string; description: string; branchId: string; createdBy: string;
  }) => Promise<void>;
}

// ── Legacy sync CashService (preservado para compatibilidad con localDb) ──────
class LegacyCashService {
  private callbacks: CashServiceCallbacks = {};
  private activeTenantId: string | null = null;

  /** Inyecta callbacks de integración (store, contabilidad) sin crear imports circulares. */
  public setCallbacks(cb: CashServiceCallbacks): void {
    this.callbacks = cb;
  }

  public setTenantId(tenantId: string | null): void {
    this.activeTenantId = tenantId ? tenantId.trim() || null : null;
  }

  public getExplicitTenantId(): string | null {
    return this.activeTenantId;
  }

  public getTenantId(): string | null {
    if (this.activeTenantId) return this.activeTenantId;
    try {
      const persisted = localDb.load<any>('auth_session', null);
      return persisted?.activeTenant?.id || null;
    } catch {
      return null;
    }
  }

  private loadScoped<T>(key: localDb.DbKey, fallback: T): T {
    const tenantId = this.getTenantId();
    if (tenantId) {
      const scoped = localDb.loadForTenant<T | null>(key, tenantId, null);
      if (scoped !== null) return scoped;
      if (tenantId === 'tenant-01') {
        return localDb.load<T>(key, fallback);
      }
      return fallback;
    }
    return localDb.load<T>(key, fallback);
  }

  private saveScoped<T>(key: localDb.DbKey, data: T): void {
    const tenantId = this.getTenantId();
    if (tenantId) {
      localDb.saveForTenant(key, tenantId, data);
      return;
    }
    localDb.save(key, data);
  }

  constructor() {
    this.seedCajasParaBodegas();
    this.seedCategoriasGastos();
  }

  public seedCajasParaBodegas(): void {
    const bodegas = this.loadScoped<any[]>('bodegas', [
      { id: '1', nombre: 'Bodega Principal', activa: true },
      { id: '2', nombre: 'Bodega Averías', activa: true }
    ]);
    const cajas = this.loadScoped<Caja[]>('cajas', []);
    let modified = false;

    cajas.forEach(c => {
      const match = bodegas.find(b => b.nombre === c.bodegaId);
      if (match) { c.bodegaId = match.id; modified = true; }
    });

    bodegas.forEach(bodega => {
      if (!cajas.some(c => c.bodegaId === bodega.id && c.nombre.includes('Caja Menor'))) {
        cajas.push({ id: generateId('caja'), bodegaId: bodega.id, nombre: `Caja Menor - ${bodega.nombre}`, tipo: 'MENOR' as const, activa: true });
        modified = true;
      }
      if ((bodega.id === '1' || bodega.nombre === 'Bodega Principal') &&
        !cajas.some(c => c.bodegaId === bodega.id && c.nombre.includes('Caja Mayor'))) {
        cajas.push({ id: generateId('caja'), bodegaId: bodega.id, nombre: `Caja Mayor - ${bodega.nombre}`, tipo: 'MAYOR' as const, activa: true });
        modified = true;
      }
    });

    if (modified) this.saveScoped('cajas', cajas);
  }

  public getCajas(): Caja[] { return this.loadScoped<Caja[]>('cajas', []); }
  public getCajasPorBodega(bodegaId: string): Caja[] {
    return this.getCajas().filter(c => c.bodegaId === bodegaId && c.activa);
  }

  public guardarCaja(caja: Caja): ResultadoOperacion<Caja> {
    try {
      const cajas = this.getCajas();
      const i = cajas.findIndex(c => c.id === caja.id);
      if (i >= 0) cajas[i] = caja; else cajas.push(caja);
      this.saveScoped('cajas', cajas);
      return { data: caja, error: null };
    } catch (e: any) { return { data: null, error: e.message || 'Error al guardar la caja' }; }
  }

  public getTurnos(): TurnoCaja[] { return this.loadScoped<TurnoCaja[]>('turnosCaja', []); }
  public getTurnoPorId(turnoId: string): TurnoCaja | null {
    if (!turnoId) return null;
    return this.getTurnos().find(t => t.id === turnoId) || null;
  }
  public getTurnoActivo(cajaId: string): TurnoCaja | null {
    return this.getTurnos().find(t => t.cajaId === cajaId && t.estado === 'ABIERTO') || null;
  }
  public getTurnoActivoGlobal(): TurnoCaja | null {
    return this.getTurnos().find(t => t.estado === 'ABIERTO') || null;
  }

  /**
   * Aplica un delta atómico sobre los saldos del turno persistido en `turnosCaja`
   * (usado por `cashFlowService` al registrar o anular movimientos de caja).
   */
  public aplicarDeltaMovimientoTurno(params: {
    turnoId: string;
    naturaleza: 'INGRESO' | 'EGRESO';
    medioPago: MedioPagoCajaMovimiento;
    monto: number;
    esBaseInicial?: boolean;
  }): ResultadoOperacion<TurnoCaja> {
    try {
      const turnos = this.getTurnos();
      const idx = turnos.findIndex(t => t.id === params.turnoId);
      if (idx === -1) return { data: null, error: 'Turno no encontrado' };

      const turno = { ...turnos[idx] };
      if (!params.esBaseInicial) {
        const delta = Number(params.monto) * (params.naturaleza === 'INGRESO' ? 1 : -1);
        const round2 = (v: number) => Math.round(v * 100) / 100;

        turno.saldoTeoricoGlobal = round2((turno.saldoTeoricoGlobal || 0) + delta);
        if (params.medioPago === 'EFECTIVO') {
          turno.totalEfectivo = round2((turno.totalEfectivo || 0) + delta);
        } else if (params.medioPago === 'DATAFONO') {
          turno.totalDatafono = round2((turno.totalDatafono || 0) + delta);
        } else {
          // TRANSFERENCIA o BILLETERA_DIGITAL impactan el flujo bancario/digital, no la gaveta física
          turno.totalTransferencias = round2((turno.totalTransferencias || 0) + delta);
        }
      }

      turno.updatedAt = new Date().toISOString();
      turnos[idx] = turno;
      this.saveScoped('turnosCaja', turnos);

      if (turno.estado === 'ABIERTO') {
        this.callbacks.onTurnoActivo?.(turno);
      }
      return { data: turno, error: null };
    } catch (e: any) {
      return { data: null, error: e.message || 'Error al actualizar saldo del turno' };
    }
  }

  /**
   * Ajusta explícitamente los saldos de un turno persistido por deltas parciales.
   */
  public ajustarSaldoTurno(params: {
    turnoId: string;
    deltaEfectivo?: number;
    deltaDatafono?: number;
    deltaTransferencias?: number;
    deltaGlobal?: number;
  }): ResultadoOperacion<TurnoCaja> {
    try {
      const turnos = this.getTurnos();
      const idx = turnos.findIndex(t => t.id === params.turnoId);
      if (idx === -1) return { data: null, error: 'Turno no encontrado' };

      const round2 = (v: number) => Math.round(v * 100) / 100;
      const turno = { ...turnos[idx] };
      const dEf = params.deltaEfectivo || 0;
      const dDat = params.deltaDatafono || 0;
      const dTr = params.deltaTransferencias || 0;
      const dGl = params.deltaGlobal ?? (dEf + dDat + dTr);

      turno.totalEfectivo = round2((turno.totalEfectivo || 0) + dEf);
      turno.totalDatafono = round2((turno.totalDatafono || 0) + dDat);
      turno.totalTransferencias = round2((turno.totalTransferencias || 0) + dTr);
      turno.saldoTeoricoGlobal = round2((turno.saldoTeoricoGlobal || 0) + dGl);
      turno.updatedAt = new Date().toISOString();

      turnos[idx] = turno;
      this.saveScoped('turnosCaja', turnos);
      if (turno.estado === 'ABIERTO') {
        this.callbacks.onTurnoActivo?.(turno);
      }
      return { data: turno, error: null };
    } catch (e: any) {
      return { data: null, error: e.message || 'Error al ajustar saldo del turno' };
    }
  }

  /**
   * Sincroniza en caché scoped local un turno cargado desde Supabase para que
   * `registrarMovimiento` y `cerrarTurno` no fallen con 'Turno no encontrado'.
   */
  public syncTurnoRemoto(turno: TurnoCaja | null): void {
    if (!turno || !turno.id) return;
    const turnos = this.getTurnos();
    const idx = turnos.findIndex(t => t.id === turno.id);
    if (idx === -1) {
      turnos.push(turno);
      this.saveScoped('turnosCaja', turnos);
    } else if (turno.updatedAt && turnos[idx].updatedAt && turno.updatedAt > turnos[idx].updatedAt) {
      turnos[idx] = turno;
      this.saveScoped('turnosCaja', turnos);
    }
  }

  public abrirTurno(
    cajaIdOrParams: string | { cajaId: string; cajeroId: string; montoBaseInicial?: number; baseInicial?: number; detalleApertura?: DetalleArqueo; notasApertura?: string },
    cajeroIdParam?: string,
    baseInicialParam?: number,
    detalleAperturaParam?: DetalleArqueo,
    notasAperturaParam?: string
  ): ResultadoOperacion<TurnoCaja> & { success: boolean; datos: TurnoCaja | null } {
    try {
      const isObj = typeof cajaIdOrParams === 'object' && cajaIdOrParams !== null;
      const cajaId = isObj ? cajaIdOrParams.cajaId : cajaIdOrParams;
      const cajeroId = isObj ? cajaIdOrParams.cajeroId : (cajeroIdParam || 'cajero-default');
      const baseInicial = isObj ? (cajaIdOrParams.montoBaseInicial ?? cajaIdOrParams.baseInicial ?? 0) : (baseInicialParam ?? 0);
      const detalleApertura = isObj ? cajaIdOrParams.detalleApertura : detalleAperturaParam;
      const notasApertura = isObj ? cajaIdOrParams.notasApertura : notasAperturaParam;

      if (this.getTurnoActivo(cajaId)) return { data: null, datos: null, success: false, error: 'La caja ya tiene un turno abierto' };
      const caja = this.getCajas().find(c => c.id === cajaId);
      const branch_id = caja?.bodegaId || 'default';

      const nuevoTurno: TurnoCaja = {
        id: generateId('trn'), cajaId, branch_id, cajeroId,
        fechaApertura: new Date().toISOString(), fechaCierre: null, baseInicial,
        detalleArqueoApertura: detalleApertura, saldoTeoricoGlobal: 0,
        totalEfectivo: 0, totalDatafono: 0, totalTransferencias: 0,
        saldoFisicoEfectivo: null, diferenciaEfectivo: null, estado: 'ABIERTO',
        justificacion: null, notasApertura: notasApertura || null,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), createdBy: cajeroId
      };

      const turnos = this.getTurnos();
      turnos.push(nuevoTurno);
      this.saveScoped('turnosCaja', turnos);

      if (baseInicial > 0) {
        this.registrarMovimiento(nuevoTurno.id, cajaId, 'INGRESO_BASE_INICIAL', 'EFECTIVO', baseInicial, 'Apertura de caja - Base Inicial', null, cajeroId);
        nuevoTurno.totalEfectivo = baseInicial;
        nuevoTurno.saldoTeoricoGlobal = baseInicial;
      }

      // Notificar al store vía callback (sin importación directa)
      this.callbacks.onTurnoActivo?.(nuevoTurno);
      void this.syncOpenTurnoToSupabase(nuevoTurno);
      return { data: nuevoTurno, datos: nuevoTurno, success: true, error: null };
    } catch (e: any) { return { data: null, datos: null, success: false, error: e.message || 'Error al abrir el turno' }; }
  }

  private async syncOpenTurnoToSupabase(turno: TurnoCaja): Promise<void> {
    if (typeof window === 'undefined') return;
    if (typeof process !== 'undefined' && process.env && (process.env.VITEST || process.env.NODE_ENV === 'test')) {
      return;
    }

    try {
      const sb = getSupabaseClient();
      const { data: sessionData } = await sb.auth.getSession();
      if (!sessionData?.session) return;

      const empresaUuid = resolveTenantUuid(this.getTenantId());
      if (!empresaUuid) return;

      const { data: cajaRows, error: cajaErr } = await sb
        .from('cajas_pos')
        .select('id')
        .eq('empresa_id', empresaUuid)
        .eq('activa', true)
        .limit(1);

      if (cajaErr || !cajaRows || cajaRows.length === 0) return;

      const turnoUuid = toCanonicalUuid(turno.id, 'turnos_pos');
      const cajeroUuid = isValidUuid(turno.cajeroId)
        ? turno.cajeroId.toLowerCase()
        : toCanonicalUuid(turno.cajeroId, 'actor');

      const { error: upsertErr } = await sb.from('turnos_pos').upsert(
        {
          id: turnoUuid,
          empresa_id: empresaUuid,
          caja_id: cajaRows[0].id,
          cajero_id: cajeroUuid,
          cajero_nombre: turno.cajeroId,
          consecutivo_turno: turno.id,
          fecha_apertura: turno.fechaApertura,
          base_inicial: turno.baseInicial,
          total_efectivo: turno.baseInicial,
          estado: 'ABIERTO',
        },
        { onConflict: 'id' }
      );

      if (upsertErr) {
        console.warn('[CashService] No se pudo sincronizar turno abierto a turnos_pos:', upsertErr.message);
      }
    } catch (err: any) {
      console.warn('[CashService] Fallback local en syncOpenTurnoToSupabase:', err?.message || err);
    }
  }

  public cerrarTurno(
    turnoId: string,
    recaudoFisico: { efectivo: number; datafono: number; transferencia: number; detalleEfectivo?: DetalleArqueo },
    justificacion: string | null,
    usuarioId: string,
    options?: {
      efectivoTeoricoEnCaja?: number;
      resumenFlujo?: FlujoCajaTurnoResumen;
      esModoArqueoCiego?: boolean;
      permitirDiferenciaCiega?: boolean;
    }
  ): ResultadoOperacion<TurnoCaja> {
    try {
      const turnos = this.getTurnos();
      const index = turnos.findIndex(t => t.id === turnoId);
      if (index === -1) return { data: null, error: 'Turno no encontrado' };

      const turno = turnos[index];
      if (turno.estado !== 'ABIERTO') return { data: null, error: 'El turno ya se encuentra cerrado o auditado' };

      const efectivoTeorico = options?.efectivoTeoricoEnCaja ?? turno.totalEfectivo;
      const difEfectivo = Math.round((recaudoFisico.efectivo - efectivoTeorico) * 100) / 100;
      const difDatafono = Math.round((recaudoFisico.datafono - turno.totalDatafono) * 100) / 100;
      const difTransfer = Math.round((recaudoFisico.transferencia - turno.totalTransferencias) * 100) / 100;

      const hayDiferencia = difEfectivo !== 0 || difDatafono !== 0 || difTransfer !== 0;
      const esCierreCiego = Boolean(options?.esModoArqueoCiego || options?.permitirDiferenciaCiega);
      let justificacionEfectiva: string | null = justificacion;

      if (hayDiferencia && (!justificacion || justificacion.trim() === '')) {
        if (!esCierreCiego) {
          return { data: null, error: 'Debe justificar la diferencia detectada en el cuadre de caja' };
        }
        justificacionEfectiva = 'Cierre ciego de cajero — pendiente conciliación administrativa';
      }

      turno.saldoFisicoEfectivo = recaudoFisico.efectivo;
      turno.diferenciaEfectivo = difEfectivo;
      turno.saldoFisicoDatafono = recaudoFisico.datafono;
      turno.diferenciaDatafono = difDatafono;
      turno.saldoFisicoTransferencias = recaudoFisico.transferencia;
      turno.diferenciaTransferencias = difTransfer;
      if (recaudoFisico.detalleEfectivo) turno.detalleArqueoCierre = recaudoFisico.detalleEfectivo;
      if (options?.resumenFlujo) {
        (turno as TurnoCaja & { resumenFlujoCierre?: FlujoCajaTurnoResumen }).resumenFlujoCierre = options.resumenFlujo;
      }
      turno.fechaCierre = new Date().toISOString();
      turno.estado = 'CERRADO';
      turno.justificacion = justificacionEfectiva;
      turno.updatedAt = new Date().toISOString();
      turno.updatedBy = usuarioId;
      turnos[index] = turno;
      this.saveScoped('turnosCaja', turnos);

      const registrarAjuste = (dif: number, mp: MetodoPago) => {
        if (dif === 0) return;
        const tipo: TipoMovimientoCaja = dif > 0 ? 'AJUSTE_SOBRANTE' : 'AJUSTE_FALTANTE';
        const notaAjuste = justificacionEfectiva || 'Cierre de turno';
        this.registrarMovimiento(turno.id, turno.cajaId, tipo, mp, Math.abs(dif), `Ajuste automático: ${notaAjuste}`, null, usuarioId);
        this.callbacks.onAjusteContable?.({
          categoryKey: dif > 0 ? 'SALE_CASH' : 'EXPENSE_GENERAL',
          amount: Math.abs(dif), referenceType: 'CASH_SHIFT', referenceId: turno.id,
          description: `Ajuste de caja (${tipo}) - ${mp}: ${notaAjuste}`,
          branchId: turno.branch_id, createdBy: usuarioId
        })?.catch(console.error);
      };
      registrarAjuste(difEfectivo, 'EFECTIVO');
      registrarAjuste(difDatafono, 'DATAFONO');
      registrarAjuste(difTransfer, 'TRANSFERENCIA');

      // Notificar al store vía callback
      this.callbacks.onTurnoActivo?.(null);
      return { data: turno, error: null };
    } catch (e: any) { return { data: null, error: e.message || 'Error al cerrar el turno' }; }
  }

  public getMovimientos(turnoId?: string): MovimientoCaja[] {
    const todos = this.loadScoped<MovimientoCaja[]>('movimientosCaja', []);
    return turnoId ? todos.filter(m => m.turnoId === turnoId) : todos;
  }

  public obtenerMovimientosTurno(turnoId: string): MovimientoCaja[] {
    return this.getMovimientos(turnoId);
  }

  public registrarMovimiento(turnoId: string, cajaId: string, tipo: TipoMovimientoCaja, metodoPago: MetodoPago, monto: number, concepto: string, referenciaId: string | null, usuarioId: string): ResultadoOperacion<MovimientoCaja> {
    try {
      if (monto <= 0) return { data: null, error: 'El monto debe ser mayor a cero' };
      const turnos = this.getTurnos();
      const idx = turnos.findIndex(t => t.id === turnoId);
      if (idx === -1) return { data: null, error: 'Turno no encontrado' };
      const turno = turnos[idx];
      if (turno.estado !== 'ABIERTO' && tipo !== 'AJUSTE_FALTANTE' && tipo !== 'AJUSTE_SOBRANTE') {
        return { data: null, error: 'No se pueden registrar movimientos en un turno cerrado' };
      }

      const nuevoMovimiento: MovimientoCaja = {
        id: generateId('mov'), turnoId, cajaId, branch_id: turno.branch_id,
        tipo, metodoPago, monto, concepto, referenciaId,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), createdBy: usuarioId
      };
      const movimientos = this.loadScoped<MovimientoCaja[]>('movimientosCaja', []);
      movimientos.push(nuevoMovimiento);
      this.saveScoped('movimientosCaja', movimientos);

      if (!['AJUSTE_FALTANTE', 'AJUSTE_SOBRANTE'].includes(tipo)) {
        const esIngreso = ['INGRESO_VENTA', 'INGRESO_ABONO', 'INGRESO_TRASLADO', 'INGRESO_BASE_INICIAL'].includes(tipo);
        const delta = monto * (esIngreso ? 1 : -1);
        turno.saldoTeoricoGlobal += delta;
        if (metodoPago === 'EFECTIVO') turno.totalEfectivo += delta;
        if (metodoPago === 'DATAFONO') turno.totalDatafono += delta;
        if (metodoPago === 'TRANSFERENCIA') turno.totalTransferencias += delta;
        turnos[idx] = turno;
        this.saveScoped('turnosCaja', turnos);
      }

      return { data: nuevoMovimiento, error: null };
    } catch (e: any) { return { data: null, error: e.message || 'Error al registrar el movimiento' }; }
  }

  public registrarEgresoOperativo(params: {
    turnoId: string;
    cajaId: string;
    categoriaEgreso: CategoriaEgresoOperativo;
    metodoPago: MetodoPago;
    monto: number;
    concepto: string;
    referenciaId?: string | null;
    usuarioId: string;
    metadata?: MovimientoCaja['metadata'];
  }): ResultadoOperacion<MovimientoCaja> {
    try {
      if (params.monto <= 0) return { data: null, error: 'El monto debe ser mayor a cero' };
      const turnos = this.getTurnos();
      const idx = turnos.findIndex(t => t.id === params.turnoId);
      if (idx === -1) return { data: null, error: 'Turno no encontrado' };
      const turno = turnos[idx];
      if (turno.estado !== 'ABIERTO') {
        return { data: null, error: 'No se pueden registrar movimientos en un turno cerrado' };
      }

      // Validación estricta de saldo en efectivo (EARS-W01)
      if (params.metodoPago === 'EFECTIVO' && turno.totalEfectivo < params.monto) {
        return {
          data: null,
          error: `Saldo en efectivo insuficiente ($${turno.totalEfectivo.toLocaleString()} COP disponibles, requerido $${params.monto.toLocaleString()} COP). Puede pagar por transferencia bancaria o registrar a crédito.`,
        };
      }

      const nuevoMovimiento: MovimientoCaja = {
        id: generateId('mov'),
        turnoId: params.turnoId,
        cajaId: params.cajaId,
        branch_id: turno.branch_id,
        tipo: 'EGRESO_GASTO',
        metodoPago: params.metodoPago,
        monto: params.monto,
        concepto: params.concepto,
        referenciaId: params.referenciaId || null,
        categoriaEgreso: params.categoriaEgreso,
        metadata: params.metadata,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        createdBy: params.usuarioId,
      };

      const movimientos = this.loadScoped<MovimientoCaja[]>('movimientosCaja', []);
      movimientos.push(nuevoMovimiento);
      this.saveScoped('movimientosCaja', movimientos);

      const delta = -params.monto;
      turno.saldoTeoricoGlobal += delta;
      if (params.metodoPago === 'EFECTIVO') turno.totalEfectivo += delta;
      if (params.metodoPago === 'DATAFONO') turno.totalDatafono += delta;
      if (params.metodoPago === 'TRANSFERENCIA') turno.totalTransferencias += delta;
      turnos[idx] = turno;
      this.saveScoped('turnosCaja', turnos);

      if (params.categoriaEgreso) {
        this.incrementarUsoCategoria(params.categoriaEgreso);
      }

      return { data: nuevoMovimiento, error: null };
    } catch (e: any) {
      return { data: null, error: e.message || 'Error al registrar el egreso operativo' };
    }
  }

  public seedCategoriasGastos(): void {
    const existentes = this.loadScoped<CategoriaGastoConfig[]>('categoriasGastos', []);
    if (!existentes || existentes.length === 0) {
      this.saveScoped('categoriasGastos', CATEGORIAS_SEMILLA_GASTOS);
    }
  }

  public getCategoriasGastos(tenantId?: string): CategoriaGastoConfig[] {
    this.seedCategoriasGastos();
    const categorias = this.loadScoped<CategoriaGastoConfig[]>('categoriasGastos', CATEGORIAS_SEMILLA_GASTOS);
    return categorias.filter(c => c.activa !== false && (!tenantId || !c.tenantId || c.tenantId === tenantId || c.tenantId === 'default'));
  }

  public crearCategoriaGasto(params: {
    nombre: string;
    icono?: string;
    colorBadge?: string;
    descripcion?: string;
    esFrecuente?: boolean;
    tenantId?: string;
  }): CategoriaGastoConfig {
    const nombreLimpio = params.nombre.trim();
    if (!nombreLimpio) throw new Error('El nombre de la categoría no puede estar vacío');

    const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const normBuscada = normalizar(nombreLimpio);

    const todas = this.loadScoped<CategoriaGastoConfig[]>('categoriasGastos', CATEGORIAS_SEMILLA_GASTOS);
    const existente = todas.find(c => normalizar(c.nombre) === normBuscada);
    if (existente) {
      return existente; // EARS-W01: retorno amigable sin duplicar
    }

    const nueva: CategoriaGastoConfig = {
      id: generateId('cat'),
      nombre: nombreLimpio,
      icono: params.icono || '🏷️',
      colorBadge: params.colorBadge || 'rose',
      descripcion: params.descripcion || '',
      esFrecuente: params.esFrecuente ?? false,
      vecesUsada: 1, // Inicializar con uso activo
      activa: true,
      tenantId: params.tenantId || 'default',
      createdAt: new Date().toISOString()
    };

    todas.push(nueva);
    this.saveScoped('categoriasGastos', todas);
    return nueva;
  }

  public incrementarUsoCategoria(nombreOCodigo: string): void {
    if (!nombreOCodigo) return;
    const todas = this.loadScoped<CategoriaGastoConfig[]>('categoriasGastos', CATEGORIAS_SEMILLA_GASTOS);
    const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const norm = normalizar(nombreOCodigo);

    const cat = todas.find(c => normalizar(c.id) === norm || normalizar(c.nombre) === norm);
    if (cat) {
      cat.vecesUsada = (cat.vecesUsada || 0) + 1;
      this.saveScoped('categoriasGastos', todas);
    }
  }

  public obtenerCategoriasMasUsadas(movimientos?: MovimientoCaja[], limite: number = 6): CategoriaGastoConfig[] {
    const categorias = this.getCategoriasGastos();
    const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

    // Conteo en vivo de los movimientos provistos (ej. del día o turno actual)
    const conteo = new Map<string, number>();
    if (movimientos && movimientos.length > 0) {
      movimientos.forEach(m => {
        if (m.tipo === 'EGRESO_GASTO' && m.categoriaEgreso) {
          const key = normalizar(m.categoriaEgreso);
          conteo.set(key, (conteo.get(key) || 0) + 1);
        }
      });
    }

    return [...categorias].sort((a, b) => {
      const usosA = (conteo.get(normalizar(a.nombre)) || conteo.get(normalizar(a.id)) || 0) + (a.vecesUsada || 0);
      const usosB = (conteo.get(normalizar(b.nombre)) || conteo.get(normalizar(b.id)) || 0) + (b.vecesUsada || 0);
      if (usosB !== usosA) return usosB - usosA;
      if (a.esFrecuente && !b.esFrecuente) return -1;
      if (!a.esFrecuente && b.esFrecuente) return 1;
      return a.nombre.localeCompare(b.nombre);
    }).slice(0, limite);
  }

  public getTraslados(): TrasladoDinero[] { return this.loadScoped<TrasladoDinero[]>('trasladosDinero', []); }

  public trasladarDinero(turnoOrigenId: string, cajaDestinoId: string, metodoPago: MetodoPago, monto: number, concepto: string, usuarioId: string): ResultadoOperacion<TrasladoDinero> {
    try {
      const turnoOrigen = this.getTurnos().find(t => t.id === turnoOrigenId);
      if (!turnoOrigen || turnoOrigen.estado !== 'ABIERTO') return { data: null, error: 'El turno de origen no es válido o no está abierto' };
      const saldo = metodoPago === 'EFECTIVO' ? turnoOrigen.totalEfectivo : metodoPago === 'DATAFONO' ? turnoOrigen.totalDatafono : turnoOrigen.totalTransferencias;
      if (saldo < monto) return { data: null, error: `Fondos insuficientes en ${metodoPago}` };
      const turnoDestino = this.getTurnoActivo(cajaDestinoId);
      if (!turnoDestino) return { data: null, error: 'La caja destino no tiene un turno abierto' };

      const nuevoTraslado: TrasladoDinero = {
        id: generateId('tsl'), cajaOrigenId: turnoOrigen.cajaId, cajaDestinoId,
        metodoPago, monto, concepto, estado: 'COMPLETADO',
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), createdBy: usuarioId
      };
      const traslados = this.getTraslados();
      traslados.push(nuevoTraslado);
      this.saveScoped('trasladosDinero', traslados);
      this.registrarMovimiento(turnoOrigen.id, turnoOrigen.cajaId, 'EGRESO_TRASLADO', metodoPago, monto, `Traslado saliente: ${concepto}`, nuevoTraslado.id, usuarioId);
      this.registrarMovimiento(turnoDestino.id, turnoDestino.cajaId, 'INGRESO_TRASLADO', metodoPago, monto, `Traslado entrante: ${concepto}`, nuevoTraslado.id, usuarioId);

      return { data: nuevoTraslado, error: null };
    } catch (e: any) { return { data: null, error: e.message || 'Error al procesar el traslado' }; }
  }
}

export const cashService = new LegacyCashService();

// ── Nueva API async basada en IDataService ────────────────────────────────────
export class CashService {
  private callbacks: CashServiceCallbacks = {};

  constructor(private dataService: IDataService = new LocalDataService()) { }

  public setCallbacks(cb: CashServiceCallbacks): void {
    this.callbacks = cb;
  }

  async getCajas(): Promise<Caja[]> { return this.dataService.getAll<Caja>('cajas'); }
  async getCajasPorBodega(bodegaId: string): Promise<Caja[]> {
    return (await this.getCajas()).filter(c => c.bodegaId === bodegaId && c.activa);
  }

  async guardarCaja(caja: Caja): Promise<ResultadoOperacion<Caja>> {
    try { await this.dataService.create('cajas', caja); return { data: caja, error: null }; }
    catch (e: any) { return { data: null, error: e.message || 'Error al guardar la caja' }; }
  }

  async abrirTurno(cajaId: string, cajeroId: string, baseInicial: number, detalleApertura?: DetalleArqueo, notasApertura?: string): Promise<ResultadoOperacion<TurnoCaja>> {
    try {
      const turnos = await this.dataService.getAll<TurnoCaja>('turnos_caja');
      if (turnos.find(t => t.cajaId === cajaId && t.estado === 'ABIERTO')) {
        return { data: null, error: 'La caja ya tiene un turno abierto' };
      }
      const cajas = await this.getCajas();
      const branch_id = cajas.find(c => c.id === cajaId)?.bodegaId || 'default';

      const nuevoTurno: TurnoCaja = {
        id: generateId('trn'), cajaId, branch_id, cajeroId,
        fechaApertura: new Date().toISOString(), fechaCierre: null, baseInicial,
        detalleArqueoApertura: detalleApertura, saldoTeoricoGlobal: 0,
        totalEfectivo: 0, totalDatafono: 0, totalTransferencias: 0,
        saldoFisicoEfectivo: null, diferenciaEfectivo: null, estado: 'ABIERTO',
        justificacion: null, notasApertura: notasApertura || null,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), createdBy: cajeroId,
      };

      await this.dataService.create('turnos_caja', nuevoTurno);
      if (baseInicial > 0) {
        await this.registrarMovimiento(nuevoTurno.id, cajaId, 'INGRESO_BASE_INICIAL', 'EFECTIVO', baseInicial, 'Apertura de caja - Base Inicial', null);
      }
      this.callbacks.onTurnoActivo?.(nuevoTurno);
      return { data: nuevoTurno, error: null };
    } catch (e: any) { return { data: null, error: e.message || 'Error al abrir el turno' }; }
  }

  async cerrarTurno(turnoId: string, recaudoFisico: { efectivo: number; datafono: number; transferencia: number; detalleEfectivo?: DetalleArqueo }, justificacion: string | null): Promise<ResultadoOperacion<TurnoCaja>> {
    try {
      const turno = await this.dataService.getById<TurnoCaja>('turnos_caja', turnoId);
      if (!turno) return { data: null, error: 'Turno no encontrado' };
      if (turno.estado !== 'ABIERTO') return { data: null, error: 'El turno ya se encuentra cerrado o auditado' };

      const difEfectivo = recaudoFisico.efectivo - turno.totalEfectivo;
      const difDatafono = recaudoFisico.datafono - turno.totalDatafono;
      const difTransfer = recaudoFisico.transferencia - turno.totalTransferencias;

      if ((difEfectivo + difDatafono + difTransfer) !== 0 && (!justificacion || !justificacion.trim())) {
        return { data: null, error: 'Debe justificar la diferencia detectada en el cuadre de caja' };
      }

      const update: Partial<TurnoCaja> = {
        saldoFisicoEfectivo: recaudoFisico.efectivo, diferenciaEfectivo: difEfectivo,
        saldoFisicoDatafono: recaudoFisico.datafono, diferenciaDatafono: difDatafono,
        saldoFisicoTransferencias: recaudoFisico.transferencia, diferenciaTransferencias: difTransfer,
        detalleArqueoCierre: recaudoFisico.detalleEfectivo ?? turno.detalleArqueoCierre,
        fechaCierre: new Date().toISOString(), estado: 'CERRADO',
        justificacion, updatedAt: new Date().toISOString(),
      };
      await this.dataService.update('turnos_caja', turnoId, update as any);

      const regAjuste = async (dif: number, mp: MetodoPago) => {
        if (dif === 0) return;
        const tipo: TipoMovimientoCaja = dif > 0 ? 'AJUSTE_SOBRANTE' : 'AJUSTE_FALTANTE';
        await this.registrarMovimiento(turnoId, turno.cajaId, tipo, mp, Math.abs(dif), `Ajuste automático: ${justificacion}`, null);
        await this.callbacks.onAjusteContable?.({
          categoryKey: dif > 0 ? 'SALE_CASH' : 'EXPENSE_GENERAL',
          amount: Math.abs(dif), referenceType: 'CASH_SHIFT', referenceId: turno.id,
          description: `Ajuste de caja (${tipo}) - ${mp}: ${justificacion}`,
          branchId: turno.branch_id, createdBy: turno.createdBy
        })?.catch(console.error);
      };
      await Promise.all([regAjuste(difEfectivo, 'EFECTIVO'), regAjuste(difDatafono, 'DATAFONO'), regAjuste(difTransfer, 'TRANSFERENCIA')]);

      this.callbacks.onTurnoActivo?.(null);
      return { data: { ...turno, ...update }, error: null };
    } catch (e: any) { return { data: null, error: e.message || 'Error al cerrar el turno' }; }
  }

  async getMovimientos(turnoId?: string): Promise<MovimientoCaja[]> {
    const todos = await this.dataService.getAll<MovimientoCaja>('movimientos_caja');
    return turnoId ? todos.filter(m => m.turnoId === turnoId) : todos;
  }

  async registrarMovimiento(turnoId: string, cajaId: string, tipo: TipoMovimientoCaja, metodoPago: MetodoPago, monto: number, concepto: string, referenciaId: string | null): Promise<ResultadoOperacion<MovimientoCaja>> {
    try {
      if (monto <= 0) return { data: null, error: 'El monto debe ser mayor a cero' };
      const turno = await this.dataService.getById<TurnoCaja>('turnos_caja', turnoId);
      if (!turno) return { data: null, error: 'Turno no encontrado' };
      if (turno.estado !== 'ABIERTO' && tipo !== 'AJUSTE_FALTANTE' && tipo !== 'AJUSTE_SOBRANTE') {
        return { data: null, error: 'No se pueden registrar movimientos en un turno cerrado' };
      }
      const nuevoMovimiento: MovimientoCaja = {
        id: generateId('mov'), turnoId, cajaId, branch_id: turno.branch_id,
        tipo, metodoPago, monto, concepto, referenciaId,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), createdBy: '',
      };
      await this.dataService.create('movimientos_caja', nuevoMovimiento);
      return { data: nuevoMovimiento, error: null };
    } catch (e: any) { return { data: null, error: e.message || 'Error al registrar el movimiento' }; }
  }

  async registrarEgresoOperativo(params: {
    turnoId: string;
    cajaId: string;
    categoriaEgreso: CategoriaEgresoOperativo;
    metodoPago: MetodoPago;
    monto: number;
    concepto: string;
    referenciaId?: string | null;
    metadata?: MovimientoCaja['metadata'];
  }): Promise<ResultadoOperacion<MovimientoCaja>> {
    try {
      if (params.monto <= 0) return { data: null, error: 'El monto debe ser mayor a cero' };
      const turno = await this.dataService.getById<TurnoCaja>('turnos_caja', params.turnoId);
      if (!turno) return { data: null, error: 'Turno no encontrado' };
      if (turno.estado !== 'ABIERTO') {
        return { data: null, error: 'No se pueden registrar movimientos en un turno cerrado' };
      }

      if (params.metodoPago === 'EFECTIVO' && turno.totalEfectivo < params.monto) {
        return {
          data: null,
          error: `Saldo en efectivo insuficiente ($${turno.totalEfectivo.toLocaleString()} COP disponibles, requerido $${params.monto.toLocaleString()} COP).`,
        };
      }

      const nuevoMovimiento: MovimientoCaja = {
        id: generateId('mov'),
        turnoId: params.turnoId,
        cajaId: params.cajaId,
        branch_id: turno.branch_id,
        tipo: 'EGRESO_GASTO',
        metodoPago: params.metodoPago,
        monto: params.monto,
        concepto: params.concepto,
        referenciaId: params.referenciaId || null,
        categoriaEgreso: params.categoriaEgreso,
        metadata: params.metadata,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        createdBy: '',
      };
      await this.dataService.create('movimientos_caja', nuevoMovimiento);
      return { data: nuevoMovimiento, error: null };
    } catch (e: any) {
      return { data: null, error: e.message || 'Error al registrar el egreso operativo' };
    }
  }

  async trasladarDinero(turnoOrigenId: string, cajaDestinoId: string, metodoPago: MetodoPago, monto: number, concepto: string): Promise<ResultadoOperacion<TrasladoDinero>> {
    try {
      const turnoOrigen = await this.dataService.getById<TurnoCaja>('turnos_caja', turnoOrigenId);
      if (!turnoOrigen || turnoOrigen.estado !== 'ABIERTO') return { data: null, error: 'El turno de origen no es válido o no está abierto' };
      const saldo = metodoPago === 'EFECTIVO' ? turnoOrigen.totalEfectivo : metodoPago === 'DATAFONO' ? turnoOrigen.totalDatafono : turnoOrigen.totalTransferencias;
      if (saldo < monto) return { data: null, error: `Fondos insuficientes en ${metodoPago}` };
      const todos = await this.dataService.getAll<TurnoCaja>('turnos_caja');
      const turnoDestino = todos.find(t => t.cajaId === cajaDestinoId && t.estado === 'ABIERTO');
      if (!turnoDestino) return { data: null, error: 'La caja destino no tiene un turno abierto' };

      const nuevoTraslado: TrasladoDinero = {
        id: generateId('tsl'), cajaOrigenId: turnoOrigen.cajaId, cajaDestinoId,
        metodoPago, monto, concepto, estado: 'COMPLETADO',
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), createdBy: '',
      };
      await this.dataService.create('traslados_dinero', nuevoTraslado);
      return { data: nuevoTraslado, error: null };
    } catch (e: any) { return { data: null, error: e.message || 'Error al procesar el traslado' }; }
  }
}

// ── Helpers Canónicos de Categorías de Gastos e Identidad Contable ───────────
export interface ResumenContableTurno {
  baseInicial: number;
  totalIngresos: number;
  totalEgresos: number;
  saldoTeoricoEsperado: number;
  cuadraIdentidad: boolean;
}

/**
 * Calcula los totales contables de un turno excluyendo la base de apertura
 * de los ingresos operativos (ERP-UX-013) para preservar:
 * Base Inicial + Ingresos Operativos - Egresos = Saldo Teórico Global.
 */
export function calcularResumenContableTurno(
  turno: Pick<TurnoCaja, 'baseInicial' | 'saldoTeoricoGlobal'>,
  movimientos: readonly MovimientoCaja[]
): ResumenContableTurno {
  const baseInicial = turno.baseInicial ?? 0;
  const totalIngresos = movimientos
    .filter((m) => m.tipo.startsWith('INGRESO') && m.tipo !== 'INGRESO_BASE_INICIAL')
    .reduce((acc, m) => acc + m.monto, 0);
  const totalEgresos = movimientos
    .filter((m) => m.tipo.startsWith('EGRESO'))
    .reduce((acc, m) => acc + m.monto, 0);
  const saldoTeoricoEsperado = baseInicial + totalIngresos - totalEgresos;
  const cuadraIdentidad = saldoTeoricoEsperado === (turno.saldoTeoricoGlobal ?? 0);

  return {
    baseInicial,
    totalIngresos,
    totalEgresos,
    saldoTeoricoEsperado,
    cuadraIdentidad,
  };
}

export interface AntiguedadTurno {
  esTurnoAntiguo: boolean;
  esMismoDiaLocal: boolean;
  horasAbierto: number;
  diasAbierto: number;
  fechaAperturaFormateada: string;
  etiquetaDias: string;
  nivelAlerta: 'none' | 'warning' | 'critical';
}

/** Formatea una fecha en DD/MM/AAAA usando estrictamente calendario local (skill local-dates). */
export function formatearFechaLocalDDMMAAAA(fecha: Date): string {
  const dd = String(fecha.getDate()).padStart(2, '0');
  const mm = String(fecha.getMonth() + 1).padStart(2, '0');
  const yyyy = fecha.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

/** Compara si dos fechas caen en el mismo día calendario local (sin desfase UTC). */
export function esMismoDiaLocal(fechaA: Date, fechaB: Date): boolean {
  return (
    fechaA.getFullYear() === fechaB.getFullYear() &&
    fechaA.getMonth() === fechaB.getMonth() &&
    fechaA.getDate() === fechaB.getDate()
  );
}

/**
 * Evalúa la antigüedad de un turno abierto (> 24h) y si pertenece al día local actual (ERP-UX-014).
 */
export function evaluarAntiguedadTurno(
  fechaApertura: string | Date,
  ahora: Date = new Date()
): AntiguedadTurno {
  const apertura = fechaApertura instanceof Date ? fechaApertura : new Date(fechaApertura);
  if (Number.isNaN(apertura.getTime())) {
    return {
      esTurnoAntiguo: false,
      esMismoDiaLocal: true,
      horasAbierto: 0,
      diasAbierto: 0,
      fechaAperturaFormateada: formatearFechaLocalDDMMAAAA(ahora),
      etiquetaDias: '0 días',
      nivelAlerta: 'none',
    };
  }

  const diffMs = Math.max(0, ahora.getTime() - apertura.getTime());
  const horasAbierto = diffMs / (1000 * 60 * 60);
  const esTurnoAntiguo = horasAbierto > 24;
  const diasAbierto = esTurnoAntiguo ? Math.max(1, Math.floor(horasAbierto / 24)) : 0;
  const mismoDia = esMismoDiaLocal(apertura, ahora);
  const nivelAlerta: AntiguedadTurno['nivelAlerta'] =
    horasAbierto > 48 ? 'critical' : esTurnoAntiguo ? 'warning' : 'none';
  const etiquetaDias = diasAbierto === 1 ? '1 día' : `${diasAbierto} días`;

  return {
    esTurnoAntiguo,
    esMismoDiaLocal: mismoDia,
    horasAbierto,
    diasAbierto,
    fechaAperturaFormateada: formatearFechaLocalDDMMAAAA(apertura),
    etiquetaDias,
    nivelAlerta,
  };
}

export interface CierreTurnoResumenCalculado {
  resumenFlujo: FlujoCajaTurnoResumen;
  efectivoTeoricoEnCaja: number;
  diferenciaEfectivo: number;
  totalSalidasEfectivo: number;
  totalSalidasNoEfectivo: number;
  totalGastosYSalidas: number;
}

/**
 * Calcula el resumen de cierre y la diferencia de arqueo de forma coherente
 * con los movimientos de `caja_movimientos` (solo registros `ACTIVO`).
 */
export function calcularResumenCierreTurno(
  turno: Pick<TurnoCaja, 'baseInicial' | 'totalEfectivo' | 'totalDatafono' | 'totalTransferencias' | 'saldoTeoricoGlobal'>,
  movimientosFlujo: readonly CajaMovimiento[],
  efectivoContadoFisico: number = 0
): CierreTurnoResumenCalculado {
  const round2 = (v: number) => Math.round(v * 100) / 100;
  const baseInicial = Number(turno.baseInicial) || 0;
  const activos = movimientosFlujo.filter((m) => m.estado === 'ACTIVO');

  const ingresosEfectivo = round2(
    activos
      .filter((m) => m.naturaleza === 'INGRESO' && m.medioPago === 'EFECTIVO' && m.tipoMovimiento !== 'INGRESO_BASE')
      .reduce((acc, m) => acc + Number(m.monto || 0), 0)
  );
  const egresosEfectivo = round2(
    activos
      .filter((m) => m.naturaleza === 'EGRESO' && m.medioPago === 'EFECTIVO')
      .reduce((acc, m) => acc + Number(m.monto || 0), 0)
  );
  const egresosNoEfectivo = round2(
    activos
      .filter((m) => m.naturaleza === 'EGRESO' && m.medioPago !== 'EFECTIVO')
      .reduce((acc, m) => acc + Number(m.monto || 0), 0)
  );
  const totalIngresos = round2(
    activos
      .filter((m) => m.naturaleza === 'INGRESO' && m.tipoMovimiento !== 'INGRESO_BASE')
      .reduce((acc, m) => acc + Number(m.monto || 0), 0)
  );
  const totalGastosYSalidas = round2(
    activos
      .filter((m) => m.naturaleza === 'EGRESO')
      .reduce((acc, m) => acc + Number(m.monto || 0), 0)
  );
  const efectivoTeoricoEnCaja = movimientosFlujo.length > 0
    ? round2(baseInicial + ingresosEfectivo - egresosEfectivo)
    : round2(Number(turno.totalEfectivo) || 0);
  const flujoNetoTurno = round2(totalIngresos - totalGastosYSalidas);
  const diferenciaEfectivo = round2((Number(efectivoContadoFisico) || 0) - efectivoTeoricoEnCaja);

  const resumenFlujo: FlujoCajaTurnoResumen = {
    baseInicial,
    ingresosEfectivo,
    egresosEfectivo,
    egresosNoEfectivo,
    totalIngresos,
    totalGastosYSalidas,
    efectivoTeoricoEnCaja,
    flujoNetoTurno,
    cantidadIngresosActivos: activos.filter((m) => m.naturaleza === 'INGRESO' && m.tipoMovimiento !== 'INGRESO_BASE').length,
    cantidadEgresosActivos: activos.filter((m) => m.naturaleza === 'EGRESO').length,
    cantidadAnulados: movimientosFlujo.filter((m) => m.estado === 'ANULADO').length,
  };

  return {
    resumenFlujo,
    efectivoTeoricoEnCaja,
    diferenciaEfectivo,
    totalSalidasEfectivo: egresosEfectivo,
    totalSalidasNoEfectivo: egresosNoEfectivo,
    totalGastosYSalidas,
  };
}

export const getCategoriasGastos = (tenantId?: string) => cashService.getCategoriasGastos(tenantId);
export const crearCategoriaGasto = (params: {
  nombre: string;
  icono?: string;
  colorBadge?: string;
  descripcion?: string;
  esFrecuente?: boolean;
  tenantId?: string;
}) => cashService.crearCategoriaGasto(params);
export const obtenerCategoriasMasUsadas = (movimientos?: MovimientoCaja[], limite?: number) =>
  cashService.obtenerCategoriasMasUsadas(movimientos, limite);
