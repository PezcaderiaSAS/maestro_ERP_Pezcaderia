import { create } from 'zustand';
import * as localDb from '../services/localDb';
import { zustandConsoleMiddleware } from '../lib/consoleMiddleware';
import { AppRouteId, type ERPViewKey } from '../routes/AppRoute';
import { type ActiveUserSession, DEFAULT_INITIAL_SELLERS } from '../utils/roleMapper';

export type UserRole =
  | 'admin'
  | 'gerencia'
  | 'administrativo'
  | 'supervisor'
  | 'contador'
  | 'vendedor'
  | 'cajero'
  | 'bodeguero'
  | 'repartidor'
  | 'bodega';
export type ThemeMode = 'pezcaderia-glass' | 'pezcaderia-light' | 'hyper-cobalt' | 'carbon-teal' | 'chrome-violet' | 'legacy' | 'obsidian';

interface AppState {
  userRole: UserRole;
  currentUser: ActiveUserSession | null;
  currentView: AppRouteId | ERPViewKey;
  currentRouteParams?: Record<string, any>;
  sidebarOpen: boolean;
  theme: ThemeMode;
  setUserRole: (role: UserRole) => void;
  setCurrentUser: (user: ActiveUserSession) => void;
  logoutUser: () => void;
  setCurrentView: (view: AppRouteId | ERPViewKey, params?: Record<string, any>) => void;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

const rawSavedTheme = localDb.load<string>('theme', 'pezcaderia-glass');
const defaultFallbackUser = import.meta.env.PROD ? null : DEFAULT_INITIAL_SELLERS[0];
const initialUser = localDb.load<ActiveUserSession | null>('currentUser', defaultFallbackUser);
const initialRole = initialUser?.rol || localDb.load<UserRole>('role', import.meta.env.PROD ? 'vendedor' : 'admin');
const validThemes: ThemeMode[] = ['pezcaderia-glass', 'pezcaderia-light', 'hyper-cobalt', 'carbon-teal', 'chrome-violet'];
const initialTheme: ThemeMode = validThemes.includes(rawSavedTheme as ThemeMode)
  ? (rawSavedTheme as ThemeMode)
  : 'pezcaderia-glass';

const POS_COLLAPSED_HASHES = new Set([
  '#/pos',
  '#/mostrador',
  '#/pos-offline',
  '#/ventas/pos',
  '#/ventas/mostrador',
  '#/ventas/pos-offline',
]);

export function getInitialSidebarOpen(): boolean {
  if (typeof window === 'undefined') return true;
  if (window.innerWidth < 1024) return false;
  const rawHash = (window.location.hash || '').trim().toLowerCase().split('?')[0];
  const normalizedHash = rawHash.endsWith('/') && rawHash.length > 2 ? rawHash.slice(0, -1) : rawHash;
  if (POS_COLLAPSED_HASHES.has(normalizedHash)) {
    return false;
  }
  return true;
}

export const useAppStore = create<AppState>()(
  zustandConsoleMiddleware((set) => ({
  userRole: initialRole,
  currentUser: initialUser,
  currentView: 'dashboard',
  sidebarOpen: getInitialSidebarOpen(),
  theme: initialTheme,

  setUserRole: (role) => {
    localDb.save('role', role);
    set((state) => ({
      userRole: role,
      currentUser: state.currentUser ? { ...state.currentUser, rol: role } : null,
    }));
  },

  setCurrentUser: (user) => {
    localDb.save('currentUser', user);
    localDb.save('role', user.rol);
    set({ currentUser: user, userRole: user.rol });
  },

  logoutUser: () => {
    localDb.remove('currentUser');
    set({ currentUser: null });
  },

  setCurrentView: (view, params) =>
    set((state) => ({
      currentView: view,
      currentRouteParams: params,
      sidebarOpen:
        view === 'pos' || view === 'mostrador' || view === 'pos_offline'
          ? false
          : typeof window !== 'undefined' && window.innerWidth < 1024
          ? false
          : state.sidebarOpen,
    })),

  setSidebarOpen: (open) => set({ sidebarOpen: open }),

  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),

  setTheme: (newTheme: ThemeMode) => {
    localDb.save('theme', newTheme);
    set({ theme: newTheme });
  },

  toggleTheme: () => set((state) => {
    const themeCycle: ThemeMode[] = ['pezcaderia-glass', 'pezcaderia-light', 'hyper-cobalt', 'carbon-teal', 'chrome-violet'];
    const currentIndex = themeCycle.indexOf(state.theme as any);
    const nextTheme = currentIndex >= 0 ? themeCycle[(currentIndex + 1) % themeCycle.length] : 'pezcaderia-glass';
    localDb.save('theme', nextTheme);
    return { theme: nextTheme };
  }),
  })));
