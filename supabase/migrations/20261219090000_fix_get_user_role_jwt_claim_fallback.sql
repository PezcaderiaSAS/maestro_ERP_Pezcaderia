-- Align public.get_user_role() with Supabase JWT app_metadata.role fallback
-- Preserves RETURNS character varying and hardens search_path.
CREATE OR REPLACE FUNCTION public.get_user_role()
  RETURNS character varying
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = public, pg_temp
AS $function$
BEGIN
    RETURN COALESCE(
        NULLIF(auth.jwt() -> 'app_metadata' ->> 'user_role', ''),
        NULLIF(auth.jwt() -> 'app_metadata' ->> 'role', ''),
        'operator'
    );
EXCEPTION
    WHEN OTHERS THEN
        RETURN 'operator';
END;
$function$;

-- Idempotent legal_consents_audit table used by ConsentGateModal (eliminates GET/POST 404s)
CREATE TABLE IF NOT EXISTS public.legal_consents_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid,
  user_id uuid NOT NULL,
  regulation text NOT NULL,
  version_politica text NOT NULL,
  status text NOT NULL,
  user_agent text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_legal_consents_audit_user_policy_status
  ON public.legal_consents_audit (user_id, version_politica, status);

ALTER TABLE public.legal_consents_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_legal_consents_audit_select_own ON public.legal_consents_audit;
CREATE POLICY p_legal_consents_audit_select_own
  ON public.legal_consents_audit
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS p_legal_consents_audit_insert_own ON public.legal_consents_audit;
CREATE POLICY p_legal_consents_audit_insert_own
  ON public.legal_consents_audit
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

GRANT SELECT, INSERT ON public.legal_consents_audit TO authenticated;
