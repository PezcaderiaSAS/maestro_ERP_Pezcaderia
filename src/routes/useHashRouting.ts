import { useEffect, useMemo } from 'react';
import { createLogger } from '../lib/consoleLogger';
import { useAppStore } from '../store/useAppStore';
import {
  APP_ROUTES_METADATA,
  AppRouteId,
  isValidAppRouteId,
} from './AppRoute';

export interface ParsedHashRoute {
  routeId: AppRouteId;
  params?: Record<string, string>;
}

/**
 * Función pura para resolver hashes simples (`#/nomina`), multi-segmento (`#/finanzas/nomina`)
 * y query params (`#/ventas/b2b-externo?clienteId=c1`) a un `AppRouteId` válido.
 */
export function parseHashToRoute(
  hash: string,
  pathname = '',
  search = ''
): ParsedHashRoute | null {
  const cleanHash = (hash || '').replace(/^#/, '').trim();
  const [hashPath, hashQuery = ''] = cleanHash.split('?');

  const useHash = Boolean(hashPath && hashPath !== '/');
  const rawPath = useHash ? hashPath : pathname || '';
  const activeQuery = useHash ? hashQuery : (search || '').replace(/^\?/, '');

  const segment = rawPath.replace(/^\/+|\/+$/g, '').toLowerCase().trim();
  if (!segment) return null;

  let resolvedRoute: AppRouteId | null = null;
  if (isValidAppRouteId(segment)) {
    resolvedRoute = segment;
  } else {
    const normalizedPath = `/${segment}`;
    const metaMatch = Object.values(APP_ROUTES_METADATA).find(
      (meta) => meta.path.toLowerCase() === normalizedPath
    );
    if (metaMatch) {
      resolvedRoute = metaMatch.id;
    }
  }

  if (!resolvedRoute) return null;

  const paramsObj: Record<string, string> = {};
  if (activeQuery) {
    const sp = new URLSearchParams(activeQuery);
    sp.forEach((value, key) => {
      paramsObj[key] = value;
    });
  }

  return {
    routeId: resolvedRoute,
    params: Object.keys(paramsObj).length > 0 ? paramsObj : undefined,
  };
}

function areRouteParamsEqual(
  a?: Record<string, any>,
  b?: Record<string, any>
): boolean {
  const aEntries = Object.entries(a ?? {}).filter(([, v]) => v !== undefined && v !== null);
  const bEntries = Object.entries(b ?? {}).filter(([, v]) => v !== undefined && v !== null);
  if (aEntries.length !== bEntries.length) return false;
  const bMap = new Map(bEntries.map(([k, v]) => [k, String(v)]));
  return aEntries.every(([k, v]) => bMap.get(k) === String(v));
}

function buildHashWithParams(
  routeId: string,
  params?: Record<string, any>
): string {
  const base = `#/${routeId}`;
  if (!params) return base;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `${base}?${qs}` : base;
}

/**
 * Hook para la sincronización reactiva de URL hash con useAppStore.setCurrentView.
 * Soporta navegación fluida por deep-linking y PWA (SPEC-052 / SPEC-053).
 */
export function useHashRouting() {
  const log = useMemo(() => createLogger('HashRouting'), []);
  const currentView = useAppStore((s) => s.currentView);
  const currentRouteParams = useAppStore((s) => s.currentRouteParams);
  const setCurrentView = useAppStore((s) => s.setCurrentView);

  useEffect(() => {
    const syncHashRoute = () => {
      const parsed = parseHashToRoute(
        window.location.hash,
        window.location.pathname,
        window.location.search
      );

      if (parsed) {
        const liveState = useAppStore.getState();
        if (
          liveState.currentView !== parsed.routeId ||
          !areRouteParamsEqual(liveState.currentRouteParams, parsed.params)
        ) {
          setCurrentView(parsed.routeId as any, parsed.params);
        }
      }
    };

    syncHashRoute();
    window.addEventListener('hashchange', syncHashRoute);
    return () => window.removeEventListener('hashchange', syncHashRoute);
  }, [setCurrentView]);

  useEffect(() => {
    const liveState = useAppStore.getState();
    if (
      liveState.currentView !== currentView ||
      !areRouteParamsEqual(liveState.currentRouteParams, currentRouteParams)
    ) {
      return;
    }

    log.info('navegacion', { vista: currentView });

    const currentHashParsed = parseHashToRoute(window.location.hash);
    if (
      currentHashParsed &&
      currentHashParsed.routeId === currentView &&
      areRouteParamsEqual(currentHashParsed.params, currentRouteParams)
    ) {
      return;
    }

    const targetHash = currentView ? buildHashWithParams(currentView, currentRouteParams) : '';
    if (targetHash && window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }, [currentView, currentRouteParams, log]);
}
