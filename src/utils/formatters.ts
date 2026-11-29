export interface FormatCOPOptions {
  /** Agrega prefijo '+' explícito para montos estrictamente positivos */
  showPlus?: boolean;
  /** Agrega sufijo ' COP' al final del valor formateado */
  withCurrencyCode?: boolean;
}

/**
 * Formatea un monto monetario en pesos colombianos ($ 1.000 con punto de miles).
 * Normaliza 0, -0, valores que redondean a 0 y no numéricos a '$ 0' (nunca '-$0' ni '-$ 0').
 */
export function formatCOP(
  amount: number | string | null | undefined,
  options: FormatCOPOptions = {}
): string {
  const { showPlus = false, withCurrencyCode = false } = options;
  const parsed = typeof amount === 'string' ? Number(amount) : amount;
  const rounded =
    typeof parsed === 'number' && Number.isFinite(parsed) ? Math.round(parsed) : 0;

  const suffix = withCurrencyCode ? ' COP' : '';
  if (rounded === 0) {
    return `$ 0${suffix}`;
  }

  const absFormatted = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  if (rounded < 0) {
    return `-$ ${absFormatted}${suffix}`;
  }

  const prefix = showPlus ? '+$ ' : '$ ';
  return `${prefix}${absFormatted}${suffix}`;
}

/**
 * Formatea ingresos operativos: '$ 0' cuando es cero o '+$ 1.000' cuando es > 0.
 */
export function formatIngresoCOP(
  amount: number | string | null | undefined,
  options: Omit<FormatCOPOptions, 'showPlus'> = {}
): string {
  const parsed = typeof amount === 'string' ? Number(amount) : amount;
  const rounded =
    typeof parsed === 'number' && Number.isFinite(parsed) ? Math.round(Math.abs(parsed)) : 0;
  if (rounded === 0) {
    return formatCOP(0, options);
  }
  return formatCOP(rounded, { ...options, showPlus: true });
}

/**
 * Formatea egresos operativos: '$ 0' neutro cuando es cero (sin signo negativo) o '-$ 1.000' cuando es > 0.
 */
export function formatEgresoCOP(
  amount: number | string | null | undefined,
  options: Omit<FormatCOPOptions, 'showPlus'> = {}
): string {
  const parsed = typeof amount === 'string' ? Number(amount) : amount;
  const rounded =
    typeof parsed === 'number' && Number.isFinite(parsed) ? Math.round(Math.abs(parsed)) : 0;
  if (rounded === 0) {
    return formatCOP(0, options);
  }
  return formatCOP(-rounded, options);
}
