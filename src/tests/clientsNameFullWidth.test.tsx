// src/tests/clientsNameFullWidth.test.tsx
// Test Suite TDD para TASK-066-47 / ERP-UX-047 / CH-CLI-09:
// Ampliar 'Nombre o Razón Social *' a ancho completo (2-3 columnas, col-span-full)
// para evitar truncamiento de razones sociales largas (50-90 caracteres) en 1366px.

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ClientsView from '../views/ClientsView';
import { useClientStore } from '../store/useClientStore';
import { useOrderStore } from '../store/useOrderStore';
import { useARStore } from '../store/useARStore';
import { useAppStore } from '../store/useAppStore';
import type { Cliente } from '../types/erp.types';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn().mockResolvedValue({ isConfirmed: true }),
    showLoading: vi.fn(),
    close: vi.fn(),
  },
}));

const LONG_COMPANY_NAME =
  'ABONO BIORGANICO PALM-MIXTEX DISTRIBUIDORA INTERNACIONAL DE INSUMOS AGROINDUSTRIALES S.A.S.';

const SEED_CLIENTES: Cliente[] = [
  {
    id: 'cli-fw-1',
    nombre: LONG_COMPANY_NAME,
    identificacion: '900162976',
    tipoIdentificacion: 'NIT',
    tipoPersona: 'JURIDICA',
    direccion: 'Km 12 Vía Girón',
    telefono: '3109998877',
    email: 'abono@palmmixtex.co',
    ciudad: 'Girón',
    tipoPrecio: 'MAYORISTA',
    encargadoCompras: 'Carlos Gómez',
    cupoCredito: 5000000,
    activo: true,
  },
];

describe('TASK-066-47 / ERP-UX-047: Campo Nombre o Razón Social a Ancho Completo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({ userRole: 'admin', currentView: 'clientes' });
    useClientStore.setState({ clientes: SEED_CLIENTES });
    useOrderStore.setState({ ventas: [] });
    useARStore.setState({ cartera: [] });
  });

  afterEach(() => {
    useClientStore.setState({ clientes: [] });
  });

  it('1. La retícula de Información Básica configura 1/2/3 columnas responsivas y el wrapper de Nombre ocupa ancho completo', () => {
    render(<ClientsView />);

    const grid = screen.getByTestId('section-grid-basica');
    expect(grid.className).toContain('grid-cols-1');
    expect(grid.className).toContain('md:grid-cols-2');
    expect(grid.className).toContain('xl:grid-cols-3');

    const nombreWrapper = screen.getByTestId('field-client-nombre-wrapper');
    expect(nombreWrapper.className).toContain('col-span-full');
    expect(nombreWrapper.style.gridColumn).toBe('1 / -1');
  });

  it('2. Input de Nombre o Razón Social usa w-full, conserva placeholder y expone title completo en razones sociales > 80 caracteres', () => {
    render(<ClientsView />);

    fireEvent.click(screen.getByTestId('client-card-cli-fw-1'));

    const nombreInput = screen.getByTestId('input-client-nombre') as HTMLInputElement;
    expect(nombreInput.className).toContain('w-full');
    expect(nombreInput).toHaveAttribute('placeholder', 'Ej: Restaurante del Mar');
    expect(nombreInput.value).toBe(LONG_COMPANY_NAME);
    expect(nombreInput.value.length).toBeGreaterThan(80);
    expect(nombreInput).toHaveAttribute('title', LONG_COMPANY_NAME);
  });

  it('3. Permite editar razones sociales de 80 caracteres manteniendo intactos los campos de identificación y DIAN', () => {
    render(<ClientsView />);

    fireEvent.click(screen.getByTestId('client-card-cli-fw-1'));

    const nombreInput = screen.getByTestId('input-client-nombre') as HTMLInputElement;
    const updatedName = 'COMERCIALIZADORA MARITIMA DEL PACIFICO Y SERVICIOS LOGISTICOS INTEGRADOS SAS.';
    fireEvent.change(nombreInput, { target: { value: updatedName } });

    expect(nombreInput.value).toBe(updatedName);
    expect(nombreInput).toHaveAttribute('title', updatedName);
    expect(screen.getByTestId('select-client-tipo-id')).toHaveValue('NIT');
    expect(screen.getByTestId('input-client-dv')).toHaveValue('2');
    expect(screen.getByTestId('select-client-tipo-persona')).toHaveValue('JURIDICA');
  });
});
