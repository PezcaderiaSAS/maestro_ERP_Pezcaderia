# Clarificaciones Técnicas & Resolución de Ambigüedades — SPEC-067

Este documento resuelve todas las brechas documentales, discrepancias de prioridad y restricciones de compatibilidad de pruebas detectadas entre los archivos fuente (`CSV`, `XLSX`, `PDF`), `SPEC-066` y el codebase vivo antes de generar código.

---

## 1. Desglose 1:1 de `Ventas B2B` (`ERP-UX-065` a `ERP-UX-086` — 22 Tickets)

- **Ambigüedad Detectada:** En `Master_Backlog_La_Pezcaderia_ERP_Final.xlsx` y `Jira_Import_Master_ERP_Final.csv`, los 22 tickets `ERP-UX-065`..`086` aparecen con texto consolidado placeholder (`Ref: Ticket 65..86`, `4h` cada uno), sin CSV/PDF granular propio.
- **Resolución Autoritativa:** El *Informe Final de Cierre de Auditoría* (`pág. 1`) fija el alcance exacto del módulo: **«Corrección de fuga de datos de Ferretería, implementación de Catch Weight para pescadería y cruce con listas de precio»**. La auditoría de código (Explorer 2) sobre `src/views/b2b/*`, `src/views/quotations/*`, `src/views/PricingView.tsx`, `src/services/prefacturaService.ts`, `src/services/localDb.ts`, `src/services/b2bCustomerPortalService.ts`, `src/services/b2bQuotationService.ts`, `src/services/differentialPricingService.ts` y `src/store/useAuthStore.ts` determinó exactamente **22 defectos verificados**, mapeados 1:1 a los 15 P0 y 7 P2 del Master Backlog:

| Ticket | Prio (Master) | Sub-Dominio | Archivo & Línea Verificada | Criterio de Aceptación Específico |
| :--- | :--- | :--- | :--- | :--- |
| `ERP-UX-065` | P0 | Fuga Ferretería | `src/views/quotations/B2BQuotationView.tsx:55-97` | Eliminar literales `cli-constructora-oriente`, `cli-ferreteria-el-martillo`, `HERR-TALADRO-750W`, `ABRA-DISCO-45`; usar catálogo y cliente iniciales acordes a `getTenantConfig(activeTenant?.id)`. |
| `ERP-UX-066` | P2 | Fuga Ferretería | `src/views/quotations/B2BQuotationView.tsx:488-492, 518` | Reemplazar etiquetas `CONTRATISTA` / `entrega en obra` por segmentos B2B de pescadería (`RESTAURANTE`, `MAYORISTA`, `POS`, `ESPECIAL`) cuando `vertical === 'seafood'`. |
| `ERP-UX-067` | P0 | Fuga Ferretería | `src/views/quotations/ConvertToPosModal.tsx:202-204, 230` | Reemplazar `Bodega Central Ferretería`, `Patio de Materiales Pesados`, `Almacén Auxiliar de Tornillería` y `CONTRATISTA` por `useWarehouseStore.bodegas` (o fallbacks de cuarto frío). |
| `ERP-UX-068` | P0 | Fuga Ferretería | `src/services/prefacturaService.ts:55-156` | Aislar `asegurarPreventasSemillaDemo(tenantId)` por vertical: en tenants pesqueros nunca sembrar `PARARRAYO`, `CEMENTO GRIS ARGOS` ni `TUBO SANITARIO PVC`. |
| `ERP-UX-069` | P2 | Fuga Ferretería | `src/services/localDb.ts:4-71`, `b2bCustomerPortalService.ts:214` | Preservar firmas globales `load`/`save`/`remove` 100% retrocompatibles en `localDb.ts` para M2/M4 y `SPEC-066` (`tier3_cross_features.test.tsx:104-106`), agregando helpers **opt-in** por tenant (`loadForTenant`/`saveForTenant`/`removeForTenant`) o filtrado por `tenantId` en servicios B2B/HORECA para impedir fugas Josase. |
| `ERP-UX-070` | P0 | Fuga Ferretería | `src/store/useAuthStore.ts:639-649`, `ferreteriaJosaseService.ts:187-208` | Al salir de `tenant-03` hacia **cualquier** tenant pesquero (no solo `tenant-01`), limpiar y restaurar catálogo/clientes/stock pesqueros sin SKUs residuales de ferretería. |
| `ERP-UX-071` | P0 | Fuga Ferretería | `src/views/b2b/B2BExternalSalesView.tsx`, `B2BProductCatalogStep.tsx:138-167` | Filtrar catálogo, chips de categoría y clientes en `B2BExternalSalesView` por `tenantId` / vertical activo. |
| `ERP-UX-072` | P2 | Fuga Ferretería | `src/views/PricingView.tsx:565`, `B2BQuotationView.tsx` | Subpestaña `Mesa B2B POS` debe leer `activeTenant` y no autogenerar cotizaciones demo de ferretería al montar para La Pezcadería. |
| `ERP-UX-073` | P0 | Catch Weight | `src/views/b2b/components/B2BProductCatalogStep.tsx:170-199, 369-523` | Exponer las 3 modalidades de `LineaVentaExternaInput`: `CATCH_WEIGHT_PIEZAS`, `PESO_DIRECTO` (kg decimales) y `UNIDADES_FIJAS` (`unidadMedida === 'und'`). |
| `ERP-UX-074` | P0 | Catch Weight | `src/views/b2b/components/B2BProductCatalogStep.tsx:410-422` | Permitir entrada numérica directa (además de `+/-`) en kg/piezas con validación `> 0` y tope de stock disponible. |
| `ERP-UX-075` | P2 | Catch Weight | `src/views/b2b/components/B2BProductCatalogStep.tsx:43-49, 430-452` | Soportar rangos de calibre configurables por producto y previsualización de peso nominal (`piezas * promedioGramos / 1000`) a 3 decimales. |
| `ERP-UX-076` | P0 | Catch Weight | `src/views/b2b/components/B2BProductCatalogStep.tsx:85-87` | Calcular stock disponible como `Math.max(0, stockFisico - stockReserved)` leyendo `useInventoryStore.stockReserved` y bloqueando sobreventa. |
| `ERP-UX-077` | P0 | Catch Weight | `src/views/b2b/components/B2BCartSummaryStep.tsx:74-78, 139-140, 163` | Alinear cálculo con `B2BCommercialOrderService.ts:223-243`: `Math.round(pesoEstimado * precio)` o `Math.round(cantidad * precio)` para `UNIDADES_FIJAS`, diferenciando etiqueta `und` vs `~ kg nominales`. |
| `ERP-UX-078` | P2 | Catch Weight | `src/views/b2b/components/B2BCartSummaryStep.tsx:306-307` | Corregir `$$` en alerta de cupo de crédito (porque `formatCOP` ya incluye `$`) y aplicar `tabular-nums` en pesos y totales COP. |
| `ERP-UX-079` | P0 | Catch Weight | `src/views/b2b/portal/components/B2BItemConfiguratorModal.tsx:241-246`, `b2bCustomerPortalService.ts:320-322` | Permitir decimales (`step="0.1"`, `parseFloat`) en `KILOGRAMOS_ESTIMADOS` y tomar peso nominal por pieza desde metadatos del SKU en vez de `0.45` fijo. |
| `ERP-UX-080` | P0 | Catch Weight | `src/services/b2bQuotationService.ts:66-87, 236-243` | Propagar `modalidadVenta`, `pesoEstimado` y calibre al convertir cotización a preventa POS y persistir en `localDb` por `tenantId`. |
| `ERP-UX-081` | P2 | Listas de Precio | `src/views/b2b/components/B2BProductCatalogStep.tsx:77-82`, `src/types/erp.types.ts:27` | Soportar tarifa `'ESPECIAL'` en `Cliente['tipoPrecio']` y resolución de precios en catálogo B2B. |
| `ERP-UX-082` | P0 | Listas de Precio | `src/views/b2b/components/B2BProductCatalogStep.tsx:77-82`, `useClientStore.ts:15` | Cruzar `useClientStore.lastClientPrices`, `promocion_activa` y lista por tier, mostrando insignia de origen (`Tarifa Mayorista`, `Tarifa Restaurante`, `Precio Pactado Cliente`, `Promoción`). |
| `ERP-UX-083` | P0 | Listas de Precio | `src/views/b2b/B2BExternalSalesView.tsx:280`, `B2BClientSelectorStep.tsx:247` | Tipar `onSelectCliente: (cliente: Cliente \| null) => void` (eliminando `null as any`) y recalcular `precioPactado` de `cartItems` al cambiar de cliente en Paso 1. |
| `ERP-UX-084` | P2 | Listas de Precio | `src/services/differentialPricingService.ts:37-120`, `src/views/pricing/components/ProductLineModal.tsx:242-249` | Bloquear líneas con `precio <= 0` y validar margen mínimo (`violaMargenMinimo` / alerta o PIN supervisor) en B2B y `PricingView`. |
| `ERP-UX-085` | P0 | Listas de Precio | `src/services/b2bCustomerPortalService.ts:254-271` | Cruzar catálogo del Portal HORECA contra `useInventoryStore.products` vivos en lugar de `DEFAULT_PRODUCTS_CATALOG` estático. |
| `ERP-UX-086` | P0 | UI / Portal B2B | `src/views/b2b/components/{B2BClientSelectorStep,B2BProductCatalogStep,B2BCartSummaryStep}.tsx` | Reemplazar tarjetas `bg-white` dentro del shell `#070A10` por Dark Glassmorphism V8 60-30-10 (`#0B1120`/`#111827`/`#0EA5E9`) preservando `data-testid`s, y portalizar el modal de Catch Weight vía `createPortal(..., document.body)`. |

---

## 2. Resolución de Discrepancias de Prioridad y Esfuerzo (Regla Unión Estricta P0)

Cuando el CSV/PDF específico de módulo difiere de `Master_Backlog_La_Pezcaderia_ERP_Final.xlsx` / `Jira_Import_Master_ERP_Final.csv`, se adopta la **prioridad máxima (Unión Estricta de P0s)**: todo ticket marcado `P0` en *cualquiera* de las dos fuentes es **P0 Bloqueante de Go-Live**; análogamente `P1` prevalece sobre `P2`.

| Ticket(s) | Módulo | Prio Módulo/PDF | Prio Master XLSX/CSV | Prio Final (`SPEC-067`) | Horas (Módulo / Master) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `ERP-UX-055`, `056` | Sidebar | P0 | P1 | **P0** | `6h, 10h` / `2h, 2h` |
| `ERP-UX-057` | Sidebar | P0 | P2 | **P0** | `12h` / `2h` |
| `ERP-UX-058`, `059`, `061` | Sidebar | P1 | P1 | **P1** | `6h, 4h, 4h` / `2h, 2h, 2h` |
| `ERP-UX-060` | Sidebar | P1 | P2 | **P1** | `5h` / `2h` |
| `ERP-UX-062`, `064` | Sidebar | P2 | P1 | **P1** | `3h, 4h` / `2h, 2h` |
| `ERP-UX-063` | Sidebar | P2 | P2 | **P2** | `2h` / `2h` |
| `ERP-UX-065..086` | Ventas B2B | N/A | 15 P0 + 7 P2 | **15 P0 + 7 P2** | N/A / `88h` (`4h` c/u) |
| `ERP-UX-087` | Dead Ends | P0 | P2 | **P0** | `5h` / `4h` |
| `ERP-UX-088`, `089` | Dead Ends | P0 | P0 | **P0** | `12h, 4h` / `4h, 4h` |
| `ERP-UX-090` | Dead Ends | P1 | P2 | **P1** | `4h` / `4h` |
| `ERP-UX-091` | Dead Ends | P1 | P0 | **P0** | `6h` / `4h` |
| `ERP-UX-092`, `094`, `095` | Compras Muelle | P0 | P0 | **P0** | `3h, 8h, 4h` / `4h, 4h, 4h` |
| `ERP-UX-093` | Compras Muelle | P0 | P2 | **P0** | `4h` / `4h` |
| `ERP-UX-096` | Compras Muelle | P1 | P2 | **P1** | `3h` / `4h` |
| `ERP-UX-097`, `098` | Compras Muelle | P1 | P0 | **P0** | `6h, 3h` / `4h, 4h` |
| `ERP-UX-099` | Compras Muelle | P2 | P2 | **P2** | `2h` / `4h` |
| `ERP-UX-100` | Compras Muelle | P2 | P0 | **P0** | `2h` / `4h` |
| `ERP-UX-101`, `102` | Alistamiento & Desp. | P1 | P1 | **P1** | `2h, 2h` / `2h, 2h` |
| `ERP-UX-103`, `104`, `105` | Alistamiento & Desp. | P2 | P2 | **P2** | `2h, 4h, 2h` / `2h, 4h, 2h` |
| **TOTAL (51 Tickets)** | **5 Módulos** | — | — | **29 P0 · 10 P1 · 12 P2** | **222h (Mód.) / 176h (Master)** |

---

## 3. Delta Exacto `SPEC-066` vs `ERP-UX-055..064` & Compatibilidad de Tests

1. **Acordeón 1-abierto (`ERP-UX-056`) vs `sidebarSixDomainsRbacScroll.test.tsx`, `enterpriseSidebarRbac.test.tsx` y `enterpriseSidebarUx.test.tsx:56`:**
   - *Problema:* `enterpriseSidebarRbac.test.tsx:15-90` consulta simultáneamente `getByTestId('nav-pos')`, `nav-inventario`, `nav-caja`, `nav-contabilidad`, `nav-rrhh`, `nav-superadmin` sin hacer clic en acordeones; `sidebarSixDomainsRbacScroll.test.tsx:66` cuenta los botones visibles dentro de `[data-testid^="sidebar-domain-"]` via `within(section).getAllByRole('button')` exigiendo `<= 7`; y `src/tests/enterpriseSidebarUx.test.tsx:56` renderiza con `currentView="pos"` y ejecuta `screen.getAllByRole('button', { name: /Punto de Venta|Ventas B2B|Cotizaciones|Directorio/ })` esperando `4` botones (2 en `ventas_caja` + 2 en `clientes_crm`).
   - *Resolución:* Renderizar el panel de ítems de cada dominio con el atributo HTML `hidden={!isExpanded}` (y `aria-hidden={!isExpanded}`). Al aplicar `display: none` vía `hidden`: (a) `getByTestId(...)` sigue encontrando los nodos RBAC permitidos para no romper `enterpriseSidebarRbac.test.tsx`, (b) `getAllByRole('button')` excluye nodos ocultos del árbol de accesibilidad manteniendo el conteo visible `<= 7` (solo la cabecera del acordeón en dominios cerrados y hasta 5 botones en el abierto), y (c) visualmente solo 1 dominio está expandido a la vez. **Importante (`TASK-067-02`):** Como `hidden={!isExpanded}` excluye los botones de `clientes_crm` de `getAllByRole('button')` cuando `currentView="pos"`, `TASK-067-02` debe actualizar intencionalmente `src/tests/enterpriseSidebarUx.test.tsx:56` (propiedad exclusiva de M2 en `plan.md` §4) para expandir `clientes_crm`, consultar con `{ hidden: true }`, o verificar los conteos visibles por dominio al alternar el acordeón.
2. **Sticky Footer (`ERP-UX-061`) y `nav-superadmin` (`enterpriseSidebar.test.tsx:246`):**
   - *Resolución:* Mover `Configuración & Roles` (`data-testid="nav-superadmin"`, visible para roles administrativos, o enlace a preferencias para roles operativos) desde `control_sistema` hacia `sidebar-footer` (`mt-auto shrink-0`). `control_sistema` conserva `Panel de Control` (`>= 1` botón, compatible con `sidebarSixDomainsRbacScroll.test.tsx:67`), y `nav-superadmin` conserva su `testId` y texto `"Configuración & Roles"` + `"ADMIN"` en el footer (compatible con `enterpriseSidebar.test.tsx:246`). Asimismo se añade el bloque compacto de usuario activo (`currentUser.nombre`, `currentUser.rol`) junto a `#sidebar-btn-logout` (`TASK-066-31` había retirado el header estático falso `"Yu"`, aquí se usa `currentUser` dinámico en el footer).
3. **Preservación de Roles Granulares (`ERP-UX-057`):**
   - *Resolución:* Sin romper `useAppStore.userRole` (`UserRole` de 4 valores) para consumidores existentes, `src/services/menuService.ts` recibe `effectiveRole = currentUser?.rol ?? userRole` (soportando `RoleRbac` completo: `'cajero' | 'bodeguero' | 'vendedor' | 'supervisor' | 'contador' | 'administrativo' | 'gerencia' | 'admin'`) desde `src/App.tsx` y `src/routes/AppRouter.tsx`, eliminando el colapso de `cajero` -> `vendedor` en decisiones de menú y guardia `403`.
4. **Etiquetas Simplificadas (`ERP-UX-063`) vs `b2bExternalSalesService.test.ts:78`:**
   - *Resolución:* Actualizar las etiquetas visibles en `menuService.ts` / `EnterpriseSidebar.tsx` (`Preventas (Kanban)`, `Portal HORECA`, `Ventas B2B`) preservando `AppRoute.ts` `B2B_EXTERNAL_SALES.title === 'Ventas B2B Bodega Principal'` (o actualizando ambos si `b2bExternalSalesService.test.ts` se mantiene intacto—dejar `AppRoute.ts` `title` intacto evita romper `b2bExternalSalesService.test.ts:78` y el Sidebar consume `shortLabel`).

---

## 4. Contrato `AppRoute` + `EnterpriseTopbar` (`ERP-UX-096`, `101`, `102`)

1. **`AppRoute.ts` & `src/tests/appRoute.test.ts`:**
   - *Resolución:* No alterar los 4 valores de `enum RouteDomain` ni sus arrays `COMMERCIAL_ROUTES`, `WMS_ROUTES`, `FINANCIAL_ROUTES`, `ADMIN_ROUTES` (lo cual mantiene intactas las aserciones de `src/tests/appRoute.test.ts:32, 60-85, 160, 164`).
   - En su lugar, agregar `breadcrumbDomain?: string` a `AppRouteMetadata` con valor `'Compras & Logística'` para `DOCK_PURCHASES`, `SUPPLIERS`, `ORDER_PICKING`, `DISPATCHES` y `OTIF_DASHBOARD`, y hacer que `getRouteBreadcrumbs(routeId)` devuelva `meta.breadcrumbDomain ?? meta.domain` (con nueva prueba en `appRoute.test.ts` para las 5 rutas de `Compras & Logística`).
2. **Ocultamiento de POS en Logística/WMS (`ERP-UX-096`, `102`):**
   - Exportar `LOGISTICS_WMS_ROUTES` (`INVENTORY`, `WAREHOUSE_CONFIG`, `KARDEX`, `ORDER_PICKING`, `DISPATCHES`, `COLD_STORAGE_RENTAL`, `DOCK_PURCHASES`, `MEAT_CUTTING`, `DRIVER_PORTAL`, `OTIF_DASHBOARD`, `SUPPLIERS`) y `isLogisticsOrWmsRoute(routeId)`.
   - `EnterpriseTopbar.tsx` omite `#topbar-btn-comandas-kanban` y `#topbar-btn-facturar-pos` cuando `isLogisticsOrWmsRoute(currentView)` sea `true`, y amplía `topbar-breadcrumb-domain` de `max-w-[84px]` a `max-w-[168px] 2xl:max-w-none` para no cortar `'Compras & Logística'` a `1280px–1366px`.

---

## 5. Virtualización Sin Dependencias (`ERP-UX-088`) & Coexistencia `b2bProductCatalogStep.test.tsx`

1. **Zero-Dep Virtualized Grid (`ERP-UX-088`):**
   - `@tanstack/react-virtual` **no está instalado** en `package.json`. Para respetar la restricción de cero nuevas dependencias externas y mantener paridad con `src/hooks/useVirtualGrid.ts` (usado con éxito en `SPEC-066` `VirtualClientList`), M3 implementará/reutilizará un hook determinista de windowing por filas fijas (`calculateVirtualGrid` / `useVirtualGrid` con `rowHeight` fijo, `overscan = 3` y ventana de scroll sobre el contenedor del catálogo B2B), limitando el DOM a ~12–24 tarjetas visibles incluso con >5.000 SKUs.
   - **Invariante JSDOM (`containerHeight === 0`):** Dado que `useVirtualGrid.ts:50` retorna `virtualItems: []` cuando `containerHeight <= 0` y en JSDOM `el.clientHeight === 0`, `B2BProductCatalogStep` DEBE inicializar su altura medida con un fallback no nulo `DEFAULT_CONTAINER_HEIGHT = 460` (actualizando vía `ResizeObserver` únicamente cuando `observedHeight > 0`, en paridad con `src/components/clients/VirtualClientList.tsx:8, 49`), garantizando que `b2bProductCatalogStep.test.tsx:104-143` y `b2bExternalSalesView.test.tsx:133` rendericen tarjetas en Vitest.
2. **`b2b-btn-continue-step2` vs `b2b-stepper-step-3` (`ERP-UX-087` vs `ERP-UX-089`):**
   - `src/tests/b2bProductCatalogStep.test.tsx:181` exige que el botón inferior `b2b-btn-continue-step2` esté `disabled` cuando el carrito está vacío.
   - *Resolución:* Mantener `b2b-btn-continue-step2` en Sticky Footer con `disabled={cartItems.length === 0}` (cumpliendo `b2bProductCatalogStep.test.tsx:181` y `ERP-UX-087`), mientras el tab del Stepper `b2b-stepper-step-3` usa `aria-disabled={cartItems.length === 0}` + clase `cursor-not-allowed` (sin atributo HTML `disabled` bloqueante) para que al hacer clic con carrito vacío dispare el SweetAlert2 Toast `'Agregue al menos un producto para continuar'` (`ERP-UX-089`).

---

## 6. Frontera Legacy en `InventoryView.tsx` (`compras_muelle` / `BucaramangaReceivingWizard`)

- `src/views/InventoryView.tsx:1704-1713` contiene una pestaña legacy (`compras_muelle` -> `BucaramangaReceivingWizard`) separada de la ruta canónica `AppRouteId.DOCK_PURCHASES` (`compras_muelle` -> `PurchasesReceivingView.tsx`).
- *Resolución:* El módulo oficial de `Compras en Muelle` (`ERP-UX-092`..`100`) vive en `src/views/purchases/PurchasesReceivingView.tsx` y `src/views/purchases/components/*`. M4 intervendrá exclusivamente `src/views/purchases/*`, `src/services/dockPurchasesReceivingService.ts` y `packages/validation-schemas/src/dockPurchasesReceiving.schema.ts`, dejando `InventoryView.tsx` sin tocar para preservar propiedad disjunta con M5 y cero regresiones en traslados internos de Bucaramanga.

---

## 7. Endurecimiento Intencional HACCP (`ERP-UX-094`) y Migración de Tests M4

- **Cambio Normativo Intencional (`FRESCO > 4.0°C`):** La regla previa en `packages/validation-schemas/src/dockPurchasesReceiving.schema.ts:36-49` clasificaba `4.1°C..7.0°C` en `FRESCO` como `PRECAUCION` (`color: 'amber'`, `permitido: true`). Por exigencia Go-Live P0 (`ERP-UX-094`), se endurece el umbral HACCP para `tipoProducto === 'FRESCO'`: cualquier temperatura `> 4.0°C` retorna `estado: 'ALERTA_CRITICA'`, `color: 'rose'`, `permitido: false` y `requiereOverride: true` (preservando `color: 'emerald' | 'amber' | 'rose'` en `EvaluacionSemaforoResultado` / `ThermalGateResult`).
- **Aserciones Legacy Superadas (Propiedad Exclusiva M4):** Este endurecimiento reemplaza intencionalmente las aserciones previas de `4.1°C..7.0°C` (`PRECAUCION` / `amber` / `permitido: true`) en `src/tests/dockPurchasesReceiving.schema.test.ts:14-42` y `src/tests/dockAtomicComponents.test.tsx:25-34`. Ambos archivos quedan asignados en exclusiva a **M4** (`plan.md` §4 y `TASK-067-42`) para actualizar dichas pruebas al nuevo contrato Hard-Stop `> 4.0°C` (manteniendo `CONGELADO` en `-17.9°C..-15.0°C` como `PRECAUCION` si aplica).
