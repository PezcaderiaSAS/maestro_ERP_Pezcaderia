import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EmptyState } from '../components/ui/EmptyState';

describe('EmptyState Component (TASK-067-50)', () => {
  it('renderiza SVG sutil con opacity-50, título, subtítulo y CTAs con min-h-[44px]', () => {
    const onPrimary = vi.fn();
    const onSecondary = vi.fn();

    render(
      <EmptyState
        title="Sin elementos"
        subtitle="No hay datos disponibles."
        primaryAction={{ label: 'Recargar', onClick: onPrimary, testId: 'primary-cta' }}
        secondaryAction={{ label: 'Volver', onClick: onSecondary, testId: 'secondary-cta' }}
      />
    );

    const iconWrap = screen.getByTestId('empty-state-icon');
    expect(iconWrap.className).toContain('opacity-50');
    expect(iconWrap.querySelector('svg')).toBeTruthy();

    expect(screen.getByText('Sin elementos')).toBeInTheDocument();
    expect(screen.getByText('No hay datos disponibles.')).toBeInTheDocument();

    const primaryBtn = screen.getByTestId('primary-cta');
    const secondaryBtn = screen.getByTestId('secondary-cta');
    expect(primaryBtn.className).toContain('min-h-[44px]');
    expect(secondaryBtn.className).toContain('min-h-[44px]');

    fireEvent.click(primaryBtn);
    fireEvent.click(secondaryBtn);
    expect(onPrimary).toHaveBeenCalledTimes(1);
    expect(onSecondary).toHaveBeenCalledTimes(1);
  });

  it('renderiza icono personalizado, iconos opcionales en acciones y omite subtítulo o acciones no definidas', () => {
    const onPrimary = vi.fn();

    const { rerender } = render(
      <EmptyState
        testId="custom-empty"
        className="my-custom-class"
        icon={<svg data-testid="custom-empty-svg" />}
        title="Solo título"
        primaryAction={{
          label: 'Reintentar',
          onClick: onPrimary,
          icon: <svg data-testid="primary-action-icon" />,
          testId: 'custom-primary-btn',
        }}
        secondaryAction={{
          label: 'Cancelar',
          onClick: vi.fn(),
          icon: <svg data-testid="secondary-action-icon" />,
          testId: 'custom-secondary-btn',
        }}
      />
    );

    const root = screen.getByTestId('custom-empty');
    expect(root.className).toContain('my-custom-class');

    const iconWrap = screen.getByTestId('custom-empty-icon');
    expect(iconWrap.className).toContain('opacity-50');
    expect(screen.getByTestId('custom-empty-svg')).toBeInTheDocument();
    expect(screen.getByText('Solo título')).toBeInTheDocument();
    expect(root.querySelector('p')).toBeNull();

    const primaryBtn = screen.getByTestId('custom-primary-btn');
    const secondaryBtn = screen.getByTestId('custom-secondary-btn');
    expect(primaryBtn.querySelector('[data-testid="primary-action-icon"]')).toBeTruthy();
    expect(secondaryBtn.querySelector('[data-testid="secondary-action-icon"]')).toBeTruthy();

    fireEvent.click(primaryBtn);
    expect(onPrimary).toHaveBeenCalledTimes(1);

    rerender(<EmptyState testId="minimal-empty" title="Vacío mínimo" />);
    expect(screen.getByTestId('minimal-empty')).toBeInTheDocument();
    expect(screen.getByTestId('minimal-empty-icon').querySelector('svg')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
