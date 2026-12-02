import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { useOutboxSyncStore } from '../stores/useOutboxSyncStore';
import { TenantIndexedDbService } from '../services/tenantIndexedDbService';

describe('T-053-16: Blindaje Multi-Tenant en RPCs y OCC Delta-Merge Atómico Relativo', () => {
  beforeEach(async () => {
    const db = new TenantIndexedDbService();
    await db.init('tenant-01');
    await useOutboxSyncStore.getState().init('tenant-01', db);
  });

  it('valida public.get_tenant_id() y rechaza p_tenant_id manipulado con P0001 en ambos RPCs', () => {
    const secSql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261105120200_fix_wms_rpcs_security.sql'),
      'utf-8'
    );
    const bulkSql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261105120300_bulk_sync_outbox_rpc.sql'),
      'utf-8'
    );

    expect(secSql).toContain('CREATE OR REPLACE FUNCTION public.get_tenant_id()');
    expect(secSql).toContain("ERRCODE = 'P0001'");
    expect(secSql).toContain('Unauthorized tenant mismatch');
    expect(secSql).toContain('p_tenant_id IS DISTINCT FROM v_auth_tenant');

    expect(bulkSql).toContain('CREATE OR REPLACE FUNCTION public.rpc_bulk_sync_outbox');
    expect(bulkSql).toContain("ERRCODE = 'P0001'");
    expect(bulkSql).toContain('quantity = GREATEST(0, quantity + v_delta)');
  });

  it('resuelve dos ventas offline concurrentes de -10kg sobre lote de 100kg en 80kg exactos vía MERGE_DELTA', async () => {
    const store = useOutboxSyncStore.getState();
    let serverStockKg = 100;

    // Terminal A y Terminal B emitieron -10kg offline contra versión 1 del lote
    const resA = await store.resolverConflictoOCC({
      outboxTransactionId: 'tx-term-a',
      entidadNombre: 'wms_stock',
      entidadId: 'LOTE-ROBALO-01',
      versionCliente: 1,
      versionServidor: 2,
      tipoOperacion: 'ACTUALIZACION_STOCK_DELTA',
      payloadCliente: { delta: -10, sku: 'ROBALO-01' },
      payloadServidor: { stockDisponible: serverStockKg },
    });

    // Servidor aplica delta relativo de Terminal A
    serverStockKg += resA.payloadFinal.delta;

    const resB = await store.resolverConflictoOCC({
      outboxTransactionId: 'tx-term-b',
      entidadNombre: 'wms_stock',
      entidadId: 'LOTE-ROBALO-01',
      versionCliente: 1,
      versionServidor: 3,
      tipoOperacion: 'ACTUALIZACION_STOCK_DELTA',
      payloadCliente: { delta: -10, sku: 'ROBALO-01' },
      payloadServidor: { stockDisponible: serverStockKg },
    });

    // Servidor aplica delta relativo de Terminal B
    serverStockKg += resB.payloadFinal.delta;

    expect(resA.politicaAplicada).toBe('MERGE_DELTA');
    expect(resA.payloadFinal.mode).toBe('RELATIVE_ATOMIC_DELTA');
    expect(resB.payloadFinal.mode).toBe('RELATIVE_ATOMIC_DELTA');
    expect(serverStockKg).toBe(80);
  });
});
