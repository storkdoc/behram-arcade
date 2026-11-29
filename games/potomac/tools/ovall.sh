#!/bin/bash
# camera-solved overlays for every reference view: top = photo with the model outline (red), bottom = model rendered with the same camera
cd /workspace/potomac-preview
./ovside.sh
python3 - <<'PY'
import json, ovpair
from PIL import Image
R = '/workspace/potomac-ref/'
def stack(files, out):
    ims = [Image.open(f) for f in files]; W = max(i.width for i in ims); ims = [i.resize((W, int(i.height * W / i.width))) for i in ims]
    o = Image.new('RGB', (W, sum(i.height for i in ims)), 'white'); y = 0
    for i in ims: o.paste(i, (0, y)); y += i.height
    o.save(out)
c = lambda n: json.load(open('trace/' + n))
ovpair.pair(R + 'Tesla_Model_X_100D_Solid_Black__1_.jpg', c('camb1.json'), 'overlay-front34-100d.png', paint='dark')
ovpair.pair(R + '2019_Tesla_Model_X_Performance_Ludicrous_AWD.jpg', c('camp19.json'), 'overlay-front34-2019.png', paint='dark')
stack(['overlay-front34-100d.png', 'overlay-front34-2019.png'], 'overlay-front34.png')
ovpair.pair(R + 'Tesla_Model_X_100D_Solid_Black__2_.jpg', c('camb2.json'), 'overlay-rear34-100d.png', paint='dark')
ovpair.pair(R + '2016_Tesla_Model_X_75D.jpg', c('cam75r.json'), 'overlay-rear34-75d.png', paint='dark')
stack(['overlay-rear34-100d.png', 'overlay-rear34-75d.png'], 'overlay-rear34.png')
ovpair.pair(R + 'Tesla_X_Plaid_front.jpg', c('camplaid.json'), 'overlay-front.png', paint='light')
PY
rm -f overlay-*.png.ov.png
