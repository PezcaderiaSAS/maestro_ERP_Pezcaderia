// src/tests/clientsCardFormatAndSearchBox.test.tsx
// Test Suite TDD para TASK-066-45 / ERP-UX-045:
// Presentación de tarjetas con nombre line-clamp-2, fila inferior fija con Tipo + Número completo
// y badge de cartera sin recorte de NIT, más buscador limpio sin doble marco.

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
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

const SEED_CLIENTES: Cliente[] = [
  {
    id: 'cli-fmt-1',
    nombre: 'MFL INGENIEROS CONSULTORES CONSTRUCTORES S.A.S.',
    identificacion: '901475457',
    tipoIdentificacion: 'NIT',
    tipoPersona: 'JURIDICA',
    direccion: 'Cra 1 # 2-3',
    telefono: '3001112233',
    email: 'mfl@test.co',
    ciudad: 'Bucaramanga',
    tipoPrecio: 'POS',
    cupoCredito: 0,
    activo: true,
  },
  {
    id: 'cli-fmt-2',
    nombre: 'SERVIMERCEDES SG SAS.',
    identificacion: '901589714',
    tipoIdentificacion: 'NIT',
    tipoPersona: 'JURIDICA',
    direccion: 'Cra 2 # 3-4',
    telefono: '3002223344',
    email: 'servi@test.co',
    ciudad: 'Bucaramanga',
    tipoPrecio: 'POS',
    cupoCredito: 0,
    activo: true,
  },
  {
    id: 'cli-fmt-3',
    nombre: 'FONDO DE AHORROS DE EMPLEADOS RAYCO FAER',
    identificacion: '900032407',
    tipoIdentificacion: 'NIT',
    tipoPersona: 'JURIDICA',
    direccion: 'Cra 3 # 4-5',
    telefono: '3003334455',
    email: 'faer@test.co',
    ciudad: 'Bucaramanga',
    tipoPrecio: 'MAYORISTA',
    cupoCredito: 1000000,
    activo: true,
  },
  {
    id: 'cli-fmt-4',
    nombre: 'ABONO BIORGANICO PALM-MIXTEX DISTRIBUIDORA INTERNACIONAL DE INSUMOS AGROINDUSTRIALES S.A.S.',
    identificacion: '900162976',
    tipoIdentificacion: 'NIT',
    tipoPersona: 'JURIDICA',
    direccion: 'Km 12 Vía Girón',
    telefono: '3109998877',
    email: 'abono@palmmixtex.co',
    ciudad: 'Girón',
    tipoPrecio: 'MAYORISTA',
    cupoCredito: 5000000,
    activo: true,
  },
];

describe('TASK-066-45 / ERP-UX-045: Formato de Tarjetas (line-clamp-2) y Buscador Sin Doble Marco', () => {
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

  it('1. La 4ta tarjeta con razón social > 90 caracteres usa line-clamp-2 arriba y fila inferior fija con NIT 900162976 completo', () => {
    render(<ClientsView />);

    const longNameEl = screen.getByTestId('client-card-name-cli-fmt-4');
    expect(longNameEl).toHaveTextContent(SEED_CLIENTES[3].nombre);
    expect(longNameEl.className).toContain('line-clamp-2');
    expect(longNameEl.className).toContain('overflow-hidden');
    expect(longNameEl.className).toContain('text-ellipsis');
    expect(longNameEl).toHaveAttribute('title', SEED_CLIENTES[3].nombre);

    const footerEl = screen.getByTestId('client-item-footer-cli-fmt-4');
    const docEl = screen.getByTestId('client-item-doc-cli-fmt-4');
    const debtEl = screen.getByTestId('client-item-debt-cli-fmt-4');

    expect(footerEl).toContainElement(docEl);
    expect(footerEl).toContainElement(debtEl);
    expect(docEl).toHaveTextContent('NIT 900162976');
    expect(docEl.className).toContain('whitespace-nowrap');
    expect(docEl.className).toContain('tabular-nums');
    expect(debtEl).toHaveTextContent('Sin Deuda');

    // El documento NO comparte el contenedor inmediato del nombre
    expect(longNameEl.parentElement).not.toContainElement(docEl);
  });

  it('2. La fila inferior fija muestra Deuda con formato monetario cuando el cliente tiene saldo en cartera', () => {
    useARStore.setState({
      cartera: [
        {
          id: 'fac-cartera-4',
          clienteId: 'cli-fmt-4',
          clienteNombre: SEED_CLIENTES[3].nombre,
          fecha: new Date().toISOString(),
          total: 500000,
          saldo: 350000,
          items: [],
        } as any,
      ],
    });

    render(<ClientsView />);

    const footerEl = screen.getByTestId('client-item-footer-cli-fmt-4');
    const docEl = screen.getByTestId('client-item-doc-cli-fmt-4');
    const debtEl = screen.getByTestId('client-item-debt-cli-fmt-4');

    expect(docEl).toHaveTextContent('NIT 900162976');
    expect(footerEl).toHaveTextContent('MAYORISTA');
    expect(debtEl).toHaveTextContent(/Deuda: \$350[.,]000/);
  });

  it('3. Buscador unificado sin doble marco (.pos-search-bar eliminada y altura mínima 48px)', () => {
    const { container } = render(<ClientsView />);

    expect(container.querySelector('.pos-search-bar')).toBeNull();

    const searchWrapper = screen.getByTestId('client-search-wrapper');
    expect(searchWrapper).toBeInTheDocument();
    expect(searchWrapper.className).not.toContain('border');

    const searchInput = screen.getByPlaceholderText('Buscar cliente...');
    expect(searchInput.className).toContain('min-h-[48px]');

    const inputContainer = searchInput.parentElement;
    expect(inputContainer?.className).toContain('border-[var(--border-color)]');
    expect(inputContainer?.className).toContain('bg-[var(--surface-dark)]');
  });

  it('4. Cero clases bg-white / #ffffff o bordes duplicados envolviendo el contenedor del buscador', () => {
    render(<ClientsView />);

    const searchWrapper = screen.getByTestId('client-search-wrapper');
    expect(searchWrapper.className).not.toContain('bg-white');
    expect(searchWrapper.innerHTML).not.toContain('#ffffff');

    const searchInput = screen.getByPlaceholderText('Buscar cliente...');
    const inputBox = searchInput.parentElement;
    const inputOuterDiv = inputBox?.parentElement;

    expect(inputOuterDiv?.className).not.toContain('border');
    expect(searchWrapper.className).not.toContain('border');
  });
});
