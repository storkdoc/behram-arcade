#!/bin/bash
# render the closed car with the camera solved for the P100DL side photo and print outline differences (px; + = model lower/inside)
cd /workspace/potomac-preview
D=${D:-3.4}
python3 - <<PY
import subprocess, photofit as pf
c={"cx":-0.17,"cy":1.262,"D":$D,"zw":0.97,"f":270.3*$D,"zs":-1}
subprocess.run(f"{pf.NP} node shot.js /tmp/pf-mask.png '{pf.cam_q(c,1280,960,'&mask=1&shadow=0')}'",shell=True,check=True,capture_output=True)
PY
python3 prof.py /tmp/pf-mask.png
