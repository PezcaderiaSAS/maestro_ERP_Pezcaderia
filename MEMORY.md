# Memoria Activa - La Pezcaderia ERP

## Contexto Actual & Estado Global (Sesión 2026-11-28 - SDD v3.0)
- **Atmósfera:** SaaS Light Mode POS / Dark Glassmorphism V8 (`#070A10`), WCAG 2.2 AA+/AAA, retícula 8px.
- **Quality Gate:** TypeScript estricto **0 errores (`tsc --noEmit`)**, Vitest **330/330** suites actualizadas, Playwright **16/16** (`SPEC-067`), Chrome DevTools desktop (`1366×768`) + móvil (`375×812`) con `0` errores JS y `0` desbordamiento horizontal.
- **Ecosistema & Manifiesto:** Indexado en `DOCS/ecosystem-manifest.json` + **Karpathy Guidelines** activas.

## Módulos y Especificaciones Certificadas
1. **SPEC-043 a SPEC-065:** Caja, Supabase, Muelle/WMS, POS Multivendedor SaaS Light Mode, `TenantDropdownPopover.tsx`, Gatekeeper diario de turno y separación estricta de roles.
2. **SPEC-066 (ENTERPRISE UI/UX PRODUCTION REFACTOR) ✅ (100%):**
   - Refactor integral de POS, Clientes (virtualización, RUT sin IA mágica, validación Zod NIT), Cartera/Caja y Dashboard.
   - `UserSwitchModal` montado vía `createPortal` en `document.body` para evitar recortes en `<header>`.
3. **SPEC-067 (`ERP-UX-055` a `ERP-UX-105` — MASTER BACKLOG REMEDIATION) ✅ (57/57 TAREAS):**
   - **M1 (SDD v3.0):** `spec.md`, `clarify.md`, `checklist.md`, `plan.md`, `tasks.md`, `analyze.md` + 5 diagramas Mermaid.
   - **M2 (App Shell & Sidebar):** Expansión inicial `>=1024px`, acordeón exclusivo 6 dominios, `Ctrl+B` con tooltips, RBAC dinámico `403`, breadcrumb `Compras & Logística`, ocultamiento de botones POS en rutas logísticas.
   - **M3 (Ventas B2B & Dead Ends):** Aislamiento multi-tenant estricto (`#/ventas_b2b` y `#/precios` vía `usePricing.ts`), 3 modos Catch Weight + recálculo de tarifas, Sticky Footer, virtualización >5.500 SKUs, Toast Stepper y Cancelar Pedido con cleanup.
   - **M4 (Compras en Muelle & HACCP):** `TOTAL COMPRAS` `'Pendiente'`, `0,00 kg` `tabular-nums`, proveedor + `<input readOnly />`, Hard-Stop HACCP `Pescado Fresco > 4.0°C`, `+ Nuevo Proveedor` sin pérdida de temperatura, fecha `hoy - 1`.
   - **M5 (Alistamiento & Despachos):** Badges `0` en Slate 600, componente `EmptyState.tsx` (`opacity-50` + CTAs `min-h-[44px]`), jerarquía clara `[App Conductor PWA]` outline vs `[+ Nueva Hoja de Ruta]` sólido `bg-sky-500`.
   - **E2E_TRACK & M6:** 4 suites Playwright (`spec067-*.spec.ts`, `16/16` PASS) y 15 suites históricas de Vitest actualizadas.

## Despliegue a Producción (Vercel & Supabase)
- **Vercel (Frontend SPA):** `https://maestro-erp-pezcaderia.vercel.app` (HTTP 200).
- **Supabase (Backend PostgreSQL):** Proyecto activo (`gmvdrbtnogxafamdjzat`). Auth GoTrue & Postgres Pooler conectados.
