-- Escenarios (decorados con su paleta y variantes) y climas (luz + partículas) de la biblioteca. Privadas como el resto de la biblioteca.
CREATE TABLE IF NOT EXISTS public.biblioteca_escenarios (
  id           text PRIMARY KEY,                  -- oficina | dormitorio | aula | calle …
  descripcion  text,
  definicion   jsonb NOT NULL,                    -- constructor, paleta, ventana/puerta y variantes
  version      integer NOT NULL DEFAULT 1,
  activo       boolean NOT NULL DEFAULT true,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.biblioteca_climas (
  id           text PRIMARY KEY,                  -- despejado | lluvia | tormenta | nieve | niebla | noche | calor
  descripcion  text,
  definicion   jsonb NOT NULL,                    -- tinte de luz, partículas, vestuario sugerido
  version      integer NOT NULL DEFAULT 1,
  activo       boolean NOT NULL DEFAULT true,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.biblioteca_escenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.biblioteca_climas     ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.biblioteca_escenarios, public.biblioteca_climas FROM anon, authenticated;
