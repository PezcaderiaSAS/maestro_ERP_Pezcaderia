// supabase/functions/cache-proxy/index.ts
// T-053-14: Edge Function Proxy L3 para Upstash Redis con validación JWT, aislamiento multi-tenant
// y cero exposición de credenciales UPSTASH_* al navegador.

// @ts-ignore: Deno runtime imports
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
// @ts-ignore: Deno runtime imports
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface CacheProxyRequest {
  action: 'GET' | 'SET' | 'DEL';
  key: string;
  value?: unknown;
  ttlSeconds?: number;
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'JWT requerido' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // @ts-ignore: Deno.env
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    // @ts-ignore: Deno.env
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    // @ts-ignore: Deno.env
    const upstashUrl = Deno.env.get('UPSTASH_REDIS_REST_URL') ?? '';
    // @ts-ignore: Deno.env
    const upstashToken = Deno.env.get('UPSTASH_REDIS_REST_TOKEN') ?? '';

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'JWT inválido o expirado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const tenantId =
      (user.app_metadata?.tenant_id as string | undefined) ||
      (user.user_metadata?.tenant_id as string | undefined);

    if (!tenantId) {
      return new Response(JSON.stringify({ error: 'tenant_id ausente en JWT' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = (await req.json()) as CacheProxyRequest;
    if (!body?.key || typeof body.key !== 'string') {
      return new Response(JSON.stringify({ error: 'Clave de caché inválida' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!upstashUrl || !upstashToken) {
      return new Response(JSON.stringify({ hit: false, value: null, degraded: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Aislamiento estricto por tenant_id
    const scopedKey = `tenant:${tenantId}:${body.key}`;
    const headers = {
      Authorization: `Bearer ${upstashToken}`,
      'Content-Type': 'application/json',
    };

    if (body.action === 'GET') {
      const resp = await fetch(`${upstashUrl}/get/${encodeURIComponent(scopedKey)}`, { headers });
      const json = await resp.json();
      const raw = json?.result;
      return new Response(
        JSON.stringify({ hit: raw !== null && raw !== undefined, value: raw ? JSON.parse(raw) : null }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (body.action === 'SET') {
      const ttl = Math.max(5, Math.min(body.ttlSeconds ?? 60, 3600));
      const serialized = JSON.stringify(body.value ?? null);
      await fetch(`${upstashUrl}/set/${encodeURIComponent(scopedKey)}/${encodeURIComponent(serialized)}/EX/${ttl}`, {
        method: 'POST',
        headers,
      });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.action === 'DEL') {
      await fetch(`${upstashUrl}/del/${encodeURIComponent(scopedKey)}`, {
        method: 'POST',
        headers,
      });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Acción no soportada' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || 'Error interno en cache-proxy' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
