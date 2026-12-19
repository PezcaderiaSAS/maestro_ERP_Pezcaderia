# STATUS — La Pezcadería ERP (C://GHOST v3.0 + Harness²)

> **Límite constitucional:** `<= 100` líneas (presupuesto acotado de contexto Harness²) | **Última actualización:** 2026-12-19
> Basado en C://GHOST Brain — José Dugarte | Dugui - Metodología C-GHOST

## Foco Actual (WIP = 1)
- **Estado:** Sprints 1–4 fusionados en `main` y desplegados en Vercel Production (`https://maestro-erp-pezcaderia.vercel.app`, `dpl_EA3uJRZx8ihfBsv2MxUQd5ZgpDM1`, commit base `ba348f5`).
- **Supabase Activo (`scuhyfvnnkuivruiaxqx`):** Migración idempotente `seed_ferreteria_josase_stock_bodegas` aplicada (31 ítems E2E en `productos`, `productos_catalogo`, `productos_precios`, `stock_bodegas` con `cantidad=100, stock_reservado=0, stock_minimo=5` y `CARGA_INICIAL_PRUEBAS` en `inventario_movimientos`). RPCs `rpc_emitir_comanda_pos` / `rpc_cobrar_comanda_pos` verificados en vivo sin errores SQL.
- **Script de Seed Alineado:** `scripts/seed/seed-ferreteria-josase-e2e.mjs` actualizado para sincronizar `empresas`, `bodegas.empresa_id`, `productos` y `onConflict: 'bodega_id,producto_id'`.

## Últimos Verificados (Quality Gate)
- `npx vitest run src/tests/ferreteriaJosaseE2ECatalog.test.ts`: **8/8 pruebas en verde**.
- `npx tsc --noEmit`: **0 errores**.
- `npm run cghost:check`: `STATUS.md <= 100` líneas, `MEMORY.md <= 50` líneas, `Secretos en staging=0`.
- **Producción Live (`https://maestro-erp-pezcaderia.vercel.app`):** Flujo atómico real de `PRE-2026-01002` (`#125478`, `$45.000`): `rpc_emitir_comanda_pos` `200 OK` (`stock_reservado: 0 → 1`) → `rpc_cobrar_comanda_pos` `200 OK` (`FACTURADA / VTA-101`, `cantidad: 100 → 99`, `stock_reservado: 1 → 0`, kardex `SALIDA_VENTA_POS`).

## Próximos Pasos
1. Sincronizar apertura de turno de caja (`turnos_pos`), secuencia `codigo_preventa` y post-cobro (`pedidos`, `movimientos_pos_caja`, `record_ledger_transaction`) con Supabase para eliminar `409`/`400`/`406`/`404` secundarios.
2. Validación E2E de concurrencia multivendedor, arqueo/cierre ciego y vista móvil `375px`.
3. Activar 2FA en Vercel (`pezcaderiasas`): https://vercel.com/account/settings/authentication?setup=authenticator y rotar claves compartidas.
