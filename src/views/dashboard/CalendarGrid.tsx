import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  format,
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  isSameMonth,
  isSameDay,
  addDays,
  isToday,
  startOfDay,
  endOfDay,
} from 'date-fns';
import { es } from 'date-fns/locale';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Clock,
  CheckCircle2,
  AlertTriangle,
  X,
} from 'lucide-react';
import type { CalendarEvent, EventCategory } from '../../types/calendar.types';

interface CalendarGridProps {
  events: CalendarEvent[];
  onSelectEvent: (event: CalendarEvent) => void;
  selectedEventId?: string;
}

type AgendaTab = 'today' | 'week' | 'overdue';

const CATEGORY_STYLES: Record<
  EventCategory,
  { label: string; badgeClass: string; dotClass: string }
> = {
  PAYROLL: {
    label: 'Nómina',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    dotClass: 'bg-sky-400',
  },
  ACCOUNTS_PAYABLE: {
    label: 'Por Pagar',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    dotClass: 'bg-rose-400',
  },
  ACCOUNTS_RECEIVABLE: {
    label: 'Por Cobrar',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    dotClass: 'bg-emerald-400',
  },
  UTILITY_BILL: {
    label: 'Servicios',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    dotClass: 'bg-amber-400',
  },
  OTHER: {
    label: 'Otro',
    badgeClass: 'bg-slate-700/60 text-slate-300 border-slate-600/60',
    dotClass: 'bg-slate-400',
  },
};

const WEEK_DAYS_COMPACT = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const WEEK_DAYS_FULL = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function CalendarGrid({ events, onSelectEvent, selectedEventId }: CalendarGridProps) {
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());
  const [activeTab, setActiveTab] = useState<AgendaTab>('today');
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [isFullCalendarOpen, setIsFullCalendarOpen] = useState(false);

  const todayStart = startOfDay(new Date());
  const weekEnd = endOfDay(addDays(todayStart, 6));

  const { todayEvents, weekEvents, overdueEvents } = useMemo(() => {
    const todayList = events
      .filter((e) => isSameDay(e.date, todayStart))
      .sort((a, b) => a.date.getTime() - b.date.getTime());

    const weekList = events
      .filter((e) => e.date >= todayStart && e.date <= weekEnd)
      .sort((a, b) => a.date.getTime() - b.date.getTime());

    const overdueList = events
      .filter((e) => !e.isPaid && startOfDay(e.date) < todayStart)
      .sort((a, b) => a.date.getTime() - b.date.getTime());

    return {
      todayEvents: todayList,
      weekEvents: weekList,
      overdueEvents: overdueList,
    };
  }, [events, todayStart, weekEnd]);

  const displayedEvents = useMemo(() => {
    if (selectedDay) {
      return events
        .filter((e) => isSameDay(e.date, selectedDay))
        .sort((a, b) => a.date.getTime() - b.date.getTime());
    }
    if (activeTab === 'week') return weekEvents;
    if (activeTab === 'overdue') return overdueEvents;
    return todayEvents;
  }, [activeTab, events, overdueEvents, selectedDay, todayEvents, weekEvents]);

  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(monthStart);
  const calendarStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });

  const calendarDays = useMemo(() => {
    const list: Date[] = [];
    let cursor = calendarStart;
    while (cursor <= calendarEnd) {
      list.push(cursor);
      cursor = addDays(cursor, 1);
    }
    return list;
  }, [calendarStart, calendarEnd]);

  const nextMonth = () => setCurrentDate((prev) => addMonths(prev, 1));
  const prevMonth = () => setCurrentDate((prev) => subMonths(prev, 1));
  const jumpToToday = () => {
    const now = new Date();
    setCurrentDate(now);
    setSelectedDay(null);
    setActiveTab('today');
  };

  const handleTabChange = (tab: AgendaTab) => {
    setSelectedDay(null);
    setActiveTab(tab);
  };

  const fullCalendarModal =
    isFullCalendarOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 md:p-6"
            onClick={() => setIsFullCalendarOpen(false)}
          >
            <div
              data-testid="full-calendar-modal"
              role="dialog"
              aria-modal="true"
              aria-label="Calendario mensual completo"
              className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl bg-[#111827] border border-[#1E293B] text-slate-100 shadow-2xl overflow-hidden"
              style={{ isolation: 'isolate' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-[#1E293B] bg-[#0B1120] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CalendarIcon size={18} className="text-sky-400" />
                  <h3 className="text-base md:text-lg font-black capitalize text-slate-100 m-0">
                    {format(currentDate, 'MMMM yyyy', { locale: es })}
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={prevMonth}
                    aria-label="Mes anterior modal"
                    className="p-1.5 rounded-lg bg-[#111827] border border-[#1E293B] text-slate-300 hover:text-slate-100 hover:bg-[#1E293B] transition-colors cursor-pointer"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={jumpToToday}
                    className="px-2.5 py-1 rounded-lg bg-[#111827] border border-[#1E293B] text-xs font-bold text-slate-200 hover:bg-[#1E293B] transition-colors cursor-pointer"
                  >
                    Hoy
                  </button>
                  <button
                    type="button"
                    onClick={nextMonth}
                    aria-label="Mes siguiente modal"
                    className="p-1.5 rounded-lg bg-[#111827] border border-[#1E293B] text-slate-300 hover:text-slate-100 hover:bg-[#1E293B] transition-colors cursor-pointer"
                  >
                    <ChevronRight size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsFullCalendarOpen(false)}
                    aria-label="Cerrar calendario completo"
                    className="ml-2 p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#1E293B] transition-colors cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 border-b border-[#1E293B] bg-[#0B1120]/80">
                {WEEK_DAYS_FULL.map((d) => (
                  <div
                    key={d}
                    className="py-2 text-center text-[11px] font-bold text-slate-400 uppercase tracking-wider"
                  >
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 flex-1 overflow-y-auto bg-[#1E293B] gap-px">
                {calendarDays.map((dayDate) => {
                  const inMonth = isSameMonth(dayDate, monthStart);
                  const today = isToday(dayDate);
                  const dayEvents = events.filter((e) => isSameDay(e.date, dayDate));

                  return (
                    <div
                      key={dayDate.toISOString()}
                      className={`min-h-[82px] p-2 flex flex-col justify-between transition-colors ${
                        inMonth
                          ? today
                            ? 'bg-sky-500/10 ring-1 ring-inset ring-sky-400'
                            : 'bg-[#111827] hover:bg-[#1E293B]/60'
                          : 'bg-[#0B1120]/85 text-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-xs font-bold ${
                            today
                              ? 'px-1.5 py-0.5 rounded bg-sky-500 text-slate-950'
                              : inMonth
                              ? 'text-slate-200'
                              : 'text-slate-500'
                          }`}
                        >
                          {format(dayDate, 'd')}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1 mt-1 max-h-[60px] overflow-y-auto">
                        {dayEvents.map((evt) => {
                          const style = CATEGORY_STYLES[evt.category] || CATEGORY_STYLES.OTHER;
                          return (
                            <button
                              key={evt.id}
                              type="button"
                              onClick={() => {
                                onSelectEvent(evt);
                                setIsFullCalendarOpen(false);
                              }}
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border text-left truncate cursor-pointer ${
                                style.badgeClass
                              } ${evt.isPaid ? 'opacity-50 line-through' : ''}`}
                            >
                              ${evt.amount.toLocaleString('es-CO')} · {evt.title}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div
      data-testid="dashboard-agenda-split"
      className="grid grid-cols-1 lg:grid-cols-[minmax(0,65%)_minmax(0,35%)] gap-3 md:gap-4 w-full"
    >
      {/* Izquierda (65%): Agenda de Obligaciones (Hoy / Próximos 7 días / Vencidas) */}
      <section
        data-testid="agenda-obligations-panel"
        aria-label="Agenda de Obligaciones"
        className="bg-[#111827] border border-[#1E293B] rounded-2xl p-3.5 md:p-4 flex flex-col gap-3 text-slate-100 shadow-lg min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-[#1E293B] pb-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 shrink-0">
              <Clock size={16} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm md:text-base font-black text-slate-100 tracking-tight m-0 truncate">
                Agenda de Obligaciones
              </h3>
              <p className="text-[11px] text-slate-400 font-medium m-0 capitalize truncate">
                {format(todayStart, "EEEE, d 'de' MMMM", { locale: es })}
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Filtros de obligaciones"
            className="flex items-center gap-1.5 flex-wrap"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!selectedDay && activeTab === 'today'}
              data-testid="agenda-tab-today"
              onClick={() => handleTabChange('today')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                !selectedDay && activeTab === 'today'
                  ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                  : 'bg-[#0B1120] text-slate-400 border-[#1E293B] hover:text-slate-200'
              }`}
            >
              <span>Hoy</span>
              <span className="font-mono text-[10px] px-1 rounded bg-slate-800 text-slate-200">
                {todayEvents.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={!selectedDay && activeTab === 'week'}
              data-testid="agenda-tab-week"
              onClick={() => handleTabChange('week')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                !selectedDay && activeTab === 'week'
                  ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                  : 'bg-[#0B1120] text-slate-400 border-[#1E293B] hover:text-slate-200'
              }`}
            >
              <span>Próximos 7 días</span>
              <span className="font-mono text-[10px] px-1 rounded bg-slate-800 text-slate-200">
                {weekEvents.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={!selectedDay && activeTab === 'overdue'}
              data-testid="agenda-tab-overdue"
              onClick={() => handleTabChange('overdue')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                !selectedDay && activeTab === 'overdue'
                  ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                  : 'bg-[#0B1120] text-slate-400 border-[#1E293B] hover:text-slate-200'
              }`}
            >
              <span>Vencidas</span>
              <span
                className={`font-mono text-[10px] px-1 rounded ${
                  overdueEvents.length > 0
                    ? 'bg-rose-500/25 text-rose-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {overdueEvents.length}
              </span>
            </button>
          </div>
        </div>

        {selectedDay && (
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-sky-500/10 border border-sky-500/30 text-xs">
            <span className="text-sky-300 font-semibold">
              Mostrando compromisos del {format(selectedDay, "d 'de' MMMM", { locale: es })}
            </span>
            <button
              type="button"
              data-testid="btn-reset-agenda-today"
              onClick={jumpToToday}
              className="text-sky-300 hover:text-sky-200 font-bold underline cursor-pointer"
            >
              Volver a Hoy
            </button>
          </div>
        )}

        {displayedEvents.length === 0 ? (
          <div
            data-testid="agenda-empty-state"
            className="bg-[#0B1120]/70 border border-dashed border-slate-700/80 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 text-left">
              <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
              <div>
                <p className="text-xs font-bold text-slate-200 m-0">
                  {selectedDay
                    ? 'Sin obligaciones programadas para esta fecha.'
                    : activeTab === 'overdue'
                    ? 'Sin obligaciones vencidas pendientes.'
                    : activeTab === 'week'
                    ? 'Sin compromisos registrados en los próximos 7 días.'
                    : 'No hay obligaciones programadas para hoy.'}
                </p>
                <p className="text-[11px] text-slate-400 m-0">
                  Los pagos a proveedores, cobros de cartera y nóminas aparecen aquí automáticamente.
                </p>
              </div>
            </div>
            {!selectedDay && activeTab === 'today' && (
              <button
                type="button"
                onClick={() => handleTabChange('week')}
                className="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-xs font-bold text-sky-300 whitespace-nowrap cursor-pointer transition-colors"
              >
                Ver Próximos 7 días
              </button>
            )}
          </div>
        ) : (
          <div className="max-h-[248px] overflow-y-auto space-y-2 pr-1 sidebar-visible-scroll">
            {displayedEvents.map((event) => {
              const cat = CATEGORY_STYLES[event.category] || CATEGORY_STYLES.OTHER;
              const isSelected = selectedEventId === event.id;

              return (
                <button
                  key={event.id}
                  type="button"
                  data-testid={`agenda-item-${event.id}`}
                  onClick={() => onSelectEvent(event)}
                  className={`w-full rounded-xl px-3 py-2.5 border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'bg-[#1E293B] border-sky-500 ring-1 ring-sky-500/50'
                      : 'bg-[#0B1120]/85 border-[#1E293B] hover:bg-[#1E293B]/80 hover:border-slate-600'
                  } ${event.isPaid ? 'opacity-65' : ''}`}
                >
                  <div className="min-w-0 flex-1 flex flex-col gap-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${cat.badgeClass}`}
                      >
                        {cat.label}
                      </span>
                      <span className="text-xs font-bold text-slate-100 truncate">
                        {event.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 truncate">
                      <span className="truncate font-medium">{event.entityName}</span>
                      <span>·</span>
                      <span className="font-mono shrink-0">
                        {format(event.date, 'dd MMM', { locale: es })}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end shrink-0 gap-0.5">
                    <span className="text-xs sm:text-sm font-black font-mono tabular-nums text-slate-100">
                      ${event.amount.toLocaleString('es-CO')}
                    </span>
                    <span
                      className={`text-[10px] font-bold inline-flex items-center gap-1 ${
                        event.isPaid ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {!event.isPaid && activeTab === 'overdue' && (
                        <AlertTriangle size={10} className="text-rose-400" />
                      )}
                      {event.isPaid ? 'Pagado' : 'Pendiente'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Derecha (35%): Mini-Calendario Compacto Dark Mode */}
      <aside
        data-testid="agenda-mini-calendar"
        aria-label="Mini-calendario operativo"
        className="bg-[#111827] border border-[#1E293B] rounded-2xl p-3.5 md:p-4 flex flex-col justify-between gap-2.5 text-slate-100 shadow-lg min-w-0"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CalendarIcon size={15} className="text-sky-400 shrink-0" />
            <span className="text-xs md:text-sm font-black capitalize text-slate-100 truncate">
              {format(currentDate, 'MMMM yyyy', { locale: es })}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Mes anterior"
              className="p-1 rounded-lg bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-slate-100 hover:bg-[#1E293B] transition-colors cursor-pointer"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={jumpToToday}
              className="px-2 py-0.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-[11px] font-bold text-slate-200 hover:bg-[#1E293B] transition-colors cursor-pointer"
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Mes siguiente"
              className="p-1 rounded-lg bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-slate-100 hover:bg-[#1E293B] transition-colors cursor-pointer"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEK_DAYS_COMPACT.map((d, idx) => (
            <div key={`${d}-${idx}`} className="text-[10px] font-bold text-slate-400 uppercase py-0.5">
              {d}
            </div>
          ))}
          {calendarDays.map((dayDate) => {
            const inMonth = isSameMonth(dayDate, monthStart);
            const today = isToday(dayDate);
            const isPicked = selectedDay ? isSameDay(dayDate, selectedDay) : false;
            const hasEvents = events.some((e) => isSameDay(e.date, dayDate));

            return (
              <button
                key={dayDate.toISOString()}
                type="button"
                data-testid={today ? 'mini-cal-today' : `mini-cal-day-${format(dayDate, 'yyyy-MM-dd')}`}
                onClick={() => setSelectedDay(dayDate)}
                className={`h-7 rounded-lg text-[11px] font-bold flex flex-col items-center justify-center relative transition-colors cursor-pointer ${
                  isPicked
                    ? 'bg-sky-500 text-slate-950 font-black'
                    : today
                    ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400 font-black'
                    : inMonth
                    ? 'text-slate-200 hover:bg-[#1E293B]'
                    : 'text-slate-500 hover:bg-[#1E293B]/50'
                }`}
              >
                <span>{format(dayDate, 'd')}</span>
                {hasEvents && (
                  <span
                    className={`w-1 h-1 rounded-full absolute bottom-0.5 ${
                      isPicked ? 'bg-slate-950' : 'bg-sky-400'
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="pt-2 border-t border-[#1E293B] flex items-center justify-end">
          <button
            type="button"
            data-testid="btn-toggle-full-calendar"
            onClick={() => setIsFullCalendarOpen(true)}
            className="text-xs font-bold text-sky-400 hover:text-sky-300 transition-colors cursor-pointer"
          >
            Ver calendario completo →
          </button>
        </div>
      </aside>

      {fullCalendarModal}
    </div>
  );
}
