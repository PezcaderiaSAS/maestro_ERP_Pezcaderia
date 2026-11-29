# Plan Técnico de Implementación — SPEC-067 (`ERP-UX-055` a `ERP-UX-105`)

## 1. Visión General Técnica (El "Cómo")
Este plan define la arquitectura de remediación en producción para los **51 tickets (`ERP-UX-055` a `ERP-UX-105`)** distribuidos en 4 milestones paralelos de implementación (**M2**, **M3**, **M4**, **M5**), un carril independiente de pruebas E2E (**E2E_TRACK**) y un hito de cierre (**M6**).

Principios de ingeniería aplicados:
- **Propiedad Disjunta de Archivos:** Cada milestone paralelo (`M2`, `M3`, `M4`, `M5`, `E2E_TRACK`) posee un conjunto estrictamente disjunto de archivos fuente y de pruebas, eliminando conflictos de fusión durante ejecución concurrente.
- **Contratos Puros & Tipado Estricto:** Toda lógica de negocio crítica (RBAC/menú, cálculo de precios B2B, Catch Weight, windowing virtualizado, evaluación térmica HACCP) se extrae en funciones puras testables sin dependencias de React ni librerías externas nuevas (`@tanstack/react-virtual` no se instala; se reutiliza windowing puro de filas fijas).
- **Cero Regresiones `SPEC-066`:** Se preservan `RouteDomain`, `src/tests/appRoute.test.ts`, `b2b-btn-continue-step2` disabled cuando carrito vacío (`b2bProductCatalogStep.test.tsx:181`), contratos `data-testid` existentes y la estética 60-30-10 Dark Glassmorphism V8 (`#0B1120` / `#111827` / `#0EA5E9`).

---

## 2. Mapa de Componentes y Contratos (`Mermaid.js`)

```mermaid
flowchart TD
    subgraph M2Shell["M2: App Shell, Rutas & Sidebar"]
        AppRoute["src/routes/AppRoute.ts (breadcrumbDomain + LOGISTICS_WMS_ROUTES)"]
        MenuSvc["src/services/menuService.ts (SSOT /api/menu + RBAC)"]
        AppRouter["src/routes/AppRouter.tsx (Guardia 403 universal)"]
        HashHook["src/routes/useHashRouting.ts (Multi-segmento)"]
        Sidebar["src/components/layout/EnterpriseSidebar.tsx (Acordeon + Sticky Footer)"]
        Topbar["src/components/layout/EnterpriseTopbar.tsx (Ocultar POS + Breadcrumb 168px)"]
        TenantPop["src/components/layout/TenantDropdownPopover.tsx (Redirect tenant)"]
        AppTsx["src/App.tsx (activeRoutesCount vivo)"]
    end

    subgraph M3B2B["M3: Ventas B2B & Bloqueos"]
        B2BView["src/views/b2b/B2BExternalSalesView.tsx (Stepper Toast + Cancel + Unmount)"]
        B2BCat["src/views/b2b/components/B2BProductCatalogStep.tsx (VirtualGrid + 3 Modos + Sticky)"]
        B2BSum["src/views/b2b/components/B2BCartSummaryStep.tsx (COP entero + tabular-nums)"]
        B2BPortalModal["src/views/b2b/portal/components/B2BItemConfiguratorModal.tsx"]
        B2BPricing["src/services/b2bPricingHelper.ts & b2bQuotationService.ts"]
        LocalDB["src/services/localDb.ts & prefacturaService.ts & useAuthStore.ts"]
        Quotes["src/views/quotations/B2BQuotationView.tsx & ConvertToPosModal.tsx & PricingView.tsx"]
    end

    subgraph M4Muelle["M4: Compras en Muelle"]
        PurchasesView["src/views/purchases/PurchasesReceivingView.tsx (Pendiente + tabular-nums + 0,00 kg)"]
        DockWizard["src/views/purchases/components/DockReceivingWizard.tsx (Stepper AA + hoy-1)"]
        Step1Cold["src/views/purchases/components/Step1FurgonCadenaFrio.tsx (Hard-Stop >4.0C + NIT readOnly)"]
        QuickSup["src/views/purchases/components/QuickSupplierModal.tsx (Sync store + Tipo)"]
        DockSchema["packages/validation-schemas/src/dockPurchasesReceiving.schema.ts"]
    end

    subgraph M5Log["M5: Alistamiento & Despachos"]
        EmptyUI["src/components/ui/EmptyState.tsx (SVG opacity-50 + CTAs)"]
        Alistamiento["src/views/inventory/AlistamientoBodegaView.tsx"]
        Dispatch["src/views/inventory/DispatchView.tsx (Badge 0 Slate 600 + Jerarquia Header)"]
        GovTab["src/views/inventory/components/DeliveryGovernanceTab.tsx"]
    end

    AppRoute --> MenuSvc
    MenuSvc --> Sidebar
    MenuSvc --> AppRouter
    AppRoute --> Topbar
    AppTsx --> Sidebar
    LocalDB --> B2BView
    LocalDB --> Quotes
    B2BPricing --> B2BCat
    B2BPricing --> B2BSum
    DockSchema --> Step1Cold
    EmptyUI --> Alistamiento
    EmptyUI --> Dispatch
    EmptyUI --> GovTab
```

---

## 3. Contratos TypeScript & Funciones Puras Clave

### 3.1 `src/routes/AppRoute.ts` & `src/services/menuService.ts` (M2)
```typescript
// Extensión no disruptiva en src/routes/AppRoute.ts (sin mutar enum RouteDomain)
export interface AppRouteMetadata {
  // ...campos existentes intactos...
  breadcrumbDomain?: string; // 'Compras & Logística' para DOCK_PURCHASES, SUPPLIERS, ORDER_PICKING, DISPATCHES, OTIF_DASHBOARD
}

export const LOGISTICS_WMS_ROUTES: readonly AppRouteId[] = [
  AppRouteId.INVENTORY,
  AppRouteId.WAREHOUSE_CONFIG,
  AppRouteId.KARDEX,
  AppRouteId.ORDER_PICKING,
  AppRouteId.DISPATCHES,
  AppRouteId.COLD_STORAGE_RENTAL,
  AppRouteId.DOCK_PURCHASES,
  AppRouteId.MEAT_CUTTING,
  AppRouteId.DRIVER_PORTAL,
  AppRouteId.OTIF_DASHBOARD,
  AppRouteId.SUPPLIERS,
] as const;

export function isLogisticsOrWmsRoute(routeId: ERPViewKey | string): boolean;
```

```typescript
// src/services/menuService.ts (SSOT /api/menu + RBAC granular)
export type EffectiveRole =
  | 'admin' | 'gerencia' | 'administrativo' | 'supervisor'
  | 'contador' | 'vendedor' | 'cajero' | 'bodeguero' | 'repartidor';

export interface MenuItemContract {
  id: AppRouteId;
  testId: string;
  label: string;          // Etiqueta simplificada (ERP-UX-063)
  iconKey: string;        // Mapeado a Lucide con strokeWidth={1.5}
  domainId: MenuDomainId; // 6 dominios canónicos
  allowedRoles: readonly EffectiveRole[];
  activeKeys?: readonly string[];
  badgeKey?: 'pendingPrepCount' | 'activeRoutesCount';
}

export interface MenuDomainContract {
  id: MenuDomainId;
  label: string;
  items: readonly MenuItemContract[];
}

export function resolveEffectiveRole(authRole?: string | null, fallbackRole?: string | null): EffectiveRole;
export function getAllowedMenu(role: EffectiveRole, tenantConfig: TenantConfig): MenuDomainContract[];
export function isRouteAuthorized(routeId: AppRouteId | string, role: EffectiveRole, tenantConfig: TenantConfig): boolean;
```
- **Precedencia de Rol (`ERP-UX-057`) y Ancho de Sidebar (`ERP-UX-055`):**
  - `EnterpriseSidebar` respeta su prop `userRole` cuando es provista explícitamente (preservando pruebas unitarias aisladas de `enterpriseSidebar*.test.tsx`). En el shell completo, `App.tsx` y `AppRouter.tsx` resuelven `resolveEffectiveRole(authUser?.rol, useAppStore.userRole)` usando `authUser?.rol` cuando hay sesión autenticada y cayendo a `useAppStore.userRole` cuando no hay sesión o en pruebas unitarias/E2E inicializadas con `useAppStore.setState({ userRole })`.
  - El ancho expandido del Sidebar en escritorio se fija en **`w-64` (`256px`)**, emparejado con `src/App.tsx:121` (`lg:pl-[284px]`).

### 3.2 `src/services/b2bPricingHelper.ts` & `useVirtualGrid` (M3)
```typescript
export interface B2BPriceResolution {
  precioUnitario: number;
  origen: 'PRECIO_PACTADO_CLIENTE' | 'PROMOCION_ACTIVA' | 'TARIFA_ESPECIAL' | 'TARIFA_MAYORISTA' | 'TARIFA_RESTAURANTE' | 'TARIFA_POS' | 'SIN_PRECIO';
  violaMargenMinimo: boolean;
  precioBloqueado: boolean; // true si precioUnitario <= 0
}

export function resolveB2BProductPrice(
  product: Producto,
  cliente: Cliente | null,
  lastClientPrices: Record<string, Record<string, number>>
): B2BPriceResolution;

export function calculateB2BLineSubtotal(params: {
  modalidadVenta: 'CATCH_WEIGHT_PIEZAS' | 'PESO_DIRECTO' | 'UNIDADES_FIJAS';
  cantidadSolicitada: number;
  pesoEstimadoKg: number;
  precioUnitario: number;
}): number; // Siempre Math.round(...) entero COP

export function getAvailableStockNeto(
  sku: string,
  stockMap: Record<string, Record<string, number>>,
  stockReserved: Record<string, number>
): number; // Math.max(0, stockFisico - reserved)
```
- **Virtualización Zero-Dep (`ERP-UX-088`):** Reutilizar `calculateVirtualGrid` (`src/hooks/useVirtualGrid.ts`) o helper dedicado de grid de 2 columnas con `rowHeight` fijo, `scrollTop`, `viewportHeight` y `overscan = 3`, garantizando `<= 24–30` tarjetas montadas simultáneamente en el DOM sin importar si el catálogo contiene `> 5.000` SKUs. Para evitar que JSDOM (`clientHeight === 0`) devuelva `virtualItems: []` (`useVirtualGrid.ts:50`), `B2BProductCatalogStep` DEBE inicializar su altura con un fallback no nulo `DEFAULT_CONTAINER_HEIGHT = 460` y actualizar desde `ResizeObserver` únicamente cuando `observedHeight > 0` (patrón idéntico a `src/components/clients/VirtualClientList.tsx:8, 49`), asegurando el renderizado de tarjetas en `b2bProductCatalogStep.test.tsx` y `b2bExternalSalesView.test.tsx`.
- **Retrocompatibilidad de `localDb.ts` (`ERP-UX-069`):** `src/services/localDb.ts` DEBE conservar al 100% las firmas y claves globales existentes de `load`/`save`/`remove` para todos los consumidores de M2, M4 y pruebas `SPEC-066` (`tier3_cross_features.test.tsx:104-106`), agregando exclusivamente helpers **opt-in** por tenant (`loadForTenant` / `saveForTenant` / `removeForTenant`) o filtrado por `tenantId` en los servicios B2B/HORECA.

### 3.3 Hard-Stop HACCP `evaluarSemaforoTermico` (M4)
```typescript
// packages/validation-schemas/src/dockPurchasesReceiving.schema.ts
export interface ThermalGateResult { // EvaluacionSemaforoResultado
  estado: 'OPTIMO' | 'PRECAUCION' | 'ALERTA_CRITICA';
  color: 'emerald' | 'amber' | 'rose';
  permitido: boolean;          // false si tipoConservacion === 'FRESCO' && temp > 4.0 (sin override)
  requiereOverride?: boolean;  // true si FRESCO && temp > 4.0
  mensaje: string;
}

export function evaluarSemaforoTermico(
  temperaturaC: number,
  tipoConservacion: 'FRESCO' | 'CONGELADO' | 'REFRIGERADO',
  supervisorOverrideCode?: string
): ThermalGateResult;
```
- Cuando `tipoConservacion === 'FRESCO'` y `temperaturaC > 4.0`:
  - `estado = 'ALERTA_CRITICA'`, `color = 'rose'`, `permitido = false`, `requiereOverride = true` (bloque rojo HACCP).
  - Solo se habilita avance a Step 2 si se registra rechazo documentado o un código válido de anulación de supervisor (`supervisorOverrideCode`), auditado en el registro de recepción.
  - M4 actualiza intencionalmente las aserciones previas `4.1..7.0°C` (`PRECAUCION`) en `src/tests/dockPurchasesReceiving.schema.test.ts` y `src/tests/dockAtomicComponents.test.tsx` (ver `clarify.md` §7).

### 3.4 `src/components/ui/EmptyState.tsx` (M5)
```typescript
export interface EmptyStateAction {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
  testId?: string;
}

export interface EmptyStateProps {
  icon: LucideIcon | React.ReactNode;
  title: string;
  subtitle?: string;
  primaryAction?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  testId?: string;
  className?: string;
}
```

---

## 4. Propiedad Disjunta de Archivos (Paralelismo Seguro M2–M5 + E2E)

| Milestone | Archivos Fuente de Propiedad Exclusiva | Archivos de Pruebas Exclusivos |
| :--- | :--- | :--- |
| **M2** (`055..064`, `096`, `101`, `102`) | `src/routes/AppRoute.ts`, `src/routes/AppRouter.tsx`, `src/routes/useHashRouting.ts`, `src/services/menuService.ts` *(nuevo)*, `src/store/useAppStore.ts`, `src/components/layout/EnterpriseSidebar.tsx`, `src/components/layout/EnterpriseTopbar.tsx`, `src/components/layout/TenantDropdownPopover.tsx`, `src/index.css`, `src/App.tsx`, `src/services/deliveryRouteService.ts` | `src/tests/appRoute.test.ts`, `src/tests/menuService.test.ts`, `src/tests/enterpriseSidebar*.test.tsx`, `src/tests/sidebarSixDomainsRbacScroll.test.tsx`, `src/tests/primaryColorActiveNeutralItems.test.tsx`, `src/tests/topbar*.test.tsx` |
| **M3** (`065..091`) | `src/types/erp.types.ts`, `src/services/localDb.ts`, `src/services/prefacturaService.ts`, `src/services/ferreteriaJosaseService.ts`, `src/store/useAuthStore.ts`, `src/services/b2bPricingHelper.ts` *(nuevo)*, `src/services/b2bQuotationService.ts`, `src/services/b2bCustomerPortalService.ts`, `src/services/differentialPricingService.ts`, `src/hooks/useVirtualGrid.ts`, `src/hooks/pricing/useQuoteDraft.ts`, `src/views/b2b/**`, `src/views/quotations/**`, `src/views/PricingView.tsx`, `src/views/pricing/components/ProductLineModal.tsx` | `src/tests/b2b*.test.ts*`, `src/tests/tenantIsolationB2B.test.ts`, `src/tests/b2bDeadEnds.test.tsx`, `src/tests/pricing*.test.ts*`, `src/tests/orphanModulesDarkThemeV8.test.tsx` |
| **M4** (`092..095`, `097..100`) | `packages/validation-schemas/src/dockPurchasesReceiving.schema.ts`, `src/services/dockPurchasesReceivingService.ts`, `src/views/purchases/**` *(incluye `PurchasesReceivingView.tsx`, `DockReceivingWizard.tsx`, `Step1FurgonCadenaFrio.tsx`, `QuickSupplierModal.tsx`)* | `src/tests/purchasesReceiving*.test.tsx`, `src/tests/dockPurchasesHaccp.test.ts`, `src/tests/dockPurchasesReceiving.schema.test.ts`, `src/tests/dockAtomicComponents.test.tsx` |
| **M5** (`103..105`) | `src/components/ui/EmptyState.tsx` *(nuevo)*, `src/views/inventory/AlistamientoBodegaView.tsx`, `src/views/inventory/DispatchView.tsx`, `src/views/inventory/components/DeliveryGovernanceTab.tsx` | `src/tests/emptyState.test.tsx`, `src/tests/dispatchView.test.tsx`, `src/tests/alistamientoBodegaView.test.tsx` |
| **E2E_TRACK** | *(Cero ediciones a `src/`)* | `tests/e2e/spec067-*.spec.ts` *(nuevo)* + `TEST_INFRA.md` / `TEST_READY.md` |

> **Verificación de Cero Solapamiento:** Ningún archivo de `src/` ni de `tests/` aparece en más de una fila. `InventoryView.tsx` (legacy `BucaramangaReceivingWizard`) no es editado por ningún milestone.

---

## 5. Registro de Ejecución Genuina `/swarm` (Agency Swarm)

> **Nota Operativa de Modelo:** La invocación inicial con `-m gemini-2.5-flash-lite` retornó HTTP 404 del endpoint de Google AI Studio (`"This model models/gemini-2.5-flash-lite is no longer available to new users"`). Se consultó el catálogo activo de la API (`gemini-2.5-flash` configurado en `tools/agency-swarm/.env`) y se ejecutaron exitosamente los 3 agentes especialistas con `-m gemini-2.5-flash`:

### 5.1 Comando & Salida `-a architect` (`SoftwareArchitect`)
- **Comando:**
  `tools/agency-swarm/.venv/Scripts/python.exe -u tools/agency-swarm/run_cli.py -m gemini-2.5-flash -a architect -p "Responde directamente sin delegar a otros agentes. Valida arquitectura M2-M5 + E2E para SPEC-067 (ERP-UX-055..105)..."`
- **Estado:** `exit code 0`
- **Hallazgos & Recomendaciones Clave:**
  - Centralizar `LOGISTICS_WMS_ROUTES` como arreglo inmutable y validar `AppRouteMetadata.breadcrumbDomain = 'Compras & Logística'` preservando `RouteDomain` y `appRoute.test.ts`.
  - Establecer `menuService.ts` como SSOT para menú y `isRouteAuthorized()` determinista; alinear estrictamente la guardia 403 de `AppRouter` con `EnterpriseSidebar` para evitar bypass por URL directa o falsos bloqueos.
  - Implementar acordeón de 6 dominios (1 abierto por defecto) usando `hidden`/`aria-hidden` para accesibilidad y rendimiento sin romper queries de pruebas, cuidando el layout de `sticky footer mt-auto`.
  - Mantener propiedad disjunta estricta entre M2, M3, M4, M5 y E2E_TRACK y tipado TypeScript estricto en contratos de rutas/permisos.

### 5.2 Comando & Salida `-a data` (`DataEngineer`)
- **Comando:**
  `tools/agency-swarm/.venv/Scripts/python.exe -u tools/agency-swarm/run_cli.py -m gemini-2.5-flash -a data -p "Responde directamente sin delegar a otros agentes. Valida arquitectura de datos y reglas de negocio para SPEC-067..."`
- **Estado:** `exit code 0`
- **Hallazgos & Recomendaciones Clave:**
  - *Aislamiento Multi-Tenant:* Complementar `namespacing` por `tenantId` en `localDb` y limpieza de stores al `switchTenant` con erradicación total de semillas Josase y políticas RLS estrictas por `tenant_id` en Supabase.
  - *Catch Weight & Stock:* Manejar precisión decimal (`NUMERIC(10,3)` / 3 decimales en UI) para `CATCH_WEIGHT_PIEZAS`, `PESO_DIRECTO` y `UNIDADES_FIJAS`, descontar `cantidad_reservada` (`stockReserved`) en disponibilidad y unificar redondeo COP entero por línea.
  - *Precios & HACCP:* Validar siempre `precio > 0` y margen mínimo (`differentialPricingService`), recalcular al cambiar de cliente usando `lastClientPrices` + promociones + tier `ESPECIAL`, y aplicar Hard-Stop HACCP (`> 4.0°C` en `FRESCO`) con registro de auditoría de `supervisor_id` y `motivo_override` para no depender únicamente de validación visual.

### 5.3 Comando & Salida `-a ui` (`UIReviewer`)
- **Comando:**
  `tools/agency-swarm/.venv/Scripts/python.exe -u tools/agency-swarm/run_cli.py -m gemini-2.5-flash -a ui -p "Responde directamente sin delegar a otros agentes. Valida UX/UI (Dark Glassmorphism V8 60-30-10 #0B1120/#111827/#0EA5E9 y WCAG AA) para SPEC-067..."`
- **Estado:** `exit code 0`
- **Hallazgos & Recomendaciones Clave:**
  - *Dark Glassmorphism V8 (`086`):* Unificar los pasos B2B con superficies oscuras translúcidas (`#111827`, `border-white/10`) y portalizar el modal Catch Weight (`createPortal` con backdrop `bg-black/70`).
  - *Grid Virtualizado (`088`):* Usar filas de altura fija + ventana de scroll (cuidando `startIndex`/`endIndex` para evitar flickering) manteniendo el hilo principal libre con >5.000 SKUs.
  - *Flujo B2B (`087`, `089`, `090`):* Sticky footer con acento `#0EA5E9`, `cursor-not-allowed` + `opacity-50` + Toast explicativo en Stepper bloqueado, y `[ Cancelar Pedido ]` con estilo destructivo outline + modal de confirmación.
  - *Muelle & Despachos (`098`, `100`, `103`–`105`):* Contraste AA en Stepper inactivo vs acento `#0EA5E9` activo, `tabular-nums` obligatorio en KPIs, `EmptyState` reutilizable con icono atenuado + CTA prominente, badges en `0` en gris neutro (`bg-slate-600`/`slate-700` con texto legible `text-slate-200`), y `[+ Nueva Hoja de Ruta]` sólido `#0EA5E9` frente a `[App Conductor PWA]` `outline` + icono de teléfono.

---

## 6. Estrategia de Pruebas (TDD) & Quality Gates

1. **M2 Unit/Integration (`Vitest`):**
   - `menuService.test.ts`: verifica filtrado RBAC por los 8 roles granulares (`cajero` conserva `caja`/`cartera` y no ve `nomina`/`ventas_b2b`), acordeón excluyente, `isRouteAuthorized` 403 en 28 rutas y `getRouteBreadcrumbs` `'Compras & Logística'`.
   - `enterpriseSidebar*.test.tsx` & `topbar*.test.tsx`: verifica `sidebarOpen: true` en `>= 1024px`, acordeón `hidden`, `strokeWidth={1.5}`, `nav-superadmin` en footer, ocultamiento de `Kanban Caja` / `Facturar POS` en `LOGISTICS_WMS_ROUTES` y `activeRoutesCount` dinámico.
2. **M3 Unit/Integration (`Vitest`):**
   - `tenantIsolationB2B.test.ts`: verifica cero fugas Josase en `B2BQuotationView`, `ConvertToPosModal`, `prefacturaService`, `localDb` y `switchTenant`.
   - `b2bPricingAndCatchWeight.test.ts`: verifica las 3 modalidades (`CATCH_WEIGHT_PIEZAS`, `PESO_DIRECTO`, `UNIDADES_FIJAS`), `stockReserved`, `lastClientPrices`, `ESPECIAL`, margen mínimo y recalculo al cambiar cliente.
   - `b2bDeadEnds.test.tsx`: verifica Sticky Footer, virtualización con 5.500 SKUs (`<= 30` nodos DOM), Toast en Stepper `3. Resumen`, modal `[ Cancelar Pedido ]` y cleanup al desmontar.
3. **M4 Unit/Integration (`Vitest`):**
   - `dockPurchasesHaccp.test.ts` & `purchasesReceivingView.test.tsx`: verifica `'Pendiente'` en `TOTAL COMPRAS`, `Nombre_Proveedor (NIT)` + `<input readOnly />`, Hard-Stop `FRESCO > 4.0°C`, scroll top Paso 2, autoselección síncrona de `+ Nuevo Proveedor` preservando temperatura, Stepper AA, `fechaFaena = hoy - 1`, y `0,00 kg` con `tabular-nums`.
4. **M5 Unit/Integration (`Vitest`):**
   - `emptyState.test.tsx`, `alistamientoBodegaView.test.tsx`, `dispatchView.test.tsx`: verifica `EmptyState` reutilizable en las 5 vistas/pestañas vacías, badge `0` en `bg-slate-600`, y jerarquía `[App Conductor PWA]` outline + `<Smartphone />` vs `[+ Nueva Hoja de Ruta]` sólido `#0EA5E9`.
5. **E2E_TRACK (`Playwright`):**
   - `tests/e2e/spec067-sidebar-shell.spec.ts`, `spec067-b2b-deadends.spec.ts`, `spec067-muelle-haccp.spec.ts`, `spec067-alistamiento-despachos.spec.ts` cubriendo Tiers 1–4.
6. **Gate Final M6:** `npx tsc --noEmit` (0 errores), 100% Vitest (`SPEC-066` + `SPEC-067`), 100% Playwright, y Chrome DevTools MCP (`1366×768` y `375×812`, `0` errores JS).
