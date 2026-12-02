import React, { useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { UploadCloud, X, CheckCircle, AlertCircle, FileSpreadsheet, Upload } from 'lucide-react';
import {
  BulkUploadService,
  type BulkRowValidationError,
} from '../services/bulkUploadService';
import { useClientStore } from '../store/useClientStore';
import { useInventoryStore } from '../store/useInventoryStore';
import { useAuthStore } from '../store/useAuthStore';
import type { Cliente, Product } from '../types/erp.types';
import Swal from 'sweetalert2';

interface BulkUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: 'clientes' | 'productos';
}

interface PreviewState {
  totalRows: number;
  imported: Array<Cliente | Product>;
  missingColumns: string[];
  rowErrors: BulkRowValidationError[];
  errors: string[];
}

async function readSelectedFileAsText(selectedFile: File): Promise<string> {
  if (typeof selectedFile.text === 'function') {
    return selectedFile.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error || new Error('No se pudo leer el archivo CSV.'));
    reader.readAsText(selectedFile);
  });
}

async function readSelectedFileAsBuffer(selectedFile: File): Promise<ArrayBuffer> {
  if (typeof selectedFile.arrayBuffer === 'function') {
    return selectedFile.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error || new Error('No se pudo leer el archivo Excel.'));
    reader.readAsArrayBuffer(selectedFile);
  });
}

export const BulkUploadModal: React.FC<BulkUploadModalProps> = ({ isOpen, onClose, type }) => {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const { clientes, addCliente } = useClientStore();
  const activeTenantId = useAuthStore((s) => s.activeTenant?.id) || 'default';
  const { productsCatalog, setProductsCatalog } = useInventoryStore();

  const resetLocalState = useCallback(() => {
    setFile(null);
    setPreview(null);
    setErrors([]);
  }, []);

  const handleClose = useCallback(() => {
    resetLocalState();
    onClose();
  }, [onClose, resetLocalState]);

  const analyzeSelectedFile = useCallback(
    async (selectedFile: File) => {
      setFile(selectedFile);
      setPreview(null);
      setErrors([]);

      try {
        let headers: string[] = [];
        let rows: Array<Record<string, any>> = [];

        if (selectedFile.name.toLowerCase().endsWith('.csv')) {
          const text = await readSelectedFileAsText(selectedFile);
          const parsedCsv = BulkUploadService.parseCsvText(text);
          headers = parsedCsv.headers;
          rows = parsedCsv.rows;
        } else {
          const buffer = await readSelectedFileAsBuffer(selectedFile);
          const ExcelJSModule = (await import('exceljs')).default || (await import('exceljs'));
          const workbook = new ExcelJSModule.Workbook();
          await workbook.xlsx.load(buffer);
          const worksheet = workbook.worksheets[0];
          if (!worksheet) {
            setErrors(['El archivo Excel no contiene hojas de cálculo.']);
            return;
          }

          const headerRow = worksheet.getRow(1);
          headerRow.eachCell((cell, colNumber) => {
            const label = String(cell.value || '').trim();
            if (label) headers[colNumber] = label;
          });

          worksheet.eachRow((row, rowNumber) => {
            if (rowNumber === 1) return;
            const rowData: Record<string, any> = { __rowNumber: rowNumber };
            let hasValue = false;
            row.eachCell((cell, colNumber) => {
              const key = headers[colNumber];
              if (key) {
                rowData[key] = cell.value;
                if (cell.value !== null && cell.value !== undefined && String(cell.value).trim() !== '') {
                  hasValue = true;
                }
              }
            });
            if (hasValue) {
              rows.push(rowData);
            }
          });
          headers = headers.filter(Boolean);
        }

        if (type === 'clientes') {
          const result = BulkUploadService.parseClientesExcel(rows, {
            headers,
            existingClients: clientes,
            tenantId: activeTenantId,
          });
          setPreview({
            totalRows: result.totalRows ?? rows.length,
            imported: result.imported,
            missingColumns: result.missingColumns ?? [],
            rowErrors: result.rowErrors ?? [],
            errors: result.errors,
          });
          if (result.errors.length > 0) {
            setErrors(result.errors);
          }
        } else {
          const result = BulkUploadService.parseProductsExcel(rows);
          setPreview({
            totalRows: result.totalRows ?? rows.length,
            imported: result.imported,
            missingColumns: result.missingColumns ?? [],
            rowErrors: result.rowErrors ?? [],
            errors: result.errors,
          });
          if (result.errors.length > 0) {
            setErrors(result.errors);
          }
        }
      } catch {
        setErrors([
          'Hubo un error al procesar el archivo. Asegúrate de subir un CSV o Excel (.xlsx) válido.',
        ]);
      }
    },
    [type, clientes, activeTenantId]
  );

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void analyzeSelectedFile(e.target.files[0]);
    }
  };

  const canConfirmImport =
    preview !== null && preview.missingColumns.length === 0 && preview.imported.length > 0;

  const handleUpload = async () => {
    if (!file) {
      Swal.fire({
        title: 'Error',
        text: 'Por favor selecciona un archivo CSV o Excel (.xlsx).',
        icon: 'error',
        background: '#1e293b',
        color: '#fff',
      });
      return;
    }

    if (!canConfirmImport || !preview) {
      Swal.fire({
        title: 'Validación requerida',
        text: 'Corrige los errores del archivo antes de confirmar la importación.',
        icon: 'warning',
        background: '#1e293b',
        color: '#fff',
      });
      return;
    }

    if (type === 'clientes') {
      (preview.imported as Cliente[]).forEach((c) => addCliente(c));
      Swal.fire({
        title: 'Éxito',
        text: `Se importaron ${preview.imported.length} clientes correctamente.`,
        icon: 'success',
        background: '#1e293b',
        color: '#fff',
      });
    } else {
      setProductsCatalog([...productsCatalog, ...(preview.imported as Product[])]);
      Swal.fire({
        title: 'Éxito',
        text: `Se importaron ${preview.imported.length} productos correctamente.`,
        icon: 'success',
        background: '#1e293b',
        color: '#fff',
      });
    }
    handleClose();
  };

  const handleDownloadTemplate = async () => {
    try {
      const ExcelJSModule = (await import('exceljs')).default || (await import('exceljs'));
      const { saveAs } = (await import('file-saver')).default || (await import('file-saver'));

      const workbook = new ExcelJSModule.Workbook();
      const sheet = workbook.addWorksheet('Plantilla');

      if (type === 'clientes') {
        sheet.columns = [
          { header: 'Nombre', key: 'nombre', width: 30 },
          { header: 'Identificacion', key: 'identificacion', width: 20 },
          { header: 'TipoIdentificacion', key: 'tipoIdentificacion', width: 20 },
          { header: 'TipoPersona', key: 'tipoPersona', width: 20 },
          { header: 'Direccion', key: 'direccion', width: 30 },
          { header: 'Telefono', key: 'telefono', width: 15 },
          { header: 'Email', key: 'email', width: 25 },
          { header: 'Ciudad', key: 'ciudad', width: 15 },
          { header: 'TipoPrecio', key: 'tipoPrecio', width: 15 },
          { header: 'CupoCredito', key: 'cupoCredito', width: 15 },
        ];

        sheet.addRow({
          nombre: 'Comercializadora Mar Azul S.A.S.',
          identificacion: '900162976',
          tipoIdentificacion: 'NIT',
          tipoPersona: 'JURIDICA',
          direccion: 'Cra 27 # 34-12',
          telefono: '3109998877',
          email: 'ventas@marazul.co',
          ciudad: 'Bucaramanga',
          tipoPrecio: 'POS',
          cupoCredito: 0,
        });

        for (let i = 2; i <= 1000; i += 1) {
          sheet.getCell(`C${i}`).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: ['"NIT,CC,CE"'],
          };
          sheet.getCell(`D${i}`).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: ['"NATURAL,JURIDICA"'],
          };
          sheet.getCell(`I${i}`).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: ['"POS,MAYORISTA,RESTAURANTE"'],
          };
        }
      } else {
        sheet.columns = [
          { header: 'SKU', key: 'sku', width: 15 },
          { header: 'Nombre', key: 'nombre', width: 30 },
          { header: 'Categoria', key: 'categoria', width: 20 },
          { header: 'Unidad', key: 'unidad', width: 15 },
          { header: 'PrecioCompra', key: 'precioCompra', width: 15 },
          { header: 'PrecioVenta', key: 'precioVenta', width: 15 },
          { header: 'BufferSeguridad', key: 'bufferSeguridad', width: 15 },
        ];

        sheet.addRow({
          sku: 'SKU-001',
          nombre: 'Pescado Fresco',
          categoria: 'PESCADOS',
          unidad: 'kg',
          precioCompra: 15000,
          precioVenta: 22000,
          bufferSeguridad: 5,
        });

        for (let i = 2; i <= 1000; i += 1) {
          sheet.getCell(`D${i}`).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: ['"kg,und,gr"'],
          };
          sheet.getCell(`C${i}`).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: ['"PESCADOS,MARISCOS,INSUMOS,OTROS,GENERAL"'],
          };
        }
      }

      sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0EA5E9' } };

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      saveAs(blob, `plantilla_${type}.xlsx`);
    } catch (error) {
      console.error('Error generando plantilla:', error);
      Swal.fire({
        title: 'Error',
        text: 'No se pudo generar la plantilla.',
        icon: 'error',
        background: '#1e293b',
        color: '#fff',
      });
    }
  };

  const modalNode = (
    <div
      data-testid="bulk-upload-modal"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[105] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
    >
      <div className="bg-[var(--color-surface)] border border-[var(--border-strong)] w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex justify-between items-center p-6 border-b border-[var(--border-strong)]">
          <h2 className="text-xl font-bold text-primary flex items-center gap-2">
            <UploadCloud className="text-[#0EA5E9]" />
            Carga Masiva de {type === 'clientes' ? 'Clientes' : 'Productos'}
          </h2>
          <button
            type="button"
            aria-label="Cerrar carga masiva"
            onClick={handleClose}
            className="text-secondary hover:text-primary transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <X size={22} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1">
          <div className="flex flex-wrap justify-between items-start gap-3 mb-6">
            <p className="text-secondary text-sm max-w-md leading-relaxed">
              <strong>Paso 1:</strong> Descarga la plantilla o prepara tu archivo `.csv` / `.xlsx`.
              <br />
              <strong>Paso 2:</strong> Sube el archivo para validar columnas y revisar errores fila por fila antes de guardar.
            </p>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="px-4 py-2 min-h-[44px] bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/50 text-emerald-400 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors"
            >
              <FileSpreadsheet size={16} />
              Descargar Plantilla Excel
            </button>
          </div>

          {/* File Upload Area */}
          <div className="relative border-2 border-dashed border-[var(--border-strong)] hover:border-[#0EA5E9] rounded-2xl p-8 text-center bg-[var(--color-surface-elevated)]/60 hover:bg-[var(--color-surface-elevated)] transition-all group">
            <input
              data-testid="bulk-upload-file-input"
              type="file"
              accept=".csv, .xlsx, .xls"
              onChange={handleFileChange}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
            />
            <div className="flex flex-col items-center gap-3">
              <div className="w-14 h-14 rounded-full bg-[var(--color-surface)] border border-[var(--border-strong)] group-hover:border-[#0EA5E9] flex items-center justify-center transition-colors">
                <Upload className="w-7 h-7 text-secondary group-hover:text-[#0EA5E9]" />
              </div>
              <div>
                <p className="text-primary font-medium text-base">
                  Arrastra tu archivo CSV o Excel aquí
                </p>
                <p className="text-secondary text-xs mt-1">
                  Formatos soportados: .csv, .xlsx, .xls — previsualización segura previa a escritura
                </p>
              </div>

              {file && (
                <div className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0EA5E9]/15 text-[#38BDF8] border border-[#0EA5E9]/40">
                  <FileSpreadsheet size={18} />
                  <span className="font-semibold text-sm">{file.name}</span>
                </div>
              )}
            </div>
          </div>

          {preview && (
            <div data-testid="bulk-upload-preview" className="mt-4 flex flex-col gap-3">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-lg bg-[var(--color-surface-elevated)] border border-[var(--border-strong)]">
                  <span className="block text-[11px] text-secondary">Total Filas</span>
                  <span className="text-sm font-bold text-primary tabular-nums">
                    {preview.totalRows}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/40">
                  <span className="block text-[11px] text-emerald-300">Válidas</span>
                  <span className="text-sm font-bold text-emerald-400 tabular-nums">
                    {preview.imported.length}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/40">
                  <span className="block text-[11px] text-rose-300">Con Errores</span>
                  <span className="text-sm font-bold text-rose-400 tabular-nums">
                    {preview.rowErrors.length}
                  </span>
                </div>
              </div>

              {preview.missingColumns.length > 0 && (
                <div
                  data-testid="bulk-upload-missing-columns"
                  className="bg-rose-500/15 border border-rose-500/40 rounded-lg p-3 text-xs text-rose-300"
                >
                  <strong>Columnas obligatorias faltantes:</strong>{' '}
                  {preview.missingColumns.join(', ')}. Corrige el encabezado del archivo antes de
                  importar.
                </div>
              )}

              {preview.rowErrors.length > 0 && (
                <div
                  data-testid="bulk-upload-row-errors"
                  className="bg-rose-500/10 border border-rose-500/30 rounded-lg p-3 max-h-40 overflow-y-auto"
                >
                  <h4 className="text-rose-400 text-xs font-semibold flex items-center gap-1.5 mb-2">
                    <AlertCircle size={14} /> Errores detectados fila por fila
                  </h4>
                  <ul className="text-xs text-rose-200/90 space-y-1">
                    {preview.rowErrors.map((err, idx) => (
                      <li key={`${err.rowNumber}-${err.field}-${idx}`} className="tabular-nums">
                        <strong>Fila {err.rowNumber}</strong> ({err.field}): {err.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {preview.imported.length > 0 && (
                <div
                  data-testid="bulk-upload-valid-preview"
                  className="bg-[var(--color-surface-elevated)] border border-[var(--border-strong)] rounded-lg p-3"
                >
                  <h4 className="text-xs font-semibold text-emerald-400 mb-1.5">
                    Registros válidos listos para importar ({preview.imported.length})
                  </h4>
                  <ul className="text-xs text-secondary space-y-1">
                    {preview.imported.slice(0, 5).map((item, idx) => {
                      const label =
                        'identificacion' in item
                          ? `${item.nombre} — ${item.tipoIdentificacion} ${item.identificacion}`
                          : `${item.sku} — ${item.nombre}`;
                      return <li key={idx}>{label}</li>;
                    })}
                    {preview.imported.length > 5 && (
                      <li className="italic">...y {preview.imported.length - 5} registros adicionales.</li>
                    )}
                  </ul>
                </div>
              )}
            </div>
          )}

          {errors.length > 0 && !preview && (
            <div className="mt-4 bg-rose-500/10 border border-rose-500/30 rounded-lg p-4">
              <h4 className="text-rose-400 text-sm font-semibold flex items-center gap-2 mb-2">
                <AlertCircle size={16} /> Errores encontrados
              </h4>
              <ul className="text-xs text-rose-300 space-y-1 list-disc list-inside">
                {errors.map((err, idx) => (
                  <li key={idx}>{err}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-6 border-t border-[var(--border-strong)] bg-[var(--color-surface-elevated)] flex justify-end gap-3">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 min-h-[44px] text-secondary hover:text-primary transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            data-testid="btn-confirm-bulk-import"
            disabled={!canConfirmImport}
            onClick={handleUpload}
            className="px-6 py-2 min-h-[44px] bg-[#0EA5E9] hover:bg-[#0284C7] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg font-medium flex items-center gap-2 transition-all"
          >
            <CheckCircle size={18} />
            Confirmar Importación ({preview?.imported.length ?? 0})
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
