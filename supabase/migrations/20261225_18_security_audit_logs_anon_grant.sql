-- ============================================================================
-- NPware Pro — Security Audit Logs Anon Grant (Local Dev SSN Audit Parity)
--   Grants SELECT and INSERT on public.security_audit_logs to anon so
--   local dev mode matches existing RLS policies (TO authenticated, anon).
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.security_audit_logs TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
