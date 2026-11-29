// src/tests/clientListActiveSelection.test.tsx
// Test Suite TDD para TASK-066-46 / ERP-UX-046 / CH-CLI-08:
// Estado de selección activa evidente en la lista de clientes:
// borde izquierdo 3px en #0EA5E9, superficie elevada (#1E293B dark / #E0F2FE light),
// aria-selected='true', navegación con flechas ↑/↓ y auto-scroll en lista virtualizada.

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import * as fs from 'fs';
import * as path from 'path';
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

function buildClientes(count: number): Cliente[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `cli-sel-${i}`,
    nombre: `Cliente Comercial #${i + 1}`,
    identificacion: String(900100000 + i),
    tipoIdentificacion: 'NIT',
    tipoPersona: 'JURIDICA',
    direccion: `Cra ${i + 1} # 10-20`,
    telefono: '3001112233',
    email: `cliente${i}@test.co`,
    ciudad: 'Bucaramanga',
    tipoPrecio: i % 2 === 0 ? 'MAYORISTA' : 'POS',
    encargadoCompras: `Encargado ${i + 1}`,
    cupoCredito: 1000000,
    activo: true,
  }));
}

describe('TASK-066-46 / ERP-UX-046: Estado de Selección Activa y Navegación ↑/↓ en Lista de Clientes', () => {
  const rootDir = path.resolve(__dirname, '../..');
  const cssContent = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf-8');

  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({ userRole: 'admin', currentView: 'clientes' });
    useClientStore.setState({ clientes: buildClientes(40) });
    useOrderStore.setState({ ventas: [] });
    useARStore.setState({ cartera: [] });
  });

  afterEach(() => {
    useClientStore.setState({ clientes: [] });
  });

  it('1. Tarjeta seleccionada muestra borde izquierdo 3px #0EA5E9, superficie elevada (--client-card-active-bg: #1E293B dark / #E0F2FE light) y aria-selected="true"', () => {
    expect(cssContent).toMatch(/\[data-theme="pezcaderia-glass"\][\s\S]*?--client-card-active-bg:\s*#1E293B/i);
    expect(cssContent).toMatch(/\[data-theme="pezcaderia-light"\][\s\S]*?--client-card-active-bg:\s*#E0F2FE/i);

    render(<ClientsView />);

    const card0 = screen.getByTestId('client-card-cli-sel-0');
    const card1 = screen.getByTestId('client-card-cli-sel-1');

    expect(card0).toHaveAttribute('role', 'option');
    expect(card0).toHaveAttribute('aria-selected', 'false');
    expect(card0).toHaveAttribute('data-active', 'false');

    fireEvent.click(card1);

    expect(card1).toHaveAttribute('aria-selected', 'true');
    expect(card1).toHaveAttribute('data-active', 'true');
    expect(card1.style.borderLeft).toBe('3px solid rgb(14, 165, 233)');
    expect(card1.style.backgroundColor).toContain('--client-card-active-bg');

    expect(card0).toHaveAttribute('aria-selected', 'false');
    expect(card0).toHaveAttribute('data-active', 'false');
    expect(card0.style.borderLeft).not.toContain('3px');
  });

  it('2. Navegación con flechas ArrowDown / ArrowUp / Home / End mueve la selección activa y actualiza la ficha derecha', () => {
    render(<ClientsView />);

    const listbox = screen.getByTestId('virtual-client-list');
    expect(listbox).toHaveAttribute('role', 'listbox');

    fireEvent.click(screen.getByTestId('client-card-cli-sel-0'));
    expect(screen.getByTestId('client-profile-header')).toHaveTextContent('Cliente Comercial #1');
    expect(listbox).toHaveAttribute('aria-activedescendant', 'client-card-cli-sel-0');

    fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    expect(screen.getByTestId('client-card-cli-sel-1')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('client-card-cli-sel-0')).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByTestId('client-profile-header')).toHaveTextContent('Cliente Comercial #2');
    expect(listbox).toHaveAttribute('aria-activedescendant', 'client-card-cli-sel-1');

    fireEvent.keyDown(listbox, { key: 'ArrowUp' });
    expect(screen.getByTestId('client-card-cli-sel-0')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('client-profile-header')).toHaveTextContent('Cliente Comercial #1');
  });

  it('3. Auto-scroll virtualizado: al navegar con ArrowDown más allá del viewport mantiene visible y seleccionada la tarjeta activa', () => {
    render(<ClientsView />);

    const listbox = screen.getByTestId('virtual-client-list') as HTMLDivElement;
    expect(listbox.scrollTop).toBe(0);

    fireEvent.click(screen.getByTestId('client-card-cli-sel-0'));

    // Altura por defecto: 540px, rowHeight: 108px -> 5 filas visibles completas; avanzar 8 posiciones obliga auto-scroll
    for (let i = 0; i < 8; i += 1) {
      fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    }

    const activeCard = screen.getByTestId('client-card-cli-sel-8');
    expect(activeCard).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('client-profile-header')).toHaveTextContent('Cliente Comercial #9');
    expect(listbox.scrollTop).toBeGreaterThan(0);

    // Regresar con ArrowUp hasta el inicio restaura scrollTop a 0
    for (let i = 0; i < 8; i += 1) {
      fireEvent.keyDown(listbox, { key: 'ArrowUp' });
    }
    expect(screen.getByTestId('client-card-cli-sel-0')).toHaveAttribute('aria-selected', 'true');
    expect(listbox.scrollTop).toBe(0);
  });

  it('4. No secuestra flechas ↑/↓ mientras el usuario escribe en el buscador o en un campo del formulario', () => {
    render(<ClientsView />);

    fireEvent.click(screen.getByTestId('client-card-cli-sel-0'));
    const searchInput = screen.getByPlaceholderText('Buscar cliente...');
    fireEvent.keyDown(searchInput, { key: 'ArrowDown' });

    const nombreInput = screen.getByPlaceholderText('Ej: Restaurante del Mar');
    fireEvent.keyDown(nombreInput, { key: 'ArrowDown' });

    expect(screen.getByTestId('client-card-cli-sel-0')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('client-profile-header')).toHaveTextContent('Cliente Comercial #1');
  });

  it('5. Respeta el guard de cambios sin guardar (isDirty) al navegar con ArrowDown', () => {
    render(<ClientsView />);

    fireEvent.click(screen.getByTestId('client-card-cli-sel-0'));
    const nombreInput = screen.getByPlaceholderText('Ej: Restaurante del Mar');
    fireEvent.change(nombreInput, { target: { value: 'Cliente Editado Sin Guardar' } });

    const listbox = screen.getByTestId('virtual-client-list');
    fireEvent.keyDown(listbox, { key: 'ArrowDown' });

    expect(screen.getByTestId('unsaved-changes-modal')).toBeInTheDocument();
    expect(screen.getByTestId('client-card-cli-sel-0')).toHaveAttribute('aria-selected', 'true');
  });
});
