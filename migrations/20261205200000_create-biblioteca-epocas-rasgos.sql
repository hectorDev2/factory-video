-- Épocas históricas del Perú (siglos XV–XX: trajes, escenarios sugeridos, contexto) y catálogo de rasgos (peinados, vello, accesorios con su regla de uso).
CREATE TABLE IF NOT EXISTS public.biblioteca_epocas (
  id           text PRIMARY KEY,                  -- siglo15 … siglo20
  descripcion  text,
  definicion   jsonb NOT NULL,
  version      integer NOT NULL DEFAULT 1,
  activo       boolean NOT NULL DEFAULT true,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.biblioteca_rasgos (
  id           text PRIMARY KEY,                  -- peinado/trenzas | vello/barba | accesorio/chullo
  descripcion  text,
  definicion   jsonb NOT NULL,
  version      integer NOT NULL DEFAULT 1,
  activo       boolean NOT NULL DEFAULT true,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.biblioteca_epocas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.biblioteca_rasgos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.biblioteca_epocas, public.biblioteca_rasgos FROM anon, authenticated;
