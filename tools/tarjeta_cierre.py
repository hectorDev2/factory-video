#!/usr/bin/env python3
"""Tarjeta de cierre de un explicativo collage: franja de papel crema con la frase, sobre fondo transparente (1080×1920).
   python3 tarjeta_cierre.py salida.png "FRASE DE CIERRE" """
import sys
from PIL import Image, ImageDraw, ImageFont

def fuente(n):
    for ruta in ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/Library/Fonts/Arial Bold.ttf", "C:/Windows/Fonts/arialbd.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
        try: return ImageFont.truetype(ruta, n)
        except OSError: pass
    return ImageFont.load_default()

def partir(d, texto, f, ancho):
    lineas, actual = [], ""
    for palabra in texto.split():
        prueba = (actual + " " + palabra).strip()
        if d.textlength(prueba, font=f) <= ancho or not actual: actual = prueba
        else: lineas.append(actual); actual = palabra
    return lineas + ([actual] if actual else [])

salida, texto = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else "").upper()
im = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
tam = 74
while True:
    f = fuente(tam); lineas = partir(d, texto, f, 860)
    if len(lineas) <= 3 or tam <= 44: break
    tam -= 6
alto = len(lineas) * int(tam * 1.7) + 70
y0 = (1920 - alto) // 2
d.rectangle((60, y0, 1020, y0 + alto), fill=(244, 232, 205, 245), outline=(40, 40, 40, 255), width=8)
for i, l in enumerate(lineas):
    d.text(((1080 - d.textlength(l, font=f)) / 2, y0 + 38 + i * int(tam * 1.7)), l, font=f, fill=(40, 40, 40, 255))
im.save(salida)
