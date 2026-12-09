import { create } from 'zustand';
import { getSupabaseClient } from '../lib/supabase';
import type { LedgerEntry, Account } from '../types/accounting';
import { getLocalAccountsForTenant, getLocalLedgerEntriesForTenant } from '../services/accountingService';
import { useAuthStore } from './useAuthStore';
import { resolveWarehouseKey } from '../utils/warehouseKeyResolver';

interface AccountSummary {
  account: Account;
  totalDebit: number;
  totalCredit: number;
  balance: number; // Para Activos/Gastos: débito - crédito. Para Pasivos/Patrimonio/Ingresos: crédito - débito.
}

interface AccountingState {
  accounts: Account[];
  entries: LedgerEntry[];
  summary: AccountSummary[];
  loading: boolean;
  error: string | null;
  fetchAccounts: () => Promise<void>;
  fetchEntriesByDateRange: (branchId: string, startDate: string, endDate: string) => Promise<void>;
  generateSummary: () => void;
  reset: () => void;
}

function isTestAccountingStoreEnv(): boolean {
  const isNodeTest = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
  const isViteTest = typeof import.meta !== 'undefined' && (import.meta as any).env?.MODE === 'test';
  return Boolean(isNodeTest || isViteTest);
}

export const useAccountingStore = create<AccountingState>((set, get) => ({
  accounts: [],
  entries: [],
  summary: [],
  loading: false,
  error: null,

  fetchAccounts: async () => {
    set({ loading: true, error: null });
    const tenantId = useAuthStore.getState().activeTenant?.id;
    const localAccounts = getLocalAccountsForTenant(tenantId);
    if (isTestAccountingStoreEnv()) {
      set({ accounts: localAccounts, loading: false });
      return;
    }
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('accounts')
        .select('*')
        .order('code', { ascending: true });

      if (!error && Array.isArray(data) && data.length > 0) {
        const merged = new Map<string, Account>();
        for (const a of localAccounts) merged.set(a.id, a);
        for (const a of data as Account[]) merged.set(a.id, a);
        set({ accounts: Array.from(merged.values()) });
        return;
      }
      set({ accounts: localAccounts });
    } catch {
      set({ accounts: localAccounts });
    } finally {
      set({ loading: false });
    }
  },

  fetchEntriesByDateRange: async (branchId: string, startDate: string, endDate: string) => {
    set({ loading: true, error: null });
    const tenantId = useAuthStore.getState().activeTenant?.id;
    const parseLocalBoundary = (dateStr: string, endOfDay: boolean): string => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
      if (m) {
        const y = Number(m[1]);
        const mo = Number(m[2]) - 1;
        const d = Number(m[3]);
        const dt = endOfDay
          ? new Date(y, mo, d, 23, 59, 59, 999)
          : new Date(y, mo, d, 0, 0, 0, 0);
        if (!Number.isNaN(dt.getTime())) return dt.toISOString();
      }
      return endOfDay ? `${dateStr}T23:59:59.999Z` : `${dateStr}T00:00:00.000Z`;
    };
    const startIso = parseLocalBoundary(startDate, false);
    const endIso = parseLocalBoundary(endDate, true);

    const resolvedBranch = resolveWarehouseKey(branchId);
    const matchesBranch = (entryBranch: string) => {
      if (!branchId || branchId === 'TODAS') return true;
      const eb = resolveWarehouseKey(entryBranch);
      return (
        entryBranch === branchId ||
        eb.bodegaId === resolvedBranch.bodegaId ||
        eb.bodegaNombre === resolvedBranch.bodegaNombre
      );
    };

    const localEntries = getLocalLedgerEntriesForTenant(tenantId).filter((e) => {
      const created = e.created_at || '';
      return matchesBranch(e.branch_id || '1') && created >= startIso && created <= endIso;
    });

    try {
      if (get().accounts.length === 0) {
        set({ accounts: getLocalAccountsForTenant(tenantId) });
      }
      if (isTestAccountingStoreEnv()) {
        set({ entries: localEntries });
        get().generateSummary();
        return;
      }
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('ledger_entries')
        .select('*, accounts(*)')
        .eq('branch_id', branchId)
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        const map = new Map<string, LedgerEntry>();
        for (const e of localEntries) map.set(e.id, e);
        for (const e of data as LedgerEntry[]) map.set(e.id, e);
        set({ entries: Array.from(map.values()) });
      } else {
        set({ entries: localEntries });
      }
      get().generateSummary();
    } catch {
      set({ entries: localEntries });
      get().generateSummary();
    } finally {
      set({ loading: false });
    }
  },

  generateSummary: () => {
    const { entries, accounts } = get();
    const summaryMap = new Map<string, AccountSummary>();

    // Inicializar mapa con todas las cuentas
    accounts.forEach(acc => {
      summaryMap.set(acc.id, {
        account: acc,
        totalDebit: 0,
        totalCredit: 0,
        balance: 0
      });
    });

    // Sumar débitos y créditos
    entries.forEach(entry => {
      const accSummary = summaryMap.get(entry.account_id);
      if (accSummary) {
        accSummary.totalDebit += Number(entry.debit) || 0;
        accSummary.totalCredit += Number(entry.credit) || 0;
      }
    });

    // Calcular balance real según tipo de cuenta
    const summaryArray = Array.from(summaryMap.values()).map(s => {
      const type = s.account.type;
      if (type === 'ASSET' || type === 'EXPENSE') {
        s.balance = s.totalDebit - s.totalCredit;
      } else {
        // LIABILITY, EQUITY, REVENUE
        s.balance = s.totalCredit - s.totalDebit;
      }
      return s;
    });

    // Filtrar solo cuentas con movimiento o balance
    const activeSummary = summaryArray.filter(s => s.totalDebit > 0 || s.totalCredit > 0 || s.balance !== 0);

    set({ summary: activeSummary });
  },

  reset: () => set({ accounts: [], entries: [], summary: [], loading: false, error: null }),
}));
