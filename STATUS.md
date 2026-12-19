# STATUS — La Pezcadería ERP (C://GHOST v3.0 + Harness²)

> **Límite constitucional:** `<= 100` líneas (presupuesto acotado de contexto Harness²) | **Última actualización:** 2026-12-19
> Basado en C://GHOST Brain — José Dugarte | Dugui - Metodología C-GHOST

## Foco Actual (WIP = 1)
- **Estado:** Sprints 1–4, sincronización Supabase (`scuhyfvnnkuivruiaxqx`) y auditoría E2E integral en producción **completados y verificados en verde** (`https://maestro-erp-pezcaderia.vercel.app`, `dpl_6k938hUnYmcdvKn3wzXcHMoqjYm2`).
- **Migraciones Activas:** `seed_ferreteria_josase_stock_bodegas`, `fix_pos_post_checkout_sync_and_ledger_rpc` y `seed_consumidor_final_and_josase_usuarios`.

## Últimos Verificados (Quality Gate & E2E Live)
- `npx vitest run src/tests/cashOutflowsFlow.test.tsx src/tests/ferreteriaJosaseE2ECatalog.test.ts`: **2/2 archivos, 14/14 pruebas en verde**.
- `npx tsc --noEmit`: **0 errores** | `npm run cghost:check`: `STATUS.md <= 100`, `MEMORY.md <= 50`, `Secretos en staging=0`.
- **Flujo Atómico (`PRE-2026-01005` → `VTA-102`, 0 errores `4xx`/`5xx`):** `rpc_emitir_comanda_pos` `200`, `rpc_cobrar_comanda_pos` `200`, `inventario_movimientos` `201`, `pedidos` `201`, `movimientos_pos_caja` `201`, `turnos_pos` `200/204`, `record_ledger_transaction` `200`.
- **Concurrencia Multivendedor (`00001102`):** `SellerAccordionSelector` (5 asesores) + `cartsBySellerId` aislados; Diego reserva `95` uds (`stock_reservado=95.000`, disp. `5`); Luis bloqueado al pedir `10` uds (`Stock disponible insuficiente (5 uds)`); anulación `PRE-2026-01007` libera `stock_reservado=0.000`.
- **Arqueo y Cierre Ciego (`TRN-MXUA`):** Base `\$100.000` + Ventas `+\$90.000` − Gasto `\$25.000` = Teórico `\$165.000` vs Contado `\$165.000` (`Diferencia: +\$0`), turno cerrado (`La caja está cerrada`).
- **Auditoría Móvil `375×812` (`mobile, touch`):** `#/caja`, `#/comandas_kanban` y `#/pos` con **`0px` de overflow horizontal** y **0 errores JS** en consola.

## Próximos Pasos (Manuales del Propietario)
1. Activar 2FA en Vercel (`pezcaderiasas`): https://vercel.com/account/settings/authentication?setup=authenticator.
2. Rotar claves compartidas en sesiones previas y mantener credenciales solo en `.env.local` / secretos de plataforma.
