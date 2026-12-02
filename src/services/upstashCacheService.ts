// src/services/upstashCacheService.ts
// T-053-14: Cliente L3 seguro vía Edge Function Proxy (`/functions/cache-proxy`)
// Implementa Single-Flight request collapsing y revalidación probabilística anticipada (XFetch).

import { getSupabaseClient } from '../lib/supabase';

export interface XFetchEntry<T> {
  value: T;
  deltaMs: number;
  expiresAtMs: number;
}

/**
 * Algoritmo XFetch (Optimal Probabilistic Cache Stampede Prevention):
 * Retorna true si el elemento debe revalidarse anticipadamente en segundo plano.
 */
export function shouldRevalidateXFetch(
  expiresAtMs: number,
  deltaMs: number,
  beta = 1.0,
  nowMs = Date.now(),
  randomVal = Math.random()
): boolean {
  const safeRand = Math.max(1e-9, Math.min(1, randomVal));
  const safeDelta = Math.max(1, deltaMs);
  return nowMs - safeDelta * beta * Math.log(safeRand) >= expiresAtMs;
}

class UpstashCacheService {
  private inFlight = new Map<string, Promise<any>>();
  private localXFetchMeta = new Map<string, XFetchEntry<any>>();

  private buildFlightKey(tenantId: string, key: string): string {
    return `${tenantId}::${key}`;
  }

  private async invokeProxy<T = any>(body: {
    action: 'GET' | 'SET' | 'DEL';
    key: string;
    value?: unknown;
    ttlSeconds?: number;
  }): Promise<{ hit?: boolean; value?: T; ok?: boolean } | null> {
    try {
      const sb = getSupabaseClient();
      if (!sb || !sb.functions || typeof sb.functions.invoke !== 'function') {
        return null;
      }
      const { data, error } = await sb.functions.invoke('cache-proxy', { body });
      if (error) return null;
      return data as any;
    } catch {
      return null;
    }
  }

  /**
   * Obtiene un valor de caché L3 con Single-Flight collapsing y XFetch probabilístico.
   */
  public async getOrFetch<T>(
    tenantId: string,
    key: string,
    fetcher: () => Promise<T>,
    options: { ttlSeconds?: number; beta?: number } = {}
  ): Promise<T> {
    const ttlSeconds = options.ttlSeconds ?? 30;
    const beta = options.beta ?? 1.0;
    const flightKey = this.buildFlightKey(tenantId, key);

    const existingFlight = this.inFlight.get(flightKey);
    if (existingFlight) {
      return existingFlight as Promise<T>;
    }

    const cachedMeta = this.localXFetchMeta.get(flightKey) as XFetchEntry<T> | undefined;
    if (cachedMeta && Date.now() < cachedMeta.expiresAtMs) {
      if (shouldRevalidateXFetch(cachedMeta.expiresAtMs, cachedMeta.deltaMs, beta)) {
        void this.refreshInBackground(flightKey, key, fetcher, ttlSeconds);
      }
      return cachedMeta.value;
    }

    const promise = (async () => {
      const t0 = performance.now();
      const l3 = await this.invokeProxy<XFetchEntry<T>>({ action: 'GET', key });
      if (l3?.hit && l3.value && Date.now() < l3.value.expiresAtMs) {
        this.localXFetchMeta.set(flightKey, l3.value);
        if (shouldRevalidateXFetch(l3.value.expiresAtMs, l3.value.deltaMs, beta)) {
          void this.refreshInBackground(flightKey, key, fetcher, ttlSeconds);
        }
        return l3.value.value;
      }

      const freshValue = await fetcher();
      const deltaMs = Math.max(1, performance.now() - t0);
      const entry: XFetchEntry<T> = {
        value: freshValue,
        deltaMs,
        expiresAtMs: Date.now() + ttlSeconds * 1000,
      };
      this.localXFetchMeta.set(flightKey, entry);
      void this.invokeProxy({ action: 'SET', key, value: entry, ttlSeconds });
      return freshValue;
    })();

    this.inFlight.set(flightKey, promise);
    try {
      return await promise;
    } finally {
      this.inFlight.delete(flightKey);
    }
  }

  private async refreshInBackground<T>(
    flightKey: string,
    key: string,
    fetcher: () => Promise<T>,
    ttlSeconds: number
  ): Promise<void> {
    if (this.inFlight.has(flightKey)) return;
    const p = (async () => {
      const t0 = performance.now();
      const fresh = await fetcher();
      const entry: XFetchEntry<T> = {
        value: fresh,
        deltaMs: Math.max(1, performance.now() - t0),
        expiresAtMs: Date.now() + ttlSeconds * 1000,
      };
      this.localXFetchMeta.set(flightKey, entry);
      await this.invokeProxy({ action: 'SET', key, value: entry, ttlSeconds });
      return fresh;
    })();
    this.inFlight.set(flightKey, p);
    try {
      await p;
    } catch {
      // Silenciar fallo de revalidación en segundo plano
    } finally {
      this.inFlight.delete(flightKey);
    }
  }

  public async invalidate(tenantId: string, key: string): Promise<void> {
    const flightKey = this.buildFlightKey(tenantId, key);
    this.localXFetchMeta.delete(flightKey);
    await this.invokeProxy({ action: 'DEL', key });
  }

  public clearLocalMeta(): void {
    this.localXFetchMeta.clear();
    this.inFlight.clear();
  }
}

export const upstashCacheService = new UpstashCacheService();
