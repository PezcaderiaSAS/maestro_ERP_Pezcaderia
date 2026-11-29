// src/tests/clientsNormalizationMasksAndCupoCop.test.tsx
// Test Suite TDD para TASK-066-53 / ERP-UX-053:
// 1. Input de Cupo Crédito aplica formato COP en vivo con `tabular-nums`.
// 2. Input Celular incluye placeholder `+57 300 000 0000`, máscara colombiana y validación de 7-10 dígitos.
// 3. Normalización trim y TitleCase al guardar en el maestro de clientes.

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ClientsView from '../views/ClientsView';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import { useClientStore } from '../store/useClientStore';

describe('TASK-066-53 / ERP-UX-053: Normalización, Máscara Celular y Formato COP en Cupo Crédito', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      activeTenant: { id: 'ten-clients-norm', razonSocial: 'La Pezcadería' } as any,
      currentUser: { id: 'usr-admin', rol: 'admin', nombre: 'Admin' } as any,
    });
    useAppStore.setState({
      userRole: 'admin' as any,
      currentUser: { id: 'usr-admin', rol: 'admin', nombre: 'Admin' } as any,
    });
    useClientStore.setState({
      clientes: [],
      fetchClientes: vi.fn().mockResolvedValue(undefined),
    } as any);
  });

  it('1. Input de Cupo Crédito aplica formato COP en vivo ($ 1.500.000) y clase tabular-nums', () => {
    render(<ClientsView />);

    const cupoInput = screen.getByTestId('input-client-cupo-credito') as HTMLInputElement;
    expect(cupoInput).toBeInTheDocument();
    expect(cupoInput.className).toContain('tabular-nums');
    expect(cupoInput.placeholder).toBe('$ 0');

    fireEvent.change(cupoInput, { target: { value: '1500000' } });
    expect(cupoInput.value).toBe('$ 1.500.000');
  });

  it('2. Input Celular incluye placeholder "+57 300 000 0000", formatea al perder foco y valida 7-10 dígitos', () => {
    render(<ClientsView />);

    const telInput = screen.getByTestId('input-client-telefono') as HTMLInputElement;
    expect(telInput).toBeInTheDocument();
    expect(telInput.placeholder).toBe('+57 300 000 0000');

    // Teléfono inválido (< 7 dígitos) muestra error de validación
    fireEvent.change(telInput, { target: { value: '12345' } });
    expect(screen.getByTestId('error-client-telefono')).toHaveTextContent(/7 y 10 dígitos/i);

    // Teléfono celular válido (10 dígitos) desaparece error y formatea máscara +57
    fireEvent.change(telInput, { target: { value: '3001234567' } });
    expect(screen.queryByTestId('error-client-telefono')).toBeNull();

    fireEvent.blur(telInput);
    expect(telInput.value).toBe('+57 300 123 4567');
  });

  it('3. Normaliza espacios (trim), TitleCase y correo en minúsculas al guardar un cliente', () => {
    render(<ClientsView />);

    const nombreInput = screen.getByTestId('input-client-nombre') as HTMLInputElement;
    const idInput = screen.getByPlaceholderText('Ej: 900123456') as HTMLInputElement;
    const telInput = screen.getByTestId('input-client-telefono') as HTMLInputElement;
    const emailInput = screen.getByPlaceholderText('compras@cliente.com') as HTMLInputElement;

    fireEvent.change(nombreInput, { target: { value: '  MARISCOS DEL CARIBE SAS  ' } });
    fireEvent.change(idInput, { target: { value: '900123456' } });
    fireEvent.change(telInput, { target: { value: '  3109876543  ' } });
    fireEvent.change(emailInput, { target: { value: '  VENTAS@MARISCOS.CO  ' } });

    const btnSave = screen.getByTestId('btn-save-client-changes');
    expect(btnSave).not.toBeDisabled();
    fireEvent.click(btnSave);

    const savedClientes = useClientStore.getState().clientes;
    expect(savedClientes.length).toBeGreaterThanOrEqual(1);
    const created = savedClientes.find((c) => c.identificacion === '900123456');
    expect(created).toBeDefined();
    expect(created?.nombre).toBe('Mariscos del Caribe Sas');
    expect(created?.telefono).toBe('+57 310 987 6543');
    expect(created?.email).toBe('ventas@mariscos.co');
  });
});
