import { describe, it, expect, vi } from 'vitest';
import {
  isValidUuid,
  toCanonicalUuid,
  tryCanonicalUuid,
  resolveTenantUuid,
  resolveActorUuid,
} from '../utils/canonicalUuid';
import {
  resolveWarehouseKey,
  resolveWarehouseStockBucket,
  getWarehouseStockQuantity,
  applyWarehouseStockDeltaImmutable,
} from '../utils/warehouseKeyResolver';
import {
  SupabaseDataService,
  resolveSupabaseTableAdapter,
} from '../services/SupabaseDataService';
import {
  SUPPORTED_RBAC_ROLES,
  validarUserCreation,
  validarEmployeeInvitation,
} from '../schemas/auth.schema';
import type { EstadoPrefactura } from '../types/prefactura.types';
// @ts-expect-error ESM seed helper imported for parity verification
import { toCanonicalUuid as seedCanonicalUuid, CANONICAL_RBAC_ROLE_ACCOUNTS } from '../../scripts/seed/provision-rbac-users.mjs';

describe('Milestone 1: Contratos RBAC, UUIDs Canónicos, Bodegas y SupabaseDataService', () => {
  describe('1. Roles RBAC Canónicos (9 roles)', () => {
    it('soporta exactamente los 9 roles canónicos en SUPPORTED_RBAC_ROLES y EmployeeInvitationSchema', () => {
      expect(SUPPORTED_RBAC_ROLES).toEqual([
        'admin',
        'gerencia',
        'administrativo',
        'supervisor',
        'contador',
        'vendedor',
        'cajero',
        'bodeguero',
        'repartidor',
      ]);

      for (const rol of SUPPORTED_RBAC_ROLES) {
        const res = validarEmployeeInvitation({
          nombre: `Usuario ${rol}`,
          email: `${rol}@pezcaderia.com`,
          rol,
        });
        expect(res.success).toBe(true);
      }
    });

    it('UserCreationSchema acepta REPARTIDOR y ADMINISTRATIVO manteniendo compatibilidad previa', () => {
      for (const rol of ['ADMINISTRADOR', 'VENDEDOR', 'CAJERO', 'BODEGUERO', 'SUPERVISOR', 'CONTADOR', 'GERENTE', 'ADMINISTRATIVO', 'REPARTIDOR'] as const) {
        const res = validarUserCreation({
          nombre: 'Colaborador Prueba',
          identificacion: '1098765432',
          email: `${rol.toLowerCase()}@pezcaderia.com`,
          telefono: '3101234567',
          rol,
        });
        expect(res.success).toBe(true);
      }
    });

    it('provision-rbac-users.mjs cubre los 9 roles canónicos sin duplicar lógica inconsistente', () => {
      const rolesProvisioned = new Set(CANONICAL_RBAC_ROLE_ACCOUNTS.map((a: any) => a.role));
      for (const role of SUPPORTED_RBAC_ROLES) {
        expect(rolesProvisioned.has(role)).toBe(true);
      }
    });

    it('EstadoPrefactura conserva estrictamente el contrato de 5 estados', () => {
      const validStates: EstadoPrefactura[] = [
        'PENDIENTE_COBRO',
        'EN_COBRO',
        'PAGADA',
        'DESPACHADA',
        'ANULADA',
      ];
      expect(validStates).toHaveLength(5);
    });
  });

  describe('2. canonicalUuid.ts', () => {
    it('preserva UUIDs RFC-4122 válidos sin alterarlos', () => {
      const existing = '11111111-2222-4333-8444-555555555555';
      expect(isValidUuid(existing)).toBe(true);
      expect(toCanonicalUuid(existing.toUpperCase())).toBe(existing);
    });

    it('genera UUIDs v5 deterministas y consistentes entre frontend y script de seed', () => {
      const u1 = toCanonicalUuid('tenant-01', 'tenant');
      const u2 = toCanonicalUuid('tenant-01', 'tenant');
      const uSeed = seedCanonicalUuid('tenant-01', 'tenant');
      const uJosase = resolveTenantUuid('tenant-03');
      const uActor = resolveActorUuid('user-josase-01');

      expect(isValidUuid(u1)).toBe(true);
      expect(u1).toBe(u2);
      expect(u1).toBe(uSeed);
      expect(isValidUuid(uJosase)).toBe(true);
      expect(uJosase).not.toBe(u1);
      expect(isValidUuid(uActor)).toBe(true);
      expect(tryCanonicalUuid('')).toBeNull();
    });
  });

  describe('3. warehouseKeyResolver.ts', () => {
    it('normaliza alias de Bodega Principal (1, b1, b-1, bodega-josase-01, Bodega Principal)', () => {
      const inputs = ['1', 'b1', 'b-1', 'Bodega Principal', 'bodega-josase-01'];
      const resolvedList = inputs.map((i) => resolveWarehouseKey(i));

      for (const r of resolvedList) {
        expect(r.bodegaId).toBe('1');
        expect(r.bodegaNombre).toBe('Bodega Principal');
        expect(r.canonicalKey).toBe('Bodega Principal');
        expect(isValidUuid(r.bodegaUuid)).toBe(true);
        expect(r.aliases).toContain('Bodega Principal');
        expect(r.aliases).toContain('1');
      }
    });

    it('resuelve y muta stock de forma inmutable sincronizando alias equivalentes', () => {
      const initialStock: Record<string, Record<string, number>> = {
        'Bodega Principal': { 'PES-001': 50 },
        'b-1': { 'PES-001': 50 },
      };

      const { matchedKey, bucket } = resolveWarehouseStockBucket(initialStock, '1');
      expect(matchedKey).toBe('Bodega Principal');
      expect(bucket['PES-001']).toBe(50);
      expect(getWarehouseStockQuantity(initialStock, 'PES-001', 'b1')).toBe(50);

      const updated = applyWarehouseStockDeltaImmutable(initialStock, 'PES-001', -12, 'b-1');
      expect(updated['Bodega Principal']['PES-001']).toBe(38);
      expect(updated['b-1']['PES-001']).toBe(38);
      // Inmutabilidad: original intacto
      expect(initialStock['Bodega Principal']['PES-001']).toBe(50);
    });
  });

  describe('4. SupabaseDataService schema-aware adapters', () => {
    function createMockSupabaseClient(rowsByTable: Record<string, any[]> = {}) {
      const calls: any[] = [];
      const makeBuilder = (table: string) => {
        const state: any = { table, filters: [], op: 'select', payload: null };
        const builder: any = {
          select: () => {
            calls.push({ table, method: 'select' });
            return builder;
          },
          insert: (payload: any) => {
            state.op = 'insert';
            state.payload = payload;
            calls.push({ table, method: 'insert', payload });
            return builder;
          },
          update: (payload: any) => {
            state.op = 'update';
            state.payload = payload;
            calls.push({ table, method: 'update', payload });
            return builder;
          },
          delete: () => {
            state.op = 'delete';
            calls.push({ table, method: 'delete' });
            return builder;
          },
          eq: (field: string, value: any) => {
            state.filters.push(['eq', field, value]);
            calls.push({ table, method: 'eq', field, value });
            return builder;
          },
          is: (field: string, value: any) => {
            state.filters.push(['is', field, value]);
            calls.push({ table, method: 'is', field, value });
            return builder;
          },
          order: (field: string, opts: any) => {
            calls.push({ table, method: 'order', field, opts });
            return builder;
          },
          limit: () => builder,
          range: () => builder,
          single: async () => ({
            data: state.payload ? { ...state.payload, id: state.payload.id || '00000000-0000-4000-8000-000000000099' } : null,
            error: null,
          }),
          maybeSingle: async () => ({
            data: (rowsByTable[table] || [])[0] ?? null,
            error: null,
          }),
          then: (resolve: any) =>
            Promise.resolve({ data: rowsByTable[table] || [], error: null }).then(resolve),
        };
        return builder;
      };

      return {
        calls,
        client: {
          from: vi.fn((table: string) => makeBuilder(table)),
        } as any,
      };
    }

    it('resuelve correctamente todos los adaptadores de tablas lógicas y físicas', () => {
      expect(resolveSupabaseTableAdapter('productos').tableName).toBe('productos_catalogo');
      expect(resolveSupabaseTableAdapter('stock').tableName).toBe('stock_bodegas');
      expect(resolveSupabaseTableAdapter('ventas').tableName).toBe('pedidos');
      expect(resolveSupabaseTableAdapter('movimientos').tableName).toBe('inventario_movimientos');
      expect(resolveSupabaseTableAdapter('cartera').tableName).toBe('cartera_facturas');
      expect(resolveSupabaseTableAdapter('cotizaciones').tableName).toBe('cotizaciones');
      expect(resolveSupabaseTableAdapter('prefacturas').tableName).toBe('pos_prefacturas');
      expect(resolveSupabaseTableAdapter('clientes').tableName).toBe('clientes');
      expect(resolveSupabaseTableAdapter('turnosCaja').tableName).toBe('turnos_pos');
      expect(resolveSupabaseTableAdapter('movimientosCaja').tableName).toBe('movimientos_pos_caja');
      expect(resolveSupabaseTableAdapter('accounts').tableName).toBe('accounts');
      expect(resolveSupabaseTableAdapter('ledger_entries').tableName).toBe('ledger_entries');
      expect(resolveSupabaseTableAdapter('pos_drafts').tableName).toBe('pos_drafts');
    });

    it('omite deleted_at en tablas sin soft-delete como turnos_pos y movimientos_pos_caja', async () => {
      const { client, calls } = createMockSupabaseClient({
        turnos_pos: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            empresa_id: toCanonicalUuid('tenant-01', 'tenant'),
            caja_id: '22222222-2222-4222-8222-222222222222',
            cajero_id: '33333333-3333-4333-8333-333333333333',
            cajero_nombre: 'Juana',
            base_inicial: 100000,
          },
        ],
      });

      const ds = new SupabaseDataService({ tenantId: 'tenant-01', client });
      const turnos = await ds.getAll<any>('turnosCaja');

      expect(turnos).toHaveLength(1);
      expect(turnos[0].cajeroNombre).toBe('Juana');
      expect(calls.some((c) => c.table === 'turnos_pos' && c.method === 'is' && c.field === 'deleted_at')).toBe(false);
      expect(
        calls.some(
          (c) =>
            c.table === 'turnos_pos' &&
            c.method === 'eq' &&
            c.field === 'empresa_id' &&
            c.value === toCanonicalUuid('tenant-01', 'tenant')
        )
      ).toBe(true);
    });

    it('mapea tenant_id y legacy_id al crear ventas en pedidos y retorna id lógico original', async () => {
      const { client, calls } = createMockSupabaseClient();
      const ds = new SupabaseDataService({ tenantId: 'tenant-03', client });

      const created = await ds.create<any>('ventas', {
        id: 'vta-local-001',
        clienteId: 'cli-01',
        bodegaId: '1',
        vendedorId: 'user-josase-01',
        metodoPago: 'CONTADO',
        totalFinal: 95000,
        subtotal: 95000,
      });

      const insertCall = calls.find((c) => c.table === 'pedidos' && c.method === 'insert');
      expect(insertCall).toBeTruthy();
      expect(isValidUuid(insertCall.payload.id)).toBe(true);
      expect(insertCall.payload.legacy_id).toBe('vta-local-001');
      expect(insertCall.payload.tenant_id).toBe(toCanonicalUuid('tenant-03', 'tenant'));
      expect(created.id).toBe('vta-local-001');
      expect(created.totalFinal).toBe(95000);
    });
  });
});
