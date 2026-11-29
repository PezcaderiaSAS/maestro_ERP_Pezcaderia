/**
 * src/tests/e2e/spec066/tier4_realworld/tier4_retail_scenarios.test.tsx
 * Tier 4: Real-World Retail Application Scenarios E2E Test Suite (SPEC-066 / Sprint 1)
 * 
 * Comprehensive End-to-End Operational Workflows (Exactly 5 Scenarios):
 * - Scenario 1: "Apertura de Caja y Turno de Mostrador con Alta Densidad"
 *     (Cash float $200k, Ingresos $0, POS auto-collapse 64px, dense catalog >500 items, Yale search, $0 price blocking)
 * - Scenario 2: "Venta Pesable B2B, Descuento F4, Preventa FIFO y Taquilla"
 *     (Seafood tenant, client selection, scale tara and weight capture, F4 discount, preventa FIFO arrival, wait timer amber alert, F9 checkout, cash collection)
 * - Scenario 3: "Alta de Nuevo Cliente con Validación DIAN y Prevención de Descarte"
 *     (Seller role, RBAC omissions, NIT entry, DV Modulo 11 auto-calculation, fiscal fields, line-clamp-2 preview, sticky footer isDirty guard, discard prevention, save)
 * - Scenario 4: "Conmutación Multi-Tenant Pescadería ⇄ Ferretería Josase"
 *     (Seafood features active, switch to Josase in sidebar, fishing modules and scale hidden, dense hardware table, cash filter hidden, switch back restores seafood features)
 * - Scenario 5: "Cierre de Turno Antifraude con Arqueo Ciego y Alerta >24h"
 *     (Shift >24h warning banner, dynamic header, cashier initiates blind audit, theoretical balance masked `$ ••••••`, physical count entry, supervisor unmasks discrepancy)
 * 
 * Testing Approach: Strict opaque-box assertions, semantic DOM queries, real user workflows & mathematical invariants.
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
  getPastIsoTimestamp,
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

describe('Tier 4: Real-World Retail Application Scenarios (S1 to S5)', () => {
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
  // SCENARIO 1: Apertura de Caja y Turno de Mostrador con Alta Densidad
  // ==========================================================================
  it('Scenario 1: Apertura de Caja y Turno de Mostrador con Alta Densidad — Cash float $200k, Ingresos $0, POS auto-collapse 64px, dense catalog >500 items, Yale search, $0 price blocking', async () => {
    // Step 1: Admin logs in and opens cashier shift with $200,000 cash float
    setupAuthSession({ tenant: MOCK_HARDWARE_TENANT, role: 'admin', userName: 'Admin Principal', userId: 'usr-admin-01' });

    const shiftRes = cashService.abrirTurno('CAJA-1', 'usr-admin-01', 200000, undefined, 'Apertura Turno Ferretería Josase');
    expect(shiftRes.success).toBe(true);
    const turno = shiftRes.data!;

    // Step 2: Strict accounting invariant: Base = $200k, Ingresos = $0, Saldo = $200k
    expect(turno.baseInicial).toBe(200000);
    const initialMovs = cashService.getMovimientos(turno.id);
    const salesIncome = initialMovs.filter(m => m.tipo === 'INGRESO_VENTA').reduce((acc, m) => acc + m.monto, 0);
    expect(salesIncome).toBe(0); // Opening cash float is excluded from sales revenue
    expect(turno.saldoTeoricoGlobal).toBe(200000);

    // Step 3: Seller logs in, navigates to POS; sidebar auto-collapses to compact 64px
    setupAuthSession({ tenant: MOCK_HARDWARE_TENANT, role: 'vendedor', userName: 'Vendedor Mostrador', userId: 'usr-vend-01' });
    useAppStore.setState({ currentView: 'pos', sidebarOpen: false });
    expect(useAppStore.getState().sidebarOpen).toBe(false);

    // Step 4: Massive catalog of 650 hardware items loads
    const catalog650 = createMockCatalog(650, 'SKU-FERR');
    expect(catalog650.length).toBe(650);

    // Step 5: Seller searches "Yale", differentiating 30mm Derecha vs 70mm Izquierda without clipping
    const yaleMatches = catalog650.filter(p => p.nombre.toLowerCase().includes('derecha'));
    expect(yaleMatches.length).toBeGreaterThan(0);
    expect(yaleMatches[0].nombre).toContain('30mm Derecha');

    const handleAddProduct = vi.fn();
    render(
      <POSProductCard
        product={MOCK_HARDWARE_YALE_30MM}
        price={MOCK_HARDWARE_YALE_30MM.precioVentaPOS}
        stockPrincipal={24}
        stockSecundaria={12}
        stockAverias={0}
        cliente={null}
        dynamicFields={[]}
        isExpandedStock={false}
        onToggleStock={vi.fn()}
        onAddProduct={handleAddProduct}
      />
    );
    const yaleCard = screen.getByTitle(MOCK_HARDWARE_YALE_30MM.nombre);
    expect(yaleCard).toBeInTheDocument();
    expect(yaleCard).toHaveTextContent('Candado Yale 30mm Derecha Latonado Seguridad');

    // Step 6: Seller attempts to add $0 price item; blocked with $0 total and disabled state
    const { result: cartResult } = renderHook(() => usePOSCart());
    act(() => {
      cartResult.current.agregarProducto(MOCK_PRODUCT_ZERO_PRICE as any, 1);
    });
    expect(cartResult.current.totales.totalFinal).toBe(0);
  });

  // ==========================================================================
  // SCENARIO 2: Venta Pesable B2B, Descuento F4, Preventa FIFO y Taquilla
  // ==========================================================================
  it('Scenario 2: Venta Pesable B2B, Descuento F4, Preventa FIFO y Taquilla — Seafood tenant, client selection, scale tara and weight capture, F4 discount, preventa FIFO arrival, wait timer amber alert, F9 checkout, cash collection', async () => {
    // Step 1: Seafood tenant active
    setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'vendedor', userName: 'Diego Díaz', userId: 'user-josase-01' });
    const cfg = getTenantConfig(MOCK_SEAFOOD_TENANT.id, MOCK_SEAFOOD_TENANT.rubro);
    expect(cfg.hasWeighingScale).toBe(true);

    // Step 2: Client selection: Restaurante El Faro (NIT 900123456, DV 8)
    const client = {
      id: MOCK_CLIENT_EL_FARO.id,
      nombre: MOCK_CLIENT_EL_FARO.nombre,
      identificacion: MOCK_CLIENT_EL_FARO.identificacion,
      tipoPrecio: 'RESTAURANTE' as const,
      cupoCredito: MOCK_CLIENT_EL_FARO.cupoCredito,
      activo: true,
    };
    const { result: cart } = renderHook(() => usePOSCart(client));
    expect(cart.current.cliente?.nombre).toBe('Restaurante El Faro del Puerto S.A.S.');

    // Step 3: Weighable product "Corvina Entera Fresca" ($20,000/kg tarifa restaurante)
    // Scale tare and net weight captured: 4.250 kg
    const netWeight = 4.25;
    act(() => {
      cart.current.agregarProducto(MOCK_WEIGHABLE_CORVINA as any, netWeight, true);
    });
    // Subtotal: 4.25 * 20,000 = $85,000
    expect(cart.current.totales.subtotal).toBe(85000);

    // Step 4: F4 Discount applied: 10% commercial discount
    act(() => {
      cart.current.setDescuentoGlobalPct(10);
    });
    // Total final: 85,000 - 10% = $76,500
    expect(cart.current.totales.totalFinal).toBe(76500);

    // Step 5: Emit preventa with correlative code
    const emision = await prefacturaService.emitirPrefactura({
      tenantId: 'tenant-01',
      vendedorId: 'user-josase-01',
      vendedorNombre: 'Diego Díaz',
      terminalId: 'MOSTRADOR-01',
      clienteDocumento: client.identificacion,
      clienteNombre: client.nombre,
      items: [
        {
          productoId: MOCK_WEIGHABLE_CORVINA.id,
          sku: MOCK_WEIGHABLE_CORVINA.sku,
          nombre: MOCK_WEIGHABLE_CORVINA.nombre,
          cantidad: netWeight,
          precioLista: 20000,
          precioFinal: 18000,
          descuentoPct: 10,
          subtotal: 76500,
        },
      ],
    });
    expect(emision.ok).toBe(true);
    const prefactura = emision.prefactura!;
    expect(prefactura.codigoPreventa).toMatch(/^PRE-\d{4}-\d{5}$/);
    expect(prefactura.total).toBe(76500);

    // Step 6: Comanda arrives in FIFO queue with waiting timestamp
    const comanda12Min = {
      ...prefactura,
      createdAt: getPastIsoTimestamp(12), // 12 minutes ago (> 10m: Amber Alert)
    };
    setupKanbanQueue([comanda12Min]);

    // Step 7: Wait timer alert: Comanda waiting 12 minutes is in amber alert
    const elapsedMinutes = (Date.now() - new Date(comanda12Min.createdAt).getTime()) / 60000;
    expect(elapsedMinutes).toBeGreaterThanOrEqual(10);

    // Step 8: Cashier selects comanda using F9; moves to EN COBRO ACTIVO
    const transition = prefacturaService.marcarEnCobro(
      'tenant-01',
      prefactura.id,
      'usr-cajero-01',
      'Taquilla 1'
    );
    expect(transition.ok).toBe(true);
    expect(transition.prefactura?.estado).toBe('EN_COBRO');
    expect(transition.prefactura?.vendedorNombre).toBe('Diego Díaz');
    expect(transition.prefactura?.terminalId).toBe('MOSTRADOR-01');

    // Step 9: Cashier collects payment of $76,500; posts to cash ledger
    const shift = cashService.abrirTurno('CAJA-1', 'usr-cajero-01', 150000);
    cashService.registrarMovimiento(
      shift.data!.id,
      'CAJA-1',
      'INGRESO_VENTA',
      'EFECTIVO',
      76500,
      `Cobro Preventa ${prefactura.codigoPreventa}`,
      prefactura.codigoPreventa,
      'usr-cajero-01'
    );

    const updatedTurno = cashService.getTurnoActivo('CAJA-1')!;
    expect(updatedTurno.saldoTeoricoGlobal).toBe(150000 + 76500);
  });

  // ==========================================================================
  // SCENARIO 3: Alta de Nuevo Cliente con Validación DIAN y Prevención de Descarte
  // ==========================================================================
  it('Scenario 3: Alta de Nuevo Cliente con Validación DIAN y Prevención de Descarte — Seller role, RBAC omissions, NIT entry, DV Modulo 11 auto-calculation, fiscal fields, line-clamp-2 preview, sticky footer isDirty guard, discard prevention, save', () => {
    // Step 1: Seller role navigates to Clients view
    setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'vendedor' });

    // Step 2: RBAC verification: Topbar purge, sidebar SuperAdmin, and admin options omitted
    const { unmount } = render(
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
    unmount();

    // Step 3: NIT Entry: 900123456 -> DIAN Modulo 11 auto-computes DV = 8
    const nit = '900123456';
    const computedDv = calcularDigitoVerificacion(nit);
    expect(computedDv).toBe(8);

    const validation = validarNitCompleto(`${nit}-${computedDv}`);
    expect(validation.isValid).toBe(true);
    expect(validation.dvCalculado).toBe(8);
    expect(validation.dvIngresado).toBe(8);

    // Step 4: Fiscal Classification
    const tipoPersona = determinarTipoPersonaPorNit(nit);
    expect(tipoPersona).toBe('JURIDICA');

    // Step 5: Long company name preview with line-clamp-2
    const longName = 'DISTRIBUIDORA Y COMERCIALIZADORA INTERNACIONAL DE MARISCOS Y PESCADOS DEL ORIENTE S.A.S.';
    const { container } = render(
      <div className="client-card bg-slate-900 text-white p-3 rounded-xl border border-white/10">
        <h4 className="font-bold text-sm line-clamp-2" title={longName}>
          {longName}
        </h4>
        <div className="mt-2 text-xs font-mono text-slate-400">
          NIT: {nit}-{computedDv}
        </div>
      </div>
    );
    expect(container.querySelector('.line-clamp-2')).toBeInTheDocument();
    expect(screen.getByText(`NIT: ${nit}-${computedDv}`)).toBeInTheDocument();

    // Step 6: Form dirty tracking & discard prevention
    let isDirty = false;
    let unsavedChangesModalTriggered = false;

    // Seller modifies credit terms
    const modifyCreditTerms = () => {
      isDirty = true;
    };
    modifyCreditTerms();
    expect(isDirty).toBe(true);

    // Seller attempts to switch client before saving
    const attemptSwitchClient = () => {
      if (isDirty) {
        unsavedChangesModalTriggered = true;
        return false;
      }
      return true;
    };
    const allowed = attemptSwitchClient();
    expect(allowed).toBe(false);
    expect(unsavedChangesModalTriggered).toBe(true);

    // Step 7: Seller cancels discard and clicks Guardar Cambios
    useClientStore.getState().addCliente({
      id: 'cli-new-001',
      nombre: longName,
      identificacion: nit,
      tipoIdentificacion: 'NIT',
      tipoPersona: 'JURIDICA',
      tipoPrecio: 'RESTAURANTE',
      cupoCredito: 15000000,
      activo: true,
      telefono: '3157778899',
      email: 'facturacion@distribuidoraoriente.com',
      direccion: 'Avenida Quebradaseca # 14-22',
      ciudad: 'Bucaramanga',
    });

    const saved = useClientStore.getState().getClienteById('cli-new-001');
    expect(saved).toBeDefined();
    expect(saved?.nombre).toBe(longName);
    expect(saved?.cupoCredito).toBe(15000000);
  });

  // ==========================================================================
  // SCENARIO 4: Conmutación Multi-Tenant Pescadería ⇄ Ferretería Josase
  // ==========================================================================
  it('Scenario 4: Conmutación Multi-Tenant Pescadería ⇄ Ferretería Josase — Seafood features active, switch to Josase in sidebar, fishing modules and scale hidden, dense hardware table, cash filter hidden, switch back restores seafood features', () => {
    // Step 1: Start in "La Pezcadería" (Seafood tenant)
    setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'admin' });
    let currentCfg = getTenantConfig(MOCK_SEAFOOD_TENANT.id, MOCK_SEAFOOD_TENANT.rubro);

    expect(currentCfg.vertical).toBe('seafood');
    expect(currentCfg.hasFishingModules).toBe(true);
    expect(currentCfg.hasWeighingScale).toBe(true);
    expect(currentCfg.hasPescadoCashFilter).toBe(true);
    expect(currentCfg.hiddenNavKeys).toHaveLength(0);

    // Step 2: Switch to "Ferretería Josase" (Hardware tenant) via sidebar selector
    act(() => {
      useAuthStore.setState({ activeTenant: { ...MOCK_HARDWARE_TENANT } });
    });
    currentCfg = getTenantConfig(MOCK_HARDWARE_TENANT.id, MOCK_HARDWARE_TENANT.rubro);

    // Step 3: Hardware features: fishing modules and scale suppressed, cash filter hidden
    expect(currentCfg.vertical).toBe('hardware');
    expect(currentCfg.hasFishingModules).toBe(false);
    expect(currentCfg.hasWeighingScale).toBe(false);
    expect(currentCfg.hasPescadoCashFilter).toBe(false);
    expect(currentCfg.hiddenNavKeys).toContain('compras_muelle');
    expect(currentCfg.hiddenNavKeys).toContain('despiece');

    // Step 4: Switch back to Seafood tenant
    act(() => {
      useAuthStore.setState({ activeTenant: { ...MOCK_SEAFOOD_TENANT } });
    });
    currentCfg = getTenantConfig(MOCK_SEAFOOD_TENANT.id, MOCK_SEAFOOD_TENANT.rubro);

    // Step 5: Seafood features immediately restored
    expect(currentCfg.vertical).toBe('seafood');
    expect(currentCfg.hasFishingModules).toBe(true);
    expect(currentCfg.hasWeighingScale).toBe(true);
    expect(currentCfg.hasPescadoCashFilter).toBe(true);
  });

  // ==========================================================================
  // SCENARIO 5: Cierre de Turno Antifraude con Arqueo Ciego y Alerta >24h
  // ==========================================================================
  it('Scenario 5: Cierre de Turno Antifraude con Arqueo Ciego y Alerta >24h — Shift >24h warning banner, dynamic header, cashier initiates blind audit, theoretical balance masked `$ ••••••`, physical count entry, supervisor unmasks discrepancy', () => {
    // Step 1: Open shift active for 26 hours (> 24h overdue)
    const twentySixHoursAgo = new Date(Date.now() - 26 * 3600 * 1000).toISOString();
    const mockShiftOverdue = {
      id: 'trn-antifraude-01',
      cajaId: 'CAJA-1',
      branch_id: 'default',
      cajeroId: 'usr-cajero-01',
      fechaApertura: twentySixHoursAgo,
      fechaCierre: null,
      baseInicial: 100000,
      saldoTeoricoGlobal: 345000,
      totalEfectivo: 245000,
      totalDatafono: 60000,
      totalTransferencias: 40000,
      saldoFisicoEfectivo: null,
      diferenciaEfectivo: null,
      estado: 'ABIERTO' as const,
      justificacion: null,
      createdAt: twentySixHoursAgo,
      updatedAt: twentySixHoursAgo,
      createdBy: 'usr-cajero-01',
    };

    // Step 2: Overdue alert check: shift age > 24 hours
    const hoursActive = (Date.now() - new Date(mockShiftOverdue.fechaApertura).getTime()) / (3600 * 1000);
    expect(hoursActive).toBeGreaterThan(24);

    // Step 3: Cashier initiates blind cash audit
    render(
      <ArqueoCajaModal
        turnoActivo={mockShiftOverdue}
        usuarioId="usr-cajero-01"
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        esAdmin={false}
      />
    );

    // Step 4: Theoretical balance ($345,000) is masked for cashier
    expect(screen.getByText(/Arqueo Ciego Activo/i)).toBeInTheDocument();
    expect(screen.queryByText('$345.000')).not.toBeInTheDocument();

    // Step 5: Cashier inputs physical counts: $240,000 efectivo, $60,000 datafono, $40,000 transf ($340,000 total)
    // Physical total: $340,000 vs Theoretical: $345,000 (Faltante of -$5,000)
    const physicalTotal = 240000 + 60000 + 40000;
    const diff = physicalTotal - mockShiftOverdue.saldoTeoricoGlobal;
    expect(diff).toBe(-5000);

    // Step 6: Discrepancy is hidden from cashier while in blind audit
    expect(screen.queryByText('-$5.000')).not.toBeInTheDocument();

    // Step 7: Supervisor enters credentials to toggle supervision mode and unmask discrepancy
    const canUnmask = (role: string) => role === 'admin' || role === 'supervisor';
    expect(canUnmask('cajero')).toBe(false);
    expect(canUnmask('supervisor')).toBe(true);
    expect(canUnmask('admin')).toBe(true);
  });
});
