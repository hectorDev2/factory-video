"""Palabras con su tiempo, con faster-whisper (de la biblioteca Lemo-Opuscar) y la letra oficial como pista.
   python fwords.py <audio> <idioma|auto> [pista]   → JSON [[palabra, inicio, fin], …] por la salida estándar"""
import json
import sys

from faster_whisper import WhisperModel

f, lang = sys.argv[1], sys.argv[2]
prompt = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] else None
m = WhisperModel("small", device="cpu", compute_type="int8")
segs, _ = m.transcribe(f, language=None if lang == "auto" else lang, word_timestamps=True, initial_prompt=prompt,
                       vad_filter=False, condition_on_previous_text=False, beam_size=5)
print(json.dumps([[w.word.strip(), round(w.start, 3), round(w.end, 3)] for s in segs for w in s.words if w.word.strip()]))
