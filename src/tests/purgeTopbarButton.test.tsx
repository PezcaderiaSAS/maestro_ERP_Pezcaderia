import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { EnterpriseTopbar } from '../components/layout/EnterpriseTopbar';
import { SuperAdminMasterView } from '../views/admin/SuperAdminMasterView';
import { databasePurgeService } from '../services/databasePurgeService';
import Swal from 'sweetalert2';

vi.mock('sweetalert2', () => {
  const SwalMock = {
    fire: vi.fn(),
    showLoading: vi.fn(),
    close: vi.fn(),
  };
  return { default: SwalMock };
});

describe('TASK-066-01: Remoción de Purga DB de EnterpriseTopbar y Reubicación en SuperAdmin', () => {
  const defaultProps = {
    currentView: 'pos' as const,
    onNavigateHome: vi.fn(),
    onNavigatePOS: vi.fn(),
    onToggleSidebar: vi.fn(),
    theme: 'pezcaderia-glass',
    onToggleTheme: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. Verifica que #topbar-btn-purge-db NO existe en el DOM de EnterpriseTopbar', () => {
    const { container } = render(<EnterpriseTopbar {...defaultProps} />);
    const purgeBtn = screen.queryByTestId('topbar-btn-purge-db');
    expect(purgeBtn).toBeNull();

    const queryById = container.querySelector('#topbar-btn-purge-db');
    expect(queryById).toBeNull();
  });

  it('2. Verifica que #topbar-btn-toggle-demo-tenant tampoco existe en EnterpriseTopbar (eliminación de conmutador duplicado)', () => {
    const { container } = render(<EnterpriseTopbar {...defaultProps} />);
    const toggleBtn = screen.queryByTestId('topbar-btn-toggle-demo-tenant');
    expect(toggleBtn).toBeNull();

    const queryById = container.querySelector('#topbar-btn-toggle-demo-tenant');
    expect(queryById).toBeNull();
  });

  it('3. En SuperAdminMasterView, verifica que existe la sección de purga dev y el botón admin-btn-purge-db en entorno no-producción', () => {
    render(<SuperAdminMasterView />);
    const adminPurgeBtn = screen.getByTestId('admin-btn-purge-db');
    expect(adminPurgeBtn).toBeDefined();
    expect(adminPurgeBtn.textContent).toContain('Purgar y Resembrar DB (Dev)');
  });

  it('4. En SuperAdminMasterView, al hacer clic en purgar pide confirmación estricta con texto RESET', async () => {
    (Swal.fire as any).mockResolvedValueOnce({ value: 'OTRA_COSA' }); // No escribe RESET
    const purgeSpy = vi.spyOn(databasePurgeService, 'purgeAll');

    render(<SuperAdminMasterView />);
    const adminPurgeBtn = screen.getByTestId('admin-btn-purge-db');
    fireEvent.click(adminPurgeBtn);

    expect(Swal.fire).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringContaining('¿Purgar y Optimizar Base de Datos (Dev)?'),
        input: 'text',
        showCancelButton: true,
      })
    );

    // Al no escribir RESET, no se invoca la purga
    expect(purgeSpy).not.toHaveBeenCalled();
  });

  it('5. En SuperAdminMasterView, si el usuario escribe exactamente RESET, invoca databasePurgeService.purgeAll()', async () => {
    (Swal.fire as any)
      .mockResolvedValueOnce({ value: 'RESET' }) // Confirmación con RESET
      .mockResolvedValueOnce({}); // Loading

    const purgeSpy = vi.spyOn(databasePurgeService, 'purgeAll').mockResolvedValueOnce({
      local: {
        success: true,
        durationMs: 30,
        clientesResembrados: 10,
        productosResembrados: 25,
        tenantId: 'tenant-01',
        timestamp: new Date().toISOString(),
      },
      remotoSuccess: true,
    });

    render(<SuperAdminMasterView />);
    const adminPurgeBtn = screen.getByTestId('admin-btn-purge-db');
    fireEvent.click(adminPurgeBtn);

    await waitFor(() => {
      expect(purgeSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          conservarSesionTurno: true,
          limpiarRemotoSupabase: true,
        })
      );
    });
  });
});
