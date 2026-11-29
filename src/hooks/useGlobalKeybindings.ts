// src/hooks/useGlobalKeybindings.ts
// Hook centralizado para atajos de navegación y shell del ERP (SPEC-066 / ERP-UX-007)

import { useEffect } from 'react';
import type { ERPViewKey } from '../components/layout/EnterpriseSidebar';

export interface GlobalKeybindingsOptions {
  /** Vista activa actual en el shell */
  currentView?: ERPViewKey | string;
  /** Callback para navegar al Punto de Venta */
  onNavigatePOS?: () => void;
  /** Callback para navegar al Kanban de Comandas / Preventas */
  onNavigateKanban?: () => void;
  /** Callback para abrir el Omnibox global (Cmd+K) */
  onOpenOmnibox?: () => void;
  /** Habilitar o suspender la captura global (default: true) */
  isEnabled?: boolean;
}

/**
 * Hook centralizado para orquestar los atajos de teclado globales del ERP.
 * Resuelve de forma determinista la colisión del atajo F4 (TASK-066-07 / ERP-UX-007):
 * - Cuando currentView === 'pos', el atajo F4 NO es interceptado por el shell global,
 *   dejando el evento libre y exclusivo para el módulo POS (+ Descuento F4).
 * - Cuando currentView !== 'pos', presionar F4 previene el comportamiento del navegador
 *   y navega inmediatamente al Punto de Venta (Facturar POS).
 * - Cuando currentView !== 'comandas_kanban', presionar F7 navega a Comandas & Preventas.
 * - Ctrl+K / Cmd+K abre el Omnibox si no se encuentra en POS.
 */
export function useGlobalKeybindings({
  currentView,
  onNavigatePOS,
  onNavigateKanban,
  onOpenOmnibox,
  isEnabled = true,
}: GlobalKeybindingsOptions): void {
  useEffect(() => {
    if (!isEnabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignorar si el usuario está interactuando con inputs, textareas o elementos editables
      const activeElement = document.activeElement as HTMLElement | null;
      const tagName = (activeElement?.tagName || '').toLowerCase();
      if (tagName === 'input' || tagName === 'textarea' || activeElement?.isContentEditable) {
        return;
      }

      // F4: Acceso Rápido a POS
      if (e.key === 'F4') {
        if (currentView === 'pos') {
          // Aislamiento: En POS el atajo F4 pertenece exclusivamente al modal de descuento del carrito
          return;
        }
        if (onNavigatePOS) {
          e.preventDefault();
          onNavigatePOS();
        }
        return;
      }

      // F7: Acceso Rápido a Comandas & Preventas Kanban
      if (e.key === 'F7') {
        if (currentView === 'comandas_kanban') {
          return;
        }
        e.preventDefault();
        if (onNavigateKanban) {
          onNavigateKanban();
        } else if (onNavigatePOS) {
          onNavigatePOS();
        }
        return;
      }

      // Ctrl+K / Cmd+K: Omnibox Global fuera de POS
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        if (currentView !== 'pos' && onOpenOmnibox) {
          e.preventDefault();
          onOpenOmnibox();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentView, onNavigatePOS, onNavigateKanban, onOpenOmnibox, isEnabled]);
}
