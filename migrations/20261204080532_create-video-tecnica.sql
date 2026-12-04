-- Técnica de cada video (cómo se hizo y qué se midió en él) para cruzarla con lo que hace el público en TikTok.
-- Solo datos: ni guion completo ni letras. Privada como el resto: RLS activado y sin políticas (solo la clave de la fábrica).
CREATE TABLE IF NOT EXISTS public.video_tecnica (
  name              text PRIMARY KEY,                -- nombre del video (= videos.name)
  path              text,                            -- ruta dentro de output/
  kind              text,
  client            text,
  style             text,
  engine            text,
  -- lo que decidió la dirección
  arc               text,                            -- three_act | man_in_hole | hook_payoff | …
  hook_type         text,                            -- pregunta_directa | dato_sorprendente | …
  ending_type       text,                            -- hard_cut | quick_cta | loop_close
  hook_text         text,                            -- la primera frase que se oye/lee (≤ 160)
  logline           text,
  n_escenas         integer,
  escena_media_s    numeric,
  planos            jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {CLOSE: 5, MEDIUM: 4, …}
  movimientos       jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {push_in: 3, pan: 2, …}
  reparto_n         integer,
  pintado           boolean,                         -- usó la librería de pintura (claude-drawing)
  paleta            text[] NOT NULL DEFAULT '{}',
  -- lo medido en el archivo final
  duracion_s        numeric,
  cortes_min        numeric,                         -- cambios de plano por minuto
  primer_corte_s    numeric,                         -- cuándo llega el primer corte (velocidad del gancho)
  voz_cobertura_pct numeric,                         -- % del video con voz (por los subtítulos)
  palabras_min      numeric,
  huecos            integer,                         -- silencios/planos congelados largos
  brillo            numeric,                         -- 0–255
  saturacion        numeric,                         -- 0–255
  contraste         numeric,                         -- desviación de la luminancia
  colores           text[] NOT NULL DEFAULT '{}',    -- 5 colores dominantes (hex)
  -- calidad y gasto
  revision_score    numeric,
  revision_issues   integer,
  issues_tipos      jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {RITMO: 1, ESCALA: 2, otros: 3}
  tokens_codex      bigint,
  usd_claude        numeric,
  pie               jsonb NOT NULL DEFAULT '[]'::jsonb,   -- opciones de pie que escribió la fábrica
  -- fotogramas (bucket privado «fotogramas»): [{t, etiqueta, key, url}] y la hoja de contacto
  fotogramas        jsonb NOT NULL DEFAULT '[]'::jsonb,
  hoja_key          text,
  hoja_url          text,
  created_at        timestamptz,
  synced_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS video_tecnica_kind_idx ON public.video_tecnica (kind, created_at DESC);

ALTER TABLE public.video_tecnica ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.video_tecnica FROM anon, authenticated;

-- Une cada fila de estadísticas de TikTok con el video de la fábrica (lo rellena la fábrica al importar o la persona a mano).
ALTER TABLE public.tiktok_video ADD COLUMN IF NOT EXISTS video_name text;
CREATE INDEX IF NOT EXISTS tiktok_video_name_idx ON public.tiktok_video (video_name);

-- Técnica + público, un video por fila (se queda con la importación más reciente de cada video).
CREATE OR REPLACE VIEW public.analisis_videos WITH (security_invoker = true) AS
SELECT t.*,
       s.views, s.likes, s.comments, s.shares, s.saves, s.avg_watch_s, s.completion_pct, s.new_followers, s.posted_at,
       round(100.0 * s.likes    / NULLIF(s.views, 0), 2) AS likes_pct,
       round(100.0 * s.comments / NULLIF(s.views, 0), 3) AS comments_pct,
       round(100.0 * s.shares   / NULLIF(s.views, 0), 3) AS shares_pct,
       round(100.0 * s.avg_watch_s / NULLIF(t.duracion_s, 0), 1) AS retencion_pct
FROM public.video_tecnica t
LEFT JOIN LATERAL (
  SELECT * FROM public.tiktok_video v WHERE v.video_name = t.name ORDER BY v.imported_at DESC LIMIT 1
) s ON true;
REVOKE ALL ON public.analisis_videos FROM anon, authenticated;
