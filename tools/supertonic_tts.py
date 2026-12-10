#!/usr/bin/env python3
"""Locuta con Supertonic 3 (local, ligero, 44,1 kHz, español) las líneas de una película.

    <vendor>/supertonic/.venv/bin/python supertonic_tts.py lines.tsv [--voices '{"n":"M5","p":"M3"}'] [--out voice] [--steps 8] [--lang es|en]

lines.tsv: una fila por línea, separada por tabuladores:  clave  inicio  fin  rol  texto
  - `inicio`/`fin` son el hueco de la escena (segundos). Si la frase natural no cabe, se vuelve a sintetizar MÁS RÁPIDA en el propio
    modelo (speed hasta 1.15), nunca estirando el audio.
Escribe <clave>.wav (44,1 kHz, mono) y <clave>.json con [[inicio_en_el_wav, duración, frase], ...].
Voces: M1..M5 (masculinas) y F1..F5 (femeninas). Por entorno: SUPERTONIC_HOME (por defecto, la carpeta vendor/supertonic del proyecto),
LEMO_PY (python de Lemo con faster-whisper, para los tiempos por palabra) y FWORDS (ruta de fwords.py); sin ellos, los tiempos de frase se
reparten por número de letras.
"""
import csv, json, os, re, subprocess, sys
from pathlib import Path

HOME = Path(os.environ.get("SUPERTONIC_HOME") or Path(__file__).resolve().parents[1] / "vendor" / "supertonic")
sys.path.insert(0, str(HOME / "py"))
import numpy as np
import soundfile as sf
from helper import load_text_to_speech, load_voice_style  # noqa: E402

DEFAULT_VOICES = {"n": "M5"}
FASTEST = 1.15


def frases(texto, dur, wav):
    """[[inicio, duración, frase], ...]. Con faster-whisper de Lemo si está; si no, por proporción de letras."""
    fr = [x.strip() for x in re.findall(r"[^.!?…]+[.!?…]*[\"»”)]*", texto) if x.strip()] or [texto]
    py, fw = os.environ.get("LEMO_PY"), os.environ.get("FWORDS")
    if py and fw and Path(py).exists() and Path(fw).exists():
        r = subprocess.run([py, fw, str(wav), "es", "", "small"], capture_output=True, text=True)
        try:
            pal = json.loads(r.stdout[r.stdout.index("["):])
        except Exception:
            pal = []
        if pal:
            n = lambda f: len(re.findall(r"\w+", f)) or 1
            tot, i, out = sum(n(f) for f in fr), 0, []
            for k, f in enumerate(fr):
                c = len(pal) - i if k == len(fr) - 1 else max(1, round(n(f) / tot * len(pal)))
                t = pal[i:i + c]; i += c
                if t:
                    out.append([round(t[0][1], 3), round(t[-1][2] - t[0][1], 3), f])
            return out
    tot, t0, out = sum(len(f) for f in fr), 0.0, []
    for f in fr:
        d = dur * len(f) / tot; out.append([round(t0, 3), round(d, 3), f]); t0 += d
    return out


def main():
    a = sys.argv[1:]
    if not a or a[0] in ("-h", "--help"):
        sys.exit(__doc__)
    voices = dict(DEFAULT_VOICES)
    if "--voices" in a: voices.update(json.loads(a[a.index("--voices") + 1]))
    out = Path(a[a.index("--out") + 1]) if "--out" in a else Path(".")
    steps = int(a[a.index("--steps") + 1]) if "--steps" in a else 8
    lang = a[a.index("--lang") + 1] if "--lang" in a else "es"  # es, en, … (los que traiga Supertonic)
    out.mkdir(parents=True, exist_ok=True)
    tts = load_text_to_speech(str(HOME / "assets" / "onnx"), False)
    styles = {}
    def style(v):
        if v not in styles:
            styles[v] = load_voice_style([str(HOME / "assets" / "voice_styles" / f"{v}.json")], verbose=False)
        return styles[v]
    for fila in csv.reader(Path(a[0]).open(encoding="utf-8"), delimiter="\t"):
        if len(fila) < 5: continue
        clave, ini, fin, rol, texto = fila[0], float(fila[1] or 0), float(fila[2] or 0), fila[3], "\t".join(fila[4:])
        wav_path = out / f"{clave}.wav"
        if wav_path.exists(): continue
        hueco = max(fin - ini - 0.15, 0)
        speed = 1.0
        while True:
            w, d = tts(texto, lang, style(voices.get(rol) or voices["n"]), steps, speed)
            dur = float(d[0]) if hasattr(d, "__len__") else float(d)
            if not hueco or dur <= hueco or speed >= FASTEST: break
            speed = min(FASTEST, round(speed * max(dur / hueco, 1.04), 2))
        audio = np.asarray(w)[0, : int(tts.sample_rate * dur)] if np.asarray(w).ndim > 1 else np.asarray(w)[: int(tts.sample_rate * dur)]
        sf.write(wav_path, audio, tts.sample_rate)
        (out / f"{clave}.json").write_text(json.dumps(frases(texto, dur, wav_path), ensure_ascii=False))
        aviso = "  ⚠ NO CABE en el hueco" if hueco and dur > hueco else ""
        print(f"{clave}: {dur:.2f} s (hueco {hueco:.2f}) speed {speed}{aviso}", flush=True)


if __name__ == "__main__":
    main()
