import React, { useRef, useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { SellerAccordionSelector, type SellerAccordionOption } from '../views/pos/components/SellerAccordionSelector';
import { POSMultivendorLightHeader } from '../views/pos/components/POSMultivendorLightHeader';
import { POSMultivendorView } from '../views/pos/components/POSMultivendorView';
import { POSMultivendorCatalog } from '../views/pos/components/POSMultivendorCatalog';
import { CashierKanbanView } from '../views/pos/components/CashierKanbanView';
import {
  useEmployeeStore,
  getActivePosSellers,
  JOSASE_BASELINE_SELLERS,
  type Empleado,
} from '../store/useEmployeeStore';
import { useMultiVendorPosStore } from '../stores/useMultiVendorPosStore';
import { useCashierKanbanStore } from '../stores/useCashierKanbanStore';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import { useInventoryStore } from '../store/useInventoryStore';
import { useWarehouseStore } from '../store/useWarehouseStore';
import { prefacturaService } from '../services/prefacturaService';
import type { Product } from '../types/erp.types';
import type { MultivendorCartItem } from '../views/pos/components/POSMultivendorCart';

const TENANT_JOSASE = {
  id: 'tenant-03',
  nombre: 'Ferretería Josase',
  razonSocial: 'FERRETERÍA JOSASE S.A.S.',
  nit: '900111222-3',
  rubro: 'ferreteria',
  plan: 'ENTERPRISE',
  activo: true,
};

const makeProduct = (overrides: Partial<Product> = {}): Product => ({
  id: overrides.id || 'prod-taladro-01',
  sku: overrides.sku || 'TAL-001',
  nombre: overrides.nombre || 'Taladro Percutor Industrial 850W',
  categoria: overrides.categoria || 'Herramientas',
  unidadMedida: overrides.unidadMedida || 'und',
  codigo_barras: overrides.codigo_barras || '7701234567890',
  precio_compra: overrides.precio_compra ?? 180000,
  precio_venta_pos: overrides.precio_venta_pos ?? 250000,
  precio_venta_restaurante: overrides.precio_venta_restaurante ?? 250000,
  precio_venta_mayorista: overrides.precio_venta_mayorista ?? 230000,
  buffer_seguridad: overrides.buffer_seguridad ?? 5,
  activo: true,
  control_inventario: overrides.control_inventario ?? true,
  ...overrides,
});

const makeEmpleado = (overrides: Partial<Empleado> = {}): Empleado => ({
  id: overrides.id || 'emp-extra-01',
  tenantId: overrides.tenantId ?? 'tenant-03',
  nombre: overrides.nombre || 'CAMILA ANDREA ROJAS',
  corto: overrides.corto,
  identificacion: overrides.identificacion || '1098765432',
  rolAcceso: overrides.rolAcceso || 'VENDEDOR',
  cargo: overrides.cargo || 'Asesor Comercial',
  salarioBase: 1500000,
  fechaIngreso: '2026-01-10',
  tipoContrato: 'INDEFINIDO',
  estado: overrides.estado || 'ACTIVO',
  prestamosActivos: 0,
  auxilioTransporte: 162000,
  telefono: '3001112233',
  email: 'camila@josase.co',
  riesgoARL: 'I',
  aplicaExoneracion: true,
  ...overrides,
});

describe('TAREA 01 — POS Multivendedor: SellerAccordionSelector, Layout Flexbox, Carritos Independientes y Atajos', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useAuthStore.setState({
      status: 'authenticated',
      activeTenant: TENANT_JOSASE as any,
      currentUser: {
        id: 'user-josase-01',
        nombre: 'DIEGO IVAN DIAZ ANAYA',
        email: 'diego@josase.co',
        rol: 'vendedor',
        tenantId: 'tenant-03',
      } as any,
    });
    useAppStore.setState({
      userRole: 'vendedor',
      currentUser: {
        empleadoId: 'user-josase-01',
        nombre: 'DIEGO IVAN DIAZ ANAYA',
        identificacion: '10001',
        cargo: 'ASESOR MOSTRADOR',
        rol: 'vendedor',
        turnoIniciadoAt: new Date().toISOString(),
      } as any,
    });
    useEmployeeStore.setState({ empleados: [] });
    useWarehouseStore.setState({
      bodegas: [
        { id: 'b-1', nombre: 'Bodega Principal', activa: true } as any,
      ],
      activaId: 'b-1',
    });
    useInventoryStore.getState().reset();
    useMultiVendorPosStore.getState().reset();
    useCashierKanbanStore.getState().reset();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('1. SellerAccordionSelector & Fuente de Datos Personal & Nómina', () => {
    it('muestra estado colapsado compacto (max-w-[200px], punto verde, nombre truncado, chevron) y rota 180° al expandir', () => {
      const onSelectSeller = vi.fn();
      render(
        <div className="overflow-hidden">
          <SellerAccordionSelector
            sellers={JOSASE_BASELINE_SELLERS}
            selectedSellerId="user-josase-01"
            onSelectSeller={onSelectSeller}
          />
        </div>
      );

      const trigger = screen.getByTestId('seller-accordion-trigger');
      expect(trigger).toHaveClass('max-w-[200px]');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger).toHaveTextContent('Diego Díaz');

      const dot = trigger.querySelector('.bg-emerald-500');
      expect(dot).not.toBeNull();
      const nameSpan = trigger.querySelector('.truncate');
      expect(nameSpan).toHaveTextContent('Diego Díaz');
      const chevronBefore = trigger.querySelector('svg');
      expect(chevronBefore?.getAttribute('class') || '').not.toContain('rotate-180');

      expect(screen.queryByTestId('seller-accordion-panel')).not.toBeInTheDocument();

      fireEvent.click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      const chevronAfter = trigger.querySelector('svg');
      expect(chevronAfter?.getAttribute('class') || '').toContain('rotate-180');

      // Renderizado vía portal en document.body (evita recorte del header overflow-hidden)
      const panel = screen.getByTestId('seller-accordion-panel');
      expect(panel.parentElement).toBe(document.body);

      // Todos los 5 vendedores de Ferretería Josase
      expect(panel).toHaveTextContent('Diego Díaz');
      expect(panel).toHaveTextContent('Luis Banquez');
      expect(panel).toHaveTextContent('Santiago Pallares');
      expect(panel).toHaveTextContent('Manuel Mora');
      expect(panel).toHaveTextContent('Jeymy Monsalve');

      // Con <= 6 vendedores no muestra buscador interno
      expect(screen.queryByTestId('seller-accordion-search')).not.toBeInTheDocument();
    });

    it('escala dinámicamente con vendedores de Personal & Nómina y habilita búsqueda rápida cuando hay > 6 activos', () => {
      const empleados: Empleado[] = [
        makeEmpleado({
          id: 'emp-extra-01',
          nombre: 'CAMILA ANDREA ROJAS',
          corto: 'Camila Rojas',
          rolAcceso: 'VENDEDOR',
          estado: 'ACTIVO',
        }),
        makeEmpleado({
          id: 'emp-extra-02',
          nombre: 'MATEO VALENCIA GOMEZ',
          corto: 'Mateo Valencia',
          rolAcceso: 'BODEGUERO',
          cargo: 'Asesor Comercial Ferretería',
          estado: 'ACTIVO',
        }),
        makeEmpleado({
          id: 'emp-inactivo-01',
          nombre: 'CARLOS INACTIVO',
          rolAcceso: 'VENDEDOR',
          estado: 'INACTIVO',
        }),
        makeEmpleado({
          id: 'emp-otro-tenant',
          tenantId: 'tenant-01',
          nombre: 'OTRO TENANT VENDEDOR',
          rolAcceso: 'VENDEDOR',
          estado: 'ACTIVO',
        }),
        // Desactivar explícitamente a uno baseline para comprobar exclusión
        makeEmpleado({
          id: 'user-josase-04',
          nombre: 'JUAN MANUEL MORA MORA',
          rolAcceso: 'VENDEDOR',
          estado: 'INACTIVO',
        }),
      ];

      // 5 baseline - 1 inactivo + 2 activos = 6; agregamos 1 más para superar 6 (> 6 => 7)
      empleados.push(
        makeEmpleado({
          id: 'emp-extra-03',
          nombre: 'VALERIA QUINTERO',
          corto: 'Valeria Quintero',
          rolAcceso: 'VENDEDOR',
          estado: 'ACTIVO',
        })
      );

      const sellers = getActivePosSellers(empleados, 'tenant-03', 'FERRETERÍA JOSASE S.A.S.');
      expect(sellers.map((s) => s.id)).not.toContain('user-josase-04');
      expect(sellers.map((s) => s.id)).not.toContain('emp-inactivo-01');
      expect(sellers.map((s) => s.id)).not.toContain('emp-otro-tenant');
      expect(sellers.map((s) => s.id)).toContain('emp-extra-01');
      expect(sellers.map((s) => s.id)).toContain('emp-extra-02');
      expect(sellers.map((s) => s.id)).toContain('emp-extra-03');
      expect(sellers.length).toBe(7);

      const onSelectSeller = vi.fn();
      render(
        <SellerAccordionSelector
          sellers={sellers}
          selectedSellerId="user-josase-01"
          onSelectSeller={onSelectSeller}
          pendingCountBySellerId={{ 'user-josase-02': 3 }}
        />
      );

      fireEvent.click(screen.getByTestId('seller-accordion-trigger'));

      // Badge de comandas pendientes
      expect(screen.getByTestId('seller-pending-count-user-josase-02')).toHaveTextContent('3');

      // Buscador rápido activo por > 6 vendedores
      const searchInput = screen.getByTestId('seller-accordion-search');
      expect(searchInput).toBeInTheDocument();

      fireEvent.change(searchInput, { target: { value: 'valeria' } });
      expect(screen.getByTestId('btn-vendedor-emp-extra-03')).toBeInTheDocument();
      expect(screen.queryByTestId('btn-vendedor-user-josase-01')).not.toBeInTheDocument();

      // Selección cierra automáticamente el acordeón
      fireEvent.click(screen.getByTestId('btn-vendedor-emp-extra-03'));
      expect(onSelectSeller).toHaveBeenCalledWith('emp-extra-03');
      expect(screen.queryByTestId('seller-accordion-panel')).not.toBeInTheDocument();
    });

    it('cierra automáticamente al presionar Escape (fase captura sin propagarse) y al hacer clic fuera', () => {
      const windowEscapeSpy = vi.fn();
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') windowEscapeSpy();
      });

      render(
        <div>
          <button type="button" data-testid="outside-target">
            Afuera
          </button>
          <SellerAccordionSelector
            sellers={JOSASE_BASELINE_SELLERS}
            selectedSellerId="user-josase-01"
            onSelectSeller={vi.fn()}
          />
        </div>
      );

      // 1. Escape en fase captura cierra sin disparar listeners de window/limpiar carrito
      fireEvent.click(screen.getByTestId('seller-accordion-trigger'));
      expect(screen.getByTestId('seller-accordion-panel')).toBeInTheDocument();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByTestId('seller-accordion-panel')).not.toBeInTheDocument();
      expect(windowEscapeSpy).not.toHaveBeenCalled();

      // 2. Clic fuera cierra el acordeón
      fireEvent.click(screen.getByTestId('seller-accordion-trigger'));
      expect(screen.getByTestId('seller-accordion-panel')).toBeInTheDocument();

      fireEvent.mouseDown(screen.getByTestId('outside-target'));
      expect(screen.queryByTestId('seller-accordion-panel')).not.toBeInTheDocument();
    });
  });

  describe('2. POSMultivendorLightHeader Flexbox 1280px/1440px y Preservación de Textos Estáticos', () => {
    it.each([1280, 1440])(
      'preserva textos estáticos de cabecera y ancho mínimo de inputs en viewport %ipx',
      (viewportWidth) => {
        Object.defineProperty(window, 'innerWidth', {
          writable: true,
          configurable: true,
          value: viewportWidth,
        });

        render(
          <POSMultivendorLightHeader
            vendedores={JOSASE_BASELINE_SELLERS}
            selectedVendorId="user-josase-01"
            onSelectVendor={vi.fn()}
            barcodeInput=""
            onBarcodeChange={vi.fn()}
            onBarcodeSubmit={vi.fn()}
            searchQuery=""
            onSearchChange={vi.fn()}
            onOpenClientModal={vi.fn()}
            comandasPendientesCount={2}
            onOpenComandasQueue={vi.fn()}
            isModoCajero={false}
            onToggleModoCajero={vi.fn()}
          />
        );

        const header = screen.getByTestId('pos-multivendor-light-header');
        expect(header).toBeInTheDocument();

        // Textos estáticos preservados
        expect(screen.getByTestId('pos-header-tenant-name')).toHaveTextContent('FERRETERÍA JOSASE S.A.S.');
        expect(header).toHaveTextContent('Terminal Ferretería ▾');
        expect(screen.getByTestId('pos-header-client-badge')).toHaveTextContent('CONSUMIDOR FINAL');
        expect(screen.getByTestId('btn-open-comandas-drawer')).toHaveTextContent('Comandas');
        expect(screen.getByTestId('btn-toggle-modo-cajero')).toHaveTextContent('Mostrador');
        expect(screen.getByTestId('btn-toggle-modo-cajero')).toHaveTextContent('F9');
        expect(screen.getByTestId('pos-more-actions-dropdown')).toHaveTextContent('Más');

        // Inputs completos sin wrappers de recorte restrictivo
        const barcodeInput = screen.getByTestId('pos-light-barcode-input') as HTMLInputElement;
        const searchInput = screen.getByTestId('pos-light-product-search-input') as HTMLInputElement;

        expect(barcodeInput.placeholder).toBe('Código barras...');
        expect(searchInput.placeholder).toBe('Buscar productos (F8)...');

        expect(barcodeInput.parentElement?.className).toContain('min-w-[160px]');
        expect(searchInput.parentElement?.className).toContain('flex-1');
        expect(searchInput.parentElement?.className).toContain('min-w-[220px]');
        expect(searchInput.parentElement?.parentElement?.className).not.toContain('max-w-2xl');
        expect(searchInput.parentElement?.parentElement?.className).not.toContain('overflow-hidden');
      }
    );
  });

  describe('3. Carritos Independientes por Vendedor (cartsBySellerId), Emisión F6 -> Kanban Caja y Atajos', () => {
    it('mantiene carritos independientes en useMultiVendorPosStore y limpia solo el del vendedor que emite', async () => {
      const store = useMultiVendorPosStore.getState();

      // Vendedor A: Diego Díaz
      store.setVendedorActivo({
        id: 'user-josase-01',
        nombre: 'DIEGO IVAN DIAZ ANAYA',
        rol: 'VENDEDOR',
      });
      store.agregarItem({
        productoId: 'prod-1',
        sku: 'SKU-001',
        nombre: 'Martillo Carpintero',
        cantidad: 2,
        precioLista: 35000,
        precioFinal: 35000,
        descuentoPct: 0,
      });

      // Cambiar a Vendedor B: Luis Banquez
      store.setVendedorActivo({
        id: 'user-josase-02',
        nombre: 'LUIS EDUARDO BANQUEZ MEJIA',
        rol: 'VENDEDOR',
      });
      expect(useMultiVendorPosStore.getState().cartItems).toHaveLength(0);

      store.agregarItem({
        productoId: 'prod-2',
        sku: 'SKU-002',
        nombre: 'Destornillador Estrella',
        cantidad: 3,
        precioLista: 15000,
        precioFinal: 15000,
        descuentoPct: 0,
      });

      // Verificar respaldo independiente en cartsBySellerId
      const snap = useMultiVendorPosStore.getState().cartsBySellerId;
      expect(snap['user-josase-01']?.cartItems).toHaveLength(1);
      expect(snap['user-josase-01']?.cartItems[0]?.sku).toBe('SKU-001');
      expect(snap['user-josase-02']?.cartItems).toHaveLength(1);
      expect(snap['user-josase-02']?.cartItems[0]?.sku).toBe('SKU-002');

      // Volver a Diego restaura su carrito exacto
      useMultiVendorPosStore.getState().setVendedorActivo({
        id: 'user-josase-01',
        nombre: 'DIEGO IVAN DIAZ ANAYA',
        rol: 'VENDEDOR',
      });
      expect(useMultiVendorPosStore.getState().cartItems[0]?.sku).toBe('SKU-001');
      expect(useMultiVendorPosStore.getState().cartItems[0]?.cantidad).toBe(2);

      // Emitir preventa para Diego limpia solo el carrito de Diego, preservando el de Luis
      useInventoryStore.setState({
        products: [
          makeProduct({ id: 'prod-1', sku: 'SKU-001', precio_venta_pos: 35000 }) as any,
          makeProduct({ id: 'prod-2', sku: 'SKU-002', precio_venta_pos: 15000 }) as any,
        ],
        stock: { 'Bodega Principal': { 'SKU-001': 50, 'SKU-002': 50 } },
      });

      const res = await useMultiVendorPosStore.getState().emitirPreventaActual({
        clienteNombre: 'Ferretería Prueba',
      });
      expect(res.ok).toBe(true);
      expect(res.prefactura?.vendedorId).toBe('user-josase-01');
      expect(res.prefactura?.vendedorNombre).toBe('DIEGO IVAN DIAZ ANAYA');
      expect(useMultiVendorPosStore.getState().cartItems).toHaveLength(0);
      expect(useMultiVendorPosStore.getState().cartsBySellerId['user-josase-02']?.cartItems).toHaveLength(1);
    });

    it('al cambiar de vendedor en POSMultivendorView actualiza Asesor: [Nombre], preserva cartsBySellerId, emite F6 con vendedor_id correcto visible en Kanban Caja y preserva atajos', async () => {
      const prodA = makeProduct({
        id: 'prod-a',
        sku: 'FER-A',
        nombre: 'Pulidora Angular 4-1/2',
        precio_venta_pos: 190000,
      });
      const prodB = makeProduct({
        id: 'prod-b',
        sku: 'FER-B',
        nombre: 'Cinta Métrica 5m',
        precio_venta_pos: 22000,
      });

      useInventoryStore.setState({
        products: [prodA as any, prodB as any],
        stock: { 'Bodega Principal': { 'FER-A': 50, 'FER-B': 50 } },
      });

      const onToggleViewSpy = vi.fn();
      const onCheckoutSpy = vi.fn();
      const onOpenClientSpy = vi.fn();
      const emittedLog: Array<{ vendedorId: string; vendedorNombre: string; items: MultivendorCartItem[] }> = [];

      const Harness: React.FC = () => {
        const [selectedVendorId, setSelectedVendorId] = useState('user-josase-01');
        const [cartsBySeller, setCartsBySeller] = useState<Record<string, MultivendorCartItem[]>>({});
        const [showKanban, setShowKanban] = useState(false);

        const activeCart = cartsBySeller[selectedVendorId] || [];

        const handleAdd = (p: Product, qty = 1) => {
          setCartsBySeller((prev) => {
            const current = prev[selectedVendorId] || [];
            const idx = current.findIndex((i) => i.product.id === p.id);
            const next =
              idx >= 0
                ? current.map((i, k) =>
                    k === idx ? { ...i, cantidad: Number(i.cantidad) + qty } : i
                  )
                : [...current, { product: p, cantidad: qty }];
            return { ...prev, [selectedVendorId]: next };
          });
        };

        const handleEmitir = async () => {
          const seller = JOSASE_BASELINE_SELLERS.find((s) => s.id === selectedVendorId)!;
          if (activeCart.length === 0) return;
          emittedLog.push({
            vendedorId: seller.id,
            vendedorNombre: seller.nombre,
            items: activeCart,
          });
          await prefacturaService.emitirPrefactura({
            tenantId: 'tenant-03',
            vendedorId: seller.id,
            vendedorNombre: seller.nombre,
            vendedorCodigo: seller.id,
            terminalId: 'TERM-01',
            items: activeCart.map((it) => ({
              productoId: it.product.id,
              sku: it.product.sku,
              nombre: it.product.nombre,
              cantidad: Number(it.cantidad),
              precioLista: it.product.precio_venta_pos,
              precioFinal: it.product.precio_venta_pos,
              descuentoPct: 0,
            })),
          });
          setCartsBySeller((prev) => ({ ...prev, [selectedVendorId]: [] }));
          await useCashierKanbanStore.getState().cargarPreventas('tenant-03');
        };

        const subtotal = activeCart.reduce(
          (sum, it) => sum + Number(it.cantidad) * (it.product.precio_venta_pos || 0),
          0
        );

        return (
          <div>
            <button
              type="button"
              data-testid="switch-to-kanban-view"
              onClick={() => setShowKanban((v) => !v)}
            >
              Toggle Kanban
            </button>
            {showKanban ? (
              <CashierKanbanView tenantId="tenant-03" cajeroId="cajero-01" />
            ) : (
              <POSMultivendorView
                products={[prodA, prodB]}
                stockMap={{ 'FER-A': 50, 'FER-B': 50 }}
                cartItems={activeCart}
                onAddToCart={handleAdd}
                onUpdateQuantity={() => {}}
                onRemoveItem={() => {}}
                onClearCart={() =>
                  setCartsBySeller((prev) => ({ ...prev, [selectedVendorId]: [] }))
                }
                subtotal={subtotal}
                total={subtotal}
                onEmitirComanda={() => {
                  void handleEmitir();
                }}
                onCobrarCaja={onCheckoutSpy}
                selectedVendorId={selectedVendorId}
                onSelectVendor={setSelectedVendorId}
                vendedores={JOSASE_BASELINE_SELLERS}
                onOpenClientModal={onOpenClientSpy}
                onToggleModoCajero={onToggleViewSpy}
              />
            )}
          </div>
        );
      };

      render(<Harness />);

      // Estado inicial: Diego Díaz
      expect(screen.getByTestId('cart-active-vendor-label')).toHaveTextContent('Asesor: Diego Díaz');

      // Agregar Pulidora al carrito de Diego
      fireEvent.click(screen.getByTestId('product-card-FER-A'));
      expect(screen.getByTestId('pos-multivendor-cart')).toHaveTextContent('Pulidora Angular 4-1/2');

      // Abrir acordeón y cerrarlo con Escape NO debe limpiar el carrito ni disparar otros handlers
      fireEvent.click(screen.getByTestId('seller-accordion-trigger'));
      expect(screen.getByTestId('seller-accordion-panel')).toBeInTheDocument();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByTestId('seller-accordion-panel')).not.toBeInTheDocument();
      expect(screen.getByTestId('pos-multivendor-cart')).toHaveTextContent('Pulidora Angular 4-1/2');

      // Cambiar a Luis Banquez -> carrito vacío e inmediato "Asesor: Luis Banquez"
      fireEvent.click(screen.getByTestId('seller-accordion-trigger'));
      fireEvent.click(screen.getByTestId('btn-vendedor-user-josase-02'));
      expect(screen.getByTestId('cart-active-vendor-label')).toHaveTextContent('Asesor: Luis Banquez');
      expect(screen.getByTestId('pos-multivendor-cart')).not.toHaveTextContent('Pulidora Angular 4-1/2');

      // Agregar Cinta Métrica al carrito de Luis
      fireEvent.click(screen.getByTestId('product-card-FER-B'));
      expect(screen.getByTestId('pos-multivendor-cart')).toHaveTextContent('Cinta Métrica 5m');

      // Verificar no-regresión de atajos: F8, F4, Ctrl/Cmd+K, F9, F2 y F6
      const searchInput = screen.getByTestId('pos-light-product-search-input');
      searchInput.blur();
      fireEvent.keyDown(window, { key: 'F8' });
      expect(document.activeElement).toBe(searchInput);

      fireEvent.keyDown(window, { key: 'F4' });
      expect(screen.getByTestId('pos-discount-popover')).toBeInTheDocument();
      expect(screen.getByText(/Descuento de Comanda/i)).toBeInTheDocument();
      fireEvent.keyDown(window, { key: 'Escape' });

      fireEvent.keyDown(window, { key: 'k', metaKey: true });
      fireEvent.keyDown(window, { key: 'F9' });
      expect(onToggleViewSpy).toHaveBeenCalledTimes(2);

      fireEvent.keyDown(window, { key: 'F2' });
      expect(onCheckoutSpy).toHaveBeenCalledTimes(1);

      // F6 emite comanda como Luis Banquez (y NO abre el modal de cliente)
      await act(async () => {
        fireEvent.keyDown(window, { key: 'F6' });
      });
      expect(onOpenClientSpy).not.toHaveBeenCalled();

      await waitFor(() => {
        expect(emittedLog).toHaveLength(1);
      });
      expect(emittedLog[0].vendedorId).toBe('user-josase-02');
      expect(emittedLog[0].vendedorNombre).toBe('LUIS EDUARDO BANQUEZ MEJIA');

      // Volver a Diego confirma que su carrito siguió intacto en memoria
      fireEvent.click(screen.getByTestId('seller-accordion-trigger'));
      fireEvent.click(screen.getByTestId('btn-vendedor-user-josase-01'));
      expect(screen.getByTestId('cart-active-vendor-label')).toHaveTextContent('Asesor: Diego Díaz');
      expect(screen.getByTestId('pos-multivendor-cart')).toHaveTextContent('Pulidora Angular 4-1/2');

      // Verificar identificación del vendedor en Kanban Caja
      fireEvent.click(screen.getByTestId('switch-to-kanban-view'));
      await waitFor(() => {
        expect(screen.getByTestId('chip-asesor-user-josase-02')).toBeInTheDocument();
      });
      expect(screen.getByTestId('chip-asesor-user-josase-02')).toHaveTextContent(
        'LUIS EDUARDO BANQUEZ MEJIA'
      );
      const storedForTenant = prefacturaService.obtenerPrefacturasPorTenant('tenant-03');
      expect(storedForTenant.some((p) => p.vendedorId === 'user-josase-02')).toBe(true);
    });
  });

  describe('4. Badges Semáforo de Stock Disponible en Grilla y Tabla Densa', () => {
    it('renderiza badges verde (> min), ámbar (<= min) y rojo "Agotado" con botón deshabilitado en Grilla y Tabla Densa', () => {
      const pOk = makeProduct({ id: 'p-ok', sku: 'SKU-OK', nombre: 'Llave Mixta 12mm', buffer_seguridad: 5 });
      const pLow = makeProduct({ id: 'p-low', sku: 'SKU-LOW', nombre: 'Disco Corte Metal', buffer_seguridad: 5 });
      const pZero = makeProduct({ id: 'p-zero', sku: 'SKU-ZERO', nombre: 'Broca Concreto 3/8', buffer_seguridad: 5 });

      const onAdd = vi.fn();
      render(
        <POSMultivendorCatalog
          products={[pOk, pLow, pZero]}
          stockMap={{ 'SKU-OK': 50, 'SKU-LOW': 5, 'SKU-ZERO': 0 }}
          onAddToCart={onAdd}
          searchFilter=""
        />
      );

      // Vista Grilla
      expect(screen.getByTestId('badge-stock-ok-SKU-OK')).toHaveTextContent('50 und');
      expect(screen.getByTestId('badge-stock-low-SKU-LOW')).toHaveTextContent('5 und');
      expect(screen.getByTestId('badge-agotado-SKU-ZERO')).toHaveTextContent('Agotado');
      expect(screen.getByTestId('btn-add-product-SKU-ZERO')).toBeDisabled();

      fireEvent.click(screen.getByTestId('btn-add-product-SKU-ZERO'));
      expect(onAdd).not.toHaveBeenCalled();

      // Conmutar a Tabla Densa
      fireEvent.click(screen.getByTestId('btn-pos-view-table'));
      expect(screen.getByTestId('product-dense-table')).toBeInTheDocument();
      expect(screen.getByTestId('badge-stock-ok-SKU-OK')).toHaveTextContent('50 und');
      expect(screen.getByTestId('badge-stock-low-SKU-LOW')).toHaveTextContent('5 und');
      expect(screen.getByTestId('badge-agotado-SKU-ZERO')).toHaveTextContent('Agotado');
      expect(screen.getByTestId('btn-add-dense-SKU-ZERO')).toBeDisabled();
    });
  });
});
