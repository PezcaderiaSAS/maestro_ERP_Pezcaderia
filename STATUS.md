# STATUS — La Pezcadería ERP (C://GHOST v3.0 + Harness²)

> **Límite constitucional:** `<= 100` líneas (presupuesto acotado de contexto Harness²) | **Última actualización:** 2026-12-19
> Basado en C://GHOST Brain — José Dugarte | Dugui - Metodología C-GHOST

## Foco Actual (WIP = 1)
- **Estado:** Sprints 1–4 + sincronización Supabase 100% en verde, fusionados en `main` y desplegados en Vercel Production (`https://maestro-erp-pezcaderia.vercel.app`, `dpl_6k938hUnYmcdvKn3wzXcHMoqjYm2`).
- **Supabase Activo (`scuhyfvnnkuivruiaxqx`):** Migraciones aplicadas:
  - `seed_ferreteria_josase_stock_bodegas` (31 ítems E2E, `stock_bodegas` `cantidad=100, min=5`, `CARGA_INICIAL_PRUEBAS`).
  - `fix_pos_post_checkout_sync_and_ledger_rpc` (`estado_pedido` + `'PAGADO'`, 16 cuentas PUC, `record_ledger_transaction`, `rpc_emitir_comanda_pos` anti-colisión).
  - `seed_consumidor_final_and_josase_usuarios` (`Consumidor Final` en `terceros`+`clientes` y 5 asesores Ferretería Josase en `terceros`+`usuarios`).

## Últimos Verificados (Quality Gate)
- `npx vitest run src/tests/cashOutflowsFlow.test.tsx src/tests/ferreteriaJosaseE2ECatalog.test.ts`: **2/2 archivos, 14/14 pruebas en verde**.
- `npx tsc --noEmit`: **0 errores**.
- `npm run cghost:check`: `STATUS.md <= 100` líneas, `MEMORY.md <= 50` líneas, `Secretos en staging=0`.
- **Producción Live (`PRE-2026-01005` → `VTA-102`, **0** errores `4xx`/`5xx`):**
  - `rpc_emitir_comanda_pos` `200` · `rpc_cobrar_comanda_pos` `200` · `inventario_movimientos` `201` · `pedidos` `201` (`PAGADO`) · `movimientos_pos_caja` `201` · `turnos_pos` `200/204` · `record_ledger_transaction` `200`.
  - DB `scuhyfvnnkuivruiaxqx`: `pedidos=1`, `movimientos_pos_caja=2`, `ledger_entries=8`, `caja_movimientos=1`, `stock_bodegas #125478 = 97.00 (res:0.000)`.

## Próximos Pasos
1. Validación E2E de concurrencia multivendedor, arqueo/cierre ciego y vista móvil `375px`.
2. Activar 2FA en Vercel (`pezcaderiasas`): https://vercel.com/account/settings/authentication?setup=authenticator y rotar claves compartidas.
