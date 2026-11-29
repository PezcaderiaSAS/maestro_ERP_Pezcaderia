import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Cliente } from '../types/erp.types';
import { generateId, toTitleCase } from '../lib/utils';
import {
  Users,
  Search,
  Save,
  FileText,
  Wallet,
  PlusCircle,
  UploadCloud,
  AlertTriangle,
  MoreHorizontal,
  UserX,
  UserCheck,
} from 'lucide-react';
import Swal from 'sweetalert2';
import { useClientStore } from '../store/useClientStore.ts';
import { useOrderStore } from '../store/useOrderStore.ts';
import { useARStore } from '../store/useARStore.ts';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { canPerformAdminClientAction } from '../utils/clientRbacGuard';
import { formatCOP } from '../utils/formatters';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Input } from '../components/ui/Input';
import { SmartAutofillModal } from '../components/clients/SmartAutofillModal';
import { VirtualClientList } from '../components/clients/VirtualClientList';
import { BulkUploadModal } from '../components/BulkUploadModal';
import {
  calcularDigitoVerificacionSeguro,
  determinarTipoPersonaPorNit,
  DIAN_REGIMENES_TRIBUTARIOS,
  DIAN_RESPONSABILIDADES_FISCALES,
  DANE_DEPARTAMENTOS,
  DANE_MUNICIPIOS_COLOMBIA,
  getMunicipiosPorDepartamento,
  findMunicipioDaneByCityName,
  findMunicipioDaneByCode,
  type RegimenTributarioDian,
} from '../utils/dianValidator';
import { validateClientMasterRecord, sanitizeAddressDefault, formatColombianPhone } from '../schemas/clientMaster.schema';
import type { ParsedClientData } from '../utils/smartContactParser';

interface ClienteFormState {
  nombre: string;
  identificacion: string;
  tipoIdentificacion: 'NIT' | 'CC' | 'CE';
  tipoPersona: 'NATURAL' | 'JURIDICA';
  regimenTributario: RegimenTributarioDian;
  responsabilidadFiscal: string;
  departamento: string;
  municipioDane: string;
  direccion: string;
  telefono: string;
  email: string;
  ciudad: string;
  tipoPrecio: 'POS' | 'RESTAURANTE' | 'MAYORISTA';
  encargadoCompras: string;
  cupoCredito: number;
}

const EMPTY_CLIENTE_FORM: ClienteFormState = {
  nombre: '',
  identificacion: '',
  tipoIdentificacion: 'NIT',
  tipoPersona: 'JURIDICA',
  regimenTributario: 'NO_RESPONSABLE_IVA',
  responsabilidadFiscal: 'R-99-PN',
  departamento: 'Bogotá D.C.',
  municipioDane: '11001',
  direccion: '',
  telefono: '',
  email: '',
  ciudad: 'Bogotá',
  tipoPrecio: 'POS',
  encargadoCompras: '',
  cupoCredito: 0,
};

function clienteToFormState(c: Cliente): ClienteFormState {
  const matchedDane = findMunicipioDaneByCode(c.municipioDane) || findMunicipioDaneByCityName(c.ciudad);
  const inferredRegimen: RegimenTributarioDian =
    c.regimenTributario || (c.isGranContribuyente ? 'GRAN_CONTRIBUYENTE' : 'NO_RESPONSABLE_IVA');
  const inferredResp =
    c.responsabilidadFiscal || (c.isGranContribuyente ? 'O-13' : c.isAutoretenedor ? 'O-15' : 'R-99-PN');

  return {
    nombre: c.nombre || '',
    identificacion: c.identificacion || '',
    tipoIdentificacion: c.tipoIdentificacion || 'NIT',
    tipoPersona: c.tipoPersona || 'JURIDICA',
    regimenTributario: inferredRegimen,
    responsabilidadFiscal: inferredResp,
    departamento: c.departamento || matchedDane?.departamento || 'Bogotá D.C.',
    municipioDane: c.municipioDane || matchedDane?.codigoDane || '11001',
    direccion: sanitizeAddressDefault(c.direccion),
    telefono: c.telefono || '',
    email: c.email || '',
    ciudad: c.ciudad || matchedDane?.municipio || 'Bogotá',
    tipoPrecio: c.tipoPrecio === 'ESPECIAL' ? 'MAYORISTA' : (c.tipoPrecio || 'POS'),
    encargadoCompras: c.encargadoCompras || '',
    cupoCredito: c.cupoCredito || 0,
  };
}

function isClientFormDirty(current: ClienteFormState, baseline: ClienteFormState): boolean {
  return (
    current.nombre !== baseline.nombre ||
    current.identificacion !== baseline.identificacion ||
    current.tipoIdentificacion !== baseline.tipoIdentificacion ||
    current.tipoPersona !== baseline.tipoPersona ||
    current.regimenTributario !== baseline.regimenTributario ||
    current.responsabilidadFiscal !== baseline.responsabilidadFiscal ||
    current.departamento !== baseline.departamento ||
    current.municipioDane !== baseline.municipioDane ||
    current.direccion !== baseline.direccion ||
    current.telefono !== baseline.telefono ||
    current.email !== baseline.email ||
    current.ciudad !== baseline.ciudad ||
    current.tipoPrecio !== baseline.tipoPrecio ||
    current.encargadoCompras !== baseline.encargadoCompras ||
    current.cupoCredito !== baseline.cupoCredito
  );
}

type PendingClientNavigation =
  | { type: 'select'; cliente: Cliente }
  | { type: 'new' }
  | null;

export default function ClientsView() {
  const { clientes, setClientes, toggleClienteActivo } = useClientStore();
  const ventas = useOrderStore((s) => s.ventas);
  const cartera = useARStore((s) => s.cartera);
  const userRole = useAppStore((s) => s.userRole);
  const authRole = useAuthStore((s) => s.currentUser?.rol);
  const activeTenantId = useAuthStore((s) => s.activeTenant?.id) || 'default';
  const canImportClients = canPerformAdminClientAction('IMPORT_CLIENTS_CSV', userRole, authRole);
  const canToggleClientStatus = canPerformAdminClientAction('TOGGLE_CLIENT_STATUS', userRole, authRole);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'TODOS' | 'ACTIVOS' | 'INACTIVOS'>('TODOS');
  const [carteraFilter, setCarteraFilter] = useState<'TODOS' | 'CON_DEUDA' | 'SIN_DEUDA'>('TODOS');
  const [priceListFilter, setPriceListFilter] = useState<'TODOS' | 'POS' | 'RESTAURANTE' | 'MAYORISTA'>('TODOS');
  const [personTypeFilter, setPersonTypeFilter] = useState<'TODOS' | 'NATURAL' | 'JURIDICA'>('TODOS');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [isAutofillOpen, setIsAutofillOpen] = useState(false);
  const [isBulkUploadOpen, setIsBulkUploadOpen] = useState(false);
  const [isClientActionsMenuOpen, setIsClientActionsMenuOpen] = useState(false);
  const [pendingDeactivateClient, setPendingDeactivateClient] = useState<Cliente | null>(null);
  const [activeTab, setActiveTab] = useState<'fiscal' | 'comercial' | 'historial'>('fiscal');
  const actionsMenuRef = useRef<HTMLDivElement>(null);

  // Doherty threshold: 200ms debounce on search input
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 200);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  const [clienteForm, setClienteForm] = useState<ClienteFormState>(EMPTY_CLIENTE_FORM);
  const [baselineForm, setBaselineForm] = useState<ClienteFormState>(EMPTY_CLIENTE_FORM);
  const [pendingNavigation, setPendingNavigation] = useState<PendingClientNavigation>(null);

  const isDirty = useMemo(
    () => isClientFormDirty(clienteForm, baselineForm),
    [clienteForm, baselineForm]
  );

  const computedDv = useMemo(
    () =>
      clienteForm.tipoIdentificacion === 'NIT'
        ? calcularDigitoVerificacionSeguro(clienteForm.identificacion)
        : '',
    [clienteForm.tipoIdentificacion, clienteForm.identificacion]
  );

  const availableMunicipios = useMemo(() => {
    const filtered = getMunicipiosPorDepartamento(clienteForm.departamento);
    return filtered.length > 0 ? filtered : [...DANE_MUNICIPIOS_COLOMBIA];
  }, [clienteForm.departamento]);

  const validationResult = useMemo(
    () =>
      validateClientMasterRecord(
        { ...clienteForm, digitoVerificacion: computedDv, tenantId: activeTenantId },
        clientes,
        { excludeClientId: selectedClientId }
      ),
    [clienteForm, computedDv, activeTenantId, clientes, selectedClientId]
  );

  const isFormValid = validationResult.valid;
  const showValidationErrors = isDirty || (selectedClientId !== null && !validationResult.valid);

  const canSave = isDirty && isFormValid;

  // Memoize client debt calculation to eliminate O(N*M) iteration on each keystroke
  const deudasMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const inv of cartera) {
      if (inv.clienteId) {
        map[inv.clienteId] = (map[inv.clienteId] || 0) + (inv.saldo || 0);
      }
    }
    return map;
  }, [cartera]);

  const getClienteDeuda = useCallback((clienteId: string) => {
    return deudasMap[clienteId] || 0;
  }, [deudasMap]);

  const saveCliente = useCallback(() => {
    if (!validationResult.valid) {
      Swal.fire({
        icon: 'error',
        title: 'Datos Inválidos',
        text: validationResult.firstError || 'Revisa los campos marcados en rojo.',
        confirmButtonColor: 'var(--primary-color)',
      });
      return;
    }

    const cleanDireccion = sanitizeAddressDefault(clienteForm.direccion);
    const normalizedForm: ClienteFormState = {
      ...clienteForm,
      nombre: toTitleCase(clienteForm.nombre.trim()),
      identificacion: validationResult.cleanIdentification,
      direccion: cleanDireccion ? toTitleCase(cleanDireccion.trim()) : '',
      ciudad: toTitleCase(clienteForm.ciudad.trim()),
      encargadoCompras: toTitleCase(clienteForm.encargadoCompras.trim()),
      telefono: formatColombianPhone(clienteForm.telefono.trim()),
      email: clienteForm.email.trim().toLowerCase(),
    };

    const isGranContribuyente =
      normalizedForm.regimenTributario === 'GRAN_CONTRIBUYENTE' ||
      normalizedForm.responsabilidadFiscal === 'O-13';
    const isAutoretenedor = normalizedForm.responsabilidadFiscal === 'O-15';

    if (selectedClientId && clientes.some(c => c.id === selectedClientId)) {
      setClientes((prev: Cliente[]) => prev.map((c: Cliente) => c.id === selectedClientId ? {
        ...c,
        tenantId: c.tenantId || activeTenantId,
        nombre: normalizedForm.nombre,
        identificacion: normalizedForm.identificacion,
        digitoVerificacion: computedDv,
        tipoIdentificacion: normalizedForm.tipoIdentificacion,
        tipoPersona: normalizedForm.tipoPersona,
        regimenTributario: normalizedForm.regimenTributario,
        responsabilidadFiscal: normalizedForm.responsabilidadFiscal,
        departamento: normalizedForm.departamento,
        municipioDane: normalizedForm.municipioDane,
        direccion: normalizedForm.direccion,
        telefono: normalizedForm.telefono,
        email: normalizedForm.email,
        ciudad: normalizedForm.ciudad,
        tipoPrecio: normalizedForm.tipoPrecio,
        encargadoCompras: normalizedForm.encargadoCompras,
        cupoCredito: normalizedForm.cupoCredito,
        isGranContribuyente,
        isAutoretenedor,
      } : c));
      setClienteForm(normalizedForm);
      setBaselineForm(normalizedForm);
      Swal.fire({ icon: 'success', title: 'Cliente actualizado', text: 'Los datos del cliente han sido guardados.', timer: 1500, showConfirmButton: false });
    } else {
      const nuevo: Cliente = {
        id: generateId('c'),
        tenantId: activeTenantId,
        nombre: normalizedForm.nombre,
        identificacion: normalizedForm.identificacion,
        digitoVerificacion: computedDv,
        tipoIdentificacion: normalizedForm.tipoIdentificacion,
        tipoPersona: normalizedForm.tipoPersona,
        regimenTributario: normalizedForm.regimenTributario,
        responsabilidadFiscal: normalizedForm.responsabilidadFiscal,
        departamento: normalizedForm.departamento,
        municipioDane: normalizedForm.municipioDane,
        direccion: normalizedForm.direccion,
        telefono: normalizedForm.telefono,
        email: normalizedForm.email,
        ciudad: normalizedForm.ciudad,
        tipoPrecio: normalizedForm.tipoPrecio,
        encargadoCompras: normalizedForm.encargadoCompras,
        cupoCredito: normalizedForm.cupoCredito,
        isGranContribuyente,
        isAutoretenedor,
        activo: true
      };
      setClientes((prev: Cliente[]) => [...prev, nuevo]);
      setSelectedClientId(nuevo.id);
      setClienteForm(normalizedForm);
      setBaselineForm(normalizedForm);
      Swal.fire({ icon: 'success', title: 'Cliente creado', text: 'El nuevo cliente ha sido registrado con éxito.', timer: 1500, showConfirmButton: false });
    }
  }, [validationResult, clienteForm, computedDv, selectedClientId, clientes, setClientes, activeTenantId]);

  const handleSaveCliente = (e: React.FormEvent) => {
    e.preventDefault();
    saveCliente();
  };

  const handleCancelChanges = useCallback(() => {
    setClienteForm(baselineForm);
  }, [baselineForm]);

  const applySelectCliente = useCallback((c: Cliente) => {
    setSelectedClientId(c.id);
    const nextForm = clienteToFormState(c);
    setClienteForm(nextForm);
    setBaselineForm(nextForm);
  }, []);

  const applyStartNewCliente = useCallback(() => {
    setSelectedClientId(null);
    setClienteForm(EMPTY_CLIENTE_FORM);
    setBaselineForm(EMPTY_CLIENTE_FORM);
  }, []);

  const selectCliente = useCallback((c: Cliente) => {
    if (c.id === selectedClientId) return;
    if (isDirty) {
      setPendingNavigation({ type: 'select', cliente: c });
      return;
    }
    applySelectCliente(c);
  }, [selectedClientId, isDirty, applySelectCliente]);

  const startNewCliente = useCallback(() => {
    if (isDirty) {
      setPendingNavigation({ type: 'new' });
      return;
    }
    applyStartNewCliente();
  }, [isDirty, applyStartNewCliente]);

  const handleConfirmDiscardChanges = useCallback(() => {
    const nextNav = pendingNavigation;
    setPendingNavigation(null);
    if (!nextNav) return;
    if (nextNav.type === 'select') {
      applySelectCliente(nextNav.cliente);
    } else {
      applyStartNewCliente();
    }
  }, [pendingNavigation, applySelectCliente, applyStartNewCliente]);

  const handleKeepEditing = useCallback(() => {
    setPendingNavigation(null);
  }, []);

  useEffect(() => {
    setIsClientActionsMenuOpen(false);
  }, [selectedClientId]);

  useEffect(() => {
    if (!isClientActionsMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(event.target as Node)) {
        setIsClientActionsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isClientActionsMenuOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingDeactivateClient) {
          e.preventDefault();
          setPendingDeactivateClient(null);
          return;
        }
        if (pendingNavigation) {
          e.preventDefault();
          setPendingNavigation(null);
          return;
        }
        if (isClientActionsMenuOpen) {
          e.preventDefault();
          setIsClientActionsMenuOpen(false);
          return;
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (canSave) {
          saveCliente();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canSave, saveCliente, pendingNavigation, pendingDeactivateClient, isClientActionsMenuOpen]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const handleApplyAutofill = (data: ParsedClientData) => {
    setClienteForm(prev => ({
      ...prev,
      nombre: data.nombre ? toTitleCase(data.nombre) : prev.nombre,
      identificacion: data.identificacion || prev.identificacion,
      tipoIdentificacion: data.tipoIdentificacion || prev.tipoIdentificacion,
      tipoPersona: data.tipoPersona || prev.tipoPersona,
      direccion: data.direccion ? toTitleCase(data.direccion) : prev.direccion,
      telefono: data.telefono || prev.telefono,
      email: data.email || prev.email,
      ciudad: data.ciudad ? toTitleCase(data.ciudad) : prev.ciudad,
      encargadoCompras: data.encargadoCompras ? toTitleCase(data.encargadoCompras) : prev.encargadoCompras,
    }));
  };

  const handleToggleCliente = useCallback((id: string) => {
    const res = toggleClienteActivo(id, userRole, authRole);
    if (!res.allowed) {
      Swal.fire({
        icon: 'error',
        title: 'Acceso Denegado (403)',
        text: res.error || 'No tienes permisos para activar o desactivar clientes.',
      });
    }
  }, [toggleClienteActivo, userRole, authRole]);

  const handleRequestToggleCliente = useCallback((cliente: Cliente) => {
    setIsClientActionsMenuOpen(false);
    if (cliente.activo) {
      setPendingDeactivateClient(cliente);
      return;
    }
    handleToggleCliente(cliente.id);
  }, [handleToggleCliente]);

  const handleConfirmDeactivateCliente = useCallback(() => {
    if (!pendingDeactivateClient) return;
    const targetId = pendingDeactivateClient.id;
    setPendingDeactivateClient(null);
    handleToggleCliente(targetId);
  }, [pendingDeactivateClient, handleToggleCliente]);

  const indexedClientes = useMemo(
    () =>
      clientes.map((c) => ({
        cliente: c,
        nombreLower: (c.nombre || '').toLowerCase(),
        identificacionLower: String(c.identificacion || '').toLowerCase(),
      })),
    [clientes]
  );

  const filteredClientes = useMemo(() => {
    const term = debouncedSearch.toLowerCase().trim();
    const result: Cliente[] = [];
    for (const entry of indexedClientes) {
      const { cliente, nombreLower, identificacionLower } = entry;
      if (statusFilter === 'ACTIVOS' && !cliente.activo) continue;
      if (statusFilter === 'INACTIVOS' && cliente.activo) continue;

      if (carteraFilter === 'CON_DEUDA') {
        const deuda = deudasMap[cliente.id] || 0;
        if (deuda <= 0) continue;
      } else if (carteraFilter === 'SIN_DEUDA') {
        const deuda = deudasMap[cliente.id] || 0;
        if (deuda > 0) continue;
      }

      if (priceListFilter !== 'TODOS') {
        if ((cliente.tipoPrecio || 'POS') !== priceListFilter) continue;
      }

      if (personTypeFilter !== 'TODOS') {
        const tipoCalculado = cliente.tipoPersona || (cliente.tipoIdentificacion === 'NIT' ? 'JURIDICA' : 'NATURAL');
        if (tipoCalculado !== personTypeFilter) continue;
      }

      if (term && !nombreLower.includes(term) && !identificacionLower.includes(term)) continue;
      result.push(cliente);
    }
    return result;
  }, [indexedClientes, debouncedSearch, statusFilter, carteraFilter, priceListFilter, personTypeFilter, deudasMap]);

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
    statusFilter !== 'TODOS' ||
    carteraFilter !== 'TODOS' ||
    priceListFilter !== 'TODOS' ||
    personTypeFilter !== 'TODOS'
  );

  const handleClearFilters = useCallback(() => {
    setSearchTerm('');
    setDebouncedSearch('');
    setStatusFilter('TODOS');
    setCarteraFilter('TODOS');
    setPriceListFilter('TODOS');
    setPersonTypeFilter('TODOS');
  }, []);

  useEffect(() => {
    const handleArrowNavigation = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      if (
        pendingNavigation ||
        pendingDeactivateClient ||
        isClientActionsMenuOpen ||
        isAutofillOpen ||
        isBulkUploadOpen ||
        filteredClientes.length === 0
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable ||
          target.closest('[data-testid="virtual-client-list"]')
        ) {
          return;
        }
      }

      e.preventDefault();
      const currentIndex = selectedClientId
        ? filteredClientes.findIndex((c) => c.id === selectedClientId)
        : -1;
      const nextIndex =
        e.key === 'ArrowDown'
          ? currentIndex < 0
            ? 0
            : Math.min(filteredClientes.length - 1, currentIndex + 1)
          : currentIndex < 0
          ? 0
          : Math.max(0, currentIndex - 1);

      const nextClient = filteredClientes[nextIndex];
      if (nextClient) {
        selectCliente(nextClient);
      }
    };

    window.addEventListener('keydown', handleArrowNavigation);
    return () => window.removeEventListener('keydown', handleArrowNavigation);
  }, [
    filteredClientes,
    selectedClientId,
    selectCliente,
    pendingNavigation,
    pendingDeactivateClient,
    isClientActionsMenuOpen,
    isAutofillOpen,
    isBulkUploadOpen,
  ]);

  const selectedClienteObj = useMemo(
    () => clientes.find(c => c.id === selectedClientId),
    [clientes, selectedClientId]
  );
  const selectedClienteVentas = useMemo(
    () => ventas.filter(v => v.clienteId === selectedClientId).sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()),
    [ventas, selectedClientId]
  );
  const selectedClienteCartera = useMemo(
    () => cartera.filter(inv => inv.clienteId === selectedClientId).sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()),
    [cartera, selectedClientId]
  );

  const selectedClienteDeuda = selectedClientId ? getClienteDeuda(selectedClientId) : 0;
  const cupoDisponible = Math.max(0, (clienteForm.cupoCredito || 0) - selectedClienteDeuda);
  const ultimaCompraFecha = selectedClienteVentas[0]?.fecha || null;

  return (
    <div
      data-testid="clients-master-detail-canvas"
      className="pos-container bg-[var(--color-canvas)] p-3 sm:p-6 max-w-[1600px] mx-auto w-full overflow-hidden"
    >
      
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h2 className="text-2xl font-extrabold text-primary flex items-center gap-2">
            <Users size={28} color="var(--primary-color)" /> Directorio de Clientes
          </h2>
          <p className="text-sm text-secondary mt-1">
            Administración de clientes, listas de precios, cupos de crédito y facturación.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canImportClients && (
            <Button 
              data-testid="btn-importar-clientes-csv"
              variant="secondary" 
              onClick={() => setIsBulkUploadOpen(true)} 
              icon={<UploadCloud size={18} color="#0EA5E9" />}
              style={{ borderColor: '#0EA5E9', color: '#0EA5E9' }}
            >
              Importar CSV/Excel
            </Button>
          )}
          <Button variant="primary" onClick={startNewCliente} icon={<PlusCircle size={18} />}>
            Nuevo Cliente
          </Button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-4 lg:gap-6 items-stretch lg:items-start w-full min-w-0">
        
        <div className="w-full lg:w-[350px] lg:shrink-0 flex flex-col gap-3 min-w-0">
          <div data-testid="client-search-wrapper" className="w-full min-w-0">
            <Input
              leftIcon={<Search size={18} className="text-secondary" />}
              placeholder="Buscar cliente..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="bg-[var(--surface-dark)] border-[var(--border-color)] py-0 px-3"
              fullWidth
            />
          </div>

          <div
            data-testid="clients-counter"
            className="flex items-center justify-between text-xs font-medium text-secondary px-1"
          >
            <span>
              Mostrando <strong className="text-primary font-bold tabular-nums">{filteredClientes.length}</strong> de{' '}
              <strong className="tabular-nums">{clientes.length}</strong> clientes
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                data-testid="btn-clear-filters"
                onClick={handleClearFilters}
                className="text-[11px] text-sky-400 hover:text-sky-300 hover:underline flex items-center gap-1 transition-colors"
                title="Restablecer todos los filtros"
              >
                Limpiar
              </button>
            )}
          </div>

          <div
            data-testid="clients-filters-grid"
            className="grid grid-cols-2 gap-2"
          >
            <div className="flex flex-col gap-1 min-w-0">
              <label htmlFor="filter-client-status" className="text-[11px] font-semibold text-secondary truncate">
                Estado
              </label>
              <select
                id="filter-client-status"
                data-testid="select-filter-status"
                className="w-full text-xs py-1.5 px-2 rounded-lg bg-[var(--surface-dark)] border border-[var(--border-strong)] text-primary focus:outline-none focus:ring-1 focus:ring-primary transition-colors cursor-pointer"
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as any)}
              >
                <option value="TODOS">Todos los Estados</option>
                <option value="ACTIVOS">Solo Activos</option>
                <option value="INACTIVOS">Solo Inactivos</option>
              </select>
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <label htmlFor="filter-client-cartera" className="text-[11px] font-semibold text-secondary truncate">
                Cartera
              </label>
              <select
                id="filter-client-cartera"
                data-testid="select-filter-cartera"
                className="w-full text-xs py-1.5 px-2 rounded-lg bg-[var(--surface-dark)] border border-[var(--border-strong)] text-primary focus:outline-none focus:ring-1 focus:ring-primary transition-colors cursor-pointer"
                value={carteraFilter}
                onChange={e => setCarteraFilter(e.target.value as any)}
              >
                <option value="TODOS">Todas las Carteras</option>
                <option value="CON_DEUDA">Con Deuda (Mora)</option>
                <option value="SIN_DEUDA">Sin Deuda (Al Día)</option>
              </select>
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <label htmlFor="filter-client-price" className="text-[11px] font-semibold text-secondary truncate">
                Tarifa / Lista
              </label>
              <select
                id="filter-client-price"
                data-testid="select-filter-price"
                className="w-full text-xs py-1.5 px-2 rounded-lg bg-[var(--surface-dark)] border border-[var(--border-strong)] text-primary focus:outline-none focus:ring-1 focus:ring-primary transition-colors cursor-pointer"
                value={priceListFilter}
                onChange={e => setPriceListFilter(e.target.value as any)}
              >
                <option value="TODOS">Todas las Tarifas</option>
                <option value="POS">Tarifa POS</option>
                <option value="RESTAURANTE">HORECA / Rest.</option>
                <option value="MAYORISTA">Tarifa Mayorista</option>
              </select>
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <label htmlFor="filter-client-person-type" className="text-[11px] font-semibold text-secondary truncate">
                Tipo Persona
              </label>
              <select
                id="filter-client-person-type"
                data-testid="select-filter-person-type"
                className="w-full text-xs py-1.5 px-2 rounded-lg bg-[var(--surface-dark)] border border-[var(--border-strong)] text-primary focus:outline-none focus:ring-1 focus:ring-primary transition-colors cursor-pointer"
                value={personTypeFilter}
                onChange={e => setPersonTypeFilter(e.target.value as any)}
              >
                <option value="TODOS">Todos los Tipos</option>
                <option value="NATURAL">Persona Natural</option>
                <option value="JURIDICA">Persona Jurídica</option>
              </select>
            </div>
          </div>

          <VirtualClientList
            clients={filteredClientes}
            selectedClientId={selectedClientId}
            onSelectClient={selectCliente}
            getClienteDeuda={getClienteDeuda}
            resetScrollKey={`${debouncedSearch}|${statusFilter}|${carteraFilter}|${priceListFilter}|${personTypeFilter}`}
          />
        </div>

        <div className="flex-1 flex flex-col gap-6 min-w-0 w-full">
          
          <Card
            glass
            data-testid="client-detail-panel"
            style={{
              padding: '20px 24px 16px',
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
              <h3 data-testid="client-profile-header" className="text-lg font-extrabold text-primary flex items-center gap-2">
                <Users size={20} color="var(--primary-color)" /> 
                {selectedClientId && selectedClienteObj ? `Perfil del Cliente — ${selectedClienteObj.nombre}` : 'Registrar Nuevo Cliente'}
              </h3>
              <div style={{ display: 'flex', gap: '8px' }}>
                <Button
                  data-testid="btn-import-rut-pdf"
                  variant="secondary"
                  onClick={() => setIsAutofillOpen(true)}
                  icon={<FileText size={16} className="text-sky-600" />}
                >
                  Importar datos desde RUT (PDF)
                </Button>
                {canToggleClientStatus && selectedClientId && selectedClienteObj && (
                  <div ref={actionsMenuRef} className="relative">
                    <button
                      type="button"
                      data-testid="btn-client-actions-menu"
                      aria-label="Más acciones del cliente"
                      aria-haspopup="menu"
                      aria-expanded={isClientActionsMenuOpen}
                      title="Más acciones"
                      onClick={() => setIsClientActionsMenuOpen((prev) => !prev)}
                      className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--color-surface-elevated)] text-primary hover:border-[#0EA5E9] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                    >
                      <MoreHorizontal size={18} />
                    </button>
                    {isClientActionsMenuOpen && (
                      <div
                        role="menu"
                        data-testid="client-actions-menu-popover"
                        className="absolute right-0 mt-2 w-56 rounded-lg border border-[var(--border-strong)] bg-[var(--color-surface)] shadow-2xl z-40 py-1.5"
                      >
                        <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-secondary border-b border-[var(--border-strong)]/60">
                          Zona de peligro
                        </div>
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="btn-toggle-cliente-activo"
                          onClick={() => handleRequestToggleCliente(selectedClienteObj)}
                          className={`w-full min-h-[44px] px-3 py-2 text-left text-sm font-semibold flex items-center gap-2 transition-colors ${
                            selectedClienteObj.activo
                              ? 'text-rose-400 hover:bg-rose-500/15'
                              : 'text-emerald-400 hover:bg-emerald-500/15'
                          }`}
                        >
                          {selectedClienteObj.activo ? (
                            <>
                              <UserX size={16} className="shrink-0" />
                              <span>Desactivar Cliente</span>
                            </>
                          ) : (
                            <>
                              <UserCheck size={16} className="shrink-0" />
                              <span>Activar Cliente</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Indicadores Rápidos de Cabecera (TASK-066-54) */}
            <div
              data-testid="client-kpi-header"
              className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-4"
            >
              <div className="px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--color-surface-elevated)]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-secondary block">Cupo Disponible</span>
                <span
                  data-testid="client-kpi-cupo-disponible"
                  className="text-base font-extrabold text-emerald-500 tabular-nums"
                >
                  $ {cupoDisponible.toLocaleString('es-CO')}
                </span>
              </div>
              <div className="px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--color-surface-elevated)]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-secondary block">Cartera Vencida</span>
                <span
                  data-testid="client-kpi-cartera-vencida"
                  className={`text-base font-extrabold tabular-nums ${selectedClienteDeuda > 0 ? 'text-rose-500' : 'text-primary'}`}
                >
                  $ {selectedClienteDeuda.toLocaleString('es-CO')}
                </span>
              </div>
              <div className="px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--color-surface-elevated)]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-secondary block">Última Compra</span>
                <span
                  data-testid="client-kpi-ultima-compra"
                  className="text-base font-extrabold text-primary tabular-nums"
                >
                  {ultimaCompraFecha ? new Date(ultimaCompraFecha).toLocaleDateString('es-CO') : 'Sin compras'}
                </span>
              </div>
            </div>

            {/* Barra de 3 Pestañas de Ficha de Cliente (TASK-066-54) */}
            <div
              role="tablist"
              aria-label="Secciones de la ficha de cliente"
              data-testid="client-profile-tabs"
              className="flex flex-wrap gap-1.5 border-b border-[var(--border-strong)] pb-2.5 mb-4"
            >
              <button
                type="button"
                role="tab"
                data-testid="tab-client-fiscal"
                aria-selected={activeTab === 'fiscal'}
                onClick={() => setActiveTab('fiscal')}
                className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === 'fiscal'
                    ? 'bg-[#0EA5E9] text-white shadow-sm'
                    : 'bg-[var(--color-surface-elevated)] text-secondary hover:text-primary border border-[var(--border-strong)]'
                }`}
              >
                Datos Fiscales (DIAN)
              </button>
              <button
                type="button"
                role="tab"
                data-testid="tab-client-comercial"
                aria-selected={activeTab === 'comercial'}
                onClick={() => setActiveTab('comercial')}
                className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === 'comercial'
                    ? 'bg-[#0EA5E9] text-white shadow-sm'
                    : 'bg-[var(--color-surface-elevated)] text-secondary hover:text-primary border border-[var(--border-strong)]'
                }`}
              >
                Condiciones Comerciales & Cupo
              </button>
              <button
                type="button"
                role="tab"
                data-testid="tab-client-historial"
                aria-selected={activeTab === 'historial'}
                onClick={() => setActiveTab('historial')}
                className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === 'historial'
                    ? 'bg-[#0EA5E9] text-white shadow-sm'
                    : 'bg-[var(--color-surface-elevated)] text-secondary hover:text-primary border border-[var(--border-strong)]'
                }`}
              >
                Historial de Facturas y Cartera
              </button>
            </div>

            <form
              data-testid="client-detail-form"
              onSubmit={handleSaveCliente}
              className="flex flex-col gap-5 overflow-y-auto pr-1"
              style={{ maxHeight: 'calc(100vh - 340px)', minHeight: '260px' }}
            >
              <div
                role="tabpanel"
                data-testid="tabpanel-client-fiscal"
                className={activeTab === 'fiscal' ? 'flex flex-col gap-5' : 'hidden'}
              >
              
              <div
                data-testid="section-panel-basica"
                style={{
                  padding: '16px',
                  backgroundColor: 'var(--color-surface-elevated)',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                }}
              >
                <h4 data-testid="section-header-basica" className="text-sm font-bold mb-3 text-primary border-b border-[var(--border-strong)] pb-2">Información Básica</h4>
                <div
                  data-testid="section-grid-basica"
                  className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3"
                >
                  <div
                    data-testid="field-client-nombre-wrapper"
                    className="form-group col-span-full mb-0"
                    style={{ marginBottom: 0, gridColumn: '1 / -1' }}
                  >
                    <label className="form-label">Nombre o Razón Social *</label>
                    <input
                      data-testid="input-client-nombre"
                      type="text"
                      className="form-control w-full"
                      placeholder="Ej: Restaurante del Mar"
                      title={clienteForm.nombre || undefined}
                      value={clienteForm.nombre}
                      onChange={e => setClienteForm({ ...clienteForm, nombre: e.target.value })}
                    />
                    {showValidationErrors && validationResult.errors.nombre && (
                      <p data-testid="error-client-nombre" role="alert" className="text-xs font-semibold text-rose-500 mt-1">
                        {validationResult.errors.nombre}
                      </p>
                    )}
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Tipo Identificación *</label>
                    <select data-testid="select-client-tipo-id" className="form-control" value={clienteForm.tipoIdentificacion} onChange={e => setClienteForm({ ...clienteForm, tipoIdentificacion: e.target.value as any })}>
                      <option value="NIT">NIT</option>
                      <option value="CC">Cédula</option>
                      <option value="CE">Cédula Extranjería</option>
                    </select>
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <label className="form-label" style={{ marginBottom: 0 }}>Número Identificación *</label>
                      {clienteForm.tipoIdentificacion === 'NIT' && computedDv !== '' && (
                        <span
                          data-testid="badge-client-dv"
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            color: 'var(--success-color)',
                            backgroundColor: 'rgba(16, 185, 129, 0.14)',
                            padding: '1px 6px',
                            borderRadius: '4px',
                            border: '1px solid rgba(16, 185, 129, 0.4)',
                          }}
                        >
                          DV: {computedDv}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Ej: 900123456"
                      value={clienteForm.identificacion}
                      onChange={e => {
                        const val = e.target.value;
                        const persona = determinarTipoPersonaPorNit(val);
                        setClienteForm({ ...clienteForm, identificacion: val, tipoPersona: persona });
                      }}
                    />
                    {showValidationErrors && validationResult.errors.identificacion && (
                      <p data-testid="error-client-identificacion" role="alert" className="text-xs font-semibold text-rose-500 mt-1">
                        {validationResult.errors.identificacion}
                      </p>
                    )}
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Dígito de Verificación (DV)</label>
                    <input
                      data-testid="input-client-dv"
                      type="text"
                      className="form-control opacity-80 cursor-not-allowed font-mono font-bold text-center"
                      readOnly
                      aria-readonly="true"
                      value={computedDv}
                      placeholder={clienteForm.tipoIdentificacion === 'NIT' ? 'Auto' : 'N/A'}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Tipo de Persona *</label>
                    <select
                      data-testid="select-client-tipo-persona"
                      className="form-control"
                      value={clienteForm.tipoPersona}
                      onChange={e => setClienteForm({ ...clienteForm, tipoPersona: e.target.value as 'NATURAL' | 'JURIDICA' })}
                    >
                      <option value="JURIDICA">Persona Jurídica</option>
                      <option value="NATURAL">Persona Natural</option>
                    </select>
                  </div>
                </div>
              </div>

              <div
                data-testid="section-panel-fiscal-dian"
                style={{
                  padding: '16px',
                  backgroundColor: 'var(--color-surface-elevated)',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                }}
              >
                <h4 data-testid="section-header-fiscal-dian" className="text-sm font-bold mb-3 text-primary border-b border-[var(--border-strong)] pb-2">Información Fiscal (DIAN)</h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Régimen Tributario *</label>
                    <select
                      data-testid="select-client-regimen"
                      className="form-control"
                      value={clienteForm.regimenTributario}
                      onChange={e => setClienteForm({ ...clienteForm, regimenTributario: e.target.value as RegimenTributarioDian })}
                    >
                      {DIAN_REGIMENES_TRIBUTARIOS.map(reg => (
                        <option key={reg.code} value={reg.code}>{reg.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Responsabilidad Fiscal *</label>
                    <select
                      data-testid="select-client-responsabilidad-fiscal"
                      className="form-control"
                      value={clienteForm.responsabilidadFiscal}
                      onChange={e => setClienteForm({ ...clienteForm, responsabilidadFiscal: e.target.value })}
                    >
                      {DIAN_RESPONSABILIDADES_FISCALES.map(resp => (
                        <option key={resp.code} value={resp.code}>{resp.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div
                data-testid="section-panel-contacto"
                style={{
                  padding: '16px',
                  backgroundColor: 'var(--color-surface-elevated)',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                }}
              >
                <h4 data-testid="section-header-contacto" className="text-sm font-bold mb-3 text-primary border-b border-[var(--border-strong)] pb-2">Contacto y Ubicación</h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Celular / Teléfono</label>
                    <input
                      data-testid="input-client-telefono"
                      type="tel"
                      className="form-control tabular-nums"
                      placeholder="+57 300 000 0000"
                      value={clienteForm.telefono}
                      onChange={e => setClienteForm({ ...clienteForm, telefono: e.target.value })}
                      onBlur={() => {
                        if (clienteForm.telefono.trim()) {
                          setClienteForm(prev => ({ ...prev, telefono: formatColombianPhone(prev.telefono) }));
                        }
                      }}
                    />
                    {showValidationErrors && validationResult.errors.telefono && (
                      <p data-testid="error-client-telefono" className="text-[11px] font-semibold text-rose-500 mt-1">
                        {validationResult.errors.telefono}
                      </p>
                    )}
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Correo Electrónico</label>
                    <input type="email" className="form-control" placeholder="compras@cliente.com" value={clienteForm.email} onChange={e => setClienteForm({ ...clienteForm, email: e.target.value })} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Dirección</label>
                    <input
                      data-testid="input-client-direccion"
                      type="text"
                      className="form-control"
                      placeholder="Ej. Cra 27 # 34-12, Bucaramanga"
                      value={clienteForm.direccion}
                      onChange={e => setClienteForm({ ...clienteForm, direccion: e.target.value })}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Departamento (DANE)</label>
                    <select
                      data-testid="select-client-departamento"
                      className="form-control"
                      value={clienteForm.departamento}
                      onChange={e => {
                        const nextDepto = e.target.value;
                        const deptMunicipios = getMunicipiosPorDepartamento(nextDepto);
                        const firstMuni = deptMunicipios[0];
                        setClienteForm({
                          ...clienteForm,
                          departamento: nextDepto,
                          municipioDane: firstMuni ? firstMuni.codigoDane : '',
                          ciudad: firstMuni ? firstMuni.municipio : clienteForm.ciudad,
                        });
                      }}
                    >
                      {DANE_DEPARTAMENTOS.map(depto => (
                        <option key={depto} value={depto}>{depto}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Municipio (DANE)</label>
                    <select
                      data-testid="select-client-municipio-dane"
                      className="form-control"
                      value={clienteForm.municipioDane}
                      onChange={e => {
                        const nextCode = e.target.value;
                        const matched = findMunicipioDaneByCode(nextCode);
                        setClienteForm({
                          ...clienteForm,
                          municipioDane: nextCode,
                          departamento: matched ? matched.departamento : clienteForm.departamento,
                          ciudad: matched ? matched.municipio : clienteForm.ciudad,
                        });
                      }}
                    >
                      {availableMunicipios.map(muni => (
                        <option key={muni.codigoDane} value={muni.codigoDane}>
                          {muni.codigoDane} - {muni.municipio}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Ciudad</label>
                    <input data-testid="input-client-ciudad" type="text" className="form-control" value={clienteForm.ciudad} onChange={e => setClienteForm({ ...clienteForm, ciudad: e.target.value })} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Encargado de Compras</label>
                    <input type="text" className="form-control" placeholder="Nombre del contacto" value={clienteForm.encargadoCompras} onChange={e => setClienteForm({ ...clienteForm, encargadoCompras: e.target.value })} />
                  </div>
                </div>
              </div>
              </div>

              <div
                role="tabpanel"
                data-testid="tabpanel-client-comercial"
                className={activeTab === 'comercial' ? 'flex flex-col gap-5' : 'hidden'}
              >
              <div
                data-testid="section-panel-credito"
                style={{
                  padding: '16px',
                  backgroundColor: 'var(--color-surface-elevated)',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                }}
              >
                <h4 data-testid="section-header-credito" className="text-sm font-bold mb-3 text-primary border-b border-[var(--border-strong)] pb-2">Crédito y Facturación</h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Tipo Precio POS *</label>
                    <select className="form-control" value={clienteForm.tipoPrecio} onChange={e => setClienteForm({ ...clienteForm, tipoPrecio: e.target.value as any })}>
                      <option value="POS">POS (Público)</option>
                      <option value="RESTAURANTE">Restaurante</option>
                      <option value="MAYORISTA">Mayorista</option>
                    </select>
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Cupo Crédito ($) *</label>
                    <input
                      data-testid="input-client-cupo-credito"
                      type="text"
                      inputMode="numeric"
                      className="form-control tabular-nums"
                      placeholder="$ 0"
                      value={clienteForm.cupoCredito > 0 ? `$ ${clienteForm.cupoCredito.toLocaleString('es-CO')}` : ''}
                      onChange={e => {
                        const rawDigits = e.target.value.replace(/\D/g, '');
                        setClienteForm({ ...clienteForm, cupoCredito: rawDigits ? parseInt(rawDigits, 10) : 0 });
                      }}
                    />
                  </div>
                </div>
              </div>
              </div>

              <div
                data-testid="client-form-sticky-footer"
                className={activeTab === 'historial' ? 'hidden' : 'sticky bottom-0 z-20 -mx-1 px-3 py-3 mt-1 border-t border-[var(--border-strong)] bg-[var(--color-surface)] backdrop-blur-md flex flex-wrap items-center justify-between gap-3 rounded-b-lg shadow-[0_-4px_14px_rgba(0,0,0,0.12)]'}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {isDirty ? (
                    <span
                      data-testid="client-form-dirty-badge"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-[var(--surface-dark)] text-primary border border-amber-500/60"
                    >
                      <AlertTriangle size={13} className="text-amber-500 shrink-0" />
                      Cambios sin guardar
                    </span>
                  ) : (
                    <span className="text-xs text-secondary">Sin cambios pendientes</span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="secondary"
                    data-testid="btn-cancel-client-changes"
                    onClick={handleCancelChanges}
                    disabled={!isDirty}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    data-testid="btn-save-client-changes"
                    icon={<Save size={16} />}
                    disabled={!canSave}
                  >
                    <span className="inline-flex items-center gap-2">
                      <span>{selectedClientId ? 'Guardar Cambios' : 'Registrar Cliente'}</span>
                      <kbd className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-white/15 border border-white/25">⌘S</kbd>
                    </span>
                  </Button>
                </div>
              </div>
            </form>
          </Card>

          <div
            role="tabpanel"
            data-testid="tabpanel-client-historial"
            className={activeTab === 'historial' ? 'mt-4' : 'hidden'}
          >
          {selectedClientId ? (
            <div className="flex flex-col lg:flex-row gap-4 lg:gap-6 min-w-0">
              
              {/* HISTORIAL DE VENTAS */}
              <Card
                glass
                data-testid="client-history-sales-panel"
                style={{
                  padding: '24px',
                  flex: 1,
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                <h3 className="text-base font-extrabold text-primary mb-4 flex items-center gap-2">
                  <FileText size={18} color="#0EA5E9" /> Historial de Compras (POS)
                </h3>
                {selectedClienteVentas.length === 0 ? (
                  <p className="text-secondary text-sm text-center py-4">No hay ventas registradas.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '300px', overflowY: 'auto' }}>
                    {selectedClienteVentas.map((v: any) => (
                      <div key={v.id} className="p-3 border border-[var(--border-strong)] rounded-md bg-[var(--surface-dark)] text-primary">
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                          <span className="font-bold text-sm text-primary">{v.id}</span>
                          <span className="text-xs text-secondary">{new Date(v.fecha).toLocaleDateString()}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span className="text-xs font-semibold text-secondary">{v.items.length} productos</span>
                          <span className="text-sm font-extrabold text-primary">${v.total.toLocaleString()}</span>
                        </div>
                        <div style={{ marginTop: '8px', display: 'flex', gap: '6px' }}>
                          <span className="text-[10px] px-1.5 py-0.5 bg-[var(--primary-light)] text-primary border border-[var(--border-strong)] rounded font-semibold">{v.metodoPago}</span>
                          <span className="text-[10px] px-1.5 py-0.5 bg-[var(--primary-light)] text-primary border border-[var(--border-strong)] rounded font-semibold">Vendedor: {v.actor}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              {/* HISTORIAL DE CARTERA */}
              <Card
                glass
                data-testid="client-history-ar-panel"
                style={{
                  padding: '24px',
                  flex: 1,
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                <h3 className="text-base font-extrabold text-primary mb-4 flex items-center gap-2">
                  <Wallet size={18} color="#EF4444" /> Estado de Cuenta (Cartera)
                </h3>
                {selectedClienteCartera.length === 0 ? (
                  <p className="text-secondary text-sm text-center py-4">No hay facturas a crédito pendientes.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '300px', overflowY: 'auto' }}>
                    {selectedClienteCartera.map(inv => (
                      <div key={inv.id} className={`p-3 border rounded-md bg-[var(--surface-dark)] text-primary ${inv.saldo === 0 ? 'border-emerald-500/40' : 'border-rose-500/40'}`}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                          <span className="font-bold text-sm text-primary">{inv.id}</span>
                          <span className="text-xs text-secondary">{new Date(inv.fecha).toLocaleDateString()}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                          <span className="text-xs text-secondary">Total Venta:</span>
                          <span className="text-sm font-semibold text-primary">${inv.total.toLocaleString()}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '12px', fontWeight: 700, color: inv.saldo > 0 ? 'var(--error-color)' : 'var(--success-color)' }}>Saldo Pendiente:</span>
                          <span style={{ fontSize: '14px', fontWeight: 800, color: inv.saldo > 0 ? 'var(--error-color)' : 'var(--success-color)' }}>${inv.saldo.toLocaleString()}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

            </div>
          ) : (
            <div className="p-6 rounded-lg border border-dashed border-[var(--border-strong)] text-center text-sm text-secondary">
              Selecciona o registra un cliente para consultar su historial de facturas y cartera.
            </div>
          )}
          </div>

        </div>

      </div>

      {/* MODAL DE AUTOCOMPLETAR INTELIGENTE (COSTO 0, 0ms, PRIVADO) */}
      <SmartAutofillModal
        isOpen={isAutofillOpen}
        onClose={() => setIsAutofillOpen(false)}
        onApply={handleApplyAutofill}
      />

      <BulkUploadModal 
        isOpen={isBulkUploadOpen && canImportClients}
        onClose={() => setIsBulkUploadOpen(false)}
        type="clientes"
      />

      {pendingNavigation && (() => {
        const modalContent = (
          <div
            data-testid="unsaved-changes-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="unsaved-changes-title"
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          >
            <div className="w-full max-w-md rounded-xl border border-[var(--border-strong)] bg-[var(--color-surface)] text-primary shadow-2xl p-6 flex flex-col gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-500 shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div className="min-w-0">
                  <h4 id="unsaved-changes-title" className="text-base font-extrabold text-primary">
                    Cambios sin guardar
                  </h4>
                  <p className="text-sm text-secondary mt-1">
                    Tienes modificaciones pendientes en la ficha actual. Si cambias de registro ahora, se perderán los datos no guardados.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--border-strong)]">
                <Button
                  type="button"
                  variant="secondary"
                  data-testid="btn-keep-editing"
                  onClick={handleKeepEditing}
                >
                  Seguir editando
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  data-testid="btn-discard-unsaved-changes"
                  onClick={handleConfirmDiscardChanges}
                >
                  Descartar cambios
                </Button>
              </div>
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
      })()}

      {pendingDeactivateClient && (() => {
        const deudaPendiente = getClienteDeuda(pendingDeactivateClient.id);
        const facturasAbiertasCount = cartera.filter(
          (inv) => inv.clienteId === pendingDeactivateClient.id && inv.saldo > 0
        ).length;
        const tieneCarteraOActivas = deudaPendiente > 0 || facturasAbiertasCount > 0;

        const deactivateModalContent = (
          <div
            data-testid="client-deactivate-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="client-deactivate-title"
            className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          >
            <div className="w-full max-w-md rounded-xl border border-[var(--border-strong)] bg-[var(--color-surface)] text-primary shadow-2xl p-6 flex flex-col gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-400 shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div className="min-w-0">
                  <h4 id="client-deactivate-title" className="text-base font-extrabold text-primary">
                    Confirmar desactivación de cliente
                  </h4>
                  <p className="text-sm text-secondary mt-1">
                    Vas a desactivar a{' '}
                    <strong className="text-primary">{pendingDeactivateClient.nombre}</strong> (
                    {pendingDeactivateClient.tipoIdentificacion}{' '}
                    {pendingDeactivateClient.identificacion}). El cliente dejará de estar
                    disponible para nuevas ventas POS.
                  </p>
                </div>
              </div>

              {tieneCarteraOActivas ? (
                <div
                  data-testid="client-deactivate-warning"
                  className="rounded-lg p-3 bg-rose-500/15 border border-rose-500/40 text-sm text-primary flex flex-col gap-1"
                >
                  <span className="font-bold text-rose-300">
                    Advertencia: el cliente tiene obligaciones activas
                  </span>
                  <span className="tabular-nums">
                    Cartera pendiente: <strong>{formatCOP(deudaPendiente)}</strong>
                  </span>
                  <span className="tabular-nums">
                    Facturas abiertas:{' '}
                    <strong>
                      {facturasAbiertasCount}{' '}
                      {facturasAbiertasCount === 1 ? 'factura activa' : 'facturas activas'}
                    </strong>
                  </span>
                </div>
              ) : (
                <div
                  data-testid="client-deactivate-status-clean"
                  className="rounded-lg p-3 bg-[var(--color-surface-elevated)] border border-[var(--border-strong)] text-xs text-secondary"
                >
                  Este cliente no registra saldo pendiente en cartera ni facturas abiertas. Su
                  historial comercial se conservará intacto.
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--border-strong)]">
                <Button
                  type="button"
                  variant="secondary"
                  data-testid="btn-cancel-deactivate-client"
                  className="min-h-[44px]"
                  onClick={() => setPendingDeactivateClient(null)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  data-testid="btn-confirm-deactivate-client"
                  className="min-h-[44px]"
                  onClick={handleConfirmDeactivateCliente}
                >
                  Confirmar desactivación
                </Button>
              </div>
            </div>
          </div>
        );

        return typeof document !== 'undefined'
          ? createPortal(deactivateModalContent, document.body)
          : deactivateModalContent;
      })()}
    </div>
  );
}
