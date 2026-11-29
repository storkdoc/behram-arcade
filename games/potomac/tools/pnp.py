# camera from 2D-3D correspondences (car frame: x forward, y up, z right), f searched; returns carview camera dict
import numpy as np, cv2, json, sys
def solve(pts3, pts2, W, H, fr=(600, 2600), fixf=None):
    P3 = np.array(pts3, np.float64); P2 = np.array(pts2, np.float64); best = None
    for f in ([fixf] if fixf else np.linspace(fr[0], fr[1], 201)):
        K = np.array([[f, 0, W / 2], [0, f, H / 2], [0, 0, 1]])
        ok, rv, tv = cv2.solvePnP(P3, P2, K, None, flags=cv2.SOLVEPNP_SQPNP if len(P3) >= 3 else cv2.SOLVEPNP_ITERATIVE)
        if not ok: continue
        ok, rv, tv = cv2.solvePnP(P3, P2, K, None, rv, tv, True, cv2.SOLVEPNP_ITERATIVE)
        pr, _ = cv2.projectPoints(P3, rv, tv, K, None); e = np.sqrt(((pr.reshape(-1, 2) - P2) ** 2).sum(1)).mean()
        if best is None or e < best[0]: best = (e, f, rv, tv, pr.reshape(-1, 2))
    e, f, rv, tv, pr = best; R, _ = cv2.Rodrigues(rv); C = (-R.T @ tv).ravel(); fw = R.T @ np.array([0, 0, 1.0]); up = R.T @ np.array([0, -1.0, 0])
    return {'v': C.tolist(), 'look': (C + fw * 5).tolist(), 'up': up.tolist(), 'f': float(f), 'err': float(e), 'proj': pr.round(1).tolist()}
if __name__ == '__main__':
    j = json.loads(sys.argv[1]); print(json.dumps(solve(j['p3'], j['p2'], j['W'], j['H'], fixf=j.get('f'))))
