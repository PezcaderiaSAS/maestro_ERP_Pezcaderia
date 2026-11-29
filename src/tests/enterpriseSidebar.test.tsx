import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { EnterpriseSidebar } from '../components/layout/EnterpriseSidebar';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import {
  deliveryRouteService,
  DELIVERY_ROUTES_UPDATED_EVENT,
} from '../services/deliveryRouteService';
import { save } from '../services/localDb';

describe('EnterpriseSidebar Saneamiento Visual & Regla del Niño de 12 Años (DTV-UIUX)', () => {
  it('debe presentar un único acceso directo y limpio al Punto de Venta (POS) sin duplicidad de rutas', () => {
    render(
      <EnterpriseSidebar
        currentView="pos"
        onSelectView={() => {}}
        isOpen={true}
        onToggleOpen={() => {}}
        userRole="admin"
        onChangeRole={() => {}}
      />
    );

    // Debe existir el acceso canónico al POS
    expect(screen.getByTestId('nav-pos')).toBeInTheDocument();
    expect(screen.getByText('Punto de Venta (POS)')).toBeInTheDocument();

    // No debe existir una ruta duplicada confusa como "POS Offline V2"
    expect(screen.queryByTestId('nav-pos-offline')).toBeNull();
    expect(screen.queryByText('POS Offline V2')).toBeNull();
  });

  it('no debe mostrar badges estáticos ruidosos (FEFO, Yield KPI, Caja, Nuevo, B2B, HORECA)', () => {
    render(
      <EnterpriseSidebar
        currentView="inventario"
        onSelectView={() => {}}
        isOpen={true}
        onToggleOpen={() => {}}
        userRole="admin"
        onChangeRole={() => {}}
      />
    );

    // Badges estáticos decorativos deben estar ausentes
    expect(screen.queryByText('FEFO')).toBeNull();
    expect(screen.queryByText('Yield KPI')).toBeNull();
    expect(screen.queryByText('Caja')).toBeNull();
    expect(screen.queryByText('Nuevo')).toBeNull();
    expect(screen.queryByText('B2B')).toBeNull();
    expect(screen.queryByText('HORECA')).toBeNull();
  });

  it('debe mantener badges dinámicos cuando existan contadores operacionales reales', () => {
    render(
      <EnterpriseSidebar
        currentView="inventario"
        onSelectView={() => {}}
        isOpen={true}
        onToggleOpen={() => {}}
        userRole="admin"
        onChangeRole={() => {}}
        pendingPrepCount={4}
        activeRoutesCount={2}
      />
    );

    // Contadores dinámicos legítimos dentro de sus respectivos módulos
    const navAlistamiento = screen.getByTestId('nav-alistamiento');
    expect(within(navAlistamiento).getByText('4')).toBeInTheDocument();

    const navDespachos = screen.getByTestId('nav-despachos');
    expect(within(navDespachos).getByText('2')).toBeInTheDocument();
  });

  it('debe proveer title y aria-label accesible en todos los botones para eliminar la navegación a ciegas', () => {
    render(
      <EnterpriseSidebar
        currentView="inventario"
        onSelectView={() => {}}
        isOpen={false} // Estado colapsado
        onToggleOpen={() => {}}
        userRole="admin"
        onChangeRole={() => {}}
      />
    );

    // En estado colapsado, cada botón debe tener su title descriptivo para el operador
    const btnPos = screen.getByTestId('nav-pos');
    expect(btnPos).toHaveAttribute('title', 'Punto de Venta (POS)');
    expect(btnPos).toHaveAttribute('aria-label', 'Punto de Venta (POS)');

    const btnInventario = screen.getByTestId('nav-inventario');
    expect(btnInventario).toHaveAttribute('title', 'Bodegas & WMS');
    expect(btnInventario).toHaveAttribute('aria-label', 'Bodegas & WMS');
  });

  it('debe invocar onSelectView al hacer clic en los módulos de navegación', () => {
    const onSelectView = vi.fn();

    render(
      <EnterpriseSidebar
        currentView="inventario"
        onSelectView={onSelectView}
        isOpen={true}
        onToggleOpen={() => {}}
        userRole="admin"
        onChangeRole={() => {}}
      />
    );

    fireEvent.click(screen.getByTestId('nav-pos'));
    expect(onSelectView).toHaveBeenCalledWith('pos');

    fireEvent.click(screen.getByTestId('nav-compras-muelle'));
    expect(onSelectView).toHaveBeenCalledWith('compras_muelle');
  });

  describe('TASK-066-29 / ERP-UX-029: Erradicación de Controles Falsos de Ventana macOS ([✕] [–] [⤢])', () => {
    it('elimina del Sidebar los 3 controles falsos de macOS y renderiza el isotipo y marca empresarial', () => {
      render(
        <EnterpriseSidebar
          currentView="pos"
          onSelectView={() => {}}
          isOpen={true}
          onToggleOpen={() => {}}
          userRole="admin"
          onChangeRole={() => {}}
        />
      );

      expect(screen.queryByTestId('mac-window-controls')).not.toBeInTheDocument();
      expect(screen.queryByTestId('mac-control-close')).not.toBeInTheDocument();
      expect(screen.queryByTestId('mac-control-minimize')).not.toBeInTheDocument();
      expect(screen.queryByTestId('mac-control-fullscreen')).not.toBeInTheDocument();
      expect(screen.getByTestId('sidebar-brand-header')).toBeInTheDocument();
    });

    it('el botón de colapso en la cabecera del sidebar debe invocar onToggleOpen', () => {
      const onToggleOpen = vi.fn();
      render(
        <EnterpriseSidebar
          currentView="pos"
          onSelectView={() => {}}
          isOpen={true}
          onToggleOpen={onToggleOpen}
          userRole="admin"
          onChangeRole={() => {}}
        />
      );

      const btnCollapse = screen.getByRole('button', { name: /Colapsar menú/i });
      fireEvent.click(btnCollapse);
      expect(onToggleOpen).toHaveBeenCalledTimes(1);
    });

    it('cuando está colapsado (isOpen=false), muestra el isotipo compacto y el botón de expandir invoca onToggleOpen', () => {
      const onToggleOpen = vi.fn();
      render(
        <EnterpriseSidebar
          currentView="pos"
          onSelectView={() => {}}
          isOpen={false}
          onToggleOpen={onToggleOpen}
          userRole="admin"
          onChangeRole={() => {}}
        />
      );

      expect(screen.queryByTestId('mac-window-controls')).not.toBeInTheDocument();
      expect(screen.getByTestId('sidebar-brand-header')).toBeInTheDocument();
      const btnExpand = screen.getByRole('button', { name: /Expandir menú/i });
      fireEvent.click(btnExpand);
      expect(onToggleOpen).toHaveBeenCalledTimes(1);
    });

    it('el contenedor aside debe flotar con estética Glassmorphism (rounded-3xl y backdrop-blur)', () => {
      const { container } = render(
        <EnterpriseSidebar
          currentView="pos"
          onSelectView={() => {}}
          isOpen={true}
          onToggleOpen={() => {}}
          userRole="admin"
          onChangeRole={() => {}}
        />
      );

      const aside = container.querySelector('#enterprise-sidebar');
      expect(aside).toBeInTheDocument();
      expect(aside?.className).toMatch(/rounded-3xl|rounded-2xl/);
      expect(aside?.className).toMatch(/backdrop-blur-2xl|backdrop-blur-xl/);
    });

    it('debe mostrar los 6 dominios canónicos en mayúsculas con alto tracking', () => {
      render(
        <EnterpriseSidebar
          currentView="pos"
          onSelectView={() => {}}
          isOpen={true}
          onToggleOpen={() => {}}
          userRole="admin"
          onChangeRole={() => {}}
        />
      );

      expect(screen.getByText('VENTAS & CAJA')).toBeInTheDocument();
      expect(screen.getByText('BODEGA & WMS')).toBeInTheDocument();
      expect(screen.getByText('COMPRAS & LOGÍSTICA')).toBeInTheDocument();
      expect(screen.getByText('CLIENTES & CRM')).toBeInTheDocument();
      expect(screen.getByText('FINANZAS & PERSONAL')).toBeInTheDocument();
      expect(screen.getByText('CONTROL & SISTEMA')).toBeInTheDocument();
    });

    it('el ítem activo debe aplicar el color primario de marca (#0EA5E9 / sky-500) erradicando el rojo peligro (TASK-066-32 / ERP-UX-032)', () => {
      render(
        <EnterpriseSidebar
          currentView="pos"
          onSelectView={() => {}}
          isOpen={true}
          onToggleOpen={() => {}}
          userRole="admin"
          onChangeRole={() => {}}
        />
      );

      const activeNavPos = screen.getByTestId('nav-pos');
      expect(activeNavPos.className).toMatch(/bg-sky-500|bg-\[#0EA5E9\]/);
      expect(activeNavPos.className).not.toMatch(/bg-red-600|bg-\[#EF4444\]/);
      expect(activeNavPos.className).toContain('text-white');
    });

    it('debe unificar la identidad de sesión eliminando el avatar duplicado del Sidebar (TASK-066-31 / CH-CPY-03)', () => {
      render(
        <EnterpriseSidebar
          currentView="pos"
          onSelectView={() => {}}
          isOpen={true}
          onToggleOpen={() => {}}
          userRole="admin"
          onChangeRole={() => {}}
        />
      );

      // Verificamos que el avatar estático "Yu" / "Yurgen Moreno" no exista en el Sidebar
      expect(screen.queryByTestId('sidebar-user-header')).not.toBeInTheDocument();
      expect(screen.queryByText('Yurgen Moreno')).not.toBeInTheDocument();
      expect(screen.queryByText('Yu')).not.toBeInTheDocument();

      // Verificamos que el módulo de administración se llame "Configuración & Roles" sin badge "GOD"
      const navSuperAdmin = screen.getByTestId('nav-superadmin');
      expect(within(navSuperAdmin).getByText('Configuración & Roles')).toBeInTheDocument();
      expect(within(navSuperAdmin).queryByText('GOD')).not.toBeInTheDocument();
      expect(within(navSuperAdmin).getByText('ADMIN')).toBeInTheDocument();
    });
  });

  describe('TASK-067-07 (ERP-UX-061): Sticky Footer (mt-auto) con Configuración, Usuario Dinámico y Cerrar Sesión', () => {
    afterEach(() => {
      useAuthStore.setState({ currentUser: null });
      useAppStore.setState({ currentUser: null });
    });

    it('ubica nav-superadmin y el resumen dinámico de usuario dentro de sidebar-footer con mt-auto shrink-0', () => {
      useAuthStore.setState({
        currentUser: {
          id: 'usr-caj-1',
          email: 'carlos@pezcaderia.co',
          nombre: 'Carlos Cajero',
          authProvider: 'mock',
          rol: 'admin',
        },
      });

      render(
        <EnterpriseSidebar
          currentView="pos"
          onSelectView={vi.fn()}
          isOpen={true}
          onToggleOpen={vi.fn()}
          userRole="admin"
          onChangeRole={vi.fn()}
        />
      );

      const footer = screen.getByTestId('sidebar-footer');
      const navScroll = screen.getByTestId('sidebar-nav-scroll');
      const navSuperAdmin = screen.getByTestId('nav-superadmin');
      const footerUser = screen.getByTestId('sidebar-footer-user');

      expect(footer).toHaveClass('mt-auto', 'shrink-0');
      expect(footer.contains(navSuperAdmin)).toBe(true);
      expect(navScroll.contains(navSuperAdmin)).toBe(false);
      expect(footer.contains(footerUser)).toBe(true);
      expect(footerUser).toHaveTextContent('Carlos Cajero');
      expect(screen.queryByTestId('sidebar-user-header')).not.toBeInTheDocument();
    });

    it('cuando currentUser es null, sidebar-footer-user no renderiza "Yu" ni "Yurgen Moreno"', () => {
      useAuthStore.setState({ currentUser: null });
      useAppStore.setState({ currentUser: null });

      render(
        <EnterpriseSidebar
          currentView="pos"
          onSelectView={vi.fn()}
          isOpen={true}
          onToggleOpen={vi.fn()}
          userRole="vendedor"
          onChangeRole={vi.fn()}
        />
      );

      const footerUser = screen.getByTestId('sidebar-footer-user');
      expect(footerUser).toBeInTheDocument();
      expect(footerUser).not.toHaveTextContent('Yurgen Moreno');
      expect(screen.queryByText('Yu')).not.toBeInTheDocument();
      expect(screen.queryByTestId('nav-superadmin')).not.toBeInTheDocument();
    });
  });

  describe('TASK-067-12 (ERP-UX-063 / ERP-UX-103): Etiquetas Simplificadas y activeRoutesCount Vivo', () => {
    afterEach(() => {
      save('delivery_route_manifests', []);
    });

    it('renderiza etiquetas simplificadas Preventas (Kanban), Ventas B2B y Portal HORECA sin alterar AppRoute', () => {
      render(
        <EnterpriseSidebar
          currentView="pos"
          onSelectView={vi.fn()}
          isOpen={true}
          onToggleOpen={vi.fn()}
          userRole="admin"
          onChangeRole={vi.fn()}
        />
      );

      expect(within(screen.getByTestId('nav-comandas-kanban')).getByText('Preventas (Kanban)')).toBeInTheDocument();
      expect(within(screen.getByTestId('nav-ventas-b2b')).getByText('Ventas B2B')).toBeInTheDocument();
      expect(within(screen.getByTestId('nav-portal-b2b')).getByText('Portal HORECA')).toBeInTheDocument();
    });

    it('deliveryRouteService emite delivery-routes-updated y calcula obtenerConteoRutasActivas() solo para PLANIFICADA y EN_RUTA', () => {
      save('delivery_route_manifests', []);
      const onUpdated = vi.fn();
      window.addEventListener(DELIVERY_ROUTES_UPDATED_EVENT, onUpdated);

      const res = deliveryRouteService.crearManifiestoRuta(
        {
          conductorId: 'cond-1',
          conductorNombre: 'Juan Pérez',
          vehiculoPlaca: 'ABC123',
          zonaRuta: 'Norte',
          pedidosIds: ['ped-1'],
        },
        [
          {
            id: 'ped-1',
            numeroPedido: 'PED-001',
            clienteId: 'cli-1',
            clienteNombre: 'Restaurante Mar',
            direccionEntrega: 'Cra 1 # 2-3',
            totalNeto: 100000,
            formaPago: 'CREDITO',
            items: [{ cantidad: 5 }],
          },
        ]
      );

      expect(res.success).toBe(true);
      expect(onUpdated).toHaveBeenCalled();
      expect(deliveryRouteService.obtenerConteoRutasActivas()).toBe(1);

      // Agregar una ruta LIQUIDADA y otra CANCELADA; no deben incrementar conteo activo
      const existing = deliveryRouteService.obtenerManifiestos();
      save('delivery_route_manifests', [
        ...existing,
        { ...existing[0], id: 'm-liq', numeroManifiesto: 'MR-LIQ', estado: 'LIQUIDADA' },
        { ...existing[0], id: 'm-can', numeroManifiesto: 'MR-CAN', estado: 'CANCELADA' },
      ]);
      expect(deliveryRouteService.obtenerConteoRutasActivas()).toBe(1);

      window.removeEventListener(DELIVERY_ROUTES_UPDATED_EVENT, onUpdated);
    });
  });
});
