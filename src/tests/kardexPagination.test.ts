import { describe, it, expect } from 'vitest';
import { obtenerKardexPaginadoKeyset } from '../services/inventoryService';
import type { KardexMovement } from '../types/erp.types';

function makeMovement(idx: number, fecha: string): KardexMovement {
  return {
    id: `mov-${String(idx).padStart(6, '0')}`,
    fecha,
    producto_id: `prod-${idx % 10}`,
    sku: `SALM-${String(idx % 50).padStart(3, '0')}`,
    nombre_producto: `Salmón Atlántico ${idx % 50}`,
    tipo_movimiento: idx % 2 === 0 ? 'ENTRADA_COMPRA' : 'SALIDA_VENTA_POS',
    cantidad_kg: 10 + (idx % 20),
    costo_unitario: 32000,
    costo_total: 320000,
    saldo_cantidad_kg: 100,
    saldo_costo_promedio: 32000,
    saldo_valor_total: 3200000,
    documento_referencia: `DOC-${idx}`,
    usuario_responsable: 'Operador',
  };
}

describe('T-053-11: Paginación Keyset Cursor (created_at, id) en Kardex', () => {
  it('pagina 150 movimientos concurrentes con idéntico timestamp sin duplicados ni omisiones', () => {
    const sharedTimestamp = '2026-12-01T12:00:00.000Z';
    const movements: KardexMovement[] = Array.from({ length: 150 }, (_, i) =>
      makeMovement(i + 1, sharedTimestamp)
    );

    const collectedIds: string[] = [];
    let cursor = null;
    let pages = 0;

    do {
      const page = obtenerKardexPaginadoKeyset({
        limit: 50,
        cursor,
        source: movements,
      });
      collectedIds.push(...page.items.map((m) => m.id));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor !== null);

    expect(pages).toBe(3);
    expect(collectedIds).toHaveLength(150);
    expect(new Set(collectedIds).size).toBe(150);
    // Orden descendente determinista por id ante timestamps idénticos
    expect(collectedIds[0]).toBe('mov-000150');
    expect(collectedIds[149]).toBe('mov-000001');
  });

  it('retorna página keyset de 50 ítems sobre 100,000 movimientos históricos en < 30ms', () => {
    const massive: KardexMovement[] = Array.from({ length: 100000 }, (_, i) =>
      makeMovement(i + 1, `2026-11-${String((i % 28) + 1).padStart(2, '0')}T10:00:00.000Z`)
    );

    // Warm-up JIT
    obtenerKardexPaginadoKeyset({ limit: 50, cursor: null, source: massive });

    const t0 = performance.now();
    const page1 = obtenerKardexPaginadoKeyset({ limit: 50, cursor: null, source: massive });
    const elapsed = performance.now() - t0;

    expect(page1.items).toHaveLength(50);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).not.toBeNull();
    expect(elapsed).toBeLessThan(30);
  });
});
