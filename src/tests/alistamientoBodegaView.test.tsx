import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AlistamientoBodegaView } from '../views/inventory/AlistamientoBodegaView';
import { useOrderStore } from '../store/useOrderStore';
import { useAppStore } from '../store/useAppStore';

describe('AlistamientoBodegaView EmptyState (TASK-067-50)', () => {
  beforeEach(() => {
    useOrderStore.setState({ ventas: [] });
    useAppStore.setState({ currentView: 'alistamiento' });
    window.location.hash = '#/alistamiento';
  });

  it('renderiza EmptyState con SVG opacity-50, subtítulo y CTAs min-h-[44px] que disparan Recargar y Ver Despachos', () => {
    const refreshSpy = vi.fn();
    window.addEventListener('orders-refresh-requested', refreshSpy);

    render(<AlistamientoBodegaView />);

    expect(screen.getByTestId('alistamiento-empty-state')).toBeInTheDocument();
    const iconWrap = screen.getByTestId('alistamiento-empty-state-icon');
    expect(iconWrap.className).toContain('opacity-50');
    expect(iconWrap.querySelector('svg')).toBeTruthy();
    expect(screen.getByText('No hay pedidos pendientes')).toBeInTheDocument();
    expect(
      screen.getByText('Todos los pedidos han sido alistados o no hay nuevos pedidos creados.')
    ).toBeInTheDocument();

    const reloadBtn = screen.getByTestId('alistamiento-empty-reload-btn');
    const dispatchesBtn = screen.getByTestId('alistamiento-empty-dispatches-btn');
    expect(reloadBtn).toHaveTextContent('Recargar');
    expect(dispatchesBtn).toHaveTextContent('Ver Despachos');
    expect(reloadBtn.className).toContain('min-h-[44px]');
    expect(dispatchesBtn.className).toContain('min-h-[44px]');

    fireEvent.click(reloadBtn);
    expect(refreshSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(dispatchesBtn);
    expect(useAppStore.getState().currentView).toBe('despachos');
    expect(window.location.hash).toBe('#/despachos');

    window.removeEventListener('orders-refresh-requested', refreshSpy);
  });
});
