import { z } from 'zod';
import type { Cliente } from '../types/erp.types';

/**
 * Extrae únicamente los dígitos numéricos de una identificación (NIT, CC o CE).
 */
export function cleanIdentificationDigits(raw: string | number | undefined | null): string {
  return String(raw ?? '').replace(/\D/g, '');
}

/**
 * Elimina valores falsos prellenados legacy (ej. 'Sede Comercial') en direcciones,
 * devolviendo cadena vacía para que la UI muestre únicamente el placeholder descriptivo.
 */
export function sanitizeAddressDefault(raw: string | undefined | null): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || /^sede\s+comercial$/i.test(trimmed)) {
    return '';
  }
  return trimmed;
}

/**
 * Detecta tokens literales corruptos ('null', 'undefined', 'NaN') sin generar falsos positivos
 * sobre palabras legítimas como "Anulado" o nombres propios ("Nancy", "Fernando").
 */
export function containsLiteralNullToken(value: string): boolean {
  if (!value) return false;
  return /\b(null|undefined|nan)\b/i.test(value.trim());
}

/**
 * Identifica si una secuencia numérica limpia corresponde a un número celular colombiano (10 dígitos iniciado en 3).
 */
export function isColombianMobilePhone(cleanDigits: string): boolean {
  return /^3\d{9}$/.test(cleanDigits);
}

/**
 * Extrae los dígitos locales de un teléfono colombiano (removiendo prefijo +57 opcional si supera 10 dígitos).
 */
export function extractColombianPhoneDigits(raw: string | undefined | null): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.startsWith('57') && digits.length > 10) {
    return digits.slice(2);
  }
  return digits;
}

/**
 * Formatea un teléfono colombiano válido: +57 300 000 0000 para celulares (10 dígitos) o 60X XXX XXXX / 7 dígitos.
 */
export function formatColombianPhone(raw: string | undefined | null): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  const digits = extractColombianPhoneDigits(trimmed);
  if (digits.length === 10 && digits.startsWith('3')) {
    return `+57 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  if (digits.length === 10) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  if (digits.length === 7) {
    return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  }
  return trimmed;
}

const VALID_ID_CHARS_REGEX = /^[0-9.\-\s]+$/;

export const ClientMasterSchema = z
  .object({
    nombre: z
      .string({ required_error: 'El nombre o razón social es obligatorio.' })
      .trim()
      .min(2, 'El nombre o razón social debe tener mínimo 2 caracteres.'),
    identificacion: z
      .string({ required_error: 'El número de identificación es obligatorio.' })
      .trim()
      .min(1, 'El número de identificación es obligatorio.'),
    tipoIdentificacion: z.enum(['NIT', 'CC', 'CE']).default('NIT'),
    digitoVerificacion: z
      .string()
      .regex(/^\d?$/, 'El DV debe ser un dígito entre 0 y 9.')
      .optional()
      .default(''),
    tipoPersona: z.enum(['NATURAL', 'JURIDICA']).default('JURIDICA'),
    regimenTributario: z
      .enum(['RESPONSABLE_IVA', 'NO_RESPONSABLE_IVA', 'REGIMEN_SIMPLE', 'GRAN_CONTRIBUYENTE'])
      .optional()
      .default('NO_RESPONSABLE_IVA'),
    responsabilidadFiscal: z.string().optional().default('R-99-PN'),
    departamento: z.string().optional().default(''),
    municipioDane: z
      .string()
      .regex(/^(\d{5})?$/, 'El código DANE del municipio debe tener 5 dígitos.')
      .optional()
      .default(''),
    direccion: z.string().optional().default(''),
    telefono: z.string().optional().default(''),
    email: z.string().optional().default(''),
    ciudad: z.string().optional().default(''),
    tipoPrecio: z.enum(['POS', 'RESTAURANTE', 'MAYORISTA']).default('POS'),
    encargadoCompras: z.string().optional().default(''),
    cupoCredito: z.number().min(0, 'El cupo de crédito no puede ser negativo.').default(0),
    tenantId: z.string().optional().default('default'),
  })
  .superRefine((data, ctx) => {
    const textChecks: Array<[keyof typeof data, string]> = [
      ['nombre', 'Nombre o Razón Social'],
      ['identificacion', 'Número de Identificación'],
      ['direccion', 'Dirección'],
      ['telefono', 'Teléfono'],
      ['email', 'Correo Electrónico'],
      ['ciudad', 'Ciudad'],
      ['encargadoCompras', 'Encargado de Compras'],
    ];

    for (const [field, label] of textChecks) {
      const value = data[field];
      if (typeof value === 'string' && value.trim().length > 0 && containsLiteralNullToken(value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [field],
          message: `${label} contiene texto literal inválido ('null', 'undefined' o 'NaN').`,
        });
      }
    }

    if (data.telefono && data.telefono.trim().length > 0) {
      const phoneDigits = extractColombianPhoneDigits(data.telefono);
      if (phoneDigits.length < 7 || phoneDigits.length > 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['telefono'],
          message: 'El celular/teléfono debe tener entre 7 y 10 dígitos válidos.',
        });
      }
    }

    if (!VALID_ID_CHARS_REGEX.test(data.identificacion)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['identificacion'],
        message: 'La identificación solo permite dígitos, puntos o guiones (sin letras ni símbolos como "*").',
      });
      return;
    }

    const cleanId = cleanIdentificationDigits(data.identificacion);
    if (cleanId.length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['identificacion'],
        message: 'El número de identificación debe tener mínimo 5 dígitos.',
      });
      return;
    }

    if (cleanId.length > 15) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['identificacion'],
        message: 'El número de identificación no puede superar 15 dígitos.',
      });
      return;
    }

    if (data.tipoIdentificacion === 'NIT' && isColombianMobilePhone(cleanId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['identificacion'],
        message: 'El número ingresado corresponde a un teléfono celular y no a un NIT válido.',
      });
    }
  });

export type ClientMasterInput = z.infer<typeof ClientMasterSchema>;

export type ClientValidationField =
  | 'nombre'
  | 'identificacion'
  | 'direccion'
  | 'telefono'
  | 'email'
  | 'ciudad'
  | 'encargadoCompras'
  | 'cupoCredito';

export interface ClientUniquenessResult {
  unique: boolean;
  duplicateClient?: Cliente;
  cleanIdentification: string;
  normalizedTenantId: string;
}

/**
 * Verifica unicidad compuesta por (tenant_id, numero_identificacion_limpio).
 */
export function validateClientIdentificationUniqueness(params: {
  identificacion: string;
  tenantId?: string | null;
  existingClients: Cliente[];
  excludeClientId?: string | null;
}): ClientUniquenessResult {
  const cleanIdentification = cleanIdentificationDigits(params.identificacion);
  const normalizedTenantId = (params.tenantId || 'default').trim() || 'default';

  if (!cleanIdentification) {
    return { unique: true, cleanIdentification, normalizedTenantId };
  }

  const duplicateClient = params.existingClients.find((client) => {
    if (params.excludeClientId && client.id === params.excludeClientId) {
      return false;
    }
    const clientTenantId = (client.tenantId || normalizedTenantId).trim() || 'default';
    if (clientTenantId !== normalizedTenantId) {
      return false;
    }
    return cleanIdentificationDigits(client.identificacion) === cleanIdentification;
  });

  return {
    unique: !duplicateClient,
    duplicateClient,
    cleanIdentification,
    normalizedTenantId,
  };
}

export interface ClientMasterValidationResult {
  valid: boolean;
  errors: Partial<Record<ClientValidationField | 'form', string>>;
  firstError: string | null;
  cleanIdentification: string;
  parsed?: ClientMasterInput;
}

/**
 * Validación integral de formulario o registro de cliente: esquema Zod estricto + unicidad multi-tenant.
 */
export function validateClientMasterRecord(
  input: Partial<ClientMasterInput> & { identificacion?: string; nombre?: string; tenantId?: string },
  existingClients: Cliente[],
  options: { excludeClientId?: string | null } = {}
): ClientMasterValidationResult {
  const errors: Partial<Record<ClientValidationField | 'form', string>> = {};
  const parsedRes = ClientMasterSchema.safeParse(input);

  if (!parsedRes.success) {
    for (const issue of parsedRes.error.issues) {
      const key = (issue.path[0] as ClientValidationField | undefined) || 'form';
      if (!errors[key]) {
        errors[key] = issue.message;
      }
    }
  }

  const cleanId = cleanIdentificationDigits(input.identificacion);
  if (!errors.identificacion && cleanId.length >= 5) {
    const uniqueness = validateClientIdentificationUniqueness({
      identificacion: cleanId,
      tenantId: input.tenantId,
      existingClients,
      excludeClientId: options.excludeClientId,
    });
    if (!uniqueness.unique) {
      errors.identificacion = `Ya existe un cliente en este tenant con la identificación ${cleanId}${uniqueness.duplicateClient ? ` (${uniqueness.duplicateClient.nombre})` : ''}.`;
    }
  }

  const firstError = Object.values(errors).find(Boolean) || null;
  return {
    valid: Object.keys(errors).length === 0 && parsedRes.success,
    errors,
    firstError,
    cleanIdentification: cleanId,
    parsed: parsedRes.success ? parsedRes.data : undefined,
  };
}
