# Memoria Activa - La Pezcaderia ERP

## Contexto Actual & Estado Global (Sesión 2026-12-02 - SDD v3.0)
- **Atmósfera:** SaaS Light Mode POS / Dark Glassmorphism V8 (`#070A10`), WCAG 2.2 AA+/AAA, retícula 8px.
- **Quality Gate:** TypeScript estricto **0 errores (`tsc --noEmit`)**, `vite build` limpio (`436.74 kB` chunk principal), Chrome DevTools MCP en vivo sobre desarrollo y producción con `0` errores JS y `overflowX: false`.
- **Ecosistema & Manifiesto:** Indexado en `DOCS/ecosystem-manifest.json` + **Karpathy Guidelines** + **C://GHOST Brain v3.0**.

## Módulos y Especificaciones Certificadas
1. **SPEC-043 a SPEC-067 & SPEC-006 / WMS Cold Storage:** Caja, Supabase, Muelle/WMS, POS Multivendedor, App Shell, Ventas B2B, Compras HACCP, Despachos y Alquiler Cuarto Frío (`27/27` + `27/27` tareas) ✅.
2. **SPEC-053 (LATENCY OPTIMIZATION & L1-L4 CACHING) ✅ (64/64 CRITERIOS):**
   - **Fase 1 (Bundle):** `manualChunks` en `vite.config.ts`, `React.lazy` + `<Suspense>` en `AppRouter.tsx`, externalización dinámica de `exceljs` y `jspdf`, telemetría diferida (`Sentry`/`LogRocket`) y prefetch post-login.
   - **Fase 2 (POS):** `SearchEngineCore` con `prefixMap`/`suffixMap` 3-char y payload `string[]` (`<= 30` SKUs), caché plano $O(1)$ `stockFlatMap` (`${sku}__${warehouse_id}`), `VirtualCatalogGrid` (`< 200` nodos DOM) y memoización quirúrgica `usePOSCart` + `React.memo`.
   - **Fase 3 (WMS & Kardex):** Índices compuestos DDL (`wms_latency_indices`), RPC atómico `rpc_wms_despacho_custodia_batch`, paginación Keyset `(created_at, id)` en `KardexTable`, persistencia ACID en `fishYieldProductionService`.
   - **Fase 4 (Caché L1-L4 & Seguridad):** Store único `src/store/useInventoryStore.ts` con `reset()`, Edge Proxy `cache-proxy` con JWT + Single-Flight + XFetch, `BroadcastChannel('pezca_l1_cache')` + Web Locks, `public.get_tenant_id()` (`P0001`) y OCC relativo en servidor.
   - **Fase 5 (Resiliencia):** Pipelining causal FIFO (`chunk=500`, `rpc<=100`), `syncWorker.worker.ts` off-thread con IDB + `fetch`, debounce red `200ms` + `resetAllStores()` en `switchTenant`, backoff exponencial + jitter $\pm 25\%$ en Realtime.

## Despliegue a Producción (Vercel & Supabase)
- **Vercel (Frontend SPA):** `https://maestro-erp-pezcaderia.vercel.app` (`HTTP 200 OK`, commit `f658bda`).
- **Supabase (Backend PostgreSQL):** Proyecto activo (`gmvdrbtnogxafamdjzat`). Migraciones `20261105120000..120300` y Edge Function `cache-proxy` versionadas en `supabase/`.
