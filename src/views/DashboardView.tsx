import { ReactNode, useState } from 'react';
import { DollarSign, ShoppingBag, Wallet, RefreshCw } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useOrderStore } from '../store/useOrderStore';
import { useReturnStore } from '../store/useReturnStore';
import { calculateDashboardMetrics } from '../services/metricsService';
import { cashService } from '../services/cashService';
import { useCalendarEvents } from '../services/calendarService';
import { CalendarGrid } from './dashboard/CalendarGrid';
import { EventSidePanel } from './dashboard/EventSidePanel';
import { ExecutiveTrafficLightWidget } from './dashboard/components/ExecutiveTrafficLightWidget';
import type { CalendarEvent } from '../types/calendar.types';

interface MetricCardProps {
  title: string;
  value: string;
  change: string;
  positive: boolean;
  icon: ReactNode;
  iconTheme?: 'emerald' | 'blue' | 'purple' | 'rose' | 'neutral';
  testId?: string;
}

function MetricCard({ title, value, change, positive, icon, iconTheme = 'emerald', testId }: MetricCardProps) {
  const themeStyles = {
    emerald: {
      iconBg: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
      badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
      value: 'text-white',
    },
    blue: {
      iconBg: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
      badge: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
      value: 'text-white',
    },
    purple: {
      iconBg: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
      badge: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
      value: 'text-white',
    },
    rose: {
      iconBg: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
      badge: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
      value: 'text-rose-300',
    },
    neutral: {
      iconBg: 'bg-slate-800/80 text-[#94A3B8] border-slate-700/80',
      badge: 'bg-slate-800/80 text-[#94A3B8] border-slate-700/80',
      value: 'text-[#94A3B8]',
    },
  }[iconTheme];

  return (
    <div
      data-testid={testId}
      className="bg-slate-900/85 backdrop-blur-2xl rounded-xl border border-white/12 shadow-md hover:border-cyan-500/40 transition-all p-3.5 flex flex-col justify-between gap-2.5 text-white"
    >
      <div className="flex justify-between items-start">
        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{title}</span>
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center border shadow-xs ${themeStyles.iconBg}`}>
          {icon}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <span
          data-testid={testId ? `${testId}-value` : undefined}
          className={`text-xl sm:text-2xl font-black font-sans tabular-nums tracking-tight ${themeStyles.value}`}
        >
          {value}
        </span>
        <div className="flex items-center gap-1">
          <span
            data-testid={testId ? `${testId}-badge` : undefined}
            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border flex items-center gap-1 font-sans ${themeStyles.badge}`}
          >
            {change}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function DashboardView({
  ventas: propVentas,
  parametros: _parametros = {},
  devoluciones: propDevoluciones,
}: any) {
  const setView = useAppStore((s) => s.setCurrentView);
  const storeVentas = useOrderStore((s) => s.ventas);
  const storeDevoluciones = useReturnStore((s) => s.devoluciones);
  const ventas = propVentas !== undefined ? propVentas : storeVentas;
  const devoluciones = propDevoluciones !== undefined ? propDevoluciones : storeDevoluciones;

  // Métricas financieras
  const {
    totalSalesToday,
    salesTodayCount,
    isolatedCajaFisica,
    totalDigitalSales,
    totalDevoluciones
  } = calculateDashboardMetrics(ventas, devoluciones);

  // Hook del adaptador de calendario
  const calendarEvents = useCalendarEvents();
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);

  const handleProcessAction = (event: CalendarEvent) => {
    // Redirigir según el tipo de obligación
    switch (event.category) {
      case 'PAYROLL':
        setView('rrhh');
        break;
      case 'ACCOUNTS_PAYABLE':
        setView('compras');
        break;
      case 'ACCOUNTS_RECEIVABLE':
        setView('clientes');
        break;
      default:
        // default fallback
        break;
    }
  };

  return (
    <div className="animate-fade-in flex flex-col gap-2.5 md:gap-3 p-1 md:p-2 min-h-full pb-4">

      {/* Encabezado Compacto */}
      <div className="flex items-center justify-between pb-0.5">
        <div>
          <span className="text-[10px] md:text-xs font-extrabold uppercase tracking-wider text-slate-400">
            Resumen Ejecutivo & Agenda Operativa
          </span>
          <h2 className="text-lg md:text-xl font-black tracking-tight text-white m-0">
            Panel de Control y Obligaciones
          </h2>
        </div>
      </div>

      {/* Semáforo Operativo Ejecutivo (TASK-018-11) */}
      <ExecutiveTrafficLightWidget
        cajaDisponibleOverride={
          cashService.getTurnos().some((t) => t.estado === 'ABIERTO')
            ? undefined
            : isolatedCajaFisica > 0
              ? isolatedCajaFisica
              : undefined
        }
      />

      {/* Grid de Metricas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 md:gap-3">
        <MetricCard
          testId="metric-ventas-dia"
          title="Ventas del Día"
          value={`$${totalSalesToday.toLocaleString('es-CO')}`}
          change={`${salesTodayCount} transacciones`}
          positive={totalSalesToday > 0}
          iconTheme="emerald"
          icon={<DollarSign size={16} />}
        />
        <MetricCard
          testId="metric-caja-chica"
          title="Caja Chica (Efectivo Neto)"
          value={`$${isolatedCajaFisica.toLocaleString('es-CO')}`}
          change="Ventas físicas en mostrador"
          positive={true}
          iconTheme="blue"
          icon={<Wallet size={16} />}
        />
        <MetricCard
          testId="metric-canales-digitales"
          title="Canales Digitales (Shopify/Rappi)"
          value={`$${totalDigitalSales.toLocaleString('es-CO')}`}
          change="Canales e-commerce sincronizados"
          positive={totalDigitalSales > 0}
          iconTheme="purple"
          icon={<ShoppingBag size={16} />}
        />
        <MetricCard
          testId="metric-card-credit-notes"
          title="Notas de Crédito Hoy"
          value={`$${totalDevoluciones.toLocaleString('es-CO')}`}
          change={totalDevoluciones > 0 ? 'Cancelaciones de pedido' : 'Sin devoluciones hoy'}
          positive={false}
          iconTheme={totalDevoluciones > 0 ? 'rose' : 'neutral'}
          icon={<RefreshCw size={16} />}
        />
      </div>

      {/* Split-View Agenda de Obligaciones 65% / 35% + Detalle (TASK-066-19) */}
      <div
        className={`grid gap-3 md:gap-4 transition-all duration-300 ${selectedEvent ? 'grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px]' : 'grid-cols-1'
          }`}
      >
        <div className="flex flex-col min-w-0">
          <CalendarGrid
            events={calendarEvents}
            onSelectEvent={(evt) => {
              setSelectedEvent(evt);
              if (window.innerWidth < 1280) {
                setTimeout(() => {
                  document.getElementById('event-side-panel')?.scrollIntoView({ behavior: 'smooth' });
                }, 100);
              }
            }}
            selectedEventId={selectedEvent?.id}
          />
        </div>

        {/* Derecha: Side Panel dinámico en Dark Mode */}
        {selectedEvent && (
          <div id="event-side-panel" className="flex flex-col min-w-0">
            <EventSidePanel
              event={selectedEvent}
              onClose={() => setSelectedEvent(null)}
              onAction={handleProcessAction}
            />
          </div>
        )}
      </div>
    </div>
  );
}
