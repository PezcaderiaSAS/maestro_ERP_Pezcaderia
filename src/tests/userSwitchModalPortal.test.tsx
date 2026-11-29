// src/tests/userSwitchModalPortal.test.tsx
// Verifica que UserSwitchModal se renderice vía createPortal en document.body
// evitando quedar atrapado dentro de <header style="transform: translateZ(0)"> en EnterpriseTopbar.

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EnterpriseTopbar } from '../components/layout/EnterpriseTopbar';
import { useAppStore } from '../store/useAppStore';

describe('UserSwitchModal Portal & Viewport Containment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({
      currentUser: {
        id: 'usr-1',
        nombre: 'Diego Díaz',
        rol: 'vendedor',
        email: 'diego@pezcaderia.co',
      } as any,
    });
  });

  it('al abrir UserSwitchModal desde EnterpriseTopbar, se monta en document.body vía portal y nunca dentro de <header>', () => {
    render(
      <EnterpriseTopbar
        currentView="clientes"
        onNavigateHome={vi.fn()}
        onNavigatePOS={vi.fn()}
        onNavigateKanban={vi.fn()}
        onToggleSidebar={vi.fn()}
        theme="pezcaderia-glass"
        onToggleTheme={vi.fn()}
      />
    );

    const profileBtn = screen.getByTestId('topbar-user-profile');
    fireEvent.click(profileBtn);

    const dialog = screen.getByRole('dialog');
    const header = screen.getByTestId('enterprise-topbar');
    const modalCard = screen.getByTestId('user-switch-modal-card');

    expect(dialog).toBeInTheDocument();
    expect(header.contains(dialog)).toBe(false);
    expect(document.body.contains(dialog)).toBe(true);
    expect(modalCard.className).toContain('max-h-[90vh]');
    expect(modalCard.className).toContain('overflow-y-auto');
  });
});
