# SPEC-067: Remediación Integral Master Backlog (51 Tickets: `ERP-UX-055` a `ERP-UX-105`)

## 1. Resumen Ejecutivo (El "Qué" y el "Por Qué")
- **Problema:** Habiéndose completado al 100% la fase `SPEC-066` (`ERP-UX-001` a `ERP-UX-054`), la auditoría de producción sobre el Master Backlog restante (`ERP-UX-055` a `ERP-UX-105`) y el codebase actual confirma **51 hallazgos operativos, de seguridad, rendimiento y UX** distribuidos en 5 módulos críticos:
  1. **Menú Lateral / Sidebar (`ERP-UX-055` a `064`):** El sistema arranca en escritorio (`>= 1024px`) con el menú colapsado (`sidebarOpen: false`), las 6 categorías carecen de acordeón excluyente e indentación de subítems, la ruta `/api/menu` / `menuService` no existe como SSOT ni aplica guardia HTTP 403 en 26 de las 28 rutas, `useAuthStore` colapsa roles (`cajero` -> `vendedor`, `supervisor`/`contador` -> `administrativo`), `Configuración & Roles` y el perfil de sesión no están anclados al `sticky footer` (`mt-auto`), persisten etiquetas largas y falta navegación por teclado con `ArrowUp`/`ArrowDown`.
  2. **Ventas B2B (`ERP-UX-065` a `086`):** Persisten fugas críticas de datos de **Ferretería Josase** dentro del entorno de pescadería (`B2BQuotationView`, `ConvertToPosModal`, `prefacturaService`, claves no aisladas en `localDb` y `switchTenant` parcial en `useAuthStore`); el configurador B2B solo implementa `CATCH_WEIGHT_PIEZAS` sin exponer `PESO_DIRECTO` (kg decimales) ni `UNIDADES_FIJAS`, omite `stockReserved`, y no cruza precios contra `lastClientPrices`, promociones activas, tier `ESPECIAL`, margen mínimo ni recálculo al cambiar de cliente; además los pasos B2B mantienen tarjetas blancas sobre el shell Dark Glassmorphism V8.
  3. **Bloqueos de Navegación / Dead Ends (`ERP-UX-087` a `091`):** El Paso 2 (`/ventas_b2b`) carece de Sticky Footer con CTA de avance, renderiza >5.000 tarjetas sin virtualización congelando el hilo principal de JS, silencia el clic en `[3. Resumen]` sin Toast explicativo ni `cursor-not-allowed`, carece de botón de emergencia `[ Cancelar Pedido ]` y no limpia el estado inconcluso al desmontar la ruta.
  4. **Compras en Muelle (`ERP-UX-092` a `100`):** El KPI `TOTAL COMPRAS` muestra `$0` en el Paso 1 antes de liquidar; el selector de proveedor carece de autocompletado en `<input readOnly />`; la validación térmica permite continuar a báscula con `Pescado Fresco` a `15°C` sin **Hard-Stop HACCP (`> 4.0°C`)**; el avance al Paso 2 no hace scroll al top ni bloquea el Stepper superior; el modal `[+ Nuevo Proveedor]` sufre un bug de cierre obsoleto (*stale closure*) que impide la autoselección; el Stepper incumple contraste WCAG AA; la fecha faena inicia en `hoy` en vez de `hoy - 1 día`; y los KPIs carecen de `tabular-nums` y formato `0,00 kg`.
  5. **Alistamiento & Despachos (`ERP-UX-101` a `105`, más `096`):** El breadcrumb reporta `Operaciones & WMS` (y se recorta a `84px`) en lugar de `Compras & Logística`; el Header global sigue mostrando `Kanban Caja` y `Facturar POS` en pantallas logísticas; `activeRoutesCount` está quemado en `0` en `App.tsx`; los badges en `0` del Centro de Despachos usan color índigo vivo en lugar de gris neutro Slate 600; faltan `EmptyState` reutilizables con SVG sutil y CTA; y los botones de cabecera de Despachos compiten visualmente.
- **Objetivo y Criterio de Prioridad:** Remediar al 100% los **51 tickets (`ERP-UX-055` a `ERP-UX-105`)** aplicando la **Unión Estricta de Prioridades P0** entre los CSV/PDF específicos por módulo y el Master Backlog (`Master_Backlog_La_Pezcaderia_ERP_Final.xlsx` / `Jira_Import_Master_ERP_Final.csv`), resultando en **29 bloqueantes P0**, **10 altos P1** y **12 medios P2** (total **51 tickets**, esfuerzo referencial de **222 horas** en desglose granular por módulo / **176 horas** en consolidado Master).

---

## 2. Mapa Consolidado de Módulos & Backlog (51 Tickets — Notación EARS)

### 2.1 Menú Lateral / Sidebar (`ERP-UX-055` a `ERP-UX-064` — 10 Tickets: 3 P0, 6 P1, 1 P2)
- **ERP-UX-055 (P0 — Unión Mod=P0 / Master=P1):** *Expandir Sidebar por defecto en escritorio y tooltips al colapsar.*
  - `CUANDO` la aplicación inicialice en un viewport de escritorio (`>= 1024px`), `el sistema deberá` inicializar el Sidebar expandido (`~240px–256px`, `sidebarOpen = true`) mostrando ícono y etiqueta de texto, permitiendo colapso manual/atajo con tooltips visibles al hacer hover en estado colapsado.
- **ERP-UX-056 (P0 — Unión Mod=P0 / Master=P1):** *Agrupar los módulos en 6 dominios operativos con acordeón excluyente e indentación.*
  - `MIENTRAS` el Sidebar se encuentre expandido, `el sistema deberá` organizar la navegación en 6 dominios padre mediante un acordeón donde solo un dominio permanezca abierto a la vez (`max 1 open`), aplicando indentación visual clara (`pl-5`) a los subítems desplegados.
- **ERP-UX-057 (P0 — Unión Mod=P0 / Master=P2):** *RBAC dinámico centralizado y bloqueo 403 en rutas forzadas por URL.*
  - `El sistema deberá` consultar una fuente única de verdad (`menuService`, contrato `/api/menu`) preservando los roles granulares (`cajero`, `bodeguero`, `vendedor`, `supervisor`, `contador`, `administrativo`, `gerencia`, `admin`) para ocultar módulos no autorizados; `SI` un usuario intenta acceder por hash/URL directa a cualquier ruta fuera de sus permisos, `ENTONCES el sistema deberá` renderizar la vista de acceso denegado `403` (`rbac-403-view`).
- **ERP-UX-058 (P1 — Mod=P1 / Master=P1):** *Selector de Empresa/Sede en cabecera del Sidebar y limpieza de cambio de tenant.*
  - `CUANDO` un usuario autorizado cambie de empresa/sede desde el selector ubicado en la cabecera del Sidebar, `el sistema deberá` actualizar el contexto global y el menú dinámicamente; `SI` la ruta actual queda deshabilitada para el nuevo tenant, `ENTONCES el sistema deberá` redirigir a `/dashboard`.
- **ERP-UX-059 (P1 — Mod=P1 / Master=P1):** *Estado activo en Sidebar con borde izquierdo `#0EA5E9` y fondo sutil.*
  - `MIENTRAS` una ruta esté activa en el Sidebar, `el sistema deberá` resaltar el ítem correspondiente con un borde izquierdo de `3px–4px` en `#0EA5E9`, fondo sutil (`bg-sky-500/15` en modo oscuro / `bg-sky-50` en modo claro) y texto/ícono en contraste accesible sin fondos sólidos de alerta.
- **ERP-UX-060 (P1 — Mod=P1 / Master=P2):** *Estandarizar iconografía Lucide (`strokeWidth=1.5`) y semántica única.*
  - `El sistema deberá` renderizar todos los íconos de navegación del Sidebar con trazo uniforme `strokeWidth={1.5}`, alineación vertical centrada y metáforas visuales diferenciadas sin íconos duplicados entre módulos distintos.
- **ERP-UX-061 (P1 — Mod=P1 / Master=P1):** *Sticky Footer (`mt-auto`) con Configuración, usuario activo y Cerrar Sesión.*
  - `El sistema deberá` fijar un pie inferior (`mt-auto shrink-0`) en el Sidebar que contenga el acceso a `Configuración` (`nav-superadmin` / preferencias), la identidad resumida del usuario autenticado y la acción `Cerrar Sesión`.
- **ERP-UX-062 (P1 — Unión Mod=P2 / Master=P1):** *Scroll interno limpio (`overflow-y-auto`) en el contenedor central.*
  - `MIENTRAS` el alto del viewport sea reducido (ej. `720px`), `el sistema deberá` habilitar scroll vertical interno (`overflow-y-auto`) únicamente sobre el contenedor central de módulos con barra de desplazamiento sutil que no oculte el Sticky Footer ni desplace la página completa.
- **ERP-UX-063 (P2 — Mod=P2 / Master=P2):** *Simplificar etiquetas largas de módulos.*
  - `El sistema deberá` mostrar nombres concisos en el Sidebar (`Preventas (Kanban)`, `Portal HORECA`, `Ventas B2B`) para evitar truncamientos con elipsis a `240px`.
- **ERP-UX-064 (P1 — Unión Mod=P2 / Master=P1):** *Navegación por teclado y atributos ARIA completos.*
  - `CUANDO` el usuario navegue el Sidebar mediante teclado (`Tab`, `ArrowUp`, `ArrowDown`, `Home`, `End`, `Enter`/`Space`), `el sistema deberá` desplazar el foco visible (`:focus-visible`), anunciar `aria-expanded` en cabeceras de acordeón y `aria-current="page"` en la ruta activa.

### 2.2 Ventas B2B (`ERP-UX-065` a `ERP-UX-086` — 22 Tickets: 15 P0, 7 P2)
*Alcance consolidado de auditoría (Cierre PDF p.1) aterrizado 1:1 sobre los defectos verificados en `src/views/b2b/`, `src/views/quotations/`, `src/views/PricingView.tsx` y servicios asociados:*
- **ERP-UX-065 (P0):** `SI` el tenant activo pertenece al vertical `seafood` (`La Pezcadería`), `ENTONCES el sistema deberá` impedir cualquier inicialización o referencia hardcoded de ferretería (`cli-constructora-oriente`, `cli-ferreteria-el-martillo`, `HERR-TALADRO-750W`, `ABRA-DISCO-45`) en `B2BQuotationView`.
- **ERP-UX-066 (P2):** `DONDE` el vertical activo sea `seafood`, `el sistema deberá` reemplazar las etiquetas hardcoded de obra (`CONTRATISTA`, `entrega en obra`) por segmentos y condiciones B2B de pescadería (`RESTAURANTE`, `MAYORISTA`, `POS`, `ESPECIAL`).
- **ERP-UX-067 (P0):** `CUANDO` se abra `ConvertToPosModal`, `el sistema deberá` poblar el selector de bodegas desde las bodegas reales del tenant (`useWarehouseStore`) eliminando literales hardcoded de ferretería (`Bodega Central Ferretería`, `Patio de Materiales Pesados`, `Almacén Auxiliar de Tornillería`).
- **ERP-UX-068 (P0):** `CUANDO` `prefacturaService` genere datos semilla demo para un `tenantId`, `el sistema deberá` aislar la semilla estrictamente por vertical para no inyectar artículos Josase (cemento, PVC, varilla) en tenants pesqueros.
- **ERP-UX-069 (P2):** `El sistema deberá` aislar o filtrar las claves persistidas en `localDb` (`clientes`, `productsCatalog`, `productPricings`, `stock`, `quotations`, `lastClientPrices`, plantillas B2B) por `tenantId` activo evitando contaminación cruzada en `b2bCustomerPortalService`.
- **ERP-UX-070 (P0):** `CUANDO` el usuario cambie de empresa desde cualquier tenant de ferretería (`tenant-03`) hacia cualquier tenant pesquero (no solo `tenant-01`), `el sistema deberá` restaurar íntegramente catálogo, clientes y stock de pescadería sin residuos de ferretería en stores o almacenamiento local.
- **ERP-UX-071 (P0):** `MIENTRAS` el usuario opere `B2BExternalSalesView` y `B2BProductCatalogStep`, `el sistema deberá` filtrar productos, categorías y clientes pertenecientes exclusivamente al tenant/vertical activo.
- **ERP-UX-072 (P2):** `MIENTRAS` se renderice la subpestaña `Mesa B2B POS` dentro de `PricingView`, `el sistema deberá` respetar el `tenantId` activo y no autogenerar cotizaciones demo de ferretería al montar la vista.
- **ERP-UX-073 (P0):** `CUANDO` se configure un ítem en `B2BProductCatalogStep`, `el sistema deberá` soportar las 3 modalidades de Catch Weight del contrato B2B (`CATCH_WEIGHT_PIEZAS`, `PESO_DIRECTO` con kilogramos decimales, y `UNIDADES_FIJAS` para ítems por unidad).
- **ERP-UX-074 (P0):** `CUANDO` el vendedor ingrese cantidades en el configurador B2B, `el sistema deberá` permitir entrada numérica directa (entera o decimal según modalidad) mayor que `0` y validada contra disponibilidad real.
- **ERP-UX-075 (P2):** `DONDE` la modalidad sea `CATCH_WEIGHT_PIEZAS`, `el sistema deberá` calcular y previsualizar el peso nominal (`piezas * promedioGramos / 1000`) con precisión de 3 decimales y rangos de calibre configurables por producto.
- **ERP-UX-076 (P0):** `El sistema deberá` calcular el stock disponible B2B descontando reservas activas (`Math.max(0, stockFisico - stockReserved)`) y bloquear o advertir sobreventas que excedan el saldo neto.
- **ERP-UX-077 (P0):** `El sistema deberá` unificar la fórmula de subtotal por línea en `B2BCartSummaryStep` y `B2BProductCatalogStep` redondeando a entero COP (`Math.round(pesoEstimado * precio)` para peso/piezas y `Math.round(cantidad * precio)` para `UNIDADES_FIJAS`), diferenciando visualmente `und` vs `~ kg nominales`.
- **ERP-UX-078 (P2):** `El sistema deberá` corregir el doble signo monetario (`$$`) en alertas de crédito de `B2BCartSummaryStep` y aplicar `tabular-nums` en pesos nominales y totales COP.
- **ERP-UX-079 (P0):** `CUANDO` un cliente HORECA configure un producto en modalidad `KILOGRAMOS_ESTIMADOS` dentro de `B2BItemConfiguratorModal`, `el sistema deberá` aceptar decimales (`step="0.1"`) y calcular el peso nominal por pieza desde los metadatos del SKU en lugar de usar `0.45` fijo.
- **ERP-UX-080 (P0):** `CUANDO` una cotización B2B sea convertida a preventa POS mediante `B2BQuotationService`, `el sistema deberá` propagar `modalidadVenta`, `pesoEstimado` y calibre hacia la preventa y persistir cotizaciones por `tenantId`.
- **ERP-UX-081 (P2):** `El sistema deberá` incorporar la tarifa `ESPECIAL` en el tipado `Cliente['tipoPrecio']` y en la resolución de precios del catálogo B2B junto a `POS`, `RESTAURANTE` y `MAYORISTA`.
- **ERP-UX-082 (P0):** `CUANDO` se consulte el precio de un SKU para un cliente B2B, `el sistema deberá` cruzar `useClientStore.lastClientPrices` (precio pactado), `promocion_activa` y lista de precios del cliente, mostrando una insignia clara del origen tarifario.
- **ERP-UX-083 (P0):** `CUANDO` el vendedor cambie de cliente en el Paso 1 teniendo ítems en el carrito B2B, `el sistema deberá` recalcular los precios unitarios del carrito según la tarifa del nuevo cliente (y tipar `onSelectCliente` como `(cliente: Cliente | null) => void`).
- **ERP-UX-084 (P2):** `SI` el precio resuelto de un ítem es `<= 0` o viola el margen mínimo definido en `differentialPricingService`, `ENTONCES el sistema deberá` bloquear el precio `<= 0` y exigir autorización o advertencia de margen mínimo antes de agregar/guardar la línea.
- **ERP-UX-085 (P0):** `CUANDO` se cargue el catálogo del Portal HORECA (`b2bCustomerPortalService`), `el sistema deberá` sincronizar precios y existencias contra el inventario vivo del tenant (`useInventoryStore.products`) en lugar de depender únicamente de multiplicadores estáticos hardcoded.
- **ERP-UX-086 (P0):** `El sistema deberá` alinear los 3 pasos de `B2BExternalSalesView` con los tokens Dark Glassmorphism V8 60-30-10 (`#0B1120`/`#111827`/`#0EA5E9`, eliminando superficies `bg-white` disonantes) y montar el modal de Catch Weight mediante `createPortal(..., document.body)`.

### 2.3 Bloqueos de Navegación / Dead Ends (`ERP-UX-087` a `ERP-UX-091` — 5 Tickets: 4 P0, 1 P1)
- **ERP-UX-087 (P0 — Unión Mod=P0 / Master=P2):** *Sticky Footer en Paso 2 y habilitación visual/funcional del tab `[3. Resumen]`.*
  - `MIENTRAS` el vendedor navegue el Paso 2 (`Catálogo Táctil` de `/ventas_b2b`), `el sistema deberá` fijar un Sticky Footer (`sticky bottom-0`) con el subtotal acumulado a la izquierda y el CTA primario `[ Avanzar a Resumen (Paso 3) ]` a la derecha, manteniendo habilitado el clic directo sobre el tab `[3. Resumen]` cuando exista al menos 1 ítem en el carrito.
- **ERP-UX-088 (P0 — Mod=P0 / Master=P0):** *Virtualización del catálogo B2B sin congelar el hilo principal.*
  - `CUANDO` el catálogo B2B supere cientos o más de 5.000 referencias, `el sistema deberá` renderizar únicamente las filas visibles mediante virtualización sin dependencias externas (`useVirtualGrid` / windowing de altura fija), manteniendo el hilo principal libre para responder instantáneamente en Sidebar y Topbar.
- **ERP-UX-089 (P0 — Mod=P0 / Master=P0):** *Feedback explícito (Toast) y `cursor-not-allowed` en Stepper `[3. Resumen]` bloqueado.*
  - `SI` el vendedor hace clic en `[3. Resumen]` con el carrito vacío (o sin cliente seleccionado), `ENTONCES el sistema deberá` mostrar cursor `cursor-not-allowed` en el botón del Stepper y disparar un Toast no bloqueante con el mensaje `'Agregue al menos un producto para continuar'`.
- **ERP-UX-090 (P1 — Unión Mod=P1 / Master=P2):** *Botón de salida de emergencia `[ Cancelar Pedido ]` con modal de confirmación.*
  - `MIENTRAS` exista un pedido B2B en curso, `el sistema deberá` mostrar en la cabecera del flujo B2B el botón `[ Cancelar Pedido ]`; `CUANDO` el usuario confirme la cancelación en el modal, `el sistema deberá` vaciar el carrito, limpiar cliente/observaciones y restablecer `/ventas_b2b` al Paso 1 (o redirigir a `/dashboard` si el usuario lo elige).
- **ERP-UX-091 (P0 — Unión Mod=P1 / Master=P0):** *Limpieza automática de estado (`useEffect` cleanup) al desmontar `/ventas_b2b`.*
  - `CUANDO` el componente `B2BExternalSalesView` se desmonte al navegar fuera de `/ventas_b2b` sin haber finalizado el pedido, `el sistema deberá` ejecutar un cleanup en `useEffect` que reinicie el flujo al Paso 1 y descarte el estado transitorio no confirmado.

### 2.4 Compras en Muelle (`ERP-UX-092` a `ERP-UX-100` — 9 Tickets: 7 P0, 1 P1, 1 P2)
- **ERP-UX-092 (P0 — Mod=P0 / Master=P0):** *Estado `'Pendiente'` para `TOTAL COMPRAS` en Paso 1.*
  - `MIENTRAS` el operador se encuentre en la recepción activa (Paso 1 o Paso 2) sin recepciones liquidadas en el turno, `el sistema deberá` mostrar `'Pendiente'` (o indicador transitorio sin signo `$` desalineado) en el KPI `TOTAL COMPRAS` hasta completar la liquidación del Paso 3.
- **ERP-UX-093 (P0 — Unión Mod=P0 / Master=P2):** *Selector de Proveedor `Nombre_Proveedor (NIT)` sin truncamiento y Razón Social en `<input readOnly />`.*
  - `CUANDO` el operador seleccione un proveedor en el Paso 1 de Muelle, `el sistema deberá` desplegar `Nombre_Proveedor (NIT)` completo con `title` informativo y autocompletar el campo `Razón Social / Identificación` en un `<input readOnly />` en lugar del texto estático `'Ningún proveedor seleccionado'`.
- **ERP-UX-094 (P0 — Mod=P0 / Master=P0):** *Hard-Stop HACCP obligatorio para `Pescado Fresco > 4.0°C`.*
  - `SI` el tipo de conservación es `Pescado Fresco` (`FRESCO`) y la temperatura ingresada supera `4.0°C`, `ENTONCES el sistema deberá` cambiar el semáforo térmico a estado rojo (`ALERTA CRÍTICA`, `permitido = false`) y deshabilitar estrictamente el botón `[CONTINUAR A BÁSCULA]` (y el acceso directo por Stepper al Paso 2), exigiendo rechazo del furgón o código válido de anulación de supervisor con registro de auditoría.
- **ERP-UX-095 (P0 — Mod=P0 / Master=P0):** *Transición al Paso 2 con scroll al top y bloqueo de duplicados.*
  - `CUANDO` el formulario del Paso 1 sea válido y el operador pulse `[CONTINUAR A BÁSCULA]`, `el sistema deberá` actualizar el Stepper al Paso 2 (`Báscula & Canastillas`), desmontar/ocultar el formulario del Paso 1 para evitar registros duplicados y ejecutar scroll al tope superior de la vista.
- **ERP-UX-096 (P1 — Unión Mod=P1 / Master=P2):** *Limpieza del Header global y reparación de breadcrumb truncado en Muelle.*
  - `MIENTRAS` la ruta activa sea `compras_muelle` (o cualquier vista logística/WMS), `el sistema deberá` ocultar los accesos rápidos del POS (`Kanban Caja` y `Facturar POS`) en el Header global y ampliar el contenedor de dominio del breadcrumb para evitar cortes de texto.
- **ERP-UX-097 (P0 — Unión Mod=P1 / Master=P0):** *Modal rápido `[+ Nuevo Proveedor]` sin pérdida de datos y con autoselección síncrona.*
  - `CUANDO` el operador pulse `[+ Nuevo Proveedor]` en el Paso 1, `el sistema deberá` abrir un modal compacto en portal (Nombre, NIT y Tipo: Cooperativa/Barco/Pescador/Transportadora) preservando intactos temperatura, placa y demás campos ya digitados; al guardar, `el sistema deberá` leer el store actualizado sin *stale closure* y autoseleccionar inmediatamente al proveedor creado.
- **ERP-UX-098 (P0 — Unión Mod=P1 / Master=P0):** *Contraste WCAG AA y barra de progreso en el Stepper de Muelle.*
  - `El sistema deberá` renderizar el Stepper de Muelle con numeración clara `(1, 2, 3)`, conector visual de progreso entre pasos, contraste mínimo AA (`>= 4.5:1`, `#94A3B8`/`#CBD5E1` sobre oscuro o `#475569` sobre claro) y estilo jerárquico que no compita visualmente con `[+ Nuevo Proveedor]`.
- **ERP-UX-099 (P2 — Mod=P2 / Master=P2):** *Input de fecha nativo con valor por defecto `hoy - 1 día`.*
  - `El sistema deberá` usar un control nativo `<input type="date" />` para `Fecha de Faena / Captura` inicializado por defecto a `hoy - 1 día` en hora local (`getYesterdayLocalDate()`).
- **ERP-UX-100 (P0 — Unión Mod=P2 / Master=P0):** *Alineación `tabular-nums` y formato `0,00 kg` en KPIs de Recepción.*
  - `El sistema deberá` formatear los KPIs superiores de Muelle (`FURGONES RECIBIDOS`, `KILOS NETOS`, `TOTAL COMPRAS`) con `tabular-nums` y mostrar los kilogramos netos en formato local colombiano a 2 decimales (`0,00 kg`).

### 2.5 Alistamiento & Despachos (`ERP-UX-101` a `ERP-UX-105` — 5 Tickets: 0 P0, 2 P1, 3 P2)
- **ERP-UX-101 (P1):** *Sincronizar Breadcrumb con taxonomía `Compras & Logística`.*
  - `MIENTRAS` el usuario navegue por `compras_muelle`, `compras`, `alistamiento`, `despachos` o `metricas_otif`, `el sistema deberá` mostrar `'Compras & Logística'` como dominio en el breadcrumb del Header global, en sincronía exacta con el Sidebar y sin romper la clasificación interna `RouteDomain` existente.
- **ERP-UX-102 (P1):** *Ocultar botones de POS (`Kanban Caja` y `Facturar POS`) en todas las vistas logísticas/WMS.*
  - `MIENTRAS` la ruta activa pertenezca al conjunto de rutas logísticas/WMS (`LOGISTICS_WMS_ROUTES`), `el sistema deberá` omitir del Header global los botones `#topbar-btn-comandas-kanban` y `#topbar-btn-facturar-pos`.
- **ERP-UX-103 (P2):** *Badges en `0` en color neutro Slate 600 y contador vivo de rutas activas.*
  - `CUANDO` el contador de un tab en `DispatchView` sea `0`, `el sistema deberá` renderizar el badge en tono neutro (`bg-slate-600 text-slate-200`), reservando colores de acento/estado únicamente cuando `count > 0`; asimismo `src/App.tsx` deberá alimentar `activeRoutesCount` dinámicamente desde los manifiestos en curso y `EnterpriseSidebar` mantendrá ocultos los badges `0` mediante `undefined` (según `enterpriseSidebar.test.tsx:28-47`), aplicando `bg-slate-600 text-slate-200` únicamente si un badge `0` llegara a mostrarse.
- **ERP-UX-104 (P2):** *Componente genérico `EmptyState` con ilustración SVG sutil y CTAs.*
  - `CUANDO` no existan registros en `AlistamientoBodegaView` ni en cualquiera de las 4 pestañas de `DispatchView`, `el sistema deberá` renderizar un componente reutilizable `EmptyState` con ícono SVG sutil (`opacity-50`), título, subtítulo descriptivo y al menos una acción (`[ Recargar ]`, `[ Ver Historial ]`, `[ Ir a Alistamiento ]` o `[ + Planificar Nueva Ruta ]`).
- **ERP-UX-105 (P2):** *Jerarquía visual diferenciada en cabecera de Despachos.*
  - `El sistema deberá` estilizar `[App Conductor PWA]` como acción secundaria (`outline` o `ghost` con icono `Smartphone`) y `[+ Nueva Hoja de Ruta]` como acción primaria sólida en el color acento 10% (`#0EA5E9`), eliminando gradientes competidores.

---

## 3. Mandatorio Multi-Phase System Modeling (Mermaid.js)

### 3.1 Diagrama 1: Flujo de Procesos y Ciclo de Vida (Process Flowchart)
```mermaid
flowchart TD
    Start(["Inicio de Sesion y Carga de App Shell"]) --> LoadRole["Consultar menuService y Rol Granular"]
    LoadRole --> DesktopCheck{"Viewport >= 1024px?"}
    DesktopCheck -->|Si| ExpandSidebar["Renderizar Sidebar Expandido 240px + 6 Dominios Acordeon"]
    DesktopCheck -->|No| CompactSidebar["Renderizar Sidebar Colapsado / Drawer Movil"]

    ExpandSidebar --> SelectModule{"Modulo Seleccionado"}
    CompactSidebar --> SelectModule

    SelectModule -->|"/ventas_b2b"| B2BStep1["Paso 1: Seleccionar Cliente Tenant-Scoped"]
    B2BStep1 --> B2BStep2["Paso 2: Catalogo Virtualizado + Catch Weight + Listas de Precio"]
    B2BStep2 --> B2BSticky["Sticky Footer CTA o Tab 3 Resumen"]
    B2BSticky --> B2BStep3["Paso 3: Resumen COP Entero + Confirmar Pedido"]

    SelectModule -->|"/compras_muelle"| MuelleStep1["Paso 1: Furgon, Proveedor NIT y Termometro HACCP"]
    MuelleStep1 --> HaccpGate{"Pescado Fresco <= 4.0C o Override?"}
    HaccpGate -->|Si| MuelleStep2["Paso 2: Bascula y Canastillas + Scroll Top"]
    MuelleStep2 --> MuelleStep3["Paso 3: Liquidacion y Actualizacion TOTAL COMPRAS"]

    SelectModule -->|"/alistamiento o /despachos"| LogShell["Topbar sin POS + Breadcrumb Compras & Logistica"]
    LogShell --> HasData{"Registros > 0?"}
    HasData -->|No| ShowEmpty["Renderizar EmptyState con SVG opacity-50 y CTA"]
    HasData -->|Si| ShowOps["Mostrar Pedidos / Manifiestos con Badges Dinamicos"]
```

### 3.2 Diagrama 2: Lógica de Decisiones y Edge Cases (Decision Logic)
```mermaid
flowchart TD
    Event["Evento de Usuario o Cambio de Ruta"] --> GateType{"Tipo de Evaluacion"}

    GateType -->|"Acceso URL o Cambio Tenant"| AuthCheck{"isRouteAuthorized(route, role, tenant)?"}
    AuthCheck -->|No| Render403["Renderizar Vista 403 o Redirigir a Dashboard"]
    AuthCheck -->|Si| CheckLogistics{"isLogisticsOrWmsRoute(route)?"}
    CheckLogistics -->|Si| HidePosTopbar["Ocultar Kanban Caja y Facturar POS + Breadcrumb Compras & Logistica"]
    CheckLogistics -->|No| ShowPosTopbar["Mantener Atajos POS en Topbar"]

    GateType -->|"Clic Tab 3 Resumen B2B"| CartEmpty{"selectedCliente && cartItems > 0?"}
    CartEmpty -->|No| ToastBlocked["cursor-not-allowed + Toast Agregue al menos un producto"]
    CartEmpty -->|Si| GoStep3["Avanzar a Paso 3 Resumen"]

    GateType -->|"Cambio de Cliente en B2B"| HasCart{"cartItems.length > 0?"}
    HasCart -->|Si| RepriceCart["Recalcular precioPactado via lastClientPrices + Tarifa Nuevo Cliente"]
    HasCart -->|No| UpdateClient["Actualizar Cliente Activo"]

    GateType -->|"Validacion Termica Muelle"| TempCheck{"tipo == FRESCO y temp > 4.0C?"}
    TempCheck -->|Si| OverrideCheck{"Codigo Supervisor o Rechazo?"}
    OverrideCheck -->|No| HardStop["Bloquear Boton Bascula y Stepper Paso 2 en Rojo"]
    OverrideCheck -->|Si| AllowStep2["Permitir Paso 2 con Auditoria"]
    TempCheck -->|No| AllowStep2

    GateType -->|"Desmontaje /ventas_b2b"| OrderDone{"Pedido Finalizado?"}
    OrderDone -->|No| WipeState["useEffect Cleanup: Reset Step 1 y Limpiar Carrito"]
    OrderDone -->|Si| KeepHistory["Preservar Confirmacion"]
```

### 3.3 Diagrama 3: Modelo Entidad-Relación (Entity Relationship Diagram)
```mermaid
erDiagram
    TENANT_CONFIG ||--o{ MENU_PERMISSION : governs
    TENANT_CONFIG ||--o{ PRODUCT_CATALOG : isolates
    TENANT_CONFIG ||--o{ CLIENT_MASTER : owns
    TENANT_CONFIG ||--o{ SUPPLIER_MASTER : owns
    CLIENT_MASTER ||--o{ CLIENT_LAST_PRICE : negotiates
    CLIENT_MASTER ||--o{ B2B_ORDER : places
    PRODUCT_CATALOG ||--o{ CLIENT_LAST_PRICE : prices
    PRODUCT_CATALOG ||--o{ B2B_ORDER_LINE : included_in
    B2B_ORDER ||--|{ B2B_ORDER_LINE : contains
    SUPPLIER_MASTER ||--o{ DOCK_RECEIPT : delivers
    DOCK_RECEIPT ||--o{ HACCP_TEMP_AUDIT : records
    B2B_ORDER ||--o{ DELIVERY_MANIFEST : assigned_to

    TENANT_CONFIG {
        string tenant_id PK
        string vertical_type
        string display_name
        string hidden_nav_keys
    }
    MENU_PERMISSION {
        string route_id PK
        string domain_id
        string breadcrumb_domain
        string allowed_roles
        boolean is_logistics_wms
    }
    PRODUCT_CATALOG {
        string sku PK
        string tenant_id FK
        string unidad_medida
        decimal stock_fisico
        decimal stock_reserved
        decimal precio_mayorista
        decimal precio_restaurante
        decimal precio_especial
    }
    CLIENT_MASTER {
        string client_id PK
        string tenant_id FK
        string tipo_precio
        decimal cupo_credito
    }
    CLIENT_LAST_PRICE {
        string id PK
        string client_id FK
        string sku FK
        decimal precio_pactado
    }
    B2B_ORDER {
        string order_id PK
        string tenant_id FK
        string client_id FK
        string estado
        integer total_cop
    }
    B2B_ORDER_LINE {
        string line_id PK
        string order_id FK
        string sku FK
        string modalidad_venta
        decimal cantidad
        decimal peso_estimado_kg
        integer subtotal_cop
    }
    SUPPLIER_MASTER {
        string supplier_id PK
        string tenant_id FK
        string nombre
        string nit
        string tipo_proveedor
    }
    DOCK_RECEIPT {
        string receipt_id PK
        string tenant_id FK
        string supplier_id FK
        string tipo_conservacion
        decimal temperatura_c
        date fecha_faena
        decimal kilos_netos
        integer total_compras_cop
    }
    HACCP_TEMP_AUDIT {
        string audit_id PK
        string receipt_id FK
        boolean haccp_blocked
        string override_code
        string supervisor_id
    }
    DELIVERY_MANIFEST {
        string manifest_id PK
        string tenant_id FK
        string estado
        integer pedidos_count
    }
```

### 3.4 Diagrama 4: Secuencia Temporal de Interacción
```mermaid
sequenceDiagram
    autonumber
    actor Operador as Operador / Vendedor
    participant Sidebar as EnterpriseSidebar + Topbar
    participant Auth as menuService + useAuthStore
    participant B2B as B2BExternalSalesView (Virtualizado)
    participant Pricing as PricingEngine + LocalDb (Tenant)
    participant Muelle as DockReceivingWizard (Step1 HACCP)

    Operador->>Sidebar: Inicia sesion (desktop >= 1024px)
    Sidebar->>Auth: Solicita getAllowedMenu(effectiveRole, tenantConfig)
    Auth-->>Sidebar: Retorna dominios autorizados (sin colapsar rol)
    Sidebar-->>Operador: Renderiza Sidebar 240px, 1 acordeon abierto, Sticky Footer

    Operador->>B2B: Navega a /ventas_b2b y selecciona Cliente B2B
    B2B->>Pricing: Carga catalogo filtrado por tenantId y useVirtualGrid
    Pricing-->>B2B: Retorna SKUs pesables sin residuos de Ferreteria
    Operador->>B2B: Configura CATCH_WEIGHT_PIEZAS o PESO_DIRECTO
    B2B->>Pricing: Cruza lastClientPrices, promocion_activa y stockReserved
    Pricing-->>B2B: Precio verificado (> 0) y subtotal COP redondeado
    Operador->>B2B: Pulsa [Avanzar a Resumen (Paso 3)] en Sticky Footer
    B2B-->>Operador: Muestra Resumen Paso 3 o Toast si carrito vacio

    Operador->>Sidebar: Navega a /compras_muelle
    Sidebar-->>Operador: Oculta botones POS y sincroniza Breadcrumb Compras & Logistica
    Operador->>Muelle: Selecciona Proveedor (NIT) e ingresa 15C en Pescado Fresco
    Muelle-->>Operador: Activa Hard-Stop Rojo y deshabilita Paso 2 hasta corregir o anular
```

### 3.5 Diagrama 5: Arquitectura por Capas y Componentes
```mermaid
flowchart TB
    subgraph PresentationLayer["Capa de Presentacion (React 18 + Tailwind 60-30-10)"]
        Shell["EnterpriseSidebar.tsx + EnterpriseTopbar.tsx + AppRouter.tsx"]
        B2BViews["B2BExternalSalesView.tsx + B2BSteps + B2BQuotationView.tsx"]
        MuelleViews["PurchasesReceivingView.tsx + DockReceivingWizard.tsx + Step1FurgonCadenaFrio.tsx"]
        LogViews["AlistamientoBodegaView.tsx + DispatchView.tsx + EmptyState.tsx"]
    end

    subgraph LogicLayer["Capa de Logica Pura, Hooks y Stores"]
        MenuSvc["menuService.ts + AppRoute.ts (RBAC, Breadcrumb, WMS Set)"]
        PricingSvc["b2bPricing / differentialPricingService.ts + useVirtualGrid.ts"]
        TenantStores["useAppStore.ts + useAuthStore.ts + useInventoryStore.ts"]
        DockSvc["dockPurchasesReceivingService.ts (HACCP Hard-Stop) + deliveryRouteService.ts"]
    end

    subgraph DataLayer["Capa de Validacion, Contratos y Persistencia"]
        Schemas["dockPurchasesReceiving.schema.ts + b2b.contracts.ts"]
        LocalDB["localDb.ts (Namespaced por tenantId) + prefacturaService.ts"]
        SupabaseDB["Supabase PostgreSQL (RLS tenant_id)"]
    end

    Shell --> MenuSvc
    Shell --> TenantStores
    B2BViews --> PricingSvc
    B2BViews --> TenantStores
    MuelleViews --> DockSvc
    LogViews --> DockSvc
    MenuSvc --> TenantStores
    PricingSvc --> LocalDB
    DockSvc --> Schemas
    LocalDB --> SupabaseDB
```

---

## 4. Distribución Consolidada por Milestones & Sprints (51 Tickets)

| Milestone | Sprint Foco | Tickets Asignados (`ERP-UX-*`) | Conteo por Prioridad (Unión Estricta) | Esfuerzo Ref. (Módulo / Master) |
| :--- | :--- | :--- | :--- | :--- |
| **M2 — App Shell, Routing & Sidebar** | Sprints 1, 2, 3 | `055`..`064` + `101`, `102` (vínculo `096` en M4; apoyo `103` Sidebar) | **3 P0**, **8 P1**, **1 P2** (12 únicos) | `56h` Sidebar + `4h` Shell = `60h` / `24h` Master |
| **M3 — Ventas B2B & Bloqueos** | Sprints 1, 2, 3 | `065`..`086` + `087`..`091` | **19 P0** (`15` B2B + `4` Dead Ends), **1 P1** (`090`), **7 P2** | `119h` / `108h` |
| **M4 — Compras en Muelle** | Sprints 1, 2, 3 | `092`..`095`, `097`..`100` (y vínculo `096` con M2) | **7 P0**, **1 P1** (`096`), **1 P2** (`099`) | `32h` Muelle (+ `3h` `096`) / `36h` |
| **M5 — Alistamiento & Despachos** | Sprints 2, 3 | `103`, `104`, `105` (+ integración `101`/`102` con M2) | **0 P0**, **2 P1** (`101/102` en M2), **3 P2** (`103/104/105`) | `8h` Vistas (+ `4h` `101/102`) / `12h` |
| **E2E_TRACK & M6 — E2E & QA Final** | Gate Final | Cobertura Playwright `spec067-*` + Tier 5 + DevTools | **51/51 Certificados** | Validación transversal |
| **TOTAL BACKLOG `SPEC-067`** | **3 Sprints + E2E** | **`ERP-UX-055` a `ERP-UX-105` (51 Tickets)** | **29 P0 + 10 P1 + 12 P2 = 51 Tickets** | **222h (Módulo) / 176h (Master)** |
