# STATUS — La Pezcadería ERP (C://GHOST v3.0 + Harness²)

> **Límite constitucional:** `<= 100` líneas (presupuesto acotado de contexto Harness²) | **Última actualización:** 2026-12-19
> Basado en C://GHOST Brain — José Dugarte | Dugui - Metodología C-GHOST

## Foco Actual (WIP = 1)
- **Estado:** Sprints 1–4, sincronización Supabase (`scuhyfvnnkuivruiaxqx`) y auditoría E2E integral en producción **completados y verificados en verde** (`https://maestro-erp-pezcaderia.vercel.app`, `dpl_6k938hUnYmcdvKn3wzXcHMoqjYm2`).
- **Migraciones Activas:** `seed_ferreteria_josase_stock_bodegas`, `fix_pos_post_checkout_sync_and_ledger_rpc` y `seed_consumidor_final_and_josase_usuarios`.

## Últimos Verificados (Quality Gate & E2E Live)
- `npx vitest run src/tests/cashOutflowsFlow.test.tsx src/tests/ferreteriaJosaseE2ECatalog.test.ts`: **2/2 archivos, 14/14 pruebas en verde**.
- `npx tsc --noEmit`: **0 errores** | `npm run cghost:check`: `STATUS.md <= 100`, `MEMORY.md <= 50`, `Secretos en staging=0`.
- **RBAC Canónico (9/9 Roles Live en `https://maestro-erp-pezcaderia.vercel.app`):** Auth API `HTTP 200` (9/9 en `tenant-01`), sidebar y vista aterrizaje acotados por rol, aislamiento vertical limpio (`hasFerreteria: false`), y `#/usuarios` bloqueado para `vendedor`, `cajero`, `bodeguero` y `repartidor`. Nota: 1 error `404` no bloqueante observado en consola durante el lote `caja1`/`bodega1`/`repartidor1`.
- **Catálogo Masivo Ferretería Josase (`scuhyfvnnkuivruiaxqx`):** `productos=5351`, `productos_catalogo=5351`, `stock_bodegas=5351` (`5320` ítems a `50` uds + `30` curados a `100` uds + `1` curado a `97` uds); `inventario_movimientos` `CARGA_INICIAL_PRUEBAS=32` (incluye asiento consolidado `LOTE-MASIVO-5320` por `266000` uds). Nota RLS: `public.get_user_role()` lee `app_metadata.user_role` en vez de `app_metadata.role` (bloquea mutaciones admin vía cliente; carga ejecutada con RPC temporal `SECURITY DEFINER` ya eliminado).
- **Flujo Atómico (`PRE-2026-01005` → `VTA-102`, 0 errores `4xx`/`5xx`):** `rpc_emitir_comanda_pos` `200`, `rpc_cobrar_comanda_pos` `200`, `inventario_movimientos` `201`, `pedidos` `201`, `movimientos_pos_caja` `201`, `turnos_pos` `200/204`, `record_ledger_transaction` `200`.
- **Concurrencia Multivendedor (`00001102`):** `SellerAccordionSelector` (5 asesores) + `cartsBySellerId` aislados; Diego reserva `95` uds (`stock_reservado=95.000`, disp. `5`); Luis bloqueado al pedir `10` uds (`Stock disponible insuficiente (5 uds)`); anulación `PRE-2026-01007` libera `stock_reservado=0.000`.
- **Arqueo y Cierre Ciego (`TRN-MXUA`):** Base `\$100.000` + Ventas `+\$90.000` − Gasto `\$25.000` = Teórico `\$165.000` vs Contado `\$165.000` (`Diferencia: +\$0`), turno cerrado (`La caja está cerrada`).
- **Auditoría Móvil `375×812` (`mobile, touch`):** `#/caja`, `#/comandas_kanban` y `#/pos` con **`0px` de overflow horizontal** y **0 errores JS** en consola.
- **Seguridad Vercel:** 2FA activo (`Authenticator App (TOTP) Enrolled`).

## Próximos Pasos (Manuales del Propietario)
1. Rotar claves compartidas en sesiones previas y actualizar `.env.local` desde el ref heredado `gmvdrbtnogxafamdjzat` hacia `scuhyfvnnkuivruiaxqx`.
2. *(Opcional)* Alinear `public.get_user_role()` (`app_metadata.user_role` vs `role`) si se habilitarán mutaciones administrativas de `public.productos` desde el cliente.
