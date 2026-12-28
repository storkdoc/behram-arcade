/* POTOMAC QUEST: input.js  keyboard, mouse drag-to-look (pointer lock optional), gamepad,
   and touch: left-thumb stick + right-side drag-to-look + on-screen pedals/buttons. */
export class Input {
  constructor(canvas) {
    this.keys = new Set(); this.edges = new Set(); this.look = { dx: 0, dy: 0 }; this.stick = null; this.lookT = null; this.btn = new Map(); this.touch = (navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window && matchMedia('(hover: none)').matches; this.lastPad = {}; this.override = null; this.lastLook = 0;
    addEventListener('keydown', e => { if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return; if (!e.repeat) this.edges.add(e.code); this.keys.add(e.code); if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault(); this.onAny && this.onAny(); });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
    let drag = null;
    canvas.addEventListener('mousedown', e => { drag = { x: e.clientX, y: e.clientY }; this.onAny && this.onAny(); });
    addEventListener('mousemove', e => { if (document.pointerLockElement === canvas) { this.look.dx += e.movementX; this.look.dy += e.movementY; this.lastLook = performance.now(); } else if (drag) { this.look.dx += e.clientX - drag.x; this.look.dy += e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; this.lastLook = performance.now(); } });
    addEventListener('mouseup', () => drag = null);
    canvas.addEventListener('wheel', e => { this.zoom = (this.zoom || 0) + Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    const ts = e => { e.preventDefault(); this.touch = true; document.body.classList.add('touch'); this.onAny && this.onAny(); for (const t of e.changedTouches) { if (t.clientX < innerWidth * 0.42 && !this.stick) this.stick = { id: t.identifier, ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY }; else if (!this.lookT) this.lookT = { id: t.identifier, x: t.clientX, y: t.clientY }; } };
    const tm = e => { e.preventDefault(); for (const t of e.changedTouches) { if (this.stick && t.identifier === this.stick.id) { this.stick.x = t.clientX; this.stick.y = t.clientY; const R = this.R(), dx = this.stick.x - this.stick.ox, dy = this.stick.y - this.stick.oy, d = Math.hypot(dx, dy); if (d > R * 1.3) { this.stick.ox = this.stick.x - dx / d * R * 1.3; this.stick.oy = this.stick.y - dy / d * R * 1.3; } } else if (this.lookT && t.identifier === this.lookT.id) { this.look.dx += (t.clientX - this.lookT.x) * 1.6; this.look.dy += (t.clientY - this.lookT.y) * 1.6; this.lookT.x = t.clientX; this.lookT.y = t.clientY; this.lastLook = performance.now(); } } };
    const te = e => { for (const t of e.changedTouches) { if (this.stick && t.identifier === this.stick.id) this.stick = null; if (this.lookT && t.identifier === this.lookT.id) this.lookT = null; } };
    canvas.addEventListener('touchstart', ts, { passive: false }); canvas.addEventListener('touchmove', tm, { passive: false }); canvas.addEventListener('touchend', te); canvas.addEventListener('touchcancel', te);
    // on-screen buttons: <button data-k="...">
    for (const b of document.querySelectorAll('[data-k]')) {
      const k = 'T_' + b.dataset.k;
      const dn = e => { e.preventDefault(); e.stopPropagation(); this.keys.add(k); this.edges.add(k); b.classList.add('on'); this.onAny && this.onAny(); };
      const up = e => { e.preventDefault(); this.keys.delete(k); b.classList.remove('on'); };
      b.addEventListener('touchstart', dn, { passive: false }); b.addEventListener('touchend', up); b.addEventListener('touchcancel', up); b.addEventListener('mousedown', dn); b.addEventListener('mouseup', up); b.addEventListener('mouseleave', up);
    }
    addEventListener('gesturestart', e => e.preventDefault());
  }
  R() { return Math.min(70, Math.max(44, Math.min(innerWidth, innerHeight) * 0.12)); }
  stickVec() { const s = this.stick; if (!s) return null; const R = this.R(); let x = (s.x - s.ox) / R, y = (s.y - s.oy) / R; const d = Math.hypot(x, y); if (d < 0.1) return { x: 0, y: 0 }; if (d > 1) { x /= d; y /= d; } return { x, y }; }
  pad() { const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g && g.connected) : null; if (!gp) return null; const b = i => gp.buttons[i] ? gp.buttons[i].value : 0; const o = { ax: gp.axes[0] || 0, ay: gp.axes[1] || 0, rx: gp.axes[2] || 0, ry: gp.axes[3] || 0, A: b(0), B: b(1), X: b(2), Y: b(3), LB: b(4), RB: b(5), LT: b(6), RT: b(7), back: b(8), start: b(9), L3: b(10), R3: b(11), up: b(12), down: b(13), left: b(14), right: b(15) }; const e = {}; for (const k in o) if (k.length <= 5 && !['ax', 'ay', 'rx', 'ry'].includes(k)) { e[k] = o[k] > 0.5 && !(this.lastPad[k] > 0.5); } this.lastPad = o; return { ...o, e }; }
  frame() {
    const k = (...c) => c.some(x => this.keys.has(x)), h = (...c) => c.some(x => this.edges.has(x)); const p = this.pad(); const E = p ? p.e : {};
    let fx = 0, sx = 0; if (k('KeyW', 'ArrowUp')) fx += 1; if (k('KeyS', 'ArrowDown')) fx -= 1; if (k('KeyD', 'ArrowRight')) sx += 1; if (k('KeyA', 'ArrowLeft')) sx -= 1;
    const sv = this.stickVec(); let steer = sx, thr = Math.max(0, fx), brk = Math.max(0, -fx);
    if (sv) { fx = -sv.y; sx = sv.x; steer = sv.x; }
    if (k('T_gas')) thr = 1; if (k('T_brake')) brk = 1;
    // 2026-12-27: on-screen ◀ ▶ turn buttons (touch). Held = full lock, same steer/strafe axes as A/D and the stick.
    if (k('T_left') || k('T_right')) { const b = (k('T_right') ? 1 : 0) - (k('T_left') ? 1 : 0); sx = b; steer = b; }
    if (p) { if (Math.abs(p.ax) > 0.15) { sx = p.ax; steer = p.ax; } if (Math.abs(p.ay) > 0.2) fx = -p.ay; thr = Math.max(thr, p.RT); brk = Math.max(brk, p.LT); if (Math.abs(p.rx) > 0.15) { this.look.dx += p.rx * 14; this.lastLook = performance.now(); } if (Math.abs(p.ry) > 0.15) { this.look.dy += p.ry * 10; this.lastLook = performance.now(); } }
    const o = {
      fx, sx, steer, throttle: thr, brake: brk, run: k('ShiftLeft', 'ShiftRight', 'T_run') || (p && p.L3 > 0.5), boost: k('ShiftLeft', 'ShiftRight') || (p && p.RB > 0.5 && false),
      handbrake: k('Space', 'T_hb') || (p && p.A > 0.5), jump: h('Space', 'T_jump') || E.A,
      enter: h('KeyF', 'Enter', 'T_enter') || E.Y, act: h('KeyE', 'T_act') || E.X, cam: h('KeyC', 'T_cam') || E.B || E.R3, gps: h('KeyG', 'T_gps') || E.LB, map: h('KeyM', 'T_map') || E.back,
      radio: h('KeyR', 'T_radio') || E.RB, radioPrev: false, horn: k('KeyH', 'T_horn') || (p && p.L3 > 0.5 && false), hornHit: h('KeyH', 'T_horn'), doors: h('KeyO', 'T_doors') || E.up, frunk: h('KeyK') || E.down, lights: h('KeyL'), regen: h('KeyN'), summon: h('KeyV', 'T_summon') || E.left, swap: h('KeyX', 'T_swap') || E.right,
      pause: h('Escape', 'KeyP', 'T_menu') || E.start, mute: h('Semicolon'), digits: [1, 2, 3, 4, 5, 6].filter(d => h('Digit' + d)),
      look: { ...this.look }, zoom: this.zoom || 0, lookActive: performance.now() - this.lastLook < 1800, pad: !!p,
    };
    if (this.override) Object.assign(o, this.override); if (this.once) { Object.assign(o, this.once); this.once = null; }
    this.look.dx = this.look.dy = 0; this.zoom = 0; this.edges.clear(); return o;
  }
}
