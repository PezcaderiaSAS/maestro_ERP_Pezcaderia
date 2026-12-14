import { create } from 'zustand';
import type { IDataService } from '../types/services.types';
import { LocalDataService } from '../services/LocalDataService';
import { zustandConsoleMiddleware } from '../lib/consoleMiddleware';
import type { SellerAccordionOption } from '../views/pos/components/SellerAccordionSelector';

let dataService: IDataService = new LocalDataService();
export const setEmployeeDataService = (ds: IDataService) => { dataService = ds; };

export interface Empleado {
  id: string;
  tenantId?: string;
  nombre: string;
  corto?: string;
  identificacion: string;
  rolAcceso: 'ADMINISTRADOR' | 'VENDEDOR' | 'BODEGUERO' | 'REPARTIDOR' | 'GERENTE';
  cargo: string;
  salarioBase: number;
  fechaIngreso: string;
  tipoContrato: 'INDEFINIDO' | 'FIJO' | 'PRESTACION_SERVICIOS' | 'APRENDIZAJE';
  estado: 'ACTIVO' | 'INACTIVO' | 'VACACIONES' | 'INCAPACIDAD';
  prestamosActivos: number;
  auxilioTransporte: number;
  telefono: string;
  email: string;
  riesgoARL: 'I' | 'II' | 'III' | 'IV' | 'V';
  aplicaExoneracion: boolean;
  pinAcceso?: string; // PIN de 4 dígitos numéricos para acceso rápido POS
  avatarColor?: string; // Gradiente o color para identificación táctil
}

export const JOSASE_BASELINE_SELLERS: SellerAccordionOption[] = [
  { id: 'user-josase-01', nombre: 'DIEGO IVAN DIAZ ANAYA', corto: 'Diego Díaz', rol: 'VENDEDOR' },
  { id: 'user-josase-02', nombre: 'LUIS EDUARDO BANQUEZ MEJIA', corto: 'Luis Banquez', rol: 'VENDEDOR' },
  { id: 'user-josase-03', nombre: 'DAVID SANTIAGO PALLARES', corto: 'Santiago Pallares', rol: 'VENDEDOR' },
  { id: 'user-josase-04', nombre: 'JUAN MANUEL MORA MORA', corto: 'Manuel Mora', rol: 'VENDEDOR' },
  { id: 'user-josase-05', nombre: 'JEYMY KATERINE MONSALVE CACERES', corto: 'Jeymy Monsalve', rol: 'VENDEDOR' },
];

const normalizeSellerText = (value: string | undefined | null): string => {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
};

const formatCortoName = (emp: Empleado): string => {
  if (emp.corto && emp.corto.trim().length > 0) {
    return emp.corto.trim();
  }
  const parts = (emp.nombre || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Vendedor';
  const shortParts = parts.slice(0, 2);
  const isAllUpper = emp.nombre === emp.nombre.toUpperCase();
  if (!isAllUpper) {
    return shortParts.join(' ');
  }
  return shortParts
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

const isPosSellerRole = (emp: Empleado): boolean => {
  if (emp.rolAcceso === 'VENDEDOR') return true;
  const cargoUpper = (emp.cargo || '').toUpperCase();
  return cargoUpper.includes('VENDEDOR') || cargoUpper.includes('ASESOR');
};

export function getActivePosSellers(
  empleados: Empleado[],
  tenantId?: string | null,
  tenantRazonSocial?: string | null
): SellerAccordionOption[] {
  const list = Array.isArray(empleados) ? empleados : [];
  const matchesTenant = (emp: Empleado) => !tenantId || !emp.tenantId || emp.tenantId === tenantId;

  const isJosase =
    tenantId === 'tenant-03' ||
    (tenantRazonSocial || '').toLowerCase().includes('josase');

  const deactivatedIds = new Set<string>();
  const deactivatedNames = new Set<string>();
  const activeById = new Map<string, Empleado>();

  for (const emp of list) {
    if (!emp || !matchesTenant(emp)) continue;
    const normName = normalizeSellerText(emp.nombre);
    if (emp.estado !== 'ACTIVO') {
      if (emp.id) deactivatedIds.add(emp.id);
      if (normName) deactivatedNames.add(normName);
    } else {
      activeById.set(emp.id, emp);
    }
  }

  const result: SellerAccordionOption[] = [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();

  if (isJosase) {
    for (const base of JOSASE_BASELINE_SELLERS) {
      const baseNormName = normalizeSellerText(base.nombre);
      if (deactivatedIds.has(base.id) || deactivatedNames.has(baseNormName)) {
        continue;
      }
      const override = activeById.get(base.id);
      const option: SellerAccordionOption = {
        id: base.id,
        nombre: override?.nombre || base.nombre,
        corto: override?.corto?.trim() || base.corto,
        rol: override?.rolAcceso || base.rol || 'VENDEDOR',
      };
      result.push(option);
      seenIds.add(option.id);
      seenNames.add(normalizeSellerText(option.nombre));
    }
  }

  for (const emp of list) {
    if (!emp || emp.estado !== 'ACTIVO' || !matchesTenant(emp) || !isPosSellerRole(emp)) {
      continue;
    }
    const normName = normalizeSellerText(emp.nombre);
    if (seenIds.has(emp.id) || (normName && seenNames.has(normName))) {
      continue;
    }
    result.push({
      id: emp.id,
      nombre: emp.nombre,
      corto: formatCortoName(emp),
      rol: emp.rolAcceso || 'VENDEDOR',
    });
    seenIds.add(emp.id);
    if (normName) seenNames.add(normName);
  }

  if (!isJosase && result.length === 0) {
    return [
      {
        id: 'emp-vendedor-default',
        nombre: 'Vendedor de Turno',
        corto: 'Vendedor de Turno',
        rol: 'VENDEDOR',
      },
    ];
  }

  return result;
}

export interface NominaRegistro {
  id: string;
  empleadoId: string;
  empleadoNombre: string;
  fechaEmision: string;
  periodoInicio: string;
  periodoFin: string;
  diasTrabajados: number;
  tipoLiquidacion?: 'REGULAR' | 'VACACIONES' | 'LIQUIDACION_FINAL';
  salarioBaseProporcional: number;
  auxilioTransporte: number;
  horasExtrasDevengado: number;
  bonificaciones: number;
  viaticos: number;
  totalDevengado: number;
  saludDeduccion: number;
  pensionDeduccion: number;
  prestamosDeduccion: number;
  otrasDeducciones: number;
  totalDeducido: number;
  netoAPagar: number;
  estadoPago: 'PENDIENTE' | 'PAGADO';
  gastoIdGenerado?: string;
  baseCotizacionIBC: number;
  provisionCesantias: number;
  provisionInteresesCesantias: number;
  provisionPrima: number;
  provisionVacaciones: number;
  aportePensionEmpresa: number;
  aporteSaludEmpresa: number;
  aporteARL: number;
  aporteCCF: number;
  aporteSENAICBF: number;
  costoTotalEmpresa: number;
}

interface EmployeeState {
  empleados: Empleado[];
  nominas: NominaRegistro[];
  loadEmpleados: () => void;
  setEmpleados: (empleadosOrUpdater: any) => void;
  addEmpleado: (empleado: Empleado) => void;
  updateEmpleado: (id: string, data: Partial<Empleado>) => void;
  loadNominas: () => void;
  setNominas: (nominasOrUpdater: any) => void;
  addNomina: (nomina: NominaRegistro) => void;
  updateNomina: (id: string, data: Partial<NominaRegistro>) => void;
}

export const useEmployeeStore = create<EmployeeState>()(
  zustandConsoleMiddleware((set) => ({
  empleados: [],
  nominas: [],

  loadEmpleados: async () => {
    try {
      const loaded = await dataService.getAll<Empleado>('empleados');
      set({ empleados: loaded });
    } catch {
      set({ empleados: [] });
    }
  },

  setEmpleados: (empleadosOrUpdater: any) => set((state) => {
    const newEmpleados = typeof empleadosOrUpdater === 'function' ? empleadosOrUpdater(state.empleados) : empleadosOrUpdater;
    return { empleados: newEmpleados };
  }),

  addEmpleado: (empleado) => {
    dataService.create('empleados', empleado);
    set((state) => ({ empleados: [...state.empleados, empleado] }));
  },

  updateEmpleado: (id, data) => {
    dataService.update('empleados', id, data);
    set((state) => ({
      empleados: state.empleados.map(e => e.id === id ? { ...e, ...data } : e),
    }));
  },

  loadNominas: async () => {
    try {
      const loaded = await dataService.getAll<NominaRegistro>('nominas');
      set({ nominas: loaded });
    } catch {
      set({ nominas: [] });
    }
  },

  setNominas: (nominasOrUpdater: any) => set((state) => {
    const newNominas = typeof nominasOrUpdater === 'function' ? nominasOrUpdater(state.nominas) : nominasOrUpdater;
    return { nominas: newNominas };
  }),

  addNomina: (nomina) => {
    dataService.create('nominas', nomina);
    set((state) => ({ nominas: [...state.nominas, nomina] }));
  },

  updateNomina: (id, data) => {
    dataService.update('nominas', id, data);
    set((state) => ({
      nominas: state.nominas.map(n => n.id === id ? { ...n, ...data } : n),
    }));
  },
  })));
