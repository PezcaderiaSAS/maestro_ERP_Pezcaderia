// src/services/b2bPricingHelper.ts
// Lógica pura de resolución de tarifas B2B, subtotales Catch Weight, stock neto y aislamiento multi-tenant.

import type { Cliente } from '../types/erp.types';
import type { Producto } from '../store/useInventoryStore';
import { getTenantConfig, type TenantVertical } from '../config/tenantConfig';

export type B2BPriceOrigin =
  | 'PRECIO_PACTADO_CLIENTE'
  | 'PROMOCION_ACTIVA'
  | 'TARIFA_ESPECIAL'
  | 'TARIFA_MAYORISTA'
  | 'TARIFA_RESTAURANTE'
  | 'TARIFA_POS'
  | 'SIN_PRECIO';

export interface B2BPriceResolution {
  precioUnitario: number;
  origen: B2BPriceOrigin;
  violaMargenMinimo: boolean;
  precioBloqueado: boolean;
}

export type B2BProductInput = Producto & {
  tenantId?: string;
  precio_venta_especial?: number;
  costo_unitario?: number;
  costoBase?: number;
  margenMinimoPct?: number;
  pesoNominalPiezaKg?: number;
};

/**
 * Determina si un registro pertenece al vertical de ferretería (Josase).
 */
export function isHardwareRecord(record: any): boolean {
  if (!record || typeof record !== 'object') return false;
  const id = String(record.id || '').toLowerCase();
  const tenantId = String(record.tenantId || '').toLowerCase();
  const rubro = String(record.metadata?.rubro || '').toLowerCase();
  const fuente = String(record.metadata?.fuente || '').toLowerCase();
  const metaTenant = String(record.metadata?.tenantId || '').toLowerCase();

  return (
    tenantId === 'tenant-03' ||
    tenantId === 'tenant-02' ||
    metaTenant === 'tenant-03' ||
    metaTenant === 'tenant-02' ||
    rubro === 'ferreteria' ||
    rubro === 'hardware' ||
    fuente === 'siigo_josase' ||
    id.startsWith('prod-josase-') ||
    id.startsWith('cli-josase-')
  );
}

/**
 * Filtra clientes según el tenant activo y su vertical comercial.
 * Preserva registros de mock sin `tenantId` cuando el vertical activo es `seafood` o `general`.
 */
export function filterClientsForTenant<T extends { id?: string; tenantId?: string; metadata?: Record<string, any> }>(
  clients: T[],
  tenantId?: string | null,
  rubro?: string | null,
  verticalOverride?: TenantVertical
): T[] {
  if (!Array.isArray(clients)) return [];
  const resolvedId = (tenantId || '').trim();
  const vertical = verticalOverride ?? getTenantConfig(resolvedId || null, rubro).vertical;

  if (vertical === 'hardware') {
    return clients.filter((c) => {
      if (resolvedId && c.tenantId) {
        return c.tenantId === resolvedId;
      }
      return isHardwareRecord(c) || c.tenantId === resolvedId;
    });
  }

  return clients.filter((c) => {
    if (isHardwareRecord(c)) return false;
    if (c.tenantId && resolvedId && c.tenantId !== resolvedId) {
      return false;
    }
    return true;
  });
}

/**
 * Filtra productos según el tenant activo y su vertical comercial.
 * Preserva registros de mock sin `tenantId` cuando el vertical activo es `seafood` o `general`.
 */
export function filterProductsForTenant<T extends { id?: string; sku?: string; tenantId?: string; metadata?: Record<string, any> }>(
  products: T[],
  tenantId?: string | null,
  rubro?: string | null,
  verticalOverride?: TenantVertical
): T[] {
  if (!Array.isArray(products)) return [];
  const resolvedId = (tenantId || '').trim();
  const vertical = verticalOverride ?? getTenantConfig(resolvedId || null, rubro).vertical;

  if (vertical === 'hardware') {
    return products.filter((p) => {
      if (resolvedId && p.tenantId) {
        return p.tenantId === resolvedId;
      }
      return isHardwareRecord(p) || p.tenantId === resolvedId;
    });
  }

  return products.filter((p) => {
    if (isHardwareRecord(p)) return false;
    if (p.tenantId && resolvedId && p.tenantId !== resolvedId) {
      return false;
    }
    return true;
  });
}

/**
 * Resuelve la tarifa B2B aplicable con precedencia estricta:
 * PRECIO_PACTADO_CLIENTE > PROMOCION_ACTIVA > TARIFA_ESPECIAL / MAYORISTA / RESTAURANTE / POS > SIN_PRECIO
 */
export function resolveB2BProductPrice(
  product: B2BProductInput,
  cliente: Cliente | null,
  lastClientPrices: Record<string, Record<string, number>> = {}
): B2BPriceResolution {
  const sku = product.sku || product.id;
  const tipo = cliente?.tipoPrecio || 'RESTAURANTE';

  const precioPos = Number(product.precio_venta_pos || 0);
  const precioRestaurante = Number(product.precio_venta_restaurante || 0);
  const precioMayorista = Number(product.precio_venta_mayorista || 0);
  const precioEspecial = Number(product.precio_venta_especial || 0);

  // Determinar tarifa base del tier
  let tierPrice = 0;
  let tierOrigin: B2BPriceOrigin = 'SIN_PRECIO';

  if (tipo === 'ESPECIAL') {
    if (precioEspecial > 0) {
      tierPrice = precioEspecial;
      tierOrigin = 'TARIFA_ESPECIAL';
    } else if (precioMayorista > 0) {
      tierPrice = precioMayorista;
      tierOrigin = 'TARIFA_ESPECIAL';
    } else if (precioRestaurante > 0) {
      tierPrice = precioRestaurante;
      tierOrigin = 'TARIFA_ESPECIAL';
    } else if (precioPos > 0) {
      tierPrice = precioPos;
      tierOrigin = 'TARIFA_ESPECIAL';
    }
  } else if (tipo === 'MAYORISTA') {
    if (precioMayorista > 0) {
      tierPrice = precioMayorista;
      tierOrigin = 'TARIFA_MAYORISTA';
    } else if (precioPos > 0) {
      tierPrice = precioPos;
      tierOrigin = 'TARIFA_POS';
    }
  } else if (tipo === 'RESTAURANTE') {
    if (precioRestaurante > 0) {
      tierPrice = precioRestaurante;
      tierOrigin = 'TARIFA_RESTAURANTE';
    } else if (precioPos > 0) {
      tierPrice = precioPos;
      tierOrigin = 'TARIFA_POS';
    }
  } else {
    if (precioPos > 0) {
      tierPrice = precioPos;
      tierOrigin = 'TARIFA_POS';
    }
  }

  let precioUnitario = tierPrice;
  let origen: B2BPriceOrigin = tierOrigin;

  // 1. Precedencia máxima: Precio pactado histórico del cliente (lastClientPrices)
  if (cliente && lastClientPrices) {
    const candidateKeys = [
      cliente.identificacion?.trim().toLowerCase(),
      cliente.nombre?.trim().toLowerCase(),
      cliente.id?.trim().toLowerCase(),
    ].filter(Boolean) as string[];

    let agreedPrice = 0;
    for (const k of candidateKeys) {
      const val = lastClientPrices[k]?.[sku];
      if (typeof val === 'number' && val > 0) {
        agreedPrice = val;
        break;
      }
    }

    if (agreedPrice > 0) {
      precioUnitario = Math.round(agreedPrice);
      origen = 'PRECIO_PACTADO_CLIENTE';
    }
  }

  // 2. Segunda precedencia: Promoción activa del producto (si no hubo precio pactado)
  if (origen !== 'PRECIO_PACTADO_CLIENTE' && product.promocion_activa?.activa === true) {
    const promo = product.promocion_activa;
    let promoPrice = 0;

    if (promo.tipo === 'PRECIO_FIJO' && Number(promo.valor) > 0) {
      promoPrice = Math.round(Number(promo.valor));
    } else if (promo.tipo === 'PORCENTAJE' && Number(promo.valor) > 0 && tierPrice > 0) {
      promoPrice = Math.round(tierPrice * (1 - Number(promo.valor) / 100));
    } else if (Number(promo.precio_promocional) > 0) {
      promoPrice = Math.round(Number(promo.precio_promocional));
    }

    if (promoPrice > 0) {
      precioUnitario = promoPrice;
      origen = 'PROMOCION_ACTIVA';
    }
  }

  if (!Number.isFinite(precioUnitario) || precioUnitario <= 0) {
    precioUnitario = 0;
    origen = 'SIN_PRECIO';
  }

  const costoBase = Number(
    product.precio_compra || product.costo_unitario || product.costoBase || 0
  );
  const margenMinPct = Number(product.margenMinimoPct || 0);
  const minPermitido = Math.round(costoBase * (1 + margenMinPct / 100));
  const precioBloqueado = precioUnitario <= 0;
  const violaMargenMinimo = costoBase > 0 && (precioBloqueado || precioUnitario < minPermitido);

  return {
    precioUnitario,
    origen,
    violaMargenMinimo,
    precioBloqueado,
  };
}

/**
 * Unifica el cálculo entero COP por línea según la modalidad de venta.
 */
export function calculateB2BLineSubtotal(params: {
  modalidadVenta: 'CATCH_WEIGHT_PIEZAS' | 'PESO_DIRECTO' | 'UNIDADES_FIJAS';
  cantidadSolicitada: number;
  pesoEstimadoKg: number;
  precioUnitario: number;
}): number {
  const { modalidadVenta, cantidadSolicitada, pesoEstimadoKg, precioUnitario } = params;
  if (modalidadVenta === 'UNIDADES_FIJAS') {
    return Math.round(cantidadSolicitada * precioUnitario);
  }
  return Math.round(pesoEstimadoKg * precioUnitario);
}

/**
 * Calcula el stock neto disponible en Bodega Principal restando reservas activas (`stockReserved`).
 * Soporta tanto el formato anidado `[bodega][sku]` como un diccionario plano `[sku]`.
 */
export function getAvailableStockNeto(
  sku: string,
  stockMap: Record<string, Record<string, number>> = {},
  stockReserved: Record<string, Record<string, number>> | Record<string, number> = {}
): number {
  const stockFisico = stockMap?.['Bodega Principal']?.[sku] ?? stockMap?.['1']?.[sku] ?? 0;

  let reserved = 0;
  if (stockReserved && typeof stockReserved === 'object') {
    const asAny = stockReserved as Record<string, any>;
    if (typeof asAny[sku] === 'number') {
      reserved = asAny[sku];
    } else {
      const reservedPrincipal =
        typeof asAny['Bodega Principal'] === 'object' ? Number(asAny['Bodega Principal']?.[sku] ?? 0) : 0;
      const reservedBodega1 =
        typeof asAny['1'] === 'object' ? Number(asAny['1']?.[sku] ?? 0) : 0;
      reserved = reservedPrincipal + reservedBodega1;
    }
  }

  return Math.max(0, stockFisico - reserved);
}

/**
 * Extrae el peso nominal en kg por pieza de un producto a partir de su metadata o calibres.
 */
export function resolveNominalPieceWeightKg(product: any, fallbackKg = 0.45): number {
  if (!product) return fallbackKg;
  if (typeof product.pesoNominalPiezaKg === 'number' && product.pesoNominalPiezaKg > 0) {
    return product.pesoNominalPiezaKg;
  }
  const metaWeight = Number(
    product.metadata?.pesoNominalKg ??
      product.metadata?.pesoNominalPiezaKg ??
      product.metadata?.peso_nominal_kg
  );
  if (Number.isFinite(metaWeight) && metaWeight > 0) {
    return metaWeight;
  }
  if (
    typeof product.calibreMinGramos === 'number' &&
    typeof product.calibreMaxGramos === 'number' &&
    product.calibreMinGramos > 0 &&
    product.calibreMaxGramos >= product.calibreMinGramos
  ) {
    return (product.calibreMinGramos + product.calibreMaxGramos) / 2 / 1000;
  }
  return fallbackKg;
}
