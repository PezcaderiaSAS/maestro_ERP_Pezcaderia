import { toCanonicalUuid, isValidUuid } from './canonicalUuid';

export interface WarehouseDescriptor {
  id?: string;
  nombre?: string;
  codigo?: string;
}

export interface ResolvedWarehouseKey {
  bodegaId: string;
  bodegaUuid: string;
  bodegaNombre: string;
  canonicalKey: string;
  aliases: string[];
}

interface CanonicalWarehousePreset {
  bodegaId: string;
  bodegaNombre: string;
  aliases: string[];
}

const CANONICAL_WAREHOUSE_PRESETS: readonly CanonicalWarehousePreset[] = [
  {
    bodegaId: '1',
    bodegaNombre: 'Bodega Principal',
    aliases: [
      '1',
      'b1',
      'b-1',
      'bod-1',
      'bodega-1',
      'bodega principal',
      'bodega-principal',
      'bodega_principal',
      'principal',
      'bodega-josase-01',
      'josase-principal',
      'bodega principal josase',
      'bodega-principal-josase',
    ],
  },
  {
    bodegaId: '2',
    bodegaNombre: 'Bodega Averías',
    aliases: ['2', 'b2', 'b-2', 'bod-2', 'bodega averias', 'bodega-averias', 'averias'],
  },
  {
    bodegaId: '3',
    bodegaNombre: 'Bodega Secundaria',
    aliases: ['3', 'b3', 'b-3', 'bod-3', 'bodega secundaria', 'bodega-secundaria', 'secundaria'],
  },
  {
    bodegaId: '4',
    bodegaNombre: 'Bodega de Tránsito',
    aliases: [
      '4',
      'b4',
      'b-4',
      'bod-4',
      'bodega de transito',
      'bodega transito',
      'bodega-transito',
      'transito',
    ],
  },
];

export function normalizeWarehouseSlug(value?: string | null): string {
  if (!value || typeof value !== 'string') return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function dedupeStrings(items: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (!item) continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/**
 * Resuelve cualquier identificador o nombre de bodega ('1', 'b1', 'b-1', 'Bodega Principal',
 * 'bodega-josase-01', UUID o objeto { id, nombre, codigo }) a un contrato canónico unificado
 * compartido por POS, Inventario, Kardex, B2B y Bootstrapper.
 */
export function resolveWarehouseKey(
  input?: string | WarehouseDescriptor | null,
  warehouses?: Array<WarehouseDescriptor>
): ResolvedWarehouseKey {
  const rawId = typeof input === 'string' ? input.trim() : input?.id?.trim() || '';
  const rawName = typeof input === 'string' ? '' : input?.nombre?.trim() || '';
  const rawCode = typeof input === 'string' ? '' : input?.codigo?.trim() || '';

  const candidateSlug = normalizeWarehouseSlug(rawName || rawId || rawCode);

  // 1. Intentar coincidencia en catálogo de bodegas del tenant si fue proporcionado
  const matchedWarehouse = (warehouses || []).find((w) => {
    const slugs = [
      normalizeWarehouseSlug(w.id),
      normalizeWarehouseSlug(w.nombre),
      normalizeWarehouseSlug(w.codigo),
    ].filter(Boolean);
    if (!candidateSlug) return false;
    return slugs.includes(candidateSlug) || (rawId && w.id === rawId);
  });

  if (matchedWarehouse) {
    const wId = matchedWarehouse.id || rawId || '1';
    const wName = matchedWarehouse.nombre || rawName || 'Bodega Principal';
    const wSlug = normalizeWarehouseSlug(wName);
    const preset = CANONICAL_WAREHOUSE_PRESETS.find(
      (p) =>
        p.bodegaId === wId ||
        p.aliases.includes(wSlug) ||
        p.aliases.includes(normalizeWarehouseSlug(wId))
    );
    const bodegaUuid = isValidUuid(wId) ? wId.toLowerCase() : toCanonicalUuid(preset?.bodegaId || wId, 'warehouse');
    const aliases = dedupeStrings([
      wName,
      wId,
      matchedWarehouse.codigo,
      rawId,
      rawName,
      rawCode,
      bodegaUuid,
      ...(preset ? [preset.bodegaNombre, preset.bodegaId, ...preset.aliases] : []),
    ]);

    return {
      bodegaId: preset?.bodegaId || wId,
      bodegaUuid,
      bodegaNombre: preset?.bodegaNombre || wName,
      canonicalKey: preset?.bodegaNombre || wName,
      aliases,
    };
  }

  // 2. Intentar coincidencia con presets canónicos ('1', 'b1', 'b-1', 'Bodega Principal', etc.)
  const matchedPreset = CANONICAL_WAREHOUSE_PRESETS.find((p) => {
    const targets = [
      normalizeWarehouseSlug(rawId),
      normalizeWarehouseSlug(rawName),
      normalizeWarehouseSlug(rawCode),
      candidateSlug,
    ].filter(Boolean);
    return targets.some((t) => p.aliases.includes(t) || normalizeWarehouseSlug(p.bodegaNombre) === t);
  });

  if (matchedPreset) {
    const bodegaUuid = isValidUuid(rawId)
      ? rawId.toLowerCase()
      : toCanonicalUuid(matchedPreset.bodegaId, 'warehouse');
    const aliases = dedupeStrings([
      matchedPreset.bodegaNombre,
      matchedPreset.bodegaId,
      rawId,
      rawName,
      rawCode,
      bodegaUuid,
      ...matchedPreset.aliases,
    ]);
    return {
      bodegaId: matchedPreset.bodegaId,
      bodegaUuid,
      bodegaNombre: matchedPreset.bodegaNombre,
      canonicalKey: matchedPreset.bodegaNombre,
      aliases,
    };
  }

  // 3. Fallback determinista para bodegas custom o UUIDs desconocidos
  if (!rawId && !rawName && !rawCode) {
    const defaultPreset = CANONICAL_WAREHOUSE_PRESETS[0];
    const defaultUuid = toCanonicalUuid(defaultPreset.bodegaId, 'warehouse');
    return {
      bodegaId: defaultPreset.bodegaId,
      bodegaUuid: defaultUuid,
      bodegaNombre: defaultPreset.bodegaNombre,
      canonicalKey: defaultPreset.bodegaNombre,
      aliases: dedupeStrings([defaultPreset.bodegaNombre, defaultPreset.bodegaId, defaultUuid, ...defaultPreset.aliases]),
    };
  }

  const effectiveId = rawId || rawCode || candidateSlug;
  const effectiveName = rawName || rawId || rawCode || 'Bodega Principal';
  const bodegaUuid = isValidUuid(effectiveId)
    ? effectiveId.toLowerCase()
    : toCanonicalUuid(effectiveId, 'warehouse');

  return {
    bodegaId: effectiveId,
    bodegaUuid,
    bodegaNombre: effectiveName,
    canonicalKey: effectiveName,
    aliases: dedupeStrings([effectiveName, effectiveId, rawCode, bodegaUuid]),
  };
}

/**
 * Encuentra el diccionario de stock correspondiente a una bodega dentro de un mapa
 * `{ [bodegaKey]: { [sku]: cantidad } }`, evaluando nombre canónico y alias equivalentes.
 */
export function resolveWarehouseStockBucket(
  stock: Record<string, Record<string, number>> | undefined | null,
  warehouseInput?: string | WarehouseDescriptor | null,
  warehouses?: Array<WarehouseDescriptor>
): { matchedKey: string; bucket: Record<string, number>; resolved: ResolvedWarehouseKey } {
  const resolved = resolveWarehouseKey(warehouseInput, warehouses);
  if (!stock || typeof stock !== 'object') {
    return { matchedKey: resolved.canonicalKey, bucket: {}, resolved };
  }

  // Priorizar coincidencia exacta con canonicalKey / bodegaNombre / bodegaId / aliases
  const normalizedAliases = new Set(resolved.aliases.map((a) => normalizeWarehouseSlug(a)));
  const candidates = dedupeStrings([resolved.canonicalKey, resolved.bodegaNombre, resolved.bodegaId, ...resolved.aliases]);

  for (const key of candidates) {
    if (stock[key] && typeof stock[key] === 'object') {
      return { matchedKey: key, bucket: stock[key], resolved };
    }
  }

  for (const existingKey of Object.keys(stock)) {
    if (normalizedAliases.has(normalizeWarehouseSlug(existingKey))) {
      return { matchedKey: existingKey, bucket: stock[existingKey] || {}, resolved };
    }
  }

  return { matchedKey: resolved.canonicalKey, bucket: {}, resolved };
}

/**
 * Obtiene la cantidad disponible para un SKU en la bodega resuelta.
 */
export function getWarehouseStockQuantity(
  stock: Record<string, Record<string, number>> | undefined | null,
  sku: string,
  warehouseInput?: string | WarehouseDescriptor | null,
  warehouses?: Array<WarehouseDescriptor>
): number {
  const { bucket } = resolveWarehouseStockBucket(stock, warehouseInput, warehouses);
  const val = bucket[sku];
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
}

/**
 * Aplica una variación delta de stock (positiva o negativa) de forma inmutable
 * sincronizando todas las claves alias presentes en el mapa de stock para evitar desincronización.
 */
export function applyWarehouseStockDeltaImmutable(
  stock: Record<string, Record<string, number>>,
  sku: string,
  delta: number,
  warehouseInput?: string | WarehouseDescriptor | null,
  warehouses?: Array<WarehouseDescriptor>
): Record<string, Record<string, number>> {
  const { matchedKey, bucket, resolved } = resolveWarehouseStockBucket(stock, warehouseInput, warehouses);
  const currentQty = typeof bucket[sku] === 'number' ? bucket[sku] : 0;
  const nextQty = Math.max(0, Number((currentQty + delta).toFixed(4)));

  const normalizedAliases = new Set(resolved.aliases.map((a) => normalizeWarehouseSlug(a)));
  const nextStock: Record<string, Record<string, number>> = { ...stock };

  let updatedAnyExistingAlias = false;
  for (const existingKey of Object.keys(stock)) {
    if (existingKey === matchedKey || normalizedAliases.has(normalizeWarehouseSlug(existingKey))) {
      nextStock[existingKey] = {
        ...(stock[existingKey] || {}),
        [sku]: nextQty,
      };
      updatedAnyExistingAlias = true;
    }
  }

  if (!updatedAnyExistingAlias) {
    nextStock[matchedKey] = {
      ...bucket,
      [sku]: nextQty,
    };
  }

  return nextStock;
}
