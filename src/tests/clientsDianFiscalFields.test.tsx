// src/tests/clientsDianFiscalFields.test.tsx
// Test Suite TDD para TASK-066-44 / ERP-UX-044:
// Campos fiscales obligatorios DIAN: DV autocalculado módulo 11 no editable,
// Tipo de Persona, Régimen Tributario, Responsabilidad Fiscal y selector DANE en cascada.

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ClientsView from '../views/ClientsView';
import { useClientStore } from '../store/useClientStore';
import { useOrderStore } from '../store/useOrderStore';
import { useARStore } from '../store/useARStore';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { ClientMasterSchema } from '../schemas/clientMaster.schema';
import {
  calcularDigitoVerificacion,
  calcularDigitoVerificacionSeguro,
  DIAN_REGIMENES_TRIBUTARIOS,
  DIAN_RESPONSABILIDADES_FISCALES,
  DANE_DEPARTAMENTOS,
  getMunicipiosPorDepartamento,
  findMunicipioDaneByCityName,
  findMunicipioDaneByCode,
} from '../utils/dianValidator';
import type { Cliente } from '../types/erp.types';
import type { TenantData } from '../types/auth.types';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn().mockResolvedValue({ isConfirmed: true }),
    showLoading: vi.fn(),
    close: vi.fn(),
  },
}));

const TENANT_JOSASE: TenantData = {
  id: 'tenant-03',
  razonSocial: 'Ferretería & Eléctricos Josase S.A.S.',
  nit: '900.543.210-9',
  ciudad: 'Bucaramanga',
  telefono: '3157778899',
  activo: true,
  createdAt: '2026-01-01T00:00:00Z',
};

describe('TASK-066-44 / ERP-UX-044: Campos Fiscales Obligatorios DIAN y DANE', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({ userRole: 'admin', currentView: 'clientes' });
    useAuthStore.setState({
      status: 'authenticated',
      activeTenant: TENANT_JOSASE,
      currentUser: {
        id: 'usr-admin-01',
        email: 'admin@josase.com',
        nombre: 'Admin Josase',
        rol: 'admin',
        authProvider: 'email',
        tenantId: 'tenant-03',
      },
      error: null,
    });
    useClientStore.setState({ clientes: [] });
    useOrderStore.setState({ ventas: [] });
    useARStore.setState({ cartera: [] });
  });

  afterEach(() => {
    useClientStore.setState({ clientes: [] });
  });

  it('1. Módulo 11 DIAN y Catálogos DANE (dianValidator.ts): calcula DV seguro y provee catálogos fiscales y DANE', () => {
    expect(calcularDigitoVerificacion('900123456')).toBe(8);
    expect(calcularDigitoVerificacion('901555666')).toBe(5);
    expect(calcularDigitoVerificacion('800192837')).toBe(2);
    expect(calcularDigitoVerificacion('901246730')).toBe(3);
    expect(calcularDigitoVerificacion('860002964')).toBe(4);

    expect(calcularDigitoVerificacionSeguro('900.123.456')).toBe('8');
    expect(calcularDigitoVerificacionSeguro('860002964')).toBe('4');
    expect(calcularDigitoVerificacionSeguro('')).toBe('');
    expect(calcularDigitoVerificacionSeguro('abc')).toBe('');

    expect(DIAN_REGIMENES_TRIBUTARIOS.map((r) => r.code)).toEqual([
      'NO_RESPONSABLE_IVA',
      'RESPONSABLE_IVA',
      'REGIMEN_SIMPLE',
      'GRAN_CONTRIBUYENTE',
    ]);
    expect(DIAN_RESPONSABILIDADES_FISCALES.map((r) => r.code)).toEqual([
      'R-99-PN',
      'O-13',
      'O-15',
      'O-23',
      'O-47',
    ]);

    expect(DANE_DEPARTAMENTOS).toContain('Santander');
    expect(DANE_DEPARTAMENTOS).toContain('Bogotá D.C.');

    const santanderMunicipios = getMunicipiosPorDepartamento('Santander');
    expect(santanderMunicipios.some((m) => m.codigoDane === '68001' && m.municipio === 'Bucaramanga')).toBe(true);
    expect(findMunicipioDaneByCityName('Bucaramanga')?.codigoDane).toBe('68001');
    expect(findMunicipioDaneByCityName('bogota')?.codigoDane).toBe('11001');
    expect(findMunicipioDaneByCode('68276')?.municipio).toBe('Floridablanca');
  });

  it('2. Campo DV autocalculado y estrictamente no editable en ClientsView (NIT vs CC)', () => {
    render(<ClientsView />);

    const idInput = screen.getByPlaceholderText('Ej: 900123456') as HTMLInputElement;
    const dvInput = screen.getByTestId('input-client-dv') as HTMLInputElement;
    const tipoIdSelect = screen.getByTestId('select-client-tipo-id') as HTMLSelectElement;

    expect(dvInput.readOnly).toBe(true);
    expect(dvInput).toHaveAttribute('aria-readonly', 'true');

    fireEvent.change(idInput, { target: { value: '900123456' } });
    expect(dvInput.value).toBe('8');
    expect(screen.getByText(/DV: 8/i)).toBeInTheDocument();

    // Intentar modificar manualmente el campo DV no debe cambiar el valor calculado
    fireEvent.change(dvInput, { target: { value: '9' } });
    expect(dvInput.value).toBe('8');

    // Cambiar a Cédula -> DV deja de aplicar
    fireEvent.change(tipoIdSelect, { target: { value: 'CC' } });
    expect(dvInput.value).toBe('');
    expect(screen.queryByText(/DV: 8/i)).toBeNull();
  });

  it('3. Tipo de Persona (heurística + edición), Régimen Tributario y Responsabilidad Fiscal DIAN', () => {
    render(<ClientsView />);

    const idInput = screen.getByPlaceholderText('Ej: 900123456') as HTMLInputElement;
    const personaSelect = screen.getByTestId('select-client-tipo-persona') as HTMLSelectElement;
    const regimenSelect = screen.getByTestId('select-client-regimen') as HTMLSelectElement;
    const respSelect = screen.getByTestId('select-client-responsabilidad-fiscal') as HTMLSelectElement;

    // Heurística: 900123456 -> JURIDICA; 1098765432 -> NATURAL
    fireEvent.change(idInput, { target: { value: '900123456' } });
    expect(personaSelect.value).toBe('JURIDICA');

    fireEvent.change(idInput, { target: { value: '1098765432' } });
    expect(personaSelect.value).toBe('NATURAL');

    // Edición manual permitida
    fireEvent.change(personaSelect, { target: { value: 'JURIDICA' } });
    expect(personaSelect.value).toBe('JURIDICA');

    // Opciones DIAN presentes y seleccionables
    const regimenValues = Array.from(regimenSelect.options).map((o) => o.value);
    expect(regimenValues).toEqual(
      expect.arrayContaining(['RESPONSABLE_IVA', 'NO_RESPONSABLE_IVA', 'REGIMEN_SIMPLE', 'GRAN_CONTRIBUYENTE'])
    );
    fireEvent.change(regimenSelect, { target: { value: 'RESPONSABLE_IVA' } });
    expect(regimenSelect.value).toBe('RESPONSABLE_IVA');

    const respValues = Array.from(respSelect.options).map((o) => o.value);
    expect(respValues).toEqual(expect.arrayContaining(['R-99-PN', 'O-13', 'O-15', 'O-23', 'O-47']));
    fireEvent.change(respSelect, { target: { value: 'O-47' } });
    expect(respSelect.value).toBe('O-47');
  });

  it('4. Selector DANE en cascada (Departamento -> Municipio -> Ciudad) sin colisión de etiqueta Ciudad', () => {
    render(<ClientsView />);

    // Verificar que existe exactamente 1 coincidencia para /Ciudad/i (compatibilidad T1-44-5)
    expect(screen.getAllByText(/Ciudad/i)).toHaveLength(1);

    const deptoSelect = screen.getByTestId('select-client-departamento') as HTMLSelectElement;
    const muniSelect = screen.getByTestId('select-client-municipio-dane') as HTMLSelectElement;
    const ciudadInput = screen.getByTestId('input-client-ciudad') as HTMLInputElement;

    fireEvent.change(deptoSelect, { target: { value: 'Santander' } });
    expect(deptoSelect.value).toBe('Santander');

    const muniCodes = Array.from(muniSelect.options).map((o) => o.value);
    expect(muniCodes).toContain('68001');
    expect(muniCodes).toContain('68276');
    expect(muniSelect.value).toBe('68001');
    expect(ciudadInput.value).toBe('Bucaramanga');

    fireEvent.change(muniSelect, { target: { value: '68276' } });
    expect(muniSelect.value).toBe('68276');
    expect(ciudadInput.value).toBe('Floridablanca');
  });

  it('5. Persistencia completa DIAN/DANE en store y recarga limpia al seleccionar ficha existente', () => {
    render(<ClientsView />);

    fireEvent.change(screen.getByPlaceholderText('Ej: Restaurante del Mar'), {
      target: { value: 'Distribuidora Santander' },
    });
    fireEvent.change(screen.getByPlaceholderText('Ej: 900123456'), {
      target: { value: '900123456' },
    });
    fireEvent.change(screen.getByTestId('select-client-regimen'), {
      target: { value: 'RESPONSABLE_IVA' },
    });
    fireEvent.change(screen.getByTestId('select-client-responsabilidad-fiscal'), {
      target: { value: 'O-13' },
    });
    fireEvent.change(screen.getByTestId('select-client-departamento'), {
      target: { value: 'Santander' },
    });
    fireEvent.change(screen.getByTestId('select-client-municipio-dane'), {
      target: { value: '68001' },
    });

    const saveBtn = screen.getByTestId('btn-save-client-changes') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
    fireEvent.click(saveBtn);

    const savedClientes = useClientStore.getState().clientes;
    expect(savedClientes).toHaveLength(1);
    const saved = savedClientes[0];

    expect(saved.digitoVerificacion).toBe('8');
    expect(saved.tipoPersona).toBe('JURIDICA');
    expect(saved.regimenTributario).toBe('RESPONSABLE_IVA');
    expect(saved.responsabilidadFiscal).toBe('O-13');
    expect(saved.departamento).toBe('Santander');
    expect(saved.municipioDane).toBe('68001');
    expect(saved.ciudad).toBe('Bucaramanga');
    expect(saved.isGranContribuyente).toBe(true);
    expect(ClientMasterSchema.safeParse(saved).success).toBe(true);

    // Al volver a seleccionar un cliente existente con datos fiscales, no queda dirty
    const existingFiscalClient: Cliente = {
      ...saved,
      id: 'cli-fiscal-reload',
      nombre: 'Cliente Fiscal Cargado',
      identificacion: '901555666',
      digitoVerificacion: '5',
      regimenTributario: 'REGIMEN_SIMPLE',
      responsabilidadFiscal: 'O-47',
      departamento: 'Antioquia',
      municipioDane: '05001',
      ciudad: 'Medellín',
    };
    act(() => {
      useClientStore.setState({ clientes: [saved, existingFiscalClient] });
    });

    fireEvent.click(screen.getByTestId('client-card-cli-fiscal-reload'));

    expect((screen.getByTestId('input-client-dv') as HTMLInputElement).value).toBe('5');
    expect((screen.getByTestId('select-client-regimen') as HTMLSelectElement).value).toBe('REGIMEN_SIMPLE');
    expect((screen.getByTestId('select-client-responsabilidad-fiscal') as HTMLSelectElement).value).toBe('O-47');
    expect((screen.getByTestId('select-client-departamento') as HTMLSelectElement).value).toBe('Antioquia');
    expect((screen.getByTestId('select-client-municipio-dane') as HTMLSelectElement).value).toBe('05001');
    expect((screen.getByTestId('btn-save-client-changes') as HTMLButtonElement).disabled).toBe(true);
  });
});
