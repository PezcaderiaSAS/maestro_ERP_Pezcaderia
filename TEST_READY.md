# TEST_READY — E2E Test Suite Certification & Quality Gates

**Project**: Maestro Pezcadería ERP  
**Test Suite**: Playwright E2E Quality Tiers & Google Harness² Invariant Verification  
**Status**: Certified Ready for Milestone M5 Execution  
**Date**: 2026-10-29  
**Coverage**: Tiers 1–4 (17 Automated Tests across 4 files + Central Fixtures)

---

## 1. Test Runner & Execution Commands

The test suite is built on Playwright 1.61.1 and integrates Google Harness² deterministic verification.

### Full Suite Execution
```bash
# Execute all certified E2E Quality Tiers
npx playwright test tier
```

### Per-Tier Execution Commands
```bash
# Tier 1: Smoke Navigation & Responsive Layout Integrity (375px & 1366px)
npx playwright test tests/e2e/tier1-visual-integrity.spec.ts

# Tier 2: UX Ergonomics & Cognitive Laws (Fitts >=44px, Hick, Doherty <400ms)
npx playwright test tests/e2e/tier2-ux-ergonomics.spec.ts

# Tier 3: End-to-End Operational Lifecycles (POS -> Recaudo -> Arqueo RN-44 -> Kanban)
npx playwright test tests/e2e/tier3-operational-lifecycle.spec.ts

# Tier 4: Resilience, Chaos Stress & Google Harness² Invariants (RN-01)
npx playwright test tests/e2e/tier4-resilience.spec.ts

# Standalone Google Harness² Verification Bridge
python tools/harness2/run_harness2.py --demo
```

---

## 2. Test Tiers & Test Counts Inventory

| Tier | Specification File | Tests | Focus Area & Success Criteria |
|:---|:---|:---:|:---|
| **Tier 1** | `tests/e2e/tier1-visual-integrity.spec.ts` | **7** | **Smoke & Responsive Layout Integrity**<br>• Zero `console.error` and zero unhandled exceptions across all primary views.<br>• Mobile 375x667 viewport: Strict overflow gate (`scrollWidth <= clientWidth + 2px`) for POS, Caja, Clientes, Inventario, and Kanban.<br>• Desktop 1366x768 viewport: Fluid layout verification with zero clipping. |
| **Tier 2** | `tests/e2e/tier2-ux-ergonomics.spec.ts` | **4** | **UX Ergonomics & Cognitive Laws**<br>• **Ley de Fitts**: Bounding boxes for operative action buttons >= 44x44px.<br>• **Ley de Hick**: Payment methods grouped into <= 4–5 discrete root chunks.<br>• **Ley de Doherty**: Catalog and inventory reactive search response threshold < 400ms. |
| **Tier 3** | `tests/e2e/tier3-operational-lifecycle.spec.ts` | **3** | **End-to-End Operational Lifecycles**<br>• **Flow A & B**: Multi-vendor POS order creation -> Central Queue parking (`pezca_pos_drafts_v1`) -> Cashier collection & receipt issue.<br>• **Flow C**: Blind cash shift closing requiring mandatory justification on discrepancies > $5.000 (RN-44).<br>• **Flow D**: Live order progression and filtering on Kanban board. |
| **Tier 4** | `tests/e2e/tier4-resilience.spec.ts` | **3** | **Resilience, Chaos & Google Harness²**<br>• **RN-01**: Atomic negative stock blocking and out-of-stock sale prevention.<br>• Rapid typing burst debouncing without unhandled promise rejections.<br>• Google Harness² Propose-Probe-Compose invariant verification execution. |
| **Total** | **4 Specification Files** | **17** | **100% Certified E2E Test Suite Ready for Execution** |

---

## 3. Feature Coverage Mapping

Mapping from `PROJECT.md` and `SCOPE.md` Feature Inventory to the E2E Test Artifacts:

| Feature ID | Feature Name | Test Specification | Verified Scenarios & Invariant Guarantees |
|:---|:---|:---|:---|
| **F26** | E2E Fixture & Auth Session | `tests/e2e/fixtures/testFixtures.ts` | Deterministic pre-seeding of `localStorage` (`pezcaderia_auth_session`, `erp_habeas_data_consent`, `pezcaderia_stock`, `pezcaderia_cajas`, `pezcaderia_turnos_caja`). Strict console error and unhandled rejection monitor. |
| **F27** | Visual Integrity 375px & Desktop | `tests/e2e/tier1-visual-integrity.spec.ts` | Smoke navigation through all priority screens with 0 console errors; viewport checks at 375x667 and 1366x768 enforcing `scrollWidth <= clientWidth + 2px`. |
| **F28** | UX Ergonomics Gate | `tests/e2e/tier2-ux-ergonomics.spec.ts` | Fitts law touch target dimensions (>=44x44px), Hick law cognitive chunking in payment panel, and Doherty law debounced interactive response (<400ms). |
| **F29** | Flujos Operativos Críticos | `tests/e2e/tier3-operational-lifecycle.spec.ts` | End-to-end multi-screen business lifecycles: POS pre-sale issue -> Central queue handover -> Cashier collection -> Shift reconciliation with RN-44 justification -> Kanban order progression. |
| **F30** | Resiliencia y Harness² | `tests/e2e/tier4-resilience.spec.ts` | Negative stock blocking (RN-01), rapid typing unhandled rejection immunity, and Google Harness² Propose-Probe-Compose benchmark execution. |

---

## 4. Test Infrastructure Specifications

- **Framework**: Playwright 1.61.1 (`@playwright/test`)
- **Execution Target**: Chromium (`Desktop Chrome`, headless: true)
- **Base URL**: `http://localhost:3000`
- **Network Mode**: 100% Offline Autonomy (Pre-seeded localStorage, no cloud API dependencies)
- **Quality Gates**:
  1. `console.error` Count = 0
  2. `pageerror` (Unhandled Rejections) Count = 0
  3. `scrollWidth <= clientWidth + 2px` (No horizontal blowout)
  4. Fitts Law Touch Area >= 44x44px
  5. Negative Stock Block Invariant (RN-01) Enforced
  6. Discrepancy Closing Justification (RN-44) Enforced

---

## 5. `SPEC-067` E2E Test Suite Certification (`ERP-UX-055` .. `ERP-UX-105`)

**Status**: **CERTIFIED READY & VERIFIED (`21/21 PASS`)**  
**Verification Date**: 2026-11-28  
**Type-Check (`npx tsc --noEmit`)**: Exit `0` (`0` errors)  
**Playwright Run Result**: `21 passed` (`0` failed, `0` skipped, `0` `console.error` / `pageerror` / `localhost:3000` 4xx–5xx errors)  
**Coverage**: Tiers 1–4 (`21` Automated Playwright Tests across `4` specification files + `tests/e2e/fixtures/spec067Fixtures.ts`)

### 5.1 `SPEC-067` Runner & Pre-Warming Commands

> **Windows / Vite Operational Notes**:
> 1. `playwright.config.ts` sets `reuseExistingServer: true` on `http://localhost:3000`. Pre-warming `http://localhost:3000/` in a browser (loading all ESM chunks into Vite's module cache) prevents cold-start contention (`45s+` CSS/TSX compilation) across parallel Playwright workers.
> 2. Pass explicit filenames in PowerShell (Playwright interprets `spec067-*.spec.ts` as a regex filter rather than shell globbing).

```powershell
# Pre-warm Vite module graph on http://localhost:3000 (requires dev server running)
node -e "const { chromium } = require('@playwright/test'); (async () => { const b = await chromium.launch(); const p = await b.newPage(); await p.goto('http://localhost:3000/', { waitUntil: 'networkidle', timeout: 90000 }); await b.close(); })()"

# Execute full SPEC-067 Playwright E2E suite (21 tests)
npx playwright test spec067-sidebar-shell.spec.ts spec067-b2b-deadends.spec.ts spec067-muelle-haccp.spec.ts spec067-alistamiento-despachos.spec.ts --reporter=list
```

### 5.2 `SPEC-067` Suite Inventory & Verified Test Counts

| Task ID | Specification File | Tests | Result | Verified Scenarios |
| :--- | :--- | :---: | :---: | :--- |
| **TASK-067-52** | `tests/e2e/spec067-sidebar-shell.spec.ts` | **8** | **8/8 PASS** | Desktop `w-64` / `w-16` rail + `Ctrl+B` + tooltip hover (`opacity > 0.9`, non-null `boundingBox()`), 6-domain exclusive accordion (`pl-5`, no truncation), `#0EA5E9` `4px` left border + translucent `rgba(...)` bg + `stroke-width="1.5"` + `1280x720` sticky footer & `navScroll` overflow, `cajero` RBAC 403 (`#/nomina`, `#/finanzas/nomina`, `#/ventas_b2b`, `#/compras_muelle`), `tenant-01 -> tenant-03` switch (`Ferretería Josase`, `0` `.lucide-sparkles`, `0` `GOD_MODE`), Topbar breadcrumbs (`Compras & Logística`, `Operaciones & WMS`) & `0` POS buttons on 6 logistics/WMS routes, keyboard nav (`Tab`, `Space`, `ArrowDown`, `ArrowUp`, `Home`, `End`, `Enter`) & ARIA, and `375x812` mobile drawer + backdrop + `0` overflow. |
| **TASK-067-53** | `tests/e2e/spec067-b2b-deadends.spec.ts` | **6** | **6/6 PASS** | Multi-tenant isolation (`cli-josase-*`, `HERR-TALADRO-750W`, `CEMENTO-ARGOS-50K`, `CONTRATISTA`, `entrega en obra` absent) in `#/ventas_b2b` and all `#/precios` tabs (`QuoteWizardStep1` `<select><option>`, `Catálogo`, `Gestor de Precios`, `Mesa B2B POS (SPEC-040)` + modal inputs/options/placeholder, `Simulador Multicanal`), 3 Catch Weight modes (`47.500` subtotal check) & repricing (`RESTAURANTE`, `MAYORISTA`, `POS`, `ESPECIAL`), `position: sticky` footer, `createPortal` (`document.body` parent), Dark Glass (`0` `.bg-white`, `0` `$$`, `tabular-nums`), Step 3 blocked Toast + `cursor-not-allowed`, `5,519`-SKU virtualization (`scrollHeight >= 300,000`, `<= 30` DOM cards, SKU scroll delta, `VIRT-SEA-5500` search `< 1500ms`), `[Cancelar Pedido]` modal + unmount cleanup, `0` / `501` / `500` oversell boundary validation against `stock neto 500 kg` (`stockReserved = 0`; non-zero `stockReserved` deduction verified in Vitest `b2bPricingAndCatchWeight.test.ts`), and `375x812` mobile 3-step flow (`0` overflow). |
| **TASK-067-54** | `tests/e2e/spec067-muelle-haccp.spec.ts` | **4** | **4/4 PASS** | Initial KPIs (`Pendiente`, `0,00 kg` `tabular-nums`), clean Topbar (`Compras & Logística`, `0` POS buttons), `hoy - 1` date, supplier `(NIT: ...)` select + `readOnly`, Stepper progress bar (`0% -> 50% -> 100%`) & WCAG AA contrast (`>= 4.5:1`), exact HACCP boundaries (`FRESCO` `4.0°C` vs `4.1°C`, `CONGELADO` `-18°C` vs `0°C`), supervisor PIN override (`0000` vs `1234`), truck rejection (`btn-haccp-reject-truck`), `[+ Nuevo Proveedor]` preserving `2.5°C`, Step 2 `scrollTop === 0`, Step 3 liquidation transitioning KPIs (`$...`, non-zero kg), and `375x812` mobile (`0` overflow). |
| **TASK-067-55** | `tests/e2e/spec067-alistamiento-despachos.spec.ts` | **3** | **3/3 PASS** | `Compras & Logística` breadcrumb, `0` POS buttons, `EmptyState` (`h3` title, `p` subtitle, `opacity: 0.5` icon, `>= 44px` CTAs) across Alistamiento and all 4 Despachos tabs, neutral `bg-slate-600` `0` badges (including when `Rutas en Curso` / `Rutas Liquidadas` are active at `0`), header button hierarchy (`>= 44px`, transparent outline `App Conductor PWA` vs solid `bg-sky-500` `+ Nueva Hoja de Ruta` without `bg-gradient-`), positive-data (`count > 0` with `bg-sky-500` active badge, hidden `EmptyState`, rendered order/manifest cards, Sidebar `activeRoutesCount = 1`), and `375x812` mobile (`0` overflow across Alistamiento and all 4 Despachos tabs). |
| **Total (`SPEC-067`)** | **4 Specification Files + `spec067Fixtures.ts`** | **21** | **21/21 PASS** | **100% Passing (`SPEC-067` E2E Suite; `SPEC-066` 17-test baseline preserved)** |

### 5.3 Accurate `ERP-UX-055` .. `ERP-UX-105` Coverage Matrix

> Each row documents **strictly what is asserted in Playwright E2E** vs complementary coverage in Vitest unit/integration suites (`src/tests/`).

| Ticket Range | Module | Asserted in Playwright E2E (`spec067-*.spec.ts`) | Complementary Vitest Unit/Integration Coverage (`src/tests/`) |
| :--- | :--- | :--- | :--- |
| **`ERP-UX-055`..`064`** | Sidebar & App Shell | Expanded `w-64` / collapsed `w-16` rail + `Ctrl+B` + tooltip hover (`055`, `060`), `375x812` mobile drawer & backdrop (`055`, `062`), 6-domain exclusive accordion + `pl-5` + non-truncated labels (`056`, `063`), `cajero` RBAC hiding & HTTP 403 (`057`), tenant selector without `GOD_MODE`/sparkles + `Ferretería Josase` switch (`058`), `#0EA5E9` `4px` border + translucent bg + `strokeWidth=1.5` (`059`, `061`), `1280x720` sticky footer + internal `navScroll` (`062`), `Tab`/`Space`/`Arrow`/`Home`/`End`/`Enter` + ARIA (`064`). | Full 9-role RBAC matrix (`admin`, `gerencia`, `administrativo`, `supervisor`, `contador`, `vendedor`, `cajero`, `bodeguero`, `repartidor`) & footer identity unit checks (`src/tests/menuService.test.ts`, `src/tests/sidebarSixDomainsRbacScroll.test.tsx`, `src/tests/tenantDropdownPopover.test.tsx`). |
| **`ERP-UX-065`..`086`** | Ventas B2B & Precios | Multi-tenant isolation (`cli-josase-*`, `HERR-TALADRO-750W`, `CEMENTO-ARGOS-50K`, `CONTRATISTA`, `entrega en obra`) across `#/ventas_b2b` & `#/precios` (`QuoteWizardStep1`, `Catálogo`, `Gestor de Precios`, `Mesa B2B POS` + modal inputs/options/placeholder, `Simulador Multicanal`) (`065`–`066`, `071`–`072`), 3 Catch Weight modes, direct numeric input, 3-decimal kg, integer COP subtotals (`47.500`), `und` vs weight (`073`–`075`, `077`), `0` / `501` / `500` oversell boundary validation against `stock neto 500 kg` (`stockReserved = 0`) (`076`), `tabular-nums` & zero `$$` (`078`), `ESPECIAL` tier, `Tarifa Especial` badge & Step 1 client-switch repricing across `RESTAURANTE` / `MAYORISTA` / `POS` / `ESPECIAL` (`081`–`083`), `createPortal` (`document.body`) & Dark Glass (`0` `.bg-white`) + `375x812` mobile (`086`). | `ConvertToPosModal` (`067`), `prefacturaService` demo seeds (`068`), `b2bCustomerPortalService` HORECA (`069`), `tenant-03 -> tenant-01` reverse switch (`070`), non-zero `stockReserved` deduction (`076`), `B2BItemConfiguratorModal` in Portal HORECA `#/portal_b2b` (`079`), `B2BQuotationService.convertirAPreventaPOS` (`080`), minimum-margin / zero-price block (`084`), HORECA catalog live sync (`085`), plus `lastClientPrices` & `promocion_activa` precedence (`src/tests/b2bPricingAndCatchWeight.test.ts`, `src/tests/tenantIsolationB2B.test.ts`, `src/tests/pricingMarginGuard.test.ts`). |
| **`ERP-UX-087`..`091`** | Bloqueos de Navegación (Dead Ends) | `position: sticky` Step 2 footer (`087`), `5,519`-SKU virtualization (`scrollHeight >= 300,000`, `<= 30` DOM cards, SKU scroll delta, `VIRT-SEA-5500` search `< 1500ms`, immediate Sidebar click) (`088`), Step 3 blocked Toast + `cursor-not-allowed` (`089`), `[Cancelar Pedido]` modal keep/confirm (`090`), unmount reset cleanup (`091`). | Virtual grid math & B2B dead-end state unit tests (`src/tests/b2bDeadEnds.test.tsx`, `src/tests/virtualGrid.test.tsx`). |
| **`ERP-UX-092`..`100`** | Compras en Muelle & HACCP | KPI `'Pendiente'` -> `'$...'` after liquidation (`092`), supplier `(NIT: ...)` select + `readOnly` (`093`), `FRESCO` `4.0°C`/`4.1°C` & `CONGELADO` `-18°C`/`0°C` + PIN override (`0000`/`1234`) + truck rejection (`094`), Step 2 transition & `scrollTop === 0` (`095`), Topbar `Compras & Logística` & `0` POS buttons (`096`), `[+ Nuevo Proveedor]` preserving `2.5°C` (`097`), Stepper progress bar (`0% -> 50% -> 100%`) & WCAG AA contrast `>= 4.5:1` (`098`), `hoy - 1` date (`099`), `'0,00 kg'` `tabular-nums` -> liquidated kg (`100`), `375x812` mobile. | Zod schema & atomic dock component unit tests (`src/tests/dockPurchasesReceiving.schema.test.ts`, `src/tests/dockPurchasesHaccp.test.ts`, `src/tests/purchasesReceivingView.test.tsx`, `src/tests/dockAtomicComponents.test.tsx`). |
| **`ERP-UX-101`..`105`** | Alistamiento & Despachos | Breadcrumb `Compras & Logística` (`101`), `0` POS buttons on logistics routes (`102`), `bg-slate-600` `0` badges even when active vs `bg-sky-500` & Sidebar `activeRoutesCount = 1` when `> 0` (`103`), `EmptyState` (`h3`, `p`, `opacity: 0.5`, `>= 44px` CTAs) across Alistamiento + 4 Despachos tabs (`104`), `App Conductor PWA` transparent outline vs solid `bg-sky-500` `+ Nueva Hoja de Ruta` (`105`), `375x812` mobile across Alistamiento + all 4 Despachos tabs. | Route metadata & component unit tests (`src/tests/appRoute.test.ts`, `src/tests/emptyState.test.tsx`, `src/tests/dispatchView.test.tsx`, `src/tests/alistamientoBodegaView.test.tsx`). |

