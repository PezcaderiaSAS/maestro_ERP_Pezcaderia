import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DockReceivingWizard, getYesterdayLocalDate } from '../views/purchases/components/DockReceivingWizard';
import { dockPurchasesReceivingService } from '../services/dockPurchasesReceivingService';
import { useSupplierStore } from '../store/useSupplierStore';
import { useEmployeeStore } from '../store/useEmployeeStore';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn().mockResolvedValue({ isConfirmed: true })
  }
}));

describe('TASK-067-42 (ERP-UX-094): Hard-Stop HACCP FRESCO > 4.0°C en Muelle', () => {
  beforeEach(() => {
    localStorage.clear();
    dockPurchasesReceivingService.limpiarEnMemoria();
    useEmployeeStore.setState({ empleados: [] });
    useSupplierStore.setState({
      proveedores: [
        {
          id: 'prov-haccp-1',
          nombre: 'Pesquera Bahía Solano S.A.S.',
          nit: '900111222-3',
          tipoIdentificacion: 'NIT',
          direccion: 'Muelle 2',
          telefono: '3101112233',
          email: 'bahia@pesca.co',
          ciudad: 'Buenaventura',
          plazoPagoDias: 15,
          activo: true
        }
      ]
    });
  });

  it('1. Bloquea procesarRecepcionMuelle en el servicio para FRESCO > 4.0°C sin anulación y registra auditoría con override', () => {
    const baseInput = {
      proveedorId: 'prov-haccp-1',
      proveedorNombre: 'Pesquera Bahía Solano S.A.S.',
      proveedorNit: '900111222-3',
      placaVehiculo: 'HAC-401',
      conductorNombre: 'Luis Mora',
      temperaturaCava: 4.1,
      fechaFaena: '2026-10-19',
      tipoConservacion: 'FRESCO' as const,
      formaPago: 'CREDITO' as const,
      diasCredito: 15,
      partidas: [
        {
          productoId: 'prod-corvina',
          productoNombre: 'Corvina Fresca',
          cantidadCanastillas: 2,
          pesoBrutoKg: 44.0,
          porcentajeHielo: 0,
          precioKgAcordado: 15000
        }
      ]
    };

    expect(() => dockPurchasesReceivingService.procesarRecepcionMuelle(baseInput)).toThrow(/HACCP|4\.0|Bloqueo/i);

    const res = dockPurchasesReceivingService.procesarRecepcionMuelle({
      ...baseInput,
      temperaturaCava: 15.0,
      supervisorOverrideCode: 'SUP-HACCP-2026',
      supervisorOverrideNombre: 'Supervisor Turno Muelle',
      supervisorOverrideMotivo: 'Descarga inmediata en cámara de choque 0°C'
    });

    expect(res.haccpAuditTrail).toMatchObject({
      estadoTermico: 'ALERTA_CRITICA',
      temperaturaCava: 15.0,
      tipoConservacion: 'FRESCO',
      overrideAplicado: true,
      supervisorOverrideCode: 'SUP-HACCP-2026',
      supervisorNombre: 'Supervisor Turno Muelle',
      motivo: 'Descarga inmediata en cámara de choque 0°C'
    });

    const historial = dockPurchasesReceivingService.obtenerHistorialRecepciones();
    expect(historial[0].haccpAuditTrail?.overrideAplicado).toBe(true);
  });

  it('2. Persiste rechazos térmicos sanitarios en dock_thermal_rejections', () => {
    const rechazo = dockPurchasesReceivingService.registrarRechazoTermico({
      proveedorId: 'prov-haccp-1',
      proveedorNombre: 'Pesquera Bahía Solano S.A.S.',
      proveedorNit: '900111222-3',
      placaVehiculo: 'HAC-999',
      conductorNombre: 'Pedro Ruiz',
      temperaturaCava: 15.0,
      tipoConservacion: 'FRESCO',
      motivo: 'Cadena de frío rota al arribo (15.0°C)'
    });

    expect(rechazo.id).toMatch(/^REJ-/);
    expect(rechazo.estadoTermico).toBe('ALERTA_CRITICA');
    const rechazos = dockPurchasesReceivingService.obtenerRechazosTermicos();
    expect(rechazos).toHaveLength(1);
    expect(rechazos[0].placaVehiculo).toBe('HAC-999');
  });

  it('3. Deshabilita avance (btn-step1-next y wizard-step-indicator-2) a 4.1°C y 15.0°C, permite a 4.0°C y habilita tras override válido', () => {
    render(React.createElement(DockReceivingWizard));

    fireEvent.change(screen.getByTestId('select-supplier'), { target: { value: 'prov-haccp-1' } });
    fireEvent.change(screen.getByTestId('input-vehicle-plate'), { target: { value: 'HAC-410' } });

    // 4.0°C -> permitido
    fireEvent.change(screen.getByTestId('input-cava-temp'), { target: { value: '4.0' } });
    expect((screen.getByTestId('btn-step1-next') as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByTestId('wizard-step-indicator-2') as HTMLButtonElement).disabled).toBe(false);

    // 4.1°C -> bloqueado y Stepper bloqueado
    fireEvent.change(screen.getByTestId('input-cava-temp'), { target: { value: '4.1' } });
    expect((screen.getByTestId('btn-step1-next') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('wizard-step-indicator-2') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('haccp-hard-stop-panel')).toBeDefined();

    // Intentar click directo en Stepper 2 no avanza
    fireEvent.click(screen.getByTestId('wizard-step-indicator-2'));
    expect(screen.getByTestId('step1-furgon-cadena-frio')).toBeDefined();
    expect(screen.queryByTestId('step2-bascula-canastillas')).toBeNull();

    // 15.0°C -> sigue bloqueado sin override
    fireEvent.change(screen.getByTestId('input-cava-temp'), { target: { value: '15.0' } });
    expect((screen.getByTestId('btn-step1-next') as HTMLButtonElement).disabled).toBe(true);

    // Aplicar anulación de supervisor con empleado configurado
    useEmployeeStore.setState({
      empleados: [
        {
          id: 'emp-sup-1',
          nombre: 'Ana Supervisora',
          identificacion: '1010',
          rolAcceso: 'ADMINISTRADOR',
          cargo: 'Supervisor Calidad',
          salarioBase: 3000000,
          fechaIngreso: '2025-01-01',
          tipoContrato: 'INDEFINIDO',
          estado: 'ACTIVO',
          prestamosActivos: 0,
          auxilioTransporte: 0,
          telefono: '300',
          email: 'ana@erp.co',
          riesgoARL: 'I',
          aplicaExoneracion: true,
          pinAcceso: '7788'
        }
      ]
    });

    fireEvent.click(screen.getByTestId('btn-haccp-open-override'));
    fireEvent.change(screen.getByTestId('input-haccp-override-code'), { target: { value: '1234' } });
    fireEvent.change(screen.getByTestId('input-haccp-override-motivo'), { target: { value: 'Inspección organoléptica aprobada' } });
    fireEvent.click(screen.getByTestId('btn-haccp-apply-override'));

    // PIN incorrecto mantiene bloqueo
    expect(screen.getByTestId('haccp-override-error')).toBeDefined();
    expect((screen.getByTestId('btn-step1-next') as HTMLButtonElement).disabled).toBe(true);

    // PIN correcto habilita avance
    fireEvent.change(screen.getByTestId('input-haccp-override-code'), { target: { value: '7788' } });
    fireEvent.click(screen.getByTestId('btn-haccp-apply-override'));
    expect((screen.getByTestId('btn-step1-next') as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByTestId('wizard-step-indicator-2') as HTMLButtonElement).disabled).toBe(false);
  });

  it('4. Permite registrar rechazo sanitario desde el panel Hard-Stop HACCP', () => {
    render(React.createElement(DockReceivingWizard));

    fireEvent.change(screen.getByTestId('select-supplier'), { target: { value: 'prov-haccp-1' } });
    fireEvent.change(screen.getByTestId('input-vehicle-plate'), { target: { value: 'REJ-550' } });
    fireEvent.change(screen.getByTestId('input-cava-temp'), { target: { value: '5.5' } });

    fireEvent.click(screen.getByTestId('btn-haccp-reject-truck'));

    const rechazos = dockPurchasesReceivingService.obtenerRechazosTermicos();
    expect(rechazos).toHaveLength(1);
    expect(rechazos[0].placaVehiculo).toBe('REJ-550');
    expect(rechazos[0].temperaturaCava).toBe(5.5);
  });

  it('5. TASK-067-41 (ERP-UX-093): Selector muestra Nombre_Proveedor (NIT) con title y autocompleta <input readOnly />', () => {
    render(React.createElement(DockReceivingWizard));

    const select = screen.getByTestId('select-supplier') as HTMLSelectElement;
    const razonInput = screen.getByTestId('input-supplier-razon-social') as HTMLInputElement;
    expect(razonInput.tagName).toBe('INPUT');
    expect(razonInput.readOnly).toBe(true);
    expect(razonInput.value).toBe('');

    const opt = Array.from(select.options).find((o) => o.value === 'prov-haccp-1');
    expect(opt?.textContent).toBe('Pesquera Bahía Solano S.A.S. (NIT: 900111222-3)');
    expect(opt?.getAttribute('title')).toBe('Pesquera Bahía Solano S.A.S. (NIT: 900111222-3)');

    fireEvent.change(select, { target: { value: 'prov-haccp-1' } });
    expect(select.getAttribute('title')).toBe('Pesquera Bahía Solano S.A.S. (NIT: 900111222-3)');
    expect(razonInput.value).toBe('Pesquera Bahía Solano S.A.S. (NIT: 900111222-3)');

    // Limpia al seleccionar opción vacía
    fireEvent.change(select, { target: { value: '' } });
    expect(razonInput.value).toBe('');
  });

  it('6. TASK-067-44 (ERP-UX-097): [+ Nuevo Proveedor] sin doble +, portalizado, con Tipo y autoselección síncrona preservando temperatura', () => {
    render(React.createElement(DockReceivingWizard));

    // Digitar placa y temperatura 2.5°C ANTES de crear proveedor
    const inputPlaca = screen.getByTestId('input-vehicle-plate') as HTMLInputElement;
    const inputTemp = screen.getByTestId('input-cava-temp') as HTMLInputElement;
    fireEvent.change(inputPlaca, { target: { value: 'BUE-777' } });
    fireEvent.change(inputTemp, { target: { value: '2.5' } });

    const btnOpen = screen.getByTestId('btn-open-quick-supplier');
    expect(btnOpen.textContent).toBe('Nuevo Proveedor');
    expect(btnOpen.textContent).not.toContain('+ Nuevo');

    fireEvent.click(btnOpen);

    // Portalizado en document.body
    const modal = document.body.querySelector('[data-testid="quick-supplier-modal"]');
    expect(modal).not.toBeNull();

    // Seleccionar Tipo = Barco
    const selectTipo = screen.getByTestId('select-supplier-type') as HTMLSelectElement;
    expect(Array.from(selectTipo.options).map((o) => o.value)).toEqual([
      'Cooperativa',
      'Barco',
      'Pescador',
      'Transportadora'
    ]);
    fireEvent.change(selectTipo, { target: { value: 'Barco' } });

    fireEvent.change(screen.getByPlaceholderText(/900\.123\.456-7/i), {
      target: { value: '800555999-1' }
    });
    fireEvent.change(screen.getByPlaceholderText(/Pesquera del Pacífico/i), {
      target: { value: 'Barco Mar Azul II' }
    });

    fireEvent.click(screen.getByRole('button', { name: /REGISTRAR Y SELECCIONAR PROVEEDOR/i }));

    // Modal cerrado y proveedor autoseleccionado de inmediato (sin stale closure)
    expect(screen.queryByTestId('quick-supplier-modal')).toBeNull();
    const selectSupplier = screen.getByTestId('select-supplier') as HTMLSelectElement;
    const razonInput = screen.getByTestId('input-supplier-razon-social') as HTMLInputElement;
    expect(selectSupplier.value).toMatch(/^prov-/);
    expect(razonInput.value).toBe('Barco Mar Azul II (NIT: 800555999-1)');

    // Temperatura y placa preservadas exactamente
    expect((screen.getByTestId('input-cava-temp') as HTMLInputElement).value).toBe('2.5');
    expect((screen.getByTestId('input-vehicle-plate') as HTMLInputElement).value).toBe('BUE-777');
  });

  it('7. TASK-067-43 (ERP-UX-095): Al avanzar al Paso 2 desmonta Paso 1 y hace scroll al top en window y <main>', () => {
    const windowScrollSpy = vi.fn();
    Object.defineProperty(window, 'scrollTo', {
      value: windowScrollSpy,
      writable: true,
      configurable: true
    });

    const mainEl = document.createElement('main');
    const mainScrollSpy = vi.fn();
    Object.defineProperty(mainEl, 'scrollTo', {
      value: mainScrollSpy,
      writable: true,
      configurable: true
    });
    mainEl.scrollTop = 420;
    document.body.appendChild(mainEl);

    try {
      render(React.createElement(DockReceivingWizard), { container: mainEl });

      fireEvent.change(screen.getByTestId('select-supplier'), { target: { value: 'prov-haccp-1' } });
      fireEvent.change(screen.getByTestId('input-vehicle-plate'), { target: { value: 'TRK-202' } });
      fireEvent.click(screen.getByTestId('btn-step1-next'));

      expect(screen.queryByTestId('step1-furgon-cadena-frio')).toBeNull();
      expect(screen.getByTestId('step2-bascula-canastillas')).toBeDefined();
      expect(windowScrollSpy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
      expect(mainScrollSpy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
      expect(mainEl.scrollTop).toBe(0);
    } finally {
      document.body.removeChild(mainEl);
    }
  });

  it('8. TASK-067-45 (ERP-UX-098): Stepper con círculos 1-2-3, barra conectora de progreso y contraste WCAG AA sobrio', () => {
    render(React.createElement(DockReceivingWizard));

    const step1 = screen.getByTestId('wizard-step-indicator-1');
    const step2 = screen.getByTestId('wizard-step-indicator-2');
    const step3 = screen.getByTestId('wizard-step-indicator-3');
    const progressBar = screen.getByTestId('wizard-stepper-progress-bar');

    // Barra conectora inicia en 0%
    expect(progressBar.style.width).toBe('0%');

    // Paso activo sobrio (no compite con bg-blue-600)
    expect(step1.className).toContain('bg-sky-50');
    expect(step1.className).toContain('border-sky-600');
    expect(step1.className).toContain('text-sky-900');
    expect(step1.className).not.toContain('bg-blue-600');

    // Pasos inactivos con contraste AA (text-slate-700, sin opacity-75)
    expect(step2.className).toContain('text-slate-700');
    expect(step3.className).toContain('text-slate-700');
    expect(step2.innerHTML).not.toContain('opacity-75');
    expect(step3.innerHTML).not.toContain('opacity-75');

    // Avanzar a Paso 2 actualiza progreso a 50%
    fireEvent.change(screen.getByTestId('select-supplier'), { target: { value: 'prov-haccp-1' } });
    fireEvent.change(screen.getByTestId('input-vehicle-plate'), { target: { value: 'AAA-123' } });
    fireEvent.click(screen.getByTestId('btn-step1-next'));

    expect(progressBar.style.width).toBe('50%');
  });

  it('9. TASK-067-48 (ERP-UX-099): <input type="date" /> de Fecha de Faena inicia por defecto en hoy - 1 día local', () => {
    vi.useFakeTimers();
    try {
      // 2026-03-01 23:30 hora local -> hoy-1 debe ser 2026-02-28 (sin desfase UTC)
      vi.setSystemTime(new Date(2026, 2, 1, 23, 30, 0));
      expect(getYesterdayLocalDate()).toBe('2026-02-28');

      render(React.createElement(DockReceivingWizard));
      const dateInput = screen.getByTestId('input-faena-date') as HTMLInputElement;
      expect(dateInput.type).toBe('date');
      expect(dateInput.value).toBe('2026-02-28');
    } finally {
      vi.useRealTimers();
    }
  });

  it('10. PROBE 1C: Bloquea procesarRecepcionMuelle en servicio si se envía PIN inválido cuando existen supervisores en useEmployeeStore', () => {
    useEmployeeStore.setState({
      empleados: [
        {
          id: 'emp-sup-1c',
          nombre: 'Ana Supervisora',
          identificacion: '1010',
          rolAcceso: 'ADMINISTRADOR',
          cargo: 'Supervisor Calidad',
          salarioBase: 3000000,
          fechaIngreso: '2025-01-01',
          tipoContrato: 'INDEFINIDO',
          estado: 'ACTIVO',
          prestamosActivos: 0,
          auxilioTransporte: 0,
          telefono: '300',
          email: 'ana@erp.co',
          riesgoARL: 'I',
          aplicaExoneracion: true,
          pinAcceso: '7788'
        }
      ]
    });

    const input = {
      proveedorId: 'prov-haccp-1',
      proveedorNombre: 'Pesquera Bahía Solano S.A.S.',
      proveedorNit: '900111222-3',
      placaVehiculo: 'HAC-1C1',
      conductorNombre: 'Luis Mora',
      temperaturaCava: 15.0,
      fechaFaena: '2026-10-19',
      tipoConservacion: 'FRESCO' as const,
      formaPago: 'CREDITO' as const,
      diasCredito: 15,
      supervisorOverrideCode: '9999',
      supervisorOverrideNombre: 'Falso',
      supervisorOverrideMotivo: 'Intento sin PIN real',
      partidas: [
        {
          productoId: 'prod-corvina',
          productoNombre: 'Corvina Fresca',
          cantidadCanastillas: 2,
          pesoBrutoKg: 44.0,
          porcentajeHielo: 0,
          precioKgAcordado: 15000
        }
      ]
    };

    expect(() => dockPurchasesReceivingService.procesarRecepcionMuelle(input)).toThrow(/Bloqueo Sanitario HACCP/i);

    const ok = dockPurchasesReceivingService.procesarRecepcionMuelle({
      ...input,
      supervisorOverrideCode: '7788',
      supervisorOverrideNombre: 'Ana Supervisora'
    });
    expect(ok.haccpAuditTrail?.overrideAplicado).toBe(true);
    expect(ok.haccpAuditTrail?.supervisorOverrideCode).toBe('7788');
  });

  it('11. PROBE 1G: Bloquea anulación HACCP tanto en UI como en servicio cuando useEmployeeStore solo tiene empleados no supervisores (VENDEDOR)', () => {
    useEmployeeStore.setState({
      empleados: [
        {
          id: 'emp-vend-1',
          nombre: 'Carlos Vendedor',
          identificacion: '2020',
          rolAcceso: 'VENDEDOR',
          cargo: 'Vendedor Mostrador',
          salarioBase: 1500000,
          fechaIngreso: '2025-01-01',
          tipoContrato: 'INDEFINIDO',
          estado: 'ACTIVO',
          prestamosActivos: 0,
          auxilioTransporte: 0,
          telefono: '301',
          email: 'carlos@erp.co',
          riesgoARL: 'I',
          aplicaExoneracion: true,
          pinAcceso: '1111'
        }
      ]
    });

    // Servicio debe rechazar código arbitrario cuando existen empleados sin supervisores configurados
    expect(() =>
      dockPurchasesReceivingService.procesarRecepcionMuelle({
        proveedorId: 'prov-haccp-1',
        proveedorNombre: 'Pesquera Bahía Solano S.A.S.',
        proveedorNit: '900111222-3',
        placaVehiculo: 'HAC-1G1',
        conductorNombre: 'Luis Mora',
        temperaturaCava: 15.0,
        fechaFaena: '2026-10-19',
        tipoConservacion: 'FRESCO',
        formaPago: 'CREDITO',
        diasCredito: 15,
        supervisorOverrideCode: '9999',
        supervisorOverrideMotivo: 'Intento sin supervisor',
        partidas: [
          {
            productoId: 'prod-corvina',
            productoNombre: 'Corvina Fresca',
            cantidadCanastillas: 2,
            pesoBrutoKg: 44.0,
            porcentajeHielo: 0,
            precioKgAcordado: 15000
          }
        ]
      })
    ).toThrow(/Bloqueo Sanitario HACCP/i);

    // UI también debe mantener bloqueo
    render(React.createElement(DockReceivingWizard));
    fireEvent.change(screen.getByTestId('input-cava-temp'), { target: { value: '15.0' } });
    fireEvent.click(screen.getByTestId('btn-haccp-open-override'));
    fireEvent.change(screen.getByTestId('input-haccp-override-code'), { target: { value: '9999' } });
    fireEvent.change(screen.getByTestId('input-haccp-override-motivo'), { target: { value: 'Intento sin rol supervisor' } });
    fireEvent.click(screen.getByTestId('btn-haccp-apply-override'));

    expect(screen.getByTestId('haccp-override-error')).toBeDefined();
    expect((screen.getByTestId('btn-step1-next') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('wizard-step-indicator-2') as HTMLButtonElement).disabled).toBe(true);
  });

  it('12. PROBE 1F: Cambiar tipoConservacion (CONGELADO -> FRESCO) limpia anulación HACCP previa y vuelve a bloquear', () => {
    useEmployeeStore.setState({
      empleados: [
        {
          id: 'emp-sup-1f',
          nombre: 'Ana Supervisora',
          identificacion: '1010',
          rolAcceso: 'ADMINISTRADOR',
          cargo: 'Supervisor Calidad',
          salarioBase: 3000000,
          fechaIngreso: '2025-01-01',
          tipoContrato: 'INDEFINIDO',
          estado: 'ACTIVO',
          prestamosActivos: 0,
          auxilioTransporte: 0,
          telefono: '300',
          email: 'ana@erp.co',
          riesgoARL: 'I',
          aplicaExoneracion: true,
          pinAcceso: '7788'
        }
      ]
    });

    render(React.createElement(DockReceivingWizard));
    fireEvent.click(screen.getByTestId('btn-type-congelado'));
    fireEvent.change(screen.getByTestId('input-cava-temp'), { target: { value: '5.0' } });
    expect((screen.getByTestId('btn-step1-next') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByTestId('btn-haccp-open-override'));
    fireEvent.change(screen.getByTestId('input-haccp-override-code'), { target: { value: '7788' } });
    fireEvent.change(screen.getByTestId('input-haccp-override-motivo'), { target: { value: 'Autorizado para congelado en tránsito' } });
    fireEvent.click(screen.getByTestId('btn-haccp-apply-override'));
    expect((screen.getByTestId('btn-step1-next') as HTMLButtonElement).disabled).toBe(false);

    // Cambiar a FRESCO debe invalidar la anulación previa
    fireEvent.click(screen.getByTestId('btn-type-fresco'));
    expect((screen.getByTestId('btn-step1-next') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('wizard-step-indicator-2') as HTMLButtonElement).disabled).toBe(true);
  });

  it('13. PROBE 1H: Borrar temperatura en input-cava-temp NO la convierte en 0°C y mantiene bloqueo con guía clara', () => {
    render(React.createElement(DockReceivingWizard));

    const tempInput = screen.getByTestId('input-cava-temp') as HTMLInputElement;
    fireEvent.change(tempInput, { target: { value: '15.0' } });
    expect((screen.getByTestId('btn-step1-next') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(tempInput, { target: { value: '' } });
    expect(tempInput.value).toBe('');
    expect((screen.getByTestId('btn-step1-next') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('wizard-step-indicator-2') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId('btn-haccp-open-override')).toBeNull();
    expect(screen.getAllByText(/Ingrese una temperatura válida para evaluar la cadena de frío/i).length).toBeGreaterThan(0);
    expect(screen.getByTestId('thermal-traffic-light-badge').textContent).toContain('--.-');
  });
});
