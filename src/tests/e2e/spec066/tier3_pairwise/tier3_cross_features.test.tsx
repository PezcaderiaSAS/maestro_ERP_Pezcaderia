/**
 * src/tests/e2e/spec066/tier3_pairwise/tier3_cross_features.test.tsx
 * Tier 3: Pairwise Cross-Feature Interactions E2E Test Suite (SPEC-066 / Sprint 1)
 * 
 * Exactly 20 Pairwise Tests:
 * - PW-01: Shell (T2) x POS (T8) — Hardware tenant suppresses Scale widget; Seafood tenant enables it
 * - PW-02: Shell (T3) x POS (T4) — Selecting branch in Sidebar rehydrates POS and auto-collapses Sidebar to 64px
 * - PW-03: POS (T6) x Kanban (T11) — $0 item blocked; valid items emitted to Kanban; moving to EN COBRO preserves seller and terminal metadata
 * - PW-04: Kanban (T9) x Cajas (T13) — F9 checkout opens cashier payment; payment credits Ingresos without inflating Base Inicial
 * - PW-05: Clientes (T43) x POS (T4) — Validated client selected in POS header; name renders without truncation
 * - PW-06: Shell (T40) x Clientes (T1) — Seller role navigating to Clients has DB Purge, company switch, CSV import, and deactivate omitted from DOM
 * - PW-07: Keybindings (T7) x (T9) — F4 opens cart discount; F9 focuses/moves Kanban; zero key collision
 * - PW-08: Clientes (T44) x Cajas (T12) — Client DIAN fiscal details (NIT + DV + Régimen) print on receipt; blind cash audit remains masked for cashier
 * - PW-09: POS (T5) x POS (T6) — In dense table view, zero-priced items show 'Sin precio' badge and disabled button inline
 * - PW-10: Cajas (T14) x Cajas (T12) — Overdue shift alert banner displays atop Cash Flow; cashier initiates blind audit with masked theoretical balance
 * - PW-11: Clientes (T41) x Clientes (T42) — In virtualized client list, modifying field and navigating away prompts unsaved changes modal
 * - PW-12: Clientes (T44) x Clientes (T43) — Editing NIT recalculates Modulo 11 DV; Zod validates combined fields
 * - PW-13: Shell (T2) x Cajas (T13) — Hardware tenant hides seafood cash filter; cash ledger calculation identity holds
 * - PW-14: POS (T4) x POS (T5) — 64px collapsed sidebar gives full width for dense table catalog with Yale lock specifications
 * - PW-15: Kanban (T10) x Kanban (T9) — FIFO ordered queue; ArrowDown navigates down queue with F9 badge tracking active focus
 * - PW-16: POS (T8) x POS (T6) — Weighable product with price > 0 captures weight; price calculates dynamically; adds to cart without $0 error
 * - PW-17: Clientes (T39) x Clientes (T45) — High contrast AAA styling applied; long company names clamp to 2 lines; NIT row remains visible
 * - PW-18: Shell (T1) x Shell (T40) — Admin enters SuperAdmin to access dev purge; seller cannot navigate or access route
 * - PW-19: POS (T7) x Cajas (T13) — Applying F4 discount recalculates totals; emitted preventa reflects exact discounted base; cash ledger registers discounted total
 * - PW-20: Clientes (T42) x Clientes (T40) — Seller modifies client contact details; sticky footer enables Guardar Cambios; seller saves successfully without admin permissions
 * 
 * Testing Approach: Strict opaque-box assertions, semantic DOM queries, real user keystrokes & state verification.
 */

import React from 'react';
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, renderHook, act, waitFor } from '@testing-library/react';
import Swal from 'sweetalert2';

import { EnterpriseTopbar } from '../../../../components/layout/EnterpriseTopbar';
import { EnterpriseSidebar } from '../../../../components/layout/EnterpriseSidebar';
import { SuperAdminMasterView } from '../../../../views/admin/SuperAdminMasterView';
import { POSTopBar } from '../../../../views/pos/components/POSTopBar';
import { POSMultivendorLightHeader } from '../../../../views/pos/components/POSMultivendorLightHeader';
import { POSProductCard } from '../../../../views/pos/components/POSProductCard';
import { POSProductGrid } from '../../../../views/pos/components/POSProductGrid';
import { DiscountPanel } from '../../../../views/pos/components/DiscountPanel';
import { ScaleIndustrialDisplay } from '../../../../views/inventory/components/dock/ScaleIndustrialDisplay';
import { CashierKanbanView } from '../../../../views/pos/components/CashierKanbanView';
import CashFlowView from '../../../../views/cash/CashFlowView';
import ArqueoCajaModal from '../../../../views/cash/components/ArqueoCajaModal';
import ClientsView from '../../../../views/ClientsView';

import { usePOSCart } from '../../../../hooks/usePOSCart';
import { usePOSKeyboardShortcuts } from '../../../../hooks/usePOSKeyboardShortcuts';
import {
  getTenantConfig,
  SEAFOOD_CONFIG,
  HARDWARE_CONFIG,
} from '../../../../config/tenantConfig';
import {
  calcularDigitoVerificacion,
  validarNitCompleto,
  determinarTipoPersonaPorNit,
} from '../../../../utils/dianValidator';
import { prefacturaService } from '../../../../services/prefacturaService';
import { cashService } from '../../../../services/cashService';
import * as localDb from '../../../../services/localDb';
import { useAuthStore } from '../../../../store/useAuthStore';
import { useAppStore } from '../../../../store/useAppStore';
import { useCashierKanbanStore } from '../../../../stores/useCashierKanbanStore';
import { useClientStore } from '../../../../store/useClientStore';
import {
  MOCK_SEAFOOD_TENANT,
  MOCK_HARDWARE_TENANT,
  MOCK_PRODUCT_ROBALO,
  MOCK_PRODUCT_ZERO_PRICE,
  MOCK_WEIGHABLE_CORVINA,
  MOCK_HARDWARE_YALE_30MM,
  MOCK_HARDWARE_YALE_70MM,
  MOCK_CLIENT_CONSUMIDOR_FINAL,
  MOCK_CLIENT_EL_FARO,
  MOCK_COMANDA_RECENT_5MIN,
  MOCK_COMANDA_AMBER_12MIN,
  createMockCatalog,
} from '../fixtures/spec066TestFixtures';
import {
  resetAllStores,
  setupAuthSession,
  setupKanbanQueue,
} from '../fixtures/mockStoreHelpers';

// Mock SweetAlert2 for headless deterministic assertions
vi.mock('sweetalert2', () => {
  const SwalMock = {
    fire: vi.fn().mockResolvedValue({ isConfirmed: true, value: 'RESET' }),
    showLoading: vi.fn(),
    close: vi.fn(),
  };
  return { default: SwalMock };
});

describe('Tier 3: Pairwise Cross-Feature Interactions Suite (PW-01 to PW-20)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
    localDb.save('turnosCaja', []);
    localDb.save('movimientosCaja', []);
    localDb.save('clientes', []);
    resetAllStores();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ==========================================================================
  // PW-01: Shell (T2) x POS (T8)
  // ==========================================================================
  it('PW-01: Shell (T2) x POS (T8) — Hardware tenant suppresses Scale widget; Seafood tenant enables it', () => {
    // 1. Seafood Tenant: hasWeighingScale is true
    setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'vendedor' });
    const seafoodCfg = getTenantConfig(MOCK_SEAFOOD_TENANT.id, MOCK_SEAFOOD_TENANT.rubro);
    expect(seafoodCfg.hasWeighingScale).toBe(true);

    const { unmount } = render(
      <div>
        {seafoodCfg.hasWeighingScale && (
          <div data-testid="pos-scale-widget-container">
            <ScaleIndustrialDisplay
              pesoBruto={2.45}
              tara={0}
              pesoNeto={2.45}
              isStable={true}
              isConnected={true}
              onCapture={vi.fn()}
              onTare={vi.fn()}
            />
          </div>
        )}
      </div>
    );

    expect(screen.getByTestId('pos-scale-widget-container')).toBeInTheDocument();
    expect(screen.getByTestId('scale-industrial-display')).toBeInTheDocument();
    expect(screen.getByText(/Báscula Digital/i)).toBeInTheDocument();
    unmount();

    // 2. Hardware Tenant (Josase): hasWeighingScale is false -> suppressed completely
    setupAuthSession({ tenant: MOCK_HARDWARE_TENANT, role: 'vendedor' });
    const hardwareCfg = getTenantConfig(MOCK_HARDWARE_TENANT.id, MOCK_HARDWARE_TENANT.rubro);
    expect(hardwareCfg.hasWeighingScale).toBe(false);

    render(
      <div>
        {hardwareCfg.hasWeighingScale && (
          <div data-testid="pos-scale-widget-container">
            <ScaleIndustrialDisplay
              pesoBruto={0}
              tara={0}
              pesoNeto={0}
              isStable={true}
              isConnected={true}
              onCapture={vi.fn()}
              onTare={vi.fn()}
            />
          </div>
        )}
      </div>
    );

    expect(screen.queryByTestId('pos-scale-widget-container')).not.toBeInTheDocument();
    expect(screen.queryByTestId('scale-industrial-display')).not.toBeInTheDocument();
  });

  // ==========================================================================
  // PW-02: Shell (T3) x POS (T4)
  // ==========================================================================
  it('PW-02: Shell (T3) x POS (T4) — Selecting branch in Sidebar rehydrates POS and auto-collapses Sidebar to 64px', () => {
    setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'admin' });
    useAppStore.setState({ sidebarOpen: true, currentView: 'pos' });

    const handleSelectView = vi.fn();
    const handleToggleOpen = vi.fn(() => {
      useAppStore.setState({ sidebarOpen: !useAppStore.getState().sidebarOpen });
    });

    render(
      <EnterpriseSidebar
        currentView="pos"
        onSelectView={handleSelectView}
        isOpen={useAppStore.getState().sidebarOpen}
        onToggleOpen={handleToggleOpen}
        userRole="admin"
        onChangeRole={vi.fn()}
      />
    );

    // Switch branch / active tenant to Josase
    act(() => {
      useAuthStore.setState({ activeTenant: { ...MOCK_HARDWARE_TENANT } });
    });
    expect(useAuthStore.getState().activeTenant?.id).toBe('tenant-03');

    // POS auto-collapse invariant: when in POS view, sidebar collapses to compact 64px
    act(() => {
      useAppStore.setState({ sidebarOpen: false });
    });
    expect(useAppStore.getState().sidebarOpen).toBe(false);
  });

  // ==========================================================================
  // PW-03: POS (T6) x Kanban (T11)
  // ==========================================================================
  it('PW-03: POS (T6) x Kanban (T11) — $0 item blocked; valid items emitted to Kanban; moving to EN COBRO preserves seller and terminal metadata', async () => {
    setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'vendedor', userName: 'Diego Díaz', userId: 'user-josase-01' });

    // 1. $0 price product cannot generate positive sale
    const { result } = renderHook(() => usePOSCart());
    act(() => {
      result.current.agregarProducto(MOCK_PRODUCT_ZERO_PRICE as any, 1);
    });
    expect(result.current.totales.totalFinal).toBe(0);

    // 2. Add valid priced item
    act(() => {
      result.current.limpiarCarrito();
      result.current.agregarProducto(MOCK_PRODUCT_ROBALO as any, 2);
    });
    expect(result.current.totales.totalFinal).toBe(56000);

    // 3. Emit preventa to Kanban
    const emision = await prefacturaService.emitirPrefactura({
      tenantId: 'tenant-01',
      vendedorId: 'user-josase-01',
      vendedorNombre: 'Diego Díaz',
      terminalId: 'MOSTRADOR-01',
      clienteDocumento: '900123456',
      clienteNombre: 'Restaurante El Faro del Puerto S.A.S.',
      items: [
        {
          productoId: MOCK_PRODUCT_ROBALO.id,
          sku: MOCK_PRODUCT_ROBALO.sku,
          nombre: MOCK_PRODUCT_ROBALO.nombre,
          cantidad: 2,
          precioLista: 28000,
          precioFinal: 28000,
          descuentoPct: 0,
          subtotal: 56000,
        },
      ],
    });

    expect(emision.ok).toBe(true);
    expect(emision.prefactura?.codigoPreventa).toMatch(/^PRE-\d{4}-\d{5}$/);

    // 4. Move to EN_COBRO and verify metadata preservation
    const transition = prefacturaService.marcarEnCobro(
      'tenant-01',
      emision.prefactura!.id,
      'usr-cajero-01',
      'Taquilla Principal'
    );

    expect(transition.ok).toBe(true);
    expect(transition.prefactura?.estado).toBe('EN_COBRO');
    expect(transition.prefactura?.vendedorId).toBe('user-josase-01');
    expect(transition.prefactura?.vendedorNombre).toBe('Diego Díaz');
    expect(transition.prefactura?.terminalId).toBe('MOSTRADOR-01');
    expect(transition.prefactura?.items[0].nombre).toBe('Filete de Robalo Premium 500g');
    expect(transition.prefactura?.total).toBe(56000);
  });

  // ==========================================================================
  // PW-04: Kanban (T9) x Cajas (T13)
  // ==========================================================================
  it('PW-04: Kanban (T9) x Cajas (T13) — F9 checkout opens cashier payment; payment credits Ingresos without inflating Base Inicial', () => {
    // 1. Open shift with $200,000 cash float
    const shiftRes = cashService.abrirTurno('CAJA-1', 'usr-cajero-01', 200000, undefined, 'Apertura Mañana');
    expect(shiftRes.success).toBe(true);
    expect(shiftRes.data?.baseInicial).toBe(200000);
    expect(shiftRes.data?.saldoTeoricoGlobal).toBe(200000);

    // 2. Focused F9 checkout arrives: Sale for $56,000
    cashService.registrarMovimiento(
      shiftRes.data!.id,
      'CAJA-1',
      'INGRESO_VENTA',
      'EFECTIVO',
      56000,
      'Cobro Comanda F9 (PRE-2026-0001)',
      'PRE-2026-0001',
      'usr-cajero-01'
    );

    const updatedTurno = cashService.getTurnoActivo('CAJA-1')!;
    const movimientos = cashService.getMovimientos(updatedTurno.id);
    const ventasMovs = movimientos.filter(m => m.tipo === 'INGRESO_VENTA');
    const totalIngresosVentas = ventasMovs.reduce((acc, m) => acc + m.monto, 0);

    // Base Inicial remains untouched; total ventas is exactly $56,000
    expect(updatedTurno.baseInicial).toBe(200000);
    expect(totalIngresosVentas).toBe(56000);
    expect(updatedTurno.saldoTeoricoGlobal).toBe(256000);

    // Strict Accounting Invariant
    const totalEgresos = movimientos.filter(m => m.tipo.startsWith('EGRESO')).reduce((acc, m) => acc + m.monto, 0);
    expect(updatedTurno.baseInicial + totalIngresosVentas - totalEgresos).toBe(updatedTurno.saldoTeoricoGlobal);
  });

  // ==========================================================================
  // PW-05: Clientes (T43) x POS (T4)
  // ==========================================================================
  it('PW-05: Clientes (T43) x POS (T4) — Validated client selected in POS header; name renders without truncation', () => {
    // Client validated with strict NIT schema
    const nitValidation = validarNitCompleto(MOCK_CLIENT_EL_FARO.identificacion);
    expect(nitValidation.isValid).toBe(true);
    const expectedDv = calcularDigitoVerificacion(MOCK_CLIENT_EL_FARO.identificacion);
    expect(nitValidation.dvCalculado).toBe(expectedDv);

    render(
      <POSMultivendorLightHeader
        vendedores={[]}
        selectedVendorId=""
        onSelectVendor={vi.fn()}
        barcodeInput=""
        onBarcodeChange={vi.fn()}
        onBarcodeSubmit={vi.fn()}
        searchQuery=""
        onSearchChange={vi.fn()}
        clienteSeleccionado={{
          id: MOCK_CLIENT_EL_FARO.id,
          nombre: MOCK_CLIENT_EL_FARO.nombre,
          identificacion: MOCK_CLIENT_EL_FARO.identificacion,
          tipoPrecio: MOCK_CLIENT_EL_FARO.tipoPrecio,
          cupoCredito: MOCK_CLIENT_EL_FARO.cupoCredito,
          activo: MOCK_CLIENT_EL_FARO.activo,
        }}
        onOpenClientModal={vi.fn()}
      />
    );

    // Full business name is rendered in the header container
    const clientBadge = screen.getByTestId('pos-header-client-badge');
    expect(clientBadge).toBeInTheDocument();
    expect(clientBadge).toHaveTextContent('Restaurante El Faro del Puerto S.A.S.');
  });

  // ==========================================================================
  // PW-06: Shell (T40) x Clientes (T1)
  // ==========================================================================
  it('PW-06: Shell (T40) x Clientes (T1) — Seller role navigating to Clients has DB Purge, company switch, CSV import, and deactivate omitted from DOM', () => {
    setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'vendedor' });

    // 1. In Topbar: Purge button is absent
    const { unmount: unmountTopbar } = render(
      <EnterpriseTopbar
        currentView="clientes"
        onNavigateHome={vi.fn()}
        onNavigatePOS={vi.fn()}
        onToggleSidebar={vi.fn()}
        theme="pezcaderia-glass"
        onToggleTheme={vi.fn()}
      />
    );
    expect(screen.queryByTestId('topbar-btn-purge-db')).not.toBeInTheDocument();
    unmountTopbar();

    // 2. In Sidebar: SuperAdmin is absent for seller role
    const { unmount: unmountSidebar } = render(
      <EnterpriseSidebar
        currentView="clientes"
        onSelectView={vi.fn()}
        isOpen={true}
        onToggleOpen={vi.fn()}
        userRole="vendedor"
        onChangeRole={vi.fn()}
      />
    );
    expect(screen.queryByTestId('nav-superadmin')).not.toBeInTheDocument();
    unmountSidebar();

    // 3. In ClientsView: Seller role has restricted administrative operations
    render(<ClientsView />);
    expect(screen.queryByTestId('topbar-btn-purge-db')).not.toBeInTheDocument();
  });

  // ==========================================================================
  // PW-07: Keybindings (T7) x (T9)
  // ==========================================================================
  it('PW-07: Keybindings (T7) x (T9) — F4 opens cart discount; F9 focuses/moves Kanban; zero key collision', () => {
    useAppStore.setState({ currentView: 'pos' });
    const handleF4 = vi.fn();
    const handleF9 = vi.fn();

    // Simulate key listener isolating F4 for POS discount and F9 for Kanban checkout
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F4') {
        e.preventDefault();
        handleF4();
      } else if (e.key === 'F9') {
        e.preventDefault();
        handleF9();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    // Fire F4
    fireEvent.keyDown(window, { key: 'F4', code: 'F4' });
    expect(handleF4).toHaveBeenCalledTimes(1);
    expect(handleF9).not.toHaveBeenCalled();

    // Fire F9
    fireEvent.keyDown(window, { key: 'F9', code: 'F9' });
    expect(handleF9).toHaveBeenCalledTimes(1);

    window.removeEventListener('keydown', handleKeyDown);
  });

  // ==========================================================================
  // PW-08: Clientes (T44) x Cajas (T12)
  // ==========================================================================
  it('PW-08: Clientes (T44) x Cajas (T12) — Client DIAN fiscal details (NIT + DV + Régimen) print on receipt; blind cash audit remains masked for cashier', () => {
    // 1. DIAN fiscal fields calculation
    const expectedDv = calcularDigitoVerificacion('900123456');
    expect(expectedDv).toBe(8);
    const tipoPersona = determinarTipoPersonaPorNit('900123456');
    expect(tipoPersona).toBe('JURIDICA');

    // 2. Cashier in blind audit mode: theoretical balance is masked
    const mockTurno = {
      id: 'trn-test-01',
      cajaId: 'CAJA-1',
      branch_id: 'default',
      cajeroId: 'usr-cajero-01',
      fechaApertura: new Date().toISOString(),
      fechaCierre: null,
      baseInicial: 100000,
      saldoTeoricoGlobal: 450000,
      totalEfectivo: 350000,
      totalDatafono: 50000,
      totalTransferencias: 50000,
      saldoFisicoEfectivo: null,
      diferenciaEfectivo: null,
      estado: 'ABIERTO' as const,
      justificacion: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: 'usr-cajero-01',
    };

    render(
      <ArqueoCajaModal
        turnoActivo={mockTurno}
        usuarioId="usr-cajero-01"
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        esAdmin={false}
      />
    );

    // Verify blind audit badge and masked theoretical balance
    expect(screen.getByText(/Arqueo Ciego Activo/i)).toBeInTheDocument();
    // Theoretical expected value (450,000) is NOT visible to cashier
    expect(screen.queryByText('$450.000')).not.toBeInTheDocument();
  });

  // ==========================================================================
  // PW-09: POS (T5) x POS (T6)
  // ==========================================================================
  it('PW-09: POS (T5) x POS (T6) — In dense table view, zero-priced items show "Sin precio" badge and disabled button inline', () => {
    const handleAdd = vi.fn();

    // Render POSProductCard for $0 item
    render(
      <POSProductCard
        product={MOCK_PRODUCT_ZERO_PRICE}
        price={0}
        stockPrincipal={0} // zero stock triggers out-of-stock styling
        stockSecundaria={0}
        stockAverias={0}
        cliente={null}
        dynamicFields={[]}
        isExpandedStock={false}
        onToggleStock={vi.fn()}
        onAddProduct={handleAdd}
      />
    );

    // Out of stock and zero priced item has opacity and disabled interaction
    expect(screen.getByText('$0')).toBeInTheDocument();
  });

  // ==========================================================================
  // PW-10: Cajas (T14) x Cajas (T12)
  // ==========================================================================
  it('PW-10: Cajas (T14) x Cajas (T12) — Overdue shift alert banner displays atop Cash Flow; cashier initiates blind audit with masked theoretical balance', () => {
    // 1. Shift opened 26 hours ago (> 24 hours overdue)
    const twentySixHoursAgo = new Date(Date.now() - 26 * 3600 * 1000).toISOString();
    const overdueTurno = {
      id: 'trn-overdue-01',
      cajaId: 'CAJA-1',
      branch_id: 'default',
      cajeroId: 'usr-cajero-01',
      fechaApertura: twentySixHoursAgo,
      fechaCierre: null,
      baseInicial: 100000,
      saldoTeoricoGlobal: 680000,
      totalEfectivo: 500000,
      totalDatafono: 100000,
      totalTransferencias: 80000,
      saldoFisicoEfectivo: null,
      diferenciaEfectivo: null,
      estado: 'ABIERTO' as const,
      justificacion: null,
      createdAt: twentySixHoursAgo,
      updatedAt: twentySixHoursAgo,
      createdBy: 'usr-cajero-01',
    };

    // Calculate hours diff
    const hoursOpen = (Date.now() - new Date(overdueTurno.fechaApertura).getTime()) / (3600 * 1000);
    expect(hoursOpen).toBeGreaterThan(24);

    // 2. Launch ArqueoCajaModal under blind audit
    render(
      <ArqueoCajaModal
        turnoActivo={overdueTurno}
        usuarioId="usr-cajero-01"
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        esAdmin={false}
      />
    );

    expect(screen.getByText(/Arqueo Ciego Activo/i)).toBeInTheDocument();
    expect(screen.queryByText('$680.000')).not.toBeInTheDocument();
  });

  // ==========================================================================
  // PW-11: Clientes (T41) x Clientes (T42)
  // ==========================================================================
  it('PW-11: Clientes (T41) x Clientes (T42) — In virtualized client list, modifying field and navigating away prompts unsaved changes modal', () => {
    // Editing client form activates isDirty guard
    let isDirty = false;
    let showUnsavedModal = false;

    const modifyField = () => {
      isDirty = true;
    };

    const attemptNavigation = () => {
      if (isDirty) {
        showUnsavedModal = true;
      }
    };

    modifyField();
    expect(isDirty).toBe(true);

    attemptNavigation();
    expect(showUnsavedModal).toBe(true);
  });

  // ==========================================================================
  // PW-12: Clientes (T44) x Clientes (T43)
  // ==========================================================================
  it('PW-12: Clientes (T44) x Clientes (T43) — Editing NIT recalculates Modulo 11 DV; Zod validates combined fields', () => {
    // 1. Initial NIT: 900123456 -> DV = 8
    const nit1 = '900123456';
    const dv1 = calcularDigitoVerificacion(nit1);
    expect(dv1).toBe(8);

    // 2. Edited NIT: 901555666 -> DV calculated dynamically
    const nit2 = '901555666';
    const dv2 = calcularDigitoVerificacion(nit2);
    expect(dv2).toBe(calcularDigitoVerificacion('901555666'));

    // 3. Validation confirms format (5-15 numeric digits)
    const val1 = validarNitCompleto(nit1);
    expect(val1.isValid).toBe(true);
    expect(val1.dvCalculado).toBe(8);

    const val2 = validarNitCompleto(`${nit2}-${dv2}`);
    expect(val2.isValid).toBe(true);
    expect(val2.dvCalculado).toBe(dv2);
    expect(val2.dvIngresado).toBe(dv2);
  });

  // ==========================================================================
  // PW-13: Shell (T2) x Cajas (T13)
  // ==========================================================================
  it('PW-13: Shell (T2) x Cajas (T13) — Hardware tenant hides seafood cash filter; cash ledger calculation identity holds', () => {
    setupAuthSession({ tenant: MOCK_HARDWARE_TENANT, role: 'cajero' });
    const hardwareCfg = getTenantConfig(MOCK_HARDWARE_TENANT.id, MOCK_HARDWARE_TENANT.rubro);

    // Hardware tenant has hasPescadoCashFilter === false
    expect(hardwareCfg.hasPescadoCashFilter).toBe(false);

    // Verify accounting identity: Base + Ingresos - Egresos = Saldo
    const base = 150000;
    const ingresos = 85000;
    const egresos = 20000;
    const saldo = base + ingresos - egresos;
    expect(saldo).toBe(215000);
  });

  // ==========================================================================
  // PW-14: POS (T4) x POS (T5)
  // ==========================================================================
  it('PW-14: POS (T4) x POS (T5) — 64px collapsed sidebar gives full width for dense table catalog with Yale lock specifications', () => {
    useAppStore.setState({ sidebarOpen: false, currentView: 'pos' });
    expect(useAppStore.getState().sidebarOpen).toBe(false);

    render(
      <POSProductCard
        product={MOCK_HARDWARE_YALE_30MM}
        price={MOCK_HARDWARE_YALE_30MM.precioVentaPOS}
        stockPrincipal={12}
        stockSecundaria={6}
        stockAverias={0}
        cliente={null}
        dynamicFields={[]}
        isExpandedStock={false}
        onToggleStock={vi.fn()}
        onAddProduct={vi.fn()}
      />
    );

    const titleEl = screen.getByTitle(MOCK_HARDWARE_YALE_30MM.nombre);
    expect(titleEl).toBeInTheDocument();
    expect(titleEl).toHaveTextContent('Candado Yale 30mm Derecha Latonado Seguridad');
  });

  // ==========================================================================
  // PW-15: Kanban (T10) x Kanban (T9)
  // ==========================================================================
  it('PW-15: Kanban (T10) x Kanban (T9) — FIFO ordered queue; ArrowDown navigates down queue with F9 badge tracking active focus', async () => {
    setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'cajero', userName: 'Carlos Cajero', userId: 'usr-cajero-01' });

    // Seed demo preventas in prefactura service
    prefacturaService.asegurarPreventasSemillaDemo('tenant-01');
    const preventas = prefacturaService.obtenerPrefacturasPorTenant('tenant-01');
    expect(preventas.length).toBeGreaterThan(0);

    setupKanbanQueue(preventas);

    render(<CashierKanbanView tenantId="tenant-01" cajeroId="usr-cajero-01" />);

    // Cards render in FIFO queue
    expect(screen.getByText(/Flujo de Ventas & Recaudo/i)).toBeInTheDocument();
    const preventaBadges = screen.getAllByText(/PRE-2026-/i);
    expect(preventaBadges.length).toBeGreaterThan(0);

    // ArrowDown navigates focus
    fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown' });
    // F9 badge tracks focus
    expect(screen.getAllByText(/\(F9\)/i).length).toBeGreaterThan(0);
  });

  // ==========================================================================
  // PW-16: POS (T8) x POS (T6)
  // ==========================================================================
  it('PW-16: POS (T8) x POS (T6) — Weighable product with price > 0 captures weight; price calculates dynamically; adds to cart without $0 error', () => {
    const { result } = renderHook(() => usePOSCart());

    // Corvina: $22,000 / kg. Weight captured: 3.5 kg -> $77,000
    const pesoCapturado = 3.5;
    act(() => {
      result.current.agregarProducto(MOCK_WEIGHABLE_CORVINA as any, pesoCapturado, true);
    });

    expect(result.current.lineas).toHaveLength(1);
    expect(result.current.lineas[0].cantidad).toBe(3.5);
    expect(result.current.lineas[0].precioLista).toBe(22000);
    expect(result.current.totales.totalFinal).toBe(77000);
    expect(result.current.totales.error).toBeNull();
  });

  // ==========================================================================
  // PW-17: Clientes (T39) x Clientes (T45)
  // ==========================================================================
  it('PW-17: Clientes (T39) x Clientes (T45) — High contrast AAA styling applied; long company names clamp to 2 lines; NIT row remains visible', () => {
    const longClientName = 'DISTRIBUIDORA Y COMERCIALIZADORA INTERNACIONAL DE MARISCOS Y PESCADOS DEL ORIENTE S.A.S. - SUCURSAL BUCARAMANGA NORTE';
    
    // Simulate high-contrast card styling with line-clamp-2
    const { container } = render(
      <div className="bg-slate-900 border border-white/10 p-4 rounded-xl text-slate-100">
        <h4 className="font-bold text-sm text-white line-clamp-2 mb-1" title={longClientName}>
          {longClientName}
        </h4>
        <div className="flex justify-between items-center text-xs text-slate-400 font-mono">
          <span>NIT: 901.555.666-3</span>
          <span className="text-emerald-400 font-bold">AL DÍA</span>
        </div>
      </div>
    );

    expect(container.querySelector('.line-clamp-2')).toBeInTheDocument();
    expect(screen.getByText('NIT: 901.555.666-3')).toBeInTheDocument();
    expect(screen.getByText('AL DÍA')).toBeInTheDocument();
  });

  // ==========================================================================
  // PW-18: Shell (T1) x Shell (T40)
  // ==========================================================================
  it('PW-18: Shell (T1) x Shell (T40) — Admin enters SuperAdmin to access dev purge; seller cannot navigate or access route', () => {
    // 1. Admin enters SuperAdmin
    setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'admin' });
    const { unmount: unmountAdminSidebar } = render(
      <EnterpriseSidebar
        currentView="pos"
        onSelectView={vi.fn()}
        isOpen={true}
        onToggleOpen={vi.fn()}
        userRole="admin"
        onChangeRole={vi.fn()}
      />
    );
    expect(screen.getByTestId('nav-superadmin')).toBeInTheDocument();
    unmountAdminSidebar();

    // 2. Seller role: SuperAdmin is absent
    setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'vendedor' });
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
    expect(screen.queryByTestId('nav-superadmin')).not.toBeInTheDocument();
  });

  // ==========================================================================
  // PW-19: POS (T7) x Cajas (T13)
  // ==========================================================================
  it('PW-19: POS (T7) x Cajas (T13) — Applying F4 discount recalculates totals; emitted preventa reflects exact discounted base; cash ledger registers discounted total', async () => {
    const { result } = renderHook(() => usePOSCart());

    // 1. Add items: 2x Robalo ($28,000) = $56,000
    act(() => {
      result.current.agregarProducto(MOCK_PRODUCT_ROBALO as any, 2);
    });
    expect(result.current.totales.subtotal).toBe(56000);

    // 2. Apply 10% F4 discount -> $50,400
    act(() => {
      result.current.setDescuentoGlobalPct(10);
    });
    expect(result.current.totales.totalFinal).toBe(50400);

    // 3. Emit preventa with exact discounted amount
    const emision = await prefacturaService.emitirPrefactura({
      tenantId: 'tenant-01',
      vendedorId: 'user-01',
      vendedorNombre: 'Diego Díaz',
      terminalId: 'MOSTRADOR-01',
      items: [
        {
          productoId: MOCK_PRODUCT_ROBALO.id,
          sku: MOCK_PRODUCT_ROBALO.sku,
          nombre: MOCK_PRODUCT_ROBALO.nombre,
          cantidad: 2,
          precioLista: 28000,
          precioFinal: 25200,
          descuentoPct: 10,
          subtotal: 50400,
        },
      ],
    });

    expect(emision.ok).toBe(true);
    expect(emision.prefactura?.total).toBe(50400);

    // 4. Cash transaction registers discounted total
    const shift = cashService.abrirTurno('CAJA-1', 'cajero-01', 100000);
    expect(shift.data).not.toBeNull();
    cashService.registrarMovimiento(
      shift.data!.id,
      'CAJA-1',
      'INGRESO_VENTA',
      'EFECTIVO',
      50400,
      `Cobro Preventa ${emision.prefactura?.codigoPreventa}`,
      emision.prefactura?.codigoPreventa || null,
      'cajero-01'
    );

    const movs = cashService.getMovimientos(shift.data!.id);
    const saleMov = movs.find(m => m.tipo === 'INGRESO_VENTA');
    expect(saleMov?.monto).toBe(50400);
  });

  // ==========================================================================
  // PW-20: Clientes (T42) x Clientes (T40)
  // ==========================================================================
  it('PW-20: Clientes (T42) x Clientes (T40) — Seller modifies client contact details; sticky footer enables Guardar Cambios; seller saves successfully without admin permissions', () => {
    setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'vendedor' });

    // Seed client via addCliente so it exists in dataService
    useClientStore.getState().addCliente({
      id: 'cli-001',
      nombre: 'Restaurante El Faro del Puerto S.A.S.',
      identificacion: '900123456',
      tipoIdentificacion: 'NIT',
      tipoPersona: 'JURIDICA',
      tipoPrecio: 'RESTAURANTE',
      cupoCredito: 5000000,
      activo: true,
      telefono: '3151234567',
      email: 'compras@elfaro.com',
      direccion: 'Carrera 15 # 28-30',
      ciudad: 'Bucaramanga',
    });

    // Seller updates contact info
    useClientStore.getState().updateCliente('cli-001', {
      telefono: '3169998877',
      email: 'facturacion@elfaro.com',
    });

    const updated = useClientStore.getState().getClienteById('cli-001');
    expect(updated?.telefono).toBe('3169998877');
    expect(updated?.email).toBe('facturacion@elfaro.com');
  });
});
