# Memoria Activa - La Pezcadería ERP

## Contexto Actual & Estado Global (Sesión 2026-12-19 - SDD v3.0)
- **Atmósfera:** SaaS Light Mode POS / Dark Glassmorphism V8 (`#070A10`), WCAG 2.2 AA+/AAA, retícula 8px.
- **Quality Gate:** TypeScript estricto **0 errores (`tsc --noEmit`)**, `vite build` limpio (`3,512` módulos), Chrome DevTools MCP validado en `1440x900` y `375x812` (`overflowX: false`).
- **Ecosistema & Manifiesto:** Indexado en `DOCS/ecosystem-manifest.json` + **Karpathy Guidelines** + **C://GHOST Brain v3.0**.

## Módulos y Especificaciones Certificadas
1. **SPEC-043..SPEC-067, SPEC-006, SPEC-053 & WMS Cold Storage:** Caja, Supabase, Muelle/WMS, L1-L4 Caching (`SearchEngineCore`, `stockFlatMap`, `VirtualCatalogGrid`), App Shell, B2B y Cuarto Frío ✅.
2. **Sprint POS Multivendedor & Caja Única (`8072432`) ✅:** `SellerAccordionSelector` con carritos por asesor, reservas atómicas (`stock_actual - stock_reservado`), `caja_movimientos` con arqueo en vivo y anulación lógica `ANULADO`.
3. **Sprint UX `#/pos`, 5 Dominios Sidebar & Lote E2E Josase (`7571d54`) ✅:** Lote E2E `Ferretería Josase S.A.S.`, `EnterpriseTopbar` con Omnibox compacto, header responsivo con menú `Más`, y `EnterpriseSidebar` colapsado en `#/pos`.
4. **Sprint 1 Higiene (`agent/sprint-1-hygiene`) ✅:** `.env.example` sanitizado, limpieza de temporales y `hasDeletedAt: false` en `pedidos`/`cotizaciones`.
5. **RBAC 9/9, Catálogo 5.351 SKUs, Upstash L3 & Fix `404` (`2026-12-19`) ✅:** 9/9 roles canónicos verificados live, `5351` SKUs Josase en `scuhyfvnnkuivruiaxqx`, Upstash permanente `closing-glider-135801` (`us-east-1`, `a02c3032-a274-4500-bf8b-063bf3407df9`) + `lib/redis.ts` + MCP `upstash` (`mcp-remote`) + `cache-proxy` E2E (`SET/GET/EXISTS/DEL` 200), fix `useInventoryQueries.ts` (`productos`/`nombre` + `tenant_id`) y migración `20261219090000_fix_get_user_role_jwt_claim_fallback.sql` (`get_user_role()` + `legal_consents_audit`).

## Despliegue e Infraestructura (Vercel, Supabase & Upstash)
- **Vercel (Frontend SPA):** `https://maestro-erp-pezcaderia.vercel.app` (2FA TOTP activo).
- **Supabase (Backend PostgreSQL):** Proyecto activo **`scuhyfvnnkuivruiaxqx`** (`https://scuhyfvnnkuivruiaxqx.supabase.co`), Edge Function **`cache-proxy`** operativa y aislada por `tenant_id` (secretos `UPSTASH_REDIS_REST_*` en Supabase, cero exposición `VITE_*` en Vercel).
- **Upstash Redis (L3 Cache):** `closing-glider-135801` (`https://closing-glider-135801.upstash.io`, Free Tier AWS `us-east-1`).
