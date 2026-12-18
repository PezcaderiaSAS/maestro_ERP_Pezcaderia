import React, { useState, useEffect } from 'react';
import {
  Menu,
  Layers,
  ChevronRight,
  Home,
  ShoppingCart,
  Store,
  Search,
  Palette,
  Check,
  ChevronDown,
} from 'lucide-react';
import type { ERPViewKey } from './EnterpriseSidebar';
import { getRouteBreadcrumbs, AppRouteId, isLogisticsOrWmsRoute } from '../../routes/AppRoute';
import { NetworkSyncStatusBadge } from './NetworkSyncStatusBadge';
import { useAppStore } from '../../store/useAppStore';
import { useAuthStore } from '../../store/useAuthStore';
import { getTenantConfig } from '../../config/tenantConfig';
import { getInitials } from '../../utils/roleMapper';
import { UserSwitchModal } from './UserSwitchModal';
import { useGlobalKeybindings } from '../../hooks/useGlobalKeybindings';

export const THEMES_CONFIG = [
  {
    id: 'pezcaderia-glass',
    label: 'Dark Glass V8',
    badge: 'PEZCADERIA V8',
    primaryColor: '#ef4444',
    accentColor: '#06b6d4',
  },
  {
    id: 'pezcaderia-light',
    label: 'Pezcadería Light',
    badge: 'LIGHT WCAG AA+',
    primaryColor: '#0284c7',
    accentColor: '#06b6d4',
  },
  {
    id: 'hyper-cobalt',
    label: 'Hyper Cobalt',
    badge: 'COBALT & SAND',
    primaryColor: '#0038FF',
    accentColor: '#FFD8B8',
  },
  {
    id: 'carbon-teal',
    label: 'Carbon Teal',
    badge: 'TEAL & MINT',
    primaryColor: '#042F32',
    accentColor: '#D6FFCB',
  },
  {
    id: 'chrome-violet',
    label: 'Chrome Violet',
    badge: 'VIOLET & BLUE',
    primaryColor: '#5F2CFF',
    accentColor: '#DFF6FF',
  },
];

interface EnterpriseTopbarProps {
  currentView: ERPViewKey;
  onNavigateHome: () => void;
  onNavigatePOS: () => void;
  onNavigateKanban?: () => void;
  onToggleSidebar: () => void;
  theme: string;
  onToggleTheme: () => void;
  onSelectTheme?: (theme: string) => void;
  activeBodega?: string;
  onSelectBodega?: (bodega: string) => void;
  onOpenOmnibox?: () => void;
}

/**
 * EnterpriseTopbar - Barra Superior Flotante Oficial Dark Glassmorphism V8.
 * Incorpora specular highlight superior, desenfoque de 24px, conmutador multi-empresa y controles semánticos.
 */
export const EnterpriseTopbar: React.FC<EnterpriseTopbarProps> = ({
  currentView,
  onNavigateHome,
  onNavigatePOS,
  onNavigateKanban,
  onToggleSidebar,
  theme,
  onToggleTheme,
  onSelectTheme,
  activeBodega = 'Bodega Principal',
  onSelectBodega,
  onOpenOmnibox,
}) => {
  const [isThemeMenuOpen, setIsThemeMenuOpen] = useState(false);
  const [isUserSwitchOpen, setIsUserSwitchOpen] = useState(false);

  const currentUser = useAppStore((s) => s.currentUser);
  const authUser = useAuthStore((s) => s.currentUser);
  const activeTenant = useAuthStore((s) => s.activeTenant);
  const tenantCfg = getTenantConfig(activeTenant?.id, (activeTenant as any)?.rubro);
  const displayRole = authUser?.rol || currentUser?.rolRbac || currentUser?.rol || 'vendedor';

  const currentThemeConfig = THEMES_CONFIG.find((t) => t.id === theme) || THEMES_CONFIG[0];
  const breadcrumb = getRouteBreadcrumbs(currentView as AppRouteId, tenantCfg);
  const hidePosShortcuts = isLogisticsOrWmsRoute(currentView);

  const isPosActive = currentView === 'pos' || (currentView as string) === (AppRouteId.MOSTRADOR as string);
  const isKanbanActive =
    (currentView as string) === 'comandas_kanban' ||
    (currentView as string) === (AppRouteId.CASHIER_KANBAN as string);

  // Atajos de teclado ergonómicos centralizados: F4 (POS fuera de ruta) y F7 (Kanban) (SPEC-066 / ERP-UX-007)
  useGlobalKeybindings({
    currentView,
    onNavigatePOS,
    onNavigateKanban,
    onOpenOmnibox,
  });

  return (
    <header
      data-testid="enterprise-topbar"
      style={{
        transform: 'translateZ(0)',
        boxShadow:
          '0 20px 40px rgba(0, 0, 0, 0.4), inset 0 1px 0 0 rgba(255, 255, 255, 0.15)',
      }}
      className="h-14 shrink-0 mx-2.5 mt-1.5 mb-1 flex items-center justify-between gap-2 sm:gap-3 flex-nowrap px-2.5 sm:px-3.5 lg:px-4 rounded-2xl bg-slate-900/85 backdrop-blur-2xl border border-white/12 text-slate-200 select-none z-30 sticky top-1.5 shadow-xl transition-all duration-200"
    >
      {/* Zona Izquierda: Toggle + Breadcrumb de 2 Niveles */}
      <div
        data-testid="topbar-zone-left"
        style={{ minWidth: '44px' }}
        className="flex items-center gap-2 sm:gap-2.5 flex-1 min-w-0 overflow-hidden"
      >
        <button
          onClick={onToggleSidebar}
          className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          title="Menú de Navegación (Ctrl+B)"
          aria-label="Menú de Navegación"
        >
          <Menu size={18} />
        </button>

        {/* Breadcrumb de 2 Niveles: Sección / Vista Actual */}
        <div
          data-testid="topbar-breadcrumb"
          className="flex items-center gap-1.5 text-xs min-w-0 overflow-hidden whitespace-nowrap"
        >
          <button
            onClick={onNavigateHome}
            className="text-slate-400 hover:text-white transition-colors flex items-center gap-1 font-semibold shrink-0"
            aria-label="Inicio"
          >
            <Home size={14} />
            <span className="hidden 2xl:inline">ERP</span>
          </button>
          <ChevronRight size={12} className="text-slate-500 hidden 2xl:inline shrink-0" />
          <span
            data-testid="topbar-breadcrumb-domain"
            className="text-slate-400 hidden xl:inline whitespace-nowrap truncate max-w-[168px] 2xl:max-w-none shrink font-semibold"
            title={breadcrumb.domain}
          >
            {breadcrumb.domain}
          </span>
          <span aria-hidden="true" className="text-slate-500 hidden xl:inline shrink-0">/</span>
          <span
            data-testid="topbar-breadcrumb-current"
            className={`text-white font-black whitespace-nowrap truncate min-w-0 ${
              isPosActive
                ? 'max-w-[140px] sm:max-w-[240px] md:max-w-[280px] lg:max-w-[360px] xl:max-w-none'
                : 'max-w-[100px] sm:max-w-[180px] md:max-w-[220px] lg:max-w-[260px] xl:max-w-[320px]'
            }`}
            title={breadcrumb.sub}
          >
            {breadcrumb.sub}
          </span>
        </div>
      </div>

      {/* Zona Centro: Buscador Global Omnibox (⌘K) */}
      <div
        data-testid="topbar-zone-center"
        className="hidden md:flex items-center justify-center shrink-0"
      >
        <button
          type="button"
          data-testid="topbar-global-search-btn"
          onClick={onOpenOmnibox}
          className={`flex items-center justify-between gap-2 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300 hover:text-white transition-all cursor-pointer shadow-xs font-medium whitespace-nowrap ${
            isPosActive ? 'w-auto px-2' : 'w-[144px] 2xl:w-[260px] px-2.5 2xl:px-3'
          }`}
          title="Buscador Universal Omnibox (Ctrl+K)"
          aria-label={isPosActive ? 'Buscador global' : 'Buscar'}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Search size={14} className="text-cyan-400 shrink-0" />
            {!isPosActive && <span className="truncate font-medium">Buscar...</span>}
          </span>
          <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white/10 rounded border border-white/10 text-slate-300 font-bold shrink-0">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Zona Derecha: Red, Bodega, Accesos Rápidos, Tema y Perfil Único */}
      <div
        data-testid="topbar-zone-right"
        className="flex items-center gap-2 sm:gap-3 shrink-0 flex-nowrap"
      >
        {/* Selector de Bodega / Sucursal Activa */}
        <div className="hidden 2xl:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300 whitespace-nowrap shrink-0">
          <Store size={14} className="text-cyan-400 shrink-0" />
          <span className="font-bold text-white">{activeBodega}</span>
        </div>

        {/* Indicador único de Conectividad Outbox / Red (8px en estado normal) */}
        <NetworkSyncStatusBadge className="inline-flex shrink-0" />

        {/* Acceso Directo Kanban Preventas Caja Única & Facturar POS (Ocultos en rutas logísticas/WMS TASK-067-11) */}
        {!hidePosShortcuts && (
          <>
            <button
              type="button"
              id="topbar-btn-comandas-kanban"
              data-testid="topbar-btn-comandas-kanban"
              onClick={() => onNavigateKanban ? onNavigateKanban() : onNavigatePOS()}
              aria-current={isKanbanActive ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl font-bold text-xs shadow-md transition-all cursor-pointer active:scale-95 shrink-0 whitespace-nowrap ${isKanbanActive
                ? 'bg-cyan-500 text-slate-950 ring-2 ring-cyan-300/50 shadow-cyan-500/30'
                : 'bg-cyan-600/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40'
                }`}
              title={isKanbanActive ? 'Tablero Kanban de Preventas (Vista Activa)' : 'Ver Tablero Kanban de Comandas & Preventas (Atajo: F7)'}
            >
              <Layers size={14} className={`shrink-0 ${isKanbanActive ? 'text-slate-950' : 'text-cyan-400'}`} />
              <span className="hidden md:inline">Kanban Caja</span>
              <kbd className={`hidden 2xl:inline-block px-1 py-0.2 text-[9px] font-mono rounded font-bold ml-0.5 ${isKanbanActive
                ? 'bg-black/20 border border-black/20 text-slate-900'
                : 'bg-cyan-500/20 border border-cyan-500/30 text-cyan-300'
                }`}>
                F7
              </kbd>
            </button>

            <button
              id="topbar-btn-facturar-pos"
              data-testid="topbar-btn-facturar-pos"
              onClick={onNavigatePOS}
              aria-current={isPosActive ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl font-bold text-xs shadow-md transition-all cursor-pointer active:scale-95 shrink-0 whitespace-nowrap ${isPosActive
                ? 'bg-cyan-400 text-slate-950 ring-2 ring-cyan-300/50 shadow-cyan-400/30'
                : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow-cyan-500/20'
                }`}
              title={isPosActive ? 'Punto de Venta (Vista Activa)' : 'Abrir Punto de Venta (Atajo: F4)'}
            >
              <ShoppingCart size={14} className="shrink-0" />
              <span className="hidden sm:inline">Facturar POS</span>
              <kbd className="hidden 2xl:inline-block px-1 py-0.2 text-[9px] font-mono bg-black/20 border border-black/20 rounded text-slate-900 font-bold ml-0.5">
                F4
              </kbd>
            </button>
          </>
        )}

        {/* Selector y Alternador Multi-Tema Glass */}
        <div className="relative hidden sm:flex shrink-0">
          <button
            onClick={() => setIsThemeMenuOpen(!isThemeMenuOpen)}
            className="flex items-center gap-1.5 p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
            title={`Tema actual: ${currentThemeConfig.label} (Click para cambiar)`}
            aria-label="Selector de temas"
          >
            <Palette size={16} className="text-cyan-400" />
            <span
              className="w-2.5 h-2.5 rounded-full ring-1 ring-white/20"
              style={{ backgroundColor: currentThemeConfig.primaryColor }}
            />
          </button>

          {isThemeMenuOpen && (
            <div
              className="absolute right-0 mt-2 w-48 rounded-2xl bg-slate-900/95 backdrop-blur-2xl border border-white/12 shadow-2xl p-1.5 z-50 text-xs font-sans text-slate-200"
              style={{ isolation: 'isolate' }}
            >
              <div className="px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 border-b border-white/10 mb-1 flex items-center justify-between">
                <span>Temas V8</span>
                <span className="text-[9px] text-cyan-400 font-mono font-bold">GLASS V8</span>
              </div>
              {THEMES_CONFIG.map((t) => {
                const isActive = t.id === theme;
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      if (onSelectTheme) {
                        onSelectTheme(t.id);
                      } else {
                        onToggleTheme();
                      }
                      setIsThemeMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left transition-all cursor-pointer ${isActive
                      ? 'bg-red-600 text-white font-bold shadow-md shadow-red-600/20'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-full border border-white/20 shrink-0"
                        style={{ backgroundColor: t.primaryColor }}
                      />
                      <span>{t.label}</span>
                    </div>
                    {isActive && <Check size={14} className="text-white shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Botón Perfil de Usuario y Cambio Rápido de Sesión (TASK-066-31: Identidad Unificada) */}
        <button
          type="button"
          data-testid="topbar-user-profile"
          aria-label={`Perfil de usuario: ${currentUser?.nombre || 'Usuario'}`}
          onClick={() => setIsUserSwitchOpen(true)}
          className="flex items-center gap-2 p-1 pl-1.5 pr-2.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 transition-all cursor-pointer shadow-xs active:scale-95 group shrink-0 whitespace-nowrap"
          title={`Usuario activo: ${currentUser?.nombre || authUser?.nombre || 'Desconocido'} (${displayRole}). Clic para cambiar de usuario.`}
        >
          <div
            data-testid="topbar-user-avatar"
            className={`w-7 h-7 rounded-full bg-gradient-to-tr ${currentUser?.avatarColor || 'from-indigo-600 to-blue-700'
              } text-white font-bold text-xs flex items-center justify-center ring-2 ring-white/20 shrink-0 shadow-sm group-hover:scale-105 transition-transform`}
          >
            {getInitials(currentUser?.nombre || authUser?.nombre || 'US')}
          </div>
          <div className="hidden xl:flex flex-col text-left leading-none pr-1">
            <span
              data-testid="topbar-user-name"
              className="text-xs font-bold text-white truncate max-w-[76px]"
            >
              {(currentUser?.nombre || authUser?.nombre) ? (currentUser?.nombre || authUser?.nombre || '').split(' ')[0] : 'Usuario'}
            </span>
            <span
              data-testid="topbar-user-role"
              className="text-[10px] font-mono text-cyan-400 font-bold uppercase mt-0.5"
            >
              {displayRole}
            </span>
          </div>
        </button>

        {/* Modal Táctil de Conmutación de Usuario (PIN) */}
        <UserSwitchModal
          isOpen={isUserSwitchOpen}
          onClose={() => setIsUserSwitchOpen(false)}
        />
      </div>
    </header>
  );
};
