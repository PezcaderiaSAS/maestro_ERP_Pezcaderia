// src/tests/clientsVirtualListPerformance.test.tsx
// Test Suite TDD para TASK-066-41 / ERP-UX-041:
// Paginación rápida y virtualización en lista maestra de clientes (3.000+ clientes)
// manteniendo <= 30 tarjetas activas en el DOM y filtrado/búsqueda en < 250ms.

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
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

function buildClientesDataset(count: number): Cliente[] {
  return Array.from({ length: count }, (_, i) => {
    const isTarget = i === count - 1;
    return {
      id: `cli-${i}`,
      nombre: isTarget
        ? `Ferretería Industrial del Sur #${i}`
        : `Cliente Comercial Ferretero #${i}`,
      identificacion: isTarget ? '900993499' : String(800000000 + i),
      tipoIdentificacion: 'NIT',
      tipoPersona: 'JURIDICA',
      direccion: `Cra ${i % 100} # ${(i % 50) + 1}`,
      telefono: `300${String(1000000 + i).slice(-7)}`,
      email: `cliente${i}@josase.test`,
      ciudad: 'Bucaramanga',
      tipoPrecio: i % 3 === 0 ? 'MAYORISTA' : 'POS',
      encargadoCompras: `Contacto ${i}`,
      cupoCredito: (i % 10) * 500000,
      activo: i % 20 !== 0,
    };
  });
}

function getRenderedClientCards(container: HTMLElement): NodeListOf<Element> {
  return container.querySelectorAll(
    '[data-testid^="client-card-"]:not([data-testid^="client-card-name-"])'
  );
}

describe('TASK-066-41 / ERP-UX-041: Virtualización y Paginación Rápida en Lista de Clientes (3.000+)', () => {
  const clientesSeed = buildClientesDataset(3500);

  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({ userRole: 'admin', currentView: 'clientes' });
    useClientStore.setState({ clientes: clientesSeed });
    useOrderStore.setState({ ventas: [] });
    useARStore.setState({ cartera: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('1. Estrés 3.500 clientes (render inicial): virtualiza la lista manteniendo > 0 y <= 30 tarjetas en DOM', () => {
    const { container } = render(<ClientsView />);

    const virtualList = screen.getByTestId('virtual-client-list');
    expect(virtualList).toBeInTheDocument();

    const cards = getRenderedClientCards(container);
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.length).toBeLessThanOrEqual(30);

    // El primer cliente está en el viewport inicial y el último (#3499) no ha sido montado al DOM
    expect(screen.getByTestId('client-card-cli-0')).toBeInTheDocument();
    expect(screen.queryByTestId('client-card-cli-3499')).toBeNull();
  });

  it('2. Reciclaje DOM con scroll profundo y paginación rápida: mantiene <= 30 tarjetas y navega entre páginas', () => {
    const { container } = render(<ClientsView />);

    const virtualList = screen.getByTestId('virtual-client-list');
    fireEvent.scroll(virtualList, { target: { scrollTop: 54000 } });

    expect(screen.queryByTestId('client-card-cli-0')).toBeNull();
    expect(screen.getByTestId('client-card-cli-500')).toBeInTheDocument();

    const cardsAfterScroll = getRenderedClientCards(container);
    expect(cardsAfterScroll.length).toBeGreaterThan(0);
    expect(cardsAfterScroll.length).toBeLessThanOrEqual(30);

    // Volver al inicio y probar paginación rápida (bloques de 30 ítems)
    fireEvent.scroll(virtualList, { target: { scrollTop: 0 } });
    expect(screen.getByTestId('client-card-cli-0')).toBeInTheDocument();

    const nextPageBtn = screen.getByTestId('btn-clients-next-page');
    fireEvent.click(nextPageBtn);

    expect(screen.queryByTestId('client-card-cli-0')).toBeNull();
    expect(screen.getByTestId('client-card-cli-30')).toBeInTheDocument();
    expect(getRenderedClientCards(container).length).toBeLessThanOrEqual(30);

    const prevPageBtn = screen.getByTestId('btn-clients-prev-page');
    fireEvent.click(prevPageBtn);

    expect(screen.getByTestId('client-card-cli-0')).toBeInTheDocument();
    expect(getRenderedClientCards(container).length).toBeLessThanOrEqual(30);
  });

  it('3. Búsqueda en < 250ms sobre 3.500 clientes, reinicio de scroll y selección de ficha', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const { container } = render(<ClientsView />);

    // Simular scroll profundo previo para verificar que al filtrar se reinicia scrollTop
    const virtualList = screen.getByTestId('virtual-client-list');
    fireEvent.scroll(virtualList, { target: { scrollTop: 54000 } });
    expect(screen.queryByTestId('client-card-cli-3499')).toBeNull();

    const searchInput = screen.getByPlaceholderText('Buscar cliente...');
    fireEvent.change(searchInput, { target: { value: '900993499' } });

    const startTime = performance.now();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    const elapsedMs = performance.now() - startTime;

    expect(elapsedMs).toBeLessThan(250);
    expect(getRenderedClientCards(container).length).toBe(1);

    const targetCard = screen.getByTestId('client-card-cli-3499');
    expect(targetCard).toBeInTheDocument();

    fireEvent.click(targetCard);
    const profileHeader = screen.getByTestId('client-profile-header');
    expect(profileHeader).toHaveTextContent('Ferretería Industrial del Sur #3499');
  });

  it('4. Estado vacío tras búsqueda sin coincidencias muestra mensaje sin tarjetas en DOM', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const { container } = render(<ClientsView />);

    const searchInput = screen.getByPlaceholderText('Buscar cliente...');
    fireEvent.change(searchInput, { target: { value: 'ZZZ-INEXISTENTE-999' } });

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(screen.getByText('No se encontraron clientes.')).toBeInTheDocument();
    expect(getRenderedClientCards(container).length).toBe(0);
  });
});
