import { Cliente, Product } from '../types/erp.types';
import { generateId } from '../lib/utils';
import {
  validateClientMasterRecord,
  sanitizeAddressDefault,
} from '../schemas/clientMaster.schema';
import {
  calcularDigitoVerificacionSeguro,
  determinarTipoPersonaPorNit,
} from '../utils/dianValidator';

export interface BulkRowValidationError {
  rowNumber: number;
  field: string;
  message: string;
  rawValue?: string;
}

export interface BulkUploadResult<T> {
  success: boolean;
  imported: T[];
  errors: string[];
  missingColumns?: string[];
  rowErrors?: BulkRowValidationError[];
  totalRows?: number;
}

export interface ParseClientesOptions {
  headers?: string[];
  existingClients?: Cliente[];
  tenantId?: string;
}

function normalizeHeaderName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const NAME_HEADER_ALIASES = new Set(['nombre', 'razonsocial', 'nombrerazonsocial', 'cliente']);
const ID_HEADER_ALIASES = new Set(['identificacion', 'nit', 'documento', 'numeroidentificacion', 'cedula']);

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function pickRowValue(row: Record<string, any>, candidateKeys: string[]): any {
  for (const key of candidateKeys) {
    if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') {
      return row[key];
    }
  }
  const normalizedMap = new Map<string, any>();
  for (const [k, v] of Object.entries(row)) {
    normalizedMap.set(normalizeHeaderName(k), v);
  }
  for (const key of candidateKeys) {
    const val = normalizedMap.get(normalizeHeaderName(key));
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return undefined;
}

export class BulkUploadService {
  /**
   * Parsea un texto CSV (delimitado por ',' o ';') preservando números de fila reales.
   */
  static parseCsvText(csvText: string): { headers: string[]; rows: Array<Record<string, any>> } {
    const cleanText = csvText.replace(/^\uFEFF/, '');
    const rawLines = cleanText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (rawLines.length === 0) {
      return { headers: [], rows: [] };
    }

    const headerLine = rawLines[0];
    const commaCount = (headerLine.match(/,/g) || []).length;
    const semiCount = (headerLine.match(/;/g) || []).length;
    const delimiter = semiCount > commaCount ? ';' : ',';

    const headers = splitCsvLine(headerLine, delimiter).filter(Boolean);
    const rows: Array<Record<string, any>> = [];

    for (let i = 1; i < rawLines.length; i += 1) {
      const values = splitCsvLine(rawLines[i], delimiter);
      const rowData: Record<string, any> = { __rowNumber: i + 1 };
      let hasAnyValue = false;

      headers.forEach((header, idx) => {
        const val = values[idx] ?? '';
        if (val !== '') hasAnyValue = true;
        rowData[header] = val;
      });

      if (hasAnyValue) {
        rows.push(rowData);
      }
    }

    return { headers, rows };
  }

  /**
   * Procesa un archivo Excel/CSV de clientes validando columnas y cada fila con ClientMasterSchema.
   */
  static parseClientesExcel(
    rows: any[],
    options: ParseClientesOptions = {}
  ): BulkUploadResult<Cliente> {
    const imported: Cliente[] = [];
    const errors: string[] = [];
    const rowErrors: BulkRowValidationError[] = [];
    const missingColumns: string[] = [];

    const headerSource =
      options.headers && options.headers.length > 0
        ? options.headers
        : Array.isArray(rows) && rows.length > 0
        ? Object.keys(rows[0]).filter((k) => k !== '__rowNumber')
        : [];

    if (headerSource.length === 0 && (!Array.isArray(rows) || rows.length === 0)) {
      errors.push('El archivo está vacío o no tiene un formato válido.');
      return { success: false, imported: [], errors, missingColumns, rowErrors, totalRows: 0 };
    }

    const normalizedHeaders = new Set(headerSource.map(normalizeHeaderName));
    const hasNameColumn = [...NAME_HEADER_ALIASES].some((alias) => normalizedHeaders.has(alias));
    const hasIdColumn = [...ID_HEADER_ALIASES].some((alias) => normalizedHeaders.has(alias));

    if (!hasNameColumn) missingColumns.push('Nombre / Razón Social');
    if (!hasIdColumn) missingColumns.push('Identificación / NIT');

    if (missingColumns.length > 0) {
      errors.push(`Columnas obligatorias faltantes: ${missingColumns.join(', ')}.`);
      return {
        success: false,
        imported: [],
        errors,
        missingColumns,
        rowErrors,
        totalRows: Array.isArray(rows) ? rows.length : 0,
      };
    }

    if (!Array.isArray(rows) || rows.length === 0) {
      errors.push('El archivo contiene encabezados pero no tiene filas de registros.');
      return { success: false, imported: [], errors, missingColumns, rowErrors, totalRows: 0 };
    }

    const tenantId = (options.tenantId || 'default').trim() || 'default';
    const seenClients: Cliente[] = [...(options.existingClients || [])];

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i] || {};
      const rowNumber = typeof row.__rowNumber === 'number' ? row.__rowNumber : i + 2;

      const rawNombre = pickRowValue(row, ['Nombre', 'nombre', 'RazonSocial', 'Razón Social', 'Cliente']);
      const rawIdentificacion = pickRowValue(row, [
        'Identificacion',
        'Identificación',
        'NIT',
        'Documento',
        'NumeroIdentificacion',
      ]);
      const rawTipoId = pickRowValue(row, ['TipoIdentificacion', 'Tipo Identificacion', 'TipoId']) ?? 'NIT';
      const rawTipoPer = pickRowValue(row, ['TipoPersona', 'Tipo Persona']);
      const rawDireccion = pickRowValue(row, ['Direccion', 'Dirección']);
      const rawTelefono = pickRowValue(row, ['Telefono', 'Teléfono', 'Celular']);
      const rawEmail = pickRowValue(row, ['Email', 'Correo', 'CorreoElectronico']);
      const rawCiudad = pickRowValue(row, ['Ciudad']) ?? 'Bogotá';
      const rawTipoPrecio = pickRowValue(row, ['TipoPrecio', 'Tipo Precio', 'ListaPrecios']) ?? 'POS';
      const rawCupo = pickRowValue(row, ['CupoCredito', 'Cupo Credito', 'Cupo']) ?? 0;

      const normalizedTipoIdRaw = String(rawTipoId).trim().toUpperCase();
      if (!['NIT', 'CC', 'CE'].includes(normalizedTipoIdRaw)) {
        const msg = `Tipo de identificación '${normalizedTipoIdRaw}' no permitido (use NIT, CC o CE).`;
        rowErrors.push({ rowNumber, field: 'tipoIdentificacion', message: msg, rawValue: normalizedTipoIdRaw });
        errors.push(`Fila ${rowNumber} (tipoIdentificacion): ${msg}`);
        continue;
      }
      const tipoIdentificacion = normalizedTipoIdRaw as 'NIT' | 'CC' | 'CE';

      const normalizedTipoPrecioRaw = String(rawTipoPrecio).trim().toUpperCase();
      const tipoPrecio = (
        ['POS', 'RESTAURANTE', 'MAYORISTA'].includes(normalizedTipoPrecioRaw)
          ? normalizedTipoPrecioRaw
          : 'POS'
      ) as 'POS' | 'RESTAURANTE' | 'MAYORISTA';

      const parsedCupo = typeof rawCupo === 'number' ? rawCupo : Number(String(rawCupo).replace(/[$,.\s]/g, ''));
      if (Number.isNaN(parsedCupo) || parsedCupo < 0) {
        const msg = 'El cupo de crédito debe ser un número mayor o igual a 0.';
        rowErrors.push({ rowNumber, field: 'cupoCredito', message: msg, rawValue: String(rawCupo) });
        errors.push(`Fila ${rowNumber} (cupoCredito): ${msg}`);
        continue;
      }

      const rawIdStr = rawIdentificacion !== undefined ? String(rawIdentificacion).trim() : '';
      const tipoPersonaNormalized = rawTipoPer
        ? String(rawTipoPer).trim().toUpperCase() === 'NATURAL'
          ? 'NATURAL'
          : 'JURIDICA'
        : determinarTipoPersonaPorNit(rawIdStr);

      const cleanDireccion = sanitizeAddressDefault(
        rawDireccion !== undefined ? String(rawDireccion) : ''
      );

      const validation = validateClientMasterRecord(
        {
          nombre: rawNombre !== undefined ? String(rawNombre).trim() : '',
          identificacion: rawIdStr,
          tipoIdentificacion,
          tipoPersona: tipoPersonaNormalized,
          direccion: cleanDireccion,
          telefono: rawTelefono !== undefined ? String(rawTelefono).trim() : '',
          email: rawEmail !== undefined ? String(rawEmail).trim() : '',
          ciudad: rawCiudad !== undefined ? String(rawCiudad).trim() : '',
          tipoPrecio,
          cupoCredito: parsedCupo,
          tenantId,
        },
        seenClients
      );

      if (!validation.valid) {
        for (const [field, msg] of Object.entries(validation.errors)) {
          if (!msg) continue;
          rowErrors.push({ rowNumber, field, message: msg });
          errors.push(`Fila ${rowNumber} (${field}): ${msg}`);
        }
        continue;
      }

      const cleanId = validation.cleanIdentification;
      const computedDv =
        tipoIdentificacion === 'NIT' ? calcularDigitoVerificacionSeguro(cleanId) : '';

      const nuevoCliente: Cliente = {
        id: generateId('c'),
        tenantId,
        nombre: String(rawNombre).trim(),
        identificacion: cleanId,
        digitoVerificacion: computedDv,
        tipoIdentificacion,
        tipoPersona: tipoPersonaNormalized,
        direccion: cleanDireccion,
        telefono: rawTelefono !== undefined ? String(rawTelefono).trim() : '',
        email: rawEmail !== undefined ? String(rawEmail).trim() : '',
        ciudad: rawCiudad !== undefined ? String(rawCiudad).trim() : '',
        tipoPrecio,
        cupoCredito: parsedCupo,
        cupoCreditoUsado: 0,
        isGranContribuyente: false,
        isAutoretenedor: false,
        activo: true,
      };

      imported.push(nuevoCliente);
      seenClients.push(nuevoCliente);
    }

    return {
      success: imported.length > 0,
      imported,
      errors,
      missingColumns,
      rowErrors,
      totalRows: rows.length,
    };
  }

  /**
   * Procesa un Excel de productos (convertido a JSON) y lo mapea al formato estricto de la base de datos.
   */
  static parseProductsExcel(rows: any[]): BulkUploadResult<Product> {
    const imported: Product[] = [];
    const errors: string[] = [];
    const rowErrors: BulkRowValidationError[] = [];

    if (!Array.isArray(rows) || rows.length === 0) {
      errors.push('El archivo está vacío o no tiene un formato válido.');
      return { success: false, imported: [], errors, rowErrors, totalRows: 0 };
    }

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      const rowNumber = typeof row?.__rowNumber === 'number' ? row.__rowNumber : i + 2;
      const sku = row['SKU'] || row['sku'];
      const nombre = row['Nombre'] || row['nombre'];
      const categoria = row['Categoria'] || row['Categoría'] || row['categoria'];
      const unidad = row['Unidad'] || row['unidad'] || 'kg';
      const pCompra = row['PrecioCompra'] || row['Precio Compra'] || row['precio_compra'] || 0;
      const pVenta = row['PrecioVenta'] || row['Precio Venta'] || row['precio_venta_pos'] || 0;
      const buffer = row['BufferSeguridad'] || row['Buffer'] || row['buffer_seguridad'] || 5;

      if (!sku || !nombre) {
        const msg = 'SKU o Nombre faltantes.';
        rowErrors.push({ rowNumber, field: !sku ? 'sku' : 'nombre', message: msg });
        errors.push(`Fila ${rowNumber}: ${msg}`);
        continue;
      }

      const compra = parseFloat(pCompra) || 0;
      const venta = parseFloat(pVenta) || 0;
      const bufferSeguridad = parseFloat(buffer) || 5;

      imported.push({
        id: generateId('p'),
        sku: String(sku).trim().toUpperCase(),
        nombre: String(nombre).trim(),
        categoria: categoria ? String(categoria).trim().toUpperCase() : 'GENERAL',
        unidadMedida: String(unidad).trim().toLowerCase() as any,
        precio_compra: compra,
        precio_venta_pos: venta,
        precio_venta_restaurante: venta,
        precio_venta_mayorista: venta,
        buffer_seguridad: bufferSeguridad,
        activo: true,
      });
    }

    return {
      success: imported.length > 0,
      imported,
      errors,
      rowErrors,
      totalRows: rows.length,
    };
  }
}
