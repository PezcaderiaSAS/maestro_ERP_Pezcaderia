/**
 * Algoritmo Oficial de la DIAN (Colombia) - Validación y Cálculo de Dígito de Verificación (Módulo 11)
 */

const DIAN_PRIMES = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];

/**
 * Calcula el Dígito de Verificación (DV) para un NIT o Cédula colombiana usando Módulo 11.
 * @param nit Número de identificación sin puntos, guiones ni DV.
 * @returns Dígito de verificación (0-9).
 */
export function calcularDigitoVerificacion(nit: string | number): number {
  const cleanNit = String(nit).replace(/\D/g, '');
  if (!cleanNit || cleanNit.length === 0) return 0;

  const len = cleanNit.length;
  let suma = 0;

  for (let i = 0; i < len; i++) {
    const digito = parseInt(cleanNit.charAt(i), 10);
    // Factores ponderados en orden inverso
    const ponderacion = DIAN_PRIMES[len - i - 1];
    suma += digito * (ponderacion || 0);
  }

  const residuo = suma % 11;
  if (residuo === 0 || residuo === 1) {
    return residuo;
  }
  return 11 - residuo;
}

/**
 * Valida si un NIT con formato "NIT-DV" o "NIT" es válido y extrae sus componentes.
 */
export function validarNitCompleto(nitInput: string): {
  isValid: boolean;
  nit: string;
  dvCalculado: number;
  dvIngresado?: number;
} {
  const parts = nitInput.trim().split('-');
  const cleanNit = parts[0].replace(/\D/g, '');
  const dvCalculado = calcularDigitoVerificacion(cleanNit);

  if (parts.length > 1) {
    const dvIngresado = parseInt(parts[1].replace(/\D/g, ''), 10);
    return {
      isValid: dvCalculado === dvIngresado,
      nit: cleanNit,
      dvCalculado,
      dvIngresado,
    };
  }

  return {
    isValid: cleanNit.length >= 6,
    nit: cleanNit,
    dvCalculado,
  };
}

/**
 * Determina heurísticamente si un NIT corresponde a Persona Jurídica o Persona Natural en Colombia.
 * Los NITs de empresas suelen comenzar con 8xx o 9xx y tener 9 dígitos.
 */
export function determinarTipoPersonaPorNit(nit: string): 'NATURAL' | 'JURIDICA' {
  const clean = nit.replace(/\D/g, '');
  if (clean.length === 9 && (clean.startsWith('8') || clean.startsWith('9'))) {
    return 'JURIDICA';
  }
  return 'NATURAL';
}

export type RegimenTributarioDian =
  | 'RESPONSABLE_IVA'
  | 'NO_RESPONSABLE_IVA'
  | 'REGIMEN_SIMPLE'
  | 'GRAN_CONTRIBUYENTE';

export type ResponsabilidadFiscalDian = 'R-99-PN' | 'O-13' | 'O-15' | 'O-23' | 'O-47';

export interface DianCatalogOption<T extends string = string> {
  code: T;
  label: string;
}

export interface DaneMunicipio {
  codigoDane: string;
  municipio: string;
  departamento: string;
}

export const DIAN_REGIMENES_TRIBUTARIOS: readonly DianCatalogOption<RegimenTributarioDian>[] = [
  { code: 'NO_RESPONSABLE_IVA', label: 'No Responsable de IVA' },
  { code: 'RESPONSABLE_IVA', label: 'Responsable de IVA (Régimen Común)' },
  { code: 'REGIMEN_SIMPLE', label: 'Régimen Simple de Tributación (RST)' },
  { code: 'GRAN_CONTRIBUYENTE', label: 'Gran Contribuyente' },
] as const;

export const DIAN_RESPONSABILIDADES_FISCALES: readonly DianCatalogOption<ResponsabilidadFiscalDian>[] = [
  { code: 'R-99-PN', label: 'R-99-PN — No aplica - Otros' },
  { code: 'O-13', label: 'O-13 — Gran Contribuyente' },
  { code: 'O-15', label: 'O-15 — Autoretenedor' },
  { code: 'O-23', label: 'O-23 — Agente de retención IVA' },
  { code: 'O-47', label: 'O-47 — Régimen Simple de Tributación' },
] as const;

export const DANE_MUNICIPIOS_COLOMBIA: readonly DaneMunicipio[] = [
  { codigoDane: '11001', municipio: 'Bogotá', departamento: 'Bogotá D.C.' },
  { codigoDane: '68001', municipio: 'Bucaramanga', departamento: 'Santander' },
  { codigoDane: '68276', municipio: 'Floridablanca', departamento: 'Santander' },
  { codigoDane: '68307', municipio: 'Girón', departamento: 'Santander' },
  { codigoDane: '68547', municipio: 'Piedecuesta', departamento: 'Santander' },
  { codigoDane: '68081', municipio: 'Barrancabermeja', departamento: 'Santander' },
  { codigoDane: '05001', municipio: 'Medellín', departamento: 'Antioquia' },
  { codigoDane: '05266', municipio: 'Envigado', departamento: 'Antioquia' },
  { codigoDane: '05360', municipio: 'Itagüí', departamento: 'Antioquia' },
  { codigoDane: '05088', municipio: 'Bello', departamento: 'Antioquia' },
  { codigoDane: '76001', municipio: 'Cali', departamento: 'Valle del Cauca' },
  { codigoDane: '76520', municipio: 'Palmira', departamento: 'Valle del Cauca' },
  { codigoDane: '08001', municipio: 'Barranquilla', departamento: 'Atlántico' },
  { codigoDane: '13001', municipio: 'Cartagena', departamento: 'Bolívar' },
  { codigoDane: '54001', municipio: 'Cúcuta', departamento: 'Norte de Santander' },
  { codigoDane: '66001', municipio: 'Pereira', departamento: 'Risaralda' },
  { codigoDane: '17001', municipio: 'Manizales', departamento: 'Caldas' },
  { codigoDane: '73001', municipio: 'Ibagué', departamento: 'Tolima' },
  { codigoDane: '50001', municipio: 'Villavicencio', departamento: 'Meta' },
  { codigoDane: '47001', municipio: 'Santa Marta', departamento: 'Magdalena' },
  { codigoDane: '20001', municipio: 'Valledupar', departamento: 'Cesar' },
  { codigoDane: '23001', municipio: 'Montería', departamento: 'Córdoba' },
  { codigoDane: '52001', municipio: 'Pasto', departamento: 'Nariño' },
  { codigoDane: '19001', municipio: 'Popayán', departamento: 'Cauca' },
  { codigoDane: '63001', municipio: 'Armenia', departamento: 'Quindío' },
  { codigoDane: '15001', municipio: 'Tunja', departamento: 'Boyacá' },
  { codigoDane: '41001', municipio: 'Neiva', departamento: 'Huila' },
  { codigoDane: '70001', municipio: 'Sincelejo', departamento: 'Sucre' },
  { codigoDane: '85001', municipio: 'Yopal', departamento: 'Casanare' },
  { codigoDane: '25754', municipio: 'Soacha', departamento: 'Cundinamarca' },
  { codigoDane: '25175', municipio: 'Chía', departamento: 'Cundinamarca' },
] as const;

export const DANE_DEPARTAMENTOS: readonly string[] = Array.from(
  new Set(DANE_MUNICIPIOS_COLOMBIA.map((m) => m.departamento))
).sort((a, b) => a.localeCompare(b, 'es'));

/**
 * Calcula el Dígito de Verificación (DV) retornando cadena vacía cuando la entrada no contiene dígitos.
 */
export function calcularDigitoVerificacionSeguro(identificacion: string | number | undefined | null): string {
  const cleanDigits = String(identificacion ?? '').replace(/\D/g, '');
  if (!cleanDigits) return '';
  return String(calcularDigitoVerificacion(cleanDigits));
}

function normalizeGeoText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function getMunicipiosPorDepartamento(departamento: string): DaneMunicipio[] {
  const norm = normalizeGeoText(departamento || '');
  return DANE_MUNICIPIOS_COLOMBIA.filter((m) => normalizeGeoText(m.departamento) === norm);
}

export function findMunicipioDaneByCode(codigoDane: string | undefined | null): DaneMunicipio | undefined {
  const clean = String(codigoDane ?? '').replace(/\D/g, '');
  if (!clean) return undefined;
  return DANE_MUNICIPIOS_COLOMBIA.find((m) => m.codigoDane === clean);
}

export function findMunicipioDaneByCityName(ciudad: string | undefined | null): DaneMunicipio | undefined {
  const norm = normalizeGeoText(ciudad || '');
  if (!norm) return undefined;
  return (
    DANE_MUNICIPIOS_COLOMBIA.find((m) => normalizeGeoText(m.municipio) === norm) ||
    DANE_MUNICIPIOS_COLOMBIA.find(
      (m) => norm.includes(normalizeGeoText(m.municipio)) || normalizeGeoText(m.municipio).includes(norm)
    )
  );
}
