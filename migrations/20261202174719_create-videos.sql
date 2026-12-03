-- Ficha de cada video creado por la fábrica (solo datos; ni el guion ni la letra, ni los archivos).
-- Privada: RLS activado y SIN políticas, así que solo la clave de administrador (la fábrica) puede leer o escribir.
CREATE TABLE IF NOT EXISTS public.videos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  path            text NOT NULL UNIQUE,            -- ruta relativa dentro de output/, p. ej. film/reels/mi-video.mp4
  name            text NOT NULL,
  kind            text,                            -- pelicula | videoclip | letra | ia | plantilla
  client          text,
  title           text,
  artist          text,
  track_id        text,
  style           text,
  style_name      text,
  format          text,
  language        text,
  engine          text,                            -- lemo | (vacío)
  model           text,
  duration_s      numeric,
  width           integer,
  height          integer,
  fps             numeric,
  size_bytes      bigint,
  voice_provider  text,                            -- edge | voicestudio | supertonic
  non_commercial  boolean NOT NULL DEFAULT false,  -- true si usa una voz con licencia solo no comercial
  lyrics_fidelity integer,
  official_lyrics boolean,
  qa_ok           boolean,
  qa_warnings     integer,
  qa              jsonb,
  ficha           jsonb NOT NULL DEFAULT '{}'::jsonb,  -- el resto de la ficha, sin rutas del equipo
  created_at      timestamptz,                     -- cuándo se creó el video
  synced_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS videos_kind_idx    ON public.videos (kind);
CREATE INDEX IF NOT EXISTS videos_client_idx  ON public.videos (client);
CREATE INDEX IF NOT EXISTS videos_created_idx ON public.videos (created_at DESC);

ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.videos FROM anon, authenticated;
