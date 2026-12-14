/**
 * src/config/tenantConfig.ts
 * Aislamiento Multi-Tenant Dinámico y Gobernanza de Verticales (SPEC-066 / TASK-066-02).
 * Proporciona configuración y tipado para adaptar la experiencia de usuario (navegación,
 * KPIs, semáforos, etiquetas, filtros de caja y básculas) según el rubro o vertical de la empresa.
 */

export type TenantVertical = 'seafood' | 'hardware' | 'general';
export type CashRegisterMode = 'single' | 'multi' | 'auto';

export interface TenantFeatureConfig {
  vertical: TenantVertical;
  displayName: string;
  hasWeighingScale: boolean;
  hasFishingModules: boolean;
  hasPescadoCashFilter: boolean;
  cashRegisterMode?: CashRegisterMode;
  blockCashOverdraft?: boolean;
  hiddenNavKeys: string[];
  labels: {
    stockBufferNotice: string;
    dispatchReady: (count: number) => string;
    transitSummary: (listos: number, enRuta: number) => string;
  };
}

export const SEAFOOD_CONFIG: TenantFeatureConfig = {
  vertical: 'seafood',
  displayName: 'Pescadería & Productos del Mar',
  hasWeighingScale: true,
  hasFishingModules: true,
  hasPescadoCashFilter: true,
  cashRegisterMode: 'auto',
  hiddenNavKeys: [],
  labels: {
    stockBufferNotice: 'Control FEFO y Cavas Activas',
    dispatchReady: (count: number) => `${count} listos en cava`,
    transitSummary: (listos: number, enRuta: number) => `${listos} listos en cava · ${enRuta} en furgón`,
  },
};

export const HARDWARE_CONFIG: TenantFeatureConfig = {
  vertical: 'hardware',
  displayName: 'Ferretería & Suministros Industriales',
  hasWeighingScale: false,
  hasFishingModules: false,
  hasPescadoCashFilter: false,
  cashRegisterMode: 'auto',
  hiddenNavKeys: [
    'compras_muelle',
    'alquiler_cf',
    'despiece',
    'portal_b2b',
  ],
  labels: {
    stockBufferNotice: 'Pasillos y Estanterías',
    dispatchReady: (count: number) => `${count} listos en bodega`,
    transitSummary: (listos: number, enRuta: number) => `${listos} listos en almacén · ${enRuta} en despacho`,
  },
};

export const GENERAL_CONFIG: TenantFeatureConfig = {
  vertical: 'general',
  displayName: 'Comercio General',
  hasWeighingScale: false,
  hasFishingModules: false,
  hasPescadoCashFilter: false,
  cashRegisterMode: 'auto',
  hiddenNavKeys: [
    'compras_muelle',
    'alquiler_cf',
    'despiece',
  ],
  labels: {
    stockBufferNotice: 'Bodega Central',
    dispatchReady: (count: number) => `${count} listos en bodega`,
    transitSummary: (listos: number, enRuta: number) => `${listos} listos en bodega · ${enRuta} en tránsito`,
  },
};

/**
 * Obtiene la configuración de características según el ID del tenant o su rubro de negocio.
 * Por defecto en el ecosistema de La Pezcadería ERP, si no se especifica tenant se asume SEAFOOD_CONFIG.
 * @param tenantId Identificador único del tenant (e.g. 'tenant-01', 'tenant-03')
 * @param rubro Rubro de la empresa (e.g. 'PESCADERIA', 'FERRETERIA')
 */
export function getTenantConfig(
  tenantId?: string | null,
  rubro?: string | null
): TenantFeatureConfig {
  const id = (tenantId || '').toLowerCase().trim();
  const rub = (rubro || '').toLowerCase().trim();

  // Ferretería Josase o rubro FERRETERIA / HARDWARE
  if (
    id === 'tenant-03' ||
    id === 'tenant-02' ||
    rub === 'ferreteria' ||
    rub === 'hardware' ||
    id.includes('josase') ||
    rub.includes('ferret')
  ) {
    return HARDWARE_CONFIG;
  }

  // Comercio General explícito para tenants desconocidos
  if (id && id !== 'tenant-01' && !id.includes('pezca') && rub !== 'pescaderia' && rub !== 'seafood') {
    return GENERAL_CONFIG;
  }

  // La Pezcadería (tenant-01, rubro pesca, o contexto por defecto del ERP)
  return SEAFOOD_CONFIG;
}
