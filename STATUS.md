# STATUS — La Pezcadería ERP (C://GHOST v3.0 + Harness²)

> **Límite constitucional:** `<= 100` líneas (presupuesto acotado de contexto Harness²) | **Última actualización:** 2026-12-21
> Basado en C://GHOST Brain — José Dugarte | Dugui - Metodología C-GHOST

## Foco Actual (WIP = 1)
- **Estado:** Sprints 1–4, sincronización Supabase (`scuhyfvnnkuivruiaxqx`), Upstash Redis permanente (`closing-glider-135801`, `us-east-1`) + `cache-proxy` en vivo, migración `get_user_role` + `legal_consents_audit`, **8/8 servicios en `verify:env`** y revalidación **`0` errores `404`** en producción **completados y verificados en verde**.
- **Migraciones Activas:** `seed_ferreteria_josase_stock_bodegas`, `fix_pos_post_checkout_sync_and_ledger_rpc`, `seed_consumidor_final_and_josase_usuarios` y `20261219090000_fix_get_user_role_jwt_claim_fallback.sql` *(aplicada y verificada: `get_user_role=200 "admin"`, `legal_consents_audit=200 []`, `productos=200`)*.

## Últimos Verificados (Quality Gate & E2E Live)
- `npm run verify:env`: **8/8 servicios `✔ CONECTADO`** (Supabase REST `HTTP 200`, Postgres Pooler `6543`, Upstash `PONG`, Gemini API `HTTP 200` vía header `x-goog-api-key`, Stitch, Context7, Hindsight, Harness² local). Vertex AI se mantiene deshabilitada (`$0` en Gemini API).
- `npx vitest run src/tests/cashOutflowsFlow.test.tsx src/tests/ferreteriaJosaseE2ECatalog.test.ts`: **2/2 archivos, 14/14 pruebas en verde** | `tanstackQueryIntegration.test.ts`: **6/6 en verde**.
- `npx tsc --noEmit`: **0 errores** | `npm run cghost:check`: `STATUS.md <= 100`, `MEMORY.md <= 50`, `Secretos en staging=0`.
- **Upstash Redis & `cache-proxy` L3 (`closing-glider-135801`, AWS `us-east-1`, Free Tier):** DB ID `a02c3032-a274-4500-bf8b-063bf3407df9` reclamada permanentemente; `@upstash/redis` (`lib/redis.ts`), 15 `upstash/skills` y MCP `upstash` vía `mcp-remote` (`dabb0bf`). Prueba E2E en vivo de `cache-proxy`: `AUTH 200`, `SET 200 {"ok":true}`, `GET 200 {hit:true}`, `EXISTS=1` directo en Redis, `DEL 200`, `GET 200 {hit:false}`.
- **Revalidación post-fix de `404` (`caja1`/`bodega1`/`repartidor1` en `https://maestro-erp-pezcaderia.vercel.app`):** **`0` errores JS y `0` errores HTTP `404`** en los 3 roles tras corregir `useInventoryQueries.ts` (`productos`/`nombre` + `tenant_id` activo, `cantidad - stock_reservado`) y aplicar `legal_consents_audit` + `get_user_role()`.
- **RBAC Canónico (9/9 Roles Live en `https://maestro-erp-pezcaderia.vercel.app`):** Auth API `HTTP 200` (9/9 en `tenant-01`), sidebar y vista aterrizaje acotados por rol, aislamiento vertical limpio (`hasFerreteria: false`), y `#/usuarios` bloqueado para `vendedor`, `cajero`, `bodeguero` y `repartidor`.
- **Catálogo Masivo Ferretería Josase (`scuhyfvnnkuivruiaxqx`):** `productos=5351`, `productos_catalogo=5351`, `stock_bodegas=5351` (`5320` ítems a `50` uds + `30` curados a `100` uds + `1` curado a `97` uds); `inventario_movimientos` `CARGA_INICIAL_PRUEBAS=32` (incluye asiento consolidado `LOTE-MASIVO-5320` por `266000` uds).
- **Flujo Atómico (`PRE-2026-01005` → `VTA-102`, 0 errores `4xx`/`5xx`):** `rpc_emitir_comanda_pos` `200`, `rpc_cobrar_comanda_pos` `200`, `inventario_movimientos` `201`, `pedidos` `201`, `movimientos_pos_caja` `201`, `turnos_pos` `200/204`, `record_ledger_transaction` `200`.
- **Concurrencia Multivendedor (`00001102`):** `SellerAccordionSelector` (5 asesores) + `cartsBySellerId` aislados; Diego reserva `95` uds (`stock_reservado=95.000`, disp. `5`); Luis bloqueado al pedir `10` uds (`Stock disponible insuficiente (5 uds)`); anulación `PRE-2026-01007` libera `stock_reservado=0.000`.
- **Arqueo y Cierre Ciego (`TRN-MXUA`):** Base `\$100.000` + Ventas `+\$90.000` − Gasto `\$25.000` = Teórico `\$165.000` vs Contado `\$165.000` (`Diferencia: +\$0`), turno cerrado (`La caja está cerrada`).
- **Auditoría Móvil `375×812` (`mobile, touch`):** `#/caja`, `#/comandas_kanban` y `#/pos` con **`0px` de overflow horizontal** y **0 errores JS** en consola.
- **Seguridad Vercel:** 2FA activo (`Authenticator App (TOTP) Enrolled`).

## Próximos Pasos (Manuales del Propietario)
1. Confirmar rotación de claves compartidas en sesiones previas y eliminación de archivos temporales (`api_keys.txt` / `mcp_config.docx` en `Downloads`).
