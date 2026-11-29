#!/bin/bash
# camera-matched side overlays: top = photo with the model outline (red) and the model's chrome window surround (cyan);
# bottom = the full model render from the same camera (same layout as ovpair)
cd /workspace/potomac-preview
python3 - <<'PY'
import json, ovpair
from PIL import Image
ovpair.pair('/workspace/potomac-ref/Tesla_Model_X_P100DL_side_view.jpg', {'p': [-0.2492, 1.2605, -4.3785, 0.01947], 'f': 924}, 'overlay-side-p100.png', doors=0, paint='dark')
j = json.load(open('trace/cam75d.json'))
ovpair.pair('/workspace/potomac-ref/The_leftside_of_TESLA_MODEL_X_75D.jpg', {'p': j['p'], 'f': 924}, 'overlay-side-75d.png', doors=0, paint='light', rot=j['rot'])
a, b = Image.open('overlay-side-p100.png'), Image.open('overlay-side-75d.png'); W = max(a.width, b.width)
a = a.resize((W, a.height * W // a.width)); b = b.resize((W, b.height * W // b.width))
o = Image.new('RGB', (W, a.height + b.height), 'white'); o.paste(a, (0, 0)); o.paste(b, (0, a.height)); o.save('overlay-side.png')
PY
