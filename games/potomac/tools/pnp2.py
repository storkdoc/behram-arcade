# camera solve with an optional horizon-row prior: params C(3), yaw, pitch, roll, f
import numpy as np, json
def rot(yaw, pitch, roll):
    # camera looks along fw; yaw about world y, pitch up, roll about fw
    fw = np.array([np.cos(pitch) * np.cos(yaw), np.sin(pitch), np.cos(pitch) * np.sin(yaw)])
    r0 = np.cross(fw, [0, 1, 0]); r0 /= np.linalg.norm(r0); u0 = np.cross(r0, fw)
    r = np.cos(roll) * r0 + np.sin(roll) * u0; u = np.cross(r, fw)
    return fw, r, u
def proj(q, P, W, H):
    C = q[:3]; fw, r, u = rot(*q[3:6]); f = q[6]; d = np.array(P) - C; z = d @ fw
    return np.stack([W / 2 + f * (d @ r) / z, H / 2 - f * (d @ u) / z], -1)
def horizon_row(q, W, H):
    fw, r, u = rot(*q[3:6]); f = q[6]
    # direction with zero elevation straight ahead: project fw flattened
    h = np.array([fw[0], 0, fw[2]]); h /= np.linalg.norm(h); return H / 2 - f * (h @ u) / (h @ fw)
def solve(p3, p2, W, H, q0, hz=None, hw=0.3, fix_f=None, it=300):
    q = np.array(q0, float); P3 = np.array(p3); P2 = np.array(p2)
    def F(q):
        if fix_f: q = q.copy(); q[6] = fix_f
        e = (proj(q, P3, W, H) - P2).ravel()
        if hz is not None: e = np.concatenate([e, [hw * (horizon_row(q, W, H) - hz)]])
        return e
    lam = 1e-2
    for _ in range(it):
        e = F(q); J = np.zeros((len(e), 7))
        for k in range(7):
            dq = np.zeros(7); dq[k] = 1e-4 if k < 6 else 0.5; J[:, k] = (F(q + dq) - e) / dq[k]
        A = J.T @ J + lam * np.eye(7); step = np.linalg.solve(A, -J.T @ e); qn = q + step
        if (F(qn) ** 2).sum() < (e ** 2).sum(): q = qn; lam *= 0.5
        else: lam *= 4
    if fix_f: q[6] = fix_f
    fw, r, u = rot(*q[3:6]); C = q[:3]
    pr = proj(q, P3, W, H)
    return {'v': C.tolist(), 'look': (C + 5 * fw).tolist(), 'up': u.tolist(), 'f': float(q[6]), 'err': float(np.sqrt(((pr - P2) ** 2).sum(1)).mean()), 'proj': pr.round(1).tolist(), 'hz': float(horizon_row(q, W, H)), 'q': q.tolist()}
