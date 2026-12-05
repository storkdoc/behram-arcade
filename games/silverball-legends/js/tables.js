/* ==========================================================================
   SILVERBALL LEGENDS - tables.js
   Table geometry. Each table is an original homage to an era of pinball:
     NOVA FRONTIER   1981 solid-state space table (drop banks, spinner, saucer, loops)
     MIDNIGHT MANOR  1993 dot-matrix wide-body haunted house (two ramps, crypt scoop, ghost toy, magnet)
     PRIMEVAL PARK   2001 toy-heavy dinosaur park (T. rex toy, raptor pen, electric fence, helipad lock)
   ========================================================================== */
import { Builder, standardFrame, topLanes, arc } from './layout.js';

function orbitPipes(B, F, o = {}) {
  // bent orbit pipes: a returning ball leaves heading down toward the centre (never straight into an outlane)
  const r2 = F.archR - 0.04;
  if (o.left) {
    const L = o.left;
    B.wall([[F.XL, L.outerY], L.mouthOut], { mat: 'metal', h: 0.035 });
    const a = arc(F.archC[0], F.archC[1], r2, 180, L.arcEnd, 12);
    B.wall([L.mouthIn, [F.XL + 0.04, L.innerY], [F.XL + 0.04, F.archC[1]], ...a.slice(1)], { mat: 'metal', h: 0.035 });
    B.post(L.mouthIn[0], L.mouthIn[1], 0.0055, { mat: 'post' }); B.post(a[a.length - 1][0], a[a.length - 1][1], 0.005, { mat: 'post' });
  }
  if (o.right) {
    const Rr = o.right, X = F.LANE;
    B.wall([[X, Rr.outerY], Rr.mouthOut], { mat: 'metal', h: 0.035 });
    const a = arc(F.archC[0], F.archC[1], r2, 0, Rr.arcEnd, 12);
    B.wall([Rr.mouthIn, [X - 0.04, Rr.innerY], [X - 0.04, F.archC[1]], ...a.slice(1)], { mat: 'metal', h: 0.035 });
    B.post(Rr.mouthIn[0], Rr.mouthIn[1], 0.0055, { mat: 'post' }); B.post(a[a.length - 1][0], a[a.length - 1][1], 0.005, { mat: 'post' });
  }
}
const pipeL = (F, arcEnd) => ({ outerY: 0.66, mouthOut: [F.XL + 0.069, 0.585], mouthIn: [F.XL + 0.114, 0.61], innerY: 0.69, arcEnd });
const pipeR = (F, arcEnd) => ({ outerY: 0.66, mouthOut: [F.LANE - 0.069, 0.585], mouthIn: [F.LANE - 0.114, 0.61], innerY: 0.69, arcEnd });
// ramp with an entrance pocket; pts continue from the mouth centre. dir = entry heading in degrees
function ramp(B, o) {
  const a = o.dir * Math.PI / 180, nx = Math.cos(a), ny = Math.sin(a), px = -ny, py = nx, w = (o.w || 0.058) / 2, [cx, cy] = o.at;
  const A = [cx + px * w, cy + py * w], Bp = [cx - px * w, cy - py * w], d = o.depth || 0.085;
  // flaps (entrance guides) + pocket sides + back
  B.wall([[A[0] - nx * 0.018, A[1] - ny * 0.018], A, [A[0] + nx * d, A[1] + ny * d], [Bp[0] + nx * d, Bp[1] + ny * d], Bp, [Bp[0] - nx * 0.018, Bp[1] - ny * 0.018]], { mat: 'none', render: 'none' });
  B.post(A[0] - nx * 0.018, A[1] - ny * 0.018, 0.005, { mat: 'post' }); B.post(Bp[0] - nx * 0.018, Bp[1] - ny * 0.018, 0.005, { mat: 'post' });
  const z0 = [[cx, cy, 0], [cx + nx * 0.03, cy + ny * 0.03, 0.006]];
  const r = B.rail({ id: o.id, kind: 'ramp', pts: [...z0, ...o.pts], apex: o.apex + 2, exit: o.exit, mouth: { ax: A[0], ay: A[1], bx: Bp[0], by: Bp[1], nx, ny }, color: o.color, wireFrom: o.wireFrom != null ? o.wireFrom + 2 : null, label: o.label });
  return r;
}

/* ----------------------------------------------------------------- NOVA FRONTIER (1981) */
function buildNova() {
  const B = new Builder(0.52, 1.07); const F = standardFrame(B, { slingColor: '#ff7a1a', inColor: '#ffd23b', outColor: '#ff3b3b' });
  orbitPipes(B, F, { left: pipeL(F, 118), right: pipeR(F, 62) });
  B.spinner([F.XL, 0.715], [F.XL + 0.04, 0.715], 'spinL', { color: '#ffb000' });
  B.line([F.XL, 0.77], [F.XL + 0.04, 0.77], 'orbL', {});
  B.line([F.LANE - 0.04, 0.77], [F.XR, 0.77], 'orbR', {});
  topLanes(B, F, [0.191, 0.237, 0.283, 0.329], ['laneN', 'laneO', 'laneV', 'laneA'], { labels: ['N', 'O', 'V', 'A'], color: '#7ff0ff' });
  B.bumper(0.212, 0.80, 'pop1', { color: '#ff3a3a', cap: '#ffe0a0' }); B.bumper(0.308, 0.80, 'pop2', { color: '#ff3a3a', cap: '#ffe0a0' }); B.bumper(0.26, 0.725, 'pop3', { color: '#ffb020', cap: '#ffe0a0' });
  // STAR 4-bank facing the right flipper; WARP standup behind it
  const b0 = [0.16, 0.555], b1 = [0.21, 0.645], bd = Math.hypot(b1[0] - b0[0], b1[1] - b0[1]), bnx = -(b1[1] - b0[1]) / bd, bny = (b1[0] - b0[0]) / bd; // back normal (up-left)
  B.dropBank(b0, b1, 4, ['dS', 'dT', 'dA', 'dR'], { face: -1, back: 0.03, labels: ['S', 'T', 'A', 'R'], color: '#ffd23b' });
  B.target([b0[0] + bnx * 0.03 + (b1[0] - b0[0]) * 0.05, b0[1] + bny * 0.03 + (b1[1] - b0[1]) * 0.05], [b1[0] + bnx * 0.03 - (b1[0] - b0[0]) * 0.05, b1[1] + bny * 0.03 - (b1[1] - b0[1]) * 0.05], 'warp', { color: '#ff4fd8', label: 'WARP' });
  B.wall([[F.XL + 0.04, 0.712], [b1[0] + bnx * 0.03, b1[1] + bny * 0.03]], { mat: 'metal', h: 0.03 }); // roof behind the bank: drains to the front
  // HYPERSPACE saucer (centre)
  B.saucer(0.255, 0.615, 'hyper', [-0.38, -0.95], { hold: 1.1 });
  // ION standups on the right side wall
  for (let i = 0; i < 3; i++) B.target([F.LANE - 0.007, 0.40 + i * 0.04 + 0.004], [F.LANE - 0.007, 0.40 + (i + 1) * 0.04 - 0.004], ['tI', 'tO', 'tN'][i], { color: '#3ad0ff', label: 'ION'[i] });
  B.wall([[F.LANE - 0.007, 0.40], [F.LANE, 0.395]], { render: 'none' }); B.wall([[F.LANE - 0.007, 0.52], [F.LANE, 0.525]], { render: 'none' });
  // lamps
  B.arrow(0.11, 0.54, 125, 'A_orbL', { color: '#ffb000', label: 'COMET' }); B.arrow(0.38, 0.54, 60, 'A_orbR', { color: '#3ad0ff', label: 'LOOP' });
  B.arrow(0.255, 0.555, 90, 'A_hyper', { color: '#ff4fd8', label: 'HYPERSPACE', size: 0.022 });
  B.arrow(0.2, 0.52, 120, 'A_bank', { color: '#ffd23b' }); B.arrow(0.43, 0.43, 20, 'A_ion', { color: '#3ad0ff' });
  B.lamp(0.247, 0.46, 'L_lock', { shape: 'tri', size: 0.016, color: '#ffffff', label: 'LOCK' });
  B.lamp(0.212, 0.46, 'L_mission', { shape: 'tri', size: 0.016, color: '#ff8a1a', label: 'MISSION' });
  B.lamp(0.282, 0.46, 'L_eb', { shape: 'tri', size: 0.016, color: '#ff3b3b', label: 'EXTRA BALL' });
  B.lamp(0.247, 0.40, 'L_jackpot', { shape: 'star', size: 0.02, color: '#fff36a', label: 'JACKPOT' });
  ['m1', 'm2', 'm3', 'm4'].forEach((m, i) => B.lamp(0.19 + i * 0.038, 0.345, 'L_' + m, { shape: 'circle', size: 0.012, color: ['#ff4040', '#3ad0ff', '#ffd23b', '#a070ff'][i] }));
  B.lamp(0.247, 0.295, 'L_wizard', { shape: 'star', size: 0.022, color: '#ffffff', label: 'SUPERNOVA' });
  [2, 3, 4, 5].forEach((x, i) => B.lamp(0.175 + i * 0.045, 0.245, 'L_x' + x, { shape: 'circle', size: 0.011, color: '#ffffff', label: x + 'X' }));
  return B.build({ plunger: { x: F.LANE + 0.017, y: 0.06 }, G: 1.3, slopeDeg: 6.5, inL: F.inL, inR: F.inR, F: { cx: F.cx, LANE: F.LANE, XR: F.XR, archC: F.archC, archR: F.archR }, laneTop: F.laneTop + 0.02 });
}

/* ----------------------------------------------------------------- MIDNIGHT MANOR (1993, wide-body) */
function buildManor() {
  const B = new Builder(0.60, 1.07); const F = standardFrame(B, { slingColor: '#7a3cff', inColor: '#9dff6a', outColor: '#ff3b3b' });
  orbitPipes(B, F, { left: pipeL(F, 122), right: { outerY: 0.655, mouthOut: [F.LANE - 0.069, 0.625], mouthIn: [F.LANE - 0.114, 0.65], innerY: 0.73, arcEnd: 58 } });
  B.spinner([F.XL, 0.72], [F.XL + 0.04, 0.72], 'spinL', { color: '#9dff6a' });
  B.line([F.XL, 0.775], [F.XL + 0.04, 0.775], 'orbL', {});
  B.line([F.LANE - 0.04, 0.775], [F.XR, 0.775], 'orbR', {});
  topLanes(B, F, [0.255, 0.30, 0.345], ['laneR', 'laneI', 'laneP'], { y0: F.archC[1] + 0.09, labels: ['R', 'I', 'P'], color: '#b6ff9a' });
  B.bumper(0.248, 0.79, 'pop1', { color: '#6a2cff', cap: '#d8c8ff' }); B.bumper(0.352, 0.79, 'pop2', { color: '#6a2cff', cap: '#d8c8ff' }); B.bumper(0.30, 0.722, 'pop3', { color: '#2cc05a', cap: '#d8ffd0' });
  // CRYPT scoop lane (centre) + GHOST blocker target across its mouth
  const cx = 0.30, cw = 0.03, cy0 = 0.598, cy1 = 0.665;
  B.wall([[cx - cw, cy0], [cx - cw, cy1], [cx, cy1 + 0.013], [cx + cw, cy1], [cx + cw, cy0]], { mat: 'metal', h: 0.035 });
  B.post(cx - cw, cy0, 0.0055, { mat: 'post' }); B.post(cx + cw, cy0, 0.0055, { mat: 'post' });
  B.saucer(cx, cy1 - 0.02, 'crypt', [-0.18, -1.15], { scoop: true, r: 0.015, hold: 1.0 });
  const g = B.target([cx - cw + 0.008, cy0 + 0.006], [cx + cw - 0.008, cy0 + 0.006], 'ghost', { color: '#c8fff0', label: 'GHOST' }); g.on = false; g.toy = 'ghost';
  // BOO drop targets on the right side wall
  B.dropBank([F.LANE - 0.007, 0.39], [F.LANE - 0.007, 0.51], 3, ['dB', 'dO', 'dO2'], { face: -1, back: 0.006, labels: ['B', 'O', 'O'], color: '#9dff6a', sides: false });
  B.wall([[F.LANE - 0.007, 0.39], [F.LANE, 0.385]], { render: 'none' }); B.wall([[F.LANE - 0.007, 0.51], [F.LANE, 0.515]], { render: 'none' });
  // ramps
  ramp(B, { id: 'rampL', at: [0.172, 0.568], dir: 104, apex: 3, color: '#8fd0ff', label: 'STAIRCASE', wireFrom: 4,
    pts: [[0.160, 0.64, 0.028], [0.148, 0.73, 0.056], [0.16, 0.84, 0.078], [0.21, 0.915, 0.086], [0.36, 0.925, 0.072], [0.465, 0.87, 0.066], [0.522, 0.76, 0.056], [0.528, 0.57, 0.04], [0.512, 0.43, 0.022], [0.503, 0.375, 0.009]],
    exit: { x: 0.503, y: 0.36, vx: 0, vy: -0.7 } });
  ramp(B, { id: 'rampR', at: [0.40, 0.572], dir: 76, apex: 3, color: '#ff9adf', label: 'BELFRY', wireFrom: 4,
    pts: [[0.415, 0.64, 0.028], [0.434, 0.725, 0.056], [0.44, 0.83, 0.078], [0.40, 0.925, 0.088], [0.30, 0.965, 0.074], [0.18, 0.958, 0.07], [0.09, 0.89, 0.063], [0.048, 0.76, 0.055], [0.044, 0.57, 0.04], [0.056, 0.43, 0.022], [0.063, 0.375, 0.009]],
    exit: { x: 0.063, y: 0.36, vx: 0, vy: -0.7 } });
  // roofs over the ramp pockets (nothing can wedge between a ramp base and an orbit pipe)
  B.wall([[0.06, 0.675], [0.1795, 0.6575]], { mat: 'metal', h: 0.025 }); B.wall([[0.50, 0.708], [0.3925, 0.6615]], { mat: 'metal', h: 0.025 });
  // poltergeist magnet (mid playfield)
  B.magnets.push({ x: 0.283, y: 0.44, r: 0.075, k: 0, on: false, id: 'magnet' });
  // lamps
  B.arrow(0.115, 0.545, 120, 'A_orbL', { color: '#9dff6a', label: 'HALLWAY' }); B.arrow(0.168, 0.52, 104, 'A_rampL', { color: '#8fd0ff', label: 'STAIRS' });
  B.arrow(0.30, 0.55, 90, 'A_crypt', { color: '#c8fff0', label: 'CRYPT', size: 0.022 }); B.arrow(0.40, 0.52, 76, 'A_rampR', { color: '#ff9adf', label: 'BELFRY' });
  B.arrow(0.455, 0.545, 60, 'A_orbR', { color: '#ffb000', label: 'GALLERY' }); B.arrow(0.52, 0.45, 10, 'A_boo', { color: '#9dff6a' });
  B.lamp(0.25, 0.47, 'L_lock', { shape: 'tri', size: 0.016, color: '#ffffff', label: 'LOCK' }); B.lamp(0.283, 0.47, 'L_mode', { shape: 'tri', size: 0.016, color: '#9dff6a', label: 'HAUNT' }); B.lamp(0.316, 0.47, 'L_eb', { shape: 'tri', size: 0.016, color: '#ff3b3b', label: 'EXTRA BALL' });
  B.lamp(0.283, 0.40, 'L_jackpot', { shape: 'star', size: 0.02, color: '#fff36a', label: 'JACKPOT' });
  ['m1', 'm2', 'm3', 'm4', 'm5'].forEach((m, i) => B.lamp(0.207 + i * 0.038, 0.345, 'L_' + m, { shape: 'circle', size: 0.012, color: ['#9dff6a', '#8fd0ff', '#ff9adf', '#ffb000', '#c8fff0'][i] }));
  B.lamp(0.283, 0.295, 'L_wizard', { shape: 'star', size: 0.022, color: '#ffffff', label: 'MIDNIGHT' });
  [2, 3, 4, 5].forEach((x, i) => B.lamp(0.215 + i * 0.045, 0.245, 'L_x' + x, { shape: 'circle', size: 0.011, color: '#ffffff', label: x + 'X' }));
  return B.build({ plunger: { x: F.LANE + 0.017, y: 0.06 }, G: 1.25, slopeDeg: 6.5, inL: F.inL, inR: F.inR, F: { cx: F.cx, LANE: F.LANE, XR: F.XR, archC: F.archC, archR: F.archR }, laneTop: F.laneTop + 0.02 });
}

/* ----------------------------------------------------------------- PRIMEVAL PARK (2001, toy-heavy dinosaur park) */
function buildPark() {
  const B = new Builder(0.58, 1.07); const F = standardFrame(B, { slingColor: '#ffb020', inColor: '#ffe14a', outColor: '#ff3b3b' });
  orbitPipes(B, F, { left: pipeL(F, 121), right: pipeR(F, 59) });
  B.spinner([F.XL, 0.715], [F.XL + 0.04, 0.715], 'fence', { color: '#6cf0ff' });
  B.line([F.XL, 0.775], [F.XL + 0.04, 0.775], 'orbL', {});
  B.line([F.LANE - 0.04, 0.775], [F.XR, 0.775], 'orbR', {});
  topLanes(B, F, [0.245, 0.29, 0.335], ['laneD', 'laneN', 'laneA'], { y0: F.archC[1] + 0.09, labels: ['D', 'N', 'A'], color: '#ffe14a' });
  // HATCHERY pops (upper right)
  B.bumper(0.37, 0.785, 'pop1', { color: '#ff8a1a', cap: '#fff1c8' }); B.bumper(0.445, 0.80, 'pop2', { color: '#ff8a1a', cap: '#fff1c8' }); B.bumper(0.41, 0.72, 'pop3', { color: '#30c060', cap: '#fff1c8' });
  // T-REX: mouth scoop lane in the centre, the T. rex toy stands behind it (solid body + "bash" foot target)
  const tx = 0.276, tw = 0.03, ty0 = 0.60, ty1 = 0.665;
  B.wall([[tx - tw, ty0], [tx - tw, ty1]], { mat: 'metal', h: 0.035, kind: 'target', id: 'trex' }); B.wall([[tx + tw, ty1], [tx + tw, ty0]], { mat: 'metal', h: 0.035, kind: 'target', id: 'trex' });
  B.post(tx - tw, ty0, 0.0055, { mat: 'post' }); B.post(tx + tw, ty0, 0.0055, { mat: 'post' });
  B.saucer(tx, ty1 - 0.02, 'mouth', [0.2, -1.15], { scoop: true, r: 0.015, hold: 1.0 });
  // the T. rex body: solid, peaked so nothing can rest on it
  B.wall([[tx - tw, ty1], [tx - 0.047, ty1 + 0.018], [tx - 0.047, 0.735], [tx, 0.79], [tx + 0.047, 0.735], [tx + 0.047, ty1 + 0.018], [tx + tw, ty1]], { render: 'none' });
  B.toys.push({ kind: 'trex', x: tx, y: 0.71 });
  // RAPTOR PEN drop targets on the right side wall
  B.dropBank([F.LANE - 0.007, 0.39], [F.LANE - 0.007, 0.51], 3, ['dR', 'dA', 'dP'], { face: -1, back: 0.006, labels: ['R', 'A', 'P'], color: '#ffe14a', sides: false });
  B.wall([[F.LANE - 0.007, 0.39], [F.LANE, 0.385]], { render: 'none' }); B.wall([[F.LANE - 0.007, 0.51], [F.LANE, 0.515]], { render: 'none' });
  // ramps
  ramp(B, { id: 'rampL', at: [0.168, 0.578], dir: 103, apex: 3, color: '#ffd070', label: 'JEEP TOUR', wireFrom: 4,
    pts: [[0.156, 0.65, 0.028], [0.145, 0.74, 0.056], [0.155, 0.85, 0.078], [0.2, 0.93, 0.088], [0.33, 0.945, 0.075], [0.45, 0.905, 0.068], [0.505, 0.80, 0.058], [0.51, 0.58, 0.04], [0.494, 0.43, 0.022], [0.483, 0.375, 0.009]],
    exit: { x: 0.483, y: 0.36, vx: 0, vy: -0.7 } });
  ramp(B, { id: 'rampR', at: [0.378, 0.578], dir: 77, apex: 3, color: '#7ae0ff', label: 'HELIPAD', wireFrom: 4,
    pts: [[0.392, 0.65, 0.03], [0.405, 0.73, 0.06], [0.40, 0.84, 0.085], [0.36, 0.915, 0.092], [0.26, 0.965, 0.076], [0.15, 0.95, 0.07], [0.08, 0.88, 0.063], [0.048, 0.76, 0.055], [0.044, 0.57, 0.04], [0.056, 0.43, 0.022], [0.063, 0.375, 0.009]],
    exit: { x: 0.063, y: 0.36, vx: 0, vy: -0.7 } });
  B.wall([[0.06, 0.675], [0.1772, 0.6673]], { mat: 'metal', h: 0.025 }); B.wall([[0.486, 0.675], [0.3688, 0.6673]], { mat: 'metal', h: 0.025 });
  // lamps
  B.arrow(0.113, 0.545, 120, 'A_orbL', { color: '#6cf0ff', label: 'FENCE' }); B.arrow(0.165, 0.525, 103, 'A_rampL', { color: '#ffd070', label: 'JEEP' });
  B.arrow(0.276, 0.55, 90, 'A_mouth', { color: '#ff5030', label: 'T-REX', size: 0.022 }); B.arrow(0.375, 0.525, 77, 'A_rampR', { color: '#7ae0ff', label: 'HELIPAD' });
  B.arrow(0.44, 0.545, 60, 'A_orbR', { color: '#ffe14a', label: 'RIVER' }); B.arrow(0.50, 0.45, 10, 'A_pen', { color: '#ffe14a' });
  B.lamp(0.24, 0.47, 'L_lock', { shape: 'tri', size: 0.016, color: '#ffffff', label: 'LOCK' }); B.lamp(0.273, 0.47, 'L_mode', { shape: 'tri', size: 0.016, color: '#ffe14a', label: 'EXHIBIT' }); B.lamp(0.306, 0.47, 'L_eb', { shape: 'tri', size: 0.016, color: '#ff3b3b', label: 'EXTRA BALL' });
  B.lamp(0.273, 0.40, 'L_jackpot', { shape: 'star', size: 0.02, color: '#fff36a', label: 'JACKPOT' });
  ['m1', 'm2', 'm3', 'm4', 'm5'].forEach((m, i) => B.lamp(0.197 + i * 0.038, 0.345, 'L_' + m, { shape: 'circle', size: 0.012, color: ['#ff5030', '#ffe14a', '#6cf0ff', '#7ae0ff', '#30c060'][i] }));
  B.lamp(0.273, 0.295, 'L_wizard', { shape: 'star', size: 0.022, color: '#ffffff', label: 'EXTINCTION' });
  [2, 3, 4, 5].forEach((x, i) => B.lamp(0.205 + i * 0.045, 0.245, 'L_x' + x, { shape: 'circle', size: 0.011, color: '#ffffff', label: x + 'X' }));
  B.lamp(0.024, 0.255, 'L_kick', { shape: 'tri', size: 0.012, color: '#6cf0ff', label: 'FENCE' });
  return B.build({ plunger: { x: F.LANE + 0.017, y: 0.06 }, G: 1.25, slopeDeg: 6.5, inL: F.inL, inR: F.inR, F: { cx: F.cx, LANE: F.LANE, XR: F.XR, archC: F.archC, archR: F.archR }, laneTop: F.laneTop + 0.02 });
}

export const TABLES = {
  park: { id: 'park', name: 'PRIMEVAL PARK', year: 2001, era: '2000s', build: buildPark },
  manor: { id: 'manor', name: 'MIDNIGHT MANOR', year: 1993, era: '90s', build: buildManor },
  nova: { id: 'nova', name: 'NOVA FRONTIER', year: 1981, era: '80s', build: buildNova },
};
