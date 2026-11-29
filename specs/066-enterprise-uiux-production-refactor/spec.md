# SPEC-066: Reingeniería Integral UI/UX Enterprise (54 Tickets / 308 Horas)

## 1. Resumen Ejecutivo (El "Qué" y el "Por Qué")
- **Problema:** Tras una auditoría exhaustiva en 2 fases (`Auditoria_IntegralFrontend_PezcaERP.pdf` de 8 páginas y `Auditoria_UX_UI_Directorio_Clientes_La_Pezcaderia_ERP.pdf` de 7 páginas), se consolidaron **54 hallazgos** (21 críticos P0, 20 altos P1 y 13 medios P2). 
  La pantalla de **Directorio de Clientes (Cartera & Contactos)** evidenció el fallo visual más severo de toda la aplicación: un **bug catastrófico de contraste 1:1 (texto blanco sobre tarjetas blancas `#FFFFFF`)** que vuelve literalmente invisibles los nombres de clientes en la lista y los encabezados de la ficha técnica. A esto se suman:
  1. **Brecha de Seguridad RBAC:** La sesión activa `DD Diego · VENDEDOR` mantiene acceso directo al botón destructivo `Reset DB` en la barra global, conmutador multiempresa `[🔨 Josase ⇄]`, importación masiva CSV/Excel y el botón rojo `Desactivar Cliente`.
  2. **Colapso del DOM sin Virtualización:** Más de 1.000 clientes inyectados simultáneamente en el DOM sin paginación (alcanzando el límite del navegador en la letra "C"), provocando input lag y congelamiento del hilo principal.
  3. **Corrupción Real de Datos Maestros:** Registros duplicados (`ABONO AGS S.A.S` y `ABONOS AGS SAS`), celulares grabados en el campo NIT (`3002385651`), cadenas `'null'` concatenadas en nombres (`ATSSAS SAS null`), asteriscos corruptos (`88156625***6959789`), ausencia de campos tributarios DIAN (Dígito de Verificación, Régimen, Responsabilidad Fiscal, Municipio DANE) y falta de sticky footer para `Guardar Cambios`.
  4. **Deuda en POS, Kanban, Cajas y Dashboard:** Barra verde colapsada (`Q Bu`, `midor Final`), colisión del atajo `F4`, productos vendibles en `$0`, atajo `F9` duplicado sin foco, cola LIFO en vez de FIFO, saldo teórico expuesto en Arqueo Ciego, doble conteo de Base Inicial y choque visual con calendario mensual blanco puro.
- **Objetivo:** Ejecutar la reingeniería frontend completa a través de 54 tickets estructurados (`ERP-UX-001` a `ERP-UX-054`), distribuidos en 3 Sprints tácticos con un esfuerzo referencial estimado de **308 horas** (~38,5 días dev), respaldados por las Leyes de UX/UI, la regla cromática 60-30-10 y estándares WCAG 2.1 AA/AAA.

---

## 2. Mapa Consolidado de Módulos & Backlog (54 Tickets)

### 2.1 Marco Global / App Shell (12 Tickets)
- **ERP-UX-001 (P0):** Eliminar botón destructivo `Reset DB` del encabezado global. Reubicar en `Configuración > Herramientas de Entorno` bajo `NODE_ENV !== 'production'` y confirmación escrita ("RESET").
- **ERP-UX-002 (P0):** Aislamiento Multi-tenant dinámico mediante `tenantConfig`. Adaptar menús, KPIs, filtros y categorías al sector activo sin literales hardcoded.
- **ERP-UX-003 (P0):** Eliminar botón duplicado `[🔨 Josase ⇄]` y mover selector de empresa a la cabecera del Sidebar con nombre completo y sede.
- **ERP-UX-015 (P1):** Rediseñar Header en 3 zonas estrictas (Contexto, Buscador ⌘K, Acciones + Perfil) con altura de 56px, sin cortes de avatar ni truncamiento de breadcrumb (`P.`).
- **ERP-UX-016 (P1):** Consolidar 3 indicadores de red en un único micro-indicador verde de 8px (destacar en rojo solo si está offline).
- **ERP-UX-017 (P1):** Implementar sistema unificado de Design Tokens 60-30-10 para Modo Oscuro (`#0B1120`, `#111827`, `#0EA5E9`) y Modo Claro (`#F8FAFC`, `#FFFFFF`, `#0284C7`).
- **ERP-UX-018 (P1):** Consolidar 22 módulos dispersos en 6 dominios canónicos con filtrado RBAC y scroll vertical visible.
- **ERP-UX-029 (P2):** Eliminar controles falsos de ventana macOS (`[✕] [–] [⤢]`) del sidebar.
- **ERP-UX-030 (P2):** Limpiar fugas de documentación interna (`RN-06`, `RN-03`, `Regla del Niño de 12 Años`, `Tablero Táctil 3 Pasos`) y destellos (`✨`).
- **ERP-UX-031 (P2):** Unificar identidad de usuario (resolver avatar naranja `Yu` vs morado `UA`) y renombrar `Master Super Admin GOD` a `Configuración & Roles`.
- **ERP-UX-032 (P2):** Reemplazar color rojo de peligro en ítems activos neutros por color primario `#0EA5E9`.
- **ERP-UX-033 (P2):** Indicar estado activo/actual en accesos directos del Header (atenuar o marcar "En vista actual" si ya se está en `/pos` o `/kanban`).

### 2.2 Punto de Venta (POS / Mostrador) (8 Tickets)
- **ERP-UX-004 (P0):** Auto-colapsar Sidebar al abrir POS (a 64px) e impedir colapso horizontal de la barra operativa verde (buscador garantizado `min-w >= 320px`, cliente y asesores completos sin truncar).
- **ERP-UX-005 (P0):** Evitar truncamiento de especificaciones/medidas en catálogo; implementar vista de Tabla Densa escaneable por defecto para catálogos > 500 SKU (o grilla de 3-4 columnas máximo).
- **ERP-UX-006 (P0):** Bloquear facturación de productos con precio `<= $0` (insignia `Sin precio`) y deduplicar SKUs repetidos consecutivos.
- **ERP-UX-007 (P0):** Resolver colisión global del atajo de teclado `F4` (unificar `Facturar POS` en Topbar y `+ Descuento` en carrito mediante gestor central de keybindings).
- **ERP-UX-008 (P0):** Integrar controles de Báscula Digital (Lectura kg/g y Tara) para productos pesables; ocultar si el tenant no maneja pesaje.
- **ERP-UX-022 (P1):** Búsqueda instantánea con autocompletado y auto-foco (< 200ms) para 5.351 referencias, eliminando la paginación manual de 298 páginas.
- **ERP-UX-023 (P1):** Eliminar recuadros de iniciales redundantes (`CYI`, `CYS`), deduplicar categorías solapadas y garantizar áreas táctiles `>= 44px`.
- **ERP-UX-035 (P2):** Corregir redundancias textuales (`Asesor: Asesor Diego Díaz`) y consolidar existencias en una sola línea (`Stock Princ.: 100 und`).

### 2.3 Comandas & Preventas (Kanban Caja Única) (7 Tickets)
- **ERP-UX-009 (P0):** Asignar atajo `(F9)` exclusivamente a la tarjeta enfocada activa (navegable con flechas ↑ / ↓) o primer turno FIFO.
- **ERP-UX-010 (P0):** Invertir ordenamiento de la cola de LIFO a FIFO estricto (más antiguo arriba) e incorporar cronómetro de espera en vivo (`Hace 6 min`).
- **ERP-UX-011 (P0):** Preservar asesor, terminal de mostrador y desglose de ítems al transicionar a `EN COBRO ACTIVO`.
- **ERP-UX-024 (P1):** Unificar doble botón ambiguo (`Atender en Ventanilla` vs `Pasar a Cobro`) en un único CTA `Llamar / Cobrar (F9)` y menú secundario `⋯` (editar, anular, reimprimir).
- **ERP-UX-025 (P1):** Flujo explícito de confirmación de medios de pago en `Confirmar Pago` (desglose de efectivo, datáfono, transferencia o mixto con cálculo de devuelta antes de emitir).
- **ERP-UX-036 (P2):** Reemplazar ícono de reloj erróneo en mostradores (`🕒 MOSTRADOR`) por ícono de terminal, y remover siluetas naranjas decorativas de plantilla.
- **ERP-UX-037 (P2):** Renombrar pestaña `Terminal Supermercado [F1-F12]` a `Vista Lista Rápida`, usar etiquetas `<kbd>` y eliminar resplandor neón difuso en tarjeta activa.

### 2.4 Gestión de Cajas (Turnos, Arqueo Ciego y Movimientos) (7 Tickets)
- **ERP-UX-012 (P0):** Ocultar `SALDO TEÓRICO GLOBAL` para el rol Cajero durante el turno y cierre, garantizando un Arqueo Ciego real antifraude (`$ ••••••`).
- **ERP-UX-013 (P0):** Corregir doble conteo visual entre Base Inicial y Total Ingresos: `Total Ingresos` debe excluir la base para que `Base ($1.000) + Ingresos ($0) - Egresos ($0) = Saldo ($1.000)`.
- **ERP-UX-014 (P0):** Alertar turnos abiertos mayores a 24 horas y titular la tabla como `Movimientos del Turno (desde DD/MM/AAAA)` en lugar de `Movimientos de Hoy`.
- **ERP-UX-026 (P1):** Unificar formato monetario colombiano (`$ 1.000`), suprimir signo negativo en cero (`-$0`) y aplicar `font-variant-numeric: tabular-nums`.
- **ERP-UX-027 (P1):** Completar columnas de auditoría en tabla de movimientos (Cajero responsable, N° de soporte, acciones) y alinear filtros en una sola fila.
- **ERP-UX-028 (P1):** Resolver contradicción conceptual entre la etiqueta `Caja Única` y la existencia de múltiples cajas/bodegas.
- **ERP-UX-038 (P2):** Sustituir jerga informal (`Mover Plata entre Cajas` por `Traslado entre Cajas`) y reemplazar ícono de apagado (⏻) en `Cerrar Turno` por candado/conciliación.

### 2.5 Panel de Control (Dashboard Ejecutivo) (4 Tickets)
- **ERP-UX-019 (P1):** Reemplazar calendario blanco vacío (`#FFFFFF`, 40% del viewport) por layout adaptativo 65% / 35% en Dark Mode unificado: Agenda de Obligaciones de Hoy/Semana a la izquierda y mini-calendario con día actual enfocado a la derecha.
- **ERP-UX-020 (P1):** Conciliar KPI `CAJA DISPONIBLE HOY` desglosando `Base Inicial: $1.000 · Ventas: $0 · Egresos: $0` en el subtítulo.
- **ERP-UX-021 (P1):** Simplificar tarjetas del Semáforo a un único enlace de acción limpio y eliminar color rojo alerta en Notas de Crédito cuando el valor es `$0`.
- **ERP-UX-034 (P2):** Unificar tipografía en las tarjetas del Semáforo (misma familia sans-serif con `tabular-nums`) y retirar símbolos `+` y flechas externas `↗` de badges informativos.

### 2.6 Directorio de Clientes (Cartera & Contactos) (16 Tickets)
- **ERP-UX-039 (P0):** Corregir texto invisible blanco-sobre-blanco en lista de clientes y cabecera de ficha (contraste >= 7:1 AAA garantizado en Dark y Light).
- **ERP-UX-040 (P0):** Bloquear acciones destructivas/admin para rol VENDEDOR (Reset DB, cambio de tenant, Importar CSV/Excel y Desactivar Cliente en UI y API HTTP 403).
- **ERP-UX-041 (P0):** Implementar paginación server-side y virtualización en lista maestra de clientes (máximo 30 tarjetas simultáneas en DOM, búsqueda < 250ms con debounce 300ms).
- **ERP-UX-042 (P0):** Incorporar barra fija (sticky footer) con `Guardar Cambios`, `Cancelar` y alerta modal ante cambios sin guardar al alternar de cliente.
- **ERP-UX-043 (P0):** Validar unicidad de NIT/CC, formato numérico estricto y sanitizar registros corruptos (bloquear teléfonos en NIT, cadenas null y longitudes < 5 dígitos).
- **ERP-UX-044 (P0):** Agregar campos fiscales obligatorios DIAN (cálculo automático de DV módulo 11, Régimen Tributario, Responsabilidad Fiscal y selector DANE Departamento/Municipio).
- **ERP-UX-045 (P0):** Corregir recorte del número NIT en tarjetas largas (máximo 2 líneas de nombre con elipsis) y unificar input de búsqueda sin doble marco oscuro/blanco.
- **ERP-UX-046 (P1):** Agregar estado de selección activa evidente en lista Master-Detail (borde izquierdo 3px `#0EA5E9`, superficie `#1E293B` y `aria-selected='true'`).
- **ERP-UX-047 (P1):** Ampliar campo `Nombre o Razón Social *` a ancho completo (2-3 columnas) para evitar truncamientos de razones sociales de 50 a 90 caracteres.
- **ERP-UX-048 (P1):** Unificar diseño Master-Detail a paleta 60-30-10 eliminando contraste cebra blanco/negro (canvas `#0B1120`, tarjetas `#111827`, bordes `#334155`).
- **ERP-UX-049 (P1):** Reubicar botón rojo `Desactivar Cliente` en menú secundario `⋯` (solo roles Admin/Gerencia) con diálogo de confirmación de cartera activa.
- **ERP-UX-050 (P1):** Eliminar valores falsos prellenados (`'Sede Comercial'` como dirección) y agregar validación con vista previa fila por fila en Importar CSV/Excel.
- **ERP-UX-051 (P1):** Agregar contador total de resultados (`Mostrando X de Y clientes`) y filtros rápidos útiles (Estado Cartera: Con Deuda/Sin Deuda, Lista de Precios, Tipo).
- **ERP-UX-052 (P2):** Reemplazar botón gimmick `✨ Autocompletar IA / Smart Fill` por `Cargar desde RUT (PDF)` con icono formal de documento.
- **ERP-UX-053 (P2):** Normalizar mayúsculas/minúsculas, aplicar máscara de teléfono colombiano (`+57 3XX XXX XXXX`) y formato de Cupo Crédito con separador de miles en vivo.
- **ERP-UX-054 (P2):** Organizar ficha de cliente en 3 pestañas lógicas (`Datos Fiscales (DIAN)`, `Comercial & Crédito`, `Historial`) con indicadores rápidos en cabecera.

---

## 3. Mandatorio Multi-Phase System Modeling (Mermaid.js)

### 3.1 Diagrama 1: Flujo de Procesos y Ciclo de Vida (Process Flowchart)
```mermaid
flowchart TD
    Start([Operador Inicia Sesión]) --> CheckTenant[Cargar Perfil y Configuración de Tenant]
    CheckTenant --> RoleGate{Rol del Usuario}
    
    RoleGate -->|Cajero / POS| AutoCollapse[Auto-Colapsar Sidebar a 64px]
    AutoCollapse --> OpenPOS[Abrir Terminal POS Mostrador]
    OpenPOS --> SearchProd[Búsqueda Instantánea de Productos F8]
    SearchProd --> ValidatePrice{¿Precio > 0?}
    ValidatePrice -->|No| BlockZeroPrice[Mostrar Badge Sin Precio y Bloquear Adición]
    ValidatePrice -->|Sí| AddCart[Agregar a Carrito y Emitir Comanda F6]
    
    AddCart --> KanbanQueue[Encolar Preventa en Kanban Caja Única]
    KanbanQueue --> OrderFIFO[Ordenamiento Estricto FIFO en Columna Espera]
    OrderFIFO --> CashierFocus[Cajero Selecciona Turno con Flechas o Foco]
    CashierFocus --> PressF9[Disparar Cobro con Atajo F9 Único]
    PressF9 --> ActiveState[Transicionar a En Cobro Activo con Metadata Completa]
    ActiveState --> OpenPayment[Desplegar Modal de Pago Mixto / Liquidación]
    OpenPayment --> CompleteSale[Venta Liquidada y Despacho WMS]
    
    RoleGate -->|Vendedor / CRM| ClientsView[Abrir Directorio de Clientes]
    ClientsView --> ApplyRBAC[Aplicar RBAC: Ocultar Reset DB, Tenant Switch, Importar y Desactivar]
    ApplyRBAC --> VirtualDOM[Renderizar Lista Virtualizada <= 30 Nodos en DOM]
    VirtualDOM --> RenderCards[Aplicar Tokens 60-30-10: Nombres Visibles Contraste >= 7:1]
    RenderCards --> SelectClient[Seleccionar Cliente con Borde Activo #0EA5E9]
    SelectClient --> FormTabs[Ficha en 3 Pestañas: Fiscal DIAN, Comercial, Historial]
    FormTabs --> StickyFooter[Sticky Footer Fijo con Guardar Cambios ⌘S]
    
    RoleGate -->|Cajero / Turno| CashMgmt[Entrar a Gestión de Cajas]
    CashMgmt --> BlindCount[Iniciar Arqueo Ciego: Enmascarar $ •••••• para Cajero]
    
    RoleGate -->|Gerente / Admin| Dashboard[Abrir Panel de Control Ejecutivo]
    Dashboard --> SplitAgenda[Renderizar Agenda 65% Obligaciones + 35% Mini-Calendario]
```

### 3.2 Diagrama 2: Lógica de Decisiones y Edge Cases (Decision Logic)
```mermaid
flowchart TD
    Action[Acción del Usuario o Evento del Sistema] --> CheckType{Tipo de Evento}
    
    CheckType -->|Atajo de Teclado F4| InPOSView{¿Vista Activa === 'pos'?}
    InPOSView -->|Sí| CartDiscount[Aplicar Descuento a Carrito F4 sin Conflicto]
    InPOSView -->|No| NavPOS[Navegar a Vista POS Mostrador]
    
    CheckType -->|Atajo de Teclado F9| InKanban{¿Vista === 'kanban'?}
    InKanban -->|Sí| HasCardFocus{¿Hay Tarjeta Seleccionada?}
    HasCardFocus -->|Sí| CobrarSelected[Iniciar Cobro de Tarjeta Seleccionada]
    HasCardFocus -->|No| CobrarFirstFIFO[Iniciar Cobro de Primera Tarjeta FIFO]
    InKanban -->|No| IgnoreF9[Ignorar F9 fuera de Ventanilla]
    
    CheckType -->|Guardar Cliente| CheckFields{¿NIT Válido & Único?}
    CheckFields -->|No| RejectDuplicate[Rechazar: NIT ya existe o longitud < 5]
    CheckFields -->|Sí| CalcDV[Calcular DV DIAN Módulo 11 + Normalizar]
    CalcDV --> SaveClean[Persistir Tercero Sanitizado sin Cadenas Null]
    
    CheckType -->|Acción en Clientes| UserRole{¿Rol === 'vendedor'?}
    UserRole -->|Sí| HideAdminActions[Ocultar Reset DB, Desactivar e Importar CSV]
    UserRole -->|No| AllowAdminActions[Permitir Acciones Administrativas con Confirmación]
    
    CheckType -->|Visualizar Arqueo| ShiftRole{¿Rol del Usuario?}
    ShiftRole -->|cajero| HideExpected[Ocultar Saldo Teórico $ ••••••]
    ShiftRole -->|admin / supervisor| ShowExpected[Mostrar Saldo Teórico y Descuadre]
```

### 3.3 Diagrama 3: Modelo Entidad-Relación (Entity Relationship Diagram)
```mermaid
erDiagram
    TENANT_CONFIG ||--o{ SYSTEM_MODULE : configures
    TENANT_CONFIG ||--o{ USER_ACCOUNT : contains
    TENANT_CONFIG ||--o{ CLIENT_MASTER : owns
    TENANT_CONFIG ||--o{ PRODUCT_CATALOG : owns
    TENANT_CONFIG ||--o{ CASH_SHIFT : controls
    
    TENANT_CONFIG {
        string tenant_id PK
        string business_name
        string vertical_type
        string primary_color
        boolean cold_storage_enabled
        boolean dock_receiving_enabled
    }
    
    USER_ACCOUNT {
        string user_id PK
        string tenant_id FK
        string full_name
        string role_name
        boolean is_active
    }
    
    CLIENT_MASTER {
        string client_id PK
        string tenant_id FK
        string id_type
        string id_number
        string dv_digit
        string legal_name
        string person_type
        string tax_regime
        string fiscal_responsibility
        string department_id
        string municipality_id
        string email_dian
        string phone_number
        string address
        decimal credit_limit
        string price_list_type
        boolean is_active
    }
    
    CASH_SHIFT {
        string shift_id PK
        string tenant_id FK
        string cashier_id FK
        datetime opened_at
        datetime closed_at
        decimal base_amount
        decimal cash_sales_amount
        decimal blind_count_amount
        decimal difference_amount
        string status
    }
    
    PRODUCT_CATALOG {
        string sku PK
        string tenant_id FK
        string full_name
        decimal unit_price
        integer stock_available
    }
    
    PREVENTA_QUEUE {
        string ticket_id PK
        string tenant_id FK
        string client_id FK
        string seller_id FK
        string terminal_id
        datetime created_at
        string current_status
        decimal total_amount
    }
    
    CLIENT_MASTER ||--o{ PREVENTA_QUEUE : requests
    USER_ACCOUNT ||--o{ PREVENTA_QUEUE : issues
    PREVENTA_QUEUE ||--o{ PRODUCT_CATALOG : includes
```

### 3.4 Diagrama 4: Secuencia Temporal de Interacción (Directorio de Clientes)
```mermaid
sequenceDiagram
    autonumber
    actor Vendedor as Diego (Rol VENDEDOR)
    participant Topbar as EnterpriseTopbar (56px)
    participant View as ClientsView (Master-Detail)
    participant Virtual as VirtualClientList (<= 30 nodos)
    participant Store as useClientStore
    participant API as Backend Service (Zod & Supabase)
    
    Vendedor->>Topbar: Navega a Clientes
    Topbar->>View: Renderiza vista aplicando RBAC estricto
    View-->>Vendedor: Oculta Reset DB, Tenant Switch, Importar CSV y Desactivar
    View->>Virtual: Monta lista virtualizada (30 filas visibles en DOM)
    Virtual-->>Vendedor: Nombres de clientes 100% legibles (Contraste 13:1 en Dark Mode)
    
    Vendedor->>Virtual: Navega con flechas ↑ / ↓ y selecciona cliente
    Virtual->>View: Destaca fila activa con borde izquierdo 3px #0EA5E9
    View->>View: Despliega ficha técnica en 3 pestañas (Fiscal, Comercial, Historial)
    Vendedor->>View: Modifica teléfono (+57 310 123 4567)
    View->>View: Marca formulario como dirty y habilita botón 'Guardar Cambios' en Sticky Footer
    Vendedor->>View: Pulsa atajo Ctrl+S o clic en Guardar Cambios
    View->>Store: Validar esquema Zod y unicidad de NIT
    Store->>API: Persistir cambios sanitizados
    API-->>View: Confirmación exitosa (HTTP 200)
    View-->>Vendedor: Toast de éxito y actualización inmediata de la fila
```

### 3.5 Diagrama 5: Arquitectura por Capas y Componentes
```mermaid
flowchart TB
    subgraph PresentationLayer["Capa de Presentación (React 18 + Tailwind CSS 60-30-10)"]
        TopBar["EnterpriseTopbar.tsx (56px, 3 Zonas)"]
        Sidebar["EnterpriseSidebar.tsx (240px, 6 Dominios)"]
        DashView["DashboardView.tsx (Agenda 65/35 Dark Mode)"]
        PosView["POSView.tsx (Auto-Colapso, Barra Flexible, Tarjetas Densas)"]
        KanbanView["CashierKanbanView.tsx (FIFO, F9 Unificado, Metadata Completa)"]
        CashView["CashManagementView.tsx (Arqueo Ciego, Fórmula Contable)"]
        ClientsView["ClientsView.tsx (VirtualList, Pestañas DIAN, Sticky Footer)"]
    end
    
    subgraph LogicLayer["Capa de Lógica de Negocio y Estado (Zustand Stores)"]
        AppStore["useAppStore.ts (Tenant, Tema, Navegación, RBAC)"]
        PosStore["usePosStore.ts (Carrito, Descuentos, Precios)"]
        CashStore["useCashStore.ts (Turnos, Arqueos, Base Contable)"]
        KanbanStore["useCashierKanbanStore.ts (Cola FIFO, Atajos de Teclado)"]
        ClientStore["useClientStore.ts (Paginación, Búsqueda Debounced, Zod)"]
        TenantCfg["tenantConfig.ts (Filtros de Dominio, Nombres de Vertical)"]
        Keybindings["useGlobalKeybindings.ts (F2, F4, F6, F7, F8, F9, Ctrl+S)"]
    end
    
    subgraph DataLayer["Capa de Datos, Validación & Caché (Contract-First)"]
        DianValidator["dianValidator.ts (DV Módulo 11, Tipo Persona)"]
        ClientSchema["clientMaster.schema.ts (Zod Sanitizer & Validations)"]
        IndexedDB["TenantIndexedDbService (Persistencia Local Ligera)"]
        SupabaseClient["Supabase Client (PostgreSQL, Auth, Realtime)"]
    end
    
    TopBar --> AppStore
    TopBar --> Keybindings
    Sidebar --> AppStore
    Sidebar --> TenantCfg
    ClientsView --> ClientStore
    ClientsView --> DianValidator
    ClientsView --> ClientSchema
    PosView --> PosStore
    KanbanView --> KanbanStore
    CashView --> CashStore
    
    ClientStore --> IndexedDB
    ClientStore --> SupabaseClient
```

---

## 4. Distribución Consolidada por Sprints (308 Horas)

| Sprint | Enfoque Principal | Tickets Asignados | Esfuerzo Estimado |
| :--- | :--- | :--- | :--- |
| **Sprint 1 (Go-Live Blockers)** | Seguridad operativa, Arqueo Ciego, POS desbloqueado y Contraste 1:1 en Clientes | `ERP-UX-001` a `014` + `ERP-UX-039` a `045` (21 tickets P0) | **145 horas** (18,1 días dev) |
| **Sprint 2 (Usabilidad & Ergonomía)** | Header 56px, tokens 60-30-10, 6 dominios, agenda y Master-Detail de Clientes | `ERP-UX-015` a `028` + `ERP-UX-046` a `051` (20 tickets P1) | **127 horas** (15,9 días dev) |
| **Sprint 3 (Pulido Visual & Microcopy)** | Limpieza de artefactos IA, iconos formales, RUT y pestañas de Clientes | `ERP-UX-029` a `038` + `ERP-UX-052` a `054` (13 tickets P2) | **36 horas** (4,5 días dev) |
| **TOTAL GENERAL** | **Reingeniería Integral de 5 Módulos Críticos + Marco Global** | **54 Tickets (`ERP-UX-001` a `ERP-UX-054`)** | **308 Horas** (~38,5 días dev) |
