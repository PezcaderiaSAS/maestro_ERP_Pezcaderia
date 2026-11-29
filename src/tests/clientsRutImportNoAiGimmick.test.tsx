// src/tests/clientsRutImportNoAiGimmick.test.tsx
// Test Suite TDD para TASK-066-52 / ERP-UX-052:
// Reemplazar botón gimmick 'Autocompletar IA / Smart Fill' por 'Importar datos desde RUT (PDF)'
// con icono formal de documento técnico (FileText), eliminando destellos genéricos de IA (Sparkles).

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ClientsView from '../views/ClientsView';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import { useClientStore } from '../store/useClientStore';

describe('TASK-066-52 / ERP-UX-052: Importar datos desde RUT (PDF) sin Gimmicks de IA', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      activeTenant: { id: 'ten-clients-rut', razonSocial: 'La Pezcadería' } as any,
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

  it('1. ClientsView renderiza "Importar datos desde RUT (PDF)" con icono FileText y sin Sparkles ni "Smart Fill"', () => {
    render(<ClientsView />);

    const btnImport = screen.getByTestId('btn-import-rut-pdf');
    expect(btnImport).toBeInTheDocument();
    expect(btnImport).toHaveTextContent('Importar datos desde RUT (PDF)');
    expect(btnImport.querySelector('.lucide-file-text')).not.toBeNull();
    expect(btnImport.querySelector('.lucide-sparkles')).toBeNull();

    expect(screen.queryByText(/Autocompletar IA/i)).toBeNull();
    expect(screen.queryByText(/Smart Fill/i)).toBeNull();
  });

  it('2. Al abrir el modal de importación de RUT, no muestra terminología de "IA mágica" ni iconos Sparkles', () => {
    render(<ClientsView />);

    fireEvent.click(screen.getByTestId('btn-import-rut-pdf'));

    expect(screen.getByRole('heading', { name: /Importar datos desde RUT \(PDF\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Extraer Datos del RUT/i })).toBeInTheDocument();
    expect(screen.queryByText(/Autocompletar Inteligente/i)).toBeNull();
    expect(document.querySelector('.lucide-sparkles')).toBeNull();
  });
});
