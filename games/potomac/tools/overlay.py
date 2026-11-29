# overlay an ortho render (1400x900, 233.33 px/m, car facing +x to the right) on a reference photo, aligned on wheel centres
import sys, json, math
from PIL import Image, ImageOps, ImageFilter, ImageChops, ImageDraw
import numpy as np
def run(render, ref, rf, rr, mirror, out, mine_f=(1058.2, 763.5), mine_r=(367.5, 763.5)):
    me = Image.open(render).convert('RGB'); W, H = me.size
    R = Image.open(ref).convert('RGB')
    if mirror: R = ImageOps.mirror(R); rf = (R.width - rf[0], rf[1]); rr = (R.width - rr[0], rr[1])
    # similarity transform ref->mine from the two wheel centres
    a = complex(*rf) - complex(*rr); b = complex(*mine_f) - complex(*mine_r); s = b / a
    # PIL affine wants inverse map: ref = A*mine + c
    inv = 1 / s; c = complex(*rr) - inv * complex(*mine_r)
    A = (inv.real, -inv.imag, c.real, inv.imag, inv.real, c.imag)
    Rt = R.transform((W, H), Image.AFFINE, A, resample=Image.BICUBIC, fillcolor=(255, 255, 255))
    arr = np.asarray(me).astype(int); bg = arr[5, 5]
    mask = (np.abs(arr - bg).sum(2) > 30)
    m = Image.fromarray((mask * 255).astype('uint8'))
    edge = m.filter(ImageFilter.FIND_EDGES).filter(ImageFilter.MaxFilter(3))
    o = Image.blend(Rt, me, 0.35)
    red = Image.new('RGB', (W, H), (255, 0, 0)); o.paste(red, (0, 0), edge)
    d = ImageDraw.Draw(o)
    for p in (mine_f, mine_r): d.ellipse([p[0] - 6, p[1] - 6, p[0] + 6, p[1] + 6], outline=(0, 255, 0), width=2)
    for i in range(-3, 4): x = 700 + i * 233.33; d.line([(x, 0), (x, 12)], fill=(0, 0, 0))
    o.save(out)
if __name__ == '__main__':
    j = json.loads(sys.argv[1]); run(**j)
