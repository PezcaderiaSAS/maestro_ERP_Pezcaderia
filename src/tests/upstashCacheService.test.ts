import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const { mockInvoke, mockFrom } = vi.hoisted(() => ({
  mockInvoke: vi.fn(),
  mockFrom: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  getSupabaseClient: () => ({
    functions: { invoke: mockInvoke },
    from: mockFrom,
  }),
}));

import { upstashCacheService, shouldRevalidateXFetch } from '../services/upstashCacheService';
import { getAvailableStock } from '../services/stockAvailabilityService';
import { useInventoryStore, buildStockFlatMap } from '../store/useInventoryStore';

describe('T-053-14: Edge Cache Proxy L3, Single-Flight y XFetch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    upstashCacheService.clearLocalMeta();
    useInventoryStore.getState().reset();
  });

  it('no expone ningún token VITE_UPSTASH_* en el código cliente y valida JWT en Edge Function', () => {
    const clientCode = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/upstashCacheService.ts'),
      'utf-8'
    );
    const edgeCode = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/functions/cache-proxy/index.ts'),
      'utf-8'
    );

    expect(clientCode).not.toContain('VITE_UPSTASH');
    expect(clientCode).not.toContain('UPSTASH_REDIS_REST_TOKEN');
    expect(edgeCode).toContain('supabase.auth.getUser()');
    expect(edgeCode).toContain('UPSTASH_REDIS_REST_TOKEN');
    expect(edgeCode).toContain('tenant:${tenantId}');
  });

  it('colapsa 10 solicitudes simultáneas del mismo SKU en 1 sola consulta L3/L4 (Single-Flight)', async () => {
    mockInvoke.mockResolvedValue({ data: { hit: false, value: null }, error: null });
    const l4Fetcher = vi.fn().mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return 42;
    });

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        upstashCacheService.getOrFetch('tenant-01', 'stock:b1:SALM-01', l4Fetcher)
      )
    );

    expect(l4Fetcher).toHaveBeenCalledTimes(1);
    expect(mockInvoke).toHaveBeenCalledWith('cache-proxy', expect.any(Object));
    expect(results.every((r) => r === 42)).toBe(true);
  });

  it('aplica algoritmo XFetch para revalidación probabilística anticipada antes de expirar', () => {
    const now = 100000;
    // Lejos de expirar (expiresAt = 200000, delta = 10ms) -> false
    expect(shouldRevalidateXFetch(200000, 10, 1.0, now, 0.5)).toBe(false);
    // Muy cerca de expirar con random bajo -> true
    expect(shouldRevalidateXFetch(now + 5, 50, 1.0, now, 0.01)).toBe(true);
  });

  it('responde disponibilidad de stock en mostrador en < 40ms p95 (L1 + L3/L4)', async () => {
    const initialStock = { b1: { 'ROBALO-01': 35 } };
    useInventoryStore.setState({
      stock: initialStock,
      stockFlatMap: buildStockFlatMap(initialStock),
    });

    const latencies: number[] = [];
    for (let i = 0; i < 50; i++) {
      const t0 = performance.now();
      const qty = await getAvailableStock('tenant-01', 'b1', 'ROBALO-01');
      latencies.push(performance.now() - t0);
      expect(qty).toBe(35);
    }

    const sorted = [...latencies].sort((a, b) => a - b);
    const p95 = sorted[Math.ceil(0.95 * sorted.length) - 1];
    expect(p95).toBeLessThan(40);
  });
});
