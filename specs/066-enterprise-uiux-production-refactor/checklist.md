# Checklist de Control de Calidad — SPEC-066 (Reingeniería Integral UI/UX Enterprise)

Este checklist establece los criterios de verificación industrial para certificar los 54 tickets de la reingeniería frontend (`ERP-UX-001` a `ERP-UX-054`), organizados en 7 Puertas de Control de Calidad (Quality Gates) antes de cualquier paso a producción.

---

## Gate 1: Seguridad Operativa y Poka-Yoke (Prevención de Errores)

- [x] **CH-SEC-01 (ERP-UX-001):** El botón destructivo `Reset DB` (`#topbar-btn-purge-db`) no existe en el DOM en builds de producción (`NODE_ENV === 'production'`).
- [ ] **CH-SEC-02 (ERP-UX-001):** En entornos de desarrollo/staging, la purga de datos vive exclusivamente en `Configuración > Herramientas de Entorno` y exige digitar la palabra de confirmación `'RESET'`.
- [x] **CH-SEC-03 (ERP-UX-006):** Todo producto con precio `<= $0` se muestra bloqueado con badge de advertencia `Sin precio` y no puede ser añadido al carrito del POS bajo ninguna circunstancia.
- [x] **CH-SEC-04 (ERP-UX-012):** Para el rol `cajero`, el campo de `SALDO TEÓRICO GLOBAL` permanece estrictamente enmascarado (`$ ••••••`) antes, durante y después del conteo físico.
- [x] **CH-SEC-05 (ERP-UX-012):** El cálculo de descuadre (sobrante o faltante) se procesa en el backend y solo es audible y visible para roles `admin` o `supervisor`.
- [x] **CH-SEC-06 (ERP-UX-014):** Si el turno de caja supera las 24 horas de apertura continua, se renderiza un banner persistente de alerta ámbar/roja con la fecha original de apertura.

---

## Gate 2: Aislamiento Multi-Tenant y Consistencia de Dominio

- [x] **CH-TEN-01 (ERP-UX-002):** Al seleccionar el tenant `Ferretería Josase` (o cualquier tenant no pesquero), no se renderiza ninguna mención a `Cuarto Frío`, `0 listos en cava`, `Compras en Muelle` ni `Alquiler Cuarto Frío`.
- [x] **CH-TEN-02 (ERP-UX-002):** En los filtros de egresos de caja para una ferretería, no existe el filtro de categoría con el emoji `🐟 Pescado`; se reemplaza por categorías genéricas (`Proveedores`, `Servicios`, `Caja Menor`).
- [x] **CH-TEN-03 (ERP-UX-003):** Se elimina el botón redundante `[🔨 Josase ⇄]` de la barra global superior.
- [x] **CH-TEN-04 (ERP-UX-003):** El conmutador de empresas/sedes se ubica en la cabecera del Sidebar mostrando el nombre completo de la razón social y sede activa sin truncamientos.
- [x] **CH-SCL-01 (ERP-UX-008):** Controles de báscula digital (lectura peso, display industrial en `font-mono`, botón Tara >= 44px) se activan exclusivamente para artículos pesables y se ocultan si el tenant no maneja pesaje (ej. Ferretería Josase).
- [x] **CH-TEN-05 (ERP-UX-028):** Si la empresa opera en modalidad de caja unificada (`resolveCashRegisterMode`), se oculta el botón/modal de traslado entre cajas (`btn-traslado-dinero` / `Mover Plata entre Cajas`) y los selectores de múltiples cajas; en modo múltiple actualiza la insignia a `Multi-Caja · [Sede]`.

---

## Gate 3: Ergonomía de Puesto de Trabajo, Layout y Viewport

- [x] **CH-LAY-01 (ERP-UX-015):** La barra superior global (`EnterpriseTopbar`) tiene una altura estricta de 56px (`h-14 flex-nowrap`) en 3 zonas (`left -> center -> right`) en una sola fila horizontal sin saltos de línea ni desbordamiento interno a `1280×720` y `1366×768` incluso con Sidebar expandido (`284px`).
- [x] **CH-LAY-02 (ERP-UX-015):** El breadcrumb de navegación (`topbar-breadcrumb`) muestra 2 niveles (`Sección / Vista Actual`) con `whitespace-nowrap`, elipsis limpia y atributo `title` (`102.95px` visibles en `1280px`, `166.8px` en `1366px`), sin recortar nombres a una sola letra (`P.`).
- [x] **CH-LAY-03 (ERP-UX-004):** Al acceder a la vista de POS (`currentView === 'pos'`), el Sidebar del ERP se colapsa automáticamente a un riel compacto de 64px (`w-16`).
- [x] **CH-LAY-04 (ERP-UX-004):** En la barra operativa del POS, el input de búsqueda de productos garantiza un ancho mínimo de `320px` (`min-w-[320px]`), sin recortar el selector de clientes (`Consumidor Final`) ni la lista de asesores.
- [x] **CH-LAY-05 (ERP-UX-005):** Las tarjetas y tablas del catálogo muestran el nombre completo de la referencia (incluyendo medidas 30mm/70mm, lado Derecho/Izquierdo o variantes).
- [x] **CH-LAY-06 (ERP-UX-023):** Se eliminan los recuadros azules de siglas redundantes (`CYI`, `CYS`) que consumían el 35% del área de cada tarjeta de producto, se deduplican categorías solapadas (`SERVICIOS` en `Servicios & Alquiler`) y se aseguran botones con altura `>= 44px`.
- [x] **CH-LAY-07 (ERP-UX-018):** El menú lateral cuenta con scroll vertical visible antes del botón `Cerrar Sesión` para no asfixiar la navegación en monitores de 768px de alto.

---

## Gate 4: Flujo Keyboard-First y Atajos de Teclado

- [x] **CH-KEY-01 (ERP-UX-007):** Se resuelve la colisión del atajo `F4`: en el POS, `F4` aplica el descuento al carrito sin disparar la navegación global a "Facturar POS".
- [x] **CH-KEY-02 (ERP-UX-009):** En la vista de Comandas & Preventas (Kanban), el atajo `F9` opera únicamente sobre la tarjeta seleccionada (enfocada con flechas `↑` / `↓`) o sobre el primer turno FIFO de la fila.
- [x] **CH-KEY-03 (ERP-UX-022):** Al abrir el POS, finalizar un cobro o agregar un ítem, el foco del cursor retorna automáticamente al buscador de productos (`#pos-product-search-input` / `#pos-light-product-search-input`).
- [x] **CH-KEY-04 (ERP-UX-033):** Si el operador ya se encuentra dentro de la vista POS o Kanban, su botón respectivo en el Header se muestra en estado "Activo" (`aria-current="page"`, estilos activos y tooltips de vista activa) para evitar clics redundantes.
- [x] **CH-KEY-05 (ERP-UX-037):** Los atajos de teclado se documentan y renderizan en la UI usando componentes visuales `<kbd>` (`F2`, `F4`, `F6`, `F7`, `F8`, `F9`, `Ctrl+S`, `F1–F12`), eliminando corchetes planos de texto.

---

## Gate 5: Arquitectura Cromática 60-30-10 & Accesibilidad WCAG 2.1 AA

- [x] **CH-CLR-01 (ERP-UX-017):** Se implementa la regla cromática 60-30-10:
  - **60% Fondo/Canvas:** `#0B1120` (Modo Oscuro) / `#F8FAFC` (Modo Claro).
  - **30% Superficie/Tarjetas:** `#111827` (Modo Oscuro) / `#FFFFFF` (Modo Claro) con bordes `#1E293B` / `#E2E8F0`.
  - **10% Acentos/CTAs:** `#0EA5E9` (Modo Oscuro) / `#0284C7` (Modo Claro).
- [x] **CH-CLR-02 (ERP-UX-019):** Se elimina el bloque de calendario blanco puro (`#FFFFFF`) del Dashboard en modo oscuro; se unifica al fondo abisal y bordes oscuros sin causar choque visual.
- [x] **CH-CLR-03 (ERP-UX-032):** El color rojo de alerta (`#EF4444` / `#F43F5E`) se retira de estados neutros seleccionados (menú lateral activo y filtro `Todos (3)` en Kanban); se emplea el color primario de marca `#0EA5E9`.
- [x] **CH-CLR-04 (ERP-UX-021):** En la tarjeta de `Notas de Crédito Hoy`, el badge renderiza color gris neutro (`#94A3B8`) cuando el valor es `$0`, activando rojo únicamente si `valor > 0`.
- [x] **CH-CLR-05 (ERP-UX-016):** El badge `● ONLINE` blanco brillante se atenúa a un micro-indicador verde de 8px; solo se expande a advertencia visible si se pierde la conexión de red (`Modo Offline`).
- [x] **CH-CLR-06 (ERP-UX-017):** Todos los textos secundarios (`#94A3B8` / `#64748B`) cumplen con ratio de contraste mínimo `>= 4.5:1` sobre su superficie de fondo según WCAG 2.1 AA.

---

## Gate 6: Integridad Contable, Microcopy y Erradicación de Artefactos de IA

- [x] **CH-ACC-01 (ERP-UX-013):** En Gestión de Cajas, la fórmula de liquidación cumple la identidad matemática: `Base Inicial ($1.000) + Ingresos por Ventas ($0) - Egresos ($0) = Saldo Teórico ($1.000)`. La base no se duplica en el total de ingresos.
- [x] **CH-ACC-02 (ERP-UX-026):** Se aplica un formateador unificado de moneda colombiana `formatCOP()` (`$ 1.000` con punto de miles, junto con `formatIngresoCOP` / `formatEgresoCOP`), eliminando valores con signo negativo/rojo en cero (`$ 0` neutro) y aplicando `font-variant-numeric: tabular-nums` en Gestión de Cajas.
- [x] **CH-ACC-03 (ERP-UX-020):** En el Dashboard, la tarjeta `CAJA DISPONIBLE HOY` desglosa en su microcopy `Base: $X · Ventas: $Y · Egresos: $Z` para cuadrar de inmediato con las tarjetas inferiores.
- [x] **CH-CPY-01 (ERP-UX-029):** Se eliminan del Sidebar los 3 controles falsos de ventana macOS (`[✕] [–] [⤢]`) en favor de la cabecera empresarial con isotipo (`LP`), título del ERP, vertical activa y botón accesible de colapso/expansión.
- [x] **CH-CPY-02 (ERP-UX-030):** Búsqueda global en el proyecto confirma 0 ocurrencias visibles en UI de identificadores técnicos (`RN-06`, `RN-03`), jerga de diseño (`Regla del Niño de 12 Años`, `Tablero Táctil 3 Pasos`) y destellos (`✨`).
- [x] **CH-CPY-03 (ERP-UX-031):** Se unifica la identidad de sesión en un único bloque de perfil en el extremo superior derecho, y el módulo de administración se renombra formalmente a `Configuración & Roles` (erradicando `Master Super Admin GOD` y `Ultra ADMIN`).
- [ ] **CH-CPY-04 (ERP-UX-038):** Se reemplaza la expresión informal `Mover Plata entre Cajas` por `Traslado entre Cajas`, y el icono de apagado (⏻) en cerrar turno se cambia por icono de candado/auditoría.
- [x] **CH-KN-01 (ERP-UX-010):** La columna de *En Espera de Cobro* en Kanban se ordena estrictamente por antigüedad FIFO (pedido más antiguo arriba) con cronómetro de espera en vivo (`Hace 4 min`).
- [x] **CH-KN-02 (ERP-UX-011):** Al transicionar una comanda a *En Cobro Activo*, se preserva visiblemente el Asesor, la Terminal física (`MOSTRADOR-XX` con icono de terminal) y el listado de ítems.
- [x] **CH-KN-03 (ERP-UX-024):** Se unifica el doble botón (`Atender en Ventanilla` vs `Pasar a Cobro`) en un único CTA claro `Llamar / Cobrar (F9)` y menú contextual `⋯` (`Ver ítems`, `Reimprimir comanda`, `Anular preventa`).
- [x] **CH-KN-04 (ERP-UX-025):** El botón `Confirmar Pago` despliega el modal de liquidación en portal con desglose de medios de pago, resumen previo a emisión, bloqueo de reentrancia/saldo insuficiente y cálculo de vueltas antes de emitir la factura final.

---

## Gate 7: Directorio de Clientes, Rendimiento DOM, RBAC & Calidad de Datos DIAN

- [x] **CH-CLI-01 (ERP-UX-039):** Contraste verificado (Cero texto invisible): El 100% de nombres en la lista izquierda, cabecera de ficha y títulos de sección cumplen ratio de contraste `>= 7:1` (AAA) en Dark Mode y Light Mode. Ninguna tarjeta muestra únicamente el NIT con el nombre invisible.
- [x] **CH-CLI-02 (ERP-UX-040):** Prueba de Seguridad Rol VENDEDOR: Al iniciar sesión con rol `vendedor` (Diego), se verifica la ausencia total en UI y bloqueo en API (HTTP 403) de `Reset DB`, selector de empresa, `Importar CSV/Excel` y botón rojo `Desactivar Cliente`.
- [x] **CH-CLI-03 (ERP-UX-041):** Prueba de Estrés con 3.000+ Clientes: La lista maestra implementa virtualización (`VirtualClientList` sobre `calculateVirtualGrid`) y paginación rápida por bloques de 30, manteniendo `<= 30` tarjetas activas simultáneamente en el DOM (`8–12` en vivo con 9.538 clientes) y filtrado `< 250ms` sin congelar el hilo principal.
- [x] **CH-CLI-04 (ERP-UX-042):** Barra fija de guardado (`Sticky Footer`): El pie con `Guardar Cambios (⌘S)` y `Cancelar` permanece fijo (`sticky bottom-0`, visible sin scroll en `1280×720` con `bottom=685px` y `1366×768` con `bottom=733px`). Botones reflejan estado dirty/validez y el modal portalizado (`unsaved-changes-modal`) intercepta cambios de ficha con modificaciones pendientes.
- [x] **CH-CLI-05 (ERP-UX-043):** Integridad de Identificación: Validación estricta por `ClientMasterSchema` (Zod) que rechaza símbolos inválidos (`*`), cadenas literales `'null'`/`'undefined'`/`'NaN'`, celulares en NIT (`3XXXXXXXXX`) y longitudes `< 5` dígitos, con unicidad compuesta por `(tenant_id, numero_identificacion_limpio)` en `ClientsView` y saneamiento de lote en `clientSanitizer.ts` validado sobre los 9.538 clientes de Josase.
- [x] **CH-CLI-06 (ERP-UX-044):** Cumplimiento Fiscal DIAN: Al ingresar un NIT, el Dígito de Verificación (DV) se calcula y renderiza automáticamente con módulo 11 DIAN en campo `readOnly` (`input-client-dv`) y badge `DV: X`. La ficha captura y persiste `Tipo de Persona` (`NATURAL`/`JURIDICA`), `Régimen Tributario`, `Responsabilidad Fiscal` y cascada `Departamento (DANE)` / `Municipio (DANE)`.
- [x] **CH-CLI-07 (ERP-UX-045):** Formato de Tarjeta: Cada tarjeta muestra máximo 2 líneas de nombre (`line-clamp-2 overflow-hidden text-ellipsis`) y fila inferior fija (`client-item-footer-*`) con `Tipo + Número completo` (`whitespace-nowrap tabular-nums`) y badge de cartera (`Sin Deuda` / `Deuda: $...`), eliminando el recorte de NIT (`docClipped = false` verificado con `900162976` y NIT 15 dígitos) y erradicando `.pos-search-bar` de doble marco en favor de `client-search-wrapper` único (`min-h-[48px]`).
- [x] **CH-CLI-08 (ERP-UX-046):** Navegación Master-Detail: La tarjeta activa en la lista izquierda muestra un indicador evidente de selección (borde izquierdo de 3px `#0EA5E9`, superficie `#1E293B` en dark / `#E0F2FE` en light y atributo `aria-selected='true'`), navegable con flechas `↑` y `↓` manteniendo la tarjeta visible en la lista virtualizada.
- [x] **CH-CLI-09 (ERP-UX-047):** Ergonomía de Captura: El campo `Nombre o Razón Social *` se amplía a 2 o 3 columnas (`col-span-full` / `1 / -1`, `732px` en `1366px`) para permitir la lectura y edición cómoda de razones sociales largas (50 a 90 caracteres) con `title` completo y sin `overflowX`.
- [x] **CH-CLI-10 (ERP-UX-048):** Paleta 60-30-10 en Clientes: Cero franjas blancas tipo cebra incrustadas en el modo oscuro (`lightZebraCount = 0`, badge `#ECFDF5` erradicado). Superficie canvas `#0B1120` (`rgb(11, 17, 32)`), paneles `#111827` (`rgb(17, 24, 39)`) / `#1E293B` (`rgb(30, 41, 59)`) con bordes `#334155` (`rgb(51, 65, 85)`).
- [x] **CH-CLI-11 (ERP-UX-049):** Botón `Desactivar Cliente`: Retirado de la cabecera principal y reubicado en menú secundario `'⋯'` (`btn-client-actions-menu` con sección `Zona de peligro`) accesible únicamente para roles administrativos (`admin` / `gerencia`), abriendo modal portalizado (`client-deactivate-modal`) con advertencia de cartera pendiente (`formatCOP`) y facturas abiertas antes de confirmar.
- [x] **CH-CLI-12 (ERP-UX-050):** Erradicación de Defaults Falsos y Carga Segura: El campo dirección vacío usa placeholder descriptivo (`Ej. Cra 27 # 34-12, Bucaramanga`) y jamás persiste el texto quemado `'Sede Comercial'` vía sanitizador estricto en schema y vista. El importador masivo soporta CSV/Excel, valida columnas requeridas y previsualiza errores fila por fila antes de persistir.
- [x] **CH-CLI-13 (ERP-UX-051):** Contadores y Filtros: La cabecera muestra `Mostrando X de Y clientes` con `tabular-nums`, retícula responsiva 2x2 con filtros rápidos por Estado (`Activos` / `Inactivos`), Cartera (`Con Deuda` / `Sin Deuda`), Lista de Precios (`POS` / `HORECA` / `Mayorista`) y Tipo de Persona (`Natural` / `Jurídica`), junto con botón de reseteo rápido (`Limpiar`).
- [ ] **CH-CLI-14 (ERP-UX-052):** Erradicación de Gimmicks de IA: El botón `✨ Autocompletar IA / Smart Fill` se renombra formalmente a `Cargar desde RUT (PDF)` con icono de documento técnico.
- [ ] **CH-CLI-15 (ERP-UX-053):** Formato Monetario y Teléfonos: El campo `Cupo Crédito ($)` aplica formato COP en vivo con `tabular-nums` (`$ 5.000.000`), y el teléfono valida máscara colombiana `+57 3XX XXX XXXX`.
- [ ] **CH-CLI-16 (ERP-UX-054):** Ficha en 3 Pestañas: El formulario monolítico se estructura en pestañas limpias (`Datos Fiscales (DIAN)`, `Comercial & Crédito`, `Historial`) con resumen rápido en cabecera.
