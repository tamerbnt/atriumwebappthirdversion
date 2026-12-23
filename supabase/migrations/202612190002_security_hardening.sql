-- Atrium Security Hardening Migration (2026-12-19)
-- 1. Enforce raster-only uploads on public 'site-assets' bucket (block image/svg+xml).
-- 2. Enforce explicit file_size_limit and allowed_mime_types on private storage buckets.
-- 3. Create public.server_security_rate_limits locked strictly to service_role for persistent lockouts.

DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    -- Public website asset bucket: raster images ONLY (no SVG)
    UPDATE storage.buckets
       SET public = true,
           file_size_limit = 10485760, -- 10 MB
           allowed_mime_types = ARRAY[
             'image/jpeg',
             'image/png',
             'image/webp',
             'image/avif'
           ]::text[]
     WHERE id = 'site-assets';

    -- Private legal vault (15 MB)
    UPDATE storage.buckets
       SET public = false,
           file_size_limit = 15728640, -- 15 MB
           allowed_mime_types = ARRAY[
             'application/pdf',
             'image/png',
             'image/jpeg',
             'image/webp',
             'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
             'text/plain'
           ]::text[]
     WHERE id = 'legal-vault';

    -- Private logistics proof-of-delivery (10 MB)
    UPDATE storage.buckets
       SET public = false,
           file_size_limit = 10485760, -- 10 MB
           allowed_mime_types = ARRAY[
             'image/jpeg',
             'image/png',
             'image/webp',
             'application/pdf'
           ]::text[]
     WHERE id = 'logistics-pod';

    -- Private BTP site photos (15 MB)
    UPDATE storage.buckets
       SET public = false,
           file_size_limit = 15728640, -- 15 MB
           allowed_mime_types = ARRAY[
             'image/jpeg',
             'image/png',
             'image/webp',
             'application/pdf'
           ]::text[]
     WHERE id = 'btp-site-photos';

    -- Private expense receipts (5 MB)
    UPDATE storage.buckets
       SET public = false,
           file_size_limit = 5242880, -- 5 MB
           allowed_mime_types = ARRAY[
             'image/jpeg',
             'image/png',
             'image/webp',
             'application/pdf'
           ]::text[]
     WHERE id = 'expense-receipts';

    -- Private BAT print deliverables (25 MB)
    UPDATE storage.buckets
       SET public = false,
           file_size_limit = 26214400, -- 25 MB
           allowed_mime_types = ARRAY[
             'application/pdf',
             'image/png',
             'image/jpeg',
             'image/tiff',
             'image/svg+xml',
             'application/postscript',
             'application/illustrator'
           ]::text[]
     WHERE id = 'bat-deliverables';

    -- Private general platform attachments (25 MB)
    UPDATE storage.buckets
       SET public = false,
           file_size_limit = 26214400, -- 25 MB
           allowed_mime_types = ARRAY[
             'application/pdf',
             'image/jpeg',
             'image/png',
             'image/webp',
             'image/tiff',
             'image/svg+xml',
             'application/postscript',
             'application/illustrator',
             'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
             'text/plain'
           ]::text[]
     WHERE id = 'platform-attachments';
  END IF;
END $$;

-- Persistent server-side security rate limits & lockouts (service_role only)
CREATE TABLE IF NOT EXISTS public.server_security_rate_limits (
  scope_key text PRIMARY KEY,
  failures integer NOT NULL DEFAULT 0,
  locked_until timestamptz NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.server_security_rate_limits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.server_security_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.server_security_rate_limits TO service_role;

CREATE INDEX IF NOT EXISTS idx_server_security_rate_limits_locked_until
  ON public.server_security_rate_limits (locked_until)
  WHERE locked_until IS NOT NULL;
