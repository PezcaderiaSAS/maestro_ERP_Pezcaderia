import { getSupabaseClient } from '../lib/supabase';
import { load, loadForTenant, save, saveForTenant } from './localDb';
import { useAuthStore } from '../store/useAuthStore';
import { isValidUuid, resolveTenantUuid, toCanonicalUuid } from '../utils/canonicalUuid';
import type { CartDraft, LineaVenta } from '../types/pos.types';

export interface PosDraftRecord {
  id: string;
  alias: string;
  clienteId?: string;
  lineas: LineaVenta[];
  descuentoGlobal: number;
  totalEstimado: number;
  cajeroNombre?: string;
  estado: 'EN_ESPERA' | 'RECUPERADO' | 'DESCARTADO';
  fechaGuardado: string;
  expiresAt?: string;
}

let remoteSyncExplicitlyDisabled = false;

function isMissingSchemaError(err: any): boolean {
  if (!err) return false;
  const msg = String(err?.message || '').toLowerCase();
  return (
    err?.code === 'PGRST204' ||
    err?.code === 'PGRST205' ||
    err?.code === '42P01' ||
    err?.status === 404 ||
    msg.includes('not find') ||
    msg.includes('does not exist')
  );
}

function resolveDraftTenantId(explicitTenantId?: string): string | null {
  if (explicitTenantId && explicitTenantId.trim()) return explicitTenantId.trim();
  const activeId = useAuthStore.getState().activeTenant?.id;
  return activeId && activeId.trim() ? activeId.trim() : null;
}

export class PosDraftService {
  /**
   * Consulta si la sincronización remota con Supabase está habilitada.
   * Ya no bloquea permanentemente por defecto ante fallos puntuales de red/esquema.
   */
  static isRemoteAvailable(): boolean {
    if (remoteSyncExplicitlyDisabled) return false;
    try {
      return Boolean(getSupabaseClient());
    } catch {
      return false;
    }
  }

  static disableRemoteSync(): void {
    remoteSyncExplicitlyDisabled = true;
  }

  static enableRemoteSync(): void {
    remoteSyncExplicitlyDisabled = false;
  }

  private static persistLocalDrafts(drafts: CartDraft[], tenantId?: string): void {
    const activeTenantId = resolveDraftTenantId(tenantId);
    if (activeTenantId) {
      saveForTenant('pos_drafts', activeTenantId, drafts);
      return;
    }
    save('pos_drafts', drafts);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('pezca_pos_drafts_v1', JSON.stringify(drafts));
      }
    } catch {}
  }

  /**
   * Obtiene los borradores activos en modo offline-first (aislados por tenant cuando hay sesión activa)
   */
  static getLocalDrafts(tenantId?: string): CartDraft[] {
    const activeTenantId = resolveDraftTenantId(tenantId);
    if (activeTenantId) {
      const tenantDrafts = loadForTenant<CartDraft[]>('pos_drafts', activeTenantId, []);
      if (Array.isArray(tenantDrafts)) return tenantDrafts;
      return [];
    }

    const drafts = load<CartDraft[]>('pos_drafts', []);
    if (Array.isArray(drafts) && drafts.length > 0) return drafts;
    try {
      if (typeof localStorage !== 'undefined') {
        const v1 = localStorage.getItem('pezca_pos_drafts_v1');
        if (v1) {
          const parsed = JSON.parse(v1);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      }
    } catch {}
    return Array.isArray(drafts) ? drafts : [];
  }

  /**
   * Guarda o actualiza un borrador localmente y sincroniza con Supabase si hay conexión
   */
  static async saveDraft(draft: CartDraft, tenantId?: string): Promise<CartDraft> {
    // 1. Persistencia local inmediata (Offline-First)
    const current = this.getLocalDrafts(tenantId);
    const index = current.findIndex((d) => d.id === draft.id);
    const stampedDraft: CartDraft = {
      ...draft,
      fechaGuardado: draft.fechaGuardado || new Date().toISOString(),
    };
    let updated: CartDraft[];

    if (index >= 0) {
      updated = [...current];
      updated[index] = { ...stampedDraft, fechaGuardado: new Date().toISOString() };
    } else {
      updated = [stampedDraft, ...current];
    }
    this.persistLocalDrafts(updated, tenantId);

    // 2. Sincronización remota resiliente por llamada con Supabase (degradación elegante ante 404/PGRST205)
    if (this.isRemoteAvailable()) {
      try {
        const supabase = getSupabaseClient();
        if (supabase) {
          const total = (draft.lineas || []).reduce((acc: number, l: LineaVenta) => acc + (l.totalLinea || 0), 0);
          const existingRemoteId = (draft as any).remoteId || (isValidUuid(draft.id) ? draft.id : null);
          const { data: rpcId, error } = await supabase.rpc('manage_pos_draft', {
            p_draft_id: existingRemoteId,
            p_alias: draft.alias || 'Borrador Mostrador',
            p_cliente_id: draft.cliente?.id ? toCanonicalUuid(String(draft.cliente.id), 'clientes') : null,
            p_lineas: draft.lineas || [],
            p_descuento_global: draft.descuentoGlobal || 0,
            p_total_estimado: total,
            p_cajero_nombre: (draft as any).cajeroNombre || null,
          });

          if (!error && typeof rpcId === 'string' && rpcId.trim()) {
            (stampedDraft as any).remoteId = rpcId;
            const syncedLocal = this.getLocalDrafts(tenantId).map((d) =>
              d.id === stampedDraft.id ? { ...d, remoteId: rpcId } : d
            );
            this.persistLocalDrafts(syncedLocal, tenantId);
          } else if (error) {
            if (isMissingSchemaError(error)) {
              const resolvedTenant = resolveDraftTenantId(tenantId);
              const empresaUuid = resolvedTenant ? resolveTenantUuid(resolvedTenant) : null;
              const { data: sessionData } = await supabase.auth.getSession();
              const authUid = sessionData?.session?.user?.id || null;
              const canonicalDraftId = existingRemoteId || toCanonicalUuid(draft.id, 'pos_drafts');
              if (empresaUuid && authUid) {
                const { error: upsertErr } = await supabase.from('pos_drafts').upsert(
                  {
                    id: canonicalDraftId,
                    empresa_id: empresaUuid,
                    cajero_id: authUid,
                    cajero_nombre: (draft as any).cajeroNombre || null,
                    alias: draft.alias || 'Borrador Mostrador',
                    cliente_id: draft.cliente?.id ? toCanonicalUuid(String(draft.cliente.id), 'clientes') : null,
                    lineas: draft.lineas || [],
                    descuento_global: draft.descuentoGlobal || 0,
                    total_estimado: total,
                    estado: 'EN_ESPERA',
                  } as any,
                  { onConflict: 'id' }
                );
                if (!upsertErr) {
                  (stampedDraft as any).remoteId = canonicalDraftId;
                  const syncedLocal = this.getLocalDrafts(tenantId).map((d) =>
                    d.id === stampedDraft.id ? { ...d, remoteId: canonicalDraftId } : d
                  );
                  this.persistLocalDrafts(syncedLocal, tenantId);
                }
              }
            } else {
              console.warn('[PosDraftService] Error sincronizando borrador con Supabase:', error.message);
            }
          }
        }
      } catch (err: any) {
        console.warn('[PosDraftService] Error sincronizando borrador con Supabase (queda en cola local):', err?.message);
      }
    }

    return stampedDraft;
  }

  /**
   * Marca un borrador como RECUPERADO o DESCARTADO
   */
  static async resolveDraft(
    draftId: string,
    status: 'RECUPERADO' | 'DESCARTADO',
    tenantId?: string
  ): Promise<void> {
    // 1. Actualizar almacén local (coincidencia por id o alias exacto)
    const current = this.getLocalDrafts(tenantId);
    const matched = current.find((d) => d.id === draftId || d.alias === draftId);
    const filtered = current.filter((d) => d.id !== draftId && d.alias !== draftId);
    this.persistLocalDrafts(filtered, tenantId);

    // 2. Notificar a Supabase si está disponible
    if (!this.isRemoteAvailable()) return;
    const rawTargetId = (matched as any)?.remoteId || matched?.id || draftId;
    const targetUuid = isValidUuid(rawTargetId)
      ? rawTargetId
      : toCanonicalUuid(rawTargetId, 'pos_drafts');
    try {
      const supabase = getSupabaseClient();
      if (supabase) {
        const { error } = await supabase.rpc('resolve_pos_draft', {
          p_draft_id: targetUuid,
          p_nuevo_estado: status,
        });
        if (error && isMissingSchemaError(error)) {
          await supabase
            .from('pos_drafts')
            .update({ estado: status } as any)
            .eq('id', targetUuid);
        }
      }
    } catch (err) {
      console.warn('[PosDraftService] Error resolviendo estado en Supabase:', err);
    }
  }

  /**
   * Elimina/descarta un borrador de pedido (alias para resolveDraft con 'DESCARTADO')
   */
  static async deleteDraft(draftId: string, tenantId?: string): Promise<void> {
    return this.resolveDraft(draftId, 'DESCARTADO', tenantId);
  }

  /**
   * Sincroniza y descarga pedidos en espera desde Supabase para la empresa activa
   */
  static async fetchRemoteDrafts(tenantId?: string): Promise<CartDraft[]> {
    if (!this.isRemoteAvailable()) {
      return this.getLocalDrafts(tenantId);
    }

    try {
      const supabase = getSupabaseClient();
      if (!supabase) return this.getLocalDrafts(tenantId);

      const resolvedTenant = resolveDraftTenantId(tenantId);
      const empresaUuid = resolvedTenant ? resolveTenantUuid(resolvedTenant) : null;

      let query = supabase
        .from('pos_drafts')
        .select('*')
        .eq('estado', 'EN_ESPERA')
        .gt('expires_at', new Date().toISOString());

      if (empresaUuid) {
        query = query.eq('empresa_id', empresaUuid);
      }

      const { data, error } = await query.order('creado_en', { ascending: false });

      if (error || !data) {
        if (error && isMissingSchemaError(error)) {
          console.warn('[PosDraftService] pos_drafts remoto no disponible (degradando a cola local).');
        }
        return this.getLocalDrafts(tenantId);
      }

      const remoteDrafts: CartDraft[] = data.map((d: any) => ({
        id: d.id,
        alias: d.alias,
        lineas: Array.isArray(d.lineas) ? d.lineas : [],
        descuentoGlobal: Number(d.descuento_global || 0),
        fechaGuardado: d.creado_en,
        total: Number(d.total_estimado || 0),
        cart: [],
      }));

      // Unir evitando duplicados entre IDs locales (BOR-...) y UUIDs remotos
      const local = this.getLocalDrafts(tenantId);
      const map = new Map<string, CartDraft>();
      remoteDrafts.forEach((r) => map.set(r.id, r));
      local.forEach((l) => {
        const remoteId = (l as any).remoteId;
        const canonicalId = toCanonicalUuid(l.id, 'pos_drafts');
        const alreadyMerged =
          map.has(l.id) ||
          (remoteId && map.has(remoteId)) ||
          map.has(canonicalId);
        if (!alreadyMerged) {
          map.set(l.id, l);
        }
      });

      const merged = Array.from(map.values());
      this.persistLocalDrafts(merged, tenantId);
      return merged;
    } catch {
      return this.getLocalDrafts(tenantId);
    }
  }
}
