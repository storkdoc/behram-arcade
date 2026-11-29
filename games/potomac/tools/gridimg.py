import sys
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]; x0, y0, x1, y1 = (map(int, sys.argv[3].split(',')) if len(sys.argv) > 3 else (0, 0, 0, 0))
im = Image.open(src).convert('RGB')
if x1: im = im.crop((x0, y0, x1, y1))
else: x0 = y0 = 0
d = ImageDraw.Draw(im); st = int(sys.argv[4]) if len(sys.argv) > 4 else 50
for x in range((x0 // st) * st, x0 + im.width, st):
    if x < x0: continue
    d.line([(x - x0, 0), (x - x0, im.height)], fill=(255, 255, 0) if x % (st * 2) == 0 else (0, 255, 255), width=1); d.text((x - x0 + 2, 2), str(x), fill=(255, 255, 0))
for y in range((y0 // st) * st, y0 + im.height, st):
    if y < y0: continue
    d.line([(0, y - y0), (im.width, y - y0)], fill=(255, 255, 0) if y % (st * 2) == 0 else (0, 255, 255), width=1); d.text((2, y - y0 + 2), str(y), fill=(255, 255, 0))
im.save(out)
