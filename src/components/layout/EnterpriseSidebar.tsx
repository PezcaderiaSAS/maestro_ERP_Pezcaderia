import React, { useEffect, useRef, useState } from 'react';
import {
  type LucideIcon,
  ShoppingBag,
  Layers,
  Store,
  Anchor,
  Scissors,
  Warehouse,
  Building2,
  ChevronDown,
  PackageCheck,
  Truck,
  Snowflake,
  ShoppingCart,
  BarChart3,
  Database,
  Wallet,
  BookOpen,
  Users,
  DollarSign,
  PieChart,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  LogOut,
  LayoutDashboard,
  Briefcase,
  UserCog,
  Settings,
} from 'lucide-react';
import Swal from 'sweetalert2';

import { AppRouteId, type ERPViewKey } from '../../routes/AppRoute';
import { useAuthStore } from '../../store/useAuthStore';
import { useAppStore } from '../../store/useAppStore';
import { useCashStore } from '../../store/useCashStore';
import { getTenantConfig } from '../../config/tenantConfig';
import { TenantDropdownPopover } from './TenantDropdownPopover';
import { canPerformAdminClientAction } from '../../utils/clientRbacGuard';
import {
  getAllowedMenu,
  resolveEffectiveRole,
  type MenuIconKey,
} from '../../services/menuService';

const SIDEBAR_ICON_MAP: Record<MenuIconKey, LucideIcon> = {
  ShoppingBag,
  Layers,
  Briefcase,
  DollarSign,
  Database,
  Warehouse,
  Scissors,
  Snowflake,
  Anchor,
  ShoppingCart,
  PackageCheck,
  Truck,
  BarChart3,
  Users,
  PieChart,
  Store,
  Wallet,
  BookOpen,
  UserCog,
  LayoutDashboard,
  Shield,
  Building2,
  Settings,
};

export type { ERPViewKey };
export { AppRouteId };

interface NavItem {
  key: ERPViewKey;
  activeKeys?: ERPViewKey[];
  label: string;
  icon: LucideIcon;
  badge?: number | string;
  badgeVariant?: 'cyan' | 'emerald' | 'amber' | 'rose';
  testId: string;
  roles?: string[];
}

interface NavCategory {
  id: string;
  title: string;
  items: NavItem[];
}

interface EnterpriseSidebarProps {
  currentView: ERPViewKey;
  onSelectView: (view: ERPViewKey) => void;
  isOpen: boolean;
  onToggleOpen: () => void;
  userRole: string;
  onChangeRole: (role: string) => void;
  pendingPrepCount?: number;
  activeRoutesCount?: number;
  onCloseSession?: () => void;
}

/**
 * EnterpriseSidebar - Versión Definitiva Premium Glassmorphism & macOS Style (SPEC-030).
 * Inspirado en el diseño Code XR 'SideBar UI', Apple Pro UI y tokens Rico UI Brands.
 */
export const EnterpriseSidebar: React.FC<EnterpriseSidebarProps> = ({
  currentView,
  onSelectView,
  isOpen,
  onToggleOpen,
  userRole,
  onChangeRole: _onChangeRole,
  pendingPrepCount = 0,
  activeRoutesCount = 0,
  onCloseSession,
}) => {
  const [isTenantSelectorOpen, setIsTenantSelectorOpen] = useState(false);
  const [collapsedTooltipPos, setCollapsedTooltipPos] = useState<{
    key: string;
    top: number;
    left: number;
  } | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);

  const activeTenant = useAuthStore((s) => s.activeTenant);
  const authUser = useAuthStore((s) => s.currentUser);
  const theme = useAppStore((s) => s.theme);
  const turnoActivo = useCashStore((s) => s.turnoActivo);
  const isCashOpen = turnoActivo?.estado === 'ABIERTO';
  const isLightMode = theme === 'pezcaderia-light';
  const tenantCfg = getTenantConfig(activeTenant?.id, (activeTenant as any)?.rubro);
  const brandTitle =
    tenantCfg.vertical === 'seafood'
      ? 'La Pezcadería ERP'
      : activeTenant?.razonSocial || activeTenant?.nombre || 'Maestro ERP';
  const brandInitials =
    tenantCfg.vertical === 'seafood'
      ? 'LP'
      : brandTitle
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || '')
          .join('') || 'ERP';

  const updateCollapsedTooltipPos = (key: string, target: HTMLElement) => {
    if (isOpen) return;
    const btnRect = target.getBoundingClientRect();
    const asideRect = asideRef.current?.getBoundingClientRect();
    if (asideRect && btnRect.height > 0) {
      setCollapsedTooltipPos({
        key,
        top: btnRect.top - asideRect.top + btnRect.height / 2,
        left: asideRect.width + 10,
      });
    }
  };

  // Atajo de teclado: Ctrl+B o Cmd+B para alternar colapso/expansión
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        onToggleOpen();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onToggleOpen]);

  // Respeta el prop explícito userRole en tests unitarios o cae a authUser?.rol
  const normalizedRole = resolveEffectiveRole(userRole, authUser?.rol);

  // SSOT centralizado de 5 dominios, RBAC granular (9 roles) y aislamiento multi-tenant
  const visibleCategories: NavCategory[] = getAllowedMenu(normalizedRole, tenantCfg, {
    includeFooterItems: false,
  }).map((domain) => ({
    id: domain.id,
    title: domain.title,
    items: domain.items.map((item) => ({
      key: item.id as ERPViewKey,
      activeKeys: item.activeKeys as ERPViewKey[] | undefined,
      label: item.label,
      icon: SIDEBAR_ICON_MAP[item.iconKey] || LayoutDashboard,
      badge:
        item.badgeKey === 'pendingPrepCount'
          ? pendingPrepCount > 0
            ? pendingPrepCount
            : undefined
          : item.badgeKey === 'activeRoutesCount'
          ? activeRoutesCount > 0
            ? activeRoutesCount
            : undefined
          : item.badgeText,
      badgeVariant: item.badgeVariant,
      testId: item.testId,
    })),
  }));

  const findDomainForView = (view: ERPViewKey, list: NavCategory[]): string => {
    const matched = list.find((cat) =>
      cat.items.some((item) => item.key === view || item.activeKeys?.includes(view))
    );
    return matched?.id || '';
  };

  const [openDomainId, setOpenDomainId] = useState<string>(
    () => findDomainForView(currentView, visibleCategories) || visibleCategories[0]?.id || ''
  );

  useEffect(() => {
    const domId = findDomainForView(currentView, visibleCategories);
    if (domId) {
      setOpenDomainId(domId);
    }
  }, [currentView]);

  const activeOpenDomainId =
    openDomainId && visibleCategories.some((c) => c.id === openDomainId)
      ? openDomainId
      : openDomainId === ''
      ? ''
      : visibleCategories[0]?.id || '';

  const cashStatusLabel = isCashOpen ? 'Caja Abierta' : 'Caja Cerrada';
  const cashStatusTooltip = isCashOpen
    ? 'Caja Abierta — Turno activo'
    : 'Caja Cerrada — Sin turno activo';

  const handleLogoutClick = () => {
    Swal.fire({
      title: '¿Cerrar sesión?',
      text: `¿Deseas salir del sistema ${brandTitle}?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      cancelButtonColor: '#64748B',
      confirmButtonText: 'Sí, salir',
      cancelButtonText: 'Cancelar',
      background: '#0F172A',
      color: '#F8FAFC',
    }).then(async (result) => {
      if (result.isConfirmed && onCloseSession) {
        onCloseSession();
      }
    });
  };

  return (
    <>
      {/* Overlay translúcido para móvil */}
      <div
        data-testid="sidebar-backdrop"
        id="sidebar-backdrop"
        className={`fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden transition-opacity duration-300 ${
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onToggleOpen}
      />

      {/* Tarjeta Flotante Glassmorphism (SPEC-030 & SPEC-037: Rail Ultra-Compacto 64px con Leyes de UX) */}
      <aside
        ref={asideRef}
        id="enterprise-sidebar"
        aria-label="Barra lateral de navegación"
        className={`fixed top-3 bottom-3 z-50 will-change-transform flex flex-col backdrop-blur-2xl border rounded-3xl select-none transition-all duration-300 ease-in-out ${
          isLightMode
            ? 'bg-white/95 border-[var(--border-color)] shadow-xl text-slate-700'
            : 'bg-slate-900/85 border-white/10 shadow-2xl shadow-black/60 text-slate-300'
        } ${
          isOpen
            ? 'left-3 w-64 translate-x-0'
            : 'left-0 lg:left-3 w-16 -translate-x-full lg:translate-x-0 pointer-events-none lg:pointer-events-auto'
        }`}
      >
        {/* Cabecera Superior con Isotipo, Identidad Empresarial y Botón de Alternancia (TASK-066-29) */}
        <div
          className={`shrink-0 flex items-center pt-4 pb-2 ${
            isOpen ? 'justify-between px-4' : 'flex-col gap-2 px-1'
          }`}
        >
          {isOpen ? (
            <div data-testid="sidebar-brand-header" className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center text-sky-400 font-bold shrink-0 shadow-xs">
                <span className="text-xs font-black tracking-tight">{brandInitials}</span>
              </div>
              <div className="flex flex-col min-w-0">
                <span className={`text-xs font-bold tracking-wide truncate ${isLightMode ? 'text-slate-900' : 'text-white'}`}>
                  {brandTitle}
                </span>
                <span className={`text-[10px] font-medium truncate ${isLightMode ? 'text-slate-600' : 'text-slate-400'}`}>
                  {tenantCfg.displayName}
                </span>
              </div>
            </div>
          ) : (
            <div
              data-testid="sidebar-brand-header"
              className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center text-sky-400 font-bold shrink-0 shadow-xs"
              title={`${brandTitle} · ${tenantCfg.displayName}`}
            >
              <span className="text-xs font-black tracking-tight">{brandInitials}</span>
            </div>
          )}

          {isOpen ? (
            <button
              type="button"
              data-testid="sidebar-btn-collapse"
              onClick={onToggleOpen}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors flex items-center justify-center cursor-pointer shrink-0"
              title="Colapsar menú (Ctrl+B)"
              aria-label="Colapsar menú"
              aria-expanded={isOpen}
            >
              <PanelLeftClose size={16} strokeWidth={1.5} />
            </button>
          ) : (
            <button
              type="button"
              data-testid="sidebar-btn-expand"
              onClick={onToggleOpen}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors flex items-center justify-center cursor-pointer shrink-0"
              title="Expandir menú lateral (Ctrl+B)"
              aria-label="Expandir menú lateral"
              aria-expanded={isOpen}
            >
              <PanelLeftOpen size={16} strokeWidth={1.5} />
            </button>
          )}
        </div>

        {/* Selector de Empresa / Multi-Tenant en Header del Sidebar (TASK-066-03 & RBAC ERP-UX-040) */}
        <div className={`relative shrink-0 ${isOpen ? 'mx-2 mb-2' : 'mx-1 mb-2 flex justify-center'}`}>
          {canPerformAdminClientAction('SWITCH_TENANT', normalizedRole) ? (
            <>
              <button
                type="button"
                id="sidebar-btn-tenant-selector"
                data-testid="sidebar-btn-tenant-selector"
                onClick={() => setIsTenantSelectorOpen(!isTenantSelectorOpen)}
                className={`w-full flex items-center rounded-2xl border transition-all cursor-pointer group active:scale-95 ${
                  isOpen
                    ? 'px-3 py-2 justify-between bg-cyan-500/10 hover:bg-cyan-500/20 border-cyan-500/30 text-cyan-300 hover:text-white shadow-xs'
                    : 'p-2 justify-center bg-cyan-500/10 hover:bg-cyan-500/20 border-cyan-500/30 text-cyan-300'
                }`}
                title={`Empresa activa: ${activeTenant?.razonSocial || activeTenant?.nombre || 'La Pezcaderia SAS'}. Clic para conmutar empresa.`}
                aria-label="Conmutador de Empresa Activa"
                aria-expanded={isTenantSelectorOpen}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 size={16} strokeWidth={1.5} className="text-cyan-400 shrink-0 group-hover:scale-110 transition-transform" />
                  {isOpen && (
                    <div className="flex flex-col text-left min-w-0">
                      <span className="text-xs font-bold text-white truncate leading-tight">
                        {activeTenant?.razonSocial || activeTenant?.nombre || 'La Pezcadería SAS'}
                      </span>
                      <span className="text-[10px] font-mono text-cyan-400/80 truncate">
                        {activeTenant?.nit ? `NIT: ${activeTenant.nit}` : 'NIT: 901.888.777-4'}
                      </span>
                    </div>
                  )}
                </div>
                {isOpen && (
                  <ChevronDown
                    size={14}
                    strokeWidth={1.5}
                    className={`text-cyan-400/70 shrink-0 transition-transform duration-200 ${
                      isTenantSelectorOpen ? 'rotate-180' : ''
                    }`}
                  />
                )}
              </button>

              {/* Popover Flotante de Conmutación de Tenant */}
              <TenantDropdownPopover
                isOpen={isTenantSelectorOpen}
                onClose={() => setIsTenantSelectorOpen(false)}
                className={isOpen ? 'left-0 top-full mt-1.5' : 'left-full top-0 ml-2'}
              />
            </>
          ) : (
            <div
              data-testid="sidebar-tenant-badge-readonly"
              className={`w-full flex items-center rounded-2xl border border-white/10 bg-white/5 text-slate-300 select-none ${
                isOpen ? 'px-3 py-2 justify-start gap-2' : 'p-2 justify-center'
              }`}
              title={`Empresa asignada: ${activeTenant?.razonSocial || activeTenant?.nombre || 'La Pezcaderia SAS'}`}
            >
              <Building2 size={16} strokeWidth={1.5} className="text-slate-400 shrink-0" />
              {isOpen && (
                <div className="flex flex-col text-left min-w-0">
                  <span className="text-xs font-bold text-white truncate leading-tight">
                    {activeTenant?.razonSocial || activeTenant?.nombre || 'La Pezcadería SAS'}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 truncate">
                    {activeTenant?.nit ? `NIT: ${activeTenant.nit}` : 'NIT: 901.888.777-4'}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Lista de Navegación por 5 Dominios con Scroll Vertical Visible (CH-LAY-07 & TASK-067-09 Teclado) */}
        <nav
          data-testid="sidebar-nav-scroll"
          aria-label="Navegación principal del ERP"
          onKeyDown={(e) => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
            const visibleButtons = Array.from(
              e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])')
            ).filter((btn) => !btn.closest('[hidden]'));
            if (visibleButtons.length === 0) return;

            const currentIndex = visibleButtons.indexOf(document.activeElement as HTMLButtonElement);
            let nextIndex = 0;
            if (e.key === 'ArrowDown') {
              nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % visibleButtons.length;
            } else if (e.key === 'ArrowUp') {
              nextIndex = currentIndex <= 0 ? visibleButtons.length - 1 : currentIndex - 1;
            } else if (e.key === 'Home') {
              nextIndex = 0;
            } else if (e.key === 'End') {
              nextIndex = visibleButtons.length - 1;
            }

            e.preventDefault();
            visibleButtons[nextIndex]?.focus();
          }}
          className={`flex-1 min-h-0 overflow-y-auto overscroll-contain py-1 space-y-3 sidebar-visible-scroll ${isOpen ? 'px-3' : 'px-1'}`}
        >
          {visibleCategories.map((category) => {
            const isExpanded = activeOpenDomainId === category.id;
            return (
            <div key={category.id} data-testid={`sidebar-domain-${category.id}`} className="space-y-1">
              {/* Título de Categoría en Mayúsculas y Alto Tracking (Acordeón Excluyente TASK-067-02) */}
              {isOpen ? (
                <button
                  type="button"
                  data-testid={`sidebar-accordion-toggle-${category.id}`}
                  aria-expanded={isExpanded}
                  aria-controls={`sidebar-domain-panel-${category.id}`}
                  onClick={() => setOpenDomainId(isExpanded ? '' : category.id)}
                  className={`w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-[10px] font-extrabold tracking-widest uppercase select-none transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    isLightMode
                      ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                  }`}
                >
                  <span>{category.title}</span>
                  <span className="flex items-center gap-1.5">
                    <span className="text-[9px] font-mono text-slate-400/80 bg-white/5 px-1.5 py-0.5 rounded-md border border-white/5">
                      {category.items.length}
                    </span>
                    <ChevronDown
                      size={12}
                      strokeWidth={1.5}
                      className={`transition-transform duration-200 ${isExpanded ? 'rotate-0' : '-rotate-90'}`}
                    />
                  </span>
                </button>
              ) : (
                <div className="h-px bg-white/10 my-2 mx-1" />
              )}

              {/* Lista de Ítems */}
              <div
                id={`sidebar-domain-panel-${category.id}`}
                hidden={isOpen && !isExpanded}
                aria-hidden={isOpen && !isExpanded}
                className={`space-y-1 ${isOpen ? 'pl-5' : ''}`}
              >
                {category.items.map((item) => {
                  const isActive = item.activeKeys
                    ? item.activeKeys.includes(currentView)
                    : currentView === item.key;
                  return (
                    <button
                      key={item.key}
                      data-testid={item.testId}
                      id={item.testId}
                      onClick={() => onSelectView(item.key)}
                      onMouseEnter={(e) => updateCollapsedTooltipPos(item.key, e.currentTarget)}
                      onFocus={(e) => updateCollapsedTooltipPos(item.key, e.currentTarget)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`transition-all duration-200 cursor-pointer relative group flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                        isOpen
                          ? `w-full h-9 gap-3 px-3 rounded-xl text-xs ${
                              isActive
                                ? isLightMode
                                  ? 'border-l-4 border-l-[#0EA5E9] bg-sky-50 text-[#0369A1] font-bold border border-sky-300/60'
                                  : 'border-l-4 border-l-[#0EA5E9] bg-sky-500/15 text-white font-bold border border-sky-400/25'
                                : isLightMode
                                ? 'border-l-4 border-l-transparent text-slate-700 hover:text-slate-900 hover:bg-slate-100 font-medium'
                                : 'border-l-4 border-l-transparent text-slate-300 hover:text-white hover:bg-white/10 font-medium'
                            }`
                          : `w-11 h-11 mx-auto justify-center rounded-2xl ${
                              isActive
                                ? isLightMode
                                  ? 'border-l-4 border-l-[#0EA5E9] bg-sky-50 text-[#0369A1] border border-sky-300/60'
                                  : 'border-l-4 border-l-[#0EA5E9] bg-sky-500/15 text-white border border-sky-400/25'
                                : isLightMode
                                ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                                : 'text-slate-400 hover:text-white hover:bg-white/10'
                            }`
                      }`}
                      title={item.label}
                      aria-label={item.label}
                    >
                      <item.icon
                        size={isOpen ? 16 : 18}
                        strokeWidth={1.5}
                        className={`shrink-0 transition-transform group-hover:scale-110 ${
                          isActive
                            ? 'text-[#0EA5E9]'
                            : isLightMode
                            ? 'text-slate-600 group-hover:text-slate-900'
                            : 'text-slate-400 group-hover:text-white'
                        }`}
                      />

                      {isOpen && <span className="truncate flex-1 text-left">{item.label}</span>}

                      {/* Contador Dinámico en Modo Expandido */}
                      {isOpen && item.badge !== undefined && (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-black font-mono shrink-0 ${
                            isActive
                              ? 'bg-white text-sky-600'
                              : 'bg-white/10 text-white border border-white/10'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}

                      {/* Tooltip Flotante Translúcido (Progressive Disclosure sin clipping de scroll) */}
                      {!isOpen && (
                        <div
                          role="tooltip"
                          style={
                            collapsedTooltipPos?.key === item.key
                              ? { top: `${collapsedTooltipPos.top}px`, left: `${collapsedTooltipPos.left}px` }
                              : { left: '72px' }
                          }
                          className="sidebar-tooltip fixed opacity-0 pointer-events-none group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 group-focus-within:opacity-100 -translate-x-2 -translate-y-1/2 transition-all duration-150 px-3 py-1.5 bg-slate-900/95 text-white border border-white/10 rounded-xl text-xs font-semibold whitespace-nowrap shadow-2xl shadow-black/80 z-50 flex items-center gap-2"
                        >
                          <span>{item.label}</span>
                          {item.badge !== undefined && (
                            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-white/20 text-white font-mono">
                              {item.badge}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            );
          })}
        </nav>

        {/* Sticky Footer Estricto de 3 Elementos: Estado de Caja, Cerrar Sesión, v3.2 */}
        {isOpen ? (
          <div
            data-testid="sidebar-footer"
            className={`mt-auto shrink-0 p-3 mx-3 mb-3 border-t text-[10px] flex flex-col gap-2 font-medium ${
              isLightMode ? 'border-[var(--border-color)] text-slate-600' : 'border-white/10 text-slate-400'
            }`}
          >
            <button
              type="button"
              data-testid="sidebar-footer-cash-status"
              onClick={() => onSelectView('caja')}
              aria-label={cashStatusTooltip}
              title={cashStatusTooltip}
              className={`w-full py-1.5 px-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                isCashOpen
                  ? isLightMode
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                  : isLightMode
                  ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                  : 'bg-amber-500/10 border-amber-500/25 text-amber-300 hover:bg-amber-500/20'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isCashOpen ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                <span className="truncate">{cashStatusLabel}</span>
              </span>
            </button>

            <button
              type="button"
              id="sidebar-btn-logout"
              data-testid="sidebar-btn-logout"
              onClick={handleLogoutClick}
              aria-label="Cerrar Sesión"
              title="Cerrar Sesión"
              className="w-full py-1.5 px-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 flex items-center justify-center gap-2 text-xs font-bold transition-all cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <LogOut size={14} strokeWidth={1.5} />
              <span>Cerrar Sesión</span>
            </button>

            <div
              data-testid="sidebar-footer-version"
              tabIndex={0}
              aria-label="Versión v3.2"
              title="Versión v3.2"
              className="flex items-center justify-end px-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <span className="font-mono text-slate-400/80 font-bold">v3.2</span>
            </div>
          </div>
        ) : (
          <div
            data-testid="sidebar-footer"
            className={`mt-auto shrink-0 p-2 mb-2 border-t flex flex-col items-center gap-2 ${
              isLightMode ? 'border-[var(--border-color)]' : 'border-white/10'
            }`}
          >
            <button
              type="button"
              data-testid="sidebar-footer-cash-status"
              onClick={() => onSelectView('caja')}
              aria-label={cashStatusTooltip}
              title={cashStatusTooltip}
              className={`relative group w-9 h-9 rounded-xl border flex items-center justify-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                isCashOpen
                  ? isLightMode
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                  : isLightMode
                  ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                  : 'bg-amber-500/10 border-amber-500/25 text-amber-300 hover:bg-amber-500/20'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-2.5 h-2.5 rounded-full ${
                  isCashOpen ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <div
                role="tooltip"
                className="sidebar-tooltip opacity-0 pointer-events-none group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 group-focus-within:opacity-100 -translate-x-2 transition-all duration-150 absolute left-full ml-3 px-3 py-1.5 bg-slate-900/95 text-white border border-white/10 rounded-xl text-xs font-semibold whitespace-nowrap shadow-2xl shadow-black/80 z-50"
              >
                {cashStatusTooltip}
              </div>
            </button>

            <button
              type="button"
              id="sidebar-btn-logout"
              data-testid="sidebar-btn-logout"
              onClick={handleLogoutClick}
              aria-label="Cerrar Sesión"
              title="Cerrar Sesión"
              className="relative group w-9 h-9 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 flex items-center justify-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <LogOut size={14} strokeWidth={1.5} />
              <div
                role="tooltip"
                className="sidebar-tooltip opacity-0 pointer-events-none group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 group-focus-within:opacity-100 -translate-x-2 transition-all duration-150 absolute left-full ml-3 px-3 py-1.5 bg-slate-900/95 text-white border border-white/10 rounded-xl text-xs font-semibold whitespace-nowrap shadow-2xl shadow-black/80 z-50"
              >
                Cerrar Sesión
              </div>
            </button>

            <div
              data-testid="sidebar-footer-version"
              tabIndex={0}
              aria-label="Versión v3.2"
              title="Versión v3.2"
              className="relative group px-1.5 py-0.5 rounded text-[9px] font-mono text-slate-400 font-bold cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <span>v3.2</span>
              <div
                role="tooltip"
                className="sidebar-tooltip opacity-0 pointer-events-none group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 group-focus-within:opacity-100 -translate-x-2 transition-all duration-150 absolute left-full ml-3 top-1/2 -translate-y-1/2 px-3 py-1.5 bg-slate-900/95 text-white border border-white/10 rounded-xl text-xs font-semibold whitespace-nowrap shadow-2xl shadow-black/80 z-50"
              >
                Versión v3.2
              </div>
            </div>
          </div>
        )}
      </aside>
    </>
  );
};
