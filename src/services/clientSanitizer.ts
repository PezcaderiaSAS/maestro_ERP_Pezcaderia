import type { Cliente } from '../types/erp.types';
import {
  ClientMasterSchema,
  cleanIdentificationDigits,
  containsLiteralNullToken,
  isColombianMobilePhone,
} from '../schemas/clientMaster.schema';

export type SanitizationIssueType =
  | 'LITERAL_NULL_REMOVED'
  | 'INVALID_CHARS_STRIPPED'
  | 'MOBILE_RECLASSIFIED_FROM_NIT'
  | 'SHORT_OR_UNRECOVERABLE_ID'
  | 'DUPLICATE_IDENTIFICATION';

export interface SanitizedClientAuditEntry {
  clientId: string;
  nombre: string;
  tenantId: string;
  originalIdentification: string;
  cleanIdentification: string;
  issue: SanitizationIssueType;
  action: 'REPAIRED' | 'QUARANTINED' | 'DEDUPLICATED';
  detail: string;
}

export interface SingleClientSanitizationResult {
  client: Cliente;
  repaired: boolean;
  quarantined: boolean;
  issues: SanitizationIssueType[];
  originalIdentification: string;
  cleanIdentification: string;
}

export interface ClientSanitizationReport {
  totalScanned: number;
  cleanClients: Cliente[];
  quarantinedClients: Cliente[];
  duplicateClients: Cliente[];
  repairedCount: number;
  quarantinedCount: number;
  deduplicatedCount: number;
  auditLog: SanitizedClientAuditEntry[];
}

/**
 * Elimina tokens literales corruptos ('null', 'undefined', 'NaN') conservando texto válido.
 */
export function sanitizeTextField(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw
    .replace(/\b(null|undefined|nan)\b/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Sanea de forma inmutable un registro individual de cliente y determina si requiere reparación o cuarentena.
 */
export function sanitizeSingleClient(cliente: Cliente): SingleClientSanitizationResult {
  const issues: SanitizationIssueType[] = [];
  let repaired = false;
  let quarantined = false;

  const cloned: Cliente = { ...cliente };
  const textFields: Array<keyof Pick<Cliente, 'nombre' | 'direccion' | 'telefono' | 'email' | 'ciudad' | 'encargadoCompras'>> = [
    'nombre',
    'direccion',
    'telefono',
    'email',
    'ciudad',
    'encargadoCompras',
  ];

  for (const field of textFields) {
    const rawValue = cloned[field];
    if (typeof rawValue === 'string' && rawValue.trim().length > 0 && containsLiteralNullToken(rawValue)) {
      const sanitizedValue = sanitizeTextField(rawValue);
      cloned[field] = sanitizedValue as never;
      repaired = true;
      if (!issues.includes('LITERAL_NULL_REMOVED')) {
        issues.push('LITERAL_NULL_REMOVED');
      }
    }
  }

  const originalIdentification = String(cliente.identificacion ?? '').trim();
  const hasInvalidNonSeparatorChars =
    originalIdentification.length > 0 && !/^[0-9.\-\s]+$/.test(originalIdentification);

  let cleanIdentification = '';

  if (hasInvalidNonSeparatorChars) {
    const segments = originalIdentification
      .split(/[^0-9.\-]+/)
      .map((s) => cleanIdentificationDigits(s))
      .filter((s) => s.length > 0);

    const primarySegment = segments[0] || '';
    const secondarySegment = segments[1] || '';

    if (primarySegment.length >= 5 && primarySegment.length <= 15) {
      cleanIdentification = primarySegment;
      if (
        (!cloned.telefono || !cloned.telefono.trim()) &&
        secondarySegment.length >= 7 &&
        secondarySegment.length <= 10
      ) {
        cloned.telefono = secondarySegment;
      }
      repaired = true;
      issues.push('INVALID_CHARS_STRIPPED');
    } else {
      cleanIdentification = cleanIdentificationDigits(originalIdentification);
      quarantined = true;
      cloned.activo = false;
      issues.push('SHORT_OR_UNRECOVERABLE_ID');
    }
  } else {
    cleanIdentification = cleanIdentificationDigits(originalIdentification);
    if (cleanIdentification.length < 5 || cleanIdentification.length > 15) {
      quarantined = true;
      cloned.activo = false;
      issues.push('SHORT_OR_UNRECOVERABLE_ID');
    } else if (cleanIdentification !== originalIdentification) {
      repaired = true;
    }
  }

  if (!quarantined && cloned.tipoIdentificacion === 'NIT' && isColombianMobilePhone(cleanIdentification)) {
    if (!cloned.telefono || !cloned.telefono.trim()) {
      cloned.telefono = cleanIdentification;
    }
    quarantined = true;
    cloned.activo = false;
    issues.push('MOBILE_RECLASSIFIED_FROM_NIT');
  }

  if (cleanIdentification.length > 0) {
    cloned.identificacion = cleanIdentification;
  }

  if ((cloned.nombre || '').trim().length < 2) {
    quarantined = true;
    cloned.activo = false;
    if (!issues.includes('SHORT_OR_UNRECOVERABLE_ID')) {
      issues.push('SHORT_OR_UNRECOVERABLE_ID');
    }
  }

  return {
    client: cloned,
    repaired,
    quarantined,
    issues,
    originalIdentification,
    cleanIdentification,
  };
}

/**
 * Procesa un lote completo de clientes en modo inmutable:
 * repara datos recuperables, aísla corruptos en cuarentena y deduplica por (tenant_id, numero_identificacion_limpio).
 */
export function sanitizeClientsBatch(
  clients: Cliente[],
  defaultTenantId = 'default'
): ClientSanitizationReport {
  const cleanClients: Cliente[] = [];
  const quarantinedClients: Cliente[] = [];
  const duplicateClients: Cliente[] = [];
  const auditLog: SanitizedClientAuditEntry[] = [];
  const seenKeys = new Set<string>();

  let repairedCount = 0;

  for (const rawClient of clients) {
    const tenantId = (rawClient.tenantId || defaultTenantId).trim() || defaultTenantId;
    const sanitized = sanitizeSingleClient(rawClient);
    const candidate: Cliente = {
      ...sanitized.client,
      tenantId,
    };

    if (sanitized.quarantined) {
      quarantinedClients.push(candidate);
      auditLog.push({
        clientId: rawClient.id,
        nombre: candidate.nombre || rawClient.nombre,
        tenantId,
        originalIdentification: sanitized.originalIdentification,
        cleanIdentification: sanitized.cleanIdentification,
        issue: sanitized.issues[0] || 'SHORT_OR_UNRECOVERABLE_ID',
        action: 'QUARANTINED',
        detail: `Registro puesto en cuarentena (${sanitized.issues.join(', ')})`,
      });
      continue;
    }

    const compositeKey = `${tenantId}::${sanitized.cleanIdentification}`;
    if (seenKeys.has(compositeKey)) {
      duplicateClients.push(candidate);
      auditLog.push({
        clientId: rawClient.id,
        nombre: candidate.nombre,
        tenantId,
        originalIdentification: sanitized.originalIdentification,
        cleanIdentification: sanitized.cleanIdentification,
        issue: 'DUPLICATE_IDENTIFICATION',
        action: 'DEDUPLICATED',
        detail: `Identificación limpia duplicada (${compositeKey})`,
      });
      continue;
    }

    const schemaCheck = ClientMasterSchema.safeParse(candidate);
    if (!schemaCheck.success) {
      quarantinedClients.push({ ...candidate, activo: false });
      auditLog.push({
        clientId: rawClient.id,
        nombre: candidate.nombre || rawClient.nombre,
        tenantId,
        originalIdentification: sanitized.originalIdentification,
        cleanIdentification: sanitized.cleanIdentification,
        issue: 'SHORT_OR_UNRECOVERABLE_ID',
        action: 'QUARANTINED',
        detail: schemaCheck.error.issues[0]?.message || 'Falló validación estricta Zod',
      });
      continue;
    }

    seenKeys.add(compositeKey);
    cleanClients.push(candidate);

    if (sanitized.repaired) {
      repairedCount += 1;
      auditLog.push({
        clientId: rawClient.id,
        nombre: candidate.nombre,
        tenantId,
        originalIdentification: sanitized.originalIdentification,
        cleanIdentification: sanitized.cleanIdentification,
        issue: sanitized.issues[0] || 'INVALID_CHARS_STRIPPED',
        action: 'REPAIRED',
        detail: `Registro reparado (${sanitized.issues.join(', ') || 'IDENT_NORMALIZED'})`,
      });
    }
  }

  return {
    totalScanned: clients.length,
    cleanClients,
    quarantinedClients,
    duplicateClients,
    repairedCount,
    quarantinedCount: quarantinedClients.length,
    deduplicatedCount: duplicateClients.length,
    auditLog,
  };
}
