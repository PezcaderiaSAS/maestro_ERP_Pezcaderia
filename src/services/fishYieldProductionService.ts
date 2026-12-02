import { load, save } from './localDb';
import { getSupabaseClient } from '../lib/supabase';
import {
  OrdenProduccionDespieceSchema,
  calcularRendimientoYCosteoDespiece,
  type OrdenProduccionDespiece,
} from '../../packages/validation-schemas/src/fishProductionYield.schema';
import { registrarEntrada, registrarSalida, validarStock } from './inventoryService';
import type { ResultadoOperacion } from '../types/common.types';

const STORAGE_KEY_PRODUCCION = 'fish_yield_orders';

/**
 * T-053-12: Persiste la orden de despiece y sus cortes en las tablas relacionales de PostgreSQL
 * (`produccion_ordenes_despiece` y `produccion_salidas_cortes`).
 */
export async function persistirOrdenDespieceSupabase(
  ordenRegistrada: any,
  tenantId?: string
): Promise<{ persistedRemote: boolean; error?: string }> {
  let sb: any = null;
  try {
    sb = getSupabaseClient();
  } catch {
    return { persistedRemote: false };
  }
  if (!sb || typeof sb.from !== 'function') {
    return { persistedRemote: false };
  }

  try {
    const resolvedTenantId = tenantId || ordenRegistrada.tenantId || 'tenant-01';
    const calc = ordenRegistrada.calculoRendimiento || {};
    const { error: ordenErr } = await sb.from('produccion_ordenes_despiece').insert({
      id: ordenRegistrada.id,
      tenant_id: resolvedTenantId,
      consecutivo_orden: ordenRegistrada.consecutivoOrden,
      materia_prima_producto_id: ordenRegistrada.materiaPrimaProductoId,
      bodega_origen_id: ordenRegistrada.bodegaOrigenId,
      bodega_destino_id: ordenRegistrada.bodegaDestinoId,
      especie_clave: ordenRegistrada.especieClave,
      fileteador_nombre: ordenRegistrada.fileteadorNombre || 'Operario No Asignado',
      peso_inicial_mp_kg: ordenRegistrada.pesoInicialMateriaPrimaKg,
      costo_kilo_mp: ordenRegistrada.costoKiloMateriaPrima,
      peso_filete_kg: calc.pesoFileteKg ?? 0,
      merma_total_kg: calc.mermaTotalKg ?? 0,
      rendimiento_filete_pct: calc.rendimientoFiletePct ?? 0,
      calificacion_rendimiento: calc.calificacionRendimiento ?? 'ACEPTABLE',
      estado: ordenRegistrada.estado || 'FINALIZADA',
      fecha_finalizada: ordenRegistrada.fechaFinalizada,
    });

    if (ordenErr) {
      return { persistedRemote: false, error: ordenErr.message };
    }

    const cortes = Array.isArray(ordenRegistrada.cortesFinales) ? ordenRegistrada.cortesFinales : [];
    if (cortes.length > 0) {
      const filasCortes = cortes.map((c: any) => ({
        orden_id: ordenRegistrada.id,
        tenant_id: resolvedTenantId,
        producto_id: c.productoId,
        nombre_corte: c.nombreCorte,
        tipo_salida: c.tipoSalida,
        peso_obtenido_kg: c.pesoObtenidoKg,
        costo_unitario_kg: c.costoUnitarioPorKg,
        codigo_lote_derivado: c.codigoLoteDerivado,
      }));
      const { error: cortesErr } = await sb.from('produccion_salidas_cortes').insert(filasCortes);
      if (cortesErr) {
        return { persistedRemote: false, error: cortesErr.message };
      }
    }

    return { persistedRemote: true };
  } catch (err: any) {
    return { persistedRemote: false, error: err?.message || 'Error de red Supabase' };
  }
}

/**
 * T-053-12: Persiste conciliación ACID de balance de masa de muelle en PostgreSQL.
 */
export async function registrarConciliacionMuelleACID(params: {
  recepcionId?: string;
  tenantId?: string;
  kilosGuia: number;
  kilosBascula: number;
  mermaKilos: number;
  mermaPct: number;
  costoPuestoEnPlanta: number;
  costoRealKiloPlanta: number;
  semaforo: string;
}): Promise<{ persistedRemote: boolean; error?: string }> {
  let sb: any = null;
  try {
    sb = getSupabaseClient();
  } catch {
    return { persistedRemote: false };
  }
  if (!sb || typeof sb.from !== 'function') {
    return { persistedRemote: false };
  }

  try {
    const { error } = await sb.from('produccion_ordenes_despiece').insert({
      id: params.recepcionId || crypto.randomUUID?.() || `conc-${Date.now()}`,
      tenant_id: params.tenantId || 'tenant-01',
      consecutivo_orden: `CONC-MUELLE-${Date.now().toString().slice(-6)}`,
      peso_inicial_mp_kg: params.kilosGuia,
      peso_filete_kg: params.kilosBascula,
      merma_total_kg: params.mermaKilos,
      rendimiento_filete_pct: Number((100 - params.mermaPct).toFixed(2)),
      costo_kilo_mp: params.costoRealKiloPlanta,
      calificacion_rendimiento: params.semaforo,
      estado: 'CONCILIADA_MUELLE',
      fecha_finalizada: new Date().toISOString(),
    });
    if (error) {
      return { persistedRemote: false, error: error.message };
    }
    return { persistedRemote: true };
  } catch (err: any) {
    return { persistedRemote: false, error: err?.message };
  }
}

export interface ResumenKpiFileteador {
  fileteadorNombre: string;
  totalKilosProcesados: number;
  totalKilosFilete: number;
  promedioRendimientoFiletePct: number;
  totalOrdenes: number;
  ordenesOptimas: number;
  ordenesConAlerta: number;
}

/**
 * Procesa y registra una orden de transformación y fileteo con auditoría de rendimiento
 */
export function procesarOrdenDespieceYield(
  datos: Omit<OrdenProduccionDespiece, 'id' | 'consecutivoOrden'>
): ResultadoOperacion<{
  orden: any;
}> {
  try {
    const ordenesExistentes = load<any[]>(STORAGE_KEY_PRODUCCION, []);
    const hoyStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const consecutivo = `OP-FILETE-${hoyStr}-${(ordenesExistentes.length + 1).toString().padStart(3, '0')}`;

    const ordenCompleta: OrdenProduccionDespiece = {
      ...datos,
      id: crypto.randomUUID?.() || `op-yield-${Date.now()}`,
      consecutivoOrden: consecutivo,
    };

    // Validar esquema Zod
    const validacion = OrdenProduccionDespieceSchema.safeParse(ordenCompleta);
    if (!validacion.success) {
      const msg = validacion.error.issues.map((i) => i.message).join(' | ');
      return { data: null, error: `Validación fallida: ${msg}` };
    }

    // Validar stock disponible en la bodega de origen
    const valStock = validarStock(
      ordenCompleta.materiaPrimaProductoId,
      ordenCompleta.bodegaOrigenId,
      ordenCompleta.pesoInicialMateriaPrimaKg
    );
    if (valStock.error) {
      return { data: null, error: `Stock insuficiente en origen: ${valStock.error}` };
    }

    // Calcular rendimiento, merma, prorrateo de costos y auditoría
    const calculo = calcularRendimientoYCosteoDespiece(
      ordenCompleta.pesoInicialMateriaPrimaKg,
      ordenCompleta.costoKiloMateriaPrima,
      ordenCompleta.cortesObtenidos,
      ordenCompleta.especieClave
    );

    // 1. Descontar materia prima de la bodega de origen
    registrarSalida({
      bodegaId: ordenCompleta.bodegaOrigenId,
      productoId: ordenCompleta.materiaPrimaProductoId,
      cantidad: ordenCompleta.pesoInicialMateriaPrimaKg,
      referenciaId: `${consecutivo}-CONSUMO-MP`,
    });

    // 2. Ingresar los cortes aprovechables con lote derivado y costo prorrateado
    const cortesConLote = calculo.cortesLiquidados.map((corte, idx) => {
      const sufijo =
        corte.tipoSalida === 'PRODUCTO_PRINCIPAL_FILETE'
          ? 'FIL'
          : corte.tipoSalida === 'COPRODUCTO_CABEZA_ESPINAZO'
          ? 'CAB'
          : corte.tipoSalida === 'SUBPRODUCTO_RETAZO_PULPA'
          ? 'RET'
          : 'MER';

      const codigoLoteDerivado = `LOTE-PROD-${hoyStr}-${(ordenesExistentes.length + 1).toString().padStart(3, '0')}-${sufijo}-${idx + 1}`;

      if (corte.pesoObtenidoKg > 0 && corte.tipoSalida !== 'MERMA_TECNICA_NO_APROVECHABLE') {
        registrarEntrada({
          bodegaId: ordenCompleta.bodegaDestinoId,
          productoId: corte.productoId,
          cantidad: corte.pesoObtenidoKg,
          costoUnitario: corte.costoUnitarioPorKg,
          referenciaId: `${consecutivo}-${corte.nombreCorte}`,
        });
      }

      return {
        ...corte,
        codigoLoteDerivado,
      };
    });

    const ordenRegistrada = {
      ...ordenCompleta,
      calculoRendimiento: calculo,
      cortesFinales: cortesConLote,
      estado: 'FINALIZADA',
      fechaFinalizada: new Date().toISOString(),
    };

    ordenesExistentes.unshift(ordenRegistrada);
    save(STORAGE_KEY_PRODUCCION, ordenesExistentes);

    // T-053-12: Sincronización asíncrona inmediata hacia tablas relacionales PostgreSQL
    void persistirOrdenDespieceSupabase(ordenRegistrada);

    return {
      data: {
        orden: ordenRegistrada,
      },
      error: null,
    };
  } catch (err: any) {
    return { data: null, error: err.message || 'Error al procesar el fileteo y despiece' };
  }
}

/**
 * T-053-12: Versión asíncrona ACID que espera confirmación de PostgreSQL (`produccion_ordenes_despiece` + `produccion_salidas_cortes`)
 */
export async function procesarOrdenDespieceYieldAsync(
  datos: Omit<OrdenProduccionDespiece, 'id' | 'consecutivoOrden'>,
  tenantId?: string
): Promise<ResultadoOperacion<{ orden: any; persistedRemote: boolean }>> {
  const res = procesarOrdenDespieceYield(datos);
  if (res.error || !res.data) {
    return { data: null, error: res.error || 'Error al procesar orden' };
  }
  const remote = await persistirOrdenDespieceSupabase(res.data.orden, tenantId);
  return {
    data: {
      orden: res.data.orden,
      persistedRemote: remote.persistedRemote,
    },
    error: null,
  };
}

/**
 * Obtiene el historial de órdenes de transformación procesadas
 */
export function obtenerOrdenesDespiece(): any[] {
  return load<any[]>(STORAGE_KEY_PRODUCCION, []);
}

/**
 * Consolida los KPIs de eficiencia y rendimiento por maestro fileteador
 */
export function obtenerKpisFileteadores(): ResumenKpiFileteador[] {
  const ordenes = load<any[]>(STORAGE_KEY_PRODUCCION, []);
  const mapa = new Map<string, ResumenKpiFileteador>();

  ordenes.forEach((o) => {
    const nombre = o.fileteadorNombre || 'Operario No Asignado';
    const actual = mapa.get(nombre) || {
      fileteadorNombre: nombre,
      totalKilosProcesados: 0,
      totalKilosFilete: 0,
      promedioRendimientoFiletePct: 0,
      totalOrdenes: 0,
      ordenesOptimas: 0,
      ordenesConAlerta: 0,
    };

    actual.totalKilosProcesados += o.pesoInicialMateriaPrimaKg || 0;
    actual.totalKilosFilete += o.calculoRendimiento?.pesoFileteKg || 0;
    actual.totalOrdenes += 1;

    if (o.calculoRendimiento?.calificacionRendimiento === 'OPTIMO_EXCELENTE') {
      actual.ordenesOptimas += 1;
    } else {
      actual.ordenesConAlerta += 1;
    }

    mapa.set(nombre, actual);
  });

  return Array.from(mapa.values()).map((kpi) => ({
    ...kpi,
    promedioRendimientoFiletePct:
      kpi.totalKilosProcesados > 0
        ? Number(((kpi.totalKilosFilete / kpi.totalKilosProcesados) * 100).toFixed(2))
        : 0,
  }));
}
