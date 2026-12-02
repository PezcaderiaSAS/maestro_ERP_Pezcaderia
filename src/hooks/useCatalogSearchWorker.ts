// src/hooks/useCatalogSearchWorker.ts
// Hook de Integración React con el Web Worker de Búsqueda Off-Thread

import { useState, useEffect, useRef, useCallback } from 'react';
import type { LocalIndexedDbProduct, LocalIndexedDbClient } from '../types/indexedDb.types';
import type { SearchOptions } from '../workers/searchEngineCore';
import { SearchEngineCore } from '../workers/searchEngineCore';

export interface UseCatalogSearchWorkerReturn {
  isIndexing: boolean;
  isSearching: boolean;
  searchLatencyMs: number;
  searchResults: LocalIndexedDbProduct[];
  indexCatalog: (products: LocalIndexedDbProduct[], clients?: LocalIndexedDbClient[]) => void;
  search: (query: string, options?: SearchOptions) => void;
  searchClientsSync: (query: string, options?: { limit?: number }) => LocalIndexedDbClient[];
}

export function useCatalogSearchWorker(
  initialProducts: LocalIndexedDbProduct[] = []
): UseCatalogSearchWorkerReturn {
  const [isIndexing, setIsIndexing] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchLatencyMs, setSearchLatencyMs] = useState(0);
  const [searchResults, setSearchResults] = useState<LocalIndexedDbProduct[]>(initialProducts);

  const workerRef = useRef<Worker | null>(null);
  const fallbackEngineRef = useRef<SearchEngineCore>(new SearchEngineCore());
  const pendingQueriesRef = useRef(new Map<string, (results: LocalIndexedDbProduct[]) => void>());
  const skuIndexMapRef = useRef<Map<string, LocalIndexedDbProduct>>(
    new Map(initialProducts.map((p) => [p.sku, p]))
  );
  const latestQuerySeqRef = useRef<number>(0);
  const latestQueryIdRef = useRef<string>('');
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Inicialización segura del Web Worker
  useEffect(() => {
    if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
      try {
        const worker = new Worker(
          new URL('../workers/catalogSearch.worker.ts', import.meta.url),
          { type: 'module' }
        );

        worker.onmessage = (event) => {
          const { type, payload } = event.data;

          if (type === 'INDEX_COMPLETE') {
            setIsIndexing(false);
          } else if (type === 'SEARCH_PRODUCTS_RESULT') {
            const { queryId, results, durationMs } = payload;
            // Descartar respuestas obsoletas fuera de orden
            if (queryId !== latestQueryIdRef.current) {
              pendingQueriesRef.current.delete(queryId);
              return;
            }

            setSearchLatencyMs(durationMs);
            setIsSearching(false);

            const prods: LocalIndexedDbProduct[] = [];
            const rawList = Array.isArray(results) ? results : [];
            for (let i = 0; i < rawList.length; i++) {
              const entry = rawList[i];
              if (typeof entry === 'string') {
                const resolved =
                  skuIndexMapRef.current.get(entry) ||
                  fallbackEngineRef.current.getProductBySku(entry);
                if (resolved) prods.push(resolved);
              } else if (entry?.item) {
                prods.push(entry.item);
              }
            }
            setSearchResults(prods);

            const resolver = pendingQueriesRef.current.get(queryId);
            if (resolver) {
              resolver(prods);
              pendingQueriesRef.current.delete(queryId);
            }
          }
        };

        workerRef.current = worker;
      } catch (err) {
        console.warn('No se pudo instanciar Web Worker, usando motor local síncrono:', err);
      }
    }

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  // Indexar el catálogo
  const indexCatalog = useCallback(
    (products: LocalIndexedDbProduct[], clients: LocalIndexedDbClient[] = []) => {
      setIsIndexing(true);

      const nextMap = new Map<string, LocalIndexedDbProduct>();
      for (let i = 0; i < products.length; i++) {
        nextMap.set(products[i].sku, products[i]);
      }
      skuIndexMapRef.current = nextMap;

      // Si hay Worker disponible, enviar mensaje al hilo secundario
      if (workerRef.current) {
        workerRef.current.postMessage({
          type: 'INDEX_DATASET',
          payload: { products, clients },
        });
      }

      // Mantener motor fallback actualizado
      fallbackEngineRef.current.indexProducts(products);
      if (clients.length > 0) {
        fallbackEngineRef.current.indexClients(clients);
      }

      if (!workerRef.current) {
        setIsIndexing(false);
      }
    },
    []
  );

  // Ejecutar búsqueda reactiva con debounce de 50ms, AbortController y token de secuencia
  const search = useCallback((query: string, options: SearchOptions = {}) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    latestQuerySeqRef.current += 1;
    const queryId = `q-${latestQuerySeqRef.current}`;
    latestQueryIdRef.current = queryId;
    setIsSearching(true);

    debounceTimerRef.current = setTimeout(() => {
      if (controller.signal.aborted || latestQueryIdRef.current !== queryId) return;

      const boundedOptions: SearchOptions = {
        ...options,
        limit: Math.min(options.limit ?? 30, 30),
      };

      if (workerRef.current) {
        workerRef.current.postMessage({
          type: 'SEARCH_PRODUCTS',
          payload: { queryId, query, options: boundedOptions },
        });
      } else {
        // Fallback síncrono si no hay Worker
        const start = performance.now();
        const results = fallbackEngineRef.current.searchProducts(query, boundedOptions);
        const duration = performance.now() - start;

        if (controller.signal.aborted || latestQueryIdRef.current !== queryId) return;

        setSearchLatencyMs(duration);
        setIsSearching(false);
        setSearchResults(results.map((r) => r.item));
      }
    }, 50);
  }, []);

  // Búsqueda de clientes síncrona/fallback
  const searchClientsSync = useCallback(
    (query: string, options: { limit?: number } = {}) => {
      const results = fallbackEngineRef.current.searchClients(query, options);
      return results.map((r) => r.item);
    },
    []
  );

  return {
    isIndexing,
    isSearching,
    searchLatencyMs,
    searchResults,
    indexCatalog,
    search,
    searchClientsSync,
  };
}
