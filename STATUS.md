# STATUS — La Pezcadería ERP (C://GHOST v3.0 + Harness²)

> **Límite constitucional:** `<= 100` líneas (presupuesto acotado de contexto Harness²) | **Última actualización:** 2026-12-18
> Basado en C://GHOST Brain — José Dugarte | Dugui - Metodología C-GHOST

## Foco Actual (WIP = 1)
- **Estado:** Sprints de **POS Multivendedor & Caja Única** (`8072432`), **UX `#/pos` + Sidebar 5 Dominios + Lote E2E Ferretería Josase** (`7571d54`) y **Sprint 1 Higiene/Seguridad** (rama `agent/sprint-1-hygiene`) completados.
- **Supabase Activo:** `scuhyfvnnkuivruiaxqx` (`https://scuhyfvnnkuivruiaxqx.supabase.co`), migración `pos_multivendor_stock_reservas_caja_movimientos` (`20261214131129`) aplicada y 11 cuentas semilla RBAC aprovisionadas.
- **Vercel Production:** `https://maestro-erp-pezcaderia.vercel.app` (último commit `7571d54` pendiente de reintento por error transitorio de plataforma `Resource provisioning failed`).

## Últimos Verificados (Quality Gate)
- `npm run cghost:check`: `STATUS.md <= 100` líneas, `MEMORY.md <= 50` líneas, `Secretos en staging=0`.
- `npx tsc --noEmit`: **0 errores**.
- `npm run build` (`vite build`): **3,512** módulos compilados sin errores.
- Chrome DevTools MCP (`vite preview` sobre bundle de producción): `#/pos` `1440x900` y `375x812` (`overflowX: false`), página 1 con 18 productos facturables (`$ > 0`, `100 und`), Omnibox compacto `⌘K`, 5 dominios en sidebar y footer de 3 elementos (`v3.2`).

## Próximos Pasos
1. Reintentar despliegue `--prebuilt` a Vercel cuando se restablezca el aprovisionamiento remoto y fusionar `agent/sprint-1-hygiene` tras aprobar Quality Gate.
2. Continuar con Sprint 3 (aislamiento estricto por rubro en `tenantConfig`) y Sprint 4 (consolidación de stores en `src/store/` y verificación de Edge Functions).
