# camera-matched overlay: render the car with a perspective camera solved from the reference photo and draw its outline on the photo
import sys, json, subprocess, os
import numpy as np
from PIL import Image, ImageDraw
NP = 'NODE_PATH=/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules'
def cam_q(c, W, H, extra=''):
    if 'v' in c:
        vfov = 2 * np.degrees(np.arctan(H / 2 / c['f'])); f3 = lambda a: ','.join(f'{x:.5f}' for x in a)
        return f"w={W}&h={H}&fov={vfov:.4f}&v={f3(c['v'])}&look={f3(c['look'])}&up={f3(c['up'])}{extra}"
    if 'p' in c:
        cx, cy, cz, psi = c['p']; f = c['f']; vfov = 2 * np.degrees(np.arctan(H / 2 / f))
        return f"w={W}&h={H}&fov={vfov:.4f}&v={cx:.4f},{cy:.4f},{cz:.4f}&look={cx + np.sin(psi):.4f},{cy:.4f},{cz + np.cos(psi):.4f}{extra}"
    # c: dict cx, cy, D (camera distance from z=0 plane... we place camera at z = -(zw + D)), f (px), zsign
    z = c['zs'] * (c['zw'] + c['D']); vfov = 2 * np.degrees(np.arctan(H / 2 / c['f']))
    ly = c['cy'] - np.tan(np.radians(c.get('pitch', 0))) * abs(z)
    return f"w={W}&h={H}&fov={vfov:.4f}&v={c['cx']:.4f},{c['cy']:.4f},{z:.4f}&look={c['cx'] + c.get('yaw', 0):.4f},{ly:.4f},0{extra}"
def run(ref, c, out, doors=1, paint='dark', mirror=False, rot=0):
    R = Image.open(ref).convert('RGB'); W, H = R.size
    if rot: R = R.rotate(rot, resample=Image.BICUBIC, fillcolor=(255, 255, 255))
    if mirror: R = R.transpose(Image.FLIP_LEFT_RIGHT)
    d = '&doors=1' if doors else ''
    subprocess.run(f"{NP} node shot.js /tmp/pf-mask.png '{cam_q(c, W, H, '&mask=1&shadow=0' + d)}' /tmp/pf-col.png '{cam_q(c, W, H, '&paint=' + paint + '&shadow=0' + d)}'", shell=True, check=True, capture_output=True)
    subprocess.run(f"{NP} node shot.js /tmp/pf-dlo.png '{cam_q(c, W, H, '&mask=dlo&shadow=0' + d)}'", shell=True, check=True, capture_output=True)
    dl = np.asarray(Image.open('/tmp/pf-dlo.png').convert('L')) < 128
    m = np.asarray(Image.open('/tmp/pf-mask.png').convert('L')) < 128
    col = Image.open('/tmp/pf-col.png').convert('RGB')
    edge = m ^ np.roll(m, 1, 0) | m ^ np.roll(m, 1, 1)
    blend = Image.composite(Image.blend(R, col, 0.3), R, Image.fromarray((m * 255).astype(np.uint8)))
    a = np.asarray(blend).copy(); ee = edge | np.roll(edge, 1, 0) | np.roll(edge, 1, 1); a[ee] = [255, 0, 0]; a[dl] = [0, 230, 255]
    Image.fromarray(a).save(out)
    return m
if __name__ == '__main__':
    j = json.loads(sys.argv[1]); run(**j)
