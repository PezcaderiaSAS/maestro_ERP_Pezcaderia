# Desglose de Tareas de Implementación — SPEC-067 (`ERP-UX-055` a `ERP-UX-105`)

> **Total de Tareas:** 57 tareas atómicas (`51` tareas 1:1 de remediación `ERP-UX-055`..`105` + `4` tareas `E2E_TRACK` + `2` tareas de cierre `M6`)  
> **Prioridades (Unión Estricta):** `29 P0` · `10 P1` · `12 P2`  
> **Estrategia de Ejecución:** Flujo Continuo Kanban por Milestone con límite **`WIP = 1`** (TDD + Vitest + Chrome DevTools MCP `1366×768` y `375×812` en cada tarea).

---

## Milestone M2: App Shell, Routing & Sidebar (`ERP-UX-055`..`064`, `096`, `101`, `102`)

### 🏃 Sprint 1 (Go-Live Blockers — P0)

- [x] **TASK-067-01 (`ERP-UX-055` · P0):** Expandir Sidebar por defecto en escritorio (`>= 1024px`) y conservar tooltips al colapsar.
  - *Archivos:* `src/store/useAppStore.ts`, `src/components/layout/EnterpriseSidebar.tsx`, `src/tests/enterpriseSidebarUx.test.tsx`.
  - *Acción:* Inicializar `sidebarOpen: getInitialSidebarOpen()` (`typeof window !== 'undefined' ? window.innerWidth >= 1024 : true`) en `useAppStore.ts`; fijar ancho expandido en `w-64` (`256px`, alineado con `src/App.tsx:121` `lg:pl-[284px]`), botón manual/`Ctrl+B` y `.sidebar-tooltip` + `title` en modo colapsado (`w-16`).
  - *Criterio QA:* Vitest (`enterpriseSidebarUx.test.tsx`, `enterpriseSidebar.test.tsx`, `sidebarSixDomainsRbacScroll.test.tsx`, `adversarialReviewSidebarAndPerformance.test.tsx` 38/38 PASS), `tsc --noEmit` y Chrome DevTools `1366×768` (`w-64`, `256px`) y `375×812`.

- [x] **TASK-067-02 (`ERP-UX-056` · P0):** Implementar acordeón exclusivo (1 abierto a la vez) en 6 dominios con indentación de subítems.
  - *Archivos:* `src/components/layout/EnterpriseSidebar.tsx`, `src/tests/sidebarSixDomainsRbacScroll.test.tsx`, `src/tests/enterpriseSidebarUx.test.tsx`.
  - *Acción:* Convertir las 6 cabeceras de dominio en botones acordeón con estado `openDomainId` (inicializado al dominio de `currentView`, máx. 1 abierto a la vez), ocultar ítems cerrados con `hidden={!isExpanded}` / `aria-hidden={!isExpanded}` para preservar compatibilidad con `enterpriseSidebarRbac.test.tsx` (`<= 7` botones visibles en `getAllByRole`), y aplicar indentación `pl-5` a subítems. Nota explícita: como `hidden={!isExpanded}` excluye los botones de `clientes_crm` de `getAllByRole('button')` cuando `currentView="pos"`, actualizar intencionalmente `src/tests/enterpriseSidebarUx.test.tsx:56` (propiedad de M2 en `plan.md` §4) para expandir `clientes_crm` o verificar conteos visibles por dominio / `{ hidden: true }`.
  - *Criterio QA:* Vitest (`sidebarSixDomainsRbacScroll.test.tsx` + `enterpriseSidebarRbac.test.tsx` + `enterpriseSidebarUx.test.tsx` 100% PASS) y verificación interactiva DevTools.

- [x] **TASK-067-03 (`ERP-UX-057` · P0):** Crear `menuService.ts` SSOT (`/api/menu` + RBAC granular) y guardia `403` universal en `AppRouter`.
  - *Archivos:* `src/services/menuService.ts`, `src/routes/AppRoute.ts`, `src/routes/useHashRouting.ts`, `src/routes/AppRouter.tsx`, `src/App.tsx`, `src/components/layout/EnterpriseSidebar.tsx`, `src/tests/menuService.test.ts`.
  - *Acción:* Crear `menuService.ts` (`resolveEffectiveRole`, `getAllowedMenu`, `isRouteAuthorized`) preservando los roles granulares de `currentUser?.rol` (sin colapsar `cajero` en `vendedor`); parsear hashes multi-segmento (`#/finanzas/nomina`) en `useHashRouting.ts`; y aplicar guardia universal `if (!isRouteAuthorized(...))` renderizando `data-testid="rbac-403-view"` en `AppRouter.tsx` para las 28 rutas.
  - *Criterio QA:* Vitest `menuService.test.ts` verificando `cajero`, `bodeguero`, `vendedor`, `contador`, `supervisor`, `admin` en todas las rutas y acceso forzado por URL redirigiendo a `403`.

### 🛠️ Sprint 2 (Usabilidad & Ergonomía — P1)

- [x] **TASK-067-04 (`ERP-UX-058` · P1):** Limpiar `TenantDropdownPopover` y redirigir vista oculta tras cambio de tenant en cabecera del Sidebar.
  - *Archivos:* `src/components/layout/TenantDropdownPopover.tsx`, `src/components/layout/EnterpriseSidebar.tsx`, `src/tests/enterpriseSidebar.test.tsx`.
  - *Acción:* Eliminar badge `GOD_MODE` e ícono `<Sparkles />` de `TenantDropdownPopover.tsx`; al cambiar de empresa, verificar `getTenantConfig(nextTenantId).hiddenNavKeys` y redirigir a `dashboard` si `currentView` deja de estar habilitado.
  - *Criterio QA:* Vitest sin ocurrencias `GOD_MODE` ni `Sparkles`; cambio de tenant desde `compras_muelle` hacia `tenant-03` redirige a `dashboard`.

- [x] **TASK-067-05 (`ERP-UX-059` · P1):** Aplicar estado activo con borde izquierdo `#0EA5E9` (3-4px) y fondo sutil en Sidebar.
  - *Archivos:* `src/components/layout/EnterpriseSidebar.tsx`, `src/tests/primaryColorActiveNeutralItems.test.tsx`.
  - *Acción:* Reemplazar `bg-sky-500` sólido por `border-l-4 border-l-[#0EA5E9] bg-sky-500/15 text-white` (dark) / `bg-sky-50 text-[#0284C7]` (light) con ícono en `#0EA5E9`, manteniendo contraste AA/AAA.
  - *Criterio QA:* Vitest + inspección de estilos en Chrome DevTools (`borderLeftWidth >= 3px`, color `#0EA5E9`).

- [x] **TASK-067-06 (`ERP-UX-060` · P1):** Estandarizar iconografía Lucide (`strokeWidth=1.5`) y eliminar íconos duplicados en Sidebar.
  - *Archivos:* `src/components/layout/EnterpriseSidebar.tsx`, `src/tests/enterpriseSidebarUx.test.tsx`.
  - *Acción:* Aplicar `strokeWidth={1.5}` a todos los íconos Lucide del Sidebar; asignar `Briefcase` a `ventas_b2b` (conservando `Store` para `portal_b2b`) y `UserCog` a `rrhh` (conservando `Users` para `clientes`), con alineación `items-center`.
  - *Criterio QA:* Vitest verifica `stroke-width="1.5"` y unicidad semántica de íconos en `EnterpriseSidebar`.

- [x] **TASK-067-07 (`ERP-UX-061` · P1):** Anclar `Configuración`, perfil de usuario activo y `Cerrar Sesión` al Sticky Footer (`mt-auto`).
  - *Archivos:* `src/components/layout/EnterpriseSidebar.tsx`, `src/tests/enterpriseSidebar.test.tsx`.
  - *Acción:* Reubicar `nav-superadmin` (`Configuración & Roles` / preferencias) en `sidebar-footer` (`mt-auto shrink-0`), junto al resumen dinámico del usuario autenticado (`currentUser.nombre`, `currentUser.rol`) y `#sidebar-btn-logout`.
  - *Criterio QA:* Vitest (`enterpriseSidebar.test.tsx` + `sidebarSixDomainsRbacScroll.test.tsx`) y DevTools `1366×768` / `720px` alto confirmando footer fijo.

- [x] **TASK-067-08 (`ERP-UX-062` · P1):** Pulir scroll vertical interno (`overflow-y-auto`) y barra `.sidebar-visible-scroll` en resoluciones pequeñas.
  - *Archivos:* `src/components/layout/EnterpriseSidebar.tsx`, `src/index.css`, `src/tests/sidebarSixDomainsRbacScroll.test.tsx`.
  - *Acción:* Ajustar `.sidebar-visible-scroll` para mostrar thumb sutil en reposo (`rgba(148,163,184,0.22)`) y acentuado al hacer hover en `<nav>`, garantizando scroll interno independiente en `1280×720` sin tapar el footer.
  - *Criterio QA:* Vitest y DevTools `1280×720` verificando `scrollHeight > clientHeight` en `sidebar-nav-scroll` y `footerBottom <= 720`.

- [x] **TASK-067-09 (`ERP-UX-064` · P1):** Implementar navegación completa por teclado (`Tab`, `ArrowUp/Down`, `Home/End`, `Enter`) y ARIA en Sidebar.
  - *Archivos:* `src/components/layout/EnterpriseSidebar.tsx`, `src/tests/enterpriseSidebarUx.test.tsx`.
  - *Acción:* Añadir handler `onKeyDown` sobre `<nav>` para mover foco entre botones visibles de acordeón/subítems con `ArrowUp`/`ArrowDown`/`Home`/`End`, clases `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400`, `aria-expanded` en acordeones y `aria-current="page"` en activo.
  - *Criterio QA:* Pruebas unitarias de teclado con `fireEvent.keyDown` y verificación en Chrome DevTools.

- [x] **TASK-067-10 (`ERP-UX-101` · P1):** Sincronizar Breadcrumb de vistas logísticas con `'Compras & Logística'` preservando `RouteDomain`.
  - *Archivos:* `src/routes/AppRoute.ts`, `src/components/layout/EnterpriseTopbar.tsx`, `src/tests/appRoute.test.ts`, `src/tests/topbarThreeZone56pxLayout.test.tsx`.
  - *Acción:* Agregar `breadcrumbDomain: 'Compras & Logística'` en `AppRouteMetadata` para `DOCK_PURCHASES`, `SUPPLIERS`, `ORDER_PICKING`, `DISPATCHES`, `OTIF_DASHBOARD`; actualizar `getRouteBreadcrumbs` para priorizar `meta.breadcrumbDomain ?? meta.domain` sin tocar `enum RouteDomain`; ampliar `topbar-breadcrumb-domain` a `max-w-[168px] 2xl:max-w-none`.
  - *Criterio QA:* `src/tests/appRoute.test.ts` 100% PASS + verificación de breadcrumb `'Compras & Logística'` sin truncamiento en `1280×720` y `1366×768`.

- [x] **TASK-067-11 (`ERP-UX-102` · P1):** Ocultar botones rápidos del POS (`Kanban Caja` y `Facturar POS`) en rutas logísticas/WMS (`ERP-UX-096` Shell).
  - *Archivos:* `src/routes/AppRoute.ts`, `src/components/layout/EnterpriseTopbar.tsx`, `src/tests/topbarActiveShortcuts.test.tsx`.
  - *Acción:* Exportar `LOGISTICS_WMS_ROUTES` y `isLogisticsOrWmsRoute(routeId)` en `AppRoute.ts`; condicionar en `EnterpriseTopbar.tsx` la omisión de `#topbar-btn-comandas-kanban` y `#topbar-btn-facturar-pos` cuando `isLogisticsOrWmsRoute(currentView)` sea `true`.
  - *Criterio QA:* Vitest verifica ausencia de botones POS en `compras_muelle`, `alistamiento`, `despachos`, `inventario`, `kardex` y presencia normal en `pos`/`dashboard`.

### 🎨 Sprint 3 (Pulido Visual & Microcopy — P2)

- [x] **TASK-067-12 (`ERP-UX-063` · P2 / soporte `ERP-UX-103`):** Simplificar etiquetas largas del Sidebar (`Preventas (Kanban)`, `Portal HORECA`, `Ventas B2B`) y conectar `activeRoutesCount` vivo en `App.tsx`.
  - *Archivos:* `src/services/menuService.ts`, `src/components/layout/EnterpriseSidebar.tsx`, `src/App.tsx`, `src/services/deliveryRouteService.ts`, `src/tests/enterpriseSidebar.test.tsx`.
  - *Acción:* Actualizar etiquetas simplificadas en `menuService.ts` / `EnterpriseSidebar.tsx` sin romper `AppRoute.B2B_EXTERNAL_SALES.title`; emitir evento `'delivery-routes-updated'` en `deliveryRouteService.ts` y suscribir `src/App.tsx` para hidratar `activeRoutesCount` en vivo (reemplazando el `0` hardcoded); mantener ocultos los badges `0` del Sidebar vía `undefined` (según `enterpriseSidebar.test.tsx:28-47`, aplicando `bg-slate-600 text-slate-200` únicamente si se muestra un badge `0`, mientras `DispatchView` en `TASK-067-49` renderiza Slate 600 en `0`).
  - *Criterio QA:* Vitest (`b2bExternalSalesService.test.ts` sin regresiones + `enterpriseSidebar.test.tsx`) y DevTools confirmando 0 truncamientos a `240px`.

---

## Milestone M3: Ventas B2B & Bloqueos de Navegación (`ERP-UX-065`..`091`)

### 🏃 Sprint 1 (Go-Live Blockers — P0)

- [x] **TASK-067-13 (`ERP-UX-065` · P0):** Eliminar semillas y SKUs hardcoded de Ferretería en `B2BQuotationView.tsx`.
  - *Archivos:* `src/views/quotations/B2BQuotationView.tsx`, `src/tests/tenantIsolationB2B.test.ts`.
  - *Acción:* Remover `cli-constructora-oriente`, `cli-ferreteria-el-martillo`, `HERR-TALADRO-750W` y `ABRA-DISCO-45`; inicializar la edición con clientes y productos reales del tenant activo según `getTenantConfig(activeTenant?.id)`.
  - *Criterio QA:* Vitest `tenantIsolationB2B.test.ts` verifica 0 referencias de ferretería al montar bajo `tenant-01`.

- [x] **TASK-067-14 (`ERP-UX-067` · P0):** Reemplazar bodegas hardcoded de ferretería en `ConvertToPosModal.tsx` por bodegas reales del tenant.
  - *Archivos:* `src/views/quotations/ConvertToPosModal.tsx`, `src/tests/tenantIsolationB2B.test.ts`.
  - *Acción:* Consumir `useWarehouseStore((s) => s.bodegas)` (con fallback por vertical) eliminando `Bodega Central Ferretería`, `Patio de Materiales Pesados`, `Almacén Auxiliar de Tornillería` y modalidad `CONTRATISTA` en vertical `seafood`.
  - *Criterio QA:* Vitest verifica opciones de bodega pertenecientes al tenant activo.

- [x] **TASK-067-15 (`ERP-UX-068` · P0):** Aislar semillas demo de `prefacturaService.ts` por vertical de negocio.
  - *Archivos:* `src/services/prefacturaService.ts`, `src/tests/tenantIsolationB2B.test.ts`.
  - *Acción:* Condicionar `asegurarPreventasSemillaDemo(tenantId)` mediante `getTenantConfig(tenantId).vertical`: para `seafood`, sembrar exclusivamente ítems/clientes pesqueros (jamás `PARARRAYO`, `CEMENTO GRIS ARGOS` ni `TUBO SANITARIO PVC`).
  - *Criterio QA:* Vitest verifica 0 SKUs Josase al invocar `asegurarPreventasSemillaDemo('tenant-01')`.

- [x] **TASK-067-16 (`ERP-UX-070` · P0):** Restaurar stores de pescadería al salir de `tenant-03` hacia cualquier tenant pesquero en `useAuthStore.ts`.
  - *Archivos:* `src/store/useAuthStore.ts`, `src/services/ferreteriaJosaseService.ts`, `src/tests/tenantIsolationB2B.test.ts`.
  - *Acción:* En `switchTenant(..., { syncStores: true })`, ejecutar limpieza y restauración de catálogo/clientes/stock pesquero siempre que el nuevo tenant tenga `vertical === 'seafood'` (no solo `=== 'tenant-01'`), limpiando claves residuales de Josase en `'Bodega Principal'`.
  - *Criterio QA:* Vitest simula `tenant-03 -> tenant-01` y `tenant-03 -> tenant-seafood-2` sin residuos Josase.

- [x] **TASK-067-17 (`ERP-UX-071` · P0):** Filtrar catálogo, categorías y clientes por `tenantId`/vertical en `B2BExternalSalesView`.
  - *Archivos:* `src/views/b2b/B2BExternalSalesView.tsx`, `src/views/b2b/components/B2BClientSelectorStep.tsx`, `src/views/b2b/components/B2BProductCatalogStep.tsx`, `src/tests/tenantIsolationB2B.test.ts`.
  - *Acción:* Conectar `useAuthStore((s) => s.activeTenant)` y `getTenantConfig` en `B2BExternalSalesView` y sus pasos para filtrar productos/categorías/clientes al tenant activo.
  - *Criterio QA:* Vitest verifica aislamiento estricto de clientes y productos en `/ventas_b2b`.

- [x] **TASK-067-18 (`ERP-UX-073` · P0):** Habilitar las 3 modalidades de Catch Weight (`CATCH_WEIGHT_PIEZAS`, `PESO_DIRECTO`, `UNIDADES_FIJAS`) en `B2BProductCatalogStep`.
  - *Archivos:* `src/views/b2b/components/B2BProductCatalogStep.tsx`, `src/tests/b2bPricingAndCatchWeight.test.ts`.
  - *Acción:* Exponer selector/detección de modalidad en el configurador B2B soportando `CATCH_WEIGHT_PIEZAS` (piezas + calibre), `PESO_DIRECTO` (kg decimales `step="0.1"`) y `UNIDADES_FIJAS` (`unidadMedida === 'und'`).
  - *Criterio QA:* Vitest valida generación de `LineaVentaExternaInput` para cada una de las 3 modalidades.

- [x] **TASK-067-19 (`ERP-UX-074` · P0):** Permitir ingreso numérico directo (entero o decimal) en el configurador B2B validado contra stock.
  - *Archivos:* `src/views/b2b/components/B2BProductCatalogStep.tsx`, `src/tests/b2bProductCatalogStep.test.tsx`.
  - *Acción:* Habilitar edición directa en `<input type="number">` junto a botones `+/-`, validando valor `> 0` y no superar el disponible neto.
  - *Criterio QA:* Vitest confirma entrada directa decimal (`2.5` kg) y rechazo de `<= 0`.

- [x] **TASK-067-20 (`ERP-UX-076` · P0):** Calcular stock disponible B2B descontando `stockReserved` y prevenir sobreventa.
  - *Archivos:* `src/services/b2bPricingHelper.ts`, `src/views/b2b/components/B2BProductCatalogStep.tsx`, `src/tests/b2bPricingAndCatchWeight.test.ts`.
  - *Acción:* Implementar `getAvailableStockNeto` leyendo `stockReserved` de `useInventoryStore`, mostrando saldo neto real y bloqueando añadir cantidades superiores al disponible.
  - *Criterio QA:* Vitest verifica que con `stock=50` y `stockReserved=12`, disponible sea `38` y `39` sea bloqueado.

- [x] **TASK-067-21 (`ERP-UX-077` · P0):** Unificar cálculo de subtotales COP enteros por modalidad en `B2BCartSummaryStep` y `B2BProductCatalogStep`.
  - *Archivos:* `src/services/b2bPricingHelper.ts`, `src/views/b2b/components/B2BProductCatalogStep.tsx`, `src/views/b2b/components/B2BCartSummaryStep.tsx`, `src/tests/b2bPricingAndCatchWeight.test.ts`.
  - *Acción:* Usar `calculateB2BLineSubtotal` (`Math.round(...)`) alineado con `B2BCommercialOrderService.ts:223-243`, distinguiendo etiqueta `und` para `UNIDADES_FIJAS` vs `~ kg nominales` para Catch Weight.
  - *Criterio QA:* Vitest verifica coincidencia exacta peso/unidad entre catálogo, resumen y orden comercial.

- [x] **TASK-067-22 (`ERP-UX-079` · P0):** Soportar kilogramos decimales y peso nominal dinámico por SKU en `B2BItemConfiguratorModal` (Portal HORECA).
  - *Archivos:* `src/views/b2b/portal/components/B2BItemConfiguratorModal.tsx`, `src/services/b2bCustomerPortalService.ts`, `src/tests/b2bPricingAndCatchWeight.test.ts`.
  - *Acción:* Cambiar input a `step="0.1"` + `parseFloat` para `KILOGRAMOS_ESTIMADOS` y calcular peso por pieza desde metadatos del SKU en lugar de `0.45` hardcoded.
  - *Criterio QA:* Vitest verifica configuración de `1.5 kg` en Portal HORECA y cálculo dinámico por SKU.

- [x] **TASK-067-23 (`ERP-UX-080` · P0):** Propagar metadata Catch Weight en `B2BQuotationService` y persistir cotizaciones por `tenantId`.
  - *Archivos:* `src/services/b2bQuotationService.ts`, `src/tests/b2bPricingAndCatchWeight.test.ts`.
  - *Acción:* Incluir `modalidadVenta`, `pesoEstimado` y calibre en `convertirAPreventaPOS` y respaldar el estado en `localDb` bajo clave namespaced por `tenantId`.
  - *Criterio QA:* Vitest verifica persistencia tras recarga y preservación de `modalidadVenta` al convertir a preventa.

- [x] **TASK-067-24 (`ERP-UX-082` · P0):** Cruzar `lastClientPrices`, `promocion_activa` y tarifa de cliente en `B2BProductCatalogStep`.
  - *Archivos:* `src/services/b2bPricingHelper.ts`, `src/views/b2b/components/B2BProductCatalogStep.tsx`, `src/tests/b2bPricingAndCatchWeight.test.ts`.
  - *Acción:* Implementar `resolveB2BProductPrice` priorizando `lastClientPrices` del cliente, `promocion_activa` y tier del cliente (`MAYORISTA`, `RESTAURANTE`, `ESPECIAL`, `POS`), mostrando badge de origen tarifario.
  - *Criterio QA:* Vitest verifica precedencia `Precio Pactado Cliente > Promoción > Tarifa Tier`.

- [x] **TASK-067-25 (`ERP-UX-083` · P0):** Recalcular precios del carrito al cambiar de cliente en Paso 1 y tipar `onSelectCliente`.
  - *Archivos:* `src/views/b2b/B2BExternalSalesView.tsx`, `src/views/b2b/components/B2BClientSelectorStep.tsx`, `src/tests/b2bPricingAndCatchWeight.test.ts`.
  - *Acción:* Corregir tipo `onSelectCliente: (cliente: Cliente | null) => void` (sin `null as any`) y recalcular `precioPactado` de cada ítem en `cartItems` usando `resolveB2BProductPrice` cuando cambia el cliente seleccionado.
  - *Criterio QA:* Vitest verifica actualización inmediata del subtotal al alternar cliente `POS` -> `MAYORISTA`.

- [x] **TASK-067-26 (`ERP-UX-085` · P0):** Sincronizar catálogo del Portal HORECA (`b2bCustomerPortalService`) con `useInventoryStore.products`.
  - *Archivos:* `src/services/b2bCustomerPortalService.ts`, `src/tests/b2bPricingAndCatchWeight.test.ts`.
  - *Acción:* Resolver catálogo y tarifas HORECA desde `useInventoryStore.getState().products` filtrado por `tenantId` vivo en lugar de `DEFAULT_PRODUCTS_CATALOG` estático.
  - *Criterio QA:* Vitest verifica que cambios de precio en inventario se reflejan en `obtenerCatalogoCliente`.

- [x] **TASK-067-27 (`ERP-UX-086` · P0):** Alinear pasos B2B con Dark Glassmorphism V8 60-30-10 y portalizar modal Catch Weight.
  - *Archivos:* `src/views/b2b/B2BExternalSalesView.tsx`, `src/views/b2b/components/B2BClientSelectorStep.tsx`, `src/views/b2b/components/B2BProductCatalogStep.tsx`, `src/views/b2b/components/B2BCartSummaryStep.tsx`, `src/tests/orphanModulesDarkThemeV8.test.tsx`.
  - *Acción:* Sustituir tarjetas `bg-white text-slate-900` por superficies `#111827` / `bg-slate-900/70 backdrop-blur-md border-white/10 text-slate-100`, retirar `select-none` global de `B2BExternalSalesView` y montar el modal Catch Weight con `createPortal(..., document.body)` en `z-[100]`.
  - *Criterio QA:* `orphanModulesDarkThemeV8.test.tsx` 100% PASS + DevTools `1366×768` y `375×812` sin `bg-white` ni recortes.

- [x] **TASK-067-28 (`ERP-UX-087` · P0):** Agregar Sticky Footer con CTA de avance en Paso 2 y habilitar visualmente el tab `[3. Resumen]`.
  - *Archivos:* `src/views/b2b/components/B2BProductCatalogStep.tsx`, `src/views/b2b/B2BExternalSalesView.tsx`, `src/tests/b2bDeadEnds.test.tsx`, `src/tests/b2bProductCatalogStep.test.tsx`.
  - *Acción:* Convertir la barra inferior del Paso 2 en `sticky bottom-0 z-20 bg-[#111827]/95 backdrop-blur-md border-t border-white/10` con subtotal COP a la izquierda y botón `[ Avanzar a Resumen (Paso 3) ]` (`b2b-btn-continue-step2`, `disabled={cartItems.length === 0}`) a la derecha; destacar tab `[3. Resumen]` cuando `cartItems.length > 0`.
  - *Criterio QA:* Vitest (`b2bProductCatalogStep.test.tsx` + `b2bDeadEnds.test.tsx`) y DevTools confirmando Sticky Footer visible sin scroll extra.

- [x] **TASK-067-29 (`ERP-UX-088` · P0):** Implementar virtualización sin dependencias externas en el catálogo B2B para >5.000 SKUs.
  - *Archivos:* `src/hooks/useVirtualGrid.ts`, `src/views/b2b/components/B2BProductCatalogStep.tsx`, `src/tests/b2bDeadEnds.test.tsx`, `src/tests/b2bProductCatalogStep.test.tsx`, `src/tests/b2bExternalSalesView.test.tsx`.
  - *Acción:* Integrar windowing de filas fijas (`useVirtualGrid` / `calculateVirtualGrid`, 2 columnas, `overscan = 3`) sobre el contenedor scrollable del catálogo B2B para montar solo `<= 30` tarjetas simultáneas en el DOM y liberar el Event Loop para clics inmediatos en Sidebar y Topbar. Mandatorio en JSDOM: inicializar `containerHeight` con fallback no nulo `DEFAULT_CONTAINER_HEIGHT = 460` (actualizando vía `ResizeObserver` únicamente cuando `observedHeight > 0`, igual que `src/components/clients/VirtualClientList.tsx:8, 49`) para que Vitest (`b2bProductCatalogStep.test.tsx`, `b2bExternalSalesView.test.tsx`) renderice tarjetas en lugar de `[]`.
  - *Criterio QA:* Vitest (`b2bProductCatalogStep.test.tsx`, `b2bExternalSalesView.test.tsx`, `b2bDeadEnds.test.tsx` con 5.500 SKUs confirmando `<= 30` tarjetas en DOM y clic inmediato en Sidebar/Header sin bloqueo).

- [x] **TASK-067-30 (`ERP-UX-089` · P0):** Habilitar feedback Toast y `cursor-not-allowed` en Stepper `[3. Resumen]` bloqueado.
  - *Archivos:* `src/views/b2b/B2BExternalSalesView.tsx`, `src/tests/b2bDeadEnds.test.tsx`.
  - *Acción:* Aplicar `aria-disabled={isBlocked}` y `cursor-not-allowed opacity-60` en `b2b-stepper-step-3` cuando falte cliente o carrito esté vacío; al hacer clic bloqueado, disparar SweetAlert2 Toast no bloqueante: `'Agregue al menos un producto para continuar'`.
  - *Criterio QA:* Vitest verifica clase `cursor-not-allowed` y llamada a Toast con texto exacto.

- [x] **TASK-067-31 (`ERP-UX-091` · P0):** Limpiar estado transitorio B2B mediante `useEffect` cleanup al desmontar `/ventas_b2b`.
  - *Archivos:* `src/views/b2b/B2BExternalSalesView.tsx`, `src/tests/b2bDeadEnds.test.tsx`.
  - *Acción:* Agregar `useEffect` de desmontaje que reinicie paso a `1`, limpie `selectedCliente`, `cartItems` y `observaciones` si el pedido no fue completado antes de navegar fuera de `/ventas_b2b`.
  - *Criterio QA:* Vitest desmonta `B2BExternalSalesView` en Paso 2 y verifica que al remontar inicia limpio en Paso 1.

### 🛠️ Sprint 2 (Usabilidad & Ergonomía — P1)

- [x] **TASK-067-32 (`ERP-UX-090` · P1):** Implementar botón de salida de emergencia `[ Cancelar Pedido ]` con modal de confirmación.
  - *Archivos:* `src/views/b2b/B2BExternalSalesView.tsx`, `src/tests/b2bDeadEnds.test.tsx`.
  - *Acción:* Añadir botón secundario rojo `outline` `[ Cancelar Pedido ]` en la cabecera de `B2BExternalSalesView` cuando exista cliente o ítems; al confirmar en modal portalizado (`createPortal`), vaciar carrito/cliente/observaciones y regresar a Paso 1 `/ventas_b2b` (o `/dashboard`).
  - *Criterio QA:* Vitest verifica cancelación cancelada (preserva carrito) y confirmada (limpia estado y vuelve a Paso 1).

### 🎨 Sprint 3 (Pulido Visual & Microcopy — P2)

- [x] **TASK-067-33 (`ERP-UX-066` · P2):** Reemplazar etiquetas de obra/contratista por segmentos de pescadería en `B2BQuotationView.tsx`.
  - *Archivos:* `src/views/quotations/B2BQuotationView.tsx`, `src/tests/tenantIsolationB2B.test.ts`.
  - *Acción:* Sustituir `'CONTRATISTA'` y `'Condiciones de pago, entrega en obra, etc.'` por tiers y copy comercial pesquero en vertical `seafood`.
  - *Criterio QA:* Vitest confirma 0 ocurrencias de `CONTRATISTA` o `entrega en obra` en DOM para `tenant-01`.

- [x] **TASK-067-34 (`ERP-UX-069` · P2):** Aplicar namespacing/filtrado opt-in por `tenantId` en `localDb.ts` y `b2bCustomerPortalService.ts`.
  - *Archivos:* `src/services/localDb.ts`, `src/services/b2bCustomerPortalService.ts`, `src/tests/tenantIsolationB2B.test.ts`.
  - *Acción:* Preservar al 100% las firmas y comportamiento global de `localDb.load`/`save`/`remove` para consumidores M2/M4 y pruebas `SPEC-066` (`src/tests/e2e/spec066/tier3_pairwise/tier3_cross_features.test.tsx:104-106`), añadiendo helpers **opt-in** por tenant (`loadForTenant` / `saveForTenant` / `removeForTenant`) y filtrado por `tenantId` en servicios B2B/HORECA para aislar clientes, catálogos, precios, cotizaciones y plantillas B2B evitando fugas de Josase en `obtenerClientesHoreca()`.
  - *Criterio QA:* Vitest (`tenantIsolationB2B.test.ts` + `tier3_cross_features.test.tsx` sin regresiones) confirma que clientes guardados bajo `tenant-03` nunca aparecen al consultar bajo `tenant-01`.

- [x] **TASK-067-35 (`ERP-UX-072` · P2):** Asegurar aislamiento por `tenantId` en subpestaña `Mesa B2B POS` de `PricingView.tsx`.
  - *Archivos:* `src/views/PricingView.tsx`, `src/tests/tenantIsolationB2B.test.ts`.
  - *Acción:* Pasar `activeTenant` a `B2BQuotationView` y suprimir cualquier autogeneración de cotizaciones demo de ferretería al abrir `PricingView`.
  - *Criterio QA:* Vitest monta `PricingView` en tab `b2b_mesa` bajo `tenant-01` sin registros Josase.

- [x] **TASK-067-36 (`ERP-UX-075` · P2):** Soportar calibres configurables y previsualización de peso nominal a 3 decimales en Catch Weight.
  - *Archivos:* `src/views/b2b/components/B2BProductCatalogStep.tsx`, `src/tests/b2bPricingAndCatchWeight.test.ts`.
  - *Acción:* Leer calibres desde metadata de producto si existen (fallback a rangos estándar) y mostrar peso estimado formateado a 3 decimales (`toFixed(3)` kg).
  - *Criterio QA:* Vitest verifica cálculo y render de peso nominal `toFixed(3)`.

- [x] **TASK-067-37 (`ERP-UX-078` · P2):** Corregir doble signo monetario `$$` en alertas de crédito y aplicar `tabular-nums` en `B2BCartSummaryStep`.
  - *Archivos:* `src/views/b2b/components/B2BCartSummaryStep.tsx`, `src/tests/b2bPricingAndCatchWeight.test.ts`.
  - *Acción:* Remover `$` duplicado delante de `formatCOP(...)` en alerta de cupo (`lines 306-307`) y añadir `tabular-nums` en pesos y montos COP.
  - *Criterio QA:* Vitest verifica ausencia de patrón `\$\$` en alerta de crédito.

- [x] **TASK-067-38 (`ERP-UX-081` · P2):** Incorporar tarifa `ESPECIAL` en `Cliente['tipoPrecio']` y resolución de precios B2B.
  - *Archivos:* `src/types/erp.types.ts`, `src/services/b2bPricingHelper.ts`, `src/tests/b2bPricingAndCatchWeight.test.ts`.
  - *Acción:* Agregar `'ESPECIAL'` a la unión `Cliente['tipoPrecio']` y resolverla en `resolveB2BProductPrice`.
  - *Criterio QA:* `tsc --noEmit` limpio y test unitario para cliente con `tipoPrecio: 'ESPECIAL'`.

- [x] **TASK-067-39 (`ERP-UX-084` · P2):** Bloquear precios `<= 0` y validar margen mínimo (`differentialPricingService`) en B2B y `useQuoteDraft`.
  - *Archivos:* `src/services/differentialPricingService.ts`, `src/services/b2bPricingHelper.ts`, `src/hooks/pricing/useQuoteDraft.ts`, `src/views/pricing/components/ProductLineModal.tsx`, `src/tests/pricingMarginGuard.test.ts`.
  - *Acción:* Impedir añadir líneas con `precio <= 0`, evaluar `violaMargenMinimo` en `ProductLineModal` / B2B y normalizar búsqueda case-insensitive de cliente en `useQuoteDraft`.
  - *Criterio QA:* Vitest confirma bloqueo de `$0` y advertencia/autorización al caer bajo margen mínimo.

---

## Milestone M4: Compras en Muelle (`ERP-UX-092`..`095`, `097`..`100` + vínculo `096` Shell)

### 🏃 Sprint 1 (Go-Live Blockers — P0)

- [x] **TASK-067-40 (`ERP-UX-092` · P0):** Mostrar `'Pendiente'` en `TOTAL COMPRAS` durante recepción activa sin liquidar en Paso 1/2.
  - *Archivos:* `src/views/purchases/PurchasesReceivingView.tsx`, `src/tests/purchasesReceivingView.test.tsx`.
  - *Acción:* Cuando `activeTab === 'nueva'` y no existan recepciones liquidadas en la sesión (`totalCOPContado + totalCOPCredito === 0`), mostrar `'Pendiente'` sin signo `$` desalineado hasta liquidar en Paso 3.
  - *Criterio QA:* Vitest (`purchasesReceivingView.test.tsx` 100% PASS) verifica texto `'Pendiente'` en KPI `TOTAL COMPRAS` en estado inicial.

- [x] **TASK-067-41 (`ERP-UX-093` · P0):** Evitar truncamiento en selector `Nombre_Proveedor (NIT)` y autocompletar Razón Social en `<input readOnly />`.
  - *Archivos:* `src/views/purchases/components/Step1FurgonCadenaFrio.tsx`, `src/tests/dockPurchasesHaccp.test.ts`.
  - *Acción:* Mostrar `{p.nombre} (NIT: {p.nit})` completo con `title` en `<select>` y reemplazar el `<div>` `'Ningún proveedor seleccionado'` por un `<input type="text" readOnly />` autocompletado con razón social y NIT al seleccionar proveedor.
  - *Criterio QA:* Vitest verifica actualización inmediata del `<input readOnly />` al seleccionar proveedor.

- [x] **TASK-067-42 (`ERP-UX-094` · P0):** Implementar Hard-Stop HACCP obligatorio para `Pescado Fresco > 4.0°C`.
  - *Archivos:* `packages/validation-schemas/src/dockPurchasesReceiving.schema.ts`, `src/services/dockPurchasesReceivingService.ts`, `src/views/purchases/components/Step1FurgonCadenaFrio.tsx`, `src/views/purchases/components/DockReceivingWizard.tsx`, `src/tests/dockPurchasesHaccp.test.ts`, `src/tests/dockPurchasesReceiving.schema.test.ts`, `src/tests/dockAtomicComponents.test.tsx`.
  - *Acción:* Actualizar `evaluarSemaforoTermico` preservando `color: 'emerald' | 'amber' | 'rose'` en `EvaluacionSemaforoResultado` (`ThermalGateResult`) para que `FRESCO` con `temp > 4.0` retorne `ALERTA_CRITICA`, `color: 'rose'`, `permitido: false` y `requiereOverride: true`; deshabilitar estrictamente `[CONTINUAR A BÁSCULA]` y bloquear salto directo por Stepper al Paso 2 salvo código válido de supervisor o rechazo registrado; y actualizar intencionalmente las aserciones legacy `4.1..7.0°C` (`PRECAUCION`) en `src/tests/dockPurchasesReceiving.schema.test.ts:14-42` y `src/tests/dockAtomicComponents.test.tsx:25-34`.
  - *Criterio QA:* Vitest (`dockPurchasesHaccp.test.ts`, `dockPurchasesReceiving.schema.test.ts`, `dockAtomicComponents.test.tsx`) prueba `2.0°C` (permitido), `4.0°C` (permitido), `4.1°C` / `5.5°C` / `15.0°C` (bloqueado rojo + Stepper bloqueado) y override autorizado.

- [x] **TASK-067-43 (`ERP-UX-095` · P0):** Garantizar transición limpia al Paso 2 (`Báscula`) con scroll al top y prevención de duplicados.
  - *Archivos:* `src/views/purchases/components/DockReceivingWizard.tsx`, `src/tests/dockPurchasesHaccp.test.ts`.
  - *Acción:* Al pulsar `[CONTINUAR A BÁSCULA]` con Paso 1 válido, avanzar a Paso 2 desmontando Paso 1 y ejecutar scroll al tope (`window.scrollTo({ top: 0, behavior: 'smooth' })` y contenedor `<main>` `scrollTop = 0`).
  - *Criterio QA:* Vitest verifica cambio a Paso 2, desmontaje de Paso 1 y llamada a scroll top.

- [x] **TASK-067-44 (`ERP-UX-097` · P0):** Corregir *stale closure* en `[+ Nuevo Proveedor]` con selector `Tipo` y autoselección síncrona preservando temperatura.
  - *Archivos:* `src/views/purchases/components/QuickSupplierModal.tsx`, `src/views/purchases/components/Step1FurgonCadenaFrio.tsx`, `src/tests/dockPurchasesHaccp.test.ts`.
  - *Acción:* Añadir selector `Tipo` (`Cooperativa`, `Barco`, `Pescador`, `Transportadora`) en `QuickSupplierModal`, eliminar el doble `+` del botón, portalizar modal con `createPortal`, y pasar el objeto `Proveedor` creado (o leer `useSupplierStore.getState().proveedores`) en `handleSupplierCreated` para autoseleccionar de inmediato sin perder temperatura/placa.
  - *Criterio QA:* Vitest verifica creación de proveedor con `temp=2.5°C` digitada, conservación exacta de `2.5°C` y autoselección inmediata en el `<select>` y `<input readOnly />`.

- [x] **TASK-067-45 (`ERP-UX-098` · P0):** Unificar jerarquía, barra de progreso y contraste WCAG AA (`>= 4.5:1`) en el Stepper de Muelle.
  - *Archivos:* `src/views/purchases/components/DockReceivingWizard.tsx`, `src/tests/dockPurchasesHaccp.test.ts`.
  - *Acción:* Rediseñar Stepper con círculos numerados `1, 2, 3`, barra de progreso conectora, pasos inactivos con contraste AA (`>= 4.5:1`, `#475569` sobre claro / `#94A3B8` sobre oscuro) y estilo de paso activo sobrio que no compita visualmente con `[+ Nuevo Proveedor]`.
  - *Criterio QA:* Vitest y DevTools verifican contraste AA y barra conectora visible en `1366×768` y `375×812`.

- [x] **TASK-067-46 (`ERP-UX-100` · P0):** Aplicar `tabular-nums` y formato colombiano `0,00 kg` a KPIs de Recepción en Muelle.
  - *Archivos:* `src/views/purchases/PurchasesReceivingView.tsx`, `src/tests/purchasesReceivingView.test.tsx`.
  - *Acción:* Añadir clase `tabular-nums` a `FURGONES RECIBIDOS`, `KILOS NETOS` y `TOTAL COMPRAS`; formatear `KILOS NETOS` con `Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })` (`0,00 kg`).
  - *Criterio QA:* Vitest verifica render `0,00 kg` y clase `tabular-nums` sin romper formato de historial (`$4.500.000`).

### 🛠️ Sprint 2 (Usabilidad & Ergonomía — P1)

- [x] **TASK-067-47 (`ERP-UX-096` · P1):** Verificar vista Muelle limpia integrada con la ocultación de POS y breadcrumb de M2 (`TASK-067-10/11`).
  - *Archivos:* `src/views/purchases/PurchasesReceivingView.tsx`, `src/tests/purchasesReceivingView.test.tsx`.
  - *Acción:* Asegurar spacing superior compacto en `PurchasesReceivingView` (`w-full h-full flex-1 min-h-0`) y test de integración verificando coexistencia con Topbar logístico sin botones POS ni breadcrumb truncado en `#/compras_muelle`.
  - *Criterio QA:* Test integrado en `purchasesReceivingView.test.tsx` + DevTools `1366×768` y `375×812`.

### 🎨 Sprint 3 (Pulido Visual & Microcopy — P2)

- [x] **TASK-067-48 (`ERP-UX-099` · P2):** Inicializar `<input type="date" />` de `Fecha de Faena / Captura` en `hoy - 1 día` local.
  - *Archivos:* `src/views/purchases/components/DockReceivingWizard.tsx`, `src/views/purchases/components/Step1FurgonCadenaFrio.tsx`, `src/tests/dockPurchasesHaccp.test.ts`.
  - *Acción:* Reemplazar `getTodayLocalDate()` en el valor inicial de `fechaFaena` por `getYesterdayLocalDate()` calculado en hora local (sin desfase UTC) vinculado al `<input type="date" />` nativo.
  - *Criterio QA:* Vitest confirma valor inicial igual a `hoy - 1 día` local.

---

## Milestone M5: Alistamiento & Despachos (`ERP-UX-103`..`105` + Integración `101`/`102`)

### 🎨 Sprint 3 (Pulido Visual & Microcopy — P2)

- [x] **TASK-067-49 (`ERP-UX-103` · P2):** Corregir color activo en badges con valor `'0'` a gris neutro Slate 600 en `DispatchView`.
  - *Archivos:* `src/views/inventory/DispatchView.tsx`, `src/tests/dispatchView.test.tsx`.
  - *Acción:* Renderizar el badge numérico de cada tab con `bg-slate-600 text-slate-200` cuando `tab.count === 0` (incluso si el tab está activo), reservando `bg-sky-500 text-white` / acento únicamente cuando `tab.count > 0`.
  - *Criterio QA:* Vitest (`dispatchView.test.tsx`) verifica clase `bg-slate-600` y ausencia de `bg-indigo-500` cuando `count === 0`.

- [x] **TASK-067-50 (`ERP-UX-104` · P2):** Crear componente reutilizable `EmptyState.tsx` (SVG `opacity-50` + CTAs) y aplicarlo en Alistamiento y Despachos.
  - *Archivos:* `src/components/ui/EmptyState.tsx`, `src/views/inventory/AlistamientoBodegaView.tsx`, `src/views/inventory/DispatchView.tsx`, `src/views/inventory/components/DeliveryGovernanceTab.tsx`, `src/tests/emptyState.test.tsx`, `src/tests/alistamientoBodegaView.test.tsx`, `src/tests/dispatchView.test.tsx`.
  - *Acción:* Implementar `EmptyState.tsx` con ícono SVG sutil (`opacity-50`), título, subtítulo y CTAs `min-h-[44px]`; reemplazar estados vacíos planos en `AlistamientoBodegaView` (`[ Recargar ]`, `[ Ver Despachos ]`) y en las 4 pestañas de `DispatchView` (`PEDIDOS_LISTOS`, `RUTAS_ACTIVAS`, `RUTAS_LIQUIDADAS`, `GOBERNANZA_OTIF`).
  - *Criterio QA:* Vitest verifica renderizado de `EmptyState` y disparo de callbacks CTA en los 5 estados vacíos.

- [x] **TASK-067-51 (`ERP-UX-105` · P2):** Estandarizar jerarquía de botones en cabecera de `DispatchView` (`outline` + icono vs sólido acento 10%).
  - *Archivos:* `src/views/inventory/DispatchView.tsx`, `src/tests/dispatchView.test.tsx`.
  - *Acción:* Estilizar `[App Conductor PWA]` como secundario `outline`/`ghost` (`border border-slate-600 bg-transparent text-slate-200 hover:bg-slate-800/60 min-h-[44px]`) con `<Smartphone strokeWidth={1.5} />`, y `[+ Nueva Hoja de Ruta]` como CTA primario sólido acento (`bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold min-h-[44px]`) conservando el nombre accesible.
  - *Criterio QA:* Vitest (`dispatchView.test.tsx` 100% PASS) y DevTools verifican jerarquía visual clara sin gradientes índigo competidores.

---

## E2E_TRACK: Cobertura Automatizada Playwright (`SPEC-067`)

- [x] **TASK-067-52 (`E2E_TRACK` · Sidebar & Shell):** Crear `tests/e2e/spec067-sidebar-shell.spec.ts` (expansión `>= 1024px`, acordeón 1-abierto, RBAC 403 URL forzada por rol `cajero`, sticky footer, breadcrumb `Compras & Logística`, ausencia de POS en rutas logísticas).
  - *Archivos:* `tests/e2e/spec067-sidebar-shell.spec.ts`.
  - *Acción:* Implementar pruebas E2E Playwright Tiers 1–4 sobre `#/dashboard`, `#/alistamiento`, `#/despachos` y `#/nomina`.
  - *Criterio QA:* Playwright E2E pasa al 100% sin errores de consola JS.

- [x] **TASK-067-53 (`E2E_TRACK` · Ventas B2B & Dead Ends):** Crear `tests/e2e/spec067-b2b-deadends.spec.ts` (aislamiento cero Ferretería en Pezcadería, 3 modos Catch Weight, recálculo al cambiar cliente, Sticky Footer Paso 2, virtualización >5.000 SKUs sin congelar Sidebar, Toast Stepper, Cancelar Pedido, cleanup al desmontar).
  - *Archivos:* `tests/e2e/spec067-b2b-deadends.spec.ts`.
  - *Acción:* Implementar flujo completo B2B + prueba de estrés 5.000+ SKUs en Playwright.
  - *Criterio QA:* Playwright E2E pasa al 100%.

- [x] **TASK-067-54 (`E2E_TRACK` · Compras en Muelle):** Crear `tests/e2e/spec067-muelle-haccp.spec.ts` (`TOTAL COMPRAS` `'Pendiente'`, proveedor NIT + `<input readOnly />`, Hard-Stop `15°C` en `Pescado Fresco` bloqueando Paso 2, `+ Nuevo Proveedor` preservando temperatura, Stepper + scroll top Paso 2, fecha `hoy - 1`, `0,00 kg`).
  - *Archivos:* `tests/e2e/spec067-muelle-haccp.spec.ts`.
  - *Acción:* Implementar flujo completo de Step 1 -> Step 2 en `#/compras_muelle` con validación negativa HACCP.
  - *Criterio QA:* Playwright E2E pasa al 100%.

- [x] **TASK-067-55 (`E2E_TRACK` · Alistamiento & Despachos):** Crear `tests/e2e/spec067-alistamiento-despachos.spec.ts` (breadcrumb `Compras & Logística`, 0 botones POS, badges en `0` Slate 600, `EmptyState` con SVG + CTAs en Alistamiento y 4 tabs de Despachos, jerarquía `[App Conductor PWA]` vs `[+ Nueva Hoja de Ruta]`, desktop + móvil `375×812`).
  - *Archivos:* `tests/e2e/spec067-alistamiento-despachos.spec.ts`.
  - *Acción:* Implementar verificación visual/funcional Playwright en desktop y `375×812`.
  - *Criterio QA:* Playwright E2E pasa al 100% y se publica `TEST_READY.md`.

---

## M6: Gate Final — Regresión Completa, Tier 5 Hardening & Chrome DevTools QA

- [x] **TASK-067-56 (`M6` · Suite Técnica Completa & Tier 5):** Ejecutar `npx tsc --noEmit`, suite Vitest completa (`SPEC-066` + `SPEC-067` al 100%), suite Playwright `SPEC-067` (Tiers 1–4) y hardening adversarial Tier 5.
  - *Archivos:* Reporte de verificación y `specs/067-erp-ux-055-105-remediation/tasks.md` (cierre tras QA).
  - *Acción:* Validar cero errores de compilación, cero regresiones en `SPEC-066` y 100% en E2E.
  - *Criterio QA:* `tsc --noEmit` = `0`, Vitest = `100% PASS`, Playwright = `100% PASS`.

- [x] **TASK-067-57 (`M6` · Auditoría Chrome DevTools MCP Desktop + Móvil `375px`):** Verificar en vivo en navegador (`1366×768` y `375×812`) todas las vistas modificadas (`Sidebar`, `ventas_b2b`, `compras_muelle`, `alistamiento`, `despachos`).
  - *Archivos:* Evidencia de auditoría final para `SPEC-067`.
  - *Acción:* Confirmar `0` errores en consola JS, `overflowX = 0` en móvil `375px`, breadcrumb `Compras & Logística`, ausencia de botones POS en rutas logísticas, badges `0` neutros, `EmptyState` con SVG y CTA, y jerarquía de botones en Despachos.
  - *Criterio QA:* `0` errores consola JS, `0` desbordamientos horizontales y 51/51 tickets marcados como completados.
