// src/services/ferreteriaJosaseService.ts
// Servicio de Carga y Sincronización de Catálogo Real e Inventario (Ferretería Josase)
// Manejo eficiente con dynamic imports para no sobrecargar el bundle principal de Vite.

import { useClientStore } from '../store/useClientStore';
import { useInventoryStore, buildStockFlatMap, type Producto } from '../store/useInventoryStore';
import { useMovementStore } from '../store/useMovementStore';
import { useAuthStore } from '../store/useAuthStore';
import { TenantIndexedDbService } from './tenantIndexedDbService';
import { fastItemSearchEngine } from './fastItemSearchEngine';
import type { LocalIndexedDbProduct, LocalIndexedDbClient } from '../types/indexedDb.types';
import * as localDb from './localDb';
import { getTenantConfig } from '../config/tenantConfig';
import { applyFerreteriaJosaseE2EBatch } from '../data/ferreteriaJosaseE2EBatch';

export interface ProductoFerreteria extends Producto {
  tenantId?: string;
  stockInicial?: number;
}

export interface FerreteriaJosaseData {
  clientes: any[];
  items: ProductoFerreteria[];
  stock: Record<string, Record<string, number>>;
}

export class FerreteriaJosaseService {
  private tenantIndexedDbService: TenantIndexedDbService | null = null;
  private inFlightApply: Promise<{
    clientesCount: number;
    itemsCount: number;
    stockAsignado: number;
  }> | null = null;
  private inFlightRestore: Promise<{
    clientesCount: number;
    itemsCount: number;
  }> | null = null;

  /**
   * Carga dinámica de los datasets procesados de Ferretería Josase
   */
  public async loadData(): Promise<FerreteriaJosaseData> {
    const [clientesMod, itemsMod, stockMod] = await Promise.all([
      import('../data/clientes_ferreteria_josase.json'),
      import('../data/items_ferreteria_josase.json'),
      import('../data/stock_ferreteria_josase.json'),
    ]);

    const rawItems = itemsMod.default as unknown as ProductoFerreteria[];
    return {
      clientes: clientesMod.default as any[],
      items: applyFerreteriaJosaseE2EBatch(rawItems).map((item) => {
        const hasPosPrice = Number(item.precio_venta_pos ?? 0) > 0;
        if (hasPosPrice) {
          return {
            ...item,
            control_inventario: false,
          };
        }
        return {
          ...item,
          precio_compra: Number(item.precio_compra ?? 0) > 0 ? item.precio_compra : 7000,
          precio_venta_pos: 10000,
          precio_venta_restaurante:
            Number(item.precio_venta_restaurante ?? 0) > 0 ? item.precio_venta_restaurante : 8500,
          precio_venta_mayorista:
            Number(item.precio_venta_mayorista ?? 0) > 0 ? item.precio_venta_mayorista : 8500,
          control_inventario: false,
          metadata: {
            ...(item.metadata && typeof item.metadata === 'object' ? item.metadata : {}),
            precio_prueba_base: 'true',
          },
        };
      }),
      stock: stockMod.default as Record<string, Record<string, number>>,
    };
  }

  /**
   * Indexa masivamente en TenantIndexedDbService (Zero-QuotaExceeded en localStorage)
   * Garantiza almacenamiento persistente de 9.550 clientes y 5.351 productos sin saturar cuota.
   */
  public async applyToIndexedDb(
    tenantId = 'tenant-03',
    externalDbService?: TenantIndexedDbService
  ): Promise<{
    clientesCount: number;
    itemsCount: number;
    indexedDbReady: boolean;
  }> {
    const data = await this.loadData();
    const dbService = externalDbService || this.tenantIndexedDbService || new TenantIndexedDbService();
    if (!this.tenantIndexedDbService) {
      this.tenantIndexedDbService = dbService;
    }

    await dbService.init(tenantId);

    // Mapear productos al contrato estricto de IndexedDB (preservando unidadMedida)
    const mappedProducts: LocalIndexedDbProduct[] = data.items.map((item, index) => ({
      sku: item.sku || item.id,
      tenantId,
      nombre: item.nombre,
      codigoBarras: item.codigo_barras || '',
      categoria: item.categoria || 'Ferretería General',
      precioDetal: item.precio_venta_pos || 0,
      precioMayorista: item.precio_venta_mayorista || 0,
      precioRestaurante: item.precio_venta_restaurante || item.precio_venta_pos || 0,
      cantidadMinimaMayorista: 1,
      costoBase: item.precio_compra || 0,
      stockDisponible: item.stockInicial ?? 100,
      esParetoTop100: index < 100,
      tarifaIva: item.iva ?? 0,
      ivaIncluido: item.ivaIncluido ?? true,
      unidadMedida: item.unidadMedida || 'und',
      activo: item.activo ?? true,
      updatedAt: new Date().toISOString(),
    }));

    // Mapear clientes al contrato estricto de IndexedDB
    const mappedClients: LocalIndexedDbClient[] = data.clientes.map((cli, index) => ({
      id: cli.id || cli.nit || cli.identificacion || `cli-${index}`,
      tenantId,
      razonSocialONombre: cli.nombre || cli.razon_social || 'Cliente General',
      nitOCedula: cli.identificacion || cli.nit || '',
      perfilPrecio: 'DETAL',
      limiteCredito: cli.cupoCredito || cli.cupo_credito || 5000000,
      contactoTelefono: cli.telefono || '',
      contactoEmail: cli.email || '',
      esParetoTop100: index < 100,
      updatedAt: new Date().toISOString(),
    }));

    // Inserción en bloques en IndexedDB (sin límites de 5MB)
    await Promise.all([
      dbService.bulkUpsertProducts(mappedProducts),
      dbService.bulkUpsertClients(mappedClients),
    ]);

    // Inicializar motor de búsqueda sub-2ms en memoria / Worker
    try {
      await fastItemSearchEngine.init(tenantId, mappedProducts);
    } catch (err) {
      console.warn('Advertencia inicializando fastItemSearchEngine:', err);
    }

    return {
      clientesCount: mappedClients.length,
      itemsCount: mappedProducts.length,
      indexedDbReady: true,
    };
  }

  /**
   * Aplica los 9.550 clientes y 5.351 ítems en los Stores globales
   * y guarda en IndexedDB, asegurando que localStorage nunca se desborde.
   */
  public applyToStores(
    bodegaKey = 'bodega-josase-01',
    options?: { skipDefaultStock?: boolean }
  ): Promise<{
    clientesCount: number;
    itemsCount: number;
    stockAsignado: number;
    aborted?: boolean;
  }> {
    const startEpoch = useAuthStore.getState().tenantSwitchEpoch || 0;
    const skipDefaultStock = Boolean(options?.skipDefaultStock);
    if (
      this.inFlightApply &&
      (this as any).lastApplyEpoch === startEpoch &&
      (this as any).lastApplySkipStock === skipDefaultStock
    ) {
      return this.inFlightApply;
    }
    (this as any).lastApplyEpoch = startEpoch;
    (this as any).lastApplySkipStock = skipDefaultStock;

    const promise = (async () => {
      try {
        const data = await this.loadData();

        // Seguridad multi-tenant y prevención de carreras (R3): abortar si cambió el epoch o el vertical
        const authSnapshot = useAuthStore.getState();
        const currentTenant = authSnapshot.activeTenant;
        if (
          (authSnapshot.tenantSwitchEpoch || 0) !== startEpoch ||
          (currentTenant &&
            getTenantConfig(currentTenant.id, (currentTenant as any).rubro).vertical !== 'hardware')
        ) {
          return {
            clientesCount: 0,
            itemsCount: 0,
            stockAsignado: 0,
            aborted: true,
          };
        }

        // 1. Enriquecer categorías de ferretería para navegación fluida (unificando SERVICIOS duplicado)
        const enrichedItems: ProductoFerreteria[] = data.items.map((item) => {
          let cat = item.categoria;
          if (cat && cat.trim().toUpperCase() === 'SERVICIOS') {
            cat = 'Servicios & Alquiler';
          }
          if (!cat || cat === 'PRODUCTOS' || cat === 'FERRETERIA') {
            const n = item.nombre.toUpperCase();
            if (/TORNILLO|CHAZO|REMACHE|PUNTILLA|TUERCA|ARANDELA/.test(n)) cat = 'Tornillería & Fijaciones';
            else if (/TUBO|VALVULA|CODO|UNION|TEE|BUJE|MANGUERA|REJILLA|GRIF/.test(n)) cat = 'Tubería & Grifería';
            else if (/CABLE|TOMA|PANEL|CAJA|INTERRUPTOR|PARARRAYO|BREAKER|DPS|ELECTR/.test(n)) cat = 'Eléctricos & Iluminación';
            else if (/VINILO|ESMALTE|PINTURA|BROCHA|CINTA|RODILLO|AEROSOL/.test(n)) cat = 'Pinturas & Químicos';
            else if (/LLAVE|BROCA|COPA|DISCO|CANDADO|CERRADURA|ALICATE|DESTORN/.test(n)) cat = 'Herramientas & Cerrajería';
            else if (/CEMENTO|TEJA|MALLA|VARILLA|PERSIANA|YESO|LADRILLO/.test(n)) cat = 'Construcción & Materiales';
            else if (/SERVICI|ALQUILER|TRANSPORTE|FLETE/.test(n)) cat = 'Servicios & Alquiler';
            else cat = 'Ferretería General';
          }
          return { ...item, categoria: cat };
        });

        // 2. Aplicar en memoria en useClientStore inmediatamente
        const clientStore = useClientStore.getState();
        clientStore.setClientes(data.clientes);

        // 3. Generar precios de catálogo para el motor de inventario unificado
        const pricings = enrichedItems.map((item) => ({
          id: `prc-${item.id}`,
          productoId: item.id,
          precio_pos: item.precio_venta_pos || 0,
          precio_restaurante: item.precio_venta_restaurante || 0,
          precio_mayorista: item.precio_venta_mayorista || 0,
          vigenciaDesde: new Date().toISOString(),
        }));

        // 4. Aplicar Ítems, Catálogo y Stock preservando existencias o movimientos previos del tenant
        const targetTenantId = currentTenant?.id || 'tenant-03';
        const invSnapshot = useInventoryStore.getState();
        const SEAFOOD_ONLY_SKUS = new Set([
          'PES-ENT-001',
          'FIL-LIM-002',
          'CAM-TIG-003',
          'LAN-COL-004',
        ]);
        const isSeafoodStock = Object.values(invSnapshot.stock || {}).some(
          (bucket) => bucket && Object.keys(bucket).some((sku) => SEAFOOD_ONLY_SKUS.has(sku))
        );
        const hasInMemoryTenantStock =
          !isSeafoodStock &&
          Object.values(invSnapshot.stock || {}).some(
            (bucket) => bucket && Object.keys(bucket).length > 0
          );

        const persistedTenantStock = localDb.loadForTenant<Record<string, Record<string, number>> | null>(
          'stock',
          targetTenantId,
          null
        );
        const hasPersistedTenantStock = Boolean(
          persistedTenantStock &&
            Object.values(persistedTenantStock).some(
              (bucket) => bucket && Object.keys(bucket).length > 0
            )
        );

        const storeHasMovements = useMovementStore
          .getState()
          .movimientos.some((m) => m.tenantId === targetTenantId);
        const localMovs = localDb.loadForTenant<any[]>('movimientos', targetTenantId, []);
        const localKardex = localDb.loadForTenant<any[]>('kardex_movements', targetTenantId, []);
        const hasMovements =
          storeHasMovements ||
          (Array.isArray(localMovs) && localMovs.length > 0) ||
          (Array.isArray(localKardex) && localKardex.length > 0);

        const stockJosase = data.stock[bodegaKey] || data.stock['bodega-josase-01'] || {};
        const josaseStock: Record<string, Record<string, number>> = {
          ...data.stock,
          'Bodega Principal': { ...stockJosase },
          'Bodega Principal Josase': { ...stockJosase },
          'Bodega Secundaria': { ...stockJosase },
          'b-1': { ...stockJosase },
          'bodega-josase-01': { ...stockJosase },
        };

        let finalStock: Record<string, Record<string, number>>;
        let finalReserved: Record<string, Record<string, number>> = {};
        let stockAsignado = 0;

        if (hasInMemoryTenantStock) {
          finalStock = invSnapshot.stock;
          finalReserved = invSnapshot.stockReserved || {};
          stockAsignado = Object.values(finalStock).reduce(
            (max, bucket) => Math.max(max, Object.keys(bucket || {}).length),
            0
          );
        } else if (hasPersistedTenantStock && persistedTenantStock) {
          finalStock = persistedTenantStock;
          stockAsignado = Object.values(finalStock).reduce(
            (max, bucket) => Math.max(max, Object.keys(bucket || {}).length),
            0
          );
        } else if (skipDefaultStock || hasMovements) {
          finalStock = {};
          stockAsignado = 0;
        } else {
          finalStock = josaseStock;
          stockAsignado = Object.keys(stockJosase).length;
        }

        useInventoryStore.setState({
          productsCatalog: enrichedItems,
          productPricings: pricings,
          products: enrichedItems as any,
          stock: finalStock,
          stockFlatMap: buildStockFlatMap(finalStock),
          stockReserved: finalReserved,
        });

        // 5. Almacenamiento seguro en LocalDb scoped por tenant (sin sobrescribir claves globales)
        try {
          localDb.saveForTenant('clientes', targetTenantId, data.clientes.slice(0, 50));
          localDb.saveForTenant('productsCatalog', targetTenantId, enrichedItems.slice(0, 50));
          localDb.saveForTenant('productPricings', targetTenantId, pricings.slice(0, 50));
          if (!skipDefaultStock && Object.keys(finalStock).length > 0) {
            localDb.saveForTenant('stock', targetTenantId, finalStock);
          }
        } catch (quotaErr) {
          console.warn('LocalStorage saturado, continuando con IndexedDB como fuente primaria:', quotaErr);
        }

        // 6. Sincronización masiva en IndexedDB en background (sin bloquear el hilo de la UI)
        this.applyToIndexedDb(targetTenantId).catch((idbErr) => {
          console.warn('Advertencia en sincronización diferida de IndexedDB:', idbErr);
        });

        useInventoryStore.getState().setSwitchingCatalog(false, null);
        useAuthStore.setState({ isSwitchingCatalog: false });

        return {
          clientesCount: data.clientes.length,
          itemsCount: enrichedItems.length,
          stockAsignado,
          aborted: false,
        };
      } finally {
        if ((this as any).lastApplyEpoch === startEpoch) {
          this.inFlightApply = null;
        }
      }
    })();

    this.inFlightApply = promise;
    return promise;
  }

  /**
   * Genera el dataset a escala 3X (16.000 ítems y 30.000 clientes)
   * a partir de los datos base reales de Ferretería Josase (5.351 ítems y 9.550 clientes)
   * para validar pruebas de estrés, capacidad de IndexedDB y motores de búsqueda off-thread.
   */
  public async generateScale3xDataset(): Promise<{
    clientes: any[];
    items: ProductoFerreteria[];
    stock: Record<string, Record<string, number>>;
  }> {
    const base = await this.loadData();
    const items3x: ProductoFerreteria[] = [];
    const clientes3x: any[] = [];
    const stock3x: Record<string, number> = {};

    // 1. Escalar ítems a exactamente 16.000+
    const multipliers = ['', '-V2', '-V3'];
    for (let m = 0; m < 3; m++) {
      const suffix = multipliers[m];
      for (const item of base.items) {
        if (items3x.length >= 16000) break;
        const skuId = suffix ? `${item.id}${suffix}` : item.id;
        const skuCode = suffix ? `${item.sku || item.id}${suffix}` : item.sku || item.id;
        const nombre = suffix ? `${item.nombre} (Lote Extendido ${m + 1})` : item.nombre;

        items3x.push({
          ...item,
          id: skuId,
          sku: skuCode,
          nombre,
        });
        stock3x[skuId] = 100;
      }
    }

    // 2. Escalar clientes a exactamente 30.000
    for (let m = 0; m < 4; m++) {
      for (const cli of base.clientes) {
        if (clientes3x.length >= 30000) break;
        const cliId = m === 0 ? cli.id || cli.nit : `${cli.id || cli.nit}-X${m}`;
        const nombre =
          m === 0
            ? cli.nombre || cli.razon_social
            : `${cli.nombre || cli.razon_social} (Sucursal ${m})`;
        clientes3x.push({
          ...cli,
          id: cliId,
          nombre,
          nit: m === 0 ? cli.nit : `${cli.nit}-${m}`,
        });
      }
    }

    return {
      clientes: clientes3x,
      items: items3x,
      stock: {
        'bodega-josase-01': stock3x,
        'Bodega Principal': stock3x,
      },
    };
  }

  /**
   * Restaura el catálogo pesquero original de La Pezcadería (cualquier tenant vertical === 'seafood')
   * en useInventoryStore, useClientStore y stock operativo, limpiando residuos de Josase.
   */
  public restorePezcaderiaStores(userRole = 'admin', targetTenantId = 'tenant-01'): Promise<{
    clientesCount: number;
    itemsCount: number;
    aborted?: boolean;
  }> {
    const startEpoch = useAuthStore.getState().tenantSwitchEpoch || 0;
    if (this.inFlightRestore && (this as any).lastRestoreEpoch === startEpoch) {
      return this.inFlightRestore;
    }
    (this as any).lastRestoreEpoch = startEpoch;

    const promise = (async () => {
      try {
        const { INITIAL_PRODUCTS, INITIAL_CLIENTS, migrateProductsToCatalogAndPricing } = await import(
          '../data/appSeedData'
        );
        const { catalog, pricings } = migrateProductsToCatalogAndPricing(INITIAL_PRODUCTS, userRole);

        // Seguridad multi-tenant y prevención de carreras (R3): abortar si cambió el epoch o el vertical
        const authSnapshot = useAuthStore.getState();
        const currentTenant = authSnapshot.activeTenant;
        if (
          (authSnapshot.tenantSwitchEpoch || 0) !== startEpoch ||
          (currentTenant &&
            getTenantConfig(currentTenant.id, (currentTenant as any).rubro).vertical === 'hardware')
        ) {
          return {
            clientesCount: 0,
            itemsCount: 0,
            aborted: true,
          };
        }

        const resolvedTenantId = targetTenantId || currentTenant?.id || 'tenant-01';

        // 1. Restaurar clientes en useClientStore (limpios de Josase)
        const cleanClients = INITIAL_CLIENTS.map((c) => ({ ...c, tenantId: resolvedTenantId }));
        const clientStore = useClientStore.getState();
        clientStore.setClientes(cleanClients);

        // 2. Mapear productos pesqueros unificados
        const unifiedProducts: Producto[] = catalog.map((cat: any) => {
          const pr = pricings.find((p) => p.productoId === cat.id);
          return {
            precio_compra: cat.precio_compra ?? 0,
            buffer_seguridad: cat.buffer_seguridad ?? 5,
            precio_venta_pos: cat.precio_venta_pos ?? 0,
            precio_venta_restaurante: cat.precio_venta_restaurante ?? cat.precio_venta_pos ?? 0,
            precio_venta_mayorista: cat.precio_venta_mayorista ?? cat.precio_venta_pos ?? 0,
            ...cat,
            ...(pr || {}),
            categoriaABC: cat.categoriaABC || 'C',
          } as Producto;
        });

        // 3. Restaurar existencias pesqueras predeterminadas (sin claves residuales de Josase)
        const stockPezcaderia: Record<string, Record<string, number>> = {
          'Bodega Principal': {
            'PES-ENT-001': 500,
            'FIL-LIM-002': 120,
            'CAM-TIG-003': 85,
            'LAN-COL-004': 40,
            'TRU-ARC-005': 95,
            'SAL-POR-006': 150,
            'ROB-ENT-007': 60,
            'PUL-COC-008': 35,
            'ANI-CAL-009': 75,
            'ATU-ALE-010': 110,
            'CAM-CRU-41-50': 50,
            'CAM-CRU-41-50-500G': 30,
          },
          'Bodega Secundaria': {
            'PES-ENT-001': 200,
            'FIL-LIM-002': 45,
            'SAL-POR-006': 50,
          },
          'Bodega de Tránsito': {
            'PES-ENT-001': 200,
            'FIL-LIM-002': 45,
          },
          'Bodega Averías': {
            'FIL-LIM-002': 12,
          },
        };

        // 4. Restaurar estado de useInventoryStore de forma atómica (limpiando stockReserved de Josase)
        useInventoryStore.setState({
          productsCatalog: catalog,
          productPricings: pricings,
          products: unifiedProducts,
          stock: stockPezcaderia,
          stockReserved: {},
        });

        // 5. Restaurar índice del motor de búsqueda sub-2ms para el tenant pesquero activo
        try {
          const mappedProducts: LocalIndexedDbProduct[] = catalog.map((item: any, index: number) => ({
            sku: item.sku || item.id,
            tenantId: resolvedTenantId,
            nombre: item.nombre,
            codigoBarras: item.codigo_barras || '',
            categoria: item.categoria || 'Pescados',
            precioDetal: item.precio_venta_pos || 0,
            precioMayorista: item.precio_venta_mayorista || 0,
            cantidadMinimaMayorista: 1,
            stockDisponible: 100,
            esParetoTop100: index < 5,
            activo: true,
            updatedAt: new Date().toISOString(),
          }));
          await fastItemSearchEngine.init(resolvedTenantId, mappedProducts);
        } catch (err) {
          console.warn('Advertencia re-indexando fastItemSearchEngine para La Pezcadería:', err);
        }

        // 6. Persistir catálogo pesquero limpio en localDb (global + opt-in tenant)
        try {
          localDb.save('clientes', cleanClients);
          localDb.save('productsCatalog', catalog);
          localDb.save('productPricings', pricings);
          localDb.save('stock', stockPezcaderia);
          localDb.saveForTenant('clientes', resolvedTenantId, cleanClients);
          localDb.saveForTenant('productsCatalog', resolvedTenantId, catalog);
          localDb.saveForTenant('productPricings', resolvedTenantId, pricings);
          localDb.saveForTenant('stock', resolvedTenantId, stockPezcaderia);
        } catch (err) {
          console.warn('Advertencia guardando catálogo pesquero en localDb:', err);
        }

        useInventoryStore.getState().setSwitchingCatalog(false, null);
        useAuthStore.setState({ isSwitchingCatalog: false });

        return {
          clientesCount: cleanClients.length,
          itemsCount: catalog.length,
          aborted: false,
        };
      } finally {
        if ((this as any).lastRestoreEpoch === startEpoch) {
          this.inFlightRestore = null;
        }
      }
    })();

    this.inFlightRestore = promise;
    return promise;
  }
}

export const ferreteriaJosaseService = new FerreteriaJosaseService();
