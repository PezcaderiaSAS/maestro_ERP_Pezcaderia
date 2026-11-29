import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { X, CheckCircle, Info, Building, CreditCard, Clock, AlertTriangle } from 'lucide-react';
import type { CalendarEvent } from '../../types/calendar.types';
import { Button } from '../../components/ui/Button';

interface EventSidePanelProps {
  event: CalendarEvent;
  onClose: () => void;
  onAction?: (event: CalendarEvent) => void;
}

export function EventSidePanel({ event, onClose, onAction }: EventSidePanelProps) {
  const getCategoryDetails = () => {
    switch (event.category) {
      case 'PAYROLL':
        return { label: 'Nómina de Empleado', icon: <Building size={16} />, color: 'text-sky-400' };
      case 'ACCOUNTS_PAYABLE':
        return { label: 'Pago a Proveedor', icon: <CreditCard size={16} />, color: 'text-rose-400' };
      case 'ACCOUNTS_RECEIVABLE':
        return { label: 'Cobro a Cliente', icon: <CheckCircle size={16} />, color: 'text-emerald-400' };
      case 'UTILITY_BILL':
        return { label: 'Servicio Público', icon: <AlertTriangle size={16} />, color: 'text-amber-400' };
      default:
        return { label: 'Otro Compromiso', icon: <Info size={16} />, color: 'text-slate-400' };
    }
  };

  const details = getCategoryDetails();

  return (
    <div
      data-testid="event-side-panel-card"
      className="bg-[#111827] rounded-2xl border border-[#1E293B] shadow-xl h-full flex flex-col p-0 animate-fade-in relative overflow-hidden text-slate-100"
    >
      {/* Header del panel */}
      <div className="p-4 border-b border-[#1E293B] flex justify-between items-start bg-[#0B1120]/80">
        <div>
          <div className={`flex items-center gap-2 mb-1.5 ${details.color}`}>
            {details.icon}
            <span className="text-xs font-black uppercase tracking-wider">{details.label}</span>
          </div>
          <h3 className="text-base md:text-lg font-black text-slate-100 leading-tight m-0">{event.title}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar detalle de obligación"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#1E293B] transition-colors cursor-pointer"
        >
          <X size={18} />
        </button>
      </div>

      {/* Cuerpo del panel */}
      <div className="p-4 flex-1 flex flex-col gap-3.5 overflow-y-auto">
        <div className="flex flex-col gap-1.5 bg-[#0B1120] p-3.5 rounded-xl border border-[#1E293B]">
          <span className="text-[11px] text-slate-400 font-extrabold uppercase tracking-wider">
            Monto de la Obligación
          </span>
          <span className="text-2xl md:text-3xl font-black font-mono tabular-nums text-slate-100 tracking-tight break-all">
            ${event.amount.toLocaleString('es-CO')}
          </span>
          <div className="mt-1">
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold border ${
                event.isPaid
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              }`}
            >
              {event.isPaid ? 'Completado / Pagado' : 'Pendiente por Pagar'}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <div className="flex gap-3 items-start p-2.5 rounded-xl bg-[#0B1120]/80 border border-[#1E293B]">
            <div className="p-2 rounded-lg bg-[#1E293B] text-sky-400 mt-0.5">
              <Clock size={15} />
            </div>
            <div>
              <span className="block text-[11px] text-slate-400 font-bold uppercase">Fecha de Compromiso</span>
              <span className="block text-sm font-bold text-slate-100">
                {format(event.date, "EEEE, d 'de' MMMM, yyyy", { locale: es })}
              </span>
            </div>
          </div>

          <div className="flex gap-3 items-start p-2.5 rounded-xl bg-[#0B1120]/80 border border-[#1E293B]">
            <div className="p-2 rounded-lg bg-[#1E293B] text-sky-400 mt-0.5">
              <Building size={15} />
            </div>
            <div>
              <span className="block text-[11px] text-slate-400 font-bold uppercase">Entidad / Tercero</span>
              <span className="block text-sm font-bold text-slate-100">{event.entityName}</span>
            </div>
          </div>

          <div className="flex gap-3 items-start p-2.5 rounded-xl bg-[#0B1120]/80 border border-[#1E293B]">
            <div className="p-2 rounded-lg bg-[#1E293B] text-sky-400 mt-0.5">
              <Info size={15} />
            </div>
            <div>
              <span className="block text-[11px] text-slate-400 font-bold uppercase">ID de Referencia</span>
              <span className="block text-xs font-mono font-bold text-slate-200">{event.referenceId}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Acciones (Footer) */}
      <div className="p-3.5 border-t border-[#1E293B] bg-[#0B1120]/80 flex flex-col gap-2">
        {!event.isPaid && (
          <Button
            variant="primary"
            className="w-full justify-center py-2.5 text-sm font-bold bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-sm"
            onClick={() => onAction && onAction(event)}
          >
            Procesar Obligación
          </Button>
        )}
        <Button
          variant="outline"
          className="w-full justify-center py-2 text-sm font-semibold bg-[#111827] hover:bg-[#1E293B] text-slate-200 border-[#334155]"
          onClick={onClose}
        >
          Cerrar Panel
        </Button>
      </div>
    </div>
  );
}
