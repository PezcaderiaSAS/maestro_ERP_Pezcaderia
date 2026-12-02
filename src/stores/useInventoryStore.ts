// Re-exportación canónica unificada (T-053-13)
// Todos los módulos WMS y POS comparten una única instancia L1 en src/store/useInventoryStore.ts.
export {
  useInventoryStore,
  buildStockFlatMap,
  setInventoryDataService,
  type Producto,
  type WmsLifecycleState as InventoryState,
  type WmsStockItem,
} from '../store/useInventoryStore';
