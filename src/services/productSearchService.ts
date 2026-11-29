import type React from 'react';
import type { Product } from '../types/erp.types';

export interface IndexedProductEntry<T extends Product = Product> {
  product: T;
  nameNorm: string;
  skuNorm: string;
  barcodeNorm: string;
  categoryNorm: string;
  searchBlob: string;
}

export interface ProductSearchOptions {
  category?: string;
  limit?: number;
}

/**
 * Normaliza texto eliminando diacríticos y pasando a minúsculas para búsqueda instantánea insensible a tildes.
 */
export function normalizeSearchText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function getCategoryLabelScore(label: string): number {
  let score = 0;
  if (/[^\u0000-\u007f]/.test(label)) score += 2;
  if (/[a-z]/.test(label) && /[A-Z]/.test(label)) score += 1;
  return score;
}

function splitCategorySegments(normLabel: string): string[] {
  return normLabel
    .split(/\s*(?:&|\/|\by\b)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Compara la categoría de un producto contra la categoría seleccionada, soportando categorías compuestas (ej. "Servicios & Alquiler" cubre "SERVICIOS").
 */
export function categoryMatchesSelection(
  productCategoryNorm: string,
  selectedCategoryNorm: string
): boolean {
  if (!selectedCategoryNorm || selectedCategoryNorm === 'todos') return true;
  if (!productCategoryNorm) return false;
  if (productCategoryNorm === selectedCategoryNorm) return true;
  const segments = splitCategorySegments(selectedCategoryNorm);
  return segments.length > 1 && segments.includes(productCategoryNorm);
}

/**
 * Deduplica categorías por equivalencia sin tildes/mayúsculas y absorbe categorías unitarias ya contenidas en una compuesta (ej. SERVICIOS -> Servicios & Alquiler).
 */
export function deduplicateCategories(
  rawCategories: readonly unknown[],
  options: { includeAll?: boolean } = {}
): string[] {
  const { includeAll = true } = options;
  const canonicalByNorm = new Map<string, string>();

  for (const raw of rawCategories) {
    if (typeof raw !== 'string') continue;
    const cleaned = raw.trim().replace(/\s+/g, ' ');
    if (!cleaned) continue;
    const norm = normalizeSearchText(cleaned);
    if (!norm || (includeAll && norm === 'todos')) continue;

    const existing = canonicalByNorm.get(norm);
    if (!existing || getCategoryLabelScore(cleaned) > getCategoryLabelScore(existing)) {
      canonicalByNorm.set(norm, cleaned);
    }
  }

  const compoundNorms = Array.from(canonicalByNorm.keys()).filter(
    (norm) => splitCategorySegments(norm).length > 1
  );

  for (const standaloneNorm of Array.from(canonicalByNorm.keys())) {
    if (splitCategorySegments(standaloneNorm).length > 1) continue;
    const isCovered = compoundNorms.some((compNorm) =>
      splitCategorySegments(compNorm).includes(standaloneNorm)
    );
    if (isCovered) {
      canonicalByNorm.delete(standaloneNorm);
    }
  }

  const deduped = Array.from(canonicalByNorm.values());
  return includeAll ? ['TODOS', ...deduped] : deduped;
}

/**
 * Construye un índice lineal pre-normalizado O(N) para consultas multi-token < 200ms sobre 5.351+ SKUs.
 */
export function buildProductSearchIndex<T extends Product>(
  products: readonly T[]
): IndexedProductEntry<T>[] {
  return products.map((product) => {
    const rawName = product.nombre || (product as any).name || '';
    const rawSku = product.sku || (product as any).codigo || '';
    const rawBarcode = product.codigo_barras || (product as any).barcode || '';
    const rawCategory = product.categoria || (product as any).category || '';

    const nameNorm = normalizeSearchText(rawName);
    const skuNorm = normalizeSearchText(rawSku);
    const barcodeNorm = normalizeSearchText(rawBarcode);
    const categoryNorm = normalizeSearchText(rawCategory);

    return {
      product,
      nameNorm,
      skuNorm,
      barcodeNorm,
      categoryNorm,
      searchBlob: `${nameNorm} ${skuNorm} ${barcodeNorm} ${categoryNorm}`.trim(),
    };
  });
}

/**
 * Ejecuta búsqueda multi-token con ranking por coincidencia exacta de código/SKU, prefijo y presencia de tokens.
 */
export function searchIndexedProducts<T extends Product>(
  index: readonly IndexedProductEntry<T>[],
  query: string,
  options: ProductSearchOptions = {}
): T[] {
  const categoryNorm = normalizeSearchText(options.category);
  const filterByCategory = Boolean(categoryNorm && categoryNorm !== 'todos');
  const normQuery = normalizeSearchText(query);
  const limit = options.limit;

  if (!normQuery) {
    const baseResults: T[] = [];
    for (let i = 0; i < index.length; i++) {
      const entry = index[i];
      if (filterByCategory && !categoryMatchesSelection(entry.categoryNorm, categoryNorm)) continue;
      baseResults.push(entry.product);
      if (limit && baseResults.length >= limit) break;
    }
    return baseResults;
  }

  const tokens = normQuery.split(/\s+/).filter(Boolean);
  const scored: Array<{ product: T; score: number }> = [];

  for (let i = 0; i < index.length; i++) {
    const entry = index[i];
    if (filterByCategory && !categoryMatchesSelection(entry.categoryNorm, categoryNorm)) continue;

    let allMatch = true;
    for (let t = 0; t < tokens.length; t++) {
      if (!entry.searchBlob.includes(tokens[t])) {
        allMatch = false;
        break;
      }
    }
    if (!allMatch) continue;

    let score = 60;
    if (entry.barcodeNorm === normQuery || entry.skuNorm === normQuery) {
      score = 100;
    } else if (entry.skuNorm.startsWith(normQuery) || entry.nameNorm.startsWith(normQuery)) {
      score = 80;
    }

    scored.push({ product: entry.product, score });
  }

  scored.sort((a, b) => b.score - a.score);

  if (limit && scored.length > limit) {
    return scored.slice(0, limit).map((item) => item.product);
  }
  return scored.map((item) => item.product);
}

/**
 * Retorna sugerencias acotadas para el dropdown de autocompletado del POS.
 */
export function getAutocompleteSuggestions<T extends Product>(
  index: readonly IndexedProductEntry<T>[],
  query: string,
  limit = 8
): T[] {
  if (!query || !query.trim()) return [];
  return searchIndexedProducts(index, query, { limit });
}

/**
 * Retorna inmediatamente el foco al buscador de productos activo en el POS (clásico o multivendor).
 */
export function focusPosSearchInput(
  preferredRef?: React.RefObject<HTMLInputElement | null>
): boolean {
  if (typeof document === 'undefined') return false;

  const candidate =
    preferredRef?.current ||
    (document.getElementById('pos-product-search-input') as HTMLInputElement | null) ||
    (document.getElementById('pos-light-product-search-input') as HTMLInputElement | null);

  if (candidate && !candidate.disabled) {
    candidate.focus();
    return true;
  }
  return false;
}
