#!/bin/bash
# render ortho side and overlay on both side references
cd /workspace/potomac-preview
NODE_PATH=/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules OUT=/workspace/potomac-preview/w VIEWS=${VIEWS:-side} node render.js
R=/workspace/potomac-ref
python3 overlay.py "{\"render\":\"w-side.png\",\"ref\":\"$R/Tesla_Model_X_P100DL_side_view.jpg\",\"rf\":[179,715],\"rr\":[979,719],\"mirror\":true,\"out\":\"overlay-side-p100.png\"}"
python3 overlay.py "{\"render\":\"w-side.png\",\"ref\":\"$R/The_leftside_of_TESLA_MODEL_X_75D.jpg\",\"rf\":[152,615],\"rr\":[984,659],\"mirror\":true,\"out\":\"overlay-side-75d.png\"}"
