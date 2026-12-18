# Memoria Activa - La Pezcadería ERP

## Contexto Actual & Estado Global (Sesión 2026-12-18 - SDD v3.0)
- **Atmósfera:** SaaS Light Mode POS / Dark Glassmorphism V8 (`#070A10`), WCAG 2.2 AA+/AAA, retícula 8px.
- **Quality Gate:** TypeScript estricto **0 errores (`tsc --noEmit`)**, `vite build` limpio (`3,512` módulos), Chrome DevTools MCP validado en `1440x900` y `375x812` (`overflowX: false`).
- **Ecosistema & Manifiesto:** Indexado en `DOCS/ecosystem-manifest.json` + **Karpathy Guidelines** + **C://GHOST Brain v3.0**.

## Módulos y Especificaciones Certificadas
1. **SPEC-043..SPEC-067, SPEC-006, SPEC-053 & WMS Cold Storage:** Caja, Supabase, Muelle/WMS, L1-L4 Caching (`SearchEngineCore`, `stockFlatMap`, `VirtualCatalogGrid`), App Shell, B2B y Cuarto Frío ✅.
2. **Sprint POS Multivendedor & Caja Única (`8072432`) ✅:** `SellerAccordionSelector` con carritos por asesor, reservas atómicas (`stock_actual - stock_reservado`), `caja_movimientos` con arqueo en vivo y anulación lógica `ANULADO`.
3. **Sprint UX `#/pos`, 5 Dominios Sidebar & Lote E2E Josase (`7571d54`) ✅:** Lote E2E `Ferretería Josase S.A.S.` (`ferreteriaJosaseE2EBatch.ts` + filtro `Solo facturables`), `EnterpriseTopbar` con Omnibox compacto en POS, header responsivo sin truncamiento con menú portal `Más`, y `EnterpriseSidebar` colapsado por defecto en `#/pos` en 5 dominios y footer de 3 elementos (`v3.2`).
4. **Sprint 1 Higiene (`agent/sprint-1-hygiene`) ✅:** `.env.example` sanitizado con placeholders, limpieza de archivos temporales en raíz y `hasDeletedAt: false` en `pedidos`/`cotizaciones` (`SupabaseDataService.ts`).

## Despliegue e Infraestructura (Vercel & Supabase)
- **Vercel (Frontend SPA):** `https://maestro-erp-pezcaderia.vercel.app` (base `main` commit `7571d54`).
- **Supabase (Backend PostgreSQL):** Proyecto activo **`scuhyfvnnkuivruiaxqx`** (`https://scuhyfvnnkuivruiaxqx.supabase.co`), migraciones al día (`20261214131129`), Edge Functions `cache-proxy` y `pos-checkout-orchestrator` en `supabase/functions/`.
