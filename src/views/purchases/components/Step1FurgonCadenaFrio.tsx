import React, { useState } from 'react';
import {
  Truck,
  Thermometer,
  Building2,
  Plus,
  ArrowRight,
  Snowflake,
  ShieldCheck,
  AlertOctagon,
  KeyRound,
  Ban,
  CheckCircle2
} from 'lucide-react';
import Swal from 'sweetalert2';
import { useSupplierStore } from '../../../store/useSupplierStore';
import { useEmployeeStore } from '../../../store/useEmployeeStore';
import { ThermalTrafficLightBadge } from './ThermalTrafficLightBadge';
import { QuickSupplierModal, ProveedorMuelle } from './QuickSupplierModal';
import {
  evaluarSemaforoTermico,
  validarCodigoOverrideHaccp,
  getActiveSupervisorPinsFromList,
  TipoConservacionMuelle
} from '../../../../packages/validation-schemas/src/dockPurchasesReceiving.schema';
import { dockPurchasesReceivingService } from '../../../services/dockPurchasesReceivingService';

export interface FurgonPaso1Data {
  proveedorId: string;
  proveedorNombre: string;
  proveedorNit: string;
  placaVehiculo: string;
  conductorNombre: string;
  temperaturaCava: number;
  tipoConservacion: TipoConservacionMuelle;
  fechaFaena: string;
  supervisorOverrideCode?: string;
  supervisorOverrideNombre?: string;
  supervisorOverrideMotivo?: string;
}

interface Props {
  data: FurgonPaso1Data;
  onChange: (data: Partial<FurgonPaso1Data>) => void;
  onNext: () => void;
}

export const Step1FurgonCadenaFrio: React.FC<Props> = ({ data, onChange, onNext }) => {
  const proveedores = useSupplierStore((s) => s.proveedores);
  const empleados = useEmployeeStore((s) => s.empleados);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showOverrideForm, setShowOverrideForm] = useState(false);
  const [overrideCodeInput, setOverrideCodeInput] = useState('');
  const [overrideMotivoInput, setOverrideMotivoInput] = useState('');
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [rejectionNotice, setRejectionNotice] = useState<string | null>(null);

  const hasEmployees = empleados.length > 0;
  const supervisors = getActiveSupervisorPinsFromList(empleados);
  const activeSupervisorPins = supervisors.map((s) => s.pin);
  const isTempValid = Number.isFinite(data.temperaturaCava);

  const semaforo = evaluarSemaforoTermico(
    data.temperaturaCava,
    data.tipoConservacion,
    data.supervisorOverrideCode,
    activeSupervisorPins,
    hasEmployees
  );

  const handleSupplierSelect = (id: string) => {
    if (!id) {
      onChange({
        proveedorId: '',
        proveedorNombre: '',
        proveedorNit: ''
      });
      return;
    }
    const prov = proveedores.find((p) => p.id === id);
    if (prov) {
      onChange({
        proveedorId: prov.id,
        proveedorNombre: prov.nombre,
        proveedorNit: prov.nit
      });
      setValidationError(null);
    }
  };

  const handleSupplierCreated = (newId: string, createdSupplier?: ProveedorMuelle) => {
    const prov =
      createdSupplier ??
      useSupplierStore.getState().proveedores.find((p) => p.id === newId);
    if (prov) {
      onChange({
        proveedorId: prov.id,
        proveedorNombre: prov.nombre,
        proveedorNit: prov.nit
      });
      setValidationError(null);
    }
  };

  const handleRejectTruck = () => {
    const registro = dockPurchasesReceivingService.registrarRechazoTermico({
      proveedorId: data.proveedorId || 'sin-proveedor',
      proveedorNombre: data.proveedorNombre || 'Proveedor no especificado',
      proveedorNit: data.proveedorNit || 'N/A',
      placaVehiculo: data.placaVehiculo.trim() || 'SIN-PLACA',
      conductorNombre: data.conductorNombre.trim() || 'N/A',
      temperaturaCava: data.temperaturaCava,
      tipoConservacion: data.tipoConservacion,
      motivo: `Rechazo sanitario HACCP en muelle (${data.temperaturaCava}°C para ${data.tipoConservacion})`
    });

    setRejectionNotice(`Rechazo sanitario ${registro.id} registrado a ${data.temperaturaCava}°C.`);
    setShowOverrideForm(false);

    Swal.fire({
      icon: 'error',
      title: 'Furgón Rechazado por Inocuidad HACCP',
      text: `Acta de rechazo ${registro.id} registrada (${data.temperaturaCava}°C).`,
      confirmButtonText: 'Entendido'
    });
  };

  const handleApplyOverride = () => {
    if (!validarCodigoOverrideHaccp(overrideCodeInput, activeSupervisorPins, hasEmployees)) {
      setOverrideError('Código de supervisor inválido o no autorizado (mínimo 4 caracteres, distinto de 0000).');
      return;
    }
    if (overrideMotivoInput.trim().length < 5) {
      setOverrideError('Debe ingresar una justificación técnica de al menos 5 caracteres.');
      return;
    }

    const matchedSup = supervisors.find((s) => s.pin === overrideCodeInput.trim());
    setOverrideError(null);
    setShowOverrideForm(false);
    setRejectionNotice(null);
    onChange({
      supervisorOverrideCode: overrideCodeInput.trim(),
      supervisorOverrideNombre: matchedSup?.nombre || 'Supervisor de Turno',
      supervisorOverrideMotivo: overrideMotivoInput.trim()
    });
  };

  const handleConservationTypeChange = (tipoConservacion: TipoConservacionMuelle) => {
    onChange({
      tipoConservacion,
      supervisorOverrideCode: undefined,
      supervisorOverrideNombre: undefined,
      supervisorOverrideMotivo: undefined
    });
    setOverrideError(null);
    setOverrideCodeInput('');
    setOverrideMotivoInput('');
    setShowOverrideForm(false);
    setRejectionNotice(null);
  };

  const handleContinue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!semaforo.permitido) {
      setValidationError(semaforo.mensaje);
      return;
    }
    if (!data.proveedorId || !data.proveedorNombre) {
      setValidationError('Por favor seleccione o cree un proveedor para continuar.');
      return;
    }
    if (!data.placaVehiculo.trim()) {
      setValidationError('La placa del vehículo furgón es obligatoria.');
      return;
    }
    setValidationError(null);
    onNext();
  };

  return (
    <form
      data-testid="step1-furgon-cadena-frio"
      onSubmit={handleContinue}
      className="space-y-6 max-w-4xl mx-auto"
    >
      {/* 1. SELECCIÓN DE PROVEEDOR */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-blue-50 text-blue-700 rounded-xl">
              <Building2 size={24} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Proveedor de Muelle / Pescador</h3>
              <p className="text-sm text-slate-500">Seleccione el barco, cooperativa o proveedor mayorista</p>
            </div>
          </div>

          <button
            type="button"
            data-testid="btn-open-quick-supplier"
            aria-label="Nuevo Proveedor"
            onClick={() => setIsModalOpen(true)}
            className="flex items-center justify-center gap-2 min-h-[48px] px-5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors shadow-xs active:scale-[0.98]"
          >
            <Plus size={20} />
            <span>Nuevo Proveedor</span>
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">
              Seleccionar Proveedor Registrado <span className="text-rose-500">*</span>
            </label>
            <select
              data-testid="select-supplier"
              value={data.proveedorId}
              title={
                data.proveedorNombre
                  ? `${data.proveedorNombre} (NIT: ${data.proveedorNit})`
                  : 'Seleccione un proveedor registrado'
              }
              onChange={(e) => handleSupplierSelect(e.target.value)}
              className="w-full min-h-[48px] px-4 text-base font-medium rounded-xl border border-slate-300 bg-slate-50/50 text-slate-900 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-hidden transition-all"
            >
              <option value="" title="Seleccionar proveedor">
                -- Seleccionar Proveedor --
              </option>
              {proveedores.map((p) => {
                const label = `${p.nombre} (NIT: ${p.nit})`;
                return (
                  <option key={p.id} value={p.id} title={label}>
                    {label}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label
              htmlFor="input-supplier-razon-social"
              className="block text-sm font-semibold text-slate-700 mb-2"
            >
              Razón Social / Identificación
            </label>
            <input
              id="input-supplier-razon-social"
              type="text"
              readOnly
              data-testid="input-supplier-razon-social"
              value={
                data.proveedorNombre
                  ? `${data.proveedorNombre} (NIT: ${data.proveedorNit})`
                  : ''
              }
              placeholder="Seleccione un proveedor arriba"
              title={
                data.proveedorNombre
                  ? `${data.proveedorNombre} (NIT: ${data.proveedorNit})`
                  : 'Seleccione un proveedor arriba'
              }
              className="w-full min-h-[48px] px-4 rounded-xl border border-slate-200 bg-slate-100 text-slate-800 font-semibold text-base placeholder:text-slate-500 placeholder:font-normal focus:outline-hidden cursor-default"
            />
          </div>
        </div>
      </div>

      {/* 2. DATOS DEL FURGÓN Y CONDUCTOR */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
          <div className="p-3 bg-amber-50 text-amber-700 rounded-xl">
            <Truck size={24} />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">Datos de Transporte y Furgón</h3>
            <p className="text-sm text-slate-500">Trazabilidad del vehículo de transporte terrestre o marítimo</p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">
              Placa de Vehículo / Embarcación <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type="text"
                data-testid="input-vehicle-plate"
                placeholder="EJ: TRK-892"
                value={data.placaVehiculo}
                onChange={(e) => {
                  onChange({ placaVehiculo: e.target.value.toUpperCase() });
                  setValidationError(null);
                }}
                className="w-full min-h-[48px] px-4 font-mono font-bold tracking-wider uppercase text-base rounded-xl border border-slate-300 bg-slate-50/50 text-slate-900 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-hidden transition-all"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">
              Nombre de Conductor / Transportista
            </label>
            <div className="relative">
              <input
                type="text"
                data-testid="input-driver-name"
                placeholder="Nombre completo"
                value={data.conductorNombre}
                onChange={(e) => onChange({ conductorNombre: e.target.value })}
                className="w-full min-h-[48px] px-4 text-base font-medium rounded-xl border border-slate-300 bg-slate-50/50 text-slate-900 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-hidden transition-all"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3. INSPECCIÓN SANITARIA Y CADENA DE FRÍO */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
          <div className="p-3 bg-emerald-50 text-emerald-700 rounded-xl">
            <ShieldCheck size={24} />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">Inspección Sanitaria y Cadena de Frío</h3>
            <p className="text-sm text-slate-500">Monitoreo térmico HACCP en el muelle de descarga</p>
          </div>
        </div>

        <div className="mt-5 space-y-6">
          {/* Tipo de conservación (Fresco vs Congelado) */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-3">
              Tipo de Conservación y Cadena de Frío
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                data-testid="btn-type-fresco"
                onClick={() => handleConservationTypeChange('FRESCO')}
                className={`min-h-[52px] px-4 rounded-xl border-2 font-bold text-sm flex items-center justify-center gap-3 transition-all ${
                  data.tipoConservacion === 'FRESCO'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-950 shadow-xs ring-2 ring-emerald-500/20'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Thermometer size={20} className={data.tipoConservacion === 'FRESCO' ? 'text-emerald-700' : 'text-slate-400'} />
                <span>Pescado Fresco en Hielo (0°C a 2°C)</span>
              </button>

              <button
                type="button"
                data-testid="btn-type-congelado"
                onClick={() => handleConservationTypeChange('CONGELADO')}
                className={`min-h-[52px] px-4 rounded-xl border-2 font-bold text-sm flex items-center justify-center gap-3 transition-all ${
                  data.tipoConservacion === 'CONGELADO'
                    ? 'border-blue-600 bg-blue-50 text-blue-950 shadow-xs ring-2 ring-blue-500/20'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Snowflake size={20} className={data.tipoConservacion === 'CONGELADO' ? 'text-blue-700' : 'text-slate-400'} />
                <span>Pescado Congelado (-18°C)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">
                Temperatura Medida en Cava (°C) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.1"
                  data-testid="input-cava-temp"
                  value={isTempValid ? data.temperaturaCava : ''}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const parsed = raw.trim() === '' ? Number.NaN : parseFloat(raw);
                    onChange({
                      temperaturaCava: Number.isFinite(parsed) ? parsed : Number.NaN,
                      supervisorOverrideCode: undefined,
                      supervisorOverrideNombre: undefined,
                      supervisorOverrideMotivo: undefined
                    });
                    setOverrideError(null);
                    setShowOverrideForm(false);
                    setRejectionNotice(null);
                  }}
                  className="w-full min-h-[48px] px-4 font-mono font-bold text-xl rounded-xl border border-slate-300 bg-slate-50/50 text-slate-900 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-hidden transition-all"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold">°C</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">Inserte termómetro punzón en el furgón refrigerado.</p>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">
                Fecha de Faena / Captura
              </label>
              <div className="relative">
                <input
                  type="date"
                  data-testid="input-faena-date"
                  value={data.fechaFaena}
                  onChange={(e) => onChange({ fechaFaena: e.target.value })}
                  className="w-full min-h-[48px] px-4 text-base font-medium rounded-xl border border-slate-300 bg-slate-50/50 text-slate-900 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-hidden transition-all"
                />
              </div>
              <p className="mt-1 text-xs text-slate-500">Base para calcular la caducidad FEFO (+8 días fresco, +180 congelado).</p>
            </div>
          </div>

          {/* Semáforo Térmico HACCP en Vivo */}
          <div className="space-y-3">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Evaluación Técnica de Cadena de Frío
            </label>
            <ThermalTrafficLightBadge
              temperatura={data.temperaturaCava}
              tipoProducto={data.tipoConservacion}
              supervisorOverrideCode={data.supervisorOverrideCode}
              validPins={activeSupervisorPins}
              requireConfiguredPins={hasEmployees}
            />

            {!isTempValid ? (
              <div
                data-testid="haccp-invalid-temp-guidance"
                className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-xs font-bold text-amber-950"
              >
                Ingrese una temperatura válida para evaluar la cadena de frío antes de continuar a báscula.
              </div>
            ) : semaforo.requiereOverride && (
              <div
                data-testid="haccp-hard-stop-panel"
                className={`rounded-2xl border-2 p-4 space-y-3 ${
                  semaforo.permitido
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-rose-50 border-rose-300 text-rose-950'
                }`}
              >
                {!semaforo.permitido ? (
                  <>
                    <div className="flex items-start gap-3">
                      <AlertOctagon size={22} className="text-rose-700 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-extrabold text-sm text-rose-900">
                          Bloqueo Obligatorio HACCP — Recepción Detenida
                        </p>
                        <p className="text-xs text-rose-800 mt-0.5">
                          No es posible avanzar a báscula mientras la temperatura exceda el límite sanitario.
                          Registre un rechazo sanitario o solicite anulación de supervisor.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <button
                        type="button"
                        data-testid="btn-haccp-reject-truck"
                        onClick={handleRejectTruck}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                      >
                        <Ban size={18} />
                        <span>Rechazar Furgón (Inocuidad)</span>
                      </button>

                      <button
                        type="button"
                        data-testid="btn-haccp-open-override"
                        onClick={() => {
                          setShowOverrideForm((prev) => !prev);
                          setOverrideError(null);
                        }}
                        className="min-h-[44px] px-4 py-2 rounded-xl border-2 border-rose-400 bg-white hover:bg-rose-100 text-rose-900 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                      >
                        <KeyRound size={18} />
                        <span>Anulación de Supervisor</span>
                      </button>
                    </div>

                    {rejectionNotice && (
                      <p data-testid="haccp-rejection-notice" className="text-xs font-bold text-rose-900 bg-white/80 px-3 py-2 rounded-lg border border-rose-200">
                        {rejectionNotice}
                      </p>
                    )}

                    {showOverrideForm && (
                      <div className="p-3.5 rounded-xl bg-white border border-rose-200 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              PIN / Código de Supervisor *
                            </label>
                            <input
                              type="password"
                              data-testid="input-haccp-override-code"
                              placeholder="PIN o token supervisor"
                              value={overrideCodeInput}
                              onChange={(e) => setOverrideCodeInput(e.target.value)}
                              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono font-bold text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Motivo Técnico de Anulación *
                            </label>
                            <input
                              type="text"
                              data-testid="input-haccp-override-motivo"
                              placeholder="Ej. Descarga directa a túnel de frío"
                              value={overrideMotivoInput}
                              onChange={(e) => setOverrideMotivoInput(e.target.value)}
                              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm text-slate-900"
                            />
                          </div>
                        </div>

                        {overrideError && (
                          <p data-testid="haccp-override-error" className="text-xs font-bold text-rose-700">
                            {overrideError}
                          </p>
                        )}

                        <button
                          type="button"
                          data-testid="btn-haccp-apply-override"
                          onClick={handleApplyOverride}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm"
                        >
                          Autorizar Anulación HACCP
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex items-center gap-2.5 text-sm font-bold text-amber-950">
                    <CheckCircle2 size={20} className="text-amber-700 shrink-0" />
                    <span>
                      Anulación HACCP autorizada por {data.supervisorOverrideNombre || 'Supervisor'}: {data.supervisorOverrideMotivo}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Error de validación si existe */}
      {validationError && (
        <div
          data-testid="step1-validation-error"
          className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold flex items-center gap-2"
        >
          <span className="inline-block w-2 h-2 rounded-full bg-rose-600"></span>
          {validationError}
        </div>
      )}

      {/* 4. BOTÓN GIGANTE DE AVANCE >= 56px */}
      <div className="pt-2">
        <button
          type="submit"
          data-testid="btn-step1-next"
          disabled={!semaforo.permitido}
          className="w-full h-14 min-h-[56px] px-8 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed disabled:shadow-none text-white font-extrabold text-lg rounded-2xl shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-3 active:scale-[0.99]"
        >
          <span>CONTINUAR A BÁSCULA DE MUELLE</span>
          <ArrowRight size={24} />
        </button>
      </div>

      {/* Modal de Registro Rápido de Proveedor */}
      <QuickSupplierModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSupplierCreated={handleSupplierCreated}
      />
    </form>
  );
};
