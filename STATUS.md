# STATUS — La Pezcadería ERP (C://GHOST v3.0 + Harness²)

> **Límite constitucional:** `<= 100` líneas (presupuesto acotado de contexto Harness²) | **Última actualización:** 2026-12-18
> Basado en C://GHOST Brain — José Dugarte | Dugui - Metodología C-GHOST

## Foco Actual (WIP = 1)
- **Estado:** Sprints 1, 2, 3 y 4 completados, fusionados en `main` (base `39e72c8`) y desplegados en Vercel Production (`https://maestro-erp-pezcaderia.vercel.app`, `dpl_HMVnnHnLcFFBTPxMShvV8xn9CXUK`) tras desconectar la integración suspendida `MAESTRO_ERP_PEZCADERIA`.
- **Supabase Activo (`scuhyfvnnkuivruiaxqx`):** Migraciones aplicadas incluyendo `fix_pos_rpcs_stock_bodegas_no_id` (`sb.id` corregido en `rpc_emitir_comanda_pos` / `rpc_cobrar_comanda_pos`) y Edge Functions `cache-proxy` y `pos-checkout-orchestrator` activas (`ACTIVE`).
- **Higiene Git:** Ramas `agent/sprint-1-hygiene`, `agent/sprint-3-vertical-isolation` y `agent/sprint-4-architecture-golive` limpiadas tras su merge a `main`.

## Últimos Verificados (Quality Gate)
- `npm run cghost:check`: `STATUS.md <= 100` líneas, `MEMORY.md <= 50` líneas, `Secretos en staging=0`.
- `npx tsc --noEmit`: **0 errores**.
- `npx vitest run src/tests/cashOutflowsFlow.test.tsx`: **6/6 pruebas en verde**.
- **Producción Live (`https://maestro-erp-pezcaderia.vercel.app`):** `HTTP/1.1 200 OK`, `#/pos` facturable (`Solo facturables 31`, `100 und` -> `99 und` al emitir `PRE-2026-01001`, cobrada en `Kanban Caja` como `VTA-101` `$45.000`).

## Próximos Pasos
1. Activar 2FA en la cuenta Vercel (`pezcaderiasas`) desde https://vercel.com/account/settings/authentication?setup=authenticator.
2. Rotar claves pegadas en sesiones previas y mantener credenciales exclusivamente en `.env.local` y secretos de plataforma.
