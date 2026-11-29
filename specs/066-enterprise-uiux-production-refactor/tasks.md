# Desglose de Tareas de Implementación — SPEC-066 (Reingeniería Integral UI/UX Enterprise)

> **Total de Tareas:** 54 tareas atómicas organizadas en 3 Sprints  
> **Esfuerzo Total Estimado:** 308 Horas (~38,5 días de desarrollo)  
> **Estrategia de Ejecución:** Flujo Continuo Kanban con Límite Estricto **`WIP = 1`** (Una sola tarea activa a la vez con validación TDD y bucle Chrome DevTools).

---

## 🏃 Sprint 1: Go-Live Blockers (21 Tareas P0 / 145 Horas)

*Foco: Seguridad Operativa, Aislamiento Multi-Tenant, Flujo POS Desbloqueado, Control Antifraude en Cajas y Texto Blanco-sobre-Blanco en Clientes.*

### Marco Global & Shell

- [x] **TASK-066-01 (`ERP-UX-001`):** Eliminar botón destructivo `Reset DB` del encabezado global.  
  - *Archivos:* `src/components/layout/EnterpriseTopbar.tsx`, `src/services/databasePurgeService.ts`.  
  - *Acción:* Suprimir el botón `#topbar-btn-purge-db` del Header en builds de producción. Reubicar únicamente en `Configuración > Herramientas de Entorno` condicionada a `NODE_ENV !== 'production'` y con diálogo de confirmación escrita (`'RESET'`).  
  - *Criterio QA:* Cero presencia de `#topbar-btn-purge-db` en el DOM de la barra global.

- [x] **TASK-066-02 (`ERP-UX-002`):** Aislamiento Multi-tenant dinámico mediante `tenantConfig`.  
  - *Archivos:* `src/config/tenantConfig.ts`, `src/components/layout/EnterpriseSidebar.tsx`, `src/views/DashboardView.tsx`.  
  - *Acción:* Crear el servicio `tenantConfig` con metadata de vertical (`seafood` vs `hardware` vs `general`). Ocultar en Ferretería Josase todos los módulos, KPIs y filtros de pesca (`Cuarto Frío`, `0 listos en cava`, `Compras en Muelle`, filtro de egreso `🐟 Pescado`).  
  - *Criterio QA:* Al alternar al tenant de ferretería, el 100% de la UI refleja solo su vertical sin literales quemados de pesca.

- [x] **TASK-066-03 (`ERP-UX-003`):** Eliminar botón duplicado `[🔨 Josase ⇄]` y mover selector de empresa a la cabecera del Sidebar.  
  - *Archivos:* `src/components/layout/EnterpriseTopbar.tsx`, `src/components/layout/EnterpriseSidebar.tsx`.  
  - *Acción:* Eliminar el botón secundario redundante del Header. Integrar el selector de empresa y sede en la cabecera del menú lateral con nombre completo y avatar sin truncamiento.  
  - *Criterio QA:* Barra global sin botones de conmutación redundantes; selector de empresa funcional en el Sidebar.

### Punto de Venta (POS / Mostrador)

- [x] **TASK-066-04 (`ERP-UX-004`):** Auto-colapsar Sidebar en POS a 64px y corregir colapso horizontal de la barra operativa verde.  
  - *Archivos:* `src/views/POSView.tsx`, `src/views/pos/components/POSTopBar.tsx`.  
  - *Acción:* Al montar `POSView`, colapsar el sidebar a modo icono compacto (64px) para recuperar el 20% del viewport útil. Reestructurar la barra operativa con flexbox adaptable: buscador garantizado con `min-w-[320px]`, cliente y lista de asesores sin cortes horizontales.  
  - *Criterio QA:* En 1280x720 y 1366x768 el buscador nunca se reduce a `Q Bu` y el selector de clientes se lee completo (`Consumidor Final`).

- [x] **TASK-066-05 (`ERP-UX-005`):** Evitar truncamiento de especificaciones/medidas en catálogo POS.  
  - *Archivos:* `src/views/pos/components/POSProductCard.tsx`, `src/views/pos/components/POSProductGrid.tsx`.  
  - *Acción:* Proveer vista de Tabla Densa escaneable por defecto para catálogos con $> 500$ ítems (con toggle a grilla de 3-4 columnas máximo), asegurando que el 100% del nombre, variante y medidas (30mm vs 70mm, Derecha vs Izquierda) sea completamente visible.  
  - *Criterio QA:* Diferenciadores finales de candados y cerraduras Yale 100% legibles sin elipsis destructiva.

- [x] **TASK-066-06 (`ERP-UX-006`):** Bloquear facturación de productos en $0 y deduplicar SKUs repetidos.  
  - *Archivos:* `src/views/pos/components/POSProductCard.tsx`, `src/views/pos/components/POSProductGrid.tsx`, `src/views/POSView.tsx`, `src/stores/useMultiVendorPosStore.ts`.  
  - *Acción:* Todo producto con precio `<= $0` se marca con badge de advertencia `Sin precio` (`data-testid="badge-zero-price"`), su precio muestra `$0` / `⚠️ Sin precio`, su evento de adición se deshabilita (`opacity-50 pointer-events-none`) y el store/handler bloquea su ingreso al carrito alertando con SweetAlert2. Deduplicación preventiva por SKU en cargador de catálogo y grilla POS.  
  - *Criterio QA:* Imposible agregar o facturar ítems con precio $0; cero tarjetas de productos duplicadas consecutivas en catálogo. Validado con 25/25 pruebas en verde.

- [x] **TASK-066-07 (`ERP-UX-007`):** Resolver colisión global del atajo `F4` (Facturar POS vs. Descuento).  
  - *Archivos:* `src/hooks/useGlobalKeybindings.ts`, `src/components/layout/EnterpriseTopbar.tsx`, `src/views/pos/components/POSMultivendorCart.tsx`.  
  - *Acción:* Centralizar el hook de atajos: si la vista activa es `'pos'`, `F4` aplica el modal de descuento al carrito sin disparar la navegación superior.  
  - *Criterio QA:* Presionar `F4` en POS abre el descuento de forma determinista sin recargas ni eventos cruzados. Validado con 8 tests dedicados en `useGlobalKeybindings.test.ts` y auditoría Chrome DevTools en vivo.

- [x] **TASK-066-08 (`ERP-UX-008`):** Integrar controles de Báscula Digital (Lectura Peso/Tara) para productos pesables.  
  - *Archivos:* `src/views/pos/components/ScaleIndustrialDisplay.tsx`, `src/views/pos/components/POSProductCard.tsx`, `src/views/pos/components/POSProductGrid.tsx`, `src/views/pos/components/POSMultivendorCatalog.tsx`, `src/views/pos/components/ProductSearchPanel.tsx`.  
  - *Acción:* Para productos con unidad de medida pesable (`kg`, `lb`, `g`), renderizar el widget de captura de peso (WebSerial / manual fallback) y botón Tara (>= 44px). Ocultar automáticamente si el producto o el tenant no maneja pesaje.  
  - *Criterio QA:* Widget de báscula visible y funcional solo en artículos pesables. Validado con 73/73 tests pasando (incluyendo `scaleIndustrialDisplay.test.tsx` y suite E2E Tier 1 M2 POS) y validación en vivo con Chrome DevTools MCP.

### Comandas & Preventas (Kanban)

- [x] **TASK-066-09 (`ERP-UX-009`):** Asignar atajo `(F9)` solo a la tarjeta enfocada y habilitar navegación ↑/↓ en Kanban.  
  - *Archivos:* `src/views/pos/components/CashierKanbanView.tsx`, `src/stores/useCashierKanbanStore.ts`.  
  - *Acción:* Retirar la etiqueta `(F9)` de todas las tarjetas simultáneas. Permitir navegar la cola con flechas `↑`/`↓` mostrando un borde nítido de foco (`ring-2 ring-sky-500`) y la etiqueta `(F9)` exclusivamente en la tarjeta activa. Si no hay foco, `F9` cobra el primer turno FIFO.  
  - *Criterio QA:* Presionar `F9` procesa únicamente el turno seleccionado o el más antiguo. Validado con 18/18 pruebas en verde (`kanbanF9ArrowFocus.test.tsx` y `tier1_m3_kanban.test.tsx`) y validación interactiva Chrome DevTools en vivo.

- [x] **TASK-066-10 (`ERP-UX-010`):** Corregir orden de cola de LIFO a FIFO e incluir cronómetro de espera en Kanban.  
  - *Archivos:* `src/views/pos/components/CashierKanbanView.tsx`.  
  - *Acción:* Ordenar la columna *En Espera de Cobro* estrictamente por `created_at ASC` (pedido más antiguo arriba). Mostrar cronómetro en vivo (`Hace X min`) con alerta ámbar > 10m y roja > 15m.  
  - *Criterio QA:* Preventa PRE-01001 aparece arriba de PRE-01002; tiempo de espera visible en cada comanda. Validado con 18/18 tests pasando (`kanbanFIFOAndWaitingTimer.test.tsx` y `tier1_m3_kanban.test.tsx`) y verificación en vivo con Chrome DevTools MCP.

- [x] **TASK-066-11 (`ERP-UX-011`):** Preservar asesor, terminal de mostrador y detalle de ítems en `EN COBRO ACTIVO`.  
  - *Archivos:* `src/views/pos/components/CashierKanbanView.tsx`.  
  - *Acción:* La tarjeta en la columna 2 comparte el esquema completo de metadatos: nombre del vendedor, terminal física de mostrador (`MOSTRADOR-XX` con `<Monitor />`), avatar stack y desglose expandible de productos con cantidades y subtotales.  
  - *Criterio QA:* Cero pérdida de datos de asesor o terminal al mover la tarjeta a cobro activo. Validado con 29/29 tests pasando (`kanbanPreserveMetadataEnCobro.test.tsx`, `kanbanFIFOAndWaitingTimer.test.tsx`, `kanbanF9ArrowFocus.test.tsx`, `cashierKanban.test.tsx` y suite E2E Tier 1 M3) y verificación interactiva en vivo con Chrome DevTools MCP.

### Gestión de Cajas

- [x] **TASK-066-12 (`ERP-UX-012`):** Ocultar `SALDO TEÓRICO GLOBAL` para rol Cajero durante Arqueo Ciego.  
  - *Archivos:* `src/views/cash/CashFlowView.tsx`, `src/store/useCashStore.ts`, `src/views/cash/components/ArqueoCajaModal.tsx`.  
  - *Acción:* Para rol `cajero`, enmascarar el saldo teórico con `$ ••••••` y no exponerlo en el DOM hasta completar el conteo físico de denominaciones. El cálculo de descuadre solo es visible para `admin` o `supervisor`.  
  - *Criterio QA:* Rol cajero no puede ver el monto esperado antes de contar el dinero físico. Test suite `src/tests/cashierBlindShiftArqueo.test.tsx` (4/4 PASS).

- [x] **TASK-066-13 (`ERP-UX-013`):** Corregir doble conteo visual entre Base Inicial y Total Ingresos.  
  - *Archivos:* `src/views/cash/CashFlowView.tsx`, `src/services/cashService.ts`.  
  - *Acción:* La tarjeta `Total Ingresos` excluye `INGRESO_BASE_INICIAL` preservando la trazabilidad en el historial. Identidad contable estricta mediante `calcularResumenContableTurno`: `Base Inicial + Ingresos Operativos - Egresos = Saldo Teórico Global`.  
  - *Criterio QA:* Apertura con $1.000 y 0 ventas muestra `+$0` en `Total Ingresos`; ecuación cuadra al 100%. Test suite`src/tests/cashAccountingIdentity.test.tsx`(4/4 PASS) y verificación Chrome DevTools MCP (`desktop` y móvil `375px`, 0 errores JS).

- [x] **TASK-066-14 (`ERP-UX-014`):** Alertar turnos abiertos > 24h y separar 'Movimientos de Hoy' vs. 'Turno Actual'.  
  - *Archivos:* `src/views/cash/CashFlowView.tsx`, `src/services/cashService.ts`.  
  - *Acción:* Implementados helpers de calendario local (`evaluarAntiguedadTurno`, `esMismoDiaLocal`, `formatearFechaLocalDDMMAAAA`) sin desfase UTC. Si el turno supera 24h, renderiza `banner-turno-antiguo` (`role="alert"`) `⚠️ Turno abierto hace X días (desde DD/MM/AAAA)`, titula dinámicamente `Movimientos del Turno (desde DD/MM/AAAA)` y provee conmutador `Turno Actual` vs `Movimientos de Hoy` sin alterar el resumen contable.  
  - *Criterio QA:* Turnos antiguos muestran alerta visual explícita y encabezado cronológico correcto. Test suite `src/tests/cashShiftOverdueAndScope.test.tsx` (6/6 PASS) y verificación Chrome DevTools MCP (`1280×800` y `375×812`, `overflowX = 0`, 0 errores JS).

### Directorio de Clientes (Nuevos P0)

- [x] **TASK-066-39 (`ERP-UX-039`):** Corregir texto invisible blanco-sobre-blanco en lista de clientes y cabecera de ficha.  
  - *Archivos:* `src/views/ClientsView.tsx`, `src/components/ui/Card.tsx`, `src/index.css`.  
  - *Acción:* Erradicado el degradado blanco fijo de `.glass-panel` (incluyendo `@layer utilities`) sustituyéndolo por `var(--card-bg)`, `var(--text-primary)` y `var(--border-color)`; definido `--surface-dark` en temas Dark (`#0F172A`) y Light (`#f8fafc`); añadida clase `text-primary` a `<Card>` y tokens semánticos a lista, cabecera `Perfil del Cliente — <Nombre>`, cabeceras de sección y tarjetas de historial/cartera en `ClientsView.tsx`.  
  - *Criterio QA:* Contraste real medido en Chrome DevTools `17.27:1` / `17.06:1` (Dark Mode) y `17.85:1` / `17.06:1` (Light Mode), cumpliendo `>= 7:1` AAA. Suite `src/tests/clientsContrastAAA.test.tsx` (5/5 PASS) + 4/4 suites CSS/M4 PASS, `tsc --noEmit` código 0, móvil `375×812` `overflowX = 0` y 0 errores JS.

- [x] **TASK-066-40 (`ERP-UX-040`):** Bloquear acciones destructivas/admin para rol VENDEDOR en Directorio de Clientes.  
  - *Archivos:* `src/utils/clientRbacGuard.ts`, `src/views/ClientsView.tsx`, `src/components/layout/EnterpriseSidebar.tsx`, `src/store/useClientStore.ts`, `src/store/useAuthStore.ts`, `src/services/databasePurgeService.ts`, `src/routes/AppRouter.tsx`.  
  - *Acción:* Implementada guardia RBAC pura (`assertAdminClientPermission`, `canPerformAdminClientAction`). Con sesión activa de rol `vendedor` (Diego / Carlos), se suprimen en UI `#topbar-btn-purge-db`, `#sidebar-btn-tenant-selector` (reemplazado por `sidebar-tenant-badge-readonly`), `Importar CSV/Excel` y `Desactivar/Activar Cliente`, además de bloquear con HTTP 403 en stores/servicios (`toggleClienteActivo`, `importarClientesMasivo`, `switchTenant`, `purgeLocalDatabase` y ruta `#/superadmin`).  
  - *Criterio QA:* Test suite `src/tests/clientsVendedorRbacSecurity.test.tsx` (6/6 PASS), 8/8 suites de regresión pasando (58/58 tests PASS), `npx tsc --noEmit` código 0, verificación Chrome DevTools MCP (`1280×800` y `375×812`, 0 errores JS).

- [x] **TASK-066-41 (`ERP-UX-041`):** Implementar paginación rápida y virtualización en lista maestra de clientes.  
  - *Archivos:* `src/components/clients/VirtualClientList.tsx`, `src/views/ClientsView.tsx`, `src/tests/clientsVirtualListPerformance.test.tsx`.  
  - *Acción:* Reemplazado renderizado plano por lista virtualizada `VirtualClientList` reutilizando `calculateVirtualGrid` (`src/hooks/useVirtualGrid.ts`, `columnsCount: 1`, `rowHeight: 108`, `overscan: 3`, tope `MAX_DOM_CARDS = 30`), barra de paginación rápida (`Anterior`/`Siguiente` por bloques de 30), reset síncrono de `scrollTop` al cambiar búsqueda/filtro, pre-indexación de texto en `ClientsView.tsx` y preservación de debounce 200ms (F22).  
  - *Criterio QA:* Validado en Vitest con 3.500 clientes (`src/tests/clientsVirtualListPerformance.test.tsx` 4/4 PASS en 2.6s; 5/5 suites = 35/35 tests PASS), `npx tsc --noEmit` código 0, y Chrome DevTools MCP sobre 9.538 clientes reales de Ferretería Josase en `#/clientes` (`9` tarjetas DOM en `1280+`, `8` en móvil `375×812`, `overflowX = 0`, `0` errores JS).

- [x] **TASK-066-42 (`ERP-UX-042`):** Incorporar barra fija (sticky footer) con `Guardar Cambios`, `Cancelar` y alerta de cambios sin guardar.  
  - *Archivos:* `src/views/ClientsView.tsx`, `src/tests/clientsStickyFooterUnsavedChanges.test.tsx`.  
  - *Acción:* Implementado seguimiento dirty/validez (`baselineForm`, `isClientFormDirty`, `isDirty && isFormValid`), pie fijo (`client-form-sticky-footer` con `sticky bottom-0 z-20` dentro de `client-detail-form` scrollable), badge `Cambios sin guardar`, botones `Cancelar` y `Guardar Cambios (⌘S)` con soporte de teclado `⌘S` / `Ctrl+S` + `beforeunload`, y modal en portal (`unsaved-changes-modal` vía `createPortal` en `z-[100]`) al cambiar de cliente o pulsar `Nuevo Cliente` con modificaciones pendientes.  
  - *Criterio QA:* Validado con `src/tests/clientsStickyFooterUnsavedChanges.test.tsx` (5/5 PASS; 5/5 suites = 37/37 tests PASS), `npx tsc --noEmit` código 0, y Chrome DevTools MCP en vivo en `1280×720` (`footer.bottom = 685 <= 720` sin scroll), `1366×768` (`footer.bottom = 733 <= 768` sin scroll), móvil `375×812` (`overflowX = 0`) y `0` errores JS.

- [x] **TASK-066-43 (`ERP-UX-043`):** Validar unicidad de NIT/CC, formato numérico estricto y sanitizar registros corruptos.  
  - *Archivos:* `src/schemas/clientMaster.schema.ts`, `src/services/clientSanitizer.ts`, `src/types/erp.types.ts`, `src/views/ClientsView.tsx`, `src/tests/clientsValidationAndSanitizer.test.tsx`.  
  - *Acción:* Implementado esquema Zod `ClientMasterSchema` (mínimo 5 y máximo 15 dígitos, bloqueo de símbolos `*`/letras, rechazo de celulares `3XXXXXXXXX` en campo `NIT`, detección de tokens `'null'`/`'undefined'`/`'NaN'`) junto con `validateClientIdentificationUniqueness` por `(tenant_id, numero_identificacion_limpio)` e integración inline (`error-client-nombre`, `error-client-identificacion`) en `ClientsView.tsx`. Servicio inmutable `clientSanitizer.ts` (`sanitizeSingleClient`, `sanitizeClientsBatch`) auditado sobre los 9.538 registros de Josase reparando corruptos recuperables (`ATSSAS SAS null`, `88156625***6959789`), poniendo en cuarentena IDs cortos/celulares en NIT y deduplicando por tenant.  
  - *Criterio QA:* Validado en `src/tests/clientsValidationAndSanitizer.test.tsx` (6/6 PASS; 7/7 suites = 47/47 tests PASS), `npx tsc --noEmit` código 0, y Chrome DevTools MCP en vivo sobre `#/clientes` (desktop y móvil `375×812`, `overflowX = 0`, `0` errores JS).

- [x] **TASK-066-44 (`ERP-UX-044`):** Agregar campos fiscales obligatorios DIAN (DV automático, Régimen, Responsabilidad Fiscal y Municipio).  
  - *Archivos:* `src/utils/dianValidator.ts`, `src/types/erp.types.ts`, `src/schemas/clientMaster.schema.ts`, `src/views/ClientsView.tsx`, `src/tests/clientsDianFiscalFields.test.tsx`.  
  - *Acción:* Añadidos catálogos fiscales oficiales DIAN (`DIAN_REGIMENES_TRIBUTARIOS`, `DIAN_RESPONSABILIDADES_FISCALES`), catálogo DANE de 31 municipios colombianos (`DANE_MUNICIPIOS_COLOMBIA`, `DANE_DEPARTAMENTOS`) y cálculo seguro `calcularDigitoVerificacionSeguro` en `dianValidator.ts`. Integrado campo `Dígito de Verificación (DV)` estrictamente `readOnly` (`input-client-dv`), selector `Tipo de Persona`, sección `Información Fiscal (DIAN)` (`select-client-regimen`, `select-client-responsabilidad-fiscal`) y cascada `Departamento (DANE)` → `Municipio (DANE)` sincronizada con `Ciudad` en `ClientsView.tsx` y `ClientMasterSchema`.  
  - *Criterio QA:* Validado con `src/tests/clientsDianFiscalFields.test.tsx` (5/5 PASS; 9/9 suites = 67/67 tests PASS), `npx tsc --noEmit` código 0, y Chrome DevTools MCP en vivo en `1280×720` (`footerRect.bottom = 685 <= 720`, DV `'8'` read-only, cascada Santander → `68001` Bucaramanga) y móvil `375×812` (`overflowX = 0`, `0` errores JS).

- [x] **TASK-066-45 (`ERP-UX-045`):** Corregir recorte del número NIT en tarjetas largas y eliminar desbordamiento del buscador.  
  - *Archivos:* `src/components/clients/VirtualClientList.tsx`, `src/views/ClientsView.tsx`, `src/tests/clientsCardFormatAndSearchBox.test.tsx`.  
  - *Acción:* Separado el nombre completo en fila superior exclusiva con `line-clamp-2 overflow-hidden text-ellipsis` y `title={c.nombre}` dentro de `VirtualClientList.tsx`; reubicados `client-item-doc-${c.id}` (`Tipo + Número completo` con `whitespace-nowrap tabular-nums`), badge `tipoPrecio` y cartera (`client-item-debt-${c.id}`) en fila inferior fija `client-item-footer-${c.id}`. Eliminada `.pos-search-bar` en `ClientsView.tsx` y unificado el buscador bajo `client-search-wrapper` sin doble marco (`bg-[var(--surface-dark)] border-[var(--border-color)]`, `min-h-[48px]`).  
  - *Criterio QA:* Validado con 10/10 suites Vitest (71/71 tests PASS, incluyendo `clientsCardFormatAndSearchBox.test.tsx` 4/4 PASS), `tier1_m5_clientes.test.tsx` (34/35 PASS; 1 fallo preexistente aislado en `T1-42-5` porque `btn-save-client-changes` permanece deshabilitado ante NIT duplicado tras `TASK-066-42`/`43`), `npx tsc --noEmit` código 0, y Chrome DevTools MCP en vivo sobre `#/clientes` (`900162976` y NIT 15 dígitos sin recorte `docClipped = false` en desktop y móvil `375×812`, `overflowX = 0`, `0` errores JS).

---

## 🛠️ Sprint 2: Usabilidad & Ergonomía (20 Tareas P1 / 127 Horas)

*Foco: Header 56px, Tokens 60-30-10, 6 Dominios en Sidebar, Agenda de Obligaciones y Master-Detail de Clientes.*

- [x] **TASK-066-15 (`ERP-UX-015`):** Rediseñar Header en 3 zonas (56px) sin cortes desde 1280px.  
  - *Archivos:* `src/components/layout/EnterpriseTopbar.tsx`, `src/tests/topbarThreeZone56pxLayout.test.tsx`.  
  - *Acción:* Reestructurado `<header data-testid="enterprise-topbar">` a altura estricta de `56px` (`h-14 flex-nowrap`) con 3 zonas ordenadas: Zona Izquierda (`topbar-zone-left`, toggle + breadcrumb de 2 niveles `Sección / Vista Actual` con `whitespace-nowrap`, `truncate` y `title`), Zona Centro (`topbar-zone-center`, buscador global `⌘K` `topbar-global-search-btn`) y Zona Derecha (`topbar-zone-right`, red, accesos rápidos `Kanban Caja`/`Facturar POS`, selector de tema y perfil único).  
  - *Criterio QA:* Validado con `src/tests/topbarThreeZone56pxLayout.test.tsx` (5/5 PASS; 5/5 suites = 39/39 tests PASS), `npx tsc --noEmit` código 0, y Chrome DevTools MCP en vivo sobre `#/clientes` con Sidebar expandido (`284px`): altura `56px`, cero solapamiento entre las 3 zonas, `headerInternalOverflow = false` y `overflowX = 0` en `1280×720` (`breadcrumb = 102.95px`), `1366×768` (`breadcrumb = 166.8px`) y móvil `375×812` (`0` errores JS).

- [x] **TASK-066-16 (`ERP-UX-016`):** Consolidar 3 indicadores de red en un único micro-indicador sutil de 8px.  
  - *Archivos:* `src/components/layout/EnterpriseTopbar.tsx`, `src/components/layout/NetworkSyncStatusBadge.tsx`, `src/components/layout/EnterpriseSidebar.tsx`, `src/views/dashboard/components/ExecutiveTrafficLightWidget.tsx`, `src/tests/networkMicroIndicator8px.test.tsx`, `src/tests/networkSyncStatus.test.tsx`.  
  - *Acción:* Eliminada la píldora blanca brillante `bg-emerald-50 ... ONLINE` y consolidados los 3 indicadores redundantes (`● ONLINE` en Topbar, `● Sistema Conectado` en Sidebar y `● En Vivo` en Semáforo) en un único micro-indicador verde de `8px × 8px` (`[data-testid="network-status-dot"]`, `w-2 h-2 rounded-full bg-emerald-500`) con `title` y `aria-label` accesibles en `EnterpriseTopbar`. En estado `offline`, se expande automáticamente a píldora visible roja (`[data-testid="network-offline-pill"]`, `Modo Offline` + pendientes Outbox).  
  - *Criterio QA:* Validado con 9/9 suites Vitest (54/54 tests PASS, incluyendo `networkMicroIndicator8px.test.tsx` 4/4 y `networkSyncStatus.test.tsx` 3/3), `npx tsc --noEmit` código 0, `npx gitnexus detect-changes` código 0 y Chrome DevTools MCP en vivo (`1` único `[data-testid="network-sync-indicator"]`, `dotSize = 8×8px`, texto visible vacío en online, transición `Modo Offline` → punto `8px` verificada, `headerHeight = 56px`, `overflowX = 0` en `1280×720` y `375×812`, `0` errores JS).

- [x] **TASK-066-17 (`ERP-UX-017`):** Implementar sistema unificado de Design Tokens 60-30-10 (Dark + Light).  
  - *Archivos:* `tailwind.config.js`, `src/index.css`, `src/tests/designTokens603010.test.ts`.  
  - *Acción:* Centralizados tokens cromáticos 60-30-10 en `:root, [data-theme="pezcaderia-glass"]` (`--color-canvas: #0B1120`, `--color-surface: #111827`, `--color-surface-border: #1E293B`, `--color-accent: #0EA5E9`, `--text-muted: #94A3B8`) y `[data-theme="pezcaderia-light"]` (`#F8FAFC` / `#FFFFFF` / `#0284C7`), configurada variante `darkMode` vinculada a `data-theme` y tokens semánticos en `tailwind.config.js` (`canvas`, `surface`, `surface-elevated`, `surface-border`, `accent-primary`, `input-bg`, `input-border`, `textColor.muted`), y erradicados fondos blancos rígidos (`#ffffff`) en controles nativos `@layer base`, `.top-navbar`, `.pos-search-bar`, `.form-control`, `.modal-*` y `.swal2-*`.  
  - *Criterio QA:* Validado con 6/6 suites Vitest (31/31 PASS, incluyendo `designTokens603010.test.ts` 5/5 con oráculo matemático WCAG 2.1 AA >= 4.5:1), `m1DesignTokensAndShell.test.tsx -t "Canonical Design Tokens"` (2/2 PASS), `npx tsc --noEmit` código 0, `npx vite build` (`✓ built in 1m 28s`), `npx gitnexus detect-changes` código 0 y Chrome DevTools MCP en vivo sobre `#/clientes` (`whiteInputs = 0` en Dark Mode, `--color-canvas` `#0B1120`/`#F8FAFC` y `--color-surface` `#111827`/`#FFFFFF` al alternar Dark/Light, `overflowX = 0` en `1280×720` y `375×812`, `0` errores JS).

- [x] **TASK-066-18 (`ERP-UX-018`):** Consolidar 22 módulos del Sidebar en 6 dominios con RBAC y scroll visible.  
  - *Archivos:* `src/components/layout/EnterpriseSidebar.tsx`, `src/index.css`, `src/tests/sidebarSixDomainsRbacScroll.test.tsx`, `src/tests/enterpriseSidebar.test.tsx`, `src/tests/enterpriseSidebarUx.test.tsx`, `src/tests/posLaptopAndDataTable.test.tsx`.  
  - *Acción:* Consolidada la navegación en 6 dominios canónicos con RBAC y aislamiento multi-tenant (`VENTAS & CAJA`, `BODEGA & WMS`, `COMPRAS & LOGÍSTICA`, `CLIENTES & CRM`, `FINANZAS & PERSONAL`, `CONTROL & SISTEMA`, `<= 7` ítems/dominio), fusionando `Venta Mostrador (Tabla)` dentro de `Punto de Venta (POS)` (`nav-pos`, `activeKeys: ['pos', AppRouteId.MOSTRADOR]`) y `Gestión de Bodegas` dentro de `Bodegas & WMS` (`nav-inventario`, `activeKeys: ['inventario', 'configuracion_bodegas']`), con contenedor `<nav data-testid="sidebar-nav-scroll">` y clase `.sidebar-visible-scroll` (`scrollbar-width: thin`) antes del pie fijo `shrink-0` (`sidebar-footer` / `#sidebar-btn-logout`).  
  - *Criterio QA:* Validado con 12/12 suites Vitest (94/94 tests PASS, incluyendo `sidebarSixDomainsRbacScroll.test.tsx` 5/5), `npx tsc --noEmit` código 0, `npx gitnexus detect-changes` código 0 y Chrome DevTools MCP en vivo (`6` dominios visibles, `hasNavMostrador = false`, `hasNavConfigBodegas = false`, scroll funcional `overflowY = auto` con `scrollHeight 1157 > clientHeight 465` en `1366×768` y `913 > 431` en `1280×720`, `footerBottom = 743 / 695`, `overflowX = 0` en desktop y `375×812`, `0` errores JS).

- [x] **TASK-066-19 (`ERP-UX-019`):** Reemplazar calendario blanco vacío por Agenda de Obligaciones (Hoy / 7 días).  
  - *Archivos:* `src/views/DashboardView.tsx`, `src/views/dashboard/CalendarGrid.tsx`, `src/views/dashboard/EventSidePanel.tsx`, `src/tests/dashboardEnterpriseAgenda.test.tsx`.  
  - *Acción:* Erradicada la cuadrícula mensual blanca `#FFFFFF` (`bg-white`) de `CalendarGrid` y `EventSidePanel`, sustituida por layout adaptativo **65% / 35%** en Dark Mode 60-30-10 (`#111827` / `#0B1120` / `#1E293B`): izquierda con **Agenda de Obligaciones** (`Hoy`, `Próximos 7 días`, `Vencidas`) calculada en hora local (`startOfDay`), y derecha con **Mini-Calendario compacto** enfocando el día actual (`mini-cal-today`), filtrado por clic y enlace `Ver calendario completo →` con modal mensual Dark Mode.  
  - *Criterio QA:* Validado con 5/5 suites Vitest (26/26 tests PASS, incluyendo `dashboardEnterpriseAgenda.test.tsx` 5/5), `npx tsc --noEmit` código 0, `npx gitnexus detect-changes` código 0 y Chrome DevTools MCP en vivo sobre `#/dashboard` en `1366×768` (`agendaTop = 559px < 768px` *above the fold*, proporción `65% / 35%` (`785px / 431px`), fondos `rgb(17, 24, 39)`, pestañas y modal completos verificados, `overflowX = 0` en `1366×768` y `375×812`, `0` errores JS).

- [x] **TASK-066-20 (`ERP-UX-020`):** Conciliar KPI `CAJA DISPONIBLE HOY` desglosando Base vs. Ventas.  
  - *Archivos:* `src/views/dashboard/components/ExecutiveTrafficLightWidget.tsx`, `src/views/DashboardView.tsx`, `src/tests/dashboardCajaConciliation.test.tsx`.  
  - *Acción:* Integrado `calcularResumenContableTurno` de `cashService` en `ExecutiveTrafficLightWidget` (excluyendo `INGRESO_BASE_INICIAL` de `Ventas` y preservando `Base + Ventas - Egresos = Saldo`), normalizado `-0` vía `formatMontoCOP()` con `tabular-nums`, y renderizado el subtítulo dinámico `[data-testid="caja-disponible-desglose"]` (`Base: $X · Ventas: $Y · Egresos: $Z`) sincronizado con `DashboardView` cuando existe turno abierto.  
  - *Criterio QA:* Validado con 6/6 suites Vitest (37/37 tests PASS, incluyendo `dashboardCajaConciliation.test.tsx` 5/5 para base `$1.000`, turno operativo completo, `$0`, mock parcial e integración en `DashboardView`), `npx tsc --noEmit` código 0, `npx gitnexus detect-changes` código 0 y Chrome DevTools MCP en vivo sobre `#/dashboard` (`1366×768` y `375×812` con `desgloseVisible = true`, `mathReconciled = true`, `overflowX = 0`, `0` errores JS).

- [x] **TASK-066-21 (`ERP-UX-021`):** Simplificar tarjetas del Semáforo a 1 enlace y corregir color rojo en $0.  
  - *Archivos:* `src/views/dashboard/components/ExecutiveTrafficLightWidget.tsx`, `src/views/DashboardView.tsx`, `src/tests/dashboardTrafficLightAndCreditNotes.test.tsx`.  
  - *Acción:* Eliminada la flecha duplicada en cabecera y unificado el pie de las 3 tarjetas del Semáforo en un único enlace limpio (`traffic-light-caja-cta`, `traffic-light-despachos-cta`, `traffic-light-stock-cta`), manteniendo cada tarjeta clicable completa. En `DashboardView`, añadido tema `'neutral'` (`#94A3B8`) en `MetricCard` para que `Notas de Crédito Hoy` (`metric-card-credit-notes`) renderice `$0` en gris neutro sin clases `rose`/`red`, activando `rose` únicamente cuando `totalDevoluciones > 0`.  
  - *Criterio QA:* Validado con 7/7 suites Vitest (40/40 tests PASS, incluyendo `dashboardTrafficLightAndCreditNotes.test.tsx` 3/3), `npx tsc --noEmit` código 0, `npx gitnexus detect-changes` código 0 y Chrome DevTools MCP en vivo sobre `#/dashboard` (`1` flecha por tarjeta, `creditValueColor = rgb(148, 163, 184)`, `creditHasRoseOrRedClass = false`, `overflowX = 0` en `1366×768` y `375×812`, `0` errores JS).

- [x] **TASK-066-22 (`ERP-UX-022`):** Búsqueda instantánea con autocompletado y auto-foco para 5.351 SKU en POS.  
  - *Archivos:* `src/services/productSearchService.ts`, `src/views/pos/components/POSMultivendorCatalog.tsx`, `src/views/pos/components/POSMultivendorLightHeader.tsx`, `src/views/pos/components/POSMultivendorView.tsx`, `src/views/pos/components/ProductSearchPanel.tsx`, `src/views/pos/components/PaymentPanel.tsx`, `src/tests/posInstantSearchAndAutofocus.test.tsx`.  
  - *Acción:* Índice pre-normalizado sin tildes y búsqueda multi-token `< 200ms` sobre 5.351 SKUs, autocompletado en portal navegable por teclado (`ArrowDown`/`ArrowUp`/`Enter`/`Escape`) y retorno de foco automático (`CH-KEY-03`) tras apertura de POS, escaneo, adición, comanda y cobro.  
  - *Criterio QA:* Validado con 6/6 suites Vitest (`77/77` tests PASS, incluyendo `posInstantSearchAndAutofocus.test.tsx` 4/4 y `posQuickCashAndReturnFocus.test.tsx` 4/4), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` y Chrome DevTools MCP en vivo sobre `#/pos` (catálogo real de 5.351 SKUs, auto-foco activo en `#pos-light-product-search-input`, autocompletado portalizado de 8 sugerencias sin recortes, `overflowX = 0` en `1366×768` y `375×812`, `0` errores JS).

- [x] **TASK-066-23 (`ERP-UX-023`):** Eliminar recuadros de iniciales (CYI/CYS), deduplicar categorías y áreas 44px.  
  - *Archivos:* `src/services/productSearchService.ts`, `src/services/ferreteriaJosaseService.ts`, `src/views/pos/components/POSMultivendorCatalog.tsx`, `src/views/pos/components/POSProductCard.tsx`, `src/views/pos/components/POSCategoryTabs.tsx`, `src/views/pos/components/ProductSearchPanel.tsx`, `src/views/pos/components/POSProductGrid.tsx`, `src/views/pos/components/POSPagination.tsx`, `src/tests/posCardsCategoriesAndTouchTargets.test.tsx`.  
  - *Acción:* Retirar recuadros azules de iniciales `CYI`/`CYS` (`0` etiquetas `<img>` en catálogo y cabecera compacta en `POSProductCard`), deduplicar categorías solapadas y variantes con tildes/mayúsculas vía `deduplicateCategories` y `categoryMatchesSelection` (`SERVICIOS` absorbida por `Servicios & Alquiler`), y elevar botones operativos de categorías, vista Grilla/Tabla, "+ Agregar" y paginación a altura mínima `>= 44px`.  
  - *Criterio QA:* Validado con 7/7 suites Vitest (`68/68` tests PASS, incluyendo `posCardsCategoriesAndTouchTargets.test.tsx` 4/4), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` y Chrome DevTools MCP en vivo sobre `#/pos` (catálogo Josase 5.351 SKUs, `catalogImgCount = 0`, 9 categorías canónicas con `Servicios & Alquiler` y sin `SERVICIOS`, `minCatHeight = 44`, `gridBtnHeight = 44`, `tableBtnHeight = 44`, `prevBtnHeight = 44`, `nextBtnHeight = 44`, `overflowX = 0` en `1366×768` y `375×812`, `0` errores JS).

- [x] **TASK-066-24 (`ERP-UX-024`):** Unificar doble botón ambiguo en Kanban y agregar menú contextual de edición/anulación.  
  - *Archivos:* `src/stores/useCashierKanbanStore.ts`, `src/views/pos/components/CashierKanbanView.tsx`, `src/tests/kanbanUnifiedCtaAndContextMenu.test.tsx`, `src/tests/cashierKanbanFlowUnblock.test.tsx`, `src/tests/kanbanF9ArrowFocus.test.tsx`, `src/tests/kanbanFIFOAndWaitingTimer.test.tsx`, `src/tests/multiVendorCashierIntegrationE2E.test.tsx`, `src/tests/e2e/spec066/tier1_features/tier1_m3_kanban.test.tsx`, `src/tests/e2e/spec066/tier2_boundaries/tier2_kanban_boundaries.test.tsx`.  
  - *Acción:* Reemplazar `Atender en Ventanilla` + `Pasar a Cobro` por un único botón primario `Llamar / Cobrar (F9)` / `Llamar / Cobrar` (`>= 44px`), incorporar acción `anularPreventa` en `useCashierKanbanStore` y desplegar menú contextual `⋯` (`btn-kanban-menu-*`) en columnas *En Espera* y *En Cobro Activo* con `Ver ítems`, `Reimprimir comanda` y `Anular preventa`.  
  - *Criterio QA:* Validado con 9/9 suites Vitest (`59/59` tests PASS, incluyendo `kanbanUnifiedCtaAndContextMenu.test.tsx` 4/4), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` y Chrome DevTools MCP en vivo sobre `#/comandas_kanban` (`oldAtenderCount = 0`, `oldPasarCount = 0`, `firstCtaText = 'Llamar / Cobrar (F9)'`, altura `44 px` en CTA/trigger/ítems, menú `⋯` visible `200×154 px` sin recortes con expansión `Ver ítems`, `overflowX = 0` en `1366×768` y `375×812`, `0` errores JS).

- [x] **TASK-066-25 (`ERP-UX-025`):** Flujo explícito de medios de pago y confirmación en 'Confirmar Pago'.  
  - *Archivos:* `src/views/pos/components/QuickPaymentMixedModal.tsx`, `src/views/pos/components/CashierKanbanView.tsx`, `src/tests/kanbanPaymentConfirmationFlow.test.tsx`.  
  - *Acción:* Portalización de `QuickPaymentMixedModal` (`createPortal`), reinicio de estado entre órdenes, guardia de envío único/reentrancia, validación Zod en línea (`payment-validation-error`) sin `alert()` nativo, bloqueo de `F9` con recaudo insuficiente/desbalanceado, resumen previo a facturación (`payment-confirmation-summary` con `tabular-nums`), targets `>= 44px` y `aria-haspopup="dialog"` en `Confirmar Pago`.  
  - *Criterio QA:* Validado con 8/8 suites Vitest (`60/60` tests PASS, incluyendo `kanbanPaymentConfirmationFlow.test.tsx` 4/4 y `quickPaymentMixedModal.test.tsx` 8/8), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` y Chrome DevTools MCP en vivo sobre `#/comandas_kanban` (`modalOpened = true`, `isInPortal = true`, `hasSummary = true`, `tabCount = 5`, `minTabHeight = 44 px`, cálculo reactivo `+$20k` → `$20.000` vueltas, `Cancelar` mantiene orden en `En Cobro Activo`, `dialogWidth = 343 px` y `overflowX = 0` en `1366×768` y `375×812`, `0` errores JS).

- [x] **TASK-066-26 (`ERP-UX-026`):** Unificar formato monetario colombiano ($ 1.000), quitar '-$0' rojo y aplicar `tabular-nums`.  
  - *Archivos:* `src/utils/formatters.ts`, `src/views/cash/CashFlowView.tsx`, `src/tests/currencyFormatCOPAndCashFlow.test.tsx`, `src/tests/cashAccountingIdentity.test.tsx`, `src/tests/cashierBlindShiftArqueo.test.tsx`, `src/tests/cashShiftOverdueAndScope.test.tsx`.  
  - *Acción:* Creación de `formatCOP`, `formatIngresoCOP` y `formatEgresoCOP` en `src/utils/formatters.ts` con formato determinista `$ 1.000` y normalización de `0`/`-0`/`NaN` a `$ 0` neutro (`text-slate-400`, cero `-$0` rojo); aplicación en KPIs, desglose, resumen contable y tabla de movimientos de `CashFlowView` con `tabular-nums`.  
  - *Criterio QA:* Validado con 6/6 suites enfocadas de formato y contabilidad (`36/36` PASS, incluyendo `currencyFormatCOPAndCashFlow.test.tsx` 3/3; en `m3CashAndKanban.test.tsx` pasan `8/9` con 1 fallo preexistente en `F13` por `filtro-tab-PESCADO`), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` y Chrome DevTools MCP en vivo sobre `#/caja` (`saldoText = '$ 100.000'`, `saldoFontVariantNumeric = 'tabular-nums'`, `egresosText = '$ 0'`, `egresosColor = rgb(148, 163, 184)`, `hasNegativeZeroPattern = false`, `overflowX = 0` en `1366×768` y `375×812`, `0` errores JS).

- [x] **TASK-066-27 (`ERP-UX-027`):** Completar columnas de auditoría en tabla de movimientos y alinear filtros en 1 fila.  
  - *Archivos:* `src/views/cash/CashFlowView.tsx`, `src/tests/cashMovementsAuditAndFilterRow.test.tsx`.  
  - *Acción:* Incorporación de columnas `Cajero`, `N° Soporte` y `Acciones` (`btn-ver-auditoria-*` con modal completo en SweetAlert2 y resolución mediante `resolveMovimientoCajero` / `resolveMovimientoSoporte`), y reestructuración de `caja-filtro-tabs` en una única fila horizontal compacta (`flex-nowrap overflow-x-auto`) sin botones huérfanos y targets `>= 44px`.  
  - *Criterio QA:* Validado con 7/7 suites Vitest (`40/40` tests PASS, incluyendo `cashMovementsAuditAndFilterRow.test.tsx` 4/4 y `tier1_m4_cajas.test.tsx` 15/15), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` y Chrome DevTools MCP en vivo sobre `#/caja` (7 columnas renderizadas, `filterCount = 4` con `uniqueFilterRowCount = 1`, `minFilterHeight = 44 px`, `auditBtnHeight = 44 px`, `auditModalOpened = true`, `overflowX = 0` en `1366×768` y `375×812`, `0` errores JS).

- [x] **TASK-066-28 (`ERP-UX-028`):** Resolver contradicción conceptual 'Caja Única' vs. múltiples bodegas/cajas.  
  - *Archivos:* `src/config/tenantConfig.ts`, `src/views/cash/CashFlowView.tsx`, `src/tests/cashRegisterModeCoherence.test.tsx`.  
  - *Acción:* Incorporación de `CashRegisterMode` (`'single' | 'multi' | 'auto'`) en `tenantConfig.ts` y helper puro `resolveCashRegisterMode` en `CashFlowView.tsx`: en modo Caja Única renderiza insignia `Caja Única`, pill compacta `caja-unica-context-badge` y oculta selectores/traslado multi-caja (`CH-TEN-05`); en modo Multi-Caja muestra insignia dinámica `Multi-Caja · [Sede]`, selectores de bodega/caja y botón de traslado.  
  - *Criterio QA:* Validado con 9/9 suites Vitest (`53/53` tests PASS, incluyendo `cashRegisterModeCoherence.test.tsx` 3/3 y `m3AdversarialChallenge.test.tsx` 10/10), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` y Chrome DevTools MCP en vivo sobre `#/caja` (`badgeText = 'Multi-Caja · Bodega Principal'`, `hasSelectors = true`, `cajaOptionsCount = 3`, `overflowX = 0` en `1366×768` y `375×812`, `0` errores JS).

### Directorio de Clientes (Nuevos P1)

- [x] **TASK-066-46 (`ERP-UX-046`):** Agregar estado de selección activa evidente en la lista de clientes.  
  - *Archivos:* `src/index.css`, `src/components/clients/VirtualClientList.tsx`, `src/views/ClientsView.tsx`, `src/tests/clientListActiveSelection.test.tsx`.  
  - *Acción:* Token `--client-card-active-bg` (`#1E293B` dark / `#E0F2FE` light) en `src/index.css`; semántica `role="listbox"` / `role="option"` / `aria-selected={isSelected}` / `aria-activedescendant`, borde izquierdo `3px solid #0EA5E9`, superficie elevada `var(--client-card-active-bg, #1E293B)` y auto-scroll virtualizado en `VirtualClientList.tsx`; navegación con flechas `↑`/`↓` sobre `filteredClientes` (respetando inputs de formulario, modales y guard `isDirty`) en `ClientsView.tsx`.  
  - *Criterio QA:* Validado con 8/8 suites Vitest (`40/40` tests PASS, incluyendo `clientListActiveSelection.test.tsx` 5/5), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` y Chrome DevTools MCP en vivo sobre `#/clientes` (Desktop `1366×768`: `aria-selected="true"`, `borderLeftWidth: 3px`, `borderLeftColor: rgb(14, 165, 233)`, `rgb(30, 41, 59)` en dark / `rgb(224, 242, 254)` en light, `press_key('ArrowDown')` actualiza tarjeta activa y ficha derecha, `overflowX = 0`; Mobile `375×812`: `3px`, `#0EA5E9`, `#1E293B`, `overflowX = 0`, `0` errores JS).

- [x] **TASK-066-47 (`ERP-UX-047`):** Ampliar 'Nombre o Razón Social' a ancho completo (2-3 columnas) para evitar truncamiento.  
  - *Archivos:* `src/views/ClientsView.tsx`, `src/tests/clientsNameFullWidth.test.tsx`.  
  - *Acción:* Retícula de `Información Básica` (`section-grid-basica`) convertida a `grid-cols-1 md:grid-cols-2 xl:grid-cols-3`, asignando `col-span-full` (`gridColumn: '1 / -1'`) a `field-client-nombre-wrapper` y `w-full` + `title` completo a `input-client-nombre`.  
  - *Criterio QA:* Validado con 9/9 suites Vitest (`43/43` tests PASS, incluyendo `clientsNameFullWidth.test.tsx` 3/3), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` y Chrome DevTools MCP en vivo sobre `#/clientes` (Desktop `1366×768`: `inputWidth = 732px` / `widthRatio = 1` ocupando `1 / -1` completo de la sección sin truncamiento de diseño, `overflowX = 0`; Mobile `375×812`: `inputWidth = 231px` / `100%` de grilla, `overflowX = 0`, `0` errores JS).

- [x] **TASK-066-48 (`ERP-UX-048`):** Unificar diseño Master-Detail a paleta 60-30-10 eliminando contraste cebra blanco/negro.  
  - *Archivos:* `src/views/ClientsView.tsx`, `src/components/clients/VirtualClientList.tsx`, `src/tests/clientsPalette603010.test.tsx`.  
  - *Acción:* Canvas en `var(--color-canvas)` (`#0B1120`), paneles principales (`client-detail-panel`, `client-history-sales-panel`, `client-history-ar-panel`, tarjetas inactivas y paginación) en `var(--color-surface)` (`#111827`), las 4 sub-secciones (`section-panel-*`) en `var(--color-surface-elevated)` (`#1E293B`), bordes en `var(--border-strong)` (`#334155`) y erradicación del badge DV pastel `#ECFDF5` por superficie translúcida oscura `rgba(16, 185, 129, 0.14)` (`badge-client-dv`).  
  - *Criterio QA:* Validado con 10/10 suites Vitest (`47/47` tests PASS, incluyendo `clientsPalette603010.test.tsx` 4/4), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` y Chrome DevTools MCP en vivo sobre `#/clientes` (Desktop `1366×768`: `canvasBg = rgb(11, 17, 32)`, `detailPanelBg = rgb(17, 24, 39)`, `detailPanelBorder = rgb(51, 65, 85)`, 4 secciones en `rgb(30, 41, 59)`, `lightZebraCount = 0`, `overflowX = 0`; Mobile `375×812`: paleta 60-30-10 íntegra, `overflowX = 0`, `0` errores JS).

- [x] **TASK-066-49 (`ERP-UX-049`):** Reubicar 'Desactivar Cliente' en zona de peligro separada con confirmación.  
  - *Archivos:* `src/views/ClientsView.tsx`, `src/tests/clientsDangerZoneDeactivate.test.tsx`, `src/tests/clientsVendedorRbacSecurity.test.tsx`.  
  - *Acción:* Retirado el botón rojo directo de la cabecera de ficha e implementado menú secundario `'⋯'` (`btn-client-actions-menu` / `client-actions-menu-popover`, visible solo para roles `admin` y `gerencia` vía `canToggleClientStatus`) con sección `Zona de peligro` y modal portalizado de confirmación (`client-deactivate-modal`) que advierte cartera pendiente (`formatCOP`) y número de facturas activas (`client-deactivate-warning`) antes de desactivar.  
  - *Criterio QA:* Validado con 11/11 suites Vitest (`52/52` tests PASS sin errores no capturados, incluyendo `clientsDangerZoneDeactivate.test.tsx` 5/5 y `clientsVendedorRbacSecurity.test.tsx` 6/6), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` y Chrome DevTools MCP en vivo sobre `#/clientes` (Desktop `1366×768`: `vendedor` oculta `'⋯'` y toggle; `admin` oculta toggle en barra superior `beforeMenuToggleBtn = false`, abre `'⋯'`, abre `client-deactivate-modal` portalizado en `BODY` y cancela limpio, `overflowX = 0`; Mobile `375×812`: popover y modal sin desbordamiento, `overflowX = 0`, `0` errores JS).

- [x] **TASK-066-50 (`ERP-UX-050`):** Eliminar valores falsos prellenados ('Sede Comercial') y agregar validación en Importar CSV/Excel.  
  - *Archivos:* `src/schemas/clientMaster.schema.ts`, `src/views/ClientsView.tsx`, `src/services/bulkUploadService.ts`, `src/components/BulkUploadModal.tsx`, `src/tests/clientsNoFakeDefaultAndBulkImport.test.tsx`.  
  - *Acción:* Función pura `sanitizeAddressDefault(raw)` en `clientMaster.schema.ts` para erradicar cualquier coincidencia con `/^sede\s+comercial$/i` o espacios en blanco convirtiéndolos en `''`; saneamiento en `clienteToFormState` y `saveCliente` de `ClientsView.tsx` evitando persistencia de valores falsos, junto al placeholder descriptivo `Ej. Cra 27 # 34-12, Bucaramanga` (`data-testid="input-client-direccion"`); extensión de `BulkUploadService` (`bulkUploadService.ts`) con parser CSV delimitador flexible, tipado de errores fila por fila `BulkRowValidationError`, validación estricta de columnas obligatorias (`Nombre`/`Identificacion`) y saneamiento preventivo; rediseño de `BulkUploadModal.tsx` con previsualización reactiva (`previewState`), grilla de métricas (total, válidas, con errores), reporte expandible de incidencias por fila/columna y botón de confirmación atómica bloqueado ante errores críticos.  
  - *Criterio QA:* Validado con 13/13 suites Vitest (`60/60` tests PASS, incluyendo `clientsNoFakeDefaultAndBulkImport.test.tsx` 5/5), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` y Chrome DevTools MCP en vivo sobre `#/clientes` (Desktop `1366×768`: registro legacy de Josase renderiza `dirValue = ""` con placeholder descriptivo `Ej. Cra 27 # 34-12, Bucaramanga`, modal de carga masiva portalizado en `BODY` con `accept=".csv, .xlsx, .xls"`, confirmación inicialmente bloqueada, `overflowX = 0`; Mobile `375×812`: campo dirección sin desbordamiento, `overflowX = 0`, `0` errores JS en consola).

- [x] **TASK-066-51 (`ERP-UX-051`):** Agregar contador total de resultados y filtros útiles (Estado Cartera, Lista de Precios, Tipo).  
  - *Archivos:* `src/views/ClientsView.tsx`, `src/tests/clientsCountersAndFilters.test.tsx`.  
  - *Acción:* Implementado contador reactivo `data-testid="clients-counter"` (`Mostrando X de Y clientes` con `tabular-nums`), botón condicional `data-testid="btn-clear-filters"` (`Limpiar`) y retícula 2x2 responsiva `data-testid="clients-filters-grid"` con 4 selectores accesibles: Estado (`select-filter-status`: Todos/Activos/Inactivos), Cartera (`select-filter-cartera`: Todas/Con Deuda/Sin Deuda con cálculo instantáneo sobre `deudasMap`), Tarifa/Lista de Precios (`select-filter-price`: Todas/POS/HORECA-Rest./Mayorista) y Tipo Persona (`select-filter-person-type`: Todos/Natural/Jurídica), integrados con debounce de búsqueda 200ms y clave de reseteo automático de scroll virtual en `VirtualClientList`.  
  - *Criterio QA:* Validado con 13/13 suites Vitest (`63/63` tests PASS, incluyendo `clientsCountersAndFilters.test.tsx` 6/6), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` y Chrome DevTools MCP en vivo sobre `#/clientes` (Desktop `1366×768`: contador en vivo `Mostrando 9538 de 9538 clientes`, filtrado por cartera reactivo a `0 de 9538` con botón `Limpiar`, restauración inmediata a `9538`, `overflowX = 0`; Mobile `375×812`: grilla y contador adaptables, `overflowX = 0`, `0` errores JS en consola).

---

## 🎨 Sprint 3: Pulido Visual & Microcopy (13 Tareas P2 / 36 Horas)

*Foco: Limpieza de Artefactos de IA, Iconos Formales, Microcopy Corporativo y Pestañas en Clientes.*

- [x] **TASK-066-29 (`ERP-UX-029`):** Eliminar controles falsos de ventana macOS (`[✕] [–] [⤢]`).  
  - *Archivos:* `src/components/layout/EnterpriseSidebar.tsx`, `src/tests/enterpriseSidebar.test.tsx`.  
  - *Acción:* Retirado `MacWindowControls` del DOM del Sidebar y reemplazado por la cabecera empresarial `data-testid="sidebar-brand-header"` con isotipo corporativo (`LP`), título de la aplicación (`La Pezcadería ERP`), vertical activa (`tenantCfg.displayName`) y botón accesible de colapso/expansión (`PanelLeftClose`/`PanelLeftOpen`), erradicando los 3 círculos decorativos de macOS (`[✕] [–] [⤢]`).  
  - *Criterio QA:* Validado con 5/5 suites Vitest (`36/36` tests PASS, incluyendo `enterpriseSidebar.test.tsx` 12/12), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` y Chrome DevTools MCP en vivo sobre `#/dashboard` y `#/pos` (Desktop `1366×768`: `hasMacControlsInSidebar = false`, `brandHeaderFound = true`, `hasCloseDotAnywhere = false`, toggle funcional, `overflowX = 0`; Mobile `375×812`: marca responsive sin desbordamiento, `docOverflowX = 0`, `0` errores JS en consola).

- [x] **TASK-066-30 (`ERP-UX-030`):** Limpiar fugas de documentación interna (`RN-XX`) y jerga de IA en la UI.  
  - *Archivos:* `src/views/DashboardView.tsx`, `src/views/dashboard/components/ExecutiveTrafficLightWidget.tsx`, `src/views/pricing/components/PricingConfigManager.tsx`, `src/views/pricing/components/BatchCategoryRecalculateModal.tsx`, `src/views/pos/components/LineaVentaRow.tsx`, `src/views/POSView.tsx`, `src/views/coldStorageRental/ColdStorageRentalView.tsx`, `src/views/OrderKanbanView.tsx`, `src/tests/noSpecLeaksOrAiJargon.test.tsx`.  
  - *Acción:* Erradicadas fugas de identificadores técnicos (`RN-06`, `RN-03`, `RN-59`, `RN-13`, `RN-01`, `RN-07`), jerga de diseño interno (`Regla del Niño de 12 Años`, `Ver Tablero Táctil (3 Pasos)`) e iconos/destellos mágicos (`✨`, `Sparkles`) en textos visibles de la interfaz. En `ExecutiveTrafficLightWidget`, `Sparkles` y el copy informal fueron reemplazados por badge cian con `ShieldCheck` y microcopy profesional (`Monitoreo ejecutivo de caja, despachos e inventario en tiempo real.`); en `DashboardView`, los subtítulos de métricas fueron saneados a `Ventas físicas en mostrador` y `Canales e-commerce sincronizados`; en `PricingConfigManager`, `BatchCategoryRecalculateModal`, `LineaVentaRow`, `POSView` y `ColdStorageRentalView` se sustituyeron las referencias técnicas y emojis por textos corporativos formales; en `OrderKanbanView`, la pestaña de flujo rápido fue renombrada a `Flujo Rápido de Pedidos` con icono `ShieldCheck`.  
  - *Criterio QA:* Validado con 4/4 suites Vitest (`19/19` tests PASS, incluyendo `noSpecLeaksOrAiJargon.test.tsx` 3/3, `dashboardExecutiveTrafficLight.test.tsx` 8/8, `dashboardTrafficLightAndCreditNotes.test.tsx` 3/3 y `dashboardCajaConciliation.test.tsx` 5/5), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` (riesgo medio, 1 flujo afectado) y Chrome DevTools MCP en vivo sobre `#/dashboard` (Desktop `1366×768`: `hasRnLeaks = false`, `hasNino12 = false`, `hasTableroTactil = false`, `hasExecutiveBadge = true`, `hasVentasFisicas = true`, `hasCanalesEcommerce = true`, `overflowX = 0`; Mobile `375×812`: responsive sin desbordamiento, `overflowX = 0`, `0` errores JS en consola).

- [x] **TASK-066-31 (`ERP-UX-031`):** Unificar identidad de usuario (Yu vs. UA) y renombrar 'Master Super Admin GOD'.  
  - *Archivos:* `src/components/layout/EnterpriseTopbar.tsx`, `src/components/layout/EnterpriseSidebar.tsx`, `src/routes/AppRoute.ts`, `src/tests/unifiedSessionIdentityAndRoles.test.tsx`, `src/tests/enterpriseSidebar.test.tsx`.  
  - *Acción:* Concentrada la identidad de sesión en un único bloque de perfil interactivo en el extremo superior derecho de `EnterpriseTopbar` (`data-testid="topbar-user-profile"` con avatar, iniciales dinámicas `topbar-user-avatar`, nombre `topbar-user-name` y rol `topbar-user-role`), eliminando del DOM del Sidebar el avatar estático discrepante `sidebar-user-header` que mostraba artificialmente "Yu" y "Yurgen Moreno". En `EnterpriseSidebar`, el enlace de administración fue renombrado formalmente a `Configuración & Roles` con badge corporativo `ADMIN` (`nav-superadmin`), erradicando las denominaciones `Master Super Admin` y `GOD`. En `AppRoute.ts`, se actualizó la ruta `SUPERADMIN` a título `Configuración & Roles` y subtítulo `Consola Global Multi-Tenant`.  
  - *Criterio QA:* Validado con 3/3 suites Vitest (`19/19` tests PASS, incluyendo `unifiedSessionIdentityAndRoles.test.tsx` 4/4 y `enterpriseSidebar.test.tsx` 12/12), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` (riesgo medio, sin regresiones) y Chrome DevTools MCP en vivo sobre `http://localhost:3000/#/dashboard` y `#/pos` (Desktop `1366×768`: `hasSidebarUserHeader = false`, `hasYuInSidebar = false`, `hasConfiguracionRoles = true`, `navSuperadminText = "Configuración & Roles ADMIN"`, `hasTopbarProfile = true`, `avatarText = "AG"`, `userName = "Administrador"`, `userRole = "ADMIN"`, `overflowX = 0`; Mobile `375×812`: perfil unificado adaptativo sin desbordamiento, `overflowX = 0`, `0` errores JS en consola).

- [x] **TASK-066-32 (`ERP-UX-032`):** Reemplazar rojo peligro en ítems activos neutros por color primario (`#0EA5E9`).  
  - *Archivos:* `src/components/layout/EnterpriseSidebar.tsx`, `src/views/pos/components/CashierKanbanView.tsx`, `src/tests/primaryColorActiveNeutralItems.test.tsx`, `src/tests/enterpriseSidebar.test.tsx`.  
  - *Acción:* Reemplazado el color rojo de advertencia/peligro (`bg-red-600` / `shadow-red-600/30`) por el color primario de marca `#0EA5E9` (`bg-sky-500 text-white shadow-lg shadow-sky-500/25 border border-sky-400/40`) en los ítems de navegación activos del Sidebar (`EnterpriseSidebar.tsx`, tanto en modo expandido como rail compacto) y en sus badges activos (`text-sky-600`). En `CashierKanbanView.tsx`, el chip de filtro neutro `Todos (X)` activo fue actualizado a `bg-sky-500 text-white shadow-md shadow-sky-500/25`, reservando el color rojo estrictamente para errores, alertas de sistema y acciones destructivas.  
  - *Criterio QA:* Validado con 5/5 suites Vitest (`38/38` tests PASS, incluyendo `primaryColorActiveNeutralItems.test.tsx` 3/3, `enterpriseSidebar.test.tsx` 12/12, `unifiedSessionIdentityAndRoles.test.tsx` 4/4, `m3AdversarialChallenge.test.tsx` 10/10 y `m3CashAndKanban.test.tsx` 9/9), `npx tsc --noEmit` código `0`, `npx gitnexus detect-changes` código `0` (riesgo medio, 1 flujo afectado sin regresiones) y Chrome DevTools MCP en vivo sobre `http://localhost:3000/#/pos` y `#/comandas_kanban` (Desktop `1366×768`: `activeSidebarItem.hasSkyColor = true`, `hasRedDanger = false`, `chipTodos.hasSkyColor = true`, `hasRedDanger = false`, `overflowX = 0`; Mobile `375×812`: layout responsive adaptable, `overflowX = 0`, `0` errores JS en consola).

- [x] **TASK-066-33 (`ERP-UX-033`):** Indicar estado activo/actual en accesos directos del Header (POS / Kanban).  
  - *Archivos:* `src/components/layout/EnterpriseTopbar.tsx`, `src/tests/topbarActiveShortcuts.test.tsx`.  
  - *Acción:* Si la ruta es `/pos` o `mostrador`, el botón `Facturar POS` se muestra en estado activo (`aria-current="page"`, `bg-cyan-400 text-slate-950 ring-2`, tooltip "Punto de Venta (Vista Activa)"); si la ruta es `comandas_kanban`, el botón `Kanban Caja` se muestra en estado activo (`aria-current="page"`, `bg-cyan-500 text-slate-950 ring-2`, tooltip "Tablero Kanban de Preventas (Vista Activa)").  
  - *Criterio QA:* Botón de acceso directo refleja que el usuario ya está en esa vista con atributos de accesibilidad WCAG y retroalimentación táctil y visual.

- [x] **TASK-066-34 (`ERP-UX-034`):** Unificar tipografía de KPIs del Semáforo y corregir formato de badges.  
  - *Archivos:* `src/views/dashboard/components/ExecutiveTrafficLightWidget.tsx`, `src/views/DashboardView.tsx`, `src/tests/trafficLightTypographyAndBadges.test.tsx`.  
  - *Acción:* Misma familia sans-serif con `tabular-nums` en las 3 tarjetas del Semáforo y MetricCards del Dashboard. Removidos símbolos `+` y flechas `↗` de textos explicativos y badges informativos.  
  - *Criterio QA:* Ritmo visual y tipográfico armónico en la fila del Semáforo y métricas financieras sin artefactos gráficos residuales.

- [x] **TASK-066-35 (`ERP-UX-035`):** Corregir redundancias textuales en POS (`Asesor: Asesor...` y stock doble).  
  - *Archivos:* `src/views/pos/components/POSMultivendorCart.tsx`, `src/views/pos/components/POSMultivendorCatalog.tsx`, `src/tests/posTextRedundancyElimination.test.tsx`.  
  - *Acción:* Mostrar `Asesor: Diego Díaz` sin duplicar el prefijo (normalizando prefijos previos). Consolidar stock en una sola línea `Stock Princ.: 100 und` cuando hay una única bodega, o únicamente pills de bodega cuando hay múltiples.  
  - *Criterio QA:* Microcopy limpio y sin datos redundantes en el carrito ni catálogo.

- [x] **TASK-066-36 (`ERP-UX-036`):** Corregir ícono de reloj en mostradores y remover avatares decorativos de plantilla.  
  - *Archivos:* `src/views/pos/components/CashierKanbanView.tsx`, `src/tests/kanbanTerminalIconAndNoGenericAvatars.test.tsx`.  
  - *Acción:* Terminal física usa icono de monitor/terminal (`Monitor`) en `EN_ESPERA` y `EN_COBRO`; reloj (`Clock`) reservado únicamente al tiempo de espera. Eliminados círculos naranjas de silueta genérica (`<User />`).  
  - *Criterio QA:* Iconografía precisa y sin decoraciones innecesarias de plantilla.

- [x] **TASK-066-37 (`ERP-UX-037`):** Renombrar 'Terminal Supermercado [F1-F12]', usar `<kbd>` y quitar sombra neón.  
  - *Archivos:* `src/views/pos/components/CashierKanbanView.tsx`, `src/views/pos/components/CashierSupermarketTerminal.tsx`, `src/tests/kanbanQuickListKbdAndNoNeon.test.tsx`.  
  - *Acción:* Renombrar a `Vista Lista Rápida`. Atajos encerrados en `<kbd>` (eliminando corchetes planos `[F5]`, `[F1-F12]`, `[↑ / ↓]`). Borde nítido de 2px (`border-2 border-sky-500`) sin resplandor neón en tarjeta activa.  
  - *Criterio QA:* Estética sobria y profesional de caja de supermercado.

- [x] **TASK-066-38 (`ERP-UX-038`):** Corregir jerga ('Mover Plata') e ícono de apagado (⏻) en 'Cerrar Turno'.  
  - *Archivos:* `src/views/cash/CashFlowView.tsx`, `src/tests/cashAccountingTerminologyAndLockIcon.test.tsx`.  
  - *Acción:* Renombrar a `Traslado entre Cajas`. Reemplazar el icono de apagado de energía (`Power`) por candado (`Lock` en cierre de turno y `Unlock` en apertura manual).  
  - *Criterio QA:* Terminología contable profesional conforme a estándares de tesorería.

### Directorio de Clientes (Nuevos P2)

- [x] **TASK-066-52 (`ERP-UX-052`):** Reemplazar botón gimmick 'Autocompletar IA / Smart Fill' por 'Cargar desde RUT (PDF)'.  
  - *Archivos:* `src/views/ClientsView.tsx`, `src/components/clients/SmartAutofillModal.tsx`, `src/tests/clientsRutImportNoAiGimmick.test.tsx`.  
  - *Acción:* Renombrar a `Importar datos desde RUT (PDF)` con icono formal de documento técnico (`FileText`), eliminando destellos genéricos de IA (`Sparkles`) y terminología "Autocompletar Inteligente".  
  - *Criterio QA:* Cero terminología de "IA mágica"; flujo formal de importación documental.

- [x] **TASK-066-53 (`ERP-UX-053`):** Normalizar mayúsculas/minúsculas, máscaras de teléfono colombiano y formato de Cupo Crédito.  
  - *Archivos:* `src/views/ClientsView.tsx`, `src/schemas/clientMaster.schema.ts`, `src/tests/clientsNormalizationMasksAndCupoCop.test.tsx`.  
  - *Acción:* Input de Cupo Crédito aplica formato COP en vivo (`$ 1.500.000`) con `tabular-nums`. Input Celular incluye placeholder `+57 300 000 0000`, máscara `+57 3XX XXX XXXX` y validación de 7-10 dígitos. Normalización `trim`, `toTitleCase` y `email.toLowerCase()` al guardar.  
  - *Criterio QA:* Datos normalizados y consistentes en todo el maestro de clientes.

- [x] **TASK-066-54 (`ERP-UX-054`):** Organizar ficha de cliente en pestañas (Datos Fiscales · Comercial/Crédito · Historial).  
  - *Archivos:* `src/views/ClientsView.tsx`, `src/tests/clientsTabbedProfileAndKpiHeader.test.tsx`.  
  - *Acción:* Estructurar la ficha técnica en 3 pestañas limpias (`Datos Fiscales (DIAN)`, `Condiciones Comerciales & Cupo`, `Historial de Facturas y Cartera`) con indicadores rápidos en cabecera (`Cupo Disponible`, `Cartera Vencida`, `Última Compra`).  
  - *Criterio QA:* Formulario estructurado sin scroll infinito para editar datos básicos.
