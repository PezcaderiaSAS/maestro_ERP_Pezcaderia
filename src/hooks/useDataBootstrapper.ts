import { useEffect, useRef } from 'react';
import * as localDb from '../services/localDb';
import { toTitleCase } from '../lib/utils';
import { INITIAL_CLIENTS, INITIAL_PROVEEDORES, INITIAL_PRODUCTS, migrateProductsToCatalogAndPricing } from '../data/appSeedData';
import type { ProductCatalog, ProductPricing } from '../types/erp.types';
import { SupabaseDataService } from '../services/SupabaseDataService';
import { LocalDataService } from '../services/LocalDataService';
import { cashService } from '../services/cashService';
import { resolveWarehouseKey, resolveWarehouseStockBucket } from '../utils/warehouseKeyResolver';

import { useAppStore } from '../store/useAppStore';
import { useInventoryStore, setInventoryDataService } from '../store/useInventoryStore';
import { useOrderStore, setOrderDataService } from '../store/useOrderStore';
import { useWarehouseStore, setWarehouseDataService } from '../store/useWarehouseStore';
import { useClientStore, setClientDataService } from '../store/useClientStore';
import { useSupplierStore } from '../store/useSupplierStore';
import { useCategoryStore } from '../store/useCategoryStore';
import { useDriverStore } from '../store/useDriverStore';
import { useEmployeeStore } from '../store/useEmployeeStore';
import { useExpenseStore } from '../store/useExpenseStore';
import { useDynamicFieldStore } from '../store/useDynamicFieldStore';
import { useARStore, setARDataService } from '../store/useARStore';
import { useReturnStore } from '../store/useReturnStore';
import { useIntegrationStore } from '../store/useIntegrationStore';
import { usePurchaseStore } from '../store/usePurchaseStore';
import { useMovementStore, setMovementDataService } from '../store/useMovementStore';
import { useEventStore } from '../store/useEventStore';
import { useCashStore, setCashDataService } from '../store/useCashStore';
import { useAuthStore } from '../store/useAuthStore';
import { ferreteriaJosaseService } from '../services/ferreteriaJosaseService';

/**
 * Hook orquestador de inicialización, hidratación de almacenes y migraciones de datos en frío/caliente.
 */
export function useDataBootstrapper() {
  const userRole = useAppStore((s) => s.userRole);
  const authStatus = useAuthStore((s) => s.status);
  const activeTenantId = useAuthStore((s) => s.activeTenant?.id || null);

  const { setProductsCatalog, setProductPricings, productsCatalog, products, loadInventory, stock, setStock, loadStock } = useInventoryStore();
  const { loadOrders } = useOrderStore();
  const { bodegas, loadBodegas } = useWarehouseStore();
  const { clientes, setClientes, loadClientes, loadLastClientPrices } = useClientStore();
  const { proveedores, setProveedores, loadProveedores } = useSupplierStore();
  const { loadCategorias } = useCategoryStore();
  const { loadConductores } = useDriverStore();
  const { empleados, setEmpleados, loadEmpleados, loadNominas } = useEmployeeStore();
  const { loadGastos } = useExpenseStore();
  const { loadDynamicFields } = useDynamicFieldStore();
  const { loadCartera } = useARStore();
  const { loadDevoluciones } = useReturnStore();
  const { loadLogIntegracion, loadParametros } = useIntegrationStore();
  const { loadOrdenesCompra } = usePurchaseStore();
  const { loadMovimientos } = useMovementStore();
  const { loadEvents, loadSyncQueue } = useEventStore();

  // -1. Enlace de SupabaseDataService en sesiones autenticadas reales (preservando LocalDataService en Vitest)
  useEffect(() => {
    const isTestEnv =
      (typeof import.meta !== 'undefined' && (import.meta as any).env?.MODE === 'test') ||
      (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test');

    cashService.setTenantId(activeTenantId);

    if (!isTestEnv && authStatus === 'authenticated' && activeTenantId) {
      const supabaseUrl = (import.meta as any).env?.VITE_SUPABASE_URL || '';
      const hasValidRemoteUrl = typeof supabaseUrl === 'string' && supabaseUrl.startsWith('http');

      if (hasValidRemoteUrl) {
        const sbService = new SupabaseDataService({ tenantId: activeTenantId });
        setInventoryDataService(sbService);
        setOrderDataService(sbService);
        setARDataService(sbService);
        setMovementDataService(sbService);
        setCashDataService(sbService);
        setWarehouseDataService(sbService);
        setClientDataService(sbService);
      } else {
        const localDs = new LocalDataService();
        setInventoryDataService(localDs);
        setOrderDataService(localDs);
        setARDataService(localDs);
        setMovementDataService(localDs);
        setCashDataService(localDs);
        setWarehouseDataService(localDs);
        setClientDataService(localDs);
      }
    }
  }, [authStatus, activeTenantId]);

  // 0. Hidratación inicial reactiva al conmutar o inicializar Ferretería Josase (tenant-03)
  useEffect(() => {
    if (activeTenantId === 'tenant-03') {
      ferreteriaJosaseService.applyToStores().catch((err) => {
        console.warn('Error en hidratación de Ferretería Josase:', err);
      });
    }
  }, [activeTenantId]);

  // 1. Carga inicial y migración del catálogo de productos (tenant-scoped)
  // En sesiones remotas autenticadas, espera a que Effect 2 hidrate desde Supabase/IndexedDB antes de sembrar INITIAL_PRODUCTS.
  useEffect(() => {
    if (activeTenantId === 'tenant-03') {
      return; // Ferretería Josase mantiene su propio catálogo masivo
    }
    const isTestEnv =
      (typeof import.meta !== 'undefined' && (import.meta as any).env?.MODE === 'test') ||
      (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test');
    const supabaseUrl = (import.meta as any).env?.VITE_SUPABASE_URL || '';
    const hasValidRemoteUrl = typeof supabaseUrl === 'string' && supabaseUrl.startsWith('http');

    if (!isTestEnv && authStatus === 'authenticated' && hasValidRemoteUrl) {
      return;
    }

    const savedCat = activeTenantId
      ? localDb.loadForTenant<ProductCatalog[] | null>('productsCatalog', activeTenantId, null) ??
        (activeTenantId === 'tenant-01' ? localDb.load<ProductCatalog[] | null>('productsCatalog', null) : null)
      : localDb.load<ProductCatalog[] | null>('productsCatalog', null);

    if (!savedCat || savedCat.length === 0) {
      const oldSaved = localStorage.getItem('pezcaderia_products');
      let sourceProducts = INITIAL_PRODUCTS;
      if (oldSaved) {
        try { sourceProducts = JSON.parse(oldSaved); } catch (e) {}
      } else {
        sourceProducts = INITIAL_PRODUCTS.map(p => {
          let grp = 'General';
          if (p.categoria === 'MATERIA PRIMA') grp = 'Materia Prima';
          else if (p.categoria === 'PESCADOS') grp = 'Pescado Blanco';
          else if (p.categoria === 'MARISCOS') grp = 'Camarones';
          else if (p.categoria === 'BATIDOS') grp = 'Batidos Saludables';
          else if (p.categoria === 'BEBIDAS') grp = 'Jugos Naturales';
          else if (p.categoria === 'ENSALADAS') grp = 'Ensaladas Frescas';
          else if (p.categoria === 'ENTRADAS') grp = 'Entradas';
          return { ...p, metadata: p.metadata || { categoria_descriptiva: grp } };
        });
      }
      
      const { catalog, pricings } = migrateProductsToCatalogAndPricing(sourceProducts, userRole);
      setProductsCatalog(catalog);
      setProductPricings(pricings);
      localDb.removeRaw('pezcaderia_products');
    } else if (activeTenantId === 'tenant-01' || !activeTenantId) {
      // Sincronizar productos de INITIAL_PRODUCTS que no existan aún en el catálogo local de tenant-01
      const existingSkus = new Set(savedCat.map(p => p.sku));
      const missingProducts = INITIAL_PRODUCTS.filter(p => !existingSkus.has(p.sku));
      if (missingProducts.length > 0) {
        const { catalog: newItems, pricings: newPrcs } = migrateProductsToCatalogAndPricing(missingProducts, userRole);
        const updatedCat = [...savedCat, ...newItems];
        const savedPricings = activeTenantId
          ? localDb.loadForTenant<ProductPricing[]>('productPricings', activeTenantId, localDb.load('productPricings', [] as ProductPricing[]))
          : localDb.load('productPricings', [] as ProductPricing[]);
        const updatedPrcs = [...savedPricings, ...newPrcs];
        setProductsCatalog(updatedCat);
        setProductPricings(updatedPrcs);
      }
    }
  }, [userRole, activeTenantId, authStatus, setProductsCatalog, setProductPricings]);

  // 2. Invocación coordinada de métodos de carga de los Zustand stores (reactiva al tenant)
  useEffect(() => {
    loadOrders();
    loadBodegas();
    if (activeTenantId !== 'tenant-03') {
      Promise.resolve(loadInventory({ forceRemote: authStatus === 'authenticated' })).then(() => {
        const stateAfter = useInventoryStore.getState();
        if (
          stateAfter.productsCatalog.length === 0 &&
          (!activeTenantId || activeTenantId === 'tenant-01')
        ) {
          const { catalog, pricings } = migrateProductsToCatalogAndPricing(INITIAL_PRODUCTS, userRole);
          setProductsCatalog(catalog);
          setProductPricings(pricings);
        }
      });
      loadClientes(INITIAL_CLIENTS);
    }
    loadProveedores(INITIAL_PROVEEDORES);
    loadCategorias();
    loadConductores();
    loadEmpleados();
    loadNominas();
    loadGastos();
    loadDynamicFields();
    loadCartera();
    loadDevoluciones();
    loadLogIntegracion();
    loadParametros();
    if (activeTenantId !== 'tenant-03') {
      loadStock();
    }
    loadOrdenesCompra();
    loadMovimientos();
    loadEvents();
    loadSyncQueue();
    loadLastClientPrices();

    const cashStore = useCashStore.getState();
    Promise.resolve(cashStore.loadCajas())
      .then(() => {
        const firstCajaId = useCashStore.getState().cajas?.[0]?.id || 'caja-1';
        return useCashStore.getState().loadTurnoActivo(firstCajaId);
      })
      .then(() => {
        if (!useCashStore.getState().turnoActivo) {
          useCashStore.getState().syncTurnoFromService();
        }
      })
      .catch(() => {
        useCashStore.getState().syncTurnoFromService();
      });
  }, [
    activeTenantId,
    authStatus,
    loadOrders,
    loadBodegas,
    loadInventory,
    loadClientes,
    loadProveedores,
    loadCategorias,
    loadConductores,
    loadEmpleados,
    loadNominas,
    loadGastos,
    loadDynamicFields,
    loadCartera,
    loadDevoluciones,
    loadLogIntegracion,
    loadParametros,
    loadStock,
    loadOrdenesCompra,
    loadMovimientos,
    loadEvents,
    loadSyncQueue,
    loadLastClientPrices,
  ]);

  // 3. Garantizar existencia de stock inicial de prueba para nuevos productos
  useEffect(() => {
    if (stock && Object.keys(stock).length > 0) {
      const primary = resolveWarehouseKey(bodegas[0]?.id || bodegas[0]?.nombre || '1', bodegas);
      const targetKey = stock[primary.bodegaNombre]
        ? primary.bodegaNombre
        : stock[primary.bodegaId]
          ? primary.bodegaId
          : Object.keys(stock)[0];

      if (targetKey && stock[targetKey]) {
        const currentWhStock = stock[targetKey];
        if (currentWhStock['CAM-CRU-41-50'] === undefined || currentWhStock['CAM-CRU-41-50-500G'] === undefined) {
          setStock((prev: any) => ({
            ...prev,
            [targetKey]: {
              ...(prev[targetKey] || {}),
              'CAM-CRU-41-50': prev[targetKey]?.['CAM-CRU-41-50'] ?? 50,
              'CAM-CRU-41-50-500G': prev[targetKey]?.['CAM-CRU-41-50-500G'] ?? 30,
            }
          }));
        }
      }
    }
  }, [stock, bodegas, setStock]);

  // 4. Migración idempotente a Title Case y saneamiento de campos heredados (ejecución única por tenant)
  const hasMigratedRef = useRef(false);
  useEffect(() => {
    hasMigratedRef.current = false;
  }, [activeTenantId]);

  useEffect(() => {
    if (hasMigratedRef.current) return;
    let migrated = false;

    // Migrar Clientes
    const migratedClientes = clientes.map(c => {
      const newNombre = toTitleCase(c.nombre);
      const newCiudad = toTitleCase(c.ciudad);
      const newDireccion = toTitleCase(c.direccion);
      const newContacto = toTitleCase(c.encargadoCompras || '');
      if (c.nombre !== newNombre || c.ciudad !== newCiudad || c.direccion !== newDireccion || c.encargadoCompras !== newContacto) {
        migrated = true;
        return { ...c, nombre: newNombre, ciudad: newCiudad, direccion: newDireccion, encargadoCompras: newContacto };
      }
      return c;
    });

    // Migrar Proveedores
    const migratedProveedores = proveedores.map(p => {
      const newNombre = toTitleCase(p.nombre);
      const newCiudad = toTitleCase(p.ciudad);
      const newDireccion = toTitleCase(p.direccion);
      const newContacto = toTitleCase(p.contactoCompras || '');
      if (p.nombre !== newNombre || p.ciudad !== newCiudad || p.direccion !== newDireccion || p.contactoCompras !== newContacto) {
        migrated = true;
        return { ...p, nombre: newNombre, ciudad: newCiudad, direccion: newDireccion, contactoCompras: newContacto };
      }
      return p;
    });

    // Migrar Products (no reescribir catálogo masivo de tenant-03)
    const migratedProducts =
      activeTenantId === 'tenant-03'
        ? productsCatalog
        : productsCatalog.map((p: any) => {
            const newNombre = toTitleCase(p.nombre);
            if (p.nombre !== newNombre) {
              migrated = true;
              return { ...p, nombre: newNombre };
            }
            return p;
          });

    // Migrar Empleados de forma inmutable (sin mutar objetos en sitio)
    const migratedEmpleados = empleados.map((e: any) => {
      let changed = false;
      const legacyEmp = e as any;
      const nextEmp: any = { ...e };
      if (legacyEmp.salario !== undefined && nextEmp.salarioBase === undefined) {
        nextEmp.salarioBase = legacyEmp.salario;
        changed = true;
      }
      if (nextEmp.salarioBase === undefined) { nextEmp.salarioBase = 1300000; changed = true; }
      if (nextEmp.prestamosActivos === undefined) { nextEmp.prestamosActivos = 0; changed = true; }
      if (nextEmp.auxilioTransporte === undefined) { nextEmp.auxilioTransporte = 162000; changed = true; }
      if (nextEmp.telefono === undefined) { nextEmp.telefono = ''; changed = true; }
      if (nextEmp.email === undefined) { nextEmp.email = ''; changed = true; }
      if (nextEmp.rolAcceso === undefined) { nextEmp.rolAcceso = (legacyEmp.rolERP || 'VENDEDOR') as any; changed = true; }
      if (nextEmp.tipoContrato === undefined) { nextEmp.tipoContrato = 'INDEFINIDO'; changed = true; }
      if (nextEmp.riesgoARL === undefined) { nextEmp.riesgoARL = 'I'; changed = true; }
      if (nextEmp.aplicaExoneracion === undefined) { nextEmp.aplicaExoneracion = true; changed = true; }

      if (changed) {
        migrated = true;
        return nextEmp;
      }
      return e;
    });

    if (migrated) {
      hasMigratedRef.current = true;
      setClientes(migratedClientes);
      setProveedores(migratedProveedores);
      if (activeTenantId !== 'tenant-03') {
        setProductsCatalog(migratedProducts);
      }
      setEmpleados(migratedEmpleados);
    } else if (clientes.length > 0 || proveedores.length > 0) {
      hasMigratedRef.current = true;
    }
  }, [activeTenantId, clientes, proveedores, productsCatalog, empleados, setClientes, setProveedores, setProductsCatalog, setEmpleados]);

  // 5. Sincronizar stock según catálogo actual y bodegas activas (reutilizando cubetas canónicas sin duplicar alias)
  useEffect(() => {
    if (activeTenantId === 'tenant-03') {
      return; // Ferretería Josase gestiona su stock en applyToStores
    }
    if (!products || products.length === 0) return;

    setStock((prev: Record<string, Record<string, number>>) => {
      const newStock = { ...prev };
      const activeBodegas = bodegas.filter(b => b.activa);
      const productSkus = new Set(products.map((p: any) => p.sku));

      activeBodegas.forEach((bodegaObj) => {
        const canonicalNombre = resolveWarehouseKey(bodegaObj, bodegas).bodegaNombre;
        const { matchedKey, bucket } = resolveWarehouseStockBucket(newStock, bodegaObj, bodegas);
        const targetBucketKey = Object.keys(bucket).length > 0 ? matchedKey : canonicalNombre;
        const nextBucket = { ...(newStock[targetBucketKey] || {}) };

        products.forEach((p: any) => {
          if (nextBucket[p.sku] === undefined) {
            let qty = 0;
            if (canonicalNombre === 'Bodega Principal') {
              if (p.sku === 'PES-ENT-001') qty = 500;
              else if (p.sku === 'FIL-LIM-002') qty = 120;
              else if (p.sku === 'CAM-TIG-003') qty = 85;
            } else if (canonicalNombre === 'Bodega de Tránsito' || canonicalNombre === 'Bodega Secundaria') {
              if (p.sku === 'PES-ENT-001') qty = 200;
              else if (p.sku === 'FIL-LIM-002') qty = 45;
            } else if (canonicalNombre === 'Bodega Averías') {
              if (p.sku === 'FIL-LIM-002') qty = 12;
            }
            nextBucket[p.sku] = qty;
          }
        });

        for (const sku in nextBucket) {
          if (!productSkus.has(sku)) {
            delete nextBucket[sku];
          }
        }
        newStock[targetBucketKey] = nextBucket;
      });

      return newStock;
    });
  }, [products, bodegas, activeTenantId, setStock]);
}
