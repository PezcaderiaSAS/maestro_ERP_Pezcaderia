# STATUS — La Pezcadería ERP (C://GHOST v3.0 + Harness²)

> **Límite constitucional:** `<= 100` líneas (presupuesto acotado de contexto Harness²) | **Última actualización:** 2026-12-19
> Basado en C://GHOST Brain — José Dugarte | Dugui - Metodología C-GHOST

## Foco Actual (WIP = 1)
- **Estado:** Sprints 1–4 fusionados en `main` y desplegados en Vercel Production (`https://maestro-erp-pezcaderia.vercel.app`).
- **Supabase Activo (`scuhyfvnnkuivruiaxqx`):** Migraciones aplicadas:
  - `seed_ferreteria_josase_stock_bodegas` (31 ítems E2E en `productos`, `productos_catalogo`, `productos_precios`, `stock_bodegas` y `CARGA_INICIAL_PRUEBAS` en `inventario_movimientos`).
  - `fix_pos_post_checkout_sync_and_ledger_rpc` (`estado_pedido` + `'PAGADO'`, 16 cuentas PUC canónicas, RPC `record_ledger_transaction`, y `rpc_emitir_comanda_pos` resistente a colisiones `codigo_preventa`).
- **Sync de Caja y Post-Cobro:** `cashService.abrirTurno` sincroniza turnos abiertos a `public.turnos_pos`; `posCashEngineService.ts` usa `.maybeSingle()` en lugar de `.single()`.

## Últimos Verificados (Quality Gate)
- `npx vitest run src/tests/cashOutflowsFlow.test.tsx src/tests/ferreteriaJosaseE2ECatalog.test.ts`: **2/2 archivos, 14/14 pruebas en verde**.
- `npx tsc --noEmit`: **0 errores**.
- `npm run cghost:check`: `STATUS.md=21/100 líneas | MEMORY.md=17/50 líneas | Secretos en staging=0`.

## Próximos Pasos
1. Verificación E2E en vivo post-redeploy (`turnos_pos`, gasto `\$25.000`, comanda `F6` sin `409`, cobro `F9` sin `400`/`406`/`404`, `ledger_entries` en Supabase).
2. Activar 2FA en Vercel (`pezcaderiasas`): https://vercel.com/account/settings/authentication?setup=authenticator y rotar claves compartidas.
