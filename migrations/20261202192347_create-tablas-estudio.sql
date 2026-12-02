-- Tablas del estudio de qué publicar. Todas PRIVADAS: RLS activado y sin políticas (solo la clave de administrador de la fábrica).

-- Qué se publicó, dónde y cuándo (la pieza que une las estadísticas con los videos).
CREATE TABLE IF NOT EXISTS public.publicaciones (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  video_name   text NOT NULL,                       -- nombre del video (coincide con videos.name cuando existe)
  video_path   text,
  platform     text NOT NULL,                       -- tiktok | youtube | instagram | drive | otro
  published_at timestamptz NOT NULL,
  url          text,
  caption      text,
  hashtags     text[] NOT NULL DEFAULT '{}',
  source       text NOT NULL DEFAULT 'manual',      -- app | manual
  notes        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (video_name, platform, published_at)
);
CREATE INDEX IF NOT EXISTS publicaciones_fecha_idx ON public.publicaciones (published_at DESC);

-- Resumen diario de TikTok (Analytics → Overview).
CREATE TABLE IF NOT EXISTS public.tiktok_dia (
  day            date PRIMARY KEY,
  video_views    integer NOT NULL DEFAULT 0,
  profile_views  integer NOT NULL DEFAULT 0,
  likes          integer NOT NULL DEFAULT 0,
  comments       integer NOT NULL DEFAULT 0,
  shares         integer NOT NULL DEFAULT 0,
  imported_at    timestamptz NOT NULL DEFAULT now()
);

-- Estadísticas por video de TikTok (Analytics → Content). Las columnas conocidas se rellenan si el archivo las trae; el resto queda en raw.
CREATE TABLE IF NOT EXISTS public.tiktok_video (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title           text NOT NULL,
  posted_at       timestamptz,
  views           integer,
  likes           integer,
  comments        integer,
  shares          integer,
  saves           integer,
  avg_watch_s     numeric,
  completion_pct  numeric,
  new_followers   integer,
  raw             jsonb NOT NULL DEFAULT '{}'::jsonb,
  imported_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (title, posted_at)
);

-- Un trabajo de la fábrica (resumen, sin guiones ni letras).
CREATE TABLE IF NOT EXISTS public.trabajos (
  id            text PRIMARY KEY,                  -- id del trabajo (runs/<id>.json)
  kind          text,
  status        text,
  client        text,
  name          text,
  created_at    timestamptz,
  finished_at   timestamptz,
  duration_s    numeric,                           -- lo que tardó
  phase         text,
  error         text,
  model         text,
  engine        text,
  style         text,
  media_s       numeric,                           -- duración pedida del video
  cost_usd      numeric,
  resumen       jsonb NOT NULL DEFAULT '{}'::jsonb,
  synced_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trabajos_estado_idx ON public.trabajos (status, kind);

-- Cada llamada a Claude o Codex (para el gasto por día y por tipo de trabajo).
CREATE TABLE IF NOT EXISTS public.uso_ia (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  t          timestamptz NOT NULL,
  provider   text NOT NULL,
  tipo       text NOT NULL,                        -- corta | larga
  job        text NOT NULL DEFAULT '',
  model      text,
  ms         integer,
  usd        numeric,
  tokens     integer,
  ok         boolean,
  UNIQUE (t, provider, tipo, job)
);
CREATE INDEX IF NOT EXISTS uso_ia_t_idx ON public.uso_ia (t DESC);

-- Catálogo de música (solo datos; sin audio).
CREATE TABLE IF NOT EXISTS public.musica (
  track_id      text PRIMARY KEY,
  artist        text,
  title         text,
  hook_s        numeric,
  source        text,
  license       text,
  experimental  boolean NOT NULL DEFAULT false,
  ficha         jsonb NOT NULL DEFAULT '{}'::jsonb,
  synced_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.publicaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tiktok_dia    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tiktok_video  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trabajos      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uso_ia        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.musica        ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.publicaciones, public.tiktok_dia, public.tiktok_video, public.trabajos, public.uso_ia, public.musica FROM anon, authenticated;
