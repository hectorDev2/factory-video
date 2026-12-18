#!/usr/bin/env python3
"""Locuta con VoiceStudio (local) en lugar de edge-tts. Misma entrada y misma salida que el speak.py que ya usan las películas.

    python voicestudio_tts.py lines.tsv [--voices '{"n":"<id voz narrador>","a":"<id voz anciano>"}'] [--out .]

lines.tsv: una fila por línea, separada por tabuladores:  clave  inicio  fin  rol  texto
Escribe, por cada fila, <clave>.wav (24 kHz, mono) y <clave>.json con [[inicio_en_el_wav, duración, frase], ...] (una entrada por frase).
Configuración por entorno: VOICESTUDIO_URL (por defecto http://127.0.0.1:3900), VOICESTUDIO_VOICE (voz por defecto), VOICESTUDIO_MODEL (omnivoice),
VOICESTUDIO_LANG (por defecto es), OMNIVOICE_API_KEY (si la app tiene clave). Biblioteca estándar + ffmpeg; para los tiempos usa faster-whisper si el python que lo ejecuta lo tiene (el de Lemo: <lib>/.venv/bin/python).
"""
import csv, json, os, re, subprocess, sys, tempfile, urllib.request, urllib.error
from pathlib import Path

URL = os.environ.get("VOICESTUDIO_URL", "http://127.0.0.1:3900").rstrip("/")
VOICE = os.environ.get("VOICESTUDIO_VOICE", "default")
LANG = os.environ.get("VOICESTUDIO_LANG", "es")
KEY = os.environ.get("OMNIVOICE_API_KEY", "")
MODEL = os.environ.get("VOICESTUDIO_MODEL", "omnivoice")
PERFIL = os.environ.get("VOICESTUDIO_PROFILE", "")   # perfil clonado/diseñado de VoiceStudio (OmniVoice): usa /generate


def llama_perfil(texto):
    """Voz clonada: POST /generate (formulario) con el perfil. Devuelve los bytes de un wav. Tarda decenas de segundos por frase."""
    sel = json.dumps({"family": "tts", "backend_id": "omnivoice", "model_id": "k2-fsa/OmniVoice"}).encode()
    urllib.request.urlopen(urllib.request.Request(f"{URL}/engines/select", data=sel, headers={"content-type": "application/json"}, method="POST"), timeout=600).read()
    lim = "----vs" + os.urandom(8).hex()
    campos = {"text": texto, "profile_id": PERFIL, "engine": "omnivoice", "language": "Spanish" if LANG[:2] == "es" else LANG, "speed": "1"}
    cuerpo = b"".join(f'--{lim}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in campos.items()) + f"--{lim}--\r\n".encode()
    req = urllib.request.Request(f"{URL}/generate", data=cuerpo, headers={"content-type": f"multipart/form-data; boundary={lim}"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=900) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        sys.exit(f"VoiceStudio falló ({e.code}): {e.read().decode('utf-8', 'replace')[:200]}")


_motor = []


def llama(texto, voz):
    """Locuta con la API compatible con OpenAI de VoiceStudio. Devuelve los bytes del mp3."""
    if PERFIL:
        return llama_perfil(texto)
    if re.fullmatch(r"[a-z]{2}_[a-z]+", voz or "") and not _motor:   # voz Kokoro: asegura el motor mlx-audio
        sel = json.dumps({"family": "tts", "backend_id": "mlx-audio", "model_id": "mlx-community/Kokoro-82M-bf16"}).encode()
        urllib.request.urlopen(urllib.request.Request(f"{URL}/engines/select", data=sel, headers={"content-type": "application/json"}, method="POST"), timeout=600).read()
        _motor.append(1)
    cab = {"content-type": "application/json"}
    if KEY:
        cab["authorization"] = "Bearer " + KEY
    cuerpo = json.dumps({"model": MODEL, "input": texto, "voice": voz, "language": LANG, "response_format": "mp3"}).encode()
    req = urllib.request.Request(f"{URL}/v1/audio/speech", data=cuerpo, headers=cab, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        cuerpo = e.read().decode("utf-8", "replace")
        if "model_licence_required" in cuerpo:
            sys.exit("VoiceStudio pide aceptar la licencia del modelo (Model Catalogue). Avisa a la persona; no uses otra voz sin decirlo.")
        sys.exit(f"VoiceStudio falló ({e.code}): {cuerpo[:200]}")


def palabras_con_tiempo(mp3, texto):
    """[(palabra, inicio, fin)] con faster-whisper si está instalado (usa el python de Lemo: <lib>/.venv/bin/python); si no, None."""
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        return None
    m = WhisperModel("small", device="cpu", compute_type="int8")
    segs, _ = m.transcribe(mp3, language=LANG[:2], word_timestamps=True, vad_filter=False, condition_on_previous_text=False, beam_size=5, temperature=0.0)
    return [(w.word.strip(), w.start, w.end) for s in segs for w in s.words if w.word.strip()]


def frases(texto, palabras, dur):
    """Reparte las palabras con tiempo entre las frases del texto -> [[inicio, duración, frase], ...]. Sin tiempos: por proporción de letras."""
    fr = [x.strip() for x in re.findall(r"[^.!?…]+[.!?…]*[\"»”)]*", texto) if x.strip()] or [texto]
    n = lambda f: len(re.findall(r"\w+", f)) or 1
    if palabras:
        out, i, total = [], 0, sum(n(f) for f in fr)
        for k, f in enumerate(fr):
            c = len(palabras) - i if k == len(fr) - 1 else max(1, round(n(f) / total * len(palabras)))
            t = palabras[i:i + c]; i += c
            if t: out.append([round(t[0][1], 3), round(t[-1][2] - t[0][1], 3), f])
        return out
    tot, t0, out = sum(len(f) for f in fr), 0.0, []
    for f in fr:
        d = dur * len(f) / tot; out.append([round(t0, 3), round(d, 3), f]); t0 += d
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
        mp3 = Path(tempfile.mkstemp(suffix=".mp3")[1])
        mp3.write_bytes(llama(texto, voces.get(rol) or VOICE))
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(mp3), "-ac", "1", "-ar", "24000", str(wav)], check=True)
        dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(wav)], capture_output=True, text=True).stdout or 0)
        fr = frases(texto, palabras_con_tiempo(str(mp3), texto), dur)
        mp3.unlink(missing_ok=True)
        (salida / f"{clave}.json").write_text(json.dumps(fr, ensure_ascii=False))
        print(f"{clave}: {dur:.1f} s, {len(fr)} frases")


if __name__ == "__main__":
    main()
