// src/tests/clientsValidationAndSanitizer.test.tsx
// Test Suite TDD para TASK-066-43 / ERP-UX-043:
// Validación estricta por esquema Zod (ClientMasterSchema), unicidad multi-tenant
// por (tenant_id, numero_identificacion_limpio) y saneamiento de registros corruptos.

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ClientsView from '../views/ClientsView';
import { useClientStore } from '../store/useClientStore';
import { useOrderStore } from '../store/useOrderStore';
import { useARStore } from '../store/useARStore';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import type { Cliente } from '../types/erp.types';
import type { TenantData } from '../types/auth.types';
import {
  ClientMasterSchema,
  validateClientIdentificationUniqueness,
  validateClientMasterRecord,
} from '../schemas/clientMaster.schema';
import {
  sanitizeSingleClient,
  sanitizeClientsBatch,
} from '../services/clientSanitizer';
import josaseClientsRaw from '../data/clientes_ferreteria_josase.json';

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

const BASE_CLIENT_DATA = {
  nombre: 'Ferretería Validada S.A.S.',
  identificacion: '900111222',
  tipoIdentificacion: 'NIT' as const,
  tipoPersona: 'JURIDICA' as const,
  direccion: 'Cra 27 # 34-12',
  telefono: '3001112233',
  email: 'contacto@validada.co',
  ciudad: 'Bucaramanga',
  tipoPrecio: 'POS' as const,
  encargadoCompras: 'Carlos Ruiz',
  cupoCredito: 1000000,
  tenantId: 'tenant-03',
};

describe('TASK-066-43 / ERP-UX-043: Zod Estricto, Unicidad Multi-Tenant y Saneamiento de Clientes', () => {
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
    useOrderStore.setState({ ventas: [] });
    useARStore.setState({ cartera: [] });
  });

  afterEach(() => {
    useClientStore.setState({ clientes: [] });
  });

  it('1. Esquema Zod (ClientMasterSchema): rechaza IDs < 5 dígitos, caracteres inválidos, celulares en NIT y texto literal null', () => {
    // Longitudes < 5 dígitos
    for (const shortId of ['4321', '9', '999']) {
      const res = ClientMasterSchema.safeParse({ ...BASE_CLIENT_DATA, identificacion: shortId, tipoIdentificacion: 'CC' });
      expect(res.success).toBe(false);
    }

    // Caracteres inválidos (*, letras puras o sufijos alfabéticos)
    for (const badFormat of ['88156625***6959789', 'oooooooooo', '90012345A']) {
      const res = ClientMasterSchema.safeParse({ ...BASE_CLIENT_DATA, identificacion: badFormat });
      expect(res.success).toBe(false);
    }

    // Celulares colombianos en campo NIT
    for (const mobile of ['3002385651', '3194360086']) {
      const res = ClientMasterSchema.safeParse({
        ...BASE_CLIENT_DATA,
        tipoIdentificacion: 'NIT',
        identificacion: mobile,
      });
      expect(res.success).toBe(false);
    }

    // Texto literal null / undefined / NaN en campos de texto
    const textFields = [
      'nombre',
      'identificacion',
      'direccion',
      'telefono',
      'email',
      'ciudad',
      'encargadoCompras',
    ] as const;

    for (const field of textFields) {
      for (const badText of ['null', 'NULL', 'ATSSAS SAS null', 'undefined', 'NaN']) {
        const payload = { ...BASE_CLIENT_DATA, [field]: badText };
        const res = ClientMasterSchema.safeParse(payload);
        expect(res.success).toBe(false);
      }
    }

    // NIT/CC/CE válidos (con puntos/guiones y falso positivo como "Anulado") deben pasar
    expect(
      ClientMasterSchema.safeParse({ ...BASE_CLIENT_DATA, identificacion: '890.210-718' }).success
    ).toBe(true);
    expect(
      ClientMasterSchema.safeParse({
        ...BASE_CLIENT_DATA,
        identificacion: '900123456',
        nombre: 'Materiales Anulado y Cía',
      }).success
    ).toBe(true);
  });

  it('2. Unicidad Multi-Tenant por (tenant_id, numero_identificacion_limpio): detecta duplicados con distinta puntuación', () => {
    const existing: Cliente[] = [
      {
        ...(BASE_CLIENT_DATA as Cliente),
        id: 'cli-exist-1',
        identificacion: '890.210-718',
        activo: true,
        tenantId: 'tenant-03',
      },
      {
        ...(BASE_CLIENT_DATA as Cliente),
        id: 'cli-exist-2',
        identificacion: '804010487-2',
        activo: true,
        tenantId: 'tenant-03',
      },
    ];

    // Mismo tenant + mismo número limpio (sin puntuación) -> duplicado
    const dup1 = validateClientIdentificationUniqueness({
      identificacion: '890210718',
      tenantId: 'tenant-03',
      existingClients: existing,
    });
    expect(dup1.unique).toBe(false);
    expect(dup1.duplicateClient?.id).toBe('cli-exist-1');

    const dup2 = validateClientIdentificationUniqueness({
      identificacion: '8040104872',
      tenantId: 'tenant-03',
      existingClients: existing,
    });
    expect(dup2.unique).toBe(false);
    expect(dup2.duplicateClient?.id).toBe('cli-exist-2');

    // Distinto tenantId permite el mismo NIT
    const otherTenant = validateClientIdentificationUniqueness({
      identificacion: '890210718',
      tenantId: 'tenant-01',
      existingClients: existing,
    });
    expect(otherTenant.unique).toBe(true);

    // Auto-edición del mismo cliente se permite
    const selfEdit = validateClientIdentificationUniqueness({
      identificacion: '890210718',
      tenantId: 'tenant-03',
      existingClients: existing,
      excludeClientId: 'cli-exist-1',
    });
    expect(selfEdit.unique).toBe(true);
  });

  it('3. Saneamiento unitario (sanitizeSingleClient) e inmutabilidad: repara null/* y cuarentena celulares e IDs irrecuperables', () => {
    const withNullName: Cliente = {
      ...(BASE_CLIENT_DATA as Cliente),
      id: 'cli-null',
      nombre: 'ATSSAS SAS null',
      identificacion: '900605534',
      activo: true,
    };
    const origSnapshot = { ...withNullName };
    const rNull = sanitizeSingleClient(withNullName);
    expect(withNullName).toEqual(origSnapshot); // inmutabilidad
    expect(rNull.repaired).toBe(true);
    expect(rNull.quarantined).toBe(false);
    expect(rNull.client.nombre).toBe('ATSSAS SAS');
    expect(rNull.issues).toContain('LITERAL_NULL_REMOVED');

    // Caso real con asteriscos: 88156625***6959789 -> recupera ID primario y teléfono
    const withAsterisks: Cliente = {
      ...(BASE_CLIENT_DATA as Cliente),
      id: 'cli-ast',
      nombre: 'ARNULFO GELVEZ SUAREZ',
      identificacion: '88156625***6959789',
      telefono: '',
      activo: true,
    };
    const rAst = sanitizeSingleClient(withAsterisks);
    expect(rAst.repaired).toBe(true);
    expect(rAst.quarantined).toBe(false);
    expect(rAst.client.identificacion).toBe('88156625');
    expect(rAst.client.telefono).toBe('6959789');
    expect(rAst.issues).toContain('INVALID_CHARS_STRIPPED');

    // Celular en campo NIT -> cuarentena y reubica a teléfono
    const mobileInNit: Cliente = {
      ...(BASE_CLIENT_DATA as Cliente),
      id: 'cli-mob',
      tipoIdentificacion: 'NIT',
      identificacion: '3002385651',
      telefono: '',
      activo: true,
    };
    const rMob = sanitizeSingleClient(mobileInNit);
    expect(rMob.quarantined).toBe(true);
    expect(rMob.client.telefono).toBe('3002385651');
    expect(rMob.client.activo).toBe(false);
    expect(rMob.issues).toContain('MOBILE_RECLASSIFIED_FROM_NIT');

    // IDs irrecuperables (< 5 dígitos o letras) -> cuarentena
    for (const bad of ['4321', 'oooooooooo']) {
      const rBad = sanitizeSingleClient({
        ...(BASE_CLIENT_DATA as Cliente),
        id: `cli-bad-${bad}`,
        identificacion: bad,
        activo: true,
      });
      expect(rBad.quarantined).toBe(true);
      expect(rBad.client.activo).toBe(false);
      expect(rBad.issues).toContain('SHORT_OR_UNRECOVERABLE_ID');
    }
  });

  it('4. Saneamiento por lote sobre dataset real Ferretería Josase (9.538 clientes): 100% cleanClients válidos y únicos', () => {
    const report = sanitizeClientsBatch(josaseClientsRaw as unknown as Cliente[], 'tenant-03');

    expect(report.totalScanned).toBe(9538);
    expect(report.repairedCount).toBeGreaterThanOrEqual(2);
    expect(report.quarantinedCount).toBeGreaterThanOrEqual(25);
    expect(report.deduplicatedCount).toBe(3);

    // Confirmar casos reales reparados y presentes en cleanClients
    const atssas = report.cleanClients.find((c) => c.id === 'cli-josase-900605534');
    expect(atssas?.nombre).toBe('ATSSAS SAS');

    const arnulfo = report.cleanClients.find((c) => c.id === 'cli-josase-88156625***6959789');
    expect(arnulfo?.identificacion).toBe('88156625');
    expect(arnulfo?.telefono).toBe('6959789');

    // Confirmar unicidad estricta por (tenantId, cleanId) y cumplimiento Zod del 100% de cleanClients
    const seenKeys = new Set<string>();
    for (const clean of report.cleanClients) {
      const key = `${clean.tenantId || 'tenant-03'}::${clean.identificacion}`;
      expect(seenKeys.has(key)).toBe(false);
      seenKeys.add(key);

      const parsed = ClientMasterSchema.safeParse(clean);
      expect(parsed.success).toBe(true);
    }
  });

  it('5. Integración UI (<ClientsView />): bloquea guardado y muestra error inline con NITs corruptos, cortos, celulares en NIT, duplicados y literal null', () => {
    useClientStore.setState({
      clientes: [
        {
          ...(BASE_CLIENT_DATA as Cliente),
          id: 'cli-ui-exist',
          nombre: 'Cliente Base Existente',
          identificacion: '900111222',
          tenantId: 'tenant-03',
          activo: true,
        },
      ],
    });

    render(<ClientsView />);

    const nombreInput = screen.getByPlaceholderText('Ej: Restaurante del Mar') as HTMLInputElement;
    const idInput = screen.getByPlaceholderText('Ej: 900123456') as HTMLInputElement;
    const saveBtn = screen.getByTestId('btn-save-client-changes') as HTMLButtonElement;

    // Caso A: NIT con asteriscos
    fireEvent.change(nombreInput, { target: { value: 'Cliente Prueba' } });
    fireEvent.change(idInput, { target: { value: '88156625***6959789' } });
    expect(screen.getByTestId('error-client-identificacion')).toHaveAttribute('role', 'alert');
    expect(saveBtn.disabled).toBe(true);

    // Caso B: Longitud < 5 dígitos
    fireEvent.change(idInput, { target: { value: '4321' } });
    expect(screen.getByTestId('error-client-identificacion')).toBeInTheDocument();
    expect(saveBtn.disabled).toBe(true);

    // Caso C: Celular en campo NIT
    fireEvent.change(idInput, { target: { value: '3002385651' } });
    expect(screen.getByTestId('error-client-identificacion')).toHaveTextContent(/celular/i);
    expect(saveBtn.disabled).toBe(true);

    // Caso D: Duplicado con puntos en el mismo tenant
    fireEvent.change(idInput, { target: { value: '900.111.222' } });
    expect(screen.getByTestId('error-client-identificacion')).toHaveTextContent(/existe|duplicad/i);
    expect(saveBtn.disabled).toBe(true);

    // Intentar forzar ⌘S o submit con formulario inválido -> no muta el store
    fireEvent.keyDown(window, { key: 's', metaKey: true });
    expect(useClientStore.getState().clientes).toHaveLength(1);

    // Caso E: Literal 'null' en nombre con NIT válido
    fireEvent.change(idInput, { target: { value: '900888777' } });
    fireEvent.change(nombreInput, { target: { value: 'Empresa null' } });
    expect(screen.getByTestId('error-client-nombre')).toHaveAttribute('role', 'alert');
    expect(saveBtn.disabled).toBe(true);
  });

  it('6. Integración UI (<ClientsView />): registro válido normaliza identificación limpia y persiste tenantId en store', () => {
    useClientStore.setState({ clientes: [] });

    render(<ClientsView />);

    const nombreInput = screen.getByPlaceholderText('Ej: Restaurante del Mar') as HTMLInputElement;
    const idInput = screen.getByPlaceholderText('Ej: 900123456') as HTMLInputElement;
    const saveBtn = screen.getByTestId('btn-save-client-changes') as HTMLButtonElement;

    fireEvent.change(nombreInput, { target: { value: 'Ferretería Limpia' } });
    fireEvent.change(idInput, { target: { value: '900.777.888' } });

    expect(screen.queryByTestId('error-client-nombre')).toBeNull();
    expect(screen.queryByTestId('error-client-identificacion')).toBeNull();
    expect(saveBtn.disabled).toBe(false);

    fireEvent.click(saveBtn);

    const savedClientes = useClientStore.getState().clientes;
    expect(savedClientes).toHaveLength(1);
    expect(savedClientes[0].nombre).toBe('Ferretería Limpia');
    expect(savedClientes[0].identificacion).toBe('900777888');
    expect(savedClientes[0].tenantId).toBe('tenant-03');
  });
});
