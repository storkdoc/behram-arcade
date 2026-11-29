# overlay + same-camera render side by side: [photo with red model outline | model render with the photo's outline in green]
import json, sys, numpy as np, photofit as pf
from PIL import Image
def pair(ref, c, out, paint='dark', doors=0, mirror=False, rot=0, seg=None):
    m = pf.run(ref, c, out + '.ov.png', doors=doors, paint=paint, mirror=mirror, rot=rot)
    ov = Image.open(out + '.ov.png'); col = Image.open('/tmp/pf-col.png').convert('RGB')
    ys, xs = np.nonzero(m); pad = 30; bb = (max(0, xs.min() - pad), max(0, ys.min() - pad), min(ov.width, xs.max() + pad), min(ov.height, ys.max() + pad))
    a, b = ov.crop(bb), col.crop(bb); o = Image.new('RGB', (a.width, a.height * 2), 'white'); o.paste(a, (0, 0)); o.paste(b, (0, a.height)); o.save(out)
if __name__ == '__main__':
    j = json.loads(sys.argv[1]); pair(**j)
