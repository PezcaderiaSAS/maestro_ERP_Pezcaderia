# TEST_INFRA — E2E Testing Infrastructure & Quality Gates

**Project**: Maestro Pezcadería ERP  
**Version**: 2.2.0 (Brownfield Enterprise)  
**Standard**: WCAG 2.2 AA+, Google Harness², Playwright 1.61.1, UX Ergonomics (Fitts, Hick, Doherty, Miller, Jakob)  
**Date**: 2026-10-29  

---

## 1. Testing Philosophy & Guiding Principles

1. **Opaque-Box & Requirement-Driven**: Tests are derived strictly from business requirements (`ORIGINAL_REQUEST.md`, `PROJECT.md`) and interaction contracts, rather than coupling to internal React component states.
2. **Deterministic Seed & Offline Autonomy**: Tests pre-inject deterministic database states via `localStorage` seeds (`pezcaderia_auth_session`, `erp_habeas_data_consent`, `pezcaderia_stock`, `pezcaderia_cajas`, `pezcaderia_turnos_caja`). They execute 100% offline without hitting live cloud APIs, preventing rate-limiting, flakiness, and credential leakage.
3. **Strict Console Error & Exception Gate**: Every page transition, click, and input interaction is monitored for `console.error` and `pageerror` events. Any unhandled rejection or React runtime warning immediately fails the test.
4. **Progressive Quality Tiers (Tiers 1–4)**: Tests progress from layout stability to UX ergonomics, then to complete multi-screen operational lifecycles, and finally to resilience under stress and Google Harness² invariant verification.

---

## 2. Progressive Quality Tiers Architecture

| Tier | Specification File | Focus Area | Success / Invariant Criteria | Target Screens |
|:---|:---|:---|:---|:---|
| **Tier 1** | `tests/e2e/tier1-visual-integrity.spec.ts` | Smoke Navigation & Layout Integrity | - 0 `console.error` and 0 `pageerror`<br>- Mobile (375x667): `scrollWidth <= clientWidth + 2`<br>- Desktop (1366x768): No horizontal clipping or blowout | 1. POS Táctil Mostrador<br>2. Caja Única Recaudo<br>3. Tablero Kanban<br>4. Clientes & Catálogo |
| **Tier 2** | `tests/e2e/tier2-ux-ergonomics.spec.ts` | Ergonomics & Cognitive Laws (UX Gates) | - **Ley de Fitts**: Touch targets >= 44x44px bounding box<br>- **Ley de Hick**: Payment methods & options chunked clearly<br>- **Ley de Doherty**: Search inputs update DOM in < 400ms<br>- **Ley de Miller**: Information density structured without cognitive overload | POS Táctil, PaymentPanel, CashFlowView, ClientsView, ProductTable |
| **Tier 3** | `tests/e2e/tier3-operational-lifecycle.spec.ts` | End-to-End Business Lifecycles | - **Flow A**: POS pre-sale issue -> queue registration (`pezca_pos_drafts_v1`)<br>- **Flow B**: Cashier lookup -> payment -> ticket emission<br>- **Flow C**: Shift reconciliation & arqueo with justification validation (RN-44)<br>- **Flow D**: Order Kanban state transitions | Multi-vendor POS, PendingOrdersDrawer, Cashier Drawer, OrderKanbanView |
| **Tier 4** | `tests/e2e/tier4-resilience.spec.ts` | Resilience, Chaos & Harness² Invariants | - **RN-01**: Negative stock sale prevention<br>- Rapid typing stress without unhandled rejections<br>- Google Harness² Propose-Probe-Compose invariant verification execution (`tools/harness2/run_harness2.py`) | POS Cart Engine, Catalog Search, Harness² Evaluator |

---

## 3. Feature Mapping to Test Artifacts

| Feature ID | Feature Name | Test Specification | Description & Verified Scenarios |
|:---|:---|:---|:---|
| **F26** | E2E Fixture & Auth Session | `tests/e2e/fixtures/testFixtures.ts` | Custom Playwright fixture injecting `pezcaderia_auth_session` and `erp_habeas_data_consent` into `localStorage`, collecting `console.error` and `pageerror` into an array assertion monitor. |
| **F27** | Tier 1 Visual & Smoke Integrity | `tests/e2e/tier1-visual-integrity.spec.ts` | Multi-screen smoke navigation verifying 0 console errors; viewport checks at 375x667 and 1366x768 verifying `scrollWidth <= clientWidth + 2`. |
| **F28** | Tier 2 UX Ergonomics Gate | `tests/e2e/tier2-ux-ergonomics.spec.ts` | Bounding box assertions (>=44x44px) on primary touch buttons (Fitts), payment method chunking (Hick), search debounce feedback <400ms (Doherty). |
| **F29** | Tier 3 Operational Lifecycles | `tests/e2e/tier3-operational-lifecycle.spec.ts` | Full operational loops: Seller parks order to queue -> Cashier loads and collects payment -> Shift closing requires justification on discrepancy -> Kanban tracks order progression. |
| **F30** | Tier 4 Resilience & Harness² | `tests/e2e/tier4-resilience.spec.ts` | Negative stock blocking (RN-01), rapid typing unhandled rejection immunity, and Google Harness² benchmark run verification. |

---

## 4. Test Infrastructure Components

### 4.1 Test Fixture (`tests/e2e/fixtures/testFixtures.ts`)
Provides custom `test` and `expect` with:
- `authenticatedPage`: Automates `addInitScript` to pre-seed `localStorage` before DOM initialization, preventing login redirection.
- `consoleErrorMonitor`: Captures runtime console errors and unhandled exceptions during the test lifecycle.
- Navigation helpers for POS, Caja, Kanban, Clientes, and Inventario.

### 4.2 Playwright Configuration (`playwright.config.ts`)
- **Test Directory**: `./tests/e2e`
- **Base URL**: `http://localhost:3000`
- **Timeout**: 60,000 ms
- **Headless**: Yes (`headless: true`)
- **Browser**: Chromium (`Desktop Chrome`)

### 4.3 Google Harness² Verification Bridge
- **Script**: `tools/harness2/run_harness2.py`
- **Execution Command**: `python tools/harness2/run_harness2.py --demo`
- **Bridge Command**: `python scripts/architecture/run_agency_sdd_bridge.py -a quality -p "..." --dry-run`

---

## 5. Execution Commands

```bash
# Execute entire E2E Tier Suite (Tiers 1-4)
npx playwright test tests/e2e/tier*.spec.ts

# Execute Tier 1 (Smoke & Visual Integrity)
npx playwright test tests/e2e/tier1-visual-integrity.spec.ts

# Execute Tier 2 (UX Ergonomics Gate)
npx playwright test tests/e2e/tier2-ux-ergonomics.spec.ts

# Execute Tier 3 (Operational Lifecycle)
npx playwright test tests/e2e/tier3-operational-lifecycle.spec.ts

# Execute Tier 4 (Resilience & Harness²)
npx playwright test tests/e2e/tier4-resilience.spec.ts

# Execute Google Harness² Demo Suite
python tools/harness2/run_harness2.py --demo
```

---

## 6. `SPEC-067` E2E Infrastructure (`ERP-UX-055` .. `ERP-UX-105`)

**Updated**: 2026-11-28  
**Coverage**: 21 Playwright E2E Tests across 4 specification files (`TASK-067-52` .. `TASK-067-55`) + Central Fixture Module

### 6.1 `SPEC-067` Fixture Module (`tests/e2e/fixtures/spec067Fixtures.ts`)
- **`bootAppWithSeed(page, options)`**: Pre-seeds `localStorage` deterministically via `addInitScript` guarded by `sessionStorage.__SPEC067_INIT_APPLIED__` (preserving in-session live mutations such as quick supplier creation, tenant switching, and order cancellation), sets target desktop (`1366x768`, `1280x720`) or mobile (`375x812`) viewport, navigates to `hashRoute`, and waits up to `75,000ms` for the SPA shell (`main, header, aside, #enterprise-sidebar, [data-testid="rbac-403-view"]`).
- **`consoleErrorMonitor` (Scoped Network/Console Gate)**: Captures `console.error`, `pageerror`, and any `http://localhost:3000` HTTP `>= 400` response (`page.on('response')`). Does **not** globally suppress `Failed to load resource`—ignores only known external/optional offline resources (`sentry`, `logrocket`, `favicon.ico`, `fonts.googleapis.com`, `fonts.gstatic.com`, `supabase.co`).
- **`buildLargeSeafoodCatalog(extraCount = 5500)`**: Generates `5,519` seafood SKUs (`19` `INITIAL_PRODUCTS` + `VIRT-SEA-0001..5500`) to test virtualized DOM windowing without truncation.
- **`assertNoHorizontalOverflow(page, tolerance = 2)`**: Enforces `scrollWidth <= clientWidth + tolerance` on desktop and mobile `375x812`.

### 6.2 `SPEC-067` Specification Files & Tiers 1–4 Mapping

| Task ID | Specification File | Tests | Tiers Covered | Verified Scope |
| :--- | :--- | :---: | :---: | :--- |
| **TASK-067-52** | `tests/e2e/spec067-sidebar-shell.spec.ts` | **8** | Tiers 1–4 | Expanded desktop (`w-64`), rail collapse (`w-16`), `Ctrl+B`, tooltip opacity `> 0.9` + `boundingBox()`, 6-domain exclusive accordion (`pl-5`, no truncation), `#0EA5E9` `4px` active border + translucent `rgba(...)` bg, `stroke-width="1.5"`, `1280x720` sticky footer + `navScroll` overflow, `cajero` RBAC 403 (`#/nomina`, `#/finanzas/nomina`, `#/ventas_b2b`, `#/compras_muelle`), `tenant-01 -> tenant-03` switch (`Ferretería Josase`, `0` `.lucide-sparkles`, no `GOD_MODE`), Topbar `Compras & Logística` / `Operaciones & WMS` breadcrumbs & `0` POS buttons on 6 logistics/WMS routes, full keyboard nav (`Tab`, `Space`, `ArrowDown`, `ArrowUp`, `Home`, `End`, `Enter`), and `375x812` mobile drawer + backdrop + `0` overflow. |
| **TASK-067-53** | `tests/e2e/spec067-b2b-deadends.spec.ts` | **6** | Tiers 1–4 | Multi-tenant isolation (`cli-josase-*` / `HERR-TALADRO-750W` / `CEMENTO-ARGOS-50K` / `CONTRATISTA` / `entrega en obra`) across `#/ventas_b2b` (Steps 1–2) AND `#/precios` (`QuoteWizardStep1` `<select><option>`, `Catálogo`, `Gestor de Precios`, `Mesa B2B POS (SPEC-040)` + modal inputs/options/placeholder, `Simulador Multicanal`), 3 Catch Weight modes (`47.500` COP subtotal verification), repricing across `RESTAURANTE` / `MAYORISTA` / `POS` / `ESPECIAL`, `position: sticky` footer, `createPortal` (`document.body` parent), Dark Glass (`0` `.bg-white`, `0` `$$`, `tabular-nums`), Step 3 blocked Toast + `cursor-not-allowed`, `5,519`-SKU virtualization (`scrollHeight >= 300,000`, `<= 30` DOM cards, SKU scroll delta, `VIRT-SEA-5500` search `< 1500ms`), `[Cancelar Pedido]` modal + unmount cleanup, `0` / `501` / `500` oversell boundary validation against `stock neto 500 kg` (`stockReserved = 0`; non-zero `stockReserved` deduction verified in Vitest `b2bPricingAndCatchWeight.test.ts`), and `375x812` mobile 3-step flow (`0` overflow). |
| **TASK-067-54** | `tests/e2e/spec067-muelle-haccp.spec.ts` | **4** | Tiers 1–4 | Initial KPIs (`Pendiente`, `0,00 kg` `tabular-nums`), clean Topbar (`Compras & Logística`, `0` POS buttons), `hoy - 1` local date, supplier `(NIT: ...)` select + `readOnly` input, Stepper progress bar (`0% -> 50% -> 100%`) & WCAG AA contrast (`>= 4.5:1`), exact HACCP boundaries (`FRESCO` `4.0°C` vs `4.1°C`, `CONGELADO` `-18°C` vs `0°C`), supervisor PIN override (`0000` rejected vs `1234` + motivo), truck rejection (`btn-haccp-reject-truck`), `[+ Nuevo Proveedor]` preserving `2.5°C`, Step 2 `scrollTop === 0`, Step 3 liquidation updating KPIs (`$...`, non-zero kg), and `375x812` mobile (`0` overflow). |
| **TASK-067-55** | `tests/e2e/spec067-alistamiento-despachos.spec.ts` | **3** | Tiers 1–4 | `Compras & Logística` breadcrumb, `0` POS buttons, `EmptyState` (`h3` title, `p` subtitle, `opacity: 0.5` icon, `>= 44px` CTAs) across Alistamiento and all 4 Despachos tabs, `bg-slate-600` neutral `0` badges (including when `Rutas en Curso` / `Rutas Liquidadas` are active at `0`), header button hierarchy (`>= 44px`, transparent outline `App Conductor PWA` vs solid `bg-sky-500` `+ Nueva Hoja de Ruta` without `bg-gradient-`), positive-data (`count > 0` with `bg-sky-500` active badge, hidden `EmptyState`, rendered order/manifest cards, Sidebar `activeRoutesCount = 1`), and `375x812` mobile (`0` overflow across Alistamiento and all 4 Despachos tabs). |

### 6.3 `SPEC-067` Execution Commands & Pre-Warming Guidance
- **Pre-warm Vite dev server (`localhost:3000`, `reuseExistingServer: true` in `playwright.config.ts`)** before running Playwright so cold ESM compilation (~439 modules + `src/index.css`) does not contend with parallel workers.
- **Pass explicit spec filenames** on Windows PowerShell (PowerShell does not expand `spec067-*.spec.ts` for Playwright's regex filter):

```powershell
# Type-check gate
npx tsc --noEmit

# Full SPEC-067 Playwright E2E suite (21 tests across 4 files)
npx playwright test spec067-sidebar-shell.spec.ts spec067-b2b-deadends.spec.ts spec067-muelle-haccp.spec.ts spec067-alistamiento-despachos.spec.ts --reporter=list
```

