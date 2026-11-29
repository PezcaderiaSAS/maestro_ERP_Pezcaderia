// src/tests/clientsStickyFooterUnsavedChanges.test.tsx
// Test Suite TDD para TASK-066-42 / ERP-UX-042:
// Sticky footer (Guardar Cambios ⌘S / Cancelar), detección dirty/validez
// y alerta modal de confirmación ante cambios sin guardar al cambiar de cliente.

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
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

const CLIENTE_1: Cliente = {
  id: 'cli-1',
  nombre: 'Ferretería Alfa',
  identificacion: '900111222',
  tipoIdentificacion: 'NIT',
  tipoPersona: 'JURIDICA',
  direccion: 'Cra 10 # 20-30',
  telefono: '3001112233',
  email: 'alfa@test.co',
  ciudad: 'Bucaramanga',
  tipoPrecio: 'MAYORISTA',
  encargadoCompras: 'Ana Ruiz',
  cupoCredito: 5000000,
  activo: true,
};

const CLIENTE_2: Cliente = {
  id: 'cli-2',
  nombre: 'Constructora Beta',
  identificacion: '900333444',
  tipoIdentificacion: 'NIT',
  tipoPersona: 'JURIDICA',
  direccion: 'Av 15 # 40-50',
  telefono: '3112223344',
  email: 'beta@test.co',
  ciudad: 'Bogotá',
  tipoPrecio: 'POS',
  encargadoCompras: 'Luis Mora',
  cupoCredito: 2000000,
  activo: true,
};

describe('TASK-066-42 / ERP-UX-042: Sticky Footer y Confirmación de Cambios Sin Guardar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({ userRole: 'admin', currentView: 'clientes' });
    useClientStore.setState({ clientes: [CLIENTE_1, CLIENTE_2] });
    useOrderStore.setState({ ventas: [] });
    useARStore.setState({ cartera: [] });
  });

  it('1. Sticky footer anclado (sticky bottom-0), botones deshabilitados si no es dirty y bloquea guardado si falta campo requerido', () => {
    render(<ClientsView />);

    fireEvent.click(screen.getByTestId('client-card-cli-1'));

    const footer = screen.getByTestId('client-form-sticky-footer');
    expect(footer.className).toContain('sticky');
    expect(footer.className).toContain('bottom-0');

    const saveBtn = screen.getByTestId('btn-save-client-changes') as HTMLButtonElement;
    const cancelBtn = screen.getByTestId('btn-cancel-client-changes') as HTMLButtonElement;

    expect(saveBtn).toHaveTextContent(/Guardar Cambios/i);
    expect(saveBtn).toHaveTextContent(/⌘S/);
    expect(saveBtn.disabled).toBe(true);
    expect(cancelBtn.disabled).toBe(true);
    expect(screen.queryByTestId('client-form-dirty-badge')).toBeNull();

    // Vaciar Nombre o Razón Social: está dirty pero inválido -> Guardar permanece disabled, Cancelar se habilita
    const nombreInput = screen.getByPlaceholderText('Ej: Restaurante del Mar') as HTMLInputElement;
    fireEvent.change(nombreInput, { target: { value: '' } });

    expect(screen.getByTestId('client-form-dirty-badge')).toHaveTextContent(/Cambios sin guardar/i);
    expect(saveBtn.disabled).toBe(true);
    expect(cancelBtn.disabled).toBe(false);
  });

  it('2. Edición válida habilita Guardar/Cancelar y Cancelar revierte los valores al baseline', () => {
    render(<ClientsView />);

    fireEvent.click(screen.getByTestId('client-card-cli-1'));

    const nombreInput = screen.getByPlaceholderText('Ej: Restaurante del Mar') as HTMLInputElement;
    fireEvent.change(nombreInput, { target: { value: 'Ferretería Alfa Renovada' } });

    const saveBtn = screen.getByTestId('btn-save-client-changes') as HTMLButtonElement;
    const cancelBtn = screen.getByTestId('btn-cancel-client-changes') as HTMLButtonElement;

    expect(screen.getByTestId('client-form-dirty-badge')).toBeInTheDocument();
    expect(saveBtn.disabled).toBe(false);
    expect(cancelBtn.disabled).toBe(false);

    // Cancelar revierte al baseline original y limpia estado dirty
    fireEvent.click(cancelBtn);

    expect(nombreInput.value).toBe('Ferretería Alfa');
    expect(screen.queryByTestId('client-form-dirty-badge')).toBeNull();
    expect(saveBtn.disabled).toBe(true);
    expect(cancelBtn.disabled).toBe(true);
  });

  it('3. Atajos de teclado ⌘S y Ctrl+S guardan solo cuando el formulario es dirty y válido', () => {
    render(<ClientsView />);

    fireEvent.click(screen.getByTestId('client-card-cli-1'));

    const nombreInput = screen.getByPlaceholderText('Ej: Restaurante del Mar') as HTMLInputElement;
    const idInput = screen.getByPlaceholderText('Ej: 900123456') as HTMLInputElement;
    const emailInput = screen.getByPlaceholderText('compras@cliente.com') as HTMLInputElement;
    const saveBtn = screen.getByTestId('btn-save-client-changes') as HTMLButtonElement;

    // Edición válida + ⌘S guarda en store y limpia dirty
    fireEvent.change(nombreInput, { target: { value: 'Constructora Editada' } });
    expect(saveBtn.disabled).toBe(false);

    fireEvent.keyDown(window, { key: 's', metaKey: true });

    expect(useClientStore.getState().clientes.find((c) => c.id === 'cli-1')?.nombre).toBe('Constructora Editada');
    expect(saveBtn.disabled).toBe(true);
    expect(screen.queryByTestId('client-form-dirty-badge')).toBeNull();

    // Edición inválida (identificación vacía) + ⌘S NO guarda
    fireEvent.change(idInput, { target: { value: '' } });
    fireEvent.keyDown(window, { key: 's', metaKey: true });
    expect(useClientStore.getState().clientes.find((c) => c.id === 'cli-1')?.identificacion).toBe('900111222');

    // Restaurar identificación y probar Ctrl+S con cambio en email
    fireEvent.change(idInput, { target: { value: '900111222' } });
    fireEvent.change(emailInput, { target: { value: 'nuevo@alfa.co' } });
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });

    expect(useClientStore.getState().clientes.find((c) => c.id === 'cli-1')?.email).toBe('nuevo@alfa.co');
    expect(saveBtn.disabled).toBe(true);
  });

  it('4. Modal de confirmación intercepta cambio de cliente y Nuevo Cliente cuando hay cambios sin guardar', () => {
    render(<ClientsView />);

    fireEvent.click(screen.getByTestId('client-card-cli-1'));
    const emailInput = screen.getByPlaceholderText('compras@cliente.com') as HTMLInputElement;
    fireEvent.change(emailInput, { target: { value: 'temporal@alfa.co' } });

    // Intentar cambiar a cli-2 con cambios pendientes -> muestra modal
    fireEvent.click(screen.getByTestId('client-card-cli-2'));

    const modal = screen.getByTestId('unsaved-changes-modal');
    expect(modal).toBeInTheDocument();
    expect(modal).toHaveAttribute('role', 'dialog');
    expect(screen.getByTestId('client-profile-header')).toHaveTextContent('Ferretería Alfa');

    // Seguir editando cierra el modal y conserva cambios en cli-1
    fireEvent.click(screen.getByTestId('btn-keep-editing'));
    expect(screen.queryByTestId('unsaved-changes-modal')).toBeNull();
    expect(screen.getByTestId('client-profile-header')).toHaveTextContent('Ferretería Alfa');
    expect(emailInput.value).toBe('temporal@alfa.co');

    // Volver a intentar cambiar a cli-2 y descartar cambios -> carga cli-2 limpio
    fireEvent.click(screen.getByTestId('client-card-cli-2'));
    expect(screen.getByTestId('unsaved-changes-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('btn-discard-unsaved-changes'));

    expect(screen.queryByTestId('unsaved-changes-modal')).toBeNull();
    expect(screen.getByTestId('client-profile-header')).toHaveTextContent('Constructora Beta');
    expect((screen.getByTestId('btn-save-client-changes') as HTMLButtonElement).disabled).toBe(true);

    // Editar cli-2 e intentar pulsar Nuevo Cliente -> también intercepta
    fireEvent.change(emailInput, { target: { value: 'sin-guardar@beta.co' } });
    fireEvent.click(screen.getByText(/Nuevo Cliente/i));
    expect(screen.getByTestId('unsaved-changes-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('btn-keep-editing'));
    expect(screen.getByTestId('client-profile-header')).toHaveTextContent('Constructora Beta');

    fireEvent.click(screen.getByText(/Nuevo Cliente/i));
    fireEvent.click(screen.getByTestId('btn-discard-unsaved-changes'));
    expect(screen.getByTestId('client-profile-header')).toHaveTextContent('Registrar Nuevo Cliente');
    expect((screen.getByTestId('btn-save-client-changes') as HTMLButtonElement).disabled).toBe(true);
  });

  it('5. Cambio limpio sin modificaciones no abre el modal de confirmación', () => {
    render(<ClientsView />);

    fireEvent.click(screen.getByTestId('client-card-cli-1'));
    expect(screen.getByTestId('client-profile-header')).toHaveTextContent('Ferretería Alfa');

    fireEvent.click(screen.getByTestId('client-card-cli-2'));
    expect(screen.queryByTestId('unsaved-changes-modal')).toBeNull();
    expect(screen.getByTestId('client-profile-header')).toHaveTextContent('Constructora Beta');
  });
});
