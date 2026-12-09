import { getSupabaseClient } from '../lib/supabase';
import type { Account, LedgerEntry, LedgerTransactionPayload, ReferenceType } from '../types/accounting';
import { toCanonicalUuid } from '../utils/canonicalUuid';
import * as localDb from './localDb';

export interface TransactionCategory {
  debitAccountCode: string;
  creditAccountCode: string;
}

export const TRANSACTION_CATEGORIES: Record<string, TransactionCategory> = {
  'SALE_CASH': {
    debitAccountCode: '1105', // Caja
    creditAccountCode: '4135', // Ventas
  },
  'PURCHASE_CASH': {
    debitAccountCode: '1435', // Inventario
    creditAccountCode: '1105', // Caja
  },
  'EXPENSE_PAYROLL': {
    debitAccountCode: '5105', // Gastos de personal
    creditAccountCode: '1105', // Caja
  },
  'EXPENSE_GENERAL': {
    debitAccountCode: '5195', // Gastos diversos
    creditAccountCode: '1105', // Caja
  }
};

const CANONICAL_PUC_ACCOUNTS: Array<Pick<Account, 'code' | 'name' | 'type'>> = [
  { code: '1105', name: 'Caja General', type: 'ASSET' },
  { code: '1110', name: 'Bancos y Medios Digitales', type: 'ASSET' },
  { code: '1305', name: 'Clientes Nacionales (Cartera)', type: 'ASSET' },
  { code: '1435', name: 'Inventarios de Mercancías', type: 'ASSET' },
  { code: '4135', name: 'Ingresos Comercio al por Mayor y Menor', type: 'REVENUE' },
  { code: '5105', name: 'Gastos de Personal', type: 'EXPENSE' },
  { code: '5195', name: 'Gastos Operativos Diversos', type: 'EXPENSE' },
  { code: '6135', name: 'Costo de Ventas', type: 'EXPENSE' },
];

function resolveAccountingTenantId(explicitTenantId?: string): string {
  if (explicitTenantId && explicitTenantId.trim()) return explicitTenantId.trim();
  try {
    const persisted = localDb.load<any>('auth_session', null);
    return persisted?.activeTenant?.id || 'tenant-01';
  } catch {
    return 'tenant-01';
  }
}

function getLocalAccountsStorageKey(tenantId: string): string {
  return `pezcaderia_accounts::${tenantId}`;
}

function getLocalLedgerStorageKey(tenantId: string): string {
  return `pezcaderia_ledger_entries::${tenantId}`;
}

export function getLocalAccountsForTenant(explicitTenantId?: string): Account[] {
  const tenantId = resolveAccountingTenantId(explicitTenantId);
  const now = new Date().toISOString();
  const defaults: Account[] = CANONICAL_PUC_ACCOUNTS.map((acc) => ({
    id: toCanonicalUuid(`${tenantId}:${acc.code}`, 'accounts'),
    code: acc.code,
    name: acc.name,
    type: acc.type,
    is_active: true,
    created_at: now,
  }));

  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(getLocalAccountsStorageKey(tenantId));
    if (!raw) {
      localStorage.setItem(getLocalAccountsStorageKey(tenantId), JSON.stringify(defaults));
      return defaults;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : defaults;
  } catch {
    return defaults;
  }
}

export function getLocalLedgerEntriesForTenant(explicitTenantId?: string): LedgerEntry[] {
  const tenantId = resolveAccountingTenantId(explicitTenantId);
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(getLocalLedgerStorageKey(tenantId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function appendLocalLedgerEntries(entries: LedgerEntry[], explicitTenantId?: string): void {
  const tenantId = resolveAccountingTenantId(explicitTenantId);
  try {
    if (typeof localStorage === 'undefined') return;
    const existing = getLocalLedgerEntriesForTenant(tenantId);
    const updated = [...entries, ...existing];
    localStorage.setItem(getLocalLedgerStorageKey(tenantId), JSON.stringify(updated));
  } catch {
    // Fallback silencioso
  }
}

function isTestAccountingEnv(): boolean {
  const isNodeTest = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
  const isViteTest = typeof import.meta !== 'undefined' && (import.meta as any).env?.MODE === 'test';
  return Boolean(isNodeTest || isViteTest);
}

export const accountingService = {
  /**
   * Obtiene el ID de una cuenta basado en su código (ej. '1105')
   */
  async getAccountIdByCode(code: string, tenantId?: string): Promise<string> {
    if (!isTestAccountingEnv()) {
      try {
        const supabase = getSupabaseClient();
        const { data, error } = await supabase
          .from('accounts')
          .select('id')
          .eq('code', code)
          .limit(1)
          .maybeSingle();

        if (!error && data?.id) {
          return data.id;
        }
      } catch {
        // Fallback a catálogo local PUC
      }
    }

    const localAcc = getLocalAccountsForTenant(tenantId).find((a) => a.code === code);
    if (localAcc) return localAcc.id;
    throw new Error(`Cuenta contable con código ${code} no encontrada.`);
  },

  /**
   * Registra una transacción usando una categoría predefinida garantizando la partida doble.
   */
  async recordCategorizedTransaction(params: {
    categoryKey: keyof typeof TRANSACTION_CATEGORIES;
    amount: number;
    referenceType: ReferenceType;
    referenceId: string;
    description: string;
    branchId: string;
    createdBy: string;
    tenantId?: string;
  }): Promise<void> {
    const category = TRANSACTION_CATEGORIES[params.categoryKey];
    if (!category) {
      throw new Error(`Categoría de transacción '${params.categoryKey}' no existe.`);
    }

    const debitAccountId = await this.getAccountIdByCode(category.debitAccountCode, params.tenantId);
    const creditAccountId = await this.getAccountIdByCode(category.creditAccountCode, params.tenantId);

    const payload: LedgerTransactionPayload[] = [
      {
        account_id: debitAccountId,
        reference_type: params.referenceType,
        reference_id: params.referenceId,
        debit: params.amount,
        credit: 0,
        description: params.description,
        branch_id: params.branchId,
        created_by: params.createdBy
      },
      {
        account_id: creditAccountId,
        reference_type: params.referenceType,
        reference_id: params.referenceId,
        debit: 0,
        credit: params.amount,
        description: params.description,
        branch_id: params.branchId,
        created_by: params.createdBy
      }
    ];

    await this.recordManualTransaction(payload, params.tenantId);
  },

  /**
   * Registra un asiento contable personalizado (para casos más complejos).
   * Valida manualmente (aunque la BD también lo hará) que débitos = créditos antes de enviar.
   */
  async recordManualTransaction(entries: LedgerTransactionPayload[], tenantId?: string): Promise<void> {
    const totalDebit = Math.round(entries.reduce((sum, e) => sum + (Number(e.debit) || 0), 0) * 100) / 100;
    const totalCredit = Math.round(entries.reduce((sum, e) => sum + (Number(e.credit) || 0), 0) * 100) / 100;

    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new Error('El asiento manual está desequilibrado. Total débito debe ser igual al total crédito.');
    }

    const now = new Date().toISOString();
    const localRecords: LedgerEntry[] = entries.map((e, idx) => ({
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `led-${Date.now()}-${idx}`,
      account_id: e.account_id,
      reference_type: e.reference_type,
      reference_id: e.reference_id,
      debit: Number(e.debit) || 0,
      credit: Number(e.credit) || 0,
      description: e.description || null,
      branch_id: e.branch_id || '1',
      created_at: now,
      created_by: e.created_by || 'sistema',
    }));

    // Persistir siempre en caché local tenant-scoped para soporte offline y recargas
    appendLocalLedgerEntries(localRecords, tenantId);

    if (isTestAccountingEnv()) {
      return;
    }

    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc('record_ledger_transaction', {
        p_entries: entries
      });

      if (error) {
        console.warn('Error registrando transacción contable en Supabase (respaldado localmente):', error.message);
      }
    } catch (err: any) {
      console.warn('Supabase no disponible para contabilidad (asiento guardado localmente):', err?.message || err);
    }
  },

  /**
   * Registra asiento contable completo de venta (Ingreso + Caja/Bancos/Cartera + Costo de Ventas/Inventario)
   */
  async recordSaleJournalEntries(params: {
    tenantId: string;
    referenceId: string;
    branchId: string;
    createdBy: string;
    description: string;
    cashAmount: number;
    bankAmount: number;
    creditAmount: number;
    totalAmount: number;
    cogsAmount?: number;
  }): Promise<void> {
    const entries: LedgerTransactionPayload[] = [];
    const totalSale = Math.round((params.totalAmount || 0) * 100) / 100;
    if (totalSale <= 0) return;

    const cash = Math.max(0, Math.round((params.cashAmount || 0) * 100) / 100);
    const bank = Math.max(0, Math.round((params.bankAmount || 0) * 100) / 100);
    const credit = Math.max(0, Math.round((params.creditAmount || 0) * 100) / 100);
    const debitSum = cash + bank + credit;

    if (cash > 0) {
      const accCaja = await this.getAccountIdByCode('1105', params.tenantId);
      entries.push({
        account_id: accCaja,
        reference_type: 'SALE',
        reference_id: params.referenceId,
        debit: cash,
        credit: 0,
        description: `${params.description} (Efectivo)`,
        branch_id: params.branchId,
        created_by: params.createdBy,
      });
    }
    if (bank > 0) {
      const accBanco = await this.getAccountIdByCode('1110', params.tenantId);
      entries.push({
        account_id: accBanco,
        reference_type: 'SALE',
        reference_id: params.referenceId,
        debit: bank,
        credit: 0,
        description: `${params.description} (Bancos/Digital)`,
        branch_id: params.branchId,
        created_by: params.createdBy,
      });
    }
    if (credit > 0) {
      const accClientes = await this.getAccountIdByCode('1305', params.tenantId);
      entries.push({
        account_id: accClientes,
        reference_type: 'SALE',
        reference_id: params.referenceId,
        debit: credit,
        credit: 0,
        description: `${params.description} (Cartera Crédito)`,
        branch_id: params.branchId,
        created_by: params.createdBy,
      });
    }

    const creditTotal = debitSum > 0 ? debitSum : totalSale;
    if (debitSum === 0) {
      const accCaja = await this.getAccountIdByCode('1105', params.tenantId);
      entries.push({
        account_id: accCaja,
        reference_type: 'SALE',
        reference_id: params.referenceId,
        debit: totalSale,
        credit: 0,
        description: params.description,
        branch_id: params.branchId,
        created_by: params.createdBy,
      });
    }

    const accVentas = await this.getAccountIdByCode('4135', params.tenantId);
    entries.push({
      account_id: accVentas,
      reference_type: 'SALE',
      reference_id: params.referenceId,
      debit: 0,
      credit: creditTotal,
      description: params.description,
      branch_id: params.branchId,
      created_by: params.createdBy,
    });

    const cogs = Math.max(0, Math.round((params.cogsAmount || 0) * 100) / 100);
    if (cogs > 0) {
      const accCosto = await this.getAccountIdByCode('6135', params.tenantId);
      const accInv = await this.getAccountIdByCode('1435', params.tenantId);
      entries.push(
        {
          account_id: accCosto,
          reference_type: 'SALE',
          reference_id: params.referenceId,
          debit: cogs,
          credit: 0,
          description: `Costo de venta - ${params.description}`,
          branch_id: params.branchId,
          created_by: params.createdBy,
        },
        {
          account_id: accInv,
          reference_type: 'SALE',
          reference_id: params.referenceId,
          debit: 0,
          credit: cogs,
          description: `Salida inventario - ${params.description}`,
          branch_id: params.branchId,
          created_by: params.createdBy,
        }
      );
    }

    await this.recordManualTransaction(entries, params.tenantId);
  }
};
