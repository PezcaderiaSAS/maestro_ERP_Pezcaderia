-- Seed 1 Vendedor (LuisEduardoJosase@gmail.com) and 1 Cajero (YuraniGalvisJosase@gmail.com)
-- for Ferretería Josase S.A.S. (tenant-03: 877a86a9-2828-56ca-bbec-3ecfed673951).
-- Idempotent: safe to re-run in Supabase SQL Editor (scuhyfvnnkuivruiaxqx).
-- Dev password for both test accounts: 123456

DO $$
DECLARE
  v_tenant_id CONSTANT uuid := '877a86a9-2828-56ca-bbec-3ecfed673951'::uuid;
  v_instance_id CONSTANT uuid := '00000000-0000-0000-0000-000000000000'::uuid;
  v_rec record;
  v_user_id uuid;
  v_encrypted_pw text;
BEGIN
  FOR v_rec IN
    SELECT *
    FROM (VALUES
      (
        'luiseduardojosase@gmail.com',
        'vendedor',
        'VENDEDOR',
        'LUIS EDUARDO BANQUEZ MEJIA',
        '1050548644',
        '3185660739'
      ),
      (
        'yuranigalvisjosase@gmail.com',
        'cajero',
        'FACTURADOR',
        'LADY YURANI GALVIS GALVIS',
        '1005369392',
        '3164696581'
      )
    ) AS t(email, role_lower, role_upper, nombre, identificacion, telefono)
  LOOP
    v_encrypted_pw := extensions.crypt('123456', extensions.gen_salt('bf'));

    SELECT id INTO v_user_id
    FROM auth.users
    WHERE lower(email) = lower(v_rec.email)
    LIMIT 1;

    IF v_user_id IS NULL THEN
      v_user_id := gen_random_uuid();

      INSERT INTO auth.users (
        instance_id,
        id,
        aud,
        role,
        email,
        encrypted_password,
        email_confirmed_at,
        raw_app_meta_data,
        raw_user_meta_data,
        created_at,
        updated_at,
        confirmation_token,
        recovery_token,
        email_change_token_new,
        email_change
      ) VALUES (
        v_instance_id,
        v_user_id,
        'authenticated',
        'authenticated',
        lower(v_rec.email),
        v_encrypted_pw,
        now(),
        jsonb_build_object(
          'provider', 'email',
          'providers', jsonb_build_array('email'),
          'tenant_id', v_tenant_id::text,
          'role', v_rec.role_lower,
          'user_role', v_rec.role_lower
        ),
        jsonb_build_object(
          'full_name', v_rec.nombre,
          'role', v_rec.role_lower,
          'tenant_id', v_tenant_id::text,
          'must_change_password', false
        ),
        now(),
        now(),
        '',
        '',
        '',
        ''
      );
    ELSE
      UPDATE auth.users
      SET
        encrypted_password = v_encrypted_pw,
        email_confirmed_at = COALESCE(email_confirmed_at, now()),
        raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object(
          'provider', 'email',
          'providers', jsonb_build_array('email'),
          'tenant_id', v_tenant_id::text,
          'role', v_rec.role_lower,
          'user_role', v_rec.role_lower
        ),
        raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
          'full_name', v_rec.nombre,
          'role', v_rec.role_lower,
          'tenant_id', v_tenant_id::text,
          'must_change_password', false
        ),
        confirmation_token = COALESCE(confirmation_token, ''),
        recovery_token = COALESCE(recovery_token, ''),
        email_change_token_new = COALESCE(email_change_token_new, ''),
        email_change = COALESCE(email_change, ''),
        updated_at = now()
      WHERE id = v_user_id;
    END IF;

    -- GoTrue identity row (omits generated `email` column)
    IF NOT EXISTS (
      SELECT 1 FROM auth.identities
      WHERE user_id = v_user_id AND provider = 'email'
    ) THEN
      INSERT INTO auth.identities (
        id,
        provider_id,
        user_id,
        identity_data,
        provider,
        last_sign_in_at,
        created_at,
        updated_at
      ) VALUES (
        gen_random_uuid(),
        v_user_id::text,
        v_user_id,
        jsonb_build_object(
          'sub', v_user_id::text,
          'email', lower(v_rec.email),
          'email_verified', true,
          'phone_verified', false
        ),
        'email',
        now(),
        now(),
        now()
      );
    END IF;

    -- Multi-tenant RBAC membership
    INSERT INTO public.tenant_memberships (
      tenant_id,
      user_id,
      role,
      status,
      is_owner,
      nombre,
      email,
      identificacion,
      telefono,
      must_change_password
    ) VALUES (
      v_tenant_id,
      v_user_id,
      v_rec.role_lower,
      'active',
      false,
      v_rec.nombre,
      lower(v_rec.email),
      v_rec.identificacion,
      v_rec.telefono,
      false
    )
    ON CONFLICT (tenant_id, user_id) DO UPDATE SET
      role = EXCLUDED.role,
      status = 'active',
      is_owner = false,
      nombre = EXCLUDED.nombre,
      email = EXCLUDED.email,
      identificacion = EXCLUDED.identificacion,
      telefono = EXCLUDED.telefono,
      must_change_password = false;

    -- Operational tercero & usuario records (keeps existing user-josase-02 untouched)
    INSERT INTO public.terceros (
      id,
      tipo_persona,
      tipo_identificacion,
      identificacion,
      nombre_razon_social,
      activo
    ) VALUES (
      v_user_id,
      'NATURAL',
      'CC',
      v_rec.identificacion,
      v_rec.nombre,
      true
    )
    ON CONFLICT DO NOTHING;

    INSERT INTO public.usuarios (id, empresa_id, rol, activo)
    SELECT v_user_id, v_tenant_id, v_rec.role_upper, true
    WHERE EXISTS (SELECT 1 FROM public.terceros WHERE id = v_user_id)
    ON CONFLICT DO NOTHING;
  END LOOP;
END;
$$;
