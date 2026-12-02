import React from 'react';

export const RouteLoadingFallback: React.FC = () => (
  <div
    role="status"
    aria-label="Cargando módulo"
    data-testid="route-loading-fallback"
    className="w-full min-h-[320px] flex flex-col items-center justify-center gap-3 p-8 text-slate-400"
  >
    <div className="w-8 h-8 rounded-full border-2 border-slate-700 border-t-sky-500 animate-spin" />
    <span className="text-xs font-medium tracking-wide">Cargando módulo...</span>
  </div>
);
