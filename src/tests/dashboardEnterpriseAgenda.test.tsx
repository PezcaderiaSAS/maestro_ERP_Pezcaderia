import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import * as fs from 'fs';
import * as path from 'path';
import { startOfDay, addDays, subDays, format } from 'date-fns';
import { CalendarGrid } from '../views/dashboard/CalendarGrid';
import DashboardView from '../views/DashboardView';
import { useExpenseStore } from '../store/useExpenseStore';
import { useARStore } from '../store/useARStore';
import { usePurchaseStore } from '../store/usePurchaseStore';
import { useEmployeeStore } from '../store/useEmployeeStore';
import type { CalendarEvent } from '../types/calendar.types';

function makeLocalMockEvents(): CalendarEvent[] {
  const today = startOfDay(new Date());
  return [
    {
      id: 'evt-today-1',
      title: 'Pago Nómina Quincenal',
      date: today,
      amount: 1850000,
      category: 'PAYROLL',
      isPaid: false,
      referenceId: 'NOM-101',
      entityName: 'Equipo Operativo',
    },
    {
      id: 'evt-week-1',
      title: 'Factura Proveedor Frío',
      date: addDays(today, 3),
      amount: 640000,
      category: 'ACCOUNTS_PAYABLE',
      isPaid: false,
      referenceId: 'CXP-204',
      entityName: 'Hielos del Norte S.A.',
    },
    {
      id: 'evt-far-1',
      title: 'Renovación Licencia Anual',
      date: addDays(today, 15),
      amount: 920000,
      category: 'UTILITY_BILL',
      isPaid: false,
      referenceId: 'UTL-305',
      entityName: 'Alcaldía Municipal',
    },
    {
      id: 'evt-overdue-1',
      title: 'Cobro Cartera Restaurante',
      date: subDays(today, 2),
      amount: 430000,
      category: 'ACCOUNTS_RECEIVABLE',
      isPaid: false,
      referenceId: 'CXC-088',
      entityName: 'Restaurante Bahía',
    },
    {
      id: 'evt-overdue-paid',
      title: 'Servicio Energía Pagado',
      date: subDays(today, 4),
      amount: 210000,
      category: 'UTILITY_BILL',
      isPaid: true,
      referenceId: 'UTL-012',
      entityName: 'ESSA',
    },
  ];
}

describe('TASK-066-19 (ERP-UX-019 / CH-CLR-02): Agenda de Obligaciones 65/35 en Dark Mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useExpenseStore.setState({ gastos: [] });
    useARStore.setState({ cartera: [] });
    usePurchaseStore.setState({ cuentasPorPagar: [] });
    useEmployeeStore.setState({ nominas: [] });
  });

  it('1. Erradica el bloque mensual blanco (#FFFFFF / bg-white) en CalendarGrid y EventSidePanel', () => {
    const rootDir = path.resolve(__dirname, '../..');
    const calendarSrc = fs.readFileSync(
      path.join(rootDir, 'src/views/dashboard/CalendarGrid.tsx'),
      'utf-8'
    );
    const sidePanelSrc = fs.readFileSync(
      path.join(rootDir, 'src/views/dashboard/EventSidePanel.tsx'),
      'utf-8'
    );

    expect(calendarSrc).not.toMatch(/\bbg-white\b|#FFFFFF/i);
    expect(sidePanelSrc).not.toMatch(/\bbg-white\b|\bbg-slate-50\b|#FFFFFF/i);

    render(<CalendarGrid events={makeLocalMockEvents()} onSelectEvent={vi.fn()} />);

    const split = screen.getByTestId('dashboard-agenda-split');
    expect(split).toBeInTheDocument();
    expect(screen.getByTestId('agenda-obligations-panel')).toBeInTheDocument();
    expect(screen.getByTestId('agenda-mini-calendar')).toBeInTheDocument();
  });

  it('2. Pestañas Hoy, Próximos 7 días y Vencidas filtran correctamente en hora local y notifican onSelectEvent', () => {
    const events = makeLocalMockEvents();
    const onSelectEvent = vi.fn();

    render(<CalendarGrid events={events} onSelectEvent={onSelectEvent} />);

    const tabToday = screen.getByTestId('agenda-tab-today');
    const tabWeek = screen.getByTestId('agenda-tab-week');
    const tabOverdue = screen.getByTestId('agenda-tab-overdue');

    expect(tabToday).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Pago Nómina Quincenal')).toBeInTheDocument();
    expect(screen.queryByText('Factura Proveedor Frío')).not.toBeInTheDocument();
    expect(screen.queryByText('Cobro Cartera Restaurante')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('agenda-item-evt-today-1'));
    expect(onSelectEvent).toHaveBeenCalledWith(expect.objectContaining({ id: 'evt-today-1' }));

    fireEvent.click(tabWeek);
    expect(tabWeek).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Pago Nómina Quincenal')).toBeInTheDocument();
    expect(screen.getByText('Factura Proveedor Frío')).toBeInTheDocument();
    expect(screen.queryByText('Renovación Licencia Anual')).not.toBeInTheDocument();
    expect(screen.queryByText('Cobro Cartera Restaurante')).not.toBeInTheDocument();

    fireEvent.click(tabOverdue);
    expect(tabOverdue).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Cobro Cartera Restaurante')).toBeInTheDocument();
    expect(screen.queryByText('Servicio Energía Pagado')).not.toBeInTheDocument();
  });

  it('3. Muestra estado vacío compacto cuando no hay obligaciones hoy con acción rápida a Próximos 7 días', () => {
    const today = startOfDay(new Date());
    const onlyWeekEvent: CalendarEvent[] = [
      {
        id: 'evt-week-only',
        title: 'Compra Pescado Fresco',
        date: addDays(today, 2),
        amount: 500000,
        category: 'ACCOUNTS_PAYABLE',
        isPaid: false,
        referenceId: 'OC-50',
        entityName: 'Muelle Pacífico',
      },
    ];

    render(<CalendarGrid events={onlyWeekEvent} onSelectEvent={vi.fn()} />);

    const emptyState = screen.getByTestId('agenda-empty-state');
    expect(emptyState).toBeInTheDocument();
    const quickBtn = within(emptyState).getByRole('button', { name: /Próximos 7 días/i });
    fireEvent.click(quickBtn);

    expect(screen.getByText('Compra Pescado Fresco')).toBeInTheDocument();
  });

  it('4. Mini-calendario destaca hoy, filtra por fecha al clic y abre vista mensual completa en Dark Mode', () => {
    const events = makeLocalMockEvents();
    const targetDay = addDays(startOfDay(new Date()), 3);

    render(<CalendarGrid events={events} onSelectEvent={vi.fn()} />);

    const todayCell = screen.getByTestId('mini-cal-today');
    expect(todayCell).toBeInTheDocument();
    expect(todayCell.className).toMatch(/sky/);

    // Si +3 días cae dentro del mes mostrado, debe filtrar al hacer clic
    const dayTestId = `mini-cal-day-${format(targetDay, 'yyyy-MM-dd')}`;
    const targetDayBtn = screen.queryByTestId(dayTestId);
    if (targetDayBtn) {
      fireEvent.click(targetDayBtn);
      expect(screen.getByText('Factura Proveedor Frío')).toBeInTheDocument();
      const resetBtn = screen.getByTestId('btn-reset-agenda-today');
      fireEvent.click(resetBtn);
      expect(screen.getByText('Pago Nómina Quincenal')).toBeInTheDocument();
    }

    const fullCalBtn = screen.getByTestId('btn-toggle-full-calendar');
    fireEvent.click(fullCalBtn);

    const modal = screen.getByTestId('full-calendar-modal');
    expect(modal).toBeInTheDocument();
    expect(modal.className).not.toMatch(/\bbg-white\b/);

    fireEvent.click(screen.getByRole('button', { name: /Cerrar calendario completo/i }));
    expect(screen.queryByTestId('full-calendar-modal')).not.toBeInTheDocument();
  });

  it('5. DashboardView integra EventSidePanel en Dark Mode al seleccionar una obligación de hoy', () => {
    const todayStr = format(startOfDay(new Date()), 'yyyy-MM-dd');
    useARStore.setState({
      cartera: [
        {
          id: 'FAC-900',
          ventaId: 'V-900',
          clienteId: 'CLI-1',
          clienteNombre: 'Hotel Caribe',
          fechaEmision: todayStr,
          fechaVencimiento: todayStr,
          total: 750000,
          abono: 0,
          saldo: 750000,
          estado: 'PENDIENTE',
        } as any,
      ],
    });

    render(<DashboardView />);

    const split = screen.getByTestId('dashboard-agenda-split');
    expect(split).toBeInTheDocument();

    fireEvent.click(screen.getByText(/Cobro Factura FAC-900/i));

    const sidePanel = document.getElementById('event-side-panel');
    expect(sidePanel).toBeInTheDocument();
    const sideCard = within(sidePanel!).getByTestId('event-side-panel-card');
    expect(sideCard.className).not.toMatch(/\bbg-white\b/);
    expect(sideCard.className).toMatch(/bg-\[#111827\]/);
  });
});
