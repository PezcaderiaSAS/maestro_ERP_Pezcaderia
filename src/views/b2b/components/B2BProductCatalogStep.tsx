import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import Swal from 'sweetalert2';
import {
  Search,
  X,
  Fish,
  UtensilsCrossed,
  Waves,
  Snowflake,
  Package,
  Plus,
  Minus,
  Check,
  Scale,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  ShieldAlert,
  Layers,
} from 'lucide-react';
import { Producto, useInventoryStore } from '../../../store/useInventoryStore';
import { useClientStore } from '../../../store/useClientStore';
import { Cliente } from '../../../types/erp.types';
import { LineaVentaExternaInput } from '../../../contracts/b2b.contracts';
import { useAuthStore } from '../../../store/useAuthStore';
import { getTenantConfig } from '../../../config/tenantConfig';
import { calculateVirtualGrid } from '../../../hooks/useVirtualGrid';
import {
  filterProductsForTenant,
  resolveB2BProductPrice,
  calculateB2BLineSubtotal,
  getAvailableStockNeto,
  type B2BPriceOrigin,
} from '../../../services/b2bPricingHelper';

export interface B2BProductCatalogStepProps {
  selectedCliente: Cliente | null;
  cartItems: LineaVentaExternaInput[];
  onAddItem: (item: LineaVentaExternaInput) => void;
  onRemoveItem: (sku: string) => void;
  onNext: () => void;
  onBack: () => void;
  productsList?: Producto[];
  stockMap?: Record<string, Record<string, number>>;
  stockReservedMap?: Record<string, Record<string, number>> | Record<string, number>;
  lastClientPricesMap?: Record<string, Record<string, number>>;
}

type ModalidadVentaB2B = 'CATCH_WEIGHT_PIEZAS' | 'PESO_DIRECTO' | 'UNIDADES_FIJAS';

interface CalibreOption {
  id: string;
  label: string;
  minGramos: number;
  maxGramos: number;
  promedioGramos: number;
}

const CALIBRE_OPTIONS: CalibreOption[] = [
  { id: '350-400', label: '350 - 400g', minGramos: 350, maxGramos: 400, promedioGramos: 375 },
  { id: '400-450', label: '400 - 450g', minGramos: 400, maxGramos: 450, promedioGramos: 425 },
  { id: '450-500', label: '450 - 500g', minGramos: 450, maxGramos: 500, promedioGramos: 475 },
  { id: '500-600', label: '500 - 600g', minGramos: 500, maxGramos: 600, promedioGramos: 550 },
  { id: '600', label: '600g +', minGramos: 600, maxGramos: 800, promedioGramos: 650 },
];

const DEFAULT_CONTAINER_HEIGHT = 460;
const B2B_ROW_HEIGHT = 136;
const B2B_COLUMNS_COUNT = 2;
const B2B_OVERSCAN = 3;
const MAX_DOM_CARDS = 30;

const PRICE_ORIGIN_BADGE: Record<B2BPriceOrigin, { label: string; className: string }> = {
  PRECIO_PACTADO_CLIENTE: {
    label: 'Precio Pactado Cliente',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  PROMOCION_ACTIVA: {
    label: 'Promoción',
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  TARIFA_ESPECIAL: {
    label: 'Tarifa Especial',
    className: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  },
  TARIFA_MAYORISTA: {
    label: 'Tarifa Mayorista',
    className: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  },
  TARIFA_RESTAURANTE: {
    label: 'Tarifa Restaurante',
    className: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  },
  TARIFA_POS: {
    label: 'Tarifa POS',
    className: 'bg-slate-800 text-slate-300 border-white/15',
  },
  SIN_PRECIO: {
    label: 'Precio $0 Bloqueado',
    className: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
  },
};

function getProductCalibreOptions(prod: Producto | null): CalibreOption[] {
  if (!prod) return CALIBRE_OPTIONS;
  const anyProd = prod as any;
  const rawCalibres = anyProd.calibres ?? prod.metadata?.calibres;

  if (Array.isArray(rawCalibres) && rawCalibres.length > 0) {
    const parsed = rawCalibres
      .map((c: any) => {
        if (typeof c === 'string') {
          const m = c.match(/(\d+)\s*-\s*(\d+)/);
          if (m) {
            const minGramos = Number(m[1]);
            const maxGramos = Number(m[2]);
            return {
              id: `${minGramos}-${maxGramos}`,
              label: c,
              minGramos,
              maxGramos,
              promedioGramos: Math.round((minGramos + maxGramos) / 2),
            };
          }
          return null;
        }
        const minGramos = Number(c?.minGramos ?? c?.min ?? 0);
        const maxGramos = Number(c?.maxGramos ?? c?.max ?? minGramos);
        if (!Number.isFinite(minGramos) || minGramos <= 0) return null;
        return {
          id: String(c?.id || `${minGramos}-${maxGramos}`),
          label: String(c?.label || `${minGramos} - ${maxGramos}g`),
          minGramos,
          maxGramos,
          promedioGramos: Number(c?.promedioGramos || Math.round((minGramos + maxGramos) / 2)),
        };
      })
      .filter((x): x is CalibreOption => Boolean(x));
    if (parsed.length > 0) return parsed;
  }

  if (typeof rawCalibres === 'string' && rawCalibres.trim()) {
    try {
      const jsonParsed = JSON.parse(rawCalibres);
      if (Array.isArray(jsonParsed)) {
        return getProductCalibreOptions({ ...prod, calibres: jsonParsed } as any);
      }
    } catch {
      const parsed = rawCalibres
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((part) => {
          const [rangePart, customLabel] = part.split(':').map((s) => s.trim());
          const m = rangePart.match(/(\d+)\s*-\s*(\d+)/);
          if (!m) return null;
          const minGramos = Number(m[1]);
          const maxGramos = Number(m[2]);
          return {
            id: `${minGramos}-${maxGramos}`,
            label: customLabel || `${minGramos} - ${maxGramos}g`,
            minGramos,
            maxGramos,
            promedioGramos: Math.round((minGramos + maxGramos) / 2),
          };
        })
        .filter((x): x is CalibreOption => Boolean(x));
      if (parsed.length > 0) return parsed;
    }
  }

  const metaMin = Number(anyProd.calibreMinGramos ?? prod.metadata?.calibreMinGramos ?? 0);
  const metaMax = Number(anyProd.calibreMaxGramos ?? prod.metadata?.calibreMaxGramos ?? 0);
  if (Number.isFinite(metaMin) && metaMin > 0 && Number.isFinite(metaMax) && metaMax >= metaMin) {
    const custom: CalibreOption = {
      id: `${metaMin}-${metaMax}`,
      label: `${metaMin} - ${metaMax}g`,
      minGramos: metaMin,
      maxGramos: metaMax,
      promedioGramos: Math.round((metaMin + metaMax) / 2),
    };
    return [custom, ...CALIBRE_OPTIONS.filter((c) => c.id !== custom.id)];
  }

  return CALIBRE_OPTIONS;
}

export const B2BProductCatalogStep: React.FC<B2BProductCatalogStepProps> = ({
  selectedCliente,
  cartItems,
  onAddItem,
  onRemoveItem: _onRemoveItem,
  onNext,
  onBack,
  productsList,
  stockMap,
  stockReservedMap,
  lastClientPricesMap,
}) => {
  const storeProducts = useInventoryStore((s) => s.products);
  const storeStock = useInventoryStore((s) => s.stock);
  const storeStockReserved = useInventoryStore((s) => s.stockReserved);
  const storeLastClientPrices = useClientStore((s) => s.lastClientPrices);
  const activeTenant = useAuthStore((s) => s.activeTenant);
  const tenantId = activeTenant?.id || 'tenant-01';
  const tenantRubro = (activeTenant as any)?.rubro;
  const tenantConfig = getTenantConfig(tenantId, tenantRubro);
  const isHardware = tenantConfig.vertical === 'hardware';

  const products = useMemo(() => {
    const raw = productsList ?? storeProducts;
    return filterProductsForTenant(raw, tenantId, tenantRubro, tenantConfig.vertical);
  }, [productsList, storeProducts, tenantId, tenantRubro, tenantConfig.vertical]);

  const stock = stockMap ?? storeStock;
  const stockReserved = stockReservedMap ?? storeStockReserved;
  const lastClientPrices = lastClientPricesMap ?? storeLastClientPrices;

  const [activeCategory, setActiveCategory] = useState<string>('TODOS');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Virtualización zero-dep (TASK-067-29)
  const gridContainerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState<number>(DEFAULT_CONTAINER_HEIGHT);

  // Estado para el modal Catch Weight / 3 Modalidades
  const [selectedProductForModal, setSelectedProductForModal] = useState<Producto | null>(null);
  const [modalidadVenta, setModalidadVenta] = useState<ModalidadVentaB2B>('CATCH_WEIGHT_PIEZAS');
  const [qtyInput, setQtyInput] = useState<string>('5');
  const [selectedCalibre, setSelectedCalibre] = useState<CalibreOption>(CALIBRE_OPTIONS[2]);
  const [selectedCorte, setSelectedCorte] = useState<string>('Entero Eviscerado');

  // Obtener resolución tarifaria B2B completa
  const getProductPriceInfo = (prod: Producto) => {
    return resolveB2BProductPrice(prod, selectedCliente, lastClientPrices);
  };

  // Obtener stock neto disponible en Bodega Principal descontando reservas
  const getStockBodegaPrincipal = (sku: string): number => {
    return getAvailableStockNeto(sku, stock, stockReserved);
  };

  // Clasificador de icono semántico vectorial a costo 0
  const getProductIconMeta = (nombre: string, categoria = '') => {
    const text = `${nombre} ${categoria}`.toLowerCase();
    if (text.match(/filete|posta|medall[oó]n|despiece|lomo/)) {
      return {
        icon: UtensilsCrossed,
        bgColor: 'bg-emerald-500/15',
        borderColor: 'border-emerald-500/30',
        textColor: 'text-emerald-400',
        badge: 'FILETE / CORTE',
      };
    }
    if (text.match(/camar[oó]n|langost|pulpo|calamar|marisco|almeja|jaiba/)) {
      return {
        icon: Waves,
        bgColor: 'bg-orange-500/15',
        borderColor: 'border-orange-500/30',
        textColor: 'text-orange-400',
        badge: 'MARISCO',
      };
    }
    if (text.match(/congelad|empanada|apanad|dedito|iqf|hielo/)) {
      return {
        icon: Snowflake,
        bgColor: 'bg-sky-500/15',
        borderColor: 'border-sky-500/30',
        textColor: 'text-sky-400',
        badge: 'CONGELADO',
      };
    }
    if (text.match(/insumo|bolsa|caja|canastilla|empaque/)) {
      return {
        icon: Package,
        bgColor: 'bg-slate-800',
        borderColor: 'border-white/15',
        textColor: 'text-slate-300',
        badge: 'INSUMO',
      };
    }
    return {
      icon: Fish,
      bgColor: 'bg-sky-500/15',
      borderColor: 'border-sky-500/30',
      textColor: 'text-sky-400',
      badge: 'PESCADO ENTERO',
    };
  };

  const categoryChips = useMemo(() => {
    if (!isHardware) {
      return [
        { id: 'TODOS', label: 'Todos', icon: Layers, testId: 'b2b-cat-chip-todos' },
        { id: 'PESCADOS', label: 'Pescados Enteros', icon: Fish, testId: 'b2b-cat-chip-pescados' },
        { id: 'FILETES', label: 'Filetes y Cortes', icon: UtensilsCrossed, testId: 'b2b-cat-chip-filetes' },
        { id: 'MARISCOS', label: 'Camarones y Mariscos', icon: Waves, testId: 'b2b-cat-chip-mariscos' },
        { id: 'CONGELADOS', label: 'Congelados IQF', icon: Snowflake, testId: 'b2b-cat-chip-congelados' },
      ];
    }

    const uniqueCats = Array.from(
      new Set(products.map((p) => (p.categoria || '').trim()).filter(Boolean))
    ).slice(0, 6);

    return [
      { id: 'TODOS', label: 'Todos', icon: Layers, testId: 'b2b-cat-chip-todos' },
      ...uniqueCats.map((cat) => ({
        id: cat,
        label: cat,
        icon: Package,
        testId: `b2b-cat-chip-${cat.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      })),
    ];
  }, [isHardware, products]);

  // Filtrado de productos en tiempo real
  const filteredProducts = useMemo(() => {
    return products.filter((prod) => {
      if (activeCategory !== 'TODOS') {
        const cat = (prod.categoria || '').toUpperCase();
        if (isHardware) {
          if ((prod.categoria || '').trim() !== activeCategory) return false;
        } else {
          if (activeCategory === 'PESCADOS' && !cat.includes('PESCADO') && !cat.includes('MATERIA PRIMA')) {
            return false;
          }
          if (activeCategory === 'FILETES' && !cat.includes('FILETE') && !cat.includes('CORTE')) {
            return false;
          }
          if (activeCategory === 'MARISCOS' && !cat.includes('MARISCO') && !cat.includes('CAMARON')) {
            return false;
          }
          if (activeCategory === 'CONGELADOS' && !cat.includes('CONGELAD') && !cat.includes('IQF')) {
            return false;
          }
        }
      }

      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const matchesName = prod.nombre?.toLowerCase().includes(term);
        const matchesSku = prod.sku?.toLowerCase().includes(term);
        if (!matchesName && !matchesSku) return false;
      }

      return true;
    });
  }, [products, activeCategory, searchTerm, isHardware]);

  // ResizeObserver con fallback JSDOM no nulo (DEFAULT_CONTAINER_HEIGHT = 460)
  useEffect(() => {
    const el = gridContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const observedHeight = entries[0]?.contentRect?.height;
      if (typeof observedHeight === 'number' && observedHeight > 0) {
        setContainerHeight(Math.max(240, observedHeight));
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [filteredProducts.length]);

  // Reiniciar scroll al cambiar categoría o búsqueda
  useEffect(() => {
    setScrollTop(0);
    if (gridContainerRef.current) {
      gridContainerRef.current.scrollTop = 0;
    }
  }, [activeCategory, searchTerm]);

  const { totalHeight, virtualItems } = useMemo(
    () =>
      calculateVirtualGrid({
        totalItems: filteredProducts.length,
        columnsCount: B2B_COLUMNS_COUNT,
        rowHeight: B2B_ROW_HEIGHT,
        containerHeight,
        scrollTop,
        overscan: B2B_OVERSCAN,
      }),
    [filteredProducts.length, containerHeight, scrollTop]
  );

  const visibleVirtualItems = useMemo(
    () => virtualItems.slice(0, MAX_DOM_CARDS),
    [virtualItems]
  );

  const modalCalibreOptions = useMemo(
    () => getProductCalibreOptions(selectedProductForModal),
    [selectedProductForModal]
  );

  // Apertura del modal Catch Weight Dual / 3 Modalidades
  const handleOpenCatchWeightModal = (prod: Producto) => {
    const priceInfo = getProductPriceInfo(prod);
    if (priceInfo.precioBloqueado) return;

    const defaultMode: ModalidadVentaB2B =
      prod.unidadMedida === 'und' ? 'UNIDADES_FIJAS' : 'CATCH_WEIGHT_PIEZAS';
    const calibreOpts = getProductCalibreOptions(prod);
    const defaultCal =
      calibreOpts.find((c) => c.id === '450-500') ?? calibreOpts[0] ?? CALIBRE_OPTIONS[2];

    setSelectedProductForModal(prod);
    setModalidadVenta(defaultMode);
    setQtyInput(defaultMode === 'CATCH_WEIGHT_PIEZAS' ? '5' : '1');
    setSelectedCalibre(defaultCal);
    setSelectedCorte('Entero Eviscerado');
  };

  const handleSelectModalidad = (nextMode: ModalidadVentaB2B) => {
    setModalidadVenta(nextMode);
    if (nextMode === 'CATCH_WEIGHT_PIEZAS') {
      setQtyInput('5');
    } else {
      setQtyInput('1');
    }
  };

  // Derivados de validación numérica y stock neto en modal
  const numericQty = useMemo(() => {
    const parsed = modalidadVenta === 'PESO_DIRECTO' ? parseFloat(qtyInput) : Number(qtyInput);
    return Number.isFinite(parsed) ? parsed : NaN;
  }, [qtyInput, modalidadVenta]);

  const modalStockDisponible = selectedProductForModal
    ? getStockBodegaPrincipal(selectedProductForModal.sku)
    : 0;

  const modalPriceInfo = selectedProductForModal
    ? getProductPriceInfo(selectedProductForModal)
    : null;

  const effectiveDemand = useMemo(() => {
    if (!Number.isFinite(numericQty) || numericQty <= 0) return 0;
    if (modalidadVenta === 'CATCH_WEIGHT_PIEZAS') {
      return Number(((numericQty * selectedCalibre.promedioGramos) / 1000).toFixed(3));
    }
    if (modalidadVenta === 'PESO_DIRECTO') {
      return Number(numericQty.toFixed(3));
    }
    return Math.round(numericQty);
  }, [numericQty, modalidadVenta, selectedCalibre]);

  const isValidQty =
    Number.isFinite(numericQty) &&
    numericQty > 0 &&
    (modalidadVenta === 'PESO_DIRECTO' || Number.isInteger(numericQty));

  const exceedsStock =
    selectedProductForModal !== null &&
    (modalStockDisponible <= 0 || effectiveDemand > modalStockDisponible);

  const stepAmount = modalidadVenta === 'PESO_DIRECTO' ? 0.5 : 1;

  const nextStepDemand = useMemo(() => {
    const base = Number.isFinite(numericQty) && numericQty > 0 ? numericQty : 0;
    const next = Number((base + stepAmount).toFixed(3));
    if (modalidadVenta === 'CATCH_WEIGHT_PIEZAS') {
      return Number(((next * selectedCalibre.promedioGramos) / 1000).toFixed(3));
    }
    return next;
  }, [numericQty, stepAmount, modalidadVenta, selectedCalibre]);

  const handleStepQty = (delta: number) => {
    const current = Number.isFinite(numericQty) && numericQty > 0 ? numericQty : 0;
    const minVal = modalidadVenta === 'PESO_DIRECTO' ? 0.1 : 1;
    const next = Math.max(minVal, Number((current + delta).toFixed(modalidadVenta === 'PESO_DIRECTO' ? 1 : 0)));
    setQtyInput(String(next));
  };

  // Confirmar adición de producto al pedido
  const handleConfirmAddItem = async () => {
    if (!selectedProductForModal || !modalPriceInfo) return;
    if (modalPriceInfo.precioBloqueado) return;
    if (!isValidQty || exceedsStock) return;

    if (modalPriceInfo.violaMargenMinimo) {
      const result = await Swal.fire({
        icon: 'warning',
        title: 'Alerta de Margen Mínimo',
        text: 'El precio aplicable está por debajo del margen mínimo configurado. ¿Autoriza agregar este ítem?',
        showCancelButton: true,
        confirmButtonText: 'Autorizar y Agregar',
        cancelButtonText: 'Cancelar',
      });
      if (!result.isConfirmed) return;
    }

    const precio = modalPriceInfo.precioUnitario;

    let nuevaLinea: LineaVentaExternaInput;
    if (modalidadVenta === 'CATCH_WEIGHT_PIEZAS') {
      const piezasEnteras = Math.round(numericQty);
      const pesoNominal = Number(((piezasEnteras * selectedCalibre.promedioGramos) / 1000).toFixed(3));
      nuevaLinea = {
        productoId: selectedProductForModal.id,
        sku: selectedProductForModal.sku,
        nombre: selectedProductForModal.nombre,
        modalidadVenta: 'CATCH_WEIGHT_PIEZAS',
        cantidadSolicitada: piezasEnteras,
        pesoEstimado: pesoNominal,
        precioPactado: precio,
        calibreMinGramos: selectedCalibre.minGramos,
        calibreMaxGramos: selectedCalibre.maxGramos,
        corte: selectedCorte,
      };
    } else if (modalidadVenta === 'PESO_DIRECTO') {
      const pesoDirecto = Number(numericQty.toFixed(3));
      nuevaLinea = {
        productoId: selectedProductForModal.id,
        sku: selectedProductForModal.sku,
        nombre: selectedProductForModal.nombre,
        modalidadVenta: 'PESO_DIRECTO',
        cantidadSolicitada: pesoDirecto,
        pesoEstimado: pesoDirecto,
        precioPactado: precio,
        corte: selectedCorte,
      };
    } else {
      const unidadesEnteras = Math.round(numericQty);
      nuevaLinea = {
        productoId: selectedProductForModal.id,
        sku: selectedProductForModal.sku,
        nombre: selectedProductForModal.nombre,
        modalidadVenta: 'UNIDADES_FIJAS',
        cantidadSolicitada: unidadesEnteras,
        precioPactado: precio,
      };
    }

    onAddItem(nuevaLinea);
    setSelectedProductForModal(null);
  };

  const formatCOP = (val: number) => {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(val);
  };

  // Resumen del carrito unificado por modalidad
  const totalItemsCount = cartItems.length;
  const totalEstimadoCOP = cartItems.reduce((acc, item) => {
    const mod = item.modalidadVenta || 'CATCH_WEIGHT_PIEZAS';
    return (
      acc +
      calculateB2BLineSubtotal({
        modalidadVenta: mod,
        cantidadSolicitada: item.cantidadSolicitada,
        pesoEstimadoKg: item.pesoEstimado ?? item.cantidadSolicitada,
        precioUnitario: item.precioPactado,
      })
    );
  }, 0);

  const modalSubtotalCOP =
    modalPriceInfo && isValidQty
      ? calculateB2BLineSubtotal({
          modalidadVenta,
          cantidadSolicitada: modalidadVenta === 'PESO_DIRECTO' ? 1 : numericQty,
          pesoEstimadoKg: effectiveDemand,
          precioUnitario: modalPriceInfo.precioUnitario,
        })
      : 0;

  return (
    <div className="w-full max-w-4xl mx-auto flex flex-col gap-5 p-4 md:p-6 bg-slate-900/70 backdrop-blur-md rounded-2xl shadow-xl border border-white/10 text-slate-100">
      {/* Encabezado del Paso 2 */}
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold tracking-wider text-sky-300 uppercase bg-sky-500/15 border border-sky-500/30 px-2.5 py-1 rounded-full">
              Paso 2 de 3: Catálogo Táctil
            </span>
            {selectedCliente && (
              <span className="text-xs font-semibold text-slate-400 truncate max-w-[200px]">
                Para: <strong className="text-slate-200">{selectedCliente.nombre}</strong>
              </span>
            )}
          </div>
          <h2 className="text-xl md:text-2xl font-black text-white mt-1">
            Catálogo de Productos & Catch Weight
          </h2>
          <p className="text-xs md:text-sm text-slate-400">
            Stock neto disponible en Bodega Principal. Selecciona piezas, peso directo o unidades fijas.
          </p>
        </div>
        <div className="h-12 w-12 rounded-xl bg-sky-500/20 border border-sky-500/30 text-sky-300 flex items-center justify-center font-bold text-lg shrink-0">
          2
        </div>
      </div>

      {/* Chips Táctiles de Categoría (>= 48px de touch target) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {categoryChips.map((cat) => {
          const Icon = cat.icon;
          const isActive = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              data-testid={cat.testId}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`min-h-[48px] px-4 py-2.5 rounded-xl font-bold text-xs md:text-sm flex items-center gap-2 shrink-0 border transition-all active:scale-95 cursor-pointer ${
                isActive
                  ? 'bg-sky-500 text-slate-950 border-sky-400 shadow-sm'
                  : 'bg-slate-950/60 text-slate-300 border-white/10 hover:border-white/25 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Buscador de Productos */}
      <div className="relative flex items-center">
        <Search className="absolute left-4 w-5 h-5 text-slate-400 pointer-events-none" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Buscar producto por nombre o SKU..."
          className="w-full h-12 md:h-14 pl-12 pr-12 text-sm md:text-base rounded-xl border border-white/15 bg-slate-950/70 focus:border-sky-500 focus:ring-4 focus:ring-sky-500/20 outline-none text-slate-100 placeholder:text-slate-400 font-medium"
        />
        {searchTerm && (
          <button
            type="button"
            onClick={() => setSearchTerm('')}
            className="absolute right-2 w-10 h-10 flex items-center justify-center text-slate-400 hover:text-slate-200 active:scale-95 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Grid Virtualizado Zero-Dep de Productos (O(1) nodos DOM <= 30) */}
      <div
        ref={gridContainerRef}
        data-testid="b2b-virtual-catalog-grid"
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        style={{ height: `${DEFAULT_CONTAINER_HEIGHT}px` }}
        className="relative w-full overflow-y-auto overflow-x-hidden pr-1"
      >
        {filteredProducts.length === 0 ? (
          <div className="p-8 text-center bg-slate-950/50 rounded-xl border border-dashed border-white/15">
            <Fish className="w-10 h-10 text-slate-400 mx-auto mb-2 opacity-40" />
            <p className="text-slate-200 font-bold">No se encontraron productos en esta categoría</p>
            <p className="text-xs text-slate-400 mt-1">Prueba con otro término de búsqueda o categoría.</p>
          </div>
        ) : (
          <div
            className="relative w-full"
            style={{ height: `${totalHeight}px`, minHeight: '100%' }}
          >
            {visibleVirtualItems.map((vItem) => {
              const prod = filteredProducts[vItem.index];
              if (!prod) return null;

              const stockBodega = getStockBodegaPrincipal(prod.sku);
              const priceInfo = getProductPriceInfo(prod);
              const originBadge = PRICE_ORIGIN_BADGE[priceInfo.origen];
              const meta = getProductIconMeta(prod.nombre, prod.categoria);
              const IconComponent = meta.icon;
              const isOutOfStock = stockBodega <= 0;
              const isBlockedPrice = priceInfo.precioBloqueado;

              return (
                <div
                  key={prod.id}
                  className="absolute p-1.5 box-border"
                  style={{
                    top: `${vItem.top}px`,
                    left: `${vItem.leftPercent}%`,
                    width: `${vItem.widthPercent}%`,
                    height: `${B2B_ROW_HEIGHT}px`,
                  }}
                >
                  <button
                    data-testid={`b2b-product-card-${prod.sku}`}
                    type="button"
                    disabled={isBlockedPrice}
                    onClick={() => handleOpenCatchWeightModal(prod)}
                    className={`w-full h-full p-3.5 rounded-xl border text-left transition-all flex items-center justify-between group shadow-sm bg-slate-950/60 ${
                      isBlockedPrice
                        ? 'border-rose-500/30 opacity-60 cursor-not-allowed'
                        : 'border-white/10 hover:border-sky-500/60 hover:bg-sky-500/10 active:bg-sky-500/20 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Icono temático vectorial */}
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${meta.bgColor} ${meta.borderColor} ${meta.textColor}`}
                      >
                        <IconComponent className="w-5 h-5" />
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1 mb-0.5">
                          <span className="text-[10px] font-black tracking-wider uppercase px-1.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-white/10 inline-block">
                            {meta.badge}
                          </span>
                          <span
                            data-testid={`b2b-price-origin-${prod.sku}`}
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border inline-block ${originBadge.className}`}
                          >
                            {originBadge.label}
                          </span>
                        </div>
                        <h4 className="font-bold text-slate-100 group-hover:text-white text-sm md:text-base leading-snug truncate">
                          {prod.nombre}
                        </h4>
                        <p className="text-xs font-semibold text-slate-400 truncate">SKU: {prod.sku}</p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 ml-2">
                      <span className="text-sm md:text-base font-black text-white block leading-tight tabular-nums">
                        {formatCOP(priceInfo.precioUnitario)}
                        <span className="text-xs font-semibold text-slate-400">
                          {' '}
                          / {prod.unidadMedida || 'kg'}
                        </span>
                      </span>

                      {priceInfo.violaMargenMinimo && !isBlockedPrice && (
                        <span className="text-[10px] font-bold text-amber-300 block">
                          Bajo margen mín.
                        </span>
                      )}

                      {/* Badge de Stock Neto en Bodega Principal */}
                      <div className="mt-1">
                        {isOutOfStock ? (
                          <span className="text-[11px] font-bold text-rose-300 bg-rose-500/15 px-2 py-0.5 rounded-md border border-rose-500/30 inline-block">
                            Agotado en Bodega 1
                          </span>
                        ) : (
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md border inline-block tabular-nums ${
                              stockBodega <= 20
                                ? 'text-amber-300 bg-amber-500/15 border-amber-500/30'
                                : 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
                            }`}
                          >
                            Stock Bodega 1: {stockBodega} {prod.unidadMedida || 'kg'}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Táctil Portalizado (createPortal) de 3 Modalidades & Catch Weight */}
      {selectedProductForModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="b2b-modal-catch-weight"
            className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          >
            <div className="bg-[#111827] rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 md:p-6 shadow-2xl border border-white/15 text-slate-100 flex flex-col gap-4">
              {/* Cabecera del Modal */}
              <div className="flex items-start justify-between border-b border-white/10 pb-3">
                <div>
                  <span className="text-xs font-bold text-sky-300 uppercase bg-sky-500/15 border border-sky-500/30 px-2 py-0.5 rounded-md">
                    {modalidadVenta === 'CATCH_WEIGHT_PIEZAS'
                      ? 'Catch Weight Dual (Piezas x Calibre)'
                      : modalidadVenta === 'PESO_DIRECTO'
                      ? 'Peso Directo (kg Decimales)'
                      : 'Unidades Fijas'}
                  </span>
                  <h3 className="text-lg md:text-xl font-black text-white mt-1">
                    Especificación de Calibre y Piezas
                  </h3>
                  <p className="text-xs text-slate-300 font-medium">
                    {selectedProductForModal.nombre} •{' '}
                    <span className="tabular-nums text-sky-300">
                      Disponible neto: {modalStockDisponible} {selectedProductForModal.unidadMedida || 'kg'}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedProductForModal(null)}
                  className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 active:scale-95 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Selector de Modalidad de Venta (3 Modos) */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  data-testid="b2b-mode-catch-weight"
                  onClick={() => handleSelectModalidad('CATCH_WEIGHT_PIEZAS')}
                  className={`min-h-[44px] px-2 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    modalidadVenta === 'CATCH_WEIGHT_PIEZAS'
                      ? 'bg-sky-500/20 border-sky-500 text-sky-200'
                      : 'bg-slate-950/60 border-white/10 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Piezas x Calibre
                </button>
                <button
                  type="button"
                  data-testid="b2b-mode-peso-directo"
                  onClick={() => handleSelectModalidad('PESO_DIRECTO')}
                  className={`min-h-[44px] px-2 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    modalidadVenta === 'PESO_DIRECTO'
                      ? 'bg-sky-500/20 border-sky-500 text-sky-200'
                      : 'bg-slate-950/60 border-white/10 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Peso Directo (kg)
                </button>
                <button
                  type="button"
                  data-testid="b2b-mode-unidades-fijas"
                  onClick={() => handleSelectModalidad('UNIDADES_FIJAS')}
                  className={`min-h-[44px] px-2 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    modalidadVenta === 'UNIDADES_FIJAS'
                      ? 'bg-sky-500/20 border-sky-500 text-sky-200'
                      : 'bg-slate-950/60 border-white/10 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Unidades Fijas
                </button>
              </div>

              {/* Selector Táctil + Entrada Numérica Directa */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  {modalidadVenta === 'CATCH_WEIGHT_PIEZAS'
                    ? '1. Cantidad de Piezas Requeridas:'
                    : modalidadVenta === 'PESO_DIRECTO'
                    ? '1. Peso Solicitado en Kilogramos:'
                    : '1. Cantidad de Unidades Fijas:'}
                </label>
                <div className="flex items-center justify-center gap-4 bg-slate-950/70 p-3 rounded-2xl border border-white/10">
                  <button
                    type="button"
                    data-testid="b2b-btn-pieces-minus"
                    disabled={!Number.isFinite(numericQty) || numericQty <= (modalidadVenta === 'PESO_DIRECTO' ? 0.1 : 1)}
                    onClick={() => handleStepQty(-stepAmount)}
                    className="w-14 h-14 min-h-[48px] rounded-2xl bg-slate-900 border border-white/15 text-slate-100 flex items-center justify-center font-bold text-xl hover:border-sky-500 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm cursor-pointer"
                  >
                    <Minus className="w-6 h-6" />
                  </button>
                  <div className="text-center min-w-[115px]">
                    <input
                      type="number"
                      data-testid="b2b-input-qty"
                      min={modalidadVenta === 'PESO_DIRECTO' ? '0.1' : 1}
                      step={modalidadVenta === 'PESO_DIRECTO' ? '0.1' : 1}
                      value={qtyInput}
                      onChange={(e) => setQtyInput(e.target.value)}
                      aria-label="Cantidad solicitada"
                      className="w-28 text-center text-2xl font-black text-white bg-slate-900 border border-white/20 focus:border-sky-500 rounded-xl py-1.5 px-2 outline-none tabular-nums"
                    />
                    <span className="text-[11px] font-bold text-slate-400 block uppercase mt-1">
                      {modalidadVenta === 'CATCH_WEIGHT_PIEZAS'
                        ? 'Piezas'
                        : modalidadVenta === 'PESO_DIRECTO'
                        ? 'Kilogramos (kg)'
                        : 'Unidades (und)'}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid="b2b-btn-pieces-plus"
                    disabled={modalStockDisponible <= 0 || nextStepDemand > modalStockDisponible}
                    onClick={() => handleStepQty(stepAmount)}
                    className="w-14 h-14 min-h-[48px] rounded-2xl bg-sky-500 border border-sky-400 text-slate-950 flex items-center justify-center font-bold text-xl hover:bg-sky-400 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed shadow-md shadow-sky-500/20 cursor-pointer"
                  >
                    <Plus className="w-6 h-6" />
                  </button>
                </div>
              </div>

              {/* Alerta de Validación Numérica o Sobreventa */}
              {(!isValidQty || exceedsStock) && (
                <div
                  data-testid="b2b-modal-validation-error"
                  className="p-3 bg-rose-500/15 rounded-xl border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2 font-medium"
                >
                  <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>
                    {!isValidQty
                      ? 'Ingresa una cantidad válida mayor a 0.'
                      : `La demanda (${effectiveDemand.toFixed(
                          modalidadVenta === 'UNIDADES_FIJAS' ? 0 : 3
                        )}) supera el stock neto disponible (${modalStockDisponible}).`}
                  </span>
                </div>
              )}

              {/* Selector de Rango de Calibre en Gramos (solo CATCH_WEIGHT_PIEZAS) */}
              {modalidadVenta === 'CATCH_WEIGHT_PIEZAS' && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    2. Selecciona el Rango de Calibre:
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {modalCalibreOptions.map((cal) => {
                      const isSelected = selectedCalibre.id === cal.id;
                      return (
                        <button
                          key={cal.id}
                          data-testid={`b2b-calibre-chip-${cal.id}`}
                          type="button"
                          onClick={() => setSelectedCalibre(cal)}
                          className={`min-h-[48px] p-2.5 rounded-xl border font-bold text-xs md:text-sm transition-all flex flex-col items-center justify-center cursor-pointer ${
                            isSelected
                              ? 'border-sky-500 bg-sky-500/20 text-sky-200 shadow-sm'
                              : 'border-white/10 bg-slate-950/60 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <span>{cal.label}</span>
                          <span className="text-[10px] text-slate-400 font-medium tabular-nums">
                            Prom: {cal.promedioGramos}g
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Selector de Corte opcional (CATCH_WEIGHT_PIEZAS o PESO_DIRECTO) */}
              {modalidadVenta !== 'UNIDADES_FIJAS' && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    {modalidadVenta === 'CATCH_WEIGHT_PIEZAS'
                      ? '3. Tipo de Corte / Presentación:'
                      : '2. Tipo de Corte / Presentación:'}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {['Entero con Escama', 'Entero Eviscerado', 'En Filetes', 'En Postas'].map((corte) => (
                      <button
                        key={corte}
                        type="button"
                        onClick={() => setSelectedCorte(corte)}
                        className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                          selectedCorte === corte
                            ? 'bg-sky-500 text-slate-950 border-sky-400'
                            : 'bg-slate-950/60 text-slate-300 border-white/10 hover:border-white/25'
                        }`}
                      >
                        {corte}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Cálculo de Peso y Subtotal Estimado */}
              <div className="bg-slate-950/70 p-3.5 rounded-xl border border-white/10">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>
                    {modalidadVenta === 'UNIDADES_FIJAS'
                      ? 'Cantidad Confirmada:'
                      : 'Cálculo Nominal Estimado:'}
                  </span>
                  <span className="font-bold tabular-nums">
                    {modalidadVenta === 'CATCH_WEIGHT_PIEZAS' ? (
                      <>
                        {Number.isFinite(numericQty) ? numericQty : 0} piezas × {selectedCalibre.promedioGramos}g ={' '}
                        <strong className="text-white">{effectiveDemand.toFixed(3)} kg</strong>
                      </>
                    ) : modalidadVenta === 'PESO_DIRECTO' ? (
                      <strong className="text-white">{effectiveDemand.toFixed(3)} kg</strong>
                    ) : (
                      <strong className="text-white">{effectiveDemand} und</strong>
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between mt-1 text-sm">
                  <span className="font-bold text-slate-300">Subtotal Cotizado (Referencial):</span>
                  <span className="text-base font-black text-sky-400 tabular-nums">
                    {formatCOP(modalSubtotalCOP)}
                  </span>
                </div>
              </div>

              {/* Leyenda Mandatoria de Facturación por Kilo Real */}
              <div className="p-3 bg-amber-500/10 rounded-xl border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>La cotización es referencial:</strong> En cumplimiento con las normas de
                  pescadería, el cobro y la factura definitiva se liquidarán multiplicando el{' '}
                  <strong>peso real exacto que marque la báscula de cuarto frío</strong> por el precio
                  pactado.
                </p>
              </div>

              {/* Botón Gigante de Confirmar Adición */}
              <button
                type="button"
                data-testid="b2b-btn-confirm-add-item"
                disabled={!isValidQty || exceedsStock}
                onClick={handleConfirmAddItem}
                className={`w-full h-14 rounded-xl font-black text-base flex items-center justify-center gap-2 shadow-lg transition-all ${
                  !isValidQty || exceedsStock
                    ? 'bg-slate-800 text-slate-500 border border-white/10 cursor-not-allowed'
                    : 'bg-sky-500 hover:bg-sky-400 active:bg-sky-600 text-slate-950 shadow-sky-500/20 active:scale-[0.99] cursor-pointer'
                }`}
              >
                <Check className="w-5 h-5" />
                <span>AGREGAR AL PEDIDO</span>
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Sticky Footer con Subtotal COP y CTA de Avance */}
      <div
        data-testid="b2b-sticky-footer"
        className="sticky bottom-0 z-20 bg-[#111827]/95 backdrop-blur-md border-t border-white/10 p-3 -mx-4 md:-mx-6 -mb-4 md:-mb-6 rounded-b-2xl flex flex-col sm:flex-row items-center justify-between gap-3"
      >
        <div className="w-full sm:w-auto flex items-center justify-between sm:justify-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[48px] px-4 py-2.5 rounded-xl border border-white/15 bg-slate-950/60 text-slate-200 font-bold text-sm flex items-center justify-center gap-2 hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>VOLVER A CLIENTE</span>
          </button>

          <div className="px-3 py-1.5 rounded-xl bg-slate-950/70 border border-white/10 text-right sm:text-left">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Subtotal Estimado
            </span>
            <span className="text-sm font-black text-sky-400 tabular-nums">
              {formatCOP(totalEstimadoCOP)}
            </span>
          </div>
        </div>

        <button
          type="button"
          data-testid="b2b-btn-continue-step2"
          disabled={totalItemsCount === 0}
          onClick={onNext}
          className={`w-full sm:flex-1 h-14 rounded-xl font-black text-base flex items-center justify-center gap-3 transition-all ${
            totalItemsCount > 0
              ? 'bg-sky-500 hover:bg-sky-400 active:bg-sky-600 text-slate-950 shadow-lg shadow-sky-500/20 active:scale-[0.99] cursor-pointer'
              : 'bg-slate-800 text-slate-500 border border-white/10 cursor-not-allowed'
          }`}
        >
          <span>
            Avanzar a Resumen (Paso 3) — ({totalItemsCount}{' '}
            {totalItemsCount === 1 ? 'ítem' : 'ítems'})
          </span>
          <ArrowRight className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
