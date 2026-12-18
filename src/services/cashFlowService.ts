// src/services/cashFlowService.ts
// Motor de Flujo de Caja, Registro de Salidas (Egresos) y Anulación Controlada (SPEC-POS-MULTIVENDOR §5)

import type {
  CajaMovimiento,
  FlujoCajaTurnoResumen,
  MedioPagoCajaMovimiento,
  MovimientoCaja,
  NaturalezaMovimientoCaja,
  TipoMovimientoCajaFlujo,
  TurnoCaja,
} from '../types/cash.types';
import { cashOutflowZodSchema } from '../schemas/cashOutflow.schema';
import { getTenantConfig } from '../config/tenantConfig';
import { getSupabaseClient } from '../lib/supabase';
import {
  isValidUuid,
  resolveActorUuid,
  resolveTenantUuid,
  toCanonicalUuid,
} from '../utils/canonicalUuid';
import { cashService } from './cashService';

const CAJA_MOVIMIENTOS_STORAGE_PREFIX = 'pezcaderia_caja_movimientos::';

const OPEN_SHIFT_STATES = new Set(['ABIERTA', 'ABIERTO', 'OPEN']);
const ADMIN_ROLES = new Set([
  'admin',
  'gerencia',
  'administrador',
  'superadmin',
  'super_admin',
]);

function isNetworkOrOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!err) return false;
  const anyErr = err as { code?: unknown; status?: unknown; message?: unknown; name?: unknown };
  const code = typeof anyErr.code === 'string' ? anyErr.code.trim() : '';
  // Códigos explícitos de Postgres / PostgREST (ej. P0001, 23505, 42501, PGRST...) NO son fallos de red
  if (code) return false;
  const status = typeof anyErr.status === 'number' ? anyErr.status : 0;
  if (status >= 400 && status < 500) return false;

  const msg = String(anyErr.message || '').toLowerCase();
  const name = String(anyErr.name || '').toLowerCase();
  if (name === 'typeerror' && (msg.includes('fetch') || msg.includes('network'))) {
    return true;
  }
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('fetch failed') ||
    msg.includes('econnrefused') ||
    msg.includes('enotfound') ||
    msg.includes('etimedout') ||
    msg.includes('offline')
  );
}

function round2(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

function isTestEnvironment(): boolean {
  const isNodeTest = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
  const isViteTest = typeof import.meta !== 'undefined' && (import.meta as any).env?.MODE === 'test';
  return Boolean(isNodeTest || isViteTest);
}

function normalizeTenantKey(tenantId?: string | null): string {
  const trimmed = (tenantId || '').trim();
  return trimmed || 'tenant-01';
}

function getStorageKey(tenantId: string): string {
  return `${CAJA_MOVIMIENTOS_STORAGE_PREFIX}${normalizeTenantKey(tenantId)}`;
}

function generateMovimientoUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return toCanonicalUuid(
    `caj-mov-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    'caja_movimientos'
  );
}

export function isAdminRole(role?: string | null): boolean {
  if (!role || typeof role !== 'string') return false;
  return ADMIN_ROLES.has(role.trim().toLowerCase());
}

/**
 * Mapea un `turnoId` local o UUID existente al UUID canónico esperado por `caja_movimientos.sesion_caja_id`.
 */
export function mapTurnoIdToSessionUuid(turnoId: string): string {
  const trimmed = (turnoId || '').trim();
  if (!trimmed) {
    throw new Error('El identificador de sesión de caja (turnoId) es obligatorio');
  }
  return isValidUuid(trimmed) ? trimmed.toLowerCase() : toCanonicalUuid(trimmed, 'turnos_pos');
}

export const EMPTY_FLUJO_CAJA_RESUMEN: FlujoCajaTurnoResumen = {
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

/**
 * Fórmulas canónicas del Flujo de Caja de Turno (SPEC §5.2).
 * Suma únicamente movimientos con `estado === 'ACTIVO'` y excluye `INGRESO_BASE`
 * de `totalIngresos` e `ingresosEfectivo` porque `baseInicial` se contabiliza aparte.
 */
export function calcularFlujoCajaTurno(
  baseInicial: number,
  movimientos: readonly CajaMovimiento[]
): FlujoCajaTurnoResumen {
  const base = Number.isFinite(baseInicial) ? Number(baseInicial) : 0;
  let ingresosEfectivo = 0;
  let egresosEfectivo = 0;
  let egresosNoEfectivo = 0;
  let totalIngresos = 0;
  let totalGastosYSalidas = 0;
  let cantidadIngresosActivos = 0;
  let cantidadEgresosActivos = 0;
  let cantidadAnulados = 0;

  for (const mov of movimientos) {
    if (!mov) continue;
    if (mov.estado !== 'ACTIVO') {
      if (mov.estado === 'ANULADO') cantidadAnulados += 1;
      continue;
    }

    const monto = Number(mov.monto);
    if (!Number.isFinite(monto) || monto <= 0) continue;

    if (mov.naturaleza === 'INGRESO') {
      if (mov.tipoMovimiento !== 'INGRESO_BASE') {
        totalIngresos += monto;
        cantidadIngresosActivos += 1;
        if (mov.medioPago === 'EFECTIVO') {
          ingresosEfectivo += monto;
        }
      }
    } else if (mov.naturaleza === 'EGRESO') {
      totalGastosYSalidas += monto;
      cantidadEgresosActivos += 1;
      if (mov.medioPago === 'EFECTIVO') {
        egresosEfectivo += monto;
      } else {
        egresosNoEfectivo += monto;
      }
    }
  }

  const ingresosEfRounded = round2(ingresosEfectivo);
  const egresosEfRounded = round2(egresosEfectivo);
  const egresosNoEfRounded = round2(egresosNoEfectivo);
  const totalIngresosRounded = round2(totalIngresos);
  const totalGastosRounded = round2(totalGastosYSalidas);

  return {
    baseInicial: round2(base),
    ingresosEfectivo: ingresosEfRounded,
    egresosEfectivo: egresosEfRounded,
    egresosNoEfectivo: egresosNoEfRounded,
    totalIngresos: totalIngresosRounded,
    totalGastosYSalidas: totalGastosRounded,
    efectivoTeoricoEnCaja: round2(base + ingresosEfRounded - egresosEfRounded),
    flujoNetoTurno: round2(totalIngresosRounded - totalGastosRounded),
    cantidadIngresosActivos,
    cantidadEgresosActivos,
    cantidadAnulados,
  };
}

/**
 * Diferencia de arqueo: Efectivo_Contado_Fisico - Efectivo_Teorico_En_Caja.
 */
export function calcularDiferenciaArqueo(
  efectivoContadoFisico: number,
  efectivoTeoricoEnCaja: number
): number {
  const fisico = Number.isFinite(efectivoContadoFisico) ? Number(efectivoContadoFisico) : 0;
  const teorico = Number.isFinite(efectivoTeoricoEnCaja) ? Number(efectivoTeoricoEnCaja) : 0;
  return round2(fisico - teorico);
}

function loadPersistedMovimientos(tenantId: string): CajaMovimiento[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(getStorageKey(tenantId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as CajaMovimiento[]) : [];
  } catch {
    return [];
  }
}

function savePersistedMovimientos(tenantId: string, movimientos: CajaMovimiento[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(getStorageKey(tenantId), JSON.stringify(movimientos));
  } catch {
    // Fallback silencioso ante cuota llena
  }
}

function mapLegacyTipoToFlujo(tipo: MovimientoCaja['tipo']): {
  naturaleza: NaturalezaMovimientoCaja;
  tipoMovimiento: TipoMovimientoCajaFlujo;
} | null {
  switch (tipo) {
    case 'INGRESO_BASE_INICIAL':
      return { naturaleza: 'INGRESO', tipoMovimiento: 'INGRESO_BASE' };
    case 'INGRESO_VENTA':
      return { naturaleza: 'INGRESO', tipoMovimiento: 'INGRESO_VENTA' };
    case 'INGRESO_ABONO':
      return { naturaleza: 'INGRESO', tipoMovimiento: 'INGRESO_ABONO' };
    case 'INGRESO_TRASLADO':
      return { naturaleza: 'INGRESO', tipoMovimiento: 'INGRESO_OTRO' };
    case 'EGRESO_GASTO':
      return { naturaleza: 'EGRESO', tipoMovimiento: 'GASTO_OPERATIVO' };
    case 'EGRESO_TRASLADO':
      return { naturaleza: 'EGRESO', tipoMovimiento: 'OTRO' };
    case 'AJUSTE_FALTANTE':
    case 'AJUSTE_SOBRANTE':
    default:
      return null;
  }
}

function mapLegacyMovimientoToCajaMovimiento(
  mov: MovimientoCaja,
  tenantId: string
): CajaMovimiento | null {
  const mapped = mapLegacyTipoToFlujo(mov.tipo);
  if (!mapped) return null;

  return {
    id: mov.id,
    tenantId,
    sesionCajaId: mapTurnoIdToSessionUuid(mov.turnoId),
    naturaleza: mapped.naturaleza,
    tipoMovimiento: mapped.tipoMovimiento,
    medioPago: (mov.metodoPago || 'EFECTIVO') as MedioPagoCajaMovimiento,
    monto: Number(mov.monto) || 0,
    categoriaGasto: mov.categoriaEgreso || null,
    terceroNombre: mov.metadata?.proveedorNombre || null,
    concepto: mov.concepto || mapped.tipoMovimiento,
    soporteUrl: mov.metadata?.numeroSoporte || mov.metadata?.comprobante || null,
    usuarioRegistroId: mov.createdBy || 'sistema',
    usuarioRegistroNombre: mov.metadata?.cajeroNombre || mov.metadata?.usuarioNombre || mov.createdBy || null,
    estado: 'ACTIVO',
    motivoAnulacion: null,
    anuladoPorId: null,
    anuladoAt: null,
    referenciaId: mov.referenciaId || mov.id,
    createdAt: mov.createdAt || new Date().toISOString(),
  };
}

function withScopedCashTenant<T>(tenantId: string, fn: () => T): T {
  const prevTenant =
    typeof cashService?.getExplicitTenantId === 'function'
      ? cashService.getExplicitTenantId()
      : null;
  cashService.setTenantId(tenantId);
  try {
    return fn();
  } finally {
    cashService.setTenantId(prevTenant);
  }
}

function findMatchingTurno(tenantId: string, sesionCajaId: string): TurnoCaja | null {
  if (!sesionCajaId || !sesionCajaId.trim()) return null;
  return withScopedCashTenant(tenantId, () => {
    const turnos = cashService.getTurnos();
    const targetUuid = mapTurnoIdToSessionUuid(sesionCajaId);
    const direct = turnos.find(
      (t) => t.id === sesionCajaId || mapTurnoIdToSessionUuid(t.id) === targetUuid
    );
    return direct || null;
  });
}

function isTurnoOpen(turno: TurnoCaja | null | undefined): turno is TurnoCaja {
  if (!turno) return false;
  return OPEN_SHIFT_STATES.has(String(turno.estado || '').trim().toUpperCase());
}

export function getPersistedCajaMovimientoIds(tenantId: string): Set<string> {
  const persisted = loadPersistedMovimientos(normalizeTenantKey(tenantId));
  return new Set(persisted.map((m) => m.id).filter(Boolean));
}

/**
 * Retorna el libro unificado de `caja_movimientos` del turno indicado para el `tenantId`,
 * reconciliando movimientos heredados de `cashService.getMovimientos(turnoId)` (como `INGRESO_VENTA`)
 * sin doble conteo y ordenados cronológicamente.
 */
export function getCajaMovimientosTurno(
  tenantId: string,
  sesionCajaId: string
): CajaMovimiento[] {
  const cleanTenant = normalizeTenantKey(tenantId);
  if (!sesionCajaId || !sesionCajaId.trim()) return [];

  const targetUuid = mapTurnoIdToSessionUuid(sesionCajaId);
  const persistedAll = loadPersistedMovimientos(cleanTenant);
  const persistedForSession = persistedAll.filter((m) => {
    try {
      return m.sesionCajaId === sesionCajaId || mapTurnoIdToSessionUuid(m.sesionCajaId) === targetUuid;
    } catch {
      return false;
    }
  });

  const knownIds = new Set<string>();
  const knownRefs = new Set<string>();
  for (const m of persistedForSession) {
    if (m.id) knownIds.add(m.id);
    if (m.referenciaId) knownRefs.add(m.referenciaId);
  }

  const { matchingTurnoIds, legacyAll } = withScopedCashTenant(cleanTenant, () => {
    const ids = new Set<string>([sesionCajaId]);
    for (const t of cashService.getTurnos()) {
      try {
        if (t.id === sesionCajaId || mapTurnoIdToSessionUuid(t.id) === targetUuid) {
          ids.add(t.id);
        }
      } catch {
        // Ignorar ids inválidos
      }
    }
    return {
      matchingTurnoIds: ids,
      legacyAll: cashService.getMovimientos(),
    };
  });
  const reconciledLegacy: CajaMovimiento[] = [];
  for (const leg of legacyAll) {
    if (!matchingTurnoIds.has(leg.turnoId)) continue;
    if (knownIds.has(leg.id) || knownRefs.has(leg.id)) continue;
    const converted = mapLegacyMovimientoToCajaMovimiento(leg, cleanTenant);
    if (converted) {
      reconciledLegacy.push(converted);
    }
  }

  return [...persistedForSession, ...reconciledLegacy].sort((a, b) => {
    const timeA = new Date(a.createdAt).getTime();
    const timeB = new Date(b.createdAt).getTime();
    if (timeA !== timeB) return timeA - timeB;
    return String(a.id).localeCompare(String(b.id));
  });
}

function mapDbRowToCajaMovimiento(row: Record<string, any>, fallbackTenantId: string): CajaMovimiento {
  return {
    id: String(row.id),
    tenantId: fallbackTenantId,
    sesionCajaId: String(row.sesion_caja_id),
    naturaleza: row.naturaleza as NaturalezaMovimientoCaja,
    tipoMovimiento: row.tipo_movimiento as TipoMovimientoCajaFlujo,
    medioPago: row.medio_pago as MedioPagoCajaMovimiento,
    monto: Number(row.monto),
    categoriaGasto: row.categoria_gasto ?? null,
    terceroNombre: row.tercero_nombre ?? null,
    concepto: String(row.concepto || ''),
    soporteUrl: row.soporte_url ?? null,
    usuarioRegistroId: String(row.usuario_registro_id || ''),
    usuarioRegistroNombre: row.usuario_registro_nombre ?? null,
    estado: (row.estado || 'ACTIVO') as CajaMovimiento['estado'],
    motivoAnulacion: row.motivo_anulacion ?? null,
    anuladoPorId: row.anulado_por_id ?? null,
    anuladoAt: row.anulado_at ?? null,
    referenciaId: row.referencia_id ?? null,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

async function getActiveSupabaseContext(): Promise<{ sb: ReturnType<typeof getSupabaseClient>; authUid: string } | null> {
  if (isTestEnvironment()) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  try {
    const sb = getSupabaseClient();
    const { data } = await sb.auth.getSession();
    const authUid = data?.session?.user?.id;
    if (!authUid) return null;
    return { sb, authUid };
  } catch {
    return null;
  }
}

/**
 * Sincroniza los movimientos de `public.caja_movimientos` desde Supabase cuando hay sesión activa.
 */
export async function fetchCajaMovimientosTurnoRemoto(
  tenantId: string,
  sesionCajaId: string
): Promise<CajaMovimiento[]> {
  const cleanTenant = normalizeTenantKey(tenantId);
  const localMovs = getCajaMovimientosTurno(cleanTenant, sesionCajaId);

  const ctx = await getActiveSupabaseContext();
  const tenantUuid = resolveTenantUuid(cleanTenant);
  if (!ctx || !tenantUuid || !sesionCajaId) {
    return localMovs;
  }

  try {
    const sessionUuid = mapTurnoIdToSessionUuid(sesionCajaId);
    const { data, error } = await ctx.sb
      .from('caja_movimientos')
      .select('*')
      .eq('tenant_id', tenantUuid)
      .eq('sesion_caja_id', sessionUuid)
      .order('created_at', { ascending: true });

    if (error || !Array.isArray(data)) {
      return localMovs;
    }

    const remoteMovs = data.map((row) => mapDbRowToCajaMovimiento(row, cleanTenant));
    const persisted = loadPersistedMovimientos(cleanTenant);
    const byId = new Map<string, CajaMovimiento>();
    for (const m of persisted) byId.set(m.id, m);
    for (const m of remoteMovs) byId.set(m.id, m);
    savePersistedMovimientos(cleanTenant, Array.from(byId.values()));

    return getCajaMovimientosTurno(cleanTenant, sesionCajaId);
  } catch {
    return localMovs;
  }
}

export interface RegistrarCajaMovimientoInput {
  tenantId: string;
  sesionCajaId: string;
  naturaleza: NaturalezaMovimientoCaja;
  tipoMovimiento: TipoMovimientoCajaFlujo;
  medioPago: MedioPagoCajaMovimiento;
  monto: number;
  categoriaGasto?: string | null;
  terceroNombre?: string | null;
  concepto: string;
  soporteUrl?: string | null;
  usuarioRegistroId: string;
  usuarioRegistroNombre?: string | null;
  referenciaId?: string | null;
  tenantRubro?: string | null;
  blockCashOverdraftOverride?: boolean;
  forceLocalOnly?: boolean;
}

export interface RegistrarCajaMovimientoResult {
  ok: boolean;
  movimiento?: CajaMovimiento;
  resumen?: FlujoCajaTurnoResumen;
  turno?: TurnoCaja | null;
  overdraftWarning?: string;
  error?: string;
}

/**
 * Registra un movimiento de caja (ej. egreso/gasto operativo o ingreso) vinculado a un turno abierto,
 * validando esquema Zod, política de sobregiro por tenant, actualizando `turnosCaja` y llamando a
 * `rpc_registrar_caja_movimiento` cuando Supabase está activo.
 */
export async function registrarCajaMovimiento(
  input: RegistrarCajaMovimientoInput
): Promise<RegistrarCajaMovimientoResult> {
  const cleanTenant = normalizeTenantKey(input.tenantId);
  if (!input.sesionCajaId || !input.sesionCajaId.trim()) {
    return { ok: false, error: 'Abre un turno de caja para registrar movimientos' };
  }

  const turno = findMatchingTurno(cleanTenant, input.sesionCajaId);
  if (!isTurnoOpen(turno)) {
    return { ok: false, error: 'Abre un turno de caja para registrar movimientos' };
  }

  const numericMonto = Number(input.monto);
  let conceptoClean = String(input.concepto || '').trim();
  let medioPagoClean = input.medioPago;
  let tipoMovClean = input.tipoMovimiento;
  let categoriaClean = input.categoriaGasto ? String(input.categoriaGasto).trim() : null;
  let terceroClean = input.terceroNombre ? String(input.terceroNombre).trim() : null;
  let soporteClean = input.soporteUrl ? String(input.soporteUrl).trim() : null;
  let overdraftWarning: string | undefined;

  if (input.naturaleza === 'EGRESO') {
    const parsed = cashOutflowZodSchema.safeParse({
      tipoMovimiento: input.tipoMovimiento,
      monto: numericMonto,
      medioPago: input.medioPago,
      categoriaGasto: categoriaClean ?? '',
      terceroNombre: terceroClean ?? undefined,
      concepto: conceptoClean,
      soporteUrl: soporteClean ?? undefined,
    });

    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Datos inválidos para registrar la salida de caja',
      };
    }

    tipoMovClean = parsed.data.tipoMovimiento;
    medioPagoClean = parsed.data.medioPago;
    categoriaClean = parsed.data.categoriaGasto;
    terceroClean = parsed.data.terceroNombre || null;
    conceptoClean = parsed.data.concepto;
    soporteClean = parsed.data.soporteUrl || null;

    const currentMovs = getCajaMovimientosTurno(cleanTenant, turno.id);
    const currentResumen = calcularFlujoCajaTurno(turno.baseInicial ?? 0, currentMovs);
    const efectivoTeoricoActual = currentResumen.efectivoTeoricoEnCaja;

    if (medioPagoClean === 'EFECTIVO' && parsed.data.monto > efectivoTeoricoActual) {
      const tenantCfg = getTenantConfig(cleanTenant, input.tenantRubro);
      const blockOverdraft = input.blockCashOverdraftOverride ?? Boolean(tenantCfg.blockCashOverdraft);
      if (blockOverdraft) {
        return {
          ok: false,
          error: `Sobregiro en efectivo bloqueado: efectivo teórico disponible $${efectivoTeoricoActual.toLocaleString('es-CO')} COP, monto solicitado $${parsed.data.monto.toLocaleString('es-CO')} COP.`,
        };
      }
      overdraftWarning = `El monto supera el efectivo teórico en caja ($${efectivoTeoricoActual.toLocaleString('es-CO')}).`;
    }
  } else {
    if (!Number.isFinite(numericMonto) || numericMonto <= 0) {
      return { ok: false, error: 'El monto debe ser mayor a 0' };
    }
    if (!conceptoClean) {
      return { ok: false, error: 'El concepto es obligatorio' };
    }
  }

  const sessionUuid = mapTurnoIdToSessionUuid(turno.id);
  const nowIso = new Date().toISOString();
  let nuevoMovimiento: CajaMovimiento = {
    id: generateMovimientoUuid(),
    tenantId: cleanTenant,
    sesionCajaId: sessionUuid,
    naturaleza: input.naturaleza,
    tipoMovimiento: tipoMovClean,
    medioPago: medioPagoClean,
    monto: round2(numericMonto),
    categoriaGasto: categoriaClean,
    terceroNombre: terceroClean,
    concepto: conceptoClean,
    soporteUrl: soporteClean,
    usuarioRegistroId: (input.usuarioRegistroId || '').trim() || 'sistema',
    usuarioRegistroNombre: input.usuarioRegistroNombre?.trim() || null,
    estado: 'ACTIVO',
    motivoAnulacion: null,
    anuladoPorId: null,
    anuladoAt: null,
    referenciaId: input.referenciaId?.trim() || null,
    createdAt: nowIso,
  };

  if (!input.forceLocalOnly) {
    const ctx = await getActiveSupabaseContext();
    const tenantUuid = resolveTenantUuid(cleanTenant);
    if (ctx && tenantUuid) {
      try {
        const actorUuid = resolveActorUuid(nuevoMovimiento.usuarioRegistroId) || ctx.authUid;
        const { data: rpcRes, error: rpcErr } = await ctx.sb.rpc('rpc_registrar_caja_movimiento', {
          p_tenant_id: tenantUuid,
          p_sesion_caja_id: sessionUuid,
          p_naturaleza: nuevoMovimiento.naturaleza,
          p_tipo_movimiento: nuevoMovimiento.tipoMovimiento,
          p_medio_pago: nuevoMovimiento.medioPago,
          p_monto: nuevoMovimiento.monto,
          p_categoria_gasto: nuevoMovimiento.categoriaGasto,
          p_tercero_nombre: nuevoMovimiento.terceroNombre,
          p_concepto: nuevoMovimiento.concepto,
          p_soporte_url: nuevoMovimiento.soporteUrl,
          p_usuario_registro_id: actorUuid,
          p_usuario_registro_nombre: nuevoMovimiento.usuarioRegistroNombre,
          p_referencia_id: nuevoMovimiento.referenciaId,
        });

        if (rpcErr) {
          if (!isNetworkOrOfflineError(rpcErr)) {
            return {
              ok: false,
              error: rpcErr.message || 'Error al registrar movimiento en servidor',
            };
          }
        } else if (rpcRes && typeof rpcRes === 'object') {
          if ((rpcRes as any).ok === false) {
            if ((rpcRes as any).codigoError === 'CAJA_CERRADA' && isTurnoOpen(turno)) {
              console.warn(
                '[cashFlowService] Turno abierto localmente no reflejado aún en remoto; respaldando movimiento en persistencia local.'
              );
            } else {
              return { ok: false, error: (rpcRes as any).error || 'Error al registrar movimiento en servidor' };
            }
          } else if ((rpcRes as any).movimiento?.id) {
            nuevoMovimiento = mapDbRowToCajaMovimiento((rpcRes as any).movimiento, cleanTenant);
          }
        }
      } catch (err: any) {
        if (!isNetworkOrOfflineError(err)) {
          return {
            ok: false,
            error: err?.message || 'Error al registrar movimiento en servidor',
          };
        }
        // Fallback offline/resiliente a persistencia local únicamente ante fallo de red
      }
    }
  }

  const persisted = loadPersistedMovimientos(cleanTenant);
  savePersistedMovimientos(cleanTenant, [...persisted, nuevoMovimiento]);

  const { updatedTurno } = withScopedCashTenant(cleanTenant, () => {
    const deltaResult = cashService.aplicarDeltaMovimientoTurno({
      turnoId: turno.id,
      naturaleza: nuevoMovimiento.naturaleza,
      medioPago: nuevoMovimiento.medioPago,
      monto: nuevoMovimiento.monto,
      esBaseInicial: nuevoMovimiento.tipoMovimiento === 'INGRESO_BASE',
    });
    return { updatedTurno: deltaResult.data || cashService.getTurnoPorId(turno.id) };
  });
  const updatedMovs = getCajaMovimientosTurno(cleanTenant, turno.id);
  const resumen = calcularFlujoCajaTurno(updatedTurno?.baseInicial ?? turno.baseInicial ?? 0, updatedMovs);

  return {
    ok: true,
    movimiento: nuevoMovimiento,
    resumen,
    turno: updatedTurno,
    overdraftWarning,
  };
}

export interface AnularCajaMovimientoInput {
  tenantId: string;
  movimientoId: string;
  actorId: string;
  actorRol?: string | null;
  motivo: string;
  forceLocalOnly?: boolean;
}

export interface AnularCajaMovimientoResult {
  ok: boolean;
  movimiento?: CajaMovimiento;
  resumen?: FlujoCajaTurnoResumen;
  turno?: TurnoCaja | null;
  error?: string;
}

/**
 * Anula un movimiento de caja cambiando su estado a `'ANULADO'` (sin DELETE físico),
 * exige rol ADMIN y motivo >= 3 caracteres, revierte el impacto en `cashService.turnosCaja`
 * y sincroniza con `rpc_anular_caja_movimiento` cuando Supabase está activo.
 */
export async function anularCajaMovimiento(
  input: AnularCajaMovimientoInput
): Promise<AnularCajaMovimientoResult> {
  const cleanTenant = normalizeTenantKey(input.tenantId);

  if (!isAdminRole(input.actorRol)) {
    return {
      ok: false,
      error: 'Solo usuarios con rol ADMIN pueden anular movimientos de caja',
    };
  }

  const motivoClean = String(input.motivo || '').trim();
  if (motivoClean.length < 3) {
    return {
      ok: false,
      error: 'Debe indicar un motivo de anulación de al menos 3 caracteres',
    };
  }

  const persisted = loadPersistedMovimientos(cleanTenant);
  let idx = persisted.findIndex((m) => m.id === input.movimientoId);
  let targetMov: CajaMovimiento | null = idx >= 0 ? { ...persisted[idx] } : null;

  // Reconciliación por si se intenta anular un movimiento legado proveniente de `movimientosCaja`
  if (!targetMov) {
    const legacy = withScopedCashTenant(cleanTenant, () =>
      cashService.getMovimientos().find((m) => m.id === input.movimientoId)
    );
    if (legacy) {
      const converted = mapLegacyMovimientoToCajaMovimiento(legacy, cleanTenant);
      if (converted) {
        targetMov = converted;
      }
    }
  }

  if (!targetMov) {
    return { ok: false, error: 'Movimiento de caja no encontrado' };
  }

  if (targetMov.estado === 'ANULADO') {
    return { ok: false, error: 'El movimiento ya se encuentra anulado' };
  }

  if (!input.forceLocalOnly && isValidUuid(targetMov.id)) {
    const ctx = await getActiveSupabaseContext();
    const tenantUuid = resolveTenantUuid(cleanTenant);
    if (ctx && tenantUuid) {
      try {
        const actorUuid = resolveActorUuid(input.actorId) || ctx.authUid;
        const { data: rpcRes, error: rpcErr } = await ctx.sb.rpc('rpc_anular_caja_movimiento', {
          p_tenant_id: tenantUuid,
          p_movimiento_id: targetMov.id,
          p_actor_id: actorUuid,
          p_motivo: motivoClean,
        });

        if (rpcErr) {
          if (!isNetworkOrOfflineError(rpcErr)) {
            return {
              ok: false,
              error: rpcErr.message || 'Error al anular el movimiento en el servidor',
            };
          }
        } else if (rpcRes && typeof rpcRes === 'object' && (rpcRes as any).ok === false) {
          return {
            ok: false,
            error: (rpcRes as any).error || 'Error al anular el movimiento en el servidor',
          };
        }
      } catch (err: any) {
        if (!isNetworkOrOfflineError(err)) {
          return {
            ok: false,
            error: err?.message || 'Error al anular el movimiento en el servidor',
          };
        }
        // Fallback offline/resiliente a anulación local únicamente ante fallo de red
      }
    }
  }

  const nowIso = new Date().toISOString();
  const anuladoMov: CajaMovimiento = {
    ...targetMov,
    estado: 'ANULADO',
    motivoAnulacion: motivoClean,
    anuladoPorId: (input.actorId || '').trim() || 'admin',
    anuladoAt: nowIso,
  };

  if (idx >= 0) {
    persisted[idx] = anuladoMov;
    savePersistedMovimientos(cleanTenant, persisted);
  } else {
    savePersistedMovimientos(cleanTenant, [...persisted, anuladoMov]);
  }

  const turno = findMatchingTurno(cleanTenant, anuladoMov.sesionCajaId);
  let updatedTurno: TurnoCaja | null = turno;
  if (turno) {
    const reverseNaturaleza: NaturalezaMovimientoCaja =
      anuladoMov.naturaleza === 'EGRESO' ? 'INGRESO' : 'EGRESO';
    const deltaRes = withScopedCashTenant(cleanTenant, () =>
      cashService.aplicarDeltaMovimientoTurno({
        turnoId: turno.id,
        naturaleza: reverseNaturaleza,
        medioPago: anuladoMov.medioPago,
        monto: anuladoMov.monto,
        esBaseInicial: anuladoMov.tipoMovimiento === 'INGRESO_BASE',
      })
    );
    if (deltaRes.data) {
      updatedTurno = deltaRes.data;
    }
  }

  const updatedMovs = getCajaMovimientosTurno(cleanTenant, anuladoMov.sesionCajaId);
  const resumen = calcularFlujoCajaTurno(updatedTurno?.baseInicial ?? 0, updatedMovs);

  return {
    ok: true,
    movimiento: anuladoMov,
    resumen,
    turno: updatedTurno,
  };
}

export const cashFlowService = {
  calcularFlujoCajaTurno,
  calcularDiferenciaArqueo,
  mapTurnoIdToSessionUuid,
  isAdminRole,
  getCajaMovimientosTurno,
  fetchCajaMovimientosTurnoRemoto,
  registrarCajaMovimiento,
  anularCajaMovimiento,
};
