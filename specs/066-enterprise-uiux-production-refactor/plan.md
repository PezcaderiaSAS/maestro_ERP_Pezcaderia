# Plan Técnico de Implementación — SPEC-066 (Reingeniería Integral UI/UX Enterprise)

## 1. Visión General Técnica (El "Cómo")
Este plan define la ejecución técnica para implementar los 38 tickets de la reingeniería frontend (`ERP-UX-001` a `ERP-UX-038`), eliminando de raíz la deuda técnica y los artefactos de IA ("vibe-coding"). La arquitectura garantiza:
- **Zero-Bypass Security:** Ningún control administrativo destructivo expuesto en barras globales.
- **Strict Decoupled Architecture:** Mantenimiento de contratos tipados TypeScript y stores Zustand (`useAppStore`, `usePosStore`, `useCashStore`, `useCashierKanbanStore`), garantizando funcionamiento 100% autónomo respecto al backend.
- **60-30-10 Design System:** Tokens semánticos estandarizados en `tailwind.config.js` y `index.css` que garantizan cumplimiento WCAG 2.1 AA (contraste >= 4.5:1).

---

## 2. Mapa de Componentes y Archivos Clave a Intervenir

```mermaid
flowchart TD
    subgraph CoreShell["1. Shell & Navegación Global"]
        Topbar["src/components/layout/EnterpriseTopbar.tsx"]
        Sidebar["src/components/layout/EnterpriseSidebar.tsx"]
        TenantCfg["src/config/tenantConfig.ts"]
        KeyHook["src/hooks/useGlobalKeybindings.ts"]
    end

    subgraph Views["2. Vistas Transaccionales"]
        POS["src/views/POSView.tsx & components/pos/"]
        Kanban["src/views/pos/components/CashierKanbanView.tsx"]
        Cash["src/views/CashManagementView.tsx"]
        Dash["src/views/DashboardView.tsx & components/dashboard/"]
    end

    subgraph DesignTokens["3. Sistema de Diseño 60-30-10"]
        Tailwind["tailwind.config.js"]
        CSS["src/index.css"]
        FormatUtils["src/utils/formatters.ts (formatCOP)"]
    end

    DesignTokens --> CoreShell
    DesignTokens --> Views
    TenantCfg --> Sidebar
    TenantCfg --> POS
    KeyHook --> Topbar
    KeyHook --> POS
    KeyHook --> Kanban
```

---

## 3. Desglose Técnico por Bloques de Trabajo

### Bloque A: Marco Global, Seguridad y Multi-Tenant (ERP-UX-001 a 003, 015 a 018, 029 a 033)
1. **`EnterpriseTopbar.tsx` (56px en 3 Zonas Estrictas):**
   - Retirar condicionalmente el botón `#topbar-btn-purge-db` (`Reset DB`). Se mueve al panel de configuración del sistema solo si `import.meta.env.DEV || process.env.NODE_ENV !== 'production'`.
   - Reemplazar la píldora blanca brillante `● ONLINE` por un micro-punto verde de 8px con tooltip (`Conectado`). La píldora visible solo se activa si `isOffline === true` (`Sin conexión · Modo Offline`).
   - Reestructurar el breadcrumb a exactamente 2 niveles con `white-space: nowrap; overflow: hidden; text-overflow: ellipsis;` evitando truncamientos a `P.`.
   - Desactivar o atenuar el botón `Facturar POS (F4)` cuando la ruta o vista activa sea `'pos'`.
   - Eliminar el botón duplicado `[🔨 Josase ⇄]`.
2. **`EnterpriseSidebar.tsx` (6 Dominios Operativos & 240px colapsable a 64px):**
   - Eliminar el componente `MacWindowControls` (`[✕] [–] [⤢]`).
   - Ubicar el selector de empresa/sede en la cabecera superior del Sidebar con nombre completo y logo sin truncamientos.
   - Agrupar los 22 ítems en 6 dominios:
     1. *Panel Principal:* Panel de Control.
     2. *Ventas & Caja:* POS, Preventas & Comandas (Kanban), Ventas B2B & Cotizaciones, Control de Cajas.
     3. *Planta, Bodega & Frío (WMS):* Inventario & Bodegas, Producción & Yield, Alquiler Cuarto Frío (condicional por tenant).
     4. *Compras & Logística:* Compras & Muelle, Alistamiento B2B, Despachos & Rutas.
     5. *Clientes & CRM:* Clientes, CRM Comercial, Portal HORECA.
     6. *Finanzas & Personal:* Cartera, Contabilidad NIIF, Nómina.
     7. *Administración (pie):* Configuración del Sistema & Roles (renombrando `Master Super Admin GOD`).
   - Cambiar el color de selección activa de rojo peligro (`bg-red-600`) al color primario `#0EA5E9`.
   - Añadir scroll vertical funcional antes del botón fijo `Cerrar Sesión`.
3. **`tenantConfig.ts` (Aislamiento de Verticales):**
   - Definir mapa de configuración por tenant (`pescaderia` vs `ferreteria`):
     ```typescript
     export interface TenantUIConfig {
       name: string;
       vertical: 'seafood' | 'hardware' | 'general';
       modules: {
         coldStorage: boolean;
         dockReceiving: boolean;
         digitalScale: boolean;
       };
       expenseCategories: string[];
     }
     ```
   - Filtrar dinámicamente el Sidebar, KPIs del Dashboard y filtros de caja según `tenant.vertical`.

---

### Bloque B: Punto de Venta (POS / Mostrador) (ERP-UX-004 a 008, 022 a 023, 035)
1. **Auto-Colapso y Barra Operativa Flexible:**
   - En `POSView.tsx`, al montar el componente, disparar `setIsSidebarCollapsed(true)` (riel de 64px) y al desmontar restaurar el estado previo.
   - En la barra operativa superior del POS, aplicar distribución responsive:
     - Buscador de productos con `min-w-[320px] flex-1` para que nunca se reduzca a `Q Bu`.
     - Selector de cliente y botones de acción en segunda línea o flex-wrap ordenado con `gap-2`.
2. **Catálogo Escaneable y Guardrail de Precios:**
   - En las tarjetas de producto, renderizar el nombre completo sin recortar calibres/medidas (30mm/70mm, Derecha/Izquierda).
   - Eliminar los cuadros de iniciales `CYI` / `CYS`.
   - Si `product.precio <= 0`, renderizar badge `Sin Precio`, bloquear el botón de añadir al carrito y mostrar advertencia visual accesible.
   - Si el catálogo tiene $> 500$ referencias, proveer selector de vista: Tabla Densa escaneable por defecto / Grilla compacta de 3–4 columnas.
3. **Gestión de Atajos y Báscula Digital:**
   - `useGlobalKeybindings.ts`: Centralizar escuchador para que `F4` en POS aplique descuento al carrito sin disparar la navegación global del Header.
   - Si `tenantConfig.modules.digitalScale` y el ítem es pesable (`kg`, `lb`), desplegar control de peso en vivo y botón Tara (área táctil >= 44px).

---

### Bloque C: Comandas & Preventas (Kanban Caja Única) (ERP-UX-009 a 011, 024 a 025, 036 a 037)
1. **Orden FIFO y Trazabilidad de Espera:**
   - En `CashierKanbanView.tsx`, ordenar la columna *En Espera* por `created_at ASC` (la preventa más antigua arriba).
   - Incorporar cronómetro relativo en vivo (`Hace X min`) con alerta ámbar si $> 10\text{m}$ y roja si $> 15\text{m}$.
   - Cambiar el icono erróneo de reloj en la terminal (`🕒 MOSTRADOR`) por un icono de monitor/terminal, y remover el círculo naranja decorativo.
2. **Atajo F9 Enfocado y Retención de Metadatos:**
   - Permitir navegar las tarjetas de espera con flechas `↑` y `↓`, asignando borde nítido de foco (`ring-2 ring-sky-500`) y mostrando la etiqueta `(F9)` **únicamente** en la tarjeta enfocada. Si no hay foco manual, asignar `F9` a la primera tarjeta de la cola FIFO.
   - En la columna *En Cobro Activo*, preservar en la tarjeta el nombre del Asesor, la terminal de origen y el contador/desglose de ítems.
3. **Unificación de Acciones y Modal de Pago:**
   - Reemplazar el doble botón (`Atender en Ventanilla` vs `Pasar a Cobro`) por un único botón primario `Llamar a Ventanilla / Cobrar (F9)`.
   - Al pulsar `Confirmar Pago`, abrir el modal `QuickPaymentMixedModal` con desglose de medios y cálculo de devuelta, evitando cierres accidentales en 1 clic.
   - Renombrar pestaña `Terminal Supermercado` a `Vista Lista Rápida` usando `<kbd>` y removiendo la sombra neón difusa.

---

### Bloque D: Gestión de Cajas (Turnos, Arqueo Ciego y Movimientos) (ERP-UX-012 a 014, 026 a 028, 038)
1. **Arqueo Ciego Total (Antifraude):**
   - En `CashManagementView.tsx`, si el rol activo es `cajero`, enmascarar el saldo teórico con `$ ••••••`.
   - El cajero introduce su conteo físico por denominaciones de billetes/monedas a ciegas.
   - El cálculo de sobrante/faltante solo se calcula y muestra para roles `admin` o `supervisor`.
2. **Fórmula Contable y Turnos Mayores a 24 Horas:**
   - Corregir el cálculo de ingresos: `Base Inicial` se reporta por separado y no se suma a `Total Ingresos por Ventas`.
   - Fórmula: `Saldo Teórico = Base Inicial + Ingresos Ventas - Egresos`.
   - Si el turno lleva abierto $> 24\text{h}$, mostrar banner de advertencia `⚠️ Turno abierto hace X días (desde DD/MM/AAAA)` y titular la tabla como `Movimientos del Turno` en lugar de `Movimientos de Hoy`.
3. **Formateo Monetario y Microcopy Contable:**
   - Aplicar `formatCOP()` estándar (`$ 1.000` con punto de miles y `tabular-nums`), eliminando `-$0` en rojo.
   - Renombrar `Mover Plata entre Cajas` por `Traslado entre Cajas`.
   - Cambiar el icono de apagado (⏻) en `Cerrar Turno` por un icono de candado o balance contable.

---

### Bloque E: Dashboard Operativo (ERP-UX-019 a 021, 034)
1. **Agenda de Obligaciones (65% / 35% en Modo Oscuro):**
   - Eliminar el componente de calendario mensual blanco gigante `#FFFFFF`.
   - Estructurar el panel inferior en 2 columnas:
     - *Izquierda (65%):* Agenda de Obligaciones de Hoy y Próximos 7 días (pestañas `Hoy`, `Semana`, `Vencidas`).
     - *Derecha (35%):* Mini-calendario compacto dark mode con el día actual enfocado y botón `Ver calendario completo →`.
2. **Conciliación de KPIs y Microcopy Limpio:**
   - En la tarjeta `CAJA DISPONIBLE HOY`, agregar subtítulo explícito: `Base: $X · Ventas: $Y · Egresos: $Z`.
   - Retirar todo texto de especificación técnica interna (`(RN-06)`, `(RN-03)`, `Regla del Niño de 12 Años`, `Ver Tablero Táctil (3 Pasos)` y `✨`).
   - Las tarjetas de Semáforo tendrán un solo enlace limpio al pie y usarán la misma familia tipográfica sans-serif con `tabular-nums`.

---

## 4. Estrategia de Pruebas Automatizadas (TDD) y Quality Gates

Para cada bloque de trabajo se implementará una suite de pruebas en `src/tests/`:
1. `src/tests/enterpriseShellRefactor.test.tsx`:
   - Verifica ausencia de `Reset DB` en producción.
   - Verifica altura de 56px de Topbar y breadcrumb sin truncar.
   - Verifica eliminación de controles macOS y consolidación de 6 dominios en Sidebar.
2. `src/tests/posErgonomicsEnterprise.test.tsx`:
   - Verifica auto-colapso de sidebar a 64px al montar POS.
   - Verifica min-width >= 320px del buscador de productos.
   - Verifica bloqueo de productos en $0.
   - Verifica atajo F4 sin colisiones.
3. `src/tests/cashierKanbanEnterprise.test.tsx`:
   - Verifica orden FIFO en columna espera.
   - Verifica atajo F9 único sobre tarjeta activa.
   - Verifica retención de asesor y terminal en cobro activo.
4. `src/tests/cashBlindAuditEnterprise.test.tsx`:
   - Verifica enmascaramiento `$ ••••••` para rol cajero en Arqueo Ciego.
   - Verifica que Base Inicial no se duplique en Total Ingresos.
   - Verifica alerta de turnos > 24h.
5. `src/tests/dashboardEnterpriseAgenda.test.tsx`:
   - Verifica ausencia de fondos blancos `#FFFFFF` en modo oscuro.
   - Verifica renderizado de Agenda 65/35 con obligaciones de hoy.
   - Verifica 0 ocurrencias de `RN-XX` y `Regla del Niño de 12 Años`.

---

## 5. Criterios de Aceptación para Despliegue
- [x] Rama Git dedicada `feat/enterprise-uiux-refactor` activa.
- [ ] 0 errores TypeScript (`npx tsc --noEmit`).
- [ ] 100% pruebas Vitest pasando sin regresiones.
- [ ] Bucle Chrome DevTools validado: 0 errores en consola JS y renderizado responsivo (375px y 1366px).
- [ ] Los 38 tickets de la matriz Jira certificados contra sus criterios de aceptación.
