/* ==========================================================================
   SILVERBALL LEGENDS - layout.js
   Geometry builder used by every table: walls, rubbers, posts, pop
   bumpers, slingshots, drop/standup targets, spinners, rollovers, saucers,
   ramps + wire habitrails, flippers and the shared lower playfield
   (flippers, slings, inlanes/outlanes, shooter lane, top arch).
   Everything produced here is plain data used by physics.js (collision)
   and render.js (3-D models).
   ========================================================================== */
import { R } from './physics.js';
const D2R = Math.PI / 180;
export function arc(cx, cy, r, a0, a1, n) { const p = []; n = n || Math.max(4, Math.ceil(Math.abs(a1 - a0) / 7)); for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * D2R; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return p; }

export class Builder {
  constructor(W, H) {
    Object.assign(this, { W, H, segs: [], circs: [], lines: [], saucers: [], rails: [], flippers: [], magnets: [], lamps: [], walls: [], posts: [], bumpers: [], slings: [], drops: [], targets: [], spinners: [], gates: [], plastics: [], toys: [], labels: [], kickers: [] });
  }
  wall(pts, o = {}) {
    const kind = o.kind || 'wall', e = o.e != null ? o.e : kind === 'rubber' ? 0.72 : 0.42;
    for (let i = 0; i + 1 < pts.length; i++) { const [ax, ay] = pts[i], [bx, by] = pts[i + 1]; if (Math.hypot(bx - ax, by - ay) < 1e-6) continue; this.segs.push({ ax, ay, bx, by, e, mu: o.mu, kind, id: o.id, one: o.one }); }
    if (o.render !== 'none') this.walls.push({ pts, mat: o.mat || (kind === 'rubber' ? 'rubber' : 'metal'), h: o.h || (kind === 'rubber' ? 0.022 : 0.035), th: o.th || (kind === 'rubber' ? 0.007 : 0.005), closed: o.closed });
    return this;
  }
  post(x, y, r = 0.0055, o = {}) { const c = { x, y, r, e: o.e != null ? o.e : 0.72, kind: 'post', id: o.id }; this.circs.push(c); if (o.render !== 'none') this.posts.push({ x, y, r, mat: o.mat || 'rubber', h: o.h || 0.03 }); return c; }
  bumper(x, y, id, o = {}) { const r = o.r || 0.0205; const c = { x, y, r, kind: 'bumper', id, kick: o.kick || 1.5 }; this.circs.push(c); this.bumpers.push({ c, color: o.color || '#ff4040', cap: o.cap || '#ffffff' }); return c; }
  sling(A, B, C, id, o = {}) {
    // A,B,C triangle; kicker is A->C, normal points away from B
    this.wall([A, B, C], { kind: 'rubber', e: 0.7, render: 'none' });
    const s = { ax: A[0], ay: A[1], bx: C[0], by: C[1], e: 0.65, kind: 'sling', id, kick: o.kick || 1.25 };
    const L = Math.hypot(C[0] - A[0], C[1] - A[1]); let nx = -(C[1] - A[1]) / L, ny = (C[0] - A[0]) / L;
    const mx = (A[0] + C[0]) / 2 - B[0], my = (A[1] + C[1]) / 2 - B[1]; if (nx * mx + ny * my < 0) { nx = -nx; ny = -ny; }
    s.nx = nx; s.ny = ny; this.segs.push(s); this.slings.push({ A, B, C, seg: s, color: o.color });
    for (const p of [A, B, C]) this.post(p[0], p[1], 0.006, { mat: 'post' });
    return s;
  }
  // drop target bank between points a and b with n targets (faces toward normal side 'face' = +1/-1 relative to a->b)
  dropBank(a, b, n, ids, o = {}) {
    const out = []; const dx = (b[0] - a[0]) / n, dy = (b[1] - a[1]) / n; const L = Math.hypot(dx, dy);
    let nx = -dy / L, ny = dx / L; if ((o.face || 1) < 0) { nx = -nx; ny = -ny; }
    // back wall
    const bo = o.back != null ? o.back : 0.03; this.wall([[a[0] - nx * bo, a[1] - ny * bo], [b[0] - nx * bo, b[1] - ny * bo]], { render: o.backRender || 'none', mat: 'metal' });
    for (let i = 0; i < n; i++) {
      const s = { ax: a[0] + dx * i + dx * 0.06, ay: a[1] + dy * i + dy * 0.06, bx: a[0] + dx * (i + 1) - dx * 0.06, by: a[1] + dy * (i + 1) - dy * 0.06, e: 0.35, kind: 'drop', id: ids[i], on: true };
      this.segs.push(s); out.push(s); this.drops.push({ seg: s, nx, ny, color: o.color || '#ffd040', label: (o.labels || [])[i] || '' });
    }
    // side walls so a cleared bank becomes a pocket
    if (o.sides !== false) { this.wall([a, [a[0] - nx * bo, a[1] - ny * bo]], { mat: 'metal', h: 0.02 }); this.wall([b, [b[0] - nx * bo, b[1] - ny * bo]], { mat: 'metal', h: 0.02 }); }
    return out;
  }
  target(a, b, id, o = {}) { const s = { ax: a[0], ay: a[1], bx: b[0], by: b[1], e: 0.3, kind: 'target', id }; this.segs.push(s); this.targets.push({ seg: s, color: o.color || '#ffcc00', label: o.label || '' }); return s; }
  line(a, b, id, o = {}) { const l = { ax: a[0], ay: a[1], bx: b[0], by: b[1], id, dir: o.dir || 0, lane: o.lane, spinner: o.spinner }; this.lines.push(l); if (o.rollover) this.labels.push({ kind: 'rollover', x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, id }); return l; }
  spinner(a, b, id, o = {}) { const l = this.line(a, b, id, { spinner: true }); this.spinners.push({ l, color: o.color || '#cfd8e0' }); return l; }
  gate(a, b, dirn, o = {}) { // one-way: balls may pass moving along dirn [nx,ny]
    this.segs.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], e: 0.3, kind: 'gate', one: dirn }); const g = { a, b, dirn, swing: 0 }; this.gates.push(g); if (o.id) this.line(a, b, o.id, {}); return g;
  }
  saucer(x, y, id, eject, o = {}) { const s = { x, y, r: o.r || 0.011, id, eject, hold: o.hold || 0.9, capV: o.capV || 1.05, scoop: o.scoop }; this.saucers.push(s); return s; }
  rail(o) { this.rails.push(o); return o; }
  lamp(x, y, id, o = {}) { const l = { x, y, id, shape: o.shape || 'circle', size: o.size || 0.012, color: o.color || '#ffcc33', rot: o.rot || 0, label: o.label || '' }; this.lamps.push(l); return l; }
  arrow(x, y, ang, id, o = {}) { return this.lamp(x, y, id, { shape: 'arrow', rot: ang, size: o.size || 0.018, color: o.color, label: o.label }); }
  flipper(o) { this.flippers.push(o); return o; }
  mirrorX(x) { return 2 * this.cx - x; }
  build(extra) {
    return Object.assign({ W: this.W, H: this.H, segs: this.segs, circs: this.circs, lines: this.lines, saucers: this.saucers, rails: this.rails, flippers: this.flippers, magnets: this.magnets,
      render: { walls: this.walls, posts: this.posts, bumpers: this.bumpers, slings: this.slings, drops: this.drops, targets: this.targets, spinners: this.spinners, gates: this.gates, lamps: this.lamps, plastics: this.plastics, toys: this.toys, labels: this.labels, kickers: this.kickers } }, extra);
  }
}

/* Shared lower playfield + cabinet frame. Returns key points for the table's upper layout. */
export function standardFrame(B, o = {}) {
  const W = B.W, H = B.H, XL = 0.006, XR = W - 0.006, LANE = XR - 0.034; // shooter lane inner wall
  const cx = B.cx = (XL + LANE) / 2; const mx = x => 2 * cx - x;
  const archR = (XR - XL) / 2, archC = [(XL + XR) / 2, H - 0.012 - archR];
  B.archR = archR; B.archC = archC; B.LANE = LANE; B.XL = XL; B.XR = XR;
  // outer cabinet walls + top arch
  const top = arc(archC[0], archC[1], archR, 180, 0, 40);
  B.wall([[XL, -0.02], [XL, archC[1]], ...top.slice(1), [XR, -0.02]], { mat: 'wood', h: 0.06, th: 0.012 });
  // shooter lane: inner wall, floor, one-way exit gate
  const laneTop = o.laneTop || archC[1] - 0.10;
  B.wall([[LANE, -0.02], [LANE, laneTop]], { mat: 'metal', h: 0.04 });
  B.post(LANE, laneTop, 0.004, { mat: 'metal', e: 0.4 });
  B.wall([[LANE, 0.045], [XR, 0.045]], { render: 'none', e: 0.1 });
  B.gate([LANE + 0.002, laneTop + 0.016], [XR, laneTop + 0.03], [0, 1]);
  B.line([LANE, laneTop - 0.03], [XR, laneTop - 0.03], 'shooter', { dir: 0 });
  // flippers
  const fy = o.flipperY || 0.13, fdx = o.flipperDX || 0.098, fl = o.flipperLen || 0.072;
  const PL = [cx - fdx, fy], PR = [cx + fdx, fy];
  B.flipper({ side: 'L', px: PL[0], py: PL[1], len: fl }); B.flipper({ side: 'R', px: PR[0], py: PR[1], len: fl });
  // inlane/outlane separators and slings (left, then mirrored)
  const sepX = XL + 0.037, sepTop = o.sepTop || 0.335, sepKnee = 0.222;
  const slA = [XL + 0.077, 0.335], slB = [XL + 0.077, 0.245], slC = [PL[0] - 0.006, 0.212];
  for (const side of [1, -1]) {
    const X = x => side > 0 ? x : mx(x), P = side > 0 ? PL : PR;
    // inlane guide (inlane/outlane separator) down to the flipper pivot
    { // smooth inlane guide: vertical, then a curve that hands the ball to the flipper without a hard knee
      const K = [P[0] - side * 0.003, P[1] + 0.012], q = [];
      for (let i = 0; i <= 8; i++) { const u = i / 8; // quadratic bezier from (sepX, 0.27) via (sepX, kneeY) to the pivot
        const a = [X(sepX), 0.232], c = [X(sepX + 0.003), 0.178], x = (1 - u) * (1 - u) * a[0] + 2 * u * (1 - u) * c[0] + u * u * K[0], y = (1 - u) * (1 - u) * a[1] + 2 * u * (1 - u) * c[1] + u * u * K[1]; q.push([x, y]); }
      B.wall([[X(sepX), sepTop], ...q], { mat: 'metal', h: 0.03, e: 0.2, mu: 0.02 });
    }
    B.post(X(sepX), sepTop, 0.0055, { id: side > 0 ? 'postL' : 'postR' });
    // outer funnel under the apron for the outlane
    B.wall([[X(XL), 0.20], [X(XL + 0.02), 0.06]], { render: 'none' });
    // sling (rubber triangle)
    B.sling([X(slA[0]), slA[1]], [X(slB[0]), slB[1]], [X(slC[0]), slC[1]], side > 0 ? 'slingL' : 'slingR', { color: o.slingColor });
    // rollover switches
    B.line([X(XL + 0.002), 0.30], [X(sepX - 0.002), 0.30], side > 0 ? 'outL' : 'outR', { dir: 0 });
    B.line([X(sepX + 0.002), 0.30], [X(slB[0] - 0.006), 0.30], side > 0 ? 'inL' : 'inR', { dir: 0 });
    B.lamp(X((XL + sepX) / 2), 0.27, side > 0 ? 'L_outL' : 'L_outR', { shape: 'circle', size: 0.011, color: o.outColor || '#ff3b3b' });
    B.lamp(X((sepX + slB[0]) / 2), 0.27, side > 0 ? 'L_inL' : 'L_inR', { shape: 'circle', size: 0.011, color: o.inColor || '#ffd23b' });
  }
  // apron / drain blockers (ball can never get under the flippers from the side)
  B.wall([[PL[0] - 0.004, PL[1] - 0.010], [PL[0] - 0.03, 0.02]], { render: 'none' });
  B.wall([[PR[0] + 0.004, PR[1] - 0.010], [PR[0] + 0.03, 0.02]], { render: 'none' });
  // shoot-again + centre inserts
  B.lamp(cx, 0.2, 'L_shoot', { shape: 'circle', size: 0.016, color: '#ff4444', label: 'SHOOT AGAIN' });
  return { cx, mx, PL, PR, XL, XR, LANE, laneTop, archC, archR, sepX, slA, slB, slC, inL: [(sepX + slB[0]) / 2, 0.29], inR: [mx((sepX + slB[0]) / 2), 0.29] };
}
// a top-lane group: n lanes centred at cx across the arch
export function topLanes(B, F, xs, ids, o = {}) {
  const y0 = o.y0 || F.archC[1] + 0.075, y1 = o.y1 || y0 + 0.07, w = o.w || 0.046;
  const guides = []; for (let i = 0; i <= xs.length; i++) { const x = i === 0 ? xs[0] - w / 2 : i === xs.length ? xs[xs.length - 1] + w / 2 : (xs[i - 1] + xs[i]) / 2; guides.push(x); }
  for (const g of guides) { B.wall([[g, y0], [g, y1]], { mat: 'metal', h: 0.028 }); B.post(g, y0, 0.0045, { mat: 'post' }); }
  xs.forEach((x, i) => { B.line([x - w / 2 + 0.003, (y0 + y1) / 2], [x + w / 2 - 0.003, (y0 + y1) / 2], ids[i], { dir: -1 }); B.lamp(x, y0 + 0.012, 'L_' + ids[i], { shape: 'circle', size: 0.01, color: o.color || '#ffe08a', label: (o.labels || [])[i] }); });
  return { y0, y1 };
}
