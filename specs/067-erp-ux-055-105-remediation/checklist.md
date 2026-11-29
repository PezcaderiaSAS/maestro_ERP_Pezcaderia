# Checklist de Control de Calidad — SPEC-067 (`ERP-UX-055` a `ERP-UX-105`)

Este checklist define los Quality Gates obligatorios para certificar los 51 tickets restantes del Master Backlog (`ERP-UX-055` a `ERP-UX-105`) sin regresiones sobre `SPEC-066`.

---

## Gate 1: Menú Lateral / Sidebar, RBAC & App Shell (`CH-SB-*`)

- [ ] **CH-SB-01 (`ERP-UX-055`):** En viewports de escritorio (`>= 1024px`), `useAppStore.sidebarOpen` inicializa en `true` (`w-64`, `256px` alineado con `App.tsx:121` `lg:pl-[284px]`), permitiendo colapso manual / `Ctrl+B` con tooltips visibles al hacer hover en estado colapsado (`w-16`).
- [ ] **CH-SB-02 (`ERP-UX-056`):** Los módulos se agrupan en exactamente 6 dominios padre mediante acordeón exclusivo (`max 1` dominio expandido a la vez), con subítems indentados (`pl-5`), paneles colapsados con `hidden` / `aria-hidden` para preservar compatibilidad RBAC (`<= 7` botones accesibles por sección) y actualización alineada de `src/tests/enterpriseSidebarUx.test.tsx:56`.
- [ ] **CH-SB-03 (`ERP-UX-057`):** `src/services/menuService.ts` centraliza el árbol de rutas permitidas (`getAllowedMenu`) y la guardia de acceso (`isRouteAuthorized`) usando el rol granular efectivo (`cajero`, `bodeguero`, `vendedor`, `supervisor`, `contador`, `administrativo`, `gerencia`, `admin`) sin colapsar `cajero` en `vendedor`; cualquier URL forzada no autorizada en `AppRouter` (incluyendo rutas multi-segmento como `#/finanzas/nomina`) renderiza `data-testid="rbac-403-view"`.
- [ ] **CH-SB-04 (`ERP-UX-058`):** El selector de Empresa/Sede permanece en la cabecera del Sidebar sin artefactos (`GOD_MODE`, `<Sparkles />`) y, al cambiar a un tenant que oculta la ruta actual en `tenantCfg.hiddenNavKeys`, redirige limpiamente a `dashboard`.
- [ ] **CH-SB-05 (`ERP-UX-059`):** El ítem activo del Sidebar presenta borde izquierdo de `3px–4px` en `#0EA5E9` (`border-l-4 border-l-[#0EA5E9]`) con fondo sutil (`bg-sky-500/15` oscuro / `bg-sky-50` claro) y texto/ícono de alto contraste (`>= 4.5:1`), sin rojo de alerta.
- [ ] **CH-SB-06 (`ERP-UX-060`):** El 100% de íconos Lucide del Sidebar usa `strokeWidth={1.5}`, alineación vertical centrada y metáforas únicas sin colisión (`Briefcase` para `ventas_b2b`, `Store` para `portal_b2b`, `UserCog` para `rrhh`).
- [ ] **CH-SB-07 (`ERP-UX-061`):** El pie fijo (`mt-auto shrink-0`, `sidebar-footer`) ancla `Configuración & Roles` (`nav-superadmin` / preferencias), el perfil del usuario activo (`currentUser.nombre`, `currentUser.rol`) y `#sidebar-btn-logout`.
- [ ] **CH-SB-08 (`ERP-UX-062`):** En altura `720px`, el contenedor `<nav>` central aplica `overflow-y-auto` con scrollbar fino (`.sidebar-visible-scroll`) sin desplazar el Sticky Footer ni la página principal.
- [ ] **CH-SB-09 (`ERP-UX-063`):** Las etiquetas simplificadas del Sidebar muestran exactamente `'Preventas (Kanban)'`, `'Portal HORECA'` y `'Ventas B2B'` sin truncamientos a `240px`.
- [ ] **CH-SB-10 (`ERP-UX-064`):** El Sidebar soporta navegación completa por teclado (`Tab`, `ArrowUp`, `ArrowDown`, `Home`, `End`, `Enter`/`Space`), anillo `:focus-visible`, `aria-expanded` en acordeones y `aria-current="page"` en la ruta activa.

---

## Gate 2: Ventas B2B — Aislamiento Multi-Tenant, Catch Weight, Listas de Precio & UI (`CH-B2B-*`)

- [ ] **CH-B2B-01 (`ERP-UX-065`, `ERP-UX-066`, `ERP-UX-072`):** En `B2BQuotationView.tsx` y `PricingView.tsx` (`Mesa B2B POS`), para el vertical `seafood` hay cero ocurrencias de `cli-constructora-oriente`, `cli-ferreteria-el-martillo`, `HERR-TALADRO-750W`, `ABRA-DISCO-45`, `CONTRATISTA` o `entrega en obra`.
- [ ] **CH-B2B-02 (`ERP-UX-067`):** `ConvertToPosModal.tsx` puebla el selector de bodegas dinámicamente desde `useWarehouseStore.bodegas` (o fallbacks de cuarto frío en `seafood`), eliminando `Bodega Central Ferretería`, `Patio de Materiales Pesados` y `Almacén Auxiliar de Tornillería`.
- [ ] **CH-B2B-03 (`ERP-UX-068`, `ERP-UX-069`, `ERP-UX-070`, `ERP-UX-071`):** `prefacturaService`, `localDb` (preservando `load`/`save`/`remove` globales 100% retrocompatibles y añadiendo helpers opt-in `loadForTenant`/`saveForTenant`), `useAuthStore.switchTenant` y `B2BExternalSalesView` aíslan catálogos, preventas, plantillas y clientes por `tenantId` / vertical; cambiar desde `tenant-03` hacia cualquier tenant pesquero restaura datos de pescadería sin residuos de ferretería.
- [ ] **CH-B2B-04 (`ERP-UX-073`, `ERP-UX-074`, `ERP-UX-075`, `ERP-UX-076`):** `B2BProductCatalogStep` expone las 3 modalidades (`CATCH_WEIGHT_PIEZAS`, `PESO_DIRECTO` con kg decimales, `UNIDADES_FIJAS`), permite input numérico directo `> 0`, previsualiza `piezas * promedioGramos / 1000` con 3 decimales y descuenta `stockReserved` (`Math.max(0, stockFisico - stockReserved)`) bloqueando sobreventa.
- [ ] **CH-B2B-05 (`ERP-UX-077`, `ERP-UX-078`, `ERP-UX-079`, `ERP-UX-080`):** Los subtotales B2B redondean a entero COP (`Math.round(...)`) según modalidad, diferencian `und` vs `~ kg nominales`, corrigen el doble signo `$$` con `tabular-nums`, permiten decimales (`step="0.1"`) en `B2BItemConfiguratorModal` con peso nominal por SKU (sin `0.45` fijo) y propagan Catch Weight en `B2BQuotationService` persistido por `tenantId`.
- [ ] **CH-B2B-06 (`ERP-UX-081`, `ERP-UX-082`, `ERP-UX-083`, `ERP-UX-084`, `ERP-UX-085`):** La resolución de precios B2B y HORECA soporta `ESPECIAL`, cruza `lastClientPrices`, `promocion_activa` e inventario vivo (`useInventoryStore.products`), recalcula `cartItems` automáticamente al cambiar de cliente en Paso 1 (`onSelectCliente: (Cliente | null) => void`), bloquea precios `<= 0` y valida margen mínimo vía `differentialPricingService`.
- [ ] **CH-B2B-07 (`ERP-UX-086`):** Los 3 pasos de `B2BExternalSalesView` usan paleta Dark Glassmorphism V8 60-30-10 (`#0B1120` / `#111827` / `#0EA5E9`, cero tarjetas `bg-white`) con contraste WCAG AA y el modal de configuración Catch Weight se monta en `document.body` vía `createPortal`.

---

## Gate 3: Bloqueos de Navegación / Dead Ends (`CH-DE-*`)

- [ ] **CH-DE-01 (`ERP-UX-087`):** En Paso 2 de `/ventas_b2b`, existe un Sticky Footer (`sticky bottom-0`) con subtotal a la izquierda y botón `[ Avanzar a Resumen (Paso 3) ]` a la derecha (`disabled` cuando carrito vacío), y el tab `[3. Resumen]` muestra estado visual activo/habilitado cuando hay `>= 1` ítem.
- [ ] **CH-DE-02 (`ERP-UX-088`):** El catálogo B2B usa virtualización de filas fijas sin dependencias externas (`useVirtualGrid` con fallback `DEFAULT_CONTAINER_HEIGHT = 460` en JSDOM), manteniendo `<= 30` tarjetas en el DOM incluso con `>= 5.000` SKUs y tiempo de respuesta `< 100ms` en clics de Sidebar/Topbar.
- [ ] **CH-DE-03 (`ERP-UX-089`):** El botón del Stepper `[3. Resumen]` muestra `cursor-not-allowed` cuando el carrito está vacío (`aria-disabled="true"`) y, al hacer clic, dispara Toast no bloqueante: `'Agregue al menos un producto para continuar'`.
- [ ] **CH-DE-04 (`ERP-UX-090`):** La cabecera de `B2BExternalSalesView` incluye botón secundario/rojo `[ Cancelar Pedido ]`; al confirmar en modal, vacía carrito/cliente/observaciones y restablece `/ventas_b2b` al Paso 1 (o redirige según elección).
- [ ] **CH-DE-05 (`ERP-UX-091`):** Al desmontar `B2BExternalSalesView` sin haber finalizado el pedido, `useEffect` cleanup reinicia el flujo al Paso 1 y limpia el estado transitorio no confirmado.

---

## Gate 4: Compras en Muelle (`CH-MUE-*`)

- [ ] **CH-MUE-01 (`ERP-UX-092`):** En Paso 1/2 sin recepciones liquidadas en la sesión, el KPI `TOTAL COMPRAS` muestra `'Pendiente'` sin signo `$ 0` desalineado; al liquidar en Paso 3, muestra el total COP formateado.
- [ ] **CH-MUE-02 (`ERP-UX-093`):** El selector de proveedor en Paso 1 muestra `Nombre_Proveedor (NIT)` completo con `title` y autocompleta `Razón Social / Identificación` en un `<input readOnly />` (eliminando el texto estático `'Ningún proveedor seleccionado'`).
- [ ] **CH-MUE-03 (`ERP-UX-094`):** Si `tipoConservacion === 'FRESCO'` y `temperaturaCava > 4.0`, `evaluarSemaforoTermico` marca `ALERTA_CRITICA` (`color: 'rose'`, `permitido: false`, `requiereOverride: true`), `Step1FurgonCadenaFrio` + `DockReceivingWizard` deshabilitan estrictamente `[CONTINUAR A BÁSCULA]` y el paso 2 del Stepper (salvo código válido de supervisor o rechazo con auditoría), y M4 migra intencionalmente `dockPurchasesReceiving.schema.test.ts` y `dockAtomicComponents.test.tsx`.
- [ ] **CH-MUE-04 (`ERP-UX-095`):** Al pulsar `[CONTINUAR A BÁSCULA]` con Paso 1 válido, el Stepper avanza al Paso 2, Paso 1 se desmonta (cero registros duplicados) y la vista ejecuta scroll al tope superior (`scrollTop = 0`).
- [ ] **CH-MUE-05 (`ERP-UX-096`):** En `/compras_muelle`, el Topbar global oculta `Kanban Caja` y `Facturar POS` y muestra completo el breadcrumb `Compras & Logística / Compras en Muelle`.
- [ ] **CH-MUE-06 (`ERP-UX-097`):** El botón `[+ Nuevo Proveedor]` (sin doble `+`) abre modal compacto con `Nombre`, `NIT` y `Tipo`; al guardar, preserva temperatura/placa digitadas y autoselecciona el nuevo proveedor leyendo el estado fresco del store sin *stale closure*.
- [ ] **CH-MUE-07 (`ERP-UX-098`):** El Stepper de Muelle muestra numeración `1, 2, 3`, barra conectora de progreso, contraste WCAG AA (`>= 4.5:1`) en pasos inactivos y jerarquía visual que no compite con `[+ Nuevo Proveedor]`.
- [ ] **CH-MUE-08 (`ERP-UX-099`):** El campo `Fecha de Faena / Captura` usa `<input type="date" />` nativo con valor inicial `hoy - 1 día` en hora local.
- [ ] **CH-MUE-09 (`ERP-UX-100`):** Las tarjetas KPI de recepción (`FURGONES RECIBIDOS`, `KILOS NETOS`, `TOTAL COMPRAS`) usan `tabular-nums` y `KILOS NETOS` se formatea en español colombiano a 2 decimales (`0,00 kg`).

---

## Gate 5: Alistamiento & Despachos + Header Logístico (`CH-LOG-*`)

- [ ] **CH-LOG-01 (`ERP-UX-101`):** El breadcrumb de `alistamiento`, `despachos`, `compras_muelle`, `compras` y `metricas_otif` muestra `'Compras & Logística'` sincronizado con el menú lateral y `max-w-[168px] 2xl:max-w-none`, manteniendo intacto `enum RouteDomain` y `appRoute.test.ts`.
- [ ] **CH-LOG-02 (`ERP-UX-102`):** En todas las rutas de `LOGISTICS_WMS_ROUTES`, `EnterpriseTopbar` omite `#topbar-btn-comandas-kanban` y `#topbar-btn-facturar-pos`.
- [ ] **CH-LOG-03 (`ERP-UX-103`):** En `DispatchView`, todo badge con contador `0` se renderiza en gris neutro Slate 600 (`bg-slate-600 text-slate-200`), activando colores vivos únicamente si `count > 0`; `src/App.tsx` calcula `activeRoutesCount` en vivo desde `deliveryRouteService` y `EnterpriseSidebar` oculta badges `0` vía `undefined` (según `enterpriseSidebar.test.tsx:28-47`, o Slate 600 si se muestra `0`).
- [ ] **CH-LOG-04 (`ERP-UX-104`):** `src/components/ui/EmptyState.tsx` existe como componente reutilizable (SVG sutil `opacity-50`, título, subtítulo, CTAs `>= 44px`) y se renderiza en `AlistamientoBodegaView` y en las 4 pestañas de `DispatchView` (`PEDIDOS_LISTOS`, `RUTAS_ACTIVAS`, `RUTAS_LIQUIDADAS`, `GOBERNANZA_OTIF`).
- [ ] **CH-LOG-05 (`ERP-UX-105`):** En la cabecera de `DispatchView`, `[App Conductor PWA]` usa estilo secundario `outline`/`ghost` con icono `Smartphone`, y `[+ Nueva Hoja de Ruta]` usa relleno sólido en color acento 10% (`#0EA5E9`) sin gradiente índigo competidor.

---

## Gate 6: Cobertura Automatizada E2E & Regresión (`CH-E2E-*`)

- [ ] **CH-E2E-01:** `npx tsc --noEmit` finaliza con código de salida `0` (0 errores TypeScript).
- [ ] **CH-E2E-02:** La suite Vitest existente (incluyendo `src/tests/e2e/spec066/*`, `appRoute.test.ts`, `b2bProductCatalogStep.test.tsx`, `purchasesReceivingView.test.tsx`, `dispatchView.test.tsx` y `enterpriseSidebar*.test.tsx`) pasa al 100% sin regresiones.
- [ ] **CH-E2E-03:** Las nuevas pruebas unitarias/integración de `SPEC-067` (M2–M5) pasan al 100%.
- [ ] **CH-E2E-04:** La nueva suite automatizada Playwright (`tests/e2e/spec067-*.spec.ts`) valida de extremo a extremo los 5 flujos modificados (`Sidebar/RBAC`, `Ventas B2B + Multi-Tenant/Catch Weight`, `Bloqueos de Navegación/5000+ SKUs`, `Compras en Muelle HACCP` y `Alistamiento & Despachos`) y pasa al 100%.

---

## Gate 7: Verificación en Navegador Vivo & Chrome DevTools MCP (`CH-DEV-*`)

- [ ] **CH-DEV-01 (Desktop `1366×768`):** Sidebar expandido por defecto, acordeón 1-abierto, Sticky Footer visible, Topbar sin POS en vistas logísticas y breadcrumb `Compras & Logística` sin recorte, B2B Dark Glassmorphism + Sticky Footer, Muelle HACCP bloqueando `> 4.0°C`, Despachos con badges neutros en `0`, `EmptyState` y jerarquía de botones.
- [ ] **CH-DEV-02 (Móvil `375×812`):** `overflowX === 0` en todas las vistas modificadas (`dashboard`, `ventas_b2b`, `compras_muelle`, `alistamiento`, `despachos`), targets táctiles `>= 44px` y modales portalizados sin recorte horizontal.
- [ ] **CH-DEV-03 (Consola JS):** `0` errores y `0` warnings críticos en consola JS durante toda la sesión interactiva.
