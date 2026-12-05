/* ==========================================================================
   SILVERBALL LEGENDS - dmd.js
   A 128x32 dot-matrix display: 4-level pixel buffer, a crisp 5x7 font for
   small lines, a thresholded bold face for big text, pixel-art icons and
   animated scene transitions (burst, flash, starfield, zoom, wipes).
   Drawn as an upscaled image under a round-dot mask, with optional glow.
   ========================================================================== */
const F5 = {
  A: '0E11111F111111', B: '1E11111E11111E', C: '0E11101010110E', D: '1C12111111121C', E: '1F10101E10101F', F: '1F10101E101010', G: '0E111017111 10F', H: '1111111F111111', I: '0E04040404040E', J: '07020202 02120C', K: '11121418141211', L: '1010101010101F', M: '111B1515111111', N: '11111915131111', O: '0E11111111110E', P: '1E11111E101010', Q: '0E11111115120D', R: '1E11111E141211', S: '0F10100E01011E', T: '1F040404040404', U: '1111111111110E', V: '11111111110A04', W: '1111111515150A', X: '11110A040A1111', Y: '1111110A040404', Z: '1F01020408101F',
  0: '0E11131519110E', 1: '040C040404040E', 2: '0E11010204081F', 3: '1F02040201110E', 4: '02060A121F0202', 5: '1F101E0101110E', 6: '0608101E11110E', 7: '1F010204080808', 8: '0E11110E11110E', 9: '0E11110F01020C',
  ' ': '00000000000000', '.': '0000000000 0C0C', ',': '00000000 0C0408', '!': '04040404040004', '?': '0E110102040004', "'": '0C040800000000', '-': '0000001F000000', ':': '000C0C000C0C00', '/': '00010204081000', '+': '0004041F040400', '*': '0004150E150400', '#': '0A0A1F0A1F0A0A', '%': '18190204081303', '&': '0C121408151 20D', '(': '02040808080402', ')': '08040202020408', '=': '00001F001F0000', '<': '02040810080402', '>': '08040201020408', '"': '0A0A0000000000',
};
for (const k in F5) { const h = F5[k].replace(/\s/g, ''); F5[k] = Array.from({ length: 7 }, (_, i) => parseInt(h.substr(i * 2, 2), 16)); }
const ICON = {
  ghost: ['.....XXXXXX.....', '...XXXXXXXXXX...', '..XXXXXXXXXXXX..', '.XXX..XXXX..XXX.', '.XX....XX....XX.', '.XX..X.XX..X.XX.', '.XXX..XXXX..XXX.', '.XXXXXXXXXXXXXX.', '.XXXXXX..XXXXXX.', '.XXXXX....XXXXX.', '.XXXXXXXXXXXXXX.', '.XXXXXXXXXXXXXX.', '.XXXXXXXXXXXXXX.', '.XX.XXX..XXX.XX.', '.X...X....X...X.', '................'],
  trex: ['......XXXXXXXX..', '.....XXXXXXXXXXX', '.....XX.XXXXXXXX', '.....XXXXXXXXXXX', '.....XXXXXX.....', '.....XXXXXXXXX..', 'X...XXXXX.......', 'X..XXXXXXXXX....', 'XXXXXXXXXX.X....', 'XXXXXXXXXX......', '.XXXXXXXXX......', '..XXXXXXXX......', '...XXXXXX.......', '....XX.XX.......', '....X...X.......', '....XX..XX......'],
  raptor: ['..........XXXX..', '.........XXXXXXX', '.........XX.XXXX', '.........XXXXX..', '........XXXX....', 'XX.....XXXX.....', '.XX...XXXXX.....', '..XXXXXXXXXX....', '...XXXXXXXX.X...', '....XXXXXX......', '.....XX.XX......', '.....X...X......', '....XX...X......', '.........XX.....', '................', '................'],
  heli: ['XXXXXXXXXXXXXXXX', '.......XX.......', '....XXXXXXX.....', '...XX..XXXXXXXXX', '..XXX..XXXXXXXXX', '..XXXXXXXXX..XX.', '...XXXXXXXX..X..', '....X....X......', '..XXXXXXXXXX....', '................', '................', '................', '................', '................', '................', '................'],
  bolt: ['.........XXX....', '........XXX.....', '.......XXX......', '......XXX.......', '.....XXXXXXXX...', '..........XXX...', '.........XXX....', '........XXX.....', '.......XXX......', '......XX........', '.....XX.........', '....X...........', '................', '................', '................', '................'],
  ship: ['.......XX.......', '......XXXX......', '......X..X......', '.....XXXXXX.....', '.....XXXXXX.....', '....XXXXXXXX....', '...XX.XXXX.XX...', '..XX..XXXX..XX..', '.XX...XXXX...XX.', '.X....X..X....X.', '......X..X......', '.....X....X.....', '................', '................', '................', '................'],
  star: ['.......XX.......', '.......XX.......', '......XXXX......', 'XXXXXXXXXXXXXXXX', '.XXXXXXXXXXXXXX.', '...XXXXXXXXXX...', '....XXXXXXXX....', '...XXXXXXXXXX...', '...XXXX..XXXX...', '..XXX......XXX..', '..X..........X..', '................', '................', '................', '................', '................'],
  skull: ['....XXXXXXXX....', '..XXXXXXXXXXXX..', '.XXXXXXXXXXXXXX.', '.XX...XXXX...XX.', '.XX...XXXX...XX.', '.XXXXXXXXXXXXXX.', '..XXXXX..XXXXX..', '...XXXXXXXXXX...', '...X.X.XX.X.X...', '....XXXXXXXX....', '................', '................', '................', '................', '................', '................'],
};
const W = 128, H = 32;
export class DMD {
  constructor(canvas) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.buf = new Float32Array(W * H); this.q = []; this.cur = null; this.t = 0; this.idle = null; this.color = [255, 110, 20]; this.glow = true;
    this.small = document.createElement('canvas'); this.small.width = W; this.small.height = H; this.sctx = this.small.getContext('2d'); this.img = this.sctx.createImageData(W, H);
    this.tc = document.createElement('canvas'); this.tc.width = W; this.tc.height = H; this.tctx = this.tc.getContext('2d', { willReadFrequently: true });
    this.stars = Array.from({ length: 40 }, () => [Math.random() * W, Math.random() * H, 0.3 + Math.random()]);
  }
  setColor(hex) { const n = parseInt(hex.slice(1), 16); this.color = [n >> 16 & 255, n >> 8 & 255, n & 255]; this.mask = null; }
  show(o) { if (o.now) this.q.length = 0; this.q.push(Object.assign({ dur: 1.5 }, o)); if (this.q.length > 6) this.q.splice(1, this.q.length - 6); if (o.now) this.cur = null; }
  clearQueue() { this.q.length = 0; this.cur = null; }
  busy() { return !!this.cur; }
  update(dt) { this.t += dt; if (this.cur) { this.cur.t += dt; if (this.cur.t >= this.cur.dur) this.cur = null; } if (!this.cur && this.q.length) { this.cur = this.q.shift(); this.cur.t = 0; } }
  /* ---------- drawing into the dot buffer ---------- */
  clr() { this.buf.fill(0); }
  px(x, y, v = 1) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < W && y < H) { const i = y * W + x; if (v > this.buf[i]) this.buf[i] = v; } }
  text5(s, x, y, v = 1, align = 'l') { s = String(s).toUpperCase(); const w = s.length * 6 - 1; if (align === 'c' && w > W) { const span = w - W + 8, per = span / 22 + 1.6, ph = (this.t % (per * 2)) / per; x = 4 - Math.round(Math.max(0, Math.min(1, ph < 1 ? ph * 1.25 - 0.1 : (2 - ph) * 1.25 - 0.1)) * span); } else if (align === 'c') x = Math.round((W - w) / 2 + x); else if (align === 'r') x = x - w; for (const ch of s) { const g = F5[ch] || F5['?']; for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r] >> (4 - c) & 1) this.px(x + c, y + r, v); x += 6; } return w; }
  big(s, y0, h, v = 1, scale = 1, dx = 0) { // thresholded bold face, auto-fit to the panel
    const c = this.tctx; c.clearRect(0, 0, W, H); let size = Math.floor(h * 1.18 * scale); c.font = `900 ${size}px "Arial Black", Impact, "Helvetica Neue", Arial, sans-serif`; c.textBaseline = 'middle'; c.textAlign = 'center';
    let w = c.measureText(s).width; while (w > 124 * Math.max(1, scale) && size > 7) { size--; c.font = `900 ${size}px "Arial Black", Impact, Arial, sans-serif`; w = c.measureText(s).width; }
    c.fillStyle = '#fff'; c.fillText(s, W / 2 + dx, y0 + h / 2 + 1); const d = c.getImageData(0, 0, W, H).data;
    for (let i = 0; i < W * H; i++) { const a = d[i * 4 + 3] / 255; if (a > 0.45) { const y = (i / W) | 0; if (y >= y0 - 2 && y < y0 + h + 2) this.buf[i] = Math.max(this.buf[i], v * (a > 0.8 ? 1 : 0.6)); } }
  }
  icon(name, x, y, v = 1) { const ic = ICON[name]; if (!ic) return; ic.forEach((row, r) => { for (let c = 0; c < row.length; c++) if (row[c] === 'X') this.px(x + c, y + r, v); }); }
  frame(o) { // a timed message with its animation
    const t = o.t, a = o.anim || '', k = Math.min(1, t / 0.35);
    if (/jackpot|mb|wizard|super|warp/.test(a)) { for (const s of this.stars) { s[0] -= s[2] * (a === 'warp' ? 6 : 2.5); if (s[0] < 0) s[0] += W; this.px(s[0], s[1], 0.25 + 0.2 * s[2]); if (a === 'warp') this.px(s[0] + 1, s[1], 0.2); } }
    if (/burst|jackpot|skill|super|mb/.test(a) && t < 0.8) { const n = 18; for (let i = 0; i < n; i++) { const an = i / n * Math.PI * 2 + t; for (let r = t * 140; r < t * 140 + 10; r++) this.px(64 + Math.cos(an) * r, 16 + Math.sin(an) * r * 0.5, 0.55); } }
    if (/lock|mode|heli/.test(a) && t < 0.4) { const w = (1 - t / 0.4) * 64; for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) { this.px(x, y, 0.35); this.px(W - 1 - x, y, 0.35); } }
    const ico = { ghost: 'ghost', trex: 'trex', raptor: 'raptor', heli: 'heli', zap: 'bolt', warp: 'ship', wizard: 'star', skull: 'skull', mode: o.art === 'hunt' || o.art === 'hatch' ? 'raptor' : null }[a];
    const blink = /flash|eb/.test(a) && Math.floor(t * 6) % 2 === 1;
    const scale = /jackpot|mb|super|wizard/.test(a) ? 1 + Math.max(0, 1 - t / 0.3) * 1.2 : 1;
    if (ico) { const bob = Math.round(Math.sin(t * 8) * 1); this.icon(ico, 2, 8 + bob, 1); this.icon(ico, 110, 8 - bob, 1); }
    if (!blink) {
      const top = o.top, bot = o.bottom, big = o.big;
      if (top) this.text5(top, 0, 0, 0.85, 'c');
      if (bot) this.text5(bot, 0, 25, 0.85, 'c');
      if (big) { const y0 = top ? 8 : (bot ? 1 : 2), h = top && bot ? 16 : top || bot ? 22 : 28; this.big(big, top ? y0 : y0, h, 1, scale); }
    }
    if (/eb|wizard|super|mb/.test(a)) { const p = Math.floor(t * 40); for (let i = 0; i < 2 * (W + H); i += 1) if ((i + p) % 8 < 3) { const [x, y] = i < W ? [i, 0] : i < W + H ? [W - 1, i - W] : i < 2 * W + H ? [2 * W + H - i, H - 1] : [0, 2 * (W + H) - i]; this.px(x, y, 0.7); } }
    if (a === 'count' && t > 0.2) { /* bonus count-up ticks */ }
    return k;
  }
  render() {
    this.clr();
    if (this.cur) this.frame(this.cur); else if (this.idle) this.idle(this, this.t);
    // to image
    const d = this.img.data, [r, g, b] = this.color;
    for (let i = 0; i < W * H; i++) { const v = this.buf[i]; const q = v <= 0 ? 0 : v < 0.3 ? 0.28 : v < 0.6 ? 0.55 : v < 0.85 ? 0.78 : 1; d[i * 4] = r * q; d[i * 4 + 1] = g * q; d[i * 4 + 2] = b * q; d[i * 4 + 3] = 255; }
    this.sctx.putImageData(this.img, 0, 0);
    const cv = this.cv, c = this.ctx, cw = cv.width, ch = cv.height;
    if (!this.mask || this.mask.width !== cw || this.mask.height !== ch) this.makeMask(cw, ch);
    c.imageSmoothingEnabled = false; c.fillStyle = '#000'; c.fillRect(0, 0, cw, ch);
    c.drawImage(this.small, this.ox, this.oy, this.dw, this.dh);
    c.drawImage(this.mask, 0, 0);
    if (this.glow) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.35; c.imageSmoothingEnabled = true; c.filter = 'blur(' + Math.max(2, this.cell * 0.9) + 'px)'; c.drawImage(this.small, this.ox, this.oy, this.dw, this.dh); c.filter = 'none'; c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
  }
  makeMask(cw, ch) {
    const cell = Math.max(1, Math.min(cw / W, ch / H)); this.cell = cell; this.dw = cell * W; this.dh = cell * H; this.ox = Math.round((cw - this.dw) / 2); this.oy = Math.round((ch - this.dh) / 2);
    const m = this.mask = document.createElement('canvas'); m.width = cw; m.height = ch; const c = m.getContext('2d');
    c.fillStyle = '#000'; c.fillRect(0, 0, cw, ch); c.globalCompositeOperation = 'destination-out';
    const rr = cell * 0.42; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { c.beginPath(); c.arc(this.ox + (x + 0.5) * cell, this.oy + (y + 0.5) * cell, rr, 0, 6.2832); c.fill(); }
    c.globalCompositeOperation = 'source-over'; const [r, g, b] = this.color; c.fillStyle = `rgba(${r},${g},${b},0.07)`;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { c.beginPath(); c.arc(this.ox + (x + 0.5) * cell, this.oy + (y + 0.5) * cell, rr, 0, 6.2832); c.fill(); }
  }
}
