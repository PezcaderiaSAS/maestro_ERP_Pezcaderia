// src/tests/kanbanPreserveMetadataEnCobro.test.tsx
// Test Suite TDD para TASK-066-11 / ERP-UX-011: Preservación de Metadatos en Columna EN COBRO ACTIVO

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { CashierKanbanView } from '../views/pos/components/CashierKanbanView';
import { prefacturaService } from '../services/prefacturaService';
import { MOCK_SEAFOOD_TENANT } from './e2e/spec066/fixtures/spec066TestFixtures';
import { resetAllStores, setupAuthSession } from './e2e/spec066/fixtures/mockStoreHelpers';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn(),
    showLoading: vi.fn(),
    close: vi.fn(),
  },
}));

describe('TASK-066-11 / ERP-UX-011: Preservación de Metadatos en Columna EN COBRO ACTIVO', () => {
  const testTenantId = 'tenant-01';
  const testCajeroId = 'usr-cajero-01';

  beforeEach(() => {
    vi.clearAllMocks();
    resetAllStores();
    setupAuthSession({
      tenant: MOCK_SEAFOOD_TENANT,
      role: 'cajero',
      userName: 'Carlos Cajero',
      userId: testCajeroId,
    });
  });

  it('debe preservar visiblemente el Asesor, la Terminal física y el Avatar Stack en la tarjeta de EN COBRO', async () => {
    // 1. Emitir comanda con metadatos completos
    const emitRes = await prefacturaService.emitirPrefactura({
      tenantId: testTenantId,
      vendedorId: 'user-vendedor-01',
      vendedorNombre: 'Diego Díaz Asesor',
      terminalId: 'MOSTRADOR-03',
      clienteNombre: 'Restaurante El Faro',
      clienteDocumento: '900888777-1',
      items: [
        { productoId: 'prod-001', nombre: 'Salmón Chileno Premium', cantidad: 3, precioLista: 45000 },
        { productoId: 'prod-002', nombre: 'Camarón Tigre 16/20', cantidad: 2, precioLista: 30000 },
      ],
    });

    const prefId = emitRes.prefactura!.id;

    // 2. Transicionar a EN_COBRO
    prefacturaService.marcarEnCobro(testTenantId, prefId, testCajeroId);

    // 3. Renderizar vista Kanban
    render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

    // 4. Esperar que se renderice la comanda en la columna EN COBRO ACTIVO
    await waitFor(() => {
      expect(screen.getByText('Restaurante El Faro')).toBeInTheDocument();
    });

    // 5. Validar presencia explícita de Asesor y Terminal física en la tarjeta
    const advisorElements = screen.getAllByText('Diego Díaz Asesor');
    expect(advisorElements.length).toBeGreaterThanOrEqual(2); // Chip superior y badge en tarjeta
    expect(screen.getByText('MOSTRADOR-03')).toBeInTheDocument();

    // 6. Validar presencia del Avatar Stack
    const avatarStack = screen.getByTestId(`avatar-stack-encobro-${prefId}`);
    expect(avatarStack).toBeInTheDocument();
  });

  it('debe permitir expandir y colapsar el desglose detallado de ítems en la tarjeta de EN COBRO', async () => {
    // 1. Emitir comanda
    const emitRes = await prefacturaService.emitirPrefactura({
      tenantId: testTenantId,
      vendedorId: 'user-vendedor-02',
      vendedorNombre: 'Santiago Asesor',
      terminalId: 'MOSTRADOR-05',
      clienteNombre: 'Cevichería Central',
      clienteDocumento: '800555444-2',
      items: [
        { productoId: 'p-1', nombre: 'Filete de Robalo', cantidad: 2, precioLista: 28000 },
        { productoId: 'p-2', nombre: 'Anillos de Calamar', cantidad: 1, precioLista: 18000 },
      ],
    });

    const prefId = emitRes.prefactura!.id;

    // 2. Pasar a EN_COBRO
    prefacturaService.marcarEnCobro(testTenantId, prefId, testCajeroId);

    render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

    await waitFor(() => {
      expect(screen.getByText('Cevichería Central')).toBeInTheDocument();
    });

    // 3. Por defecto el desglose de productos está colapsado
    expect(screen.queryByTestId(`item-breakdown-${prefId}`)).not.toBeInTheDocument();

    // 4. El botón de ítems muestra el conteo correcto (2 ítems)
    const toggleBtn = screen.getByTestId(`btn-toggle-items-${prefId}`);
    expect(toggleBtn).toBeInTheDocument();
    expect(toggleBtn).toHaveTextContent(/2 ítems/i);

    // 5. Al hacer clic, se expande el desglose y muestra los productos
    fireEvent.click(toggleBtn);
    const breakdown = screen.getByTestId(`item-breakdown-${prefId}`);
    expect(breakdown).toBeInTheDocument();
    expect(screen.getByText(/Filete de Robalo/i)).toBeInTheDocument();
    expect(screen.getByText(/Anillos de Calamar/i)).toBeInTheDocument();

    // 6. Al hacer clic de nuevo, se colapsa
    fireEvent.click(toggleBtn);
    expect(screen.queryByTestId(`item-breakdown-${prefId}`)).not.toBeInTheDocument();
  });
});
