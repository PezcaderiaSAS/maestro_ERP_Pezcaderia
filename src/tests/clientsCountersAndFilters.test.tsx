import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import ClientsView from '../views/ClientsView';
import { useClientStore, setClientDataService } from '../store/useClientStore';
import { useARStore } from '../store/useARStore';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import { Cliente } from '../types/erp.types';
import { InvoiceAR } from '../store/useARStore';

// Mock dependencies
vi.mock('../services/syncService', () => ({
  syncService: {
    addPendingSync: vi.fn(),
  },
}));

vi.mock('../services/clientSanitizer', () => ({
  sanitizeClientsBatch: vi.fn((clients) => ({
    validClients: clients,
    quarantined: [],
    fixedCount: 0,
    dedupedCount: 0,
    totalOriginal: clients.length,
  })),
  sanitizeSingleClient: vi.fn((client) => ({
    status: 'VALID',
    client,
    issues: [],
  })),
}));

const mockClientes: Cliente[] = [
  {
    id: 'cli-test-1',
    nombre: 'Distribuidora del Caribe SAS',
    identificacion: '900111222',
    tipoIdentificacion: 'NIT',
    tipoPersona: 'JURIDICA',
    telefono: '3001234567',
    email: 'contacto@caribe.com',
    direccion: 'Calle 10 # 20-30',
    ciudad: 'Barranquilla',
    tipoPrecio: 'MAYORISTA',
    cupoCredito: 10000000,
    activo: true,
  },
  {
    id: 'cli-test-2',
    nombre: 'Restaurante Mar y Sabor',
    identificacion: '900333444',
    tipoIdentificacion: 'NIT',
    tipoPersona: 'JURIDICA',
    telefono: '3109876543',
    email: 'compras@marysabor.com',
    direccion: 'Cra 15 # 45-60',
    ciudad: 'Bucaramanga',
    tipoPrecio: 'RESTAURANTE',
    cupoCredito: 5000000,
    activo: true,
  },
  {
    id: 'cli-test-3',
    nombre: 'Juan Carlos Pérez',
    identificacion: '1098765432',
    tipoIdentificacion: 'CC',
    tipoPersona: 'NATURAL',
    telefono: '3205557788',
    email: 'juan.perez@gmail.com',
    direccion: 'Diag 32 # 12-14',
    ciudad: 'Floridablanca',
    tipoPrecio: 'POS',
    cupoCredito: 1000000,
    activo: false,
  },
];

const mockCartera: InvoiceAR[] = [
  {
    id: 'inv-1',
    clienteId: 'cli-test-1',
    clienteNombre: 'Distribuidora del Caribe SAS',
    clienteIdentificacion: '900111222',
    fecha: '2026-11-01',
    fechaVencimiento: '2026-11-30',
    total: 2500000,
    saldo: 1500000,
    pagado: 1000000,
    pagos: [],
  },
];

describe('ClientsView — Contador de Resultados y Filtros Útiles (TASK-066-51 / CH-CLI-13)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setClientDataService({
      getAll: vi.fn().mockResolvedValue(mockClientes),
      getById: vi.fn().mockImplementation((id: string) => Promise.resolve(mockClientes.find(c => c.id === id) || null)),
      create: vi.fn().mockImplementation((item: any) => Promise.resolve(item)),
      update: vi.fn().mockImplementation((id: string, item: any) => Promise.resolve(item)),
      delete: vi.fn().mockResolvedValue(true),
    } as any);

    useAuthStore.setState({
      currentUser: { id: 'usr-admin', name: 'Administrador General', rol: 'admin' } as any,
      activeTenant: { id: 'ferreteria_josase', name: 'Ferretería Josase' } as any,
    });
    useAppStore.setState({ userRole: 'admin', currentView: 'clientes' });
    useClientStore.setState({
      clientes: [...mockClientes],
    });
    useARStore.setState({
      cartera: [...mockCartera],
    });
  });

  it('1. Renderiza contador total inicial con formato "Mostrando X de Y clientes"', () => {
    render(<ClientsView />);
    const counterEl = screen.getByTestId('clients-counter');
    expect(counterEl).toBeInTheDocument();
    expect(counterEl).toHaveTextContent(/Mostrando 3 de 3 clientes/i);
  });

  it('2. Filtra por Estado Cartera (CON_DEUDA vs SIN_DEUDA) y actualiza el contador dinámico', async () => {
    render(<ClientsView />);
    const carteraSelect = screen.getByTestId('select-filter-cartera');
    expect(carteraSelect).toBeInTheDocument();

    // Filtrar solo con deuda
    fireEvent.change(carteraSelect, { target: { value: 'CON_DEUDA' } });
    const counterConDeuda = screen.getByTestId('clients-counter');
    expect(counterConDeuda).toHaveTextContent(/Mostrando 1 de 3 clientes/i);
    expect(screen.getByText('Distribuidora del Caribe SAS')).toBeInTheDocument();
    expect(screen.queryByText('Restaurante Mar y Sabor')).not.toBeInTheDocument();

    // Filtrar sin deuda
    fireEvent.change(carteraSelect, { target: { value: 'SIN_DEUDA' } });
    const counterSinDeuda = screen.getByTestId('clients-counter');
    expect(counterSinDeuda).toHaveTextContent(/Mostrando 2 de 3 clientes/i);
    expect(screen.queryByText('Distribuidora del Caribe SAS')).not.toBeInTheDocument();
    expect(screen.getByText('Restaurante Mar y Sabor')).toBeInTheDocument();
    expect(screen.getByText('Juan Carlos Pérez')).toBeInTheDocument();
  });

  it('3. Filtra por Lista de Precios / Tarifa (POS, RESTAURANTE, MAYORISTA)', async () => {
    render(<ClientsView />);
    const priceSelect = screen.getByTestId('select-filter-price');
    expect(priceSelect).toBeInTheDocument();

    // Filtrar Mayorista
    fireEvent.change(priceSelect, { target: { value: 'MAYORISTA' } });
    expect(screen.getByTestId('clients-counter')).toHaveTextContent(/Mostrando 1 de 3 clientes/i);
    expect(screen.getByText('Distribuidora del Caribe SAS')).toBeInTheDocument();
    expect(screen.queryByText('Restaurante Mar y Sabor')).not.toBeInTheDocument();

    // Filtrar Restaurante
    fireEvent.change(priceSelect, { target: { value: 'RESTAURANTE' } });
    expect(screen.getByTestId('clients-counter')).toHaveTextContent(/Mostrando 1 de 3 clientes/i);
    expect(screen.getByText('Restaurante Mar y Sabor')).toBeInTheDocument();
    expect(screen.queryByText('Distribuidora del Caribe SAS')).not.toBeInTheDocument();
  });

  it('4. Filtra por Estado de Actividad (ACTIVOS vs INACTIVOS)', async () => {
    render(<ClientsView />);
    const statusSelect = screen.getByTestId('select-filter-status');
    expect(statusSelect).toBeInTheDocument();

    // Solo Activos
    fireEvent.change(statusSelect, { target: { value: 'ACTIVOS' } });
    expect(screen.getByTestId('clients-counter')).toHaveTextContent(/Mostrando 2 de 3 clientes/i);
    expect(screen.queryByText('Juan Carlos Pérez')).not.toBeInTheDocument();

    // Solo Inactivos
    fireEvent.change(statusSelect, { target: { value: 'INACTIVOS' } });
    expect(screen.getByTestId('clients-counter')).toHaveTextContent(/Mostrando 1 de 3 clientes/i);
    expect(screen.getByText('Juan Carlos Pérez')).toBeInTheDocument();
    expect(screen.queryByText('Distribuidora del Caribe SAS')).not.toBeInTheDocument();
  });

  it('5. Filtra por Tipo de Persona (NATURAL vs JURIDICA)', async () => {
    render(<ClientsView />);
    const personTypeSelect = screen.getByTestId('select-filter-person-type');
    expect(personTypeSelect).toBeInTheDocument();

    // Solo Personas Naturales
    fireEvent.change(personTypeSelect, { target: { value: 'NATURAL' } });
    expect(screen.getByTestId('clients-counter')).toHaveTextContent(/Mostrando 1 de 3 clientes/i);
    expect(screen.getByText('Juan Carlos Pérez')).toBeInTheDocument();
    expect(screen.queryByText('Distribuidora del Caribe SAS')).not.toBeInTheDocument();

    // Solo Personas Jurídicas
    fireEvent.change(personTypeSelect, { target: { value: 'JURIDICA' } });
    expect(screen.getByTestId('clients-counter')).toHaveTextContent(/Mostrando 2 de 3 clientes/i);
    expect(screen.getByText('Distribuidora del Caribe SAS')).toBeInTheDocument();
    expect(screen.getByText('Restaurante Mar y Sabor')).toBeInTheDocument();
  });

  it('6. El botón Limpiar Filtros aparece cuando hay filtros activos y restablece todos los filtros', async () => {
    render(<ClientsView />);

    // Inicialmente no hay filtros activos, el botón limpiar no debe estar presente
    expect(screen.queryByTestId('btn-clear-filters')).not.toBeInTheDocument();

    // Aplicar filtro de cartera
    const carteraSelect = screen.getByTestId('select-filter-cartera');
    fireEvent.change(carteraSelect, { target: { value: 'CON_DEUDA' } });

    // Ahora debe aparecer el botón limpiar
    const clearBtn = screen.getByTestId('btn-clear-filters');
    expect(clearBtn).toBeInTheDocument();
    expect(screen.getByTestId('clients-counter')).toHaveTextContent(/Mostrando 1 de 3 clientes/i);

    // Clic en limpiar
    fireEvent.click(clearBtn);

    // Los filtros deben volver a su estado inicial
    expect(screen.getByTestId('clients-counter')).toHaveTextContent(/Mostrando 3 de 3 clientes/i);
    expect(screen.queryByTestId('btn-clear-filters')).not.toBeInTheDocument();
    expect((screen.getByTestId('select-filter-cartera') as HTMLSelectElement).value).toBe('TODOS');
  });
});
