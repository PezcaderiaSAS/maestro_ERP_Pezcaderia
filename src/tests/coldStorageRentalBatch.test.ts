import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const { mockRpc, mockFrom } = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockFrom: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  getSupabaseClient: () => ({
    rpc: mockRpc,
    from: mockFrom,
  }),
}));

import { coldStorageRentalService } from '../services/coldStorageRentalService';

describe('T-053-10: RPC Transaccional por Lotes para Despachos de Custodia 3PL', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  it('define la migración SQL rpc_wms_despacho_custodia_batch con FOR UPDATE y rollback ACID', () => {
    const migrationPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20261105120100_rpc_custodia_batch.sql'
    );
    expect(fs.existsSync(migrationPath)).toBe(true);
    const sql = fs.readFileSync(migrationPath, 'utf-8');

    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.rpc_wms_despacho_custodia_batch');
    expect(sql).toContain('FOR UPDATE');
    expect(sql).toContain('SALDO_INSUFICIENTE');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.rpc_wms_despacho_custodia_batch');
  });

  it('procesa un despacho de 10 productos en 1 solo RTT (< 120ms) sin bucle N+1', async () => {
    mockRpc.mockResolvedValue({
      data: { ok: true, items_procesados: 10 },
      error: null,
    });

    const items = Array.from({ length: 10 }, (_, idx) => ({
      inventario_id: `00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
      producto_nombre: `Salmón Atlántico Lote ${idx + 1}`,
      bultos_a_retirar: 2,
      peso_neto_a_retirar: 25.5,
      es_retiro_total: false,
    }));

    const t0 = performance.now();
    const res = await coldStorageRentalService.registrarDespachoMultiple({
      contrato_id: '00000000-0000-4000-8000-000000000010',
      cliente_id: '00000000-0000-4000-8000-000000000020',
      items,
      transportador_nombre: 'Juan Pérez',
      transportador_cedula: '1098765432',
      placa_vehiculo: 'XYZ-123',
      observaciones: 'Despacho lote prueba',
    });
    const elapsed = performance.now() - t0;

    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith(
      'rpc_wms_despacho_custodia_batch',
      expect.objectContaining({
        p_items: expect.arrayContaining([
          expect.objectContaining({
            inventario_id: items[0].inventario_id,
            bultos_a_retirar: 2,
            peso_neto_a_retirar: 25.5,
          }),
        ]),
      })
    );
    expect(mockFrom).not.toHaveBeenCalled();
    expect(res.totalBultosDespachados).toBe(20);
    expect(res.totalPesoDespachadoKg).toBe(255);
    expect(res.movimientos).toHaveLength(10);
    expect(elapsed).toBeLessThan(120);
  });

  it('revierte atómicamente si el RPC reporta SALDO_INSUFICIENTE sin escribir en localStorage', async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: 'SALDO_INSUFICIENTE: Stock insuficiente en inventario.' },
    });

    await expect(
      coldStorageRentalService.registrarDespachoMultiple({
        contrato_id: '00000000-0000-4000-8000-000000000010',
        cliente_id: '00000000-0000-4000-8000-000000000020',
        items: [
          {
            inventario_id: '00000000-0000-4000-8000-000000000001',
            producto_nombre: 'Salmón Atlántico Lote 1',
            bultos_a_retirar: 999,
            peso_neto_a_retirar: 5000,
            es_retiro_total: false,
          },
        ],
        transportador_nombre: 'Juan Pérez',
        transportador_cedula: '1098765432',
        placa_vehiculo: 'XYZ-123',
      })
    ).rejects.toThrow(/SALDO_INSUFICIENTE/);

    if (typeof localStorage !== 'undefined') {
      expect(localStorage.getItem('pezcaderia_movimientos_custodia')).toBeNull();
    }
  });
});
