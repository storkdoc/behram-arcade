import numpy as np, sys, json
FA, RA, TR, ZW = 1.535, -1.425, 0.385, 0.97
def proj(p, P, f=924, W=1280, H=960):
    cx, cy, cz, psi = p
    C = np.array([cx, cy, cz]); fw = np.array([np.sin(psi), 0, np.cos(psi)]); r = np.array([-np.cos(psi), 0, np.sin(psi)]); up = np.array([0, 1, 0])
    d = np.array(P) - C; z = d @ fw
    return np.array([W / 2 + f * (d @ r) / z, H / 2 - f * (d @ up) / z])
def solve(front, rear, f=924, W=1280, H=960, p0=(-0.1, 1.3, -4.4, 0.0)):
    p = np.array(p0, float); obs = np.array(front + rear, float)
    F = lambda p: np.concatenate([proj(p, (FA, TR, -ZW), f, W, H), proj(p, (RA, TR, -ZW), f, W, H)]) - obs
    for it in range(50):
        e = F(p); J = np.zeros((4, 4))
        for k in range(4):
            dp = np.zeros(4); dp[k] = 1e-5; J[:, k] = (F(p + dp) - e) / 1e-5
        p = p - np.linalg.lstsq(J, e, rcond=None)[0]
    return p, F(p)
def solve_f(front, rear, rtop_f, rtop_r, W=1280, H=960, p0=(-0.1, 1.3, -4.4, 0.0, 924)):
    # also fit focal length from the tyre top points (tyre radius 0.372 m)
    p = np.array(p0, float); obs = np.array(front + rear + [rtop_f, rtop_r], float)
    def F(p):
        a = proj(p[:4], (FA, TR, -ZW), p[4], W, H); b = proj(p[:4], (RA, TR, -ZW), p[4], W, H)
        ta = proj(p[:4], (FA, TR + 0.372, -ZW), p[4], W, H); tb = proj(p[:4], (RA, TR + 0.372, -ZW), p[4], W, H)
        return np.concatenate([a, b, [ta[1], tb[1]]]) - obs
    for it in range(80):
        e = F(p); J = np.zeros((6, 5))
        for k in range(5):
            dp = np.zeros(5); dp[k] = 1e-5 * (100 if k == 4 else 1); J[:, k] = (F(p + dp) - e) / dp[k]
        p = p - 0.7 * np.linalg.lstsq(J, e, rcond=None)[0]
    return p, F(p)
if __name__ == '__main__':
    j = json.loads(sys.argv[1]); p, e = solve(j['front'], j['rear'], j.get('f', 924), j.get('W', 1280), j.get('H', 960))
    print(json.dumps({'p': list(p), 'err': list(e)}))
