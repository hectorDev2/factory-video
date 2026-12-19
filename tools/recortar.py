# Quita el fondo liso de un recorte (inunda desde los bordes con el color de la esquina) y lo ajusta a su caja.
#   python3 tools/recortar.py entrada.jpg salida.png   (sale con código 2 si el fondo no era liso)
import sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter

im = Image.open(sys.argv[1]).convert("RGB")
im.thumbnail((900, 900))
w, h = im.size
clave = im.getpixel((2, 2))
# distancia al color del fondo -> 0 = parecido al fondo
dif = ImageChops.difference(im, Image.new("RGB", im.size, clave)).split()
m = ImageChops.lighter(ImageChops.lighter(dif[0], dif[1]), dif[2]).point(lambda v: 255 if v > 70 else 0)
for x, y in [(x, y) for x in range(0, w, 20) for y in (0, h - 1)] + [(x, y) for y in range(0, h, 20) for x in (0, w - 1)]:
    if m.getpixel((x, y)) == 0:
        ImageDraw.floodfill(m, (x, y), 128)
alfa = m.point(lambda v: 0 if v == 128 else 255).filter(ImageFilter.MinFilter(3))
caja = alfa.getbbox()
libre = alfa.histogram()[0] / (w * h)
if not caja or not 0.15 < libre < 0.95:
    sys.exit(2)
out = im.convert("RGBA")
out.putalpha(alfa)
out.crop(caja).save(sys.argv[2])
