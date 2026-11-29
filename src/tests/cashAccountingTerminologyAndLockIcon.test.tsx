// src/tests/cashAccountingTerminologyAndLockIcon.test.tsx
// Test Suite TDD para TASK-066-38 / ERP-UX-038:
// 1. Corregir jerga ('Mover Plata entre Cajas') por terminología contable profesional ('Traslado entre Cajas').
// 2. Reemplazar icono de apagado de energía (Power / ⏻) en 'Cerrar Turno' por un candado (Lock).

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import CashFlowView from '../views/cash/CashFlowView';
import { cashService } from '../services/cashService';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';

describe('TASK-066-38 / ERP-UX-038: Terminología Contable y Candado en Cierre de Turno', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      activeTenant: { id: 'ten-cash-test', razonSocial: 'La Pezcadería' } as any,
      currentUser: { id: 'usr-caj-1', rol: 'cajero', nombre: 'Cajero Principal' } as any,
    });
    useAppStore.setState({
      userRole: 'cajero' as any,
      currentUser: { id: 'usr-caj-1', rol: 'cajero', nombre: 'Cajero Principal' } as any,
    });

    vi.spyOn(cashService, 'getCajas').mockReturnValue([
      { id: 'CAJA-1', nombre: 'Caja Principal', bodegaId: 'bod-1', activa: true } as any,
      { id: 'CAJA-2', nombre: 'Caja Secundaria', bodegaId: 'bod-1', activa: true } as any,
    ]);
    vi.spyOn(cashService, 'getTurnos').mockReturnValue([
      {
        id: 'turno-1',
        cajaId: 'CAJA-1',
        estado: 'ABIERTO',
        cajeroId: 'usr-caj-1',
        baseInicial: 100000,
        fechaApertura: new Date().toISOString(),
        saldoTeoricoGlobal: 100000,
      } as any,
    ]);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([]);
  });

  it('1. En modo Multi-Caja el botón de traslado muestra "Traslado entre Cajas" y nunca "Mover Plata"', () => {
    render(<CashFlowView />);

    const btnTraslado = screen.getByTestId('btn-traslado-dinero');
    expect(btnTraslado).toBeInTheDocument();
    expect(btnTraslado).toHaveTextContent('Traslado entre Cajas');
    expect(btnTraslado.textContent).not.toMatch(/Mover Plata/i);
  });

  it('2. El botón "Cerrar Turno (Arqueo Ciego)" usa el icono Lock (candado) y no Power (apagado)', () => {
    render(<CashFlowView />);

    const btnCierre = screen.getByTestId('btn-cierre-caja');
    expect(btnCierre).toBeInTheDocument();
    expect(btnCierre).toHaveTextContent('Cerrar Turno (Arqueo Ciego)');
    expect(btnCierre.querySelector('.lucide-lock')).not.toBeNull();
    expect(btnCierre.querySelector('.lucide-power')).toBeNull();
  });

  it('3. Cuando la caja está cerrada, "Abrir Turno Manual" usa Unlock y no Power', () => {
    vi.spyOn(cashService, 'getTurnos').mockReturnValue([]);
    render(<CashFlowView />);

    const btnAbrir = screen.getByTestId('btn-abrir-turno');
    expect(btnAbrir).toBeInTheDocument();
    expect(btnAbrir.querySelector('.lucide-unlock')).not.toBeNull();
    expect(btnAbrir.querySelector('.lucide-power')).toBeNull();
  });
});
