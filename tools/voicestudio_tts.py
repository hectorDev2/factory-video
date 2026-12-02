#!/usr/bin/env python3
"""Locuta con VoiceStudio (local) en lugar de edge-tts. Misma entrada y misma salida que el speak.py que ya usan las películas.

    python voicestudio_tts.py lines.tsv [--voices '{"n":"<id voz narrador>","a":"<id voz anciano>"}'] [--out .]

lines.tsv: una fila por línea, separada por tabuladores:  clave  inicio  fin  rol  texto
Escribe, por cada fila, <clave>.wav (24 kHz, mono) y <clave>.json con [[inicio_en_el_wav, duración, frase], ...] (una entrada por frase).
Configuración por entorno: VOICESTUDIO_URL (por defecto http://127.0.0.1:3900), VOICESTUDIO_VOICE (voz por defecto),
VOICESTUDIO_LANG (por defecto es), OMNIVOICE_API_KEY (si la app tiene clave). Solo biblioteca estándar + ffmpeg.
"""
import base64, csv, json, os, re, subprocess, sys, tempfile, urllib.request, urllib.parse
from pathlib import Path

URL = os.environ.get("VOICESTUDIO_URL", "http://127.0.0.1:3900").rstrip("/")
VOICE = os.environ.get("VOICESTUDIO_VOICE", "default")
LANG = os.environ.get("VOICESTUDIO_LANG", "es")
KEY = os.environ.get("OMNIVOICE_API_KEY", "")


def llama(texto, voz):
    cab = {"content-type": "application/json"}
    if KEY:
        cab["authorization"] = "Bearer " + KEY
        cab["xi-api-key"] = KEY
    cuerpo = json.dumps({"text": texto, "model_id": "eleven_multilingual_v2", "language_code": LANG}).encode()
    req = urllib.request.Request(f"{URL}/elevenlabs/v1/text-to-speech/{urllib.parse.quote(voz)}/with-timestamps?output_format=mp3_44100_128",
                                 data=cuerpo, headers=cab, method="POST")
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.load(r)


def frases(texto, al):
    """Alineamiento por carácter -> [[inicio, duración, frase], ...] (una por frase). Si no hay tiempos, una sola entrada."""
    ch, st, en = (al or {}).get("characters"), (al or {}).get("character_start_times_seconds"), (al or {}).get("character_end_times_seconds")
    if not ch or not st:
        return None
    out, ini, buf, ult = [], None, "", 0.0
    for i, c in enumerate(ch):
        if ini is None and not c.isspace():
            ini = st[i]
        buf += c
        ult = en[i] if en else st[i]
        if re.match(r"[.!?…]", c) and (i + 1 >= len(ch) or ch[i + 1].isspace() or ch[i + 1] in "\"»”)"):
            out.append([round(ini or 0, 3), round(ult - (ini or 0), 3), buf.strip()]); ini, buf = None, ""
    if buf.strip():
        out.append([round(ini or 0, 3), round(ult - (ini or 0), 3), buf.strip()])
    return out


def main():
    a = sys.argv[1:]
    if not a:
        sys.exit(__doc__)
    lineas = Path(a[0]); voces, salida = {}, Path(".")
    if "--voices" in a: voces = json.loads(a[a.index("--voices") + 1])
    if "--out" in a: salida = Path(a[a.index("--out") + 1])
    salida.mkdir(parents=True, exist_ok=True)
    for fila in csv.reader(lineas.open(encoding="utf-8"), delimiter="\t"):
        if len(fila) < 5: continue
        clave, _ini, _fin, rol, texto = fila[0], fila[1], fila[2], fila[3], "\t".join(fila[4:])
        wav = salida / f"{clave}.wav"
        if wav.exists(): continue
        r = llama(texto, voces.get(rol) or VOICE)
        with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as t:
            t.write(base64.b64decode(r["audio_base64"])); mp3 = t.name
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", mp3, "-ac", "1", "-ar", "24000", str(wav)], check=True)
        os.unlink(mp3)
        dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(wav)], capture_output=True, text=True).stdout or 0)
        fr = frases(texto, r.get("alignment") or r.get("normalized_alignment")) or [[0.0, round(dur, 3), texto]]
        (salida / f"{clave}.json").write_text(json.dumps(fr, ensure_ascii=False))
        print(f"{clave}: {dur:.1f} s, {len(fr)} frases")


if __name__ == "__main__":
    main()
