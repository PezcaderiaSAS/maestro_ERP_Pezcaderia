// src/tests/clientsNoFakeDefaultAndBulkImport.test.tsx
// Test Suite TDD para TASK-066-50 / ERP-UX-050 / CH-CLI-12:
// Erradicar valores falsos prellenados ('Sede Comercial') en dirección con placeholder descriptivo
// y validar columnas + errores fila por fila con previsualización segura en BulkUploadModal.

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ClientsView from '../views/ClientsView';
import { BulkUploadModal } from '../components/BulkUploadModal';
import { BulkUploadService } from '../services/bulkUploadService';
import { sanitizeAddressDefault } from '../schemas/clientMaster.schema';
import { useClientStore, setClientDataService } from '../store/useClientStore';
import { useOrderStore } from '../store/useOrderStore';
import { useARStore } from '../store/useARStore';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { LocalDataService } from '../services/LocalDataService';
import type { Cliente } from '../types/erp.types';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn().mockResolvedValue({ isConfirmed: true }),
    showLoading: vi.fn(),
    close: vi.fn(),
  },
}));

const CLIENTE_LEGACY_SEDE: Cliente = {
  id: 'cli-legacy-sede',
  tenantId: 'tenant-03',
  nombre: 'Ferretería El Yunque S.A.S.',
  identificacion: '900162976',
  tipoIdentificacion: 'NIT',
  tipoPersona: 'JURIDICA',
  direccion: 'Sede Comercial',
  telefono: '3001112233',
  email: 'ventas@yunque.co',
  ciudad: 'Bucaramanga',
  tipoPrecio: 'MAYORISTA',
  encargadoCompras: 'Carlos Ruiz',
  cupoCredito: 1000000,
  activo: true,
};

describe('TASK-066-50 / ERP-UX-050: Sin Defaults Falsos ("Sede Comercial") y Validación Fila por Fila en Importador', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setClientDataService({
      getAll: vi.fn().mockResolvedValue([CLIENTE_LEGACY_SEDE]),
      create: vi.fn().mockResolvedValue(undefined),
      update: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    } as any);
    useAppStore.setState({ userRole: 'admin', currentView: 'clientes' });
    useAuthStore.setState({
      status: 'authenticated',
      activeTenant: {
        id: 'tenant-03',
        razonSocial: 'Ferretería & Eléctricos Josase S.A.S.',
        nit: '900.543.210-9',
        ciudad: 'Bucaramanga',
        telefono: '3157778899',
        activo: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
    });
    useClientStore.setState({ clientes: [CLIENTE_LEGACY_SEDE] });
    useOrderStore.setState({ ventas: [] });
    useARStore.setState({ cartera: [] });
  });

  afterEach(() => {
    useClientStore.setState({ clientes: [] });
    setClientDataService(new LocalDataService());
  });

  it('1. Dirección vacía o heredada "Sede Comercial" muestra placeholder descriptivo y jamás persiste "Sede Comercial"', () => {
    expect(sanitizeAddressDefault('Sede Comercial')).toBe('');
    expect(sanitizeAddressDefault('  sede   comercial ')).toBe('');
    expect(sanitizeAddressDefault('Cra 27 # 34-12')).toBe('Cra 27 # 34-12');

    render(<ClientsView />);
    fireEvent.click(screen.getByTestId('client-card-cli-legacy-sede'));

    const dirInput = screen.getByTestId('input-client-direccion') as HTMLInputElement;
    expect(dirInput.value).toBe('');
    expect(dirInput).toHaveAttribute('placeholder', 'Ej. Cra 27 # 34-12, Bucaramanga');

    // Editar dirección a "Sede Comercial" y otro campo para habilitar guardado -> persiste ""
    fireEvent.change(dirInput, { target: { value: 'Sede Comercial' } });
    fireEvent.change(screen.getByTestId('input-client-nombre'), {
      target: { value: 'Ferretería El Yunque Renovada' },
    });
    fireEvent.click(screen.getByTestId('btn-save-client-changes'));

    const updated = useClientStore.getState().clientes.find((c) => c.id === 'cli-legacy-sede');
    expect(updated?.direccion).toBe('');
  });

  it('2. BulkUploadService rechaza archivo sin columnas obligatorias reportando missingColumns sin importar filas', () => {
    const csv = ['Telefono,Ciudad', '3001112233,Bucaramanga'].join('\n');
    const parsed = BulkUploadService.parseCsvText(csv);
    const res = BulkUploadService.parseClientesExcel(parsed.rows, { headers: parsed.headers });

    expect(res.success).toBe(false);
    expect(res.imported).toHaveLength(0);
    expect(res.missingColumns).toEqual(['Nombre / Razón Social', 'Identificación / NIT']);
  });

  it('3. BulkUploadService reporta errores fila por fila (NIT con "*", celular en NIT, duplicado) y limpia "Sede Comercial" en filas válidas', () => {
    const csv = [
      'Nombre,Identificacion,TipoIdentificacion,Direccion,Ciudad,TipoPrecio,CupoCredito',
      'Pesquera Norte SAS,900888777,NIT,Sede Comercial,Bucaramanga,MAYORISTA,2000000',
      'Cliente Roto SAS,900*12345,NIT,Cra 1 # 2-3,Bucaramanga,POS,0',
      'Celular Como NIT,3001234567,NIT,Av 5 # 10-20,Bucaramanga,POS,0',
      'Duplicado Legacy,900162976,NIT,Calle 10,Bucaramanga,POS,0',
    ].join('\n');

    const parsed = BulkUploadService.parseCsvText(csv);
    const res = BulkUploadService.parseClientesExcel(parsed.rows, {
      headers: parsed.headers,
      existingClients: [CLIENTE_LEGACY_SEDE],
      tenantId: 'tenant-03',
    });

    expect(res.totalRows).toBe(4);
    expect(res.imported).toHaveLength(1);
    expect(res.imported[0].nombre).toBe('Pesquera Norte SAS');
    expect(res.imported[0].direccion).toBe('');

    expect(res.rowErrors).toHaveLength(3);
    expect(res.rowErrors?.map((e) => e.rowNumber)).toEqual([3, 4, 5]);
    expect(res.errors[0]).toMatch(/Fila 3/);
    expect(res.errors[1]).toMatch(/Fila 4/);
    expect(res.errors[2]).toMatch(/Fila 5/);
  });

  it('4. BulkUploadModal previsualiza errores fila por fila antes de escribir en DB y solo inserta válidos al confirmar', async () => {
    const onClose = vi.fn();
    render(<BulkUploadModal isOpen onClose={onClose} type="clientes" />);

    const csv = [
      'Nombre,Identificacion,TipoIdentificacion,Direccion,Ciudad,TipoPrecio,CupoCredito',
      'Acuicola Coral SAS,901222333,NIT,Sede Comercial,Barranquilla,RESTAURANTE,500000',
      'Fila Invalida,*INVALIDO*,NIT,Cra 9,Barranquilla,POS,0',
    ].join('\n');

    const csvFile = new File([csv], 'clientes_mixto.csv', { type: 'text/csv' });
    fireEvent.change(screen.getByTestId('bulk-upload-file-input'), {
      target: { files: [csvFile] },
    });

    await waitFor(() => {
      expect(screen.getByTestId('bulk-upload-preview')).toBeInTheDocument();
    });

    // Aún NO debe haber escrito nada en useClientStore
    expect(useClientStore.getState().clientes).toHaveLength(1);
    expect(screen.getByTestId('bulk-upload-row-errors')).toHaveTextContent(/Fila 3/);
    expect(screen.getByTestId('bulk-upload-valid-preview')).toHaveTextContent('Acuicola Coral SAS');

    const confirmBtn = screen.getByTestId('btn-confirm-bulk-import') as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(false);
    fireEvent.click(confirmBtn);

    const clientsAfter = useClientStore.getState().clientes;
    expect(clientsAfter).toHaveLength(2);
    const added = clientsAfter.find((c) => c.identificacion === '901222333');
    expect(added?.direccion).toBe('');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('5. BulkUploadModal bloquea confirmación si faltan columnas obligatorias en el archivo', async () => {
    render(<BulkUploadModal isOpen onClose={vi.fn()} type="clientes" />);

    const badCsv = ['Ciudad,Direccion', 'Bucaramanga,Cra 1 # 2-3'].join('\n');
    const badFile = new File([badCsv], 'sin_columnas.csv', { type: 'text/csv' });

    fireEvent.change(screen.getByTestId('bulk-upload-file-input'), {
      target: { files: [badFile] },
    });

    await waitFor(() => {
      expect(screen.getByTestId('bulk-upload-missing-columns')).toBeInTheDocument();
    });

    const confirmBtn = screen.getByTestId('btn-confirm-bulk-import') as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);
    expect(useClientStore.getState().clientes).toHaveLength(1);
  });
});
