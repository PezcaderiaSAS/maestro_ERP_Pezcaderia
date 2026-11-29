import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useGlobalKeybindings } from '../hooks/useGlobalKeybindings';

describe('TASK-066-07 / ERP-UX-007: Centralized Global Keybindings & F4 Collision Resolution', () => {
  let onNavigatePOS: ReturnType<typeof vi.fn>;
  let onNavigateKanban: ReturnType<typeof vi.fn>;
  let onOpenOmnibox: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    onNavigatePOS = vi.fn();
    onNavigateKanban = vi.fn();
    onOpenOmnibox = vi.fn();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('1. Fuera de POS (ej: dashboard), presionar F4 previene el default y navega a POS', () => {
    renderHook(() =>
      useGlobalKeybindings({
        currentView: 'dashboard',
        onNavigatePOS,
        onNavigateKanban,
      })
    );

    const event = new KeyboardEvent('keydown', { key: 'F4', cancelable: true });
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault');
    window.dispatchEvent(event);

    expect(preventDefaultSpy).toHaveBeenCalled();
    expect(onNavigatePOS).toHaveBeenCalledTimes(1);
  });

  it('2. Dentro de POS (currentView === "pos"), presionar F4 NO dispara la navegación global (aislado para descuento)', () => {
    renderHook(() =>
      useGlobalKeybindings({
        currentView: 'pos',
        onNavigatePOS,
        onNavigateKanban,
      })
    );

    const event = new KeyboardEvent('keydown', { key: 'F4', cancelable: true });
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault');
    window.dispatchEvent(event);

    // No debe consumir el evento ni navegar
    expect(preventDefaultSpy).not.toHaveBeenCalled();
    expect(onNavigatePOS).not.toHaveBeenCalled();
  });

  it('3. Fuera de Kanban, presionar F7 navega a comandas_kanban', () => {
    renderHook(() =>
      useGlobalKeybindings({
        currentView: 'dashboard',
        onNavigatePOS,
        onNavigateKanban,
      })
    );

    const event = new KeyboardEvent('keydown', { key: 'F7', cancelable: true });
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault');
    window.dispatchEvent(event);

    expect(preventDefaultSpy).toHaveBeenCalled();
    expect(onNavigateKanban).toHaveBeenCalledTimes(1);
  });

  it('4. Si ya estamos en comandas_kanban, presionar F7 no dispara navegación redundante', () => {
    renderHook(() =>
      useGlobalKeybindings({
        currentView: 'comandas_kanban',
        onNavigatePOS,
        onNavigateKanban,
      })
    );

    const event = new KeyboardEvent('keydown', { key: 'F7', cancelable: true });
    window.dispatchEvent(event);

    expect(onNavigateKanban).not.toHaveBeenCalled();
  });

  it('5. En un elemento input o textarea, los atajos de navegación son ignorados', () => {
    renderHook(() =>
      useGlobalKeybindings({
        currentView: 'dashboard',
        onNavigatePOS,
        onNavigateKanban,
      })
    );

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    const event = new KeyboardEvent('keydown', { key: 'F4', cancelable: true, bubbles: true });
    input.dispatchEvent(event);

    expect(onNavigatePOS).not.toHaveBeenCalled();
    document.body.removeChild(input);
  });

  it('6. Si isEnabled es false, no se intercepta ninguna tecla', () => {
    renderHook(() =>
      useGlobalKeybindings({
        currentView: 'dashboard',
        onNavigatePOS,
        isEnabled: false,
      })
    );

    const event = new KeyboardEvent('keydown', { key: 'F4', cancelable: true });
    window.dispatchEvent(event);

    expect(onNavigatePOS).not.toHaveBeenCalled();
  });

  it('7. Ctrl+K abre el Omnibox cuando no se está en POS', () => {
    renderHook(() =>
      useGlobalKeybindings({
        currentView: 'dashboard',
        onOpenOmnibox,
      })
    );

    const event = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true });
    window.dispatchEvent(event);

    expect(onOpenOmnibox).toHaveBeenCalledTimes(1);
  });

  it('8. Ctrl+K no abre Omnibox global cuando se está en POS (reservado para búsqueda/atajos POS)', () => {
    renderHook(() =>
      useGlobalKeybindings({
        currentView: 'pos',
        onOpenOmnibox,
      })
    );

    const event = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true });
    window.dispatchEvent(event);

    expect(onOpenOmnibox).not.toHaveBeenCalled();
  });
});
