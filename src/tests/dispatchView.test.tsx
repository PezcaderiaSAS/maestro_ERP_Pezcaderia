import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DispatchView } from '../views/inventory/DispatchView';
import { useOrderStore, setOrderDataService } from '../store/useOrderStore';
import { useClientStore } from '../store/useClientStore';
import { useAppStore } from '../store/useAppStore';
import { AppRouteId } from '../routes/AppRoute';
import { deliveryRouteService } from '../services/deliveryRouteService';
import { routeManifestPdfService } from '../services/routeManifestPdfService';

describe('DispatchView & Route Manifest Suite (CARD-012-04)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    setOrderDataService({
      getAll: vi.fn().mockResolvedValue([]),
      getById: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({}),
      update: vi.fn().mockResolvedValue({}),
      delete: vi.fn().mockResolvedValue(undefined),
    } as any);

    useClientStore.setState({
      clientes: [
        {
          id: 'cli-1',
          nombre: 'Restaurante El Ancla',
          direccion: 'Carrera 35 # 48-12, Bucaramanga',
          telefono: '3109876543',
        },
        {
          id: 'cli-2',
          nombre: 'Cevichería del Puerto',
          direccion: 'Calle 15 # 22-04, Floridablanca',
          telefono: '3151234567',
        },
      ] as any,
    });

    useOrderStore.setState({
      ventas: [
        {
          id: 'v-001',
          numeroPedido: 'PED-001',
          clienteId: 'cli-1',
          estado: 'LISTO',
          fechaEntrega: '2026-10-14T10:00:00Z',
          totalFinal: 850000,
          lineas: [
            { productoId: 'prod-1', cantidadSolicitada: 15, pesoReal: 15, precioPactado: 35000 },
          ],
        },
      ] as any,
      quotations: [
        {
          id: 'q-002',
          numeroPedido: 'PED-002',
          clienteId: 'cli-2',
          estado: 'LISTO',
          fechaEntrega: '2026-10-14T11:00:00Z',
          totalFinal: 1200000,
          lineas: [
            { productoId: 'prod-2', cantidadSolicitada: 30, pesoReal: 30, precioPactado: 40000 },
          ],
        },
      ] as any,
    });
  });

  it('debe renderizar el encabezado y las 4 pestañas de la Torre de Control', () => {
    render(<DispatchView />);

    expect(screen.getByText('Centro de Despachos & Gobernanza de Rutas')).toBeInTheDocument();
    expect(screen.getByText('Pedidos Listos')).toBeInTheDocument();
    expect(screen.getByText('Rutas en Curso')).toBeInTheDocument();
    expect(screen.getByText('Rutas Liquidadas')).toBeInTheDocument();
    expect(screen.getByText('Gobernanza & OTIF')).toBeInTheDocument();
  });

  it('debe mostrar los pedidos listos unificados de ventas y cotizaciones aprobadas', () => {
    render(<DispatchView />);

    expect(screen.getByText('#PED-001')).toBeInTheDocument();
    expect(screen.getByText('Restaurante El Ancla')).toBeInTheDocument();
    expect(screen.getByText('#PED-002')).toBeInTheDocument();
    expect(screen.getByText('Cevichería del Puerto')).toBeInTheDocument();
  });

  it('debe filtrar pedidos en tiempo real por número de pedido o nombre de cliente', () => {
    render(<DispatchView />);

    const searchInput = screen.getByPlaceholderText('Buscar pedido o cliente...');
    fireEvent.change(searchInput, { target: { value: 'Ancla' } });

    expect(screen.getByText('Restaurante El Ancla')).toBeInTheDocument();
    expect(screen.queryByText('Cevichería del Puerto')).not.toBeInTheDocument();
  });

  it('debe mostrar las rutas activas con botones táctiles y permitir la descarga del PDF de Hoja de Ruta', () => {
    // Creamos un manifiesto ficticio
    const res = deliveryRouteService.crearManifiestoRuta(
      {
        conductorId: 'cond-01',
        conductorNombre: 'Carlos Mendoza',
        conductorTelefono: '3104567890',
        vehiculoPlaca: 'WOP-482',
        zonaRuta: 'Cabecera & Cañaveral',
        pedidosIds: ['v-001'],
      },
      [
        {
          id: 'v-001',
          numeroPedido: 'PED-001',
          clienteId: 'cli-1',
          clienteNombre: 'Restaurante El Ancla',
          clienteDireccion: 'Carrera 35 # 48-12',
          total: 850000,
          items: [{ sku: 'ROB-01', cantidad: 15, precioUnitario: 35000 }],
        },
      ]
    );

    expect(res.success).toBe(true);

    render(<DispatchView />);

    // Cambiar a la pestaña de Rutas en Curso
    const rutasActivasTab = screen.getByRole('button', { name: /Rutas en Curso/i });
    fireEvent.click(rutasActivasTab);

    expect(screen.getByText(/Carlos Mendoza/i)).toBeInTheDocument();
    expect(screen.getByText('WOP-482')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Imprimir Ruta/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Portal Conductor/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Liquidar Ruta/i })).toBeInTheDocument();

    // Verificamos que el servicio de generación de PDF genera el documento válido
    const pdfDoc = routeManifestPdfService.generarManifiestoPDF(res.data!);
    expect(pdfDoc).toBeDefined();
    expect(pdfDoc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });

  it('debe abrir el modal RouteManifestBuilderModal al presionar Nueva Hoja de Ruta', () => {
    render(<DispatchView />);

    const nuevoBtn = screen.getByRole('button', { name: /\+ Nueva Hoja de Ruta/i });
    fireEvent.click(nuevoBtn);

    expect(screen.getByText('Planificador de Manifiesto de Ruta')).toBeInTheDocument();
    expect(screen.getByText('Vehículo de Entrega')).toBeInTheDocument();
    expect(screen.getByText('Capacidad Ocupada')).toBeInTheDocument();
  });

  it('TASK-067-49: badge con valor 0 en pestaña activa usa gris neutro Slate 600 y nunca bg-indigo-500 ni bg-sky-500', () => {
    useOrderStore.setState({ ventas: [], quotations: [] });
    render(<DispatchView />);

    const readyBadge = screen.getByTestId('dispatch-tab-badge-PEDIDOS_LISTOS');
    expect(readyBadge.textContent).toBe('0');
    expect(readyBadge.className).toContain('bg-slate-600');
    expect(readyBadge.className).toContain('text-slate-200');
    expect(readyBadge.className).not.toContain('bg-indigo-500');
    expect(readyBadge.className).not.toContain('bg-sky-500');

    // Cambiar a RUTAS_ACTIVAS (activa con count === 0)
    fireEvent.click(screen.getByTestId('dispatch-tab-badge-RUTAS_ACTIVAS').closest('button')!);
    const activeRoutesBadge = screen.getByTestId('dispatch-tab-badge-RUTAS_ACTIVAS');
    expect(activeRoutesBadge.textContent).toBe('0');
    expect(activeRoutesBadge.className).toContain('bg-slate-600');
    expect(activeRoutesBadge.className).toContain('text-slate-200');
    expect(activeRoutesBadge.className).not.toContain('bg-indigo-500');
    expect(activeRoutesBadge.className).not.toContain('bg-sky-500');

    // Cambiar a RUTAS_LIQUIDADAS (activa con count === 0)
    fireEvent.click(screen.getByRole('button', { name: /Rutas Liquidadas/i }));
    const settledBadge = screen.getByTestId('dispatch-tab-badge-RUTAS_LIQUIDADAS');
    expect(settledBadge.textContent).toBe('0');
    expect(settledBadge.className).toContain('bg-slate-600');
    expect(settledBadge.className).toContain('text-slate-200');
    expect(settledBadge.className).not.toContain('bg-indigo-500');
    expect(settledBadge.className).not.toContain('bg-sky-500');
  });

  it('TASK-067-49: badge con valor 0 en pestaña inactiva usa gris neutro Slate 600 y tab inactiva con count > 0 usa bg-slate-800 text-slate-400', () => {
    render(<DispatchView />);

    const inactiveZeroBadge = screen.getByTestId('dispatch-tab-badge-RUTAS_ACTIVAS');
    expect(inactiveZeroBadge.textContent).toBe('0');
    expect(inactiveZeroBadge.className).toContain('bg-slate-600');
    expect(inactiveZeroBadge.className).toContain('text-slate-200');
    expect(inactiveZeroBadge.className).not.toContain('bg-indigo-500');
    expect(inactiveZeroBadge.className).not.toContain('bg-sky-500');

    // Cambiar a RUTAS_ACTIVAS para que PEDIDOS_LISTOS (count = 2) pase a inactiva con count > 0
    fireEvent.click(screen.getByTestId('dispatch-tab-badge-RUTAS_ACTIVAS').closest('button')!);
    const inactiveCountBadge = screen.getByTestId('dispatch-tab-badge-PEDIDOS_LISTOS');
    expect(inactiveCountBadge.textContent).toBe('2');
    expect(inactiveCountBadge.className).toContain('bg-slate-800');
    expect(inactiveCountBadge.className).toContain('text-slate-400');
    expect(inactiveCountBadge.className).not.toContain('bg-indigo-500');
    expect(inactiveCountBadge.className).not.toContain('bg-sky-500');
  });

  it('TASK-067-49: badge con valor > 0 en pestaña activa usa bg-sky-500 text-white', () => {
    render(<DispatchView />);

    const badge = screen.getByTestId('dispatch-tab-badge-PEDIDOS_LISTOS');
    expect(badge.textContent).toBe('2');
    expect(badge.className).toContain('bg-sky-500');
    expect(badge.className).toContain('text-white');
  });

  it('TASK-067-50: renderiza EmptyState (SVG opacity-50, título, subtítulo, min-h-[44px]) y callbacks CTA en las 4 pestañas', () => {
    useOrderStore.setState({ ventas: [], quotations: [] });
    useAppStore.setState({ currentView: 'despachos' });
    window.location.hash = '#/despachos';
    render(<DispatchView />);

    // 1. PEDIDOS_LISTOS empty state -> Ir a Alistamiento
    expect(screen.getByTestId('dispatch-empty-pedidos-listos')).toBeInTheDocument();
    const readyIconWrap = screen.getByTestId('dispatch-empty-pedidos-listos-icon');
    expect(readyIconWrap.className).toContain('opacity-50');
    expect(readyIconWrap.querySelector('svg')).toBeTruthy();
    expect(screen.getByText('No hay pedidos pendientes de asignar')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Todos los pedidos en estado LISTO ya forman parte de un manifiesto de ruta activo o han sido procesados.'
      )
    ).toBeInTheDocument();
    const pickingBtn = screen.getByTestId('dispatch-empty-picking-btn');
    const activeRoutesSecondaryBtn = screen.getByTestId('dispatch-empty-active-routes-btn');
    expect(pickingBtn.className).toContain('min-h-[44px]');
    expect(activeRoutesSecondaryBtn.className).toContain('min-h-[44px]');
    fireEvent.click(pickingBtn);
    expect(useAppStore.getState().currentView).toBe('alistamiento');
    expect(window.location.hash).toBe('#/alistamiento');

    // 2. RUTAS_ACTIVAS empty state -> + Planificar Nueva Ruta abre y cierra modal sin fuga de DOM
    fireEvent.click(activeRoutesSecondaryBtn);
    expect(screen.getByTestId('dispatch-empty-rutas-activas')).toBeInTheDocument();
    const activeIconWrap = screen.getByTestId('dispatch-empty-rutas-activas-icon');
    expect(activeIconWrap.className).toContain('opacity-50');
    expect(activeIconWrap.querySelector('svg')).toBeTruthy();
    expect(screen.getByText('No hay rutas activas en este momento')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Crea una nueva hoja de ruta para asignar pedidos a un conductor e iniciar el reparto.'
      )
    ).toBeInTheDocument();
    const newRouteEmptyBtn = screen.getByTestId('dispatch-empty-new-route-btn');
    expect(newRouteEmptyBtn.className).toContain('min-h-[44px]');
    fireEvent.click(newRouteEmptyBtn);
    expect(screen.getByText('Planificador de Manifiesto de Ruta')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByText('Planificador de Manifiesto de Ruta')).not.toBeInTheDocument();

    // 3. RUTAS_LIQUIDADAS empty state -> Ver Rutas en Curso cambia de tab
    fireEvent.click(screen.getByRole('button', { name: /Rutas Liquidadas/i }));
    expect(screen.getByTestId('dispatch-empty-rutas-liquidadas')).toBeInTheDocument();
    const settledIconWrap = screen.getByTestId('dispatch-empty-rutas-liquidadas-icon');
    expect(settledIconWrap.className).toContain('opacity-50');
    expect(settledIconWrap.querySelector('svg')).toBeTruthy();
    expect(screen.getByText('No hay rutas liquidadas registradas aún.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Cuando un conductor complete y liquide su manifiesto de entrega aparecerá aquí.'
      )
    ).toBeInTheDocument();
    const viewActiveBtn = screen.getByTestId('dispatch-empty-view-active-btn');
    expect(viewActiveBtn.className).toContain('min-h-[44px]');
    fireEvent.click(viewActiveBtn);
    expect(screen.getByTestId('dispatch-empty-rutas-activas')).toBeInTheDocument();

    // 4. GOBERNANZA_OTIF empty state sin registros
    fireEvent.click(screen.getByRole('button', { name: /Gobernanza & OTIF/i }));
    expect(screen.getByTestId('otif-empty-state')).toBeInTheDocument();
    const otifIconWrap = screen.getByTestId('otif-empty-state-icon');
    expect(otifIconWrap.className).toContain('opacity-50');
    expect(otifIconWrap.querySelector('svg')).toBeTruthy();
    expect(screen.getByText('No hay registros de auditoría OTIF')).toBeInTheDocument();
    expect(
      screen.getByText('No hay registros de auditoría que coincidan con los filtros seleccionados.')
    ).toBeInTheDocument();
    expect(screen.getByTestId('otif-empty-clear-filters-btn').className).toContain('min-h-[44px]');
  });

  it('TASK-067-50: Limpiar Filtros en GOBERNANZA_OTIF restaura registros OTIF reales tras filtrar sin coincidencias', () => {
    const hoy = new Date().toISOString().slice(0, 10);
    const created = deliveryRouteService.crearManifiestoRuta(
      {
        conductorId: 'cond-otif',
        conductorNombre: 'Luis Rojas',
        conductorTelefono: '3101112233',
        vehiculoPlaca: 'OTF-123',
        zonaRuta: 'Cabecera',
        pedidosIds: ['v-otif-1'],
      },
      [
        {
          id: 'v-otif-1',
          numeroPedido: 'PED-OTIF-1',
          clienteId: 'cli-1',
          clienteNombre: 'Restaurante El Ancla',
          clienteDireccion: 'Carrera 35 # 48-12',
          fechaEntrega: hoy,
          jornada: 'AM',
          totalNeto: 500000,
          items: [{ sku: 'SAL-01', nombre: 'Salmón', cantidad: 10, precioUnitario: 50000 }],
        },
      ]
    );
    expect(created.success).toBe(true);

    const delivered = deliveryRouteService.registrarEntregaPedido({
      manifiestoId: created.data!.id,
      pedidoId: 'v-otif-1',
      estadoEntrega: 'ENTREGADO_TOTAL',
      formaPago: 'EFECTIVO',
      montoOriginal: 500000,
      montoCobradoFinal: 500000,
      montoEfectivo: 500000,
      montoDigital: 0,
      firmaClienteUrl: 'data:image/svg+xml;base64,firma',
    });
    expect(delivered.success).toBe(true);

    render(<DispatchView />);
    fireEvent.click(screen.getByRole('button', { name: /Gobernanza & OTIF/i }));

    expect(screen.getByText('#PED-OTIF-1')).toBeInTheDocument();
    expect(screen.queryByTestId('otif-empty-state')).toBeNull();

    // Filtrar por DEMORADO para dejar la tabla vacía y disparar EmptyState
    fireEvent.click(screen.getByRole('button', { name: 'DEMORADO' }));
    expect(screen.queryByText('#PED-OTIF-1')).toBeNull();
    expect(screen.getByTestId('otif-empty-state')).toBeInTheDocument();

    // Limpiar filtros debe ocultar EmptyState y restaurar el registro #PED-OTIF-1
    fireEvent.click(screen.getByTestId('otif-empty-clear-filters-btn'));
    expect(screen.queryByTestId('otif-empty-state')).toBeNull();
    expect(screen.getByText('#PED-OTIF-1')).toBeInTheDocument();
  });

  it('TASK-067-51: jerarquía visual clara en cabecera (App Conductor PWA outline + Smartphone 1.5px vs + Nueva Hoja de Ruta sólido sky-500)', () => {
    useAppStore.setState({ currentView: AppRouteId.DISPATCHES });
    render(<DispatchView />);

    const pwaBtn = screen.getByRole('button', { name: /App Conductor PWA/i });
    const newRouteBtn = screen.getByRole('button', { name: /\+ Nueva Hoja de Ruta/i });

    const pwaClasses = pwaBtn.className.split(/\s+/);
    expect(pwaClasses).toContain('border');
    expect(pwaBtn.className).toContain('border-slate-600');
    expect(pwaBtn.className).toContain('bg-transparent');
    expect(pwaBtn.className).toContain('text-slate-200');
    expect(pwaBtn.className).toContain('min-h-[44px]');
    expect(pwaBtn.className).not.toContain('bg-gradient-to-r');

    const pwaSvg = pwaBtn.querySelector('svg');
    expect(pwaSvg).toBeTruthy();
    expect(pwaSvg?.getAttribute('stroke-width')).toBe('1.5');

    expect(newRouteBtn.className).toContain('bg-sky-500');
    expect(newRouteBtn.className).toContain('text-slate-950');
    expect(newRouteBtn.className).toContain('font-bold');
    expect(newRouteBtn.className).toContain('min-h-[44px]');
    expect(newRouteBtn.className).not.toContain('bg-gradient-to-r');
    expect(newRouteBtn.className).not.toContain('from-blue-600');
    expect(newRouteBtn.className).not.toContain('via-indigo-600');

    fireEvent.click(pwaBtn);
    expect(useAppStore.getState().currentView).toBe(AppRouteId.DRIVER_PORTAL);
  });
});
