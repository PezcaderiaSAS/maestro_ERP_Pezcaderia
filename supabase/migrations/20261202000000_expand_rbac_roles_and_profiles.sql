-- ==============================================================================
-- MIGRACIÓN SUPABASE: EXPANSIÓN RBAC 9 ROLES, RECONCILIACIÓN DE TABLAS & RLS
-- Módulo: Milestone 1 — Multi-Role Auth & Operación Real Preventas/Ventas
-- Fecha: 2026-12-02
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ==============================================================================
-- 1. EMPRESAS / TENANTS: SLUG, RUBRO Y EXPANSIÓN DE ROLES CANÓNICOS (9 ROLES)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.empresas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nit VARCHAR(20) NOT NULL UNIQUE,
    razon_social VARCHAR(255) NOT NULL,
    nombre_comercial VARCHAR(255),
    direccion VARCHAR(255),
    telefono VARCHAR(50),
    email VARCHAR(150),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO public.empresas (id, nit, razon_social, nombre_comercial)
VALUES ('00000000-0000-0000-0000-000000000001', '901234567-8', 'LA PEZCADERIA S.A.S.', 'LA PEZCADERIA GOURMET')
ON CONFLICT (nit) DO NOTHING;

ALTER TABLE IF EXISTS public.tenants
    ADD COLUMN IF NOT EXISTS slug TEXT,
    ADD COLUMN IF NOT EXISTS rubro TEXT NOT NULL DEFAULT 'PESCADERIA';

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_slug_unique
    ON public.tenants(slug) WHERE slug IS NOT NULL;

-- Expandir CHECK constraints de rol en tenant_memberships y tenant_invitations a los 9 roles canónicos
DO $$
DECLARE
    v_con RECORD;
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tenant_memberships') THEN
        FOR v_con IN
            SELECT conname
            FROM pg_constraint
            WHERE conrelid = 'public.tenant_memberships'::regclass
              AND contype = 'c'
              AND pg_get_constraintdef(oid) ILIKE '%role%'
        LOOP
            EXECUTE format('ALTER TABLE public.tenant_memberships DROP CONSTRAINT IF EXISTS %I', v_con.conname);
        END LOOP;

        ALTER TABLE public.tenant_memberships
            ADD CONSTRAINT chk_tenant_memberships_role_v2 CHECK (
                role IN (
                    'admin',
                    'gerencia',
                    'administrativo',
                    'supervisor',
                    'contador',
                    'vendedor',
                    'cajero',
                    'bodeguero',
                    'repartidor'
                )
            );
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tenant_invitations') THEN
        FOR v_con IN
            SELECT conname
            FROM pg_constraint
            WHERE conrelid = 'public.tenant_invitations'::regclass
              AND contype = 'c'
              AND pg_get_constraintdef(oid) ILIKE '%role%'
        LOOP
            EXECUTE format('ALTER TABLE public.tenant_invitations DROP CONSTRAINT IF EXISTS %I', v_con.conname);
        END LOOP;

        ALTER TABLE public.tenant_invitations
            ADD CONSTRAINT chk_tenant_invitations_role_v2 CHECK (
                role IN (
                    'admin',
                    'gerencia',
                    'administrativo',
                    'supervisor',
                    'contador',
                    'vendedor',
                    'cajero',
                    'bodeguero',
                    'repartidor'
                )
            );
    END IF;
END $$;

-- Perfil extendido por miembro del tenant (cédula, teléfono, must_change_password, permisos)
ALTER TABLE IF EXISTS public.tenant_memberships
    ADD COLUMN IF NOT EXISTS nombre TEXT,
    ADD COLUMN IF NOT EXISTS email TEXT,
    ADD COLUMN IF NOT EXISTS identificacion TEXT,
    ADD COLUMN IF NOT EXISTS telefono TEXT,
    ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS permisos_personalizados JSONB NOT NULL DEFAULT '{}'::jsonb;

-- ==============================================================================
-- 2. FUNCIONES CANÓNICAS DE TENANT EN JWT Y MEMBRESÍAS
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.get_tenant_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT COALESCE(
        NULLIF(auth.jwt() -> 'app_metadata' ->> 'tenant_id', '')::UUID,
        (
            SELECT tm.tenant_id
            FROM public.tenant_memberships tm
            WHERE tm.user_id = auth.uid()
              AND tm.status = 'active'
            ORDER BY tm.is_owner DESC, tm.created_at ASC
            LIMIT 1
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.get_current_empresa_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT COALESCE(
        NULLIF(auth.jwt() -> 'app_metadata' ->> 'empresa_id', '')::UUID,
        NULLIF(auth.jwt() -> 'app_metadata' ->> 'tenant_id', '')::UUID,
        public.get_tenant_id()
    );
$$;

CREATE OR REPLACE FUNCTION public.user_belongs_to_tenant(target_tenant_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT target_tenant_id IS NOT NULL AND (
        target_tenant_id = NULLIF(auth.jwt() -> 'app_metadata' ->> 'tenant_id', '')::UUID
        OR EXISTS (
            SELECT 1
            FROM public.tenant_memberships tm
            WHERE tm.tenant_id = target_tenant_id
              AND tm.user_id = auth.uid()
              AND tm.status = 'active'
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.user_is_tenant_admin(target_tenant_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT target_tenant_id IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.tenant_memberships tm
        WHERE tm.tenant_id = target_tenant_id
          AND tm.user_id = auth.uid()
          AND tm.role IN ('admin', 'gerencia')
          AND tm.status = 'active'
    );
$$;

-- RPC de auto-servicio para que cualquier rol autenticado complete su cambio de contraseña inicial
CREATE OR REPLACE FUNCTION public.completar_cambio_password_inicial(
    p_tenant_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_user_id UUID;
    v_updated_rows INTEGER := 0;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'ok', false,
            'error', 'Usuario no autenticado para completar cambio de contraseña'
        );
    END IF;

    UPDATE public.tenant_memberships
    SET must_change_password = false,
        updated_at = NOW()
    WHERE user_id = v_user_id
      AND status = 'active'
      AND (p_tenant_id IS NULL OR tenant_id = p_tenant_id);

    GET DIAGNOSTICS v_updated_rows = ROW_COUNT;

    UPDATE auth.users
    SET raw_user_meta_data = jsonb_set(
        COALESCE(raw_user_meta_data, '{}'::jsonb),
        '{must_change_password}',
        'false'::jsonb,
        true
    )
    WHERE id = v_user_id;

    RETURN jsonb_build_object(
        'ok', true,
        'updated_memberships', v_updated_rows
    );
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
        'ok', false,
        'error', SQLERRM
    );
END;
$$;

REVOKE ALL ON FUNCTION public.completar_cambio_password_inicial(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.completar_cambio_password_inicial(UUID) TO authenticated;

-- Actualizar RPC crear_tenant_onboarding para estampar app_metadata.tenant_id en auth.users
CREATE OR REPLACE FUNCTION public.crear_tenant_onboarding(
    p_razon_social TEXT,
    p_nit TEXT,
    p_ciudad TEXT,
    p_direccion TEXT,
    p_telefono TEXT,
    p_regimen TEXT DEFAULT 'COMUN'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_user_id UUID;
    v_tenant_id UUID;
    v_membership_id UUID;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Usuario no autenticado para crear empresa';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.tenant_memberships
        WHERE user_id = v_user_id AND is_owner = true
    ) THEN
        RAISE EXCEPTION 'El usuario ya cuenta con una empresa registrada como propietario';
    END IF;

    INSERT INTO public.tenants (
        razon_social,
        nit,
        ciudad,
        direccion,
        telefono,
        regimen_tributario,
        activo
    ) VALUES (
        p_razon_social,
        p_nit,
        p_ciudad,
        p_direccion,
        p_telefono,
        COALESCE(p_regimen, 'COMUN'),
        true
    ) RETURNING id INTO v_tenant_id;

    INSERT INTO public.tenant_memberships (
        tenant_id,
        user_id,
        role,
        status,
        is_owner
    ) VALUES (
        v_tenant_id,
        v_user_id,
        'admin',
        'active',
        true
    ) RETURNING id INTO v_membership_id;

    -- Estampar app_metadata.tenant_id en auth.users para que las políticas RLS JWT funcionen inmediatamente
    UPDATE auth.users
    SET raw_app_meta_data = jsonb_set(
        COALESCE(raw_app_meta_data, '{}'::jsonb),
        '{tenant_id}',
        to_jsonb(v_tenant_id::text),
        true
    )
    WHERE id = v_user_id;

    RETURN jsonb_build_object(
        'ok', true,
        'tenant_id', v_tenant_id,
        'membership_id', v_membership_id,
        'bodega_principal_id', '1',
        'caja_principal_codigo', 'CAJA-01'
    );
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
        'ok', false,
        'error', SQLERRM
    );
END;
$$;

-- ==============================================================================
-- 3. RECONCILIACIÓN DE TABLAS OPERATIVAS FALTANTES EN supabase/migrations/
-- ==============================================================================

-- 3.1 Catálogo y Precios de Productos
CREATE TABLE IF NOT EXISTS public.productos_catalogo (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    legacy_id VARCHAR(80),
    sku VARCHAR(80) NOT NULL,
    nombre VARCHAR(200) NOT NULL,
    categoria VARCHAR(80) NOT NULL DEFAULT 'GENERAL',
    unidad_medida VARCHAR(10) DEFAULT 'kg',
    imagen TEXT,
    codigo_barras VARCHAR(100),
    iva NUMERIC(5,2) DEFAULT 0.00,
    iva_incluido BOOLEAN DEFAULT true,
    control_inventario BOOLEAN DEFAULT true,
    produccion BOOLEAN DEFAULT false,
    categoria_abc VARCHAR(1) CHECK (categoria_abc IN ('A', 'B', 'C')),
    activo BOOLEAN DEFAULT true,
    metadata JSONB DEFAULT '{}'::jsonb,
    creado_en TIMESTAMPTZ DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);
ALTER TABLE public.productos_catalogo
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT public.get_tenant_id(),
    ADD COLUMN IF NOT EXISTS legacy_id VARCHAR(80);
CREATE INDEX IF NOT EXISTS idx_productos_catalogo_tenant ON public.productos_catalogo(tenant_id);
CREATE INDEX IF NOT EXISTS idx_productos_catalogo_sku ON public.productos_catalogo(tenant_id, sku);

CREATE TABLE IF NOT EXISTS public.productos_precios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    producto_id UUID NOT NULL REFERENCES public.productos_catalogo(id) ON DELETE CASCADE,
    vigencia_desde TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    precio_compra NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (precio_compra >= 0),
    buffer_seguridad NUMERIC(12,2) DEFAULT 0.00 CHECK (buffer_seguridad >= 0),
    precio_venta_pos NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (precio_venta_pos >= 0),
    precio_venta_restaurante NUMERIC(12,2) DEFAULT 0.00 CHECK (precio_venta_restaurante >= 0),
    precio_venta_mayorista NUMERIC(12,2) DEFAULT 0.00 CHECK (precio_venta_mayorista >= 0),
    actualizado_por VARCHAR(100),
    creado_en TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.productos_precios
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT public.get_tenant_id();
CREATE INDEX IF NOT EXISTS idx_productos_precios_tenant ON public.productos_precios(tenant_id, producto_id);

-- 3.2 Bodegas y Stock por Bodega
CREATE TABLE IF NOT EXISTS public.bodegas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    codigo VARCHAR(50),
    nombre VARCHAR(120) NOT NULL,
    ubicacion VARCHAR(255),
    tipo VARCHAR(30) DEFAULT 'PRINCIPAL',
    activa BOOLEAN DEFAULT TRUE,
    creado_en TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.bodegas
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT public.get_tenant_id(),
    ADD COLUMN IF NOT EXISTS codigo VARCHAR(50),
    ADD COLUMN IF NOT EXISTS tipo VARCHAR(30) DEFAULT 'PRINCIPAL';
CREATE INDEX IF NOT EXISTS idx_bodegas_tenant ON public.bodegas(tenant_id);

CREATE TABLE IF NOT EXISTS public.stock_bodegas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    bodega_id UUID NOT NULL,
    producto_id UUID,
    sku VARCHAR(100),
    cantidad NUMERIC(14,3) NOT NULL DEFAULT 0.000,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_stock_bodegas_tenant_bod_sku UNIQUE (tenant_id, bodega_id, sku)
);
ALTER TABLE public.stock_bodegas
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT public.get_tenant_id(),
    ADD COLUMN IF NOT EXISTS sku VARCHAR(100),
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
CREATE INDEX IF NOT EXISTS idx_stock_bodegas_tenant ON public.stock_bodegas(tenant_id, bodega_id);

-- 3.3 Clientes
CREATE TABLE IF NOT EXISTS public.clientes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    legacy_id VARCHAR(80),
    nombre VARCHAR(255) NOT NULL DEFAULT 'Cliente General',
    identificacion VARCHAR(40) NOT NULL DEFAULT '',
    tipo_identificacion VARCHAR(10) NOT NULL DEFAULT 'CC',
    tipo_persona VARCHAR(20) NOT NULL DEFAULT 'NATURAL',
    direccion VARCHAR(255) DEFAULT '',
    telefono VARCHAR(40) DEFAULT '',
    email VARCHAR(150) DEFAULT '',
    ciudad VARCHAR(100) DEFAULT '',
    tipo_precio VARCHAR(20) NOT NULL DEFAULT 'POS',
    encargado_compras VARCHAR(120),
    cupo_credito NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    activo BOOLEAN DEFAULT TRUE,
    creado_en TIMESTAMPTZ DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);
ALTER TABLE public.clientes
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT public.get_tenant_id(),
    ADD COLUMN IF NOT EXISTS legacy_id VARCHAR(80),
    ADD COLUMN IF NOT EXISTS nombre VARCHAR(255) DEFAULT 'Cliente General',
    ADD COLUMN IF NOT EXISTS identificacion VARCHAR(40) DEFAULT '',
    ADD COLUMN IF NOT EXISTS tipo_identificacion VARCHAR(10) DEFAULT 'CC',
    ADD COLUMN IF NOT EXISTS tipo_persona VARCHAR(20) DEFAULT 'NATURAL',
    ADD COLUMN IF NOT EXISTS direccion VARCHAR(255) DEFAULT '',
    ADD COLUMN IF NOT EXISTS telefono VARCHAR(40) DEFAULT '',
    ADD COLUMN IF NOT EXISTS email VARCHAR(150) DEFAULT '',
    ADD COLUMN IF NOT EXISTS ciudad VARCHAR(100) DEFAULT '',
    ADD COLUMN IF NOT EXISTS cupo_credito NUMERIC(14,2) DEFAULT 0.00,
    ADD COLUMN IF NOT EXISTS creado_en TIMESTAMPTZ DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_clientes_tenant ON public.clientes(tenant_id);

-- 3.4 Pedidos (Ventas) y Detalle de Pedidos
CREATE TABLE IF NOT EXISTS public.pedidos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    legacy_id VARCHAR(80),
    numero_orden VARCHAR(60) NOT NULL,
    fecha TIMESTAMPTZ DEFAULT NOW(),
    origen VARCHAR(30) NOT NULL DEFAULT 'POS',
    cliente_id UUID,
    bodega_id UUID,
    vendedor_id UUID,
    forma_pago VARCHAR(20) NOT NULL DEFAULT 'CONTADO',
    tipo_entrega VARCHAR(20) NOT NULL DEFAULT 'INMEDIATA',
    fecha_entrega DATE DEFAULT CURRENT_DATE,
    jornada VARCHAR(20) DEFAULT 'MANANA',
    estado VARCHAR(30) NOT NULL DEFAULT 'FACTURADO',
    subtotal NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    descuento_global_porcentaje NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    descuento_global_valor NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    total NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    idempotency_key UUID,
    observaciones TEXT,
    metadata JSONB DEFAULT '{}'::jsonb,
    activo BOOLEAN DEFAULT TRUE,
    creado_en TIMESTAMPTZ DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);
ALTER TABLE public.pedidos
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT public.get_tenant_id(),
    ADD COLUMN IF NOT EXISTS legacy_id VARCHAR(80),
    ADD COLUMN IF NOT EXISTS observaciones TEXT,
    ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS idx_pedidos_tenant ON public.pedidos(tenant_id, creado_en DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pedidos_tenant_idempotency
    ON public.pedidos(tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.detalle_pedidos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    pedido_id UUID NOT NULL REFERENCES public.pedidos(id) ON DELETE CASCADE,
    producto_id UUID,
    sku VARCHAR(80),
    nombre VARCHAR(200),
    lote_inventario_id UUID,
    cantidad NUMERIC(14,3) NOT NULL CHECK (cantidad > 0),
    precio_lista NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    descuento_porcentaje NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    precio_final NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    total_linea NUMERIC(14,2) NOT NULL DEFAULT 0.00
);
ALTER TABLE public.detalle_pedidos
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT public.get_tenant_id(),
    ADD COLUMN IF NOT EXISTS sku VARCHAR(80),
    ADD COLUMN IF NOT EXISTS nombre VARCHAR(200);
CREATE INDEX IF NOT EXISTS idx_detalle_pedidos_tenant ON public.detalle_pedidos(tenant_id, pedido_id);

-- 3.5 Movimientos de Inventario (Kardex Operativo)
CREATE TABLE IF NOT EXISTS public.inventario_movimientos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    tipo VARCHAR(40) NOT NULL,
    sku VARCHAR(80) NOT NULL,
    nombre_producto VARCHAR(200) NOT NULL DEFAULT '',
    producto_id UUID,
    bodega_origen_id UUID,
    bodega_destino_id UUID,
    cantidad NUMERIC(14,3) NOT NULL CHECK (cantidad > 0),
    lote VARCHAR(100) DEFAULT '',
    referencia_id VARCHAR(80),
    referencia_tipo VARCHAR(40),
    actor VARCHAR(120) NOT NULL DEFAULT 'sistema',
    notas TEXT,
    creado_en TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.inventario_movimientos
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT public.get_tenant_id();
CREATE INDEX IF NOT EXISTS idx_inventario_movimientos_tenant
    ON public.inventario_movimientos(tenant_id, creado_en DESC);

-- 3.6 Cartera (Cuentas por Cobrar) y Pagos
CREATE TABLE IF NOT EXISTS public.cartera_facturas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    legacy_id VARCHAR(80),
    cliente_id UUID,
    cliente_nombre VARCHAR(255) NOT NULL DEFAULT '',
    cliente_identificacion VARCHAR(40) NOT NULL DEFAULT '',
    fecha TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    fecha_vencimiento DATE,
    observaciones TEXT,
    total NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (total >= 0),
    saldo NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (saldo >= 0),
    pagado NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (pagado >= 0),
    estado VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'PARCIAL', 'PAGADA', 'ANULADA', 'VENCIDA')),
    idempotency_key UUID,
    creado_en TIMESTAMPTZ DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);
ALTER TABLE public.cartera_facturas
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT public.get_tenant_id(),
    ADD COLUMN IF NOT EXISTS legacy_id VARCHAR(80);
CREATE INDEX IF NOT EXISTS idx_cartera_facturas_tenant ON public.cartera_facturas(tenant_id, estado);

CREATE TABLE IF NOT EXISTS public.cartera_pagos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    factura_id UUID NOT NULL REFERENCES public.cartera_facturas(id) ON DELETE CASCADE,
    fecha TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    monto NUMERIC(14,2) NOT NULL CHECK (monto > 0),
    metodo VARCHAR(30) NOT NULL DEFAULT 'EFECTIVO',
    referencia_externa VARCHAR(120),
    recibido_por VARCHAR(120),
    notas TEXT,
    creado_en TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.cartera_pagos
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT public.get_tenant_id();
CREATE INDEX IF NOT EXISTS idx_cartera_pagos_tenant ON public.cartera_pagos(tenant_id, factura_id);

-- 3.7 Cotizaciones y Líneas
CREATE TABLE IF NOT EXISTS public.cotizaciones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    legacy_id VARCHAR(80),
    no VARCHAR(40) NOT NULL DEFAULT 'COT-001',
    cliente_id UUID,
    client_name VARCHAR(255) NOT NULL DEFAULT '',
    client_ident VARCHAR(40) DEFAULT '',
    client_type VARCHAR(40) DEFAULT '',
    origen_pedido VARCHAR(30) DEFAULT 'WHATSAPP',
    factura_electronica BOOLEAN DEFAULT false,
    forma_pago VARCHAR(30) DEFAULT 'CREDITO',
    descuento_global NUMERIC(14,2) DEFAULT 0,
    subtotal NUMERIC(14,2) NOT NULL DEFAULT 0,
    descuentos NUMERIC(14,2) DEFAULT 0,
    total NUMERIC(14,2) NOT NULL DEFAULT 0,
    estado VARCHAR(30) NOT NULL DEFAULT 'VIGENTE',
    observaciones TEXT,
    fecha VARCHAR(40) NOT NULL DEFAULT '',
    vencimiento VARCHAR(40),
    logistica JSONB,
    idempotency_key UUID,
    creado_en TIMESTAMPTZ DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);
ALTER TABLE public.cotizaciones
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT public.get_tenant_id(),
    ADD COLUMN IF NOT EXISTS legacy_id VARCHAR(80);
CREATE INDEX IF NOT EXISTS idx_cotizaciones_tenant ON public.cotizaciones(tenant_id, creado_en DESC);

CREATE TABLE IF NOT EXISTS public.cotizaciones_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    cotizacion_id UUID NOT NULL REFERENCES public.cotizaciones(id) ON DELETE CASCADE,
    producto_id UUID,
    sku VARCHAR(80) NOT NULL,
    nombre VARCHAR(255) NOT NULL DEFAULT '',
    cantidad NUMERIC(14,3) NOT NULL CHECK (cantidad > 0),
    cantidad_real NUMERIC(14,3),
    precio NUMERIC(14,2) NOT NULL CHECK (precio >= 0),
    descuento NUMERIC(14,2) DEFAULT 0,
    detalle TEXT DEFAULT '',
    listo BOOLEAN DEFAULT false,
    es_devolucion BOOLEAN DEFAULT false,
    devolucion_id VARCHAR(80) DEFAULT '',
    total_linea NUMERIC(14,2) GENERATED ALWAYS AS ((cantidad * precio) - descuento) STORED,
    creado_en TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.cotizaciones_items
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT public.get_tenant_id();
CREATE INDEX IF NOT EXISTS idx_cotizaciones_items_tenant ON public.cotizaciones_items(tenant_id, cotizacion_id);

-- 3.8 Cajas POS, Turnos POS y Borradores POS
CREATE TABLE IF NOT EXISTS public.cajas_pos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    bodega_id VARCHAR(60) NOT NULL DEFAULT '1',
    codigo VARCHAR(30) NOT NULL,
    nombre VARCHAR(120) NOT NULL,
    tipo VARCHAR(20) NOT NULL DEFAULT 'POS' CHECK (tipo IN ('POS', 'MENOR', 'MAYOR', 'MOVIL')),
    tope_efectivo_maximo NUMERIC(14,2) NOT NULL DEFAULT 1500000.00,
    modo_arqueo_ciego BOOLEAN NOT NULL DEFAULT TRUE,
    umbral_tolerancia_ajuste NUMERIC(10,2) NOT NULL DEFAULT 5000.00,
    activa BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_cajas_pos_empresa_codigo UNIQUE (empresa_id, codigo)
);
CREATE INDEX IF NOT EXISTS idx_cajas_pos_empresa_v2 ON public.cajas_pos(empresa_id);

CREATE TABLE IF NOT EXISTS public.turnos_pos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    caja_id UUID NOT NULL REFERENCES public.cajas_pos(id) ON DELETE RESTRICT,
    cajero_id UUID,
    cajero_nombre VARCHAR(120) NOT NULL,
    consecutivo_turno VARCHAR(40) NOT NULL,
    fecha_apertura TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    fecha_cierre TIMESTAMPTZ,
    base_inicial NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    total_efectivo NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    total_nequi NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    total_daviplata NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    total_qr_bancolombia NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    total_tarjeta NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    total_credito NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    total_ingresos_adicionales NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    total_retiros_parciales NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    saldo_real_declarado NUMERIC(14,2),
    diferencia NUMERIC(14,2),
    tipo_descuadre VARCHAR(30),
    justificacion_descuadre TEXT,
    estado VARCHAR(20) NOT NULL DEFAULT 'ABIERTO' CHECK (estado IN ('ABIERTO', 'CERRADO', 'AUDITADO')),
    supervisor_cierre_id UUID,
    supervisor_nombre VARCHAR(120),
    observaciones TEXT,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_turnos_pos_empresa_estado ON public.turnos_pos(empresa_id, estado);

CREATE TABLE IF NOT EXISTS public.pos_drafts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    cajero_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    cajero_nombre VARCHAR(120),
    alias VARCHAR(120) NOT NULL DEFAULT 'Borrador Mostrador',
    cliente_id UUID,
    lineas JSONB NOT NULL DEFAULT '[]'::jsonb,
    descuento_global NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    total_estimado NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    estado VARCHAR(20) NOT NULL DEFAULT 'EN_ESPERA' CHECK (estado IN ('EN_ESPERA', 'RECUPERADO', 'DESCARTADO')),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '48 hours'),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pos_drafts_empresa ON public.pos_drafts(empresa_id, estado);

-- 3.9 Contabilidad (Partida Doble)
CREATE TABLE IF NOT EXISTS public.accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_accounts_tenant_code UNIQUE (tenant_id, code)
);
ALTER TABLE public.accounts
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT public.get_tenant_id();
CREATE INDEX IF NOT EXISTS idx_accounts_tenant ON public.accounts(tenant_id);

CREATE TABLE IF NOT EXISTS public.ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL DEFAULT public.get_tenant_id(),
    account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
    reference_type TEXT NOT NULL,
    reference_id TEXT NOT NULL,
    debit NUMERIC(14,2) DEFAULT 0,
    credit NUMERIC(14,2) DEFAULT 0,
    description TEXT,
    branch_id TEXT NOT NULL DEFAULT '1',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by TEXT NOT NULL DEFAULT 'sistema'
);
ALTER TABLE public.ledger_entries
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT public.get_tenant_id();
CREATE INDEX IF NOT EXISTS idx_ledger_entries_tenant ON public.ledger_entries(tenant_id, created_at DESC);

-- ==============================================================================
-- 4. RLS ESTRICTO MULTI-TENANT EN TODAS LAS TABLAS RECONCILIADAS
-- ==============================================================================
ALTER TABLE public.productos_catalogo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.productos_precios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bodegas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_bodegas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.detalle_pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventario_movimientos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cartera_facturas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cartera_pagos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cotizaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cotizaciones_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cajas_pos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.turnos_pos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    v_tbl TEXT;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY[
        'productos_catalogo',
        'productos_precios',
        'bodegas',
        'stock_bodegas',
        'clientes',
        'pedidos',
        'detalle_pedidos',
        'inventario_movimientos',
        'cartera_facturas',
        'cartera_pagos',
        'cotizaciones',
        'cotizaciones_items',
        'accounts',
        'ledger_entries'
    ]
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS p_%I_tenant_isolation ON public.%I', v_tbl, v_tbl);
        EXECUTE format(
            'CREATE POLICY p_%I_tenant_isolation ON public.%I FOR ALL TO authenticated ' ||
            'USING (public.user_belongs_to_tenant(tenant_id)) ' ||
            'WITH CHECK (public.user_belongs_to_tenant(tenant_id))',
            v_tbl, v_tbl
        );
    END LOOP;
END $$;

DROP POLICY IF EXISTS p_cajas_pos_tenant ON public.cajas_pos;
CREATE POLICY p_cajas_pos_tenant ON public.cajas_pos
    FOR ALL TO authenticated
    USING (public.user_belongs_to_tenant(empresa_id))
    WITH CHECK (public.user_belongs_to_tenant(empresa_id));

DROP POLICY IF EXISTS p_turnos_pos_tenant ON public.turnos_pos;
CREATE POLICY p_turnos_pos_tenant ON public.turnos_pos
    FOR ALL TO authenticated
    USING (public.user_belongs_to_tenant(empresa_id))
    WITH CHECK (public.user_belongs_to_tenant(empresa_id));

DROP POLICY IF EXISTS p_pos_drafts_tenant_isolation ON public.pos_drafts;
CREATE POLICY p_pos_drafts_tenant_isolation ON public.pos_drafts
    FOR ALL TO authenticated
    USING (public.user_belongs_to_tenant(empresa_id))
    WITH CHECK (public.user_belongs_to_tenant(empresa_id));

-- ==============================================================================
-- 5. CORRECCIÓN DE FUGA RLS EN movimientos_pos_caja Y SOPORTE pos_prefacturas
-- ==============================================================================
ALTER TABLE IF EXISTS public.movimientos_pos_caja ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_movimientos_pos_tenant ON public.movimientos_pos_caja;
CREATE POLICY p_movimientos_pos_tenant ON public.movimientos_pos_caja
    FOR ALL TO authenticated
    USING (public.user_belongs_to_tenant(empresa_id))
    WITH CHECK (public.user_belongs_to_tenant(empresa_id));

-- Soporte multi-vendedor en kiosko compartido sobre pos_prefacturas manteniendo enum estricto
ALTER TABLE IF EXISTS public.pos_prefacturas
    ADD COLUMN IF NOT EXISTS vendedor_codigo TEXT;

DO $$
DECLARE
    v_con RECORD;
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'pos_prefacturas') THEN
        FOR v_con IN
            SELECT conname
            FROM pg_constraint
            WHERE conrelid = 'public.pos_prefacturas'::regclass
              AND contype = 'c'
              AND pg_get_constraintdef(oid) ILIKE '%estado%'
        LOOP
            EXECUTE format('ALTER TABLE public.pos_prefacturas DROP CONSTRAINT IF EXISTS %I', v_con.conname);
        END LOOP;

        ALTER TABLE public.pos_prefacturas
            ADD CONSTRAINT chk_pos_prefacturas_estado_canonical CHECK (
                estado IN ('PENDIENTE_COBRO', 'EN_COBRO', 'PAGADA', 'DESPACHADA', 'ANULADA')
            );

        DROP POLICY IF EXISTS rls_pos_prefacturas_select ON public.pos_prefacturas;
        CREATE POLICY rls_pos_prefacturas_select ON public.pos_prefacturas
            FOR SELECT TO authenticated
            USING (public.user_belongs_to_tenant(tenant_id));

        DROP POLICY IF EXISTS rls_pos_prefacturas_insert ON public.pos_prefacturas;
        CREATE POLICY rls_pos_prefacturas_insert ON public.pos_prefacturas
            FOR INSERT TO authenticated
            WITH CHECK (
                public.user_belongs_to_tenant(tenant_id)
                AND (vendedor_id = auth.uid() OR vendedor_codigo IS NOT NULL)
            );

        DROP POLICY IF EXISTS rls_pos_prefacturas_update ON public.pos_prefacturas;
        CREATE POLICY rls_pos_prefacturas_update ON public.pos_prefacturas
            FOR UPDATE TO authenticated
            USING (public.user_belongs_to_tenant(tenant_id))
            WITH CHECK (public.user_belongs_to_tenant(tenant_id));
    END IF;
END $$;

-- ==============================================================================
-- 6. RECONCILIACIÓN DE RPCs PARA BORRADORES POS (pos_drafts)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.manage_pos_draft(
    p_draft_id UUID DEFAULT NULL,
    p_alias VARCHAR(120) DEFAULT 'Borrador Mostrador',
    p_cliente_id UUID DEFAULT NULL,
    p_lineas JSONB DEFAULT '[]'::jsonb,
    p_descuento_global NUMERIC DEFAULT 0.00,
    p_total_estimado NUMERIC DEFAULT 0.00,
    p_cajero_nombre VARCHAR(120) DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_tenant_id UUID;
    v_actor_id UUID;
    v_draft_uuid UUID;
BEGIN
    v_actor_id := auth.uid();
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Usuario no autenticado para gestionar borradores POS';
    END IF;

    v_tenant_id := public.get_current_empresa_id();
    IF v_tenant_id IS NULL OR NOT public.user_belongs_to_tenant(v_tenant_id) THEN
        RAISE EXCEPTION 'Tenant activo inválido o sin membresía autorizada';
    END IF;

    IF p_lineas IS NULL OR jsonb_typeof(p_lineas) <> 'array' THEN
        RAISE EXCEPTION 'p_lineas debe ser un arreglo JSONB válido';
    END IF;

    IF p_draft_id IS NOT NULL THEN
        PERFORM id
        FROM public.pos_drafts
        WHERE id = p_draft_id
          AND empresa_id = v_tenant_id
        FOR UPDATE NOWAIT;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Borrador % no encontrado para el tenant activo', p_draft_id;
        END IF;

        UPDATE public.pos_drafts
        SET alias = COALESCE(NULLIF(trim(p_alias), ''), alias),
            cliente_id = p_cliente_id,
            lineas = p_lineas,
            descuento_global = GREATEST(0, LEAST(100, COALESCE(p_descuento_global, 0.00))),
            total_estimado = GREATEST(0, COALESCE(p_total_estimado, 0.00)),
            cajero_id = COALESCE(v_actor_id, cajero_id),
            cajero_nombre = COALESCE(p_cajero_nombre, cajero_nombre),
            estado = 'EN_ESPERA',
            expires_at = NOW() + INTERVAL '48 hours',
            actualizado_en = NOW()
        WHERE id = p_draft_id
          AND empresa_id = v_tenant_id
        RETURNING id INTO v_draft_uuid;

        RETURN v_draft_uuid;
    END IF;

    INSERT INTO public.pos_drafts (
        empresa_id,
        cajero_id,
        cajero_nombre,
        alias,
        cliente_id,
        lineas,
        descuento_global,
        total_estimado,
        estado,
        expires_at
    ) VALUES (
        v_tenant_id,
        v_actor_id,
        p_cajero_nombre,
        COALESCE(NULLIF(trim(p_alias), ''), 'Borrador Mostrador'),
        p_cliente_id,
        p_lineas,
        GREATEST(0, LEAST(100, COALESCE(p_descuento_global, 0.00))),
        GREATEST(0, COALESCE(p_total_estimado, 0.00)),
        'EN_ESPERA',
        NOW() + INTERVAL '48 hours'
    )
    RETURNING id INTO v_draft_uuid;

    RETURN v_draft_uuid;
EXCEPTION
    WHEN lock_not_available THEN
        RAISE EXCEPTION 'El borrador POS está siendo modificado en otra terminal';
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_pos_draft(
    p_draft_id UUID,
    p_nuevo_estado VARCHAR(20)
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_tenant_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Usuario no autenticado';
    END IF;

    v_tenant_id := public.get_current_empresa_id();
    IF v_tenant_id IS NULL OR NOT public.user_belongs_to_tenant(v_tenant_id) THEN
        RAISE EXCEPTION 'Tenant activo inválido o sin membresía autorizada';
    END IF;

    IF p_nuevo_estado NOT IN ('RECUPERADO', 'DESCARTADO') THEN
        RAISE EXCEPTION 'Estado inválido para resolución de borrador: %', p_nuevo_estado;
    END IF;

    PERFORM id
    FROM public.pos_drafts
    WHERE id = p_draft_id
      AND empresa_id = v_tenant_id
    FOR UPDATE NOWAIT;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    UPDATE public.pos_drafts
    SET estado = p_nuevo_estado,
        actualizado_en = NOW()
    WHERE id = p_draft_id
      AND empresa_id = v_tenant_id;

    RETURN TRUE;
EXCEPTION
    WHEN lock_not_available THEN
        RAISE EXCEPTION 'El borrador POS está bloqueado por otra caja';
END;
$$;

REVOKE ALL ON FUNCTION public.manage_pos_draft(UUID, VARCHAR, UUID, JSONB, NUMERIC, NUMERIC, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.manage_pos_draft(UUID, VARCHAR, UUID, JSONB, NUMERIC, NUMERIC, VARCHAR) TO authenticated;
REVOKE ALL ON FUNCTION public.resolve_pos_draft(UUID, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_pos_draft(UUID, VARCHAR) TO authenticated;

-- ==============================================================================
-- 7. IDEMPOTENCIA Y SEGURIDAD TENANT EN registrar_venta_pos_concurrente
-- ==============================================================================
ALTER TABLE IF EXISTS public.movimientos_pos_caja
    ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_movimientos_pos_caja_idempotency
    ON public.movimientos_pos_caja(empresa_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.registrar_venta_pos_concurrente(
    p_payload JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_tenant_id UUID;
    v_turno_id UUID;
    v_terminal_id VARCHAR(20);
    v_vendedor_id UUID;
    v_vendedor_nombre VARCHAR(120);
    v_monto_total NUMERIC(14, 2);
    v_items JSONB;
    v_pagos JSONB;
    v_item JSONB;
    v_pago JSONB;
    v_idempotency_key TEXT;

    v_existing_mov RECORD;
    v_session RECORD;
    v_seq_val BIGINT;
    v_consecutivo_factura VARCHAR(40);
    v_venta_id VARCHAR(50);
    v_movimiento_id UUID;

    v_stock_actual NUMERIC(14, 3);
    v_efectivo_total NUMERIC(14, 2) := 0.00;
    v_electronico_total NUMERIC(14, 2) := 0.00;
    v_metodo_principal VARCHAR(25) := 'EFECTIVO';
BEGIN
    v_tenant_id := COALESCE(
        NULLIF(p_payload ->> 'tenantId', '')::UUID,
        public.get_current_empresa_id()
    );

    IF v_tenant_id IS NULL THEN
        RETURN jsonb_build_object(
            'ok', false,
            'error', 'Tenant activo inválido para registrar venta POS',
            'codigoError', 'TENANT_INVALIDO'
        );
    END IF;

    IF auth.uid() IS NOT NULL AND NOT public.user_belongs_to_tenant(v_tenant_id) THEN
        RETURN jsonb_build_object(
            'ok', false,
            'error', 'Acceso denegado: el usuario no pertenece al tenant',
            'codigoError', 'FORBIDDEN'
        );
    END IF;

    v_turno_id := NULLIF(p_payload ->> 'turnoId', '')::UUID;
    v_terminal_id := COALESCE(NULLIF(p_payload ->> 'terminalId', ''), 'TERMINAL_1');
    v_vendedor_id := COALESCE(NULLIF(p_payload ->> 'vendedorId', '')::UUID, auth.uid());
    v_vendedor_nombre := COALESCE(NULLIF(p_payload ->> 'vendedorNombre', ''), 'VENDEDOR');
    v_monto_total := COALESCE((p_payload ->> 'montoTotal')::NUMERIC(14, 2), 0.00);
    v_items := p_payload -> 'items';
    v_pagos := p_payload -> 'pagos';
    v_idempotency_key := NULLIF(
        TRIM(COALESCE(p_payload ->> 'idempotencyKey', p_payload ->> 'idempotency_key', '')),
        ''
    );

    -- Deduplicación idempotente antes de descontar inventario o generar consecutivo
    IF v_idempotency_key IS NOT NULL THEN
        SELECT id, consecutivo_comprobante, referencia_venta_id, terminal_id, vendedor_id, monto
        INTO v_existing_mov
        FROM public.movimientos_pos_caja
        WHERE empresa_id = v_tenant_id
          AND idempotency_key = v_idempotency_key
        LIMIT 1;

        IF FOUND THEN
            RETURN jsonb_build_object(
                'ok', true,
                'idempotent', true,
                'consecutivoFactura', v_existing_mov.consecutivo_comprobante,
                'ventaId', v_existing_mov.referencia_venta_id,
                'movimientoId', v_existing_mov.id,
                'terminalId', v_existing_mov.terminal_id,
                'vendedorId', v_existing_mov.vendedor_id,
                'montoTotal', v_existing_mov.monto
            );
        END IF;
    END IF;

    -- Validación 1: Verificar y bloquear la Sesión de Caja Central (SELECT FOR UPDATE)
    IF v_turno_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'pos_sessions'
    ) THEN
        SELECT * INTO v_session
        FROM public.pos_sessions
        WHERE id = v_turno_id
        FOR UPDATE;

        IF FOUND AND v_session.status != 'OPEN' THEN
            RETURN jsonb_build_object(
                'ok', false,
                'error', 'La sesión de caja central no está abierta',
                'codigoError', 'CAJA_CERRADA'
            );
        END IF;
    END IF;

    -- Validación 2: Control de Stock Pesimista por Producto si existe tabla productos
    IF v_items IS NOT NULL AND jsonb_typeof(v_items) = 'array' AND jsonb_array_length(v_items) > 0 THEN
        FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
        LOOP
            IF EXISTS (
                SELECT 1 FROM information_schema.tables
                WHERE table_schema = 'public' AND table_name = 'productos'
            ) AND NULLIF(v_item ->> 'productoId', '') IS NOT NULL THEN
                SELECT COALESCE(stock_actual, 0) INTO v_stock_actual
                FROM public.productos
                WHERE id = (v_item ->> 'productoId')::UUID
                FOR UPDATE;

                IF FOUND AND v_stock_actual < COALESCE((v_item ->> 'cantidad')::NUMERIC, 0) THEN
                    RETURN jsonb_build_object(
                        'ok', false,
                        'error', 'Stock insuficiente para el producto: ' || COALESCE(v_item ->> 'nombre', 'Producto'),
                        'codigoError', 'STOCK_INSUFICIENTE'
                    );
                END IF;

                IF FOUND THEN
                    UPDATE public.productos
                    SET stock_actual = stock_actual - COALESCE((v_item ->> 'cantidad')::NUMERIC, 0)
                    WHERE id = (v_item ->> 'productoId')::UUID;
                END IF;
            END IF;
        END LOOP;
    END IF;

    -- Generar consecutivo atómico libre de colisiones
    v_seq_val := nextval('public.seq_pos_factura');
    v_consecutivo_factura := 'FAC-' || LPAD(v_seq_val::TEXT, 6, '0');
    v_venta_id := 'vta-' || LOWER(v_terminal_id) || '-' || v_seq_val::TEXT;

    -- Procesar desglose de pagos
    IF v_pagos IS NOT NULL AND jsonb_typeof(v_pagos) = 'array' AND jsonb_array_length(v_pagos) > 0 THEN
        FOR v_pago IN SELECT * FROM jsonb_array_elements(v_pagos)
        LOOP
            IF (v_pago ->> 'metodoPago') = 'EFECTIVO' THEN
                v_efectivo_total := v_efectivo_total + COALESCE((v_pago ->> 'monto')::NUMERIC, 0);
            ELSE
                v_electronico_total := v_electronico_total + COALESCE((v_pago ->> 'monto')::NUMERIC, 0);
            END IF;
            v_metodo_principal := COALESCE(v_pago ->> 'metodoPago', v_metodo_principal);
        END LOOP;
    ELSE
        v_efectivo_total := v_monto_total;
    END IF;

    -- Inserción en el libro de movimientos de caja (Ledger Inmutable) con idempotency_key
    BEGIN
        INSERT INTO public.movimientos_pos_caja (
            empresa_id,
            turno_id,
            session_id,
            tipo_movimiento,
            metodo_pago,
            monto,
            consecutivo_comprobante,
            referencia_venta_id,
            concepto,
            terminal_id,
            vendedor_id,
            vendedor_nombre,
            autorizado_por,
            idempotency_key
        ) VALUES (
            v_tenant_id,
            v_turno_id,
            v_turno_id,
            'VENTA',
            v_metodo_principal,
            v_monto_total,
            v_consecutivo_factura,
            v_venta_id,
            'Venta POS ' || v_consecutivo_factura || ' (' || v_terminal_id || ')',
            v_terminal_id,
            v_vendedor_id,
            v_vendedor_nombre,
            v_vendedor_nombre,
            v_idempotency_key
        ) RETURNING id INTO v_movimiento_id;
    EXCEPTION WHEN unique_violation THEN
        IF v_idempotency_key IS NOT NULL THEN
            SELECT id, consecutivo_comprobante, referencia_venta_id, terminal_id, vendedor_id, monto
            INTO v_existing_mov
            FROM public.movimientos_pos_caja
            WHERE empresa_id = v_tenant_id
              AND idempotency_key = v_idempotency_key
            LIMIT 1;

            IF FOUND THEN
                RETURN jsonb_build_object(
                    'ok', true,
                    'idempotent', true,
                    'consecutivoFactura', v_existing_mov.consecutivo_comprobante,
                    'ventaId', v_existing_mov.referencia_venta_id,
                    'movimientoId', v_existing_mov.id,
                    'terminalId', v_existing_mov.terminal_id,
                    'vendedorId', v_existing_mov.vendedor_id,
                    'montoTotal', v_existing_mov.monto
                );
            END IF;
        END IF;
        RAISE;
    END;

    -- Actualización de la expectativa de efectivo en pos_sessions si existe
    IF v_turno_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'pos_sessions'
    ) AND v_session.id IS NOT NULL THEN
        UPDATE public.pos_sessions
        SET expected_cash = expected_cash + v_efectivo_total
        WHERE id = v_turno_id;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'idempotent', false,
        'consecutivoFactura', v_consecutivo_factura,
        'ventaId', v_venta_id,
        'movimientoId', v_movimiento_id,
        'terminalId', v_terminal_id,
        'vendedorId', v_vendedor_id,
        'montoTotal', v_monto_total,
        'efectivoAfectado', v_efectivo_total,
        'electronicoAfectado', v_electronico_total,
        'nuevoSaldoEsperado', COALESCE(v_session.expected_cash, 0) + v_efectivo_total
    );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_venta_pos_concurrente(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_venta_pos_concurrente(JSONB) TO authenticated;
