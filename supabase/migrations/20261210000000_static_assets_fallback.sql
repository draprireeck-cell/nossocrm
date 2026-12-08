-- =============================================================================
-- Arquivos estáticos do front-end servidos pelo banco (fallback de publicação).
--
-- Usado só quando o Worker do Cloudflare é publicado sem o binding ASSETS
-- (STATIC_SOURCE=supabase em worker/entry.ts). Os arquivos são públicos por
-- natureza (JS/CSS/fontes do site); a tabela fica fechada e a leitura passa
-- pela função abaixo, somente por caminho exato.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.static_assets (
  path text PRIMARY KEY,
  content_type text NOT NULL,
  body_b64 text NOT NULL,
  build_id text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.static_assets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.static_assets FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_static_asset(p_path text)
RETURNS TABLE (content_type text, body_b64 text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.content_type, s.body_b64
  FROM public.static_assets s
  WHERE s.path = p_path
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_static_asset(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_static_asset(text) TO anon, authenticated;
