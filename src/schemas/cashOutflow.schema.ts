// src/schemas/cashOutflow.schema.ts
// Esquema Zod, categorías contables NIIF y catálogos para registro de gastos y salidas de caja

import { z } from 'zod';
import type { TipoSalidaCaja } from '../types/cash.types';

export const NIIF_OUTFLOW_CATEGORIES = [
  '5105 - Gastos de Personal / Vales de Nómina',
  '5135 - Servicios Públicos y Telecomunicaciones',
  '5145 - Mantenimiento y Reparaciones',
  '5235 - Fletes, Transporte y Acarreos',
  '5195 - Diversos / Insumos Operativos',
  '1105 - Retiro / Traslado de Efectivo',
  '4175 - Devoluciones y Rebajas en Ventas',
  '5199 - Otros Gastos Operativos',
] as const;

export const TIPO_SALIDA_CAJA_LABELS: Record<TipoSalidaCaja, string> = {
  GASTO_OPERATIVO: 'Gasto Operativo',
  RETIRO_EFECTIVO: 'Retiro de Efectivo',
  VALE_NOMINA: 'Vale de Nómina',
  DEVOLUCION_CLIENTE: 'Devolución a Cliente',
  OTRO: 'Otro',
};

export const MEDIO_PAGO_SALIDA_OPTIONS = [
  {
    value: 'EFECTIVO',
    label: 'Efectivo (Impacta arqueo físico)',
    impactsDrawer: true,
  },
  {
    value: 'TRANSFERENCIA',
    label: 'Transferencia Bancaria (Solo flujo total)',
    impactsDrawer: false,
  },
  {
    value: 'BILLETERA_DIGITAL',
    label: 'Billetera Digital (Solo flujo total)',
    impactsDrawer: false,
  },
] as const;

export const cashOutflowZodSchema = z.object({
  tipoMovimiento: z.enum([
    'GASTO_OPERATIVO',
    'RETIRO_EFECTIVO',
    'VALE_NOMINA',
    'DEVOLUCION_CLIENTE',
    'OTRO',
  ]),
  monto: z
    .number({ invalid_type_error: 'El monto debe ser un número válido' })
    .positive('El monto debe ser mayor a 0'),
  medioPago: z
    .enum(['EFECTIVO', 'TRANSFERENCIA', 'BILLETERA_DIGITAL'])
    .default('EFECTIVO'),
  categoriaGasto: z
    .string()
    .trim()
    .min(1, 'La categoría contable NIIF es obligatoria'),
  terceroNombre: z.string().trim().optional(),
  concepto: z
    .string()
    .trim()
    .min(5, 'El concepto debe tener al menos 5 caracteres'),
  soporteUrl: z.string().trim().optional(),
});

export type CashOutflowInput = z.infer<typeof cashOutflowZodSchema>;
