-- BIBLIOTECA de la fábrica: personajes (cuerpo, ropa, rasgos), atrezo con variantes y plantillas de escena.
-- La base de datos es la fuente de verdad; cada equipo guarda una copia local (.insforge/biblioteca-cache.json) y, sin ella,
-- el motor usa las semillas del repositorio. Privadas como el resto: RLS activado y sin políticas (solo la clave de la fábrica).

-- Personajes: la ficha completa que lee makeCharacter() (proporciones del cuerpo, peinado, ropa, accesorios, colores).
CREATE TABLE IF NOT EXISTS public.biblioteca_personajes (
  id          text PRIMARY KEY,                    -- programador | abuela | nino | robusto …
  nombre      text,
  ficha       jsonb NOT NULL,
  version     integer NOT NULL DEFAULT 1,
  activo      boolean NOT NULL DEFAULT true,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Atrezo: una BASE por tipo (variante = 'base') y variantes que solo cambian parámetros (color, desgaste, grosores…).
CREATE TABLE IF NOT EXISTS public.biblioteca_atrezo (
  tipo         text NOT NULL,                      -- escritorio | silla …
  variante     text NOT NULL,                      -- base | viejo | moderno …
  descripcion  text,
  color        text,
  look         jsonb NOT NULL DEFAULT '{}'::jsonb,
  version      integer NOT NULL DEFAULT 1,
  activo       boolean NOT NULL DEFAULT true,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tipo, variante)
);

-- Plantillas de escena (la descripción en datos que ejecuta tools/cartoon/escena.mjs).
CREATE TABLE IF NOT EXISTS public.biblioteca_escenas (
  id          text PRIMARY KEY,
  titulo      text,
  escena      jsonb NOT NULL,
  version     integer NOT NULL DEFAULT 1,
  activo      boolean NOT NULL DEFAULT true,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Historial: cada cambio aprobado de cualquier pieza queda guardado con su motivo (así las correcciones mejoran las películas siguientes).
CREATE TABLE IF NOT EXISTS public.biblioteca_historial (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tabla       text NOT NULL,                       -- personajes | atrezo | escenas
  clave       text NOT NULL,                       -- id, o tipo/variante
  version     integer NOT NULL,
  contenido   jsonb NOT NULL,
  motivo      text,
  creado_en   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS biblioteca_historial_clave_idx ON public.biblioteca_historial (tabla, clave, version DESC);

ALTER TABLE public.biblioteca_personajes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.biblioteca_atrezo     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.biblioteca_escenas    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.biblioteca_historial  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.biblioteca_personajes, public.biblioteca_atrezo, public.biblioteca_escenas, public.biblioteca_historial FROM anon, authenticated;
