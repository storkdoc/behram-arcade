import fs from 'fs';
import { execSync } from 'child_process';
export function draw(T, file, paths = [], marks = []) {
  const S = 800, X = x => (x * S).toFixed(1), Y = y => ((T.H - y) * S).toFixed(1);
  let o = `<svg xmlns="http://www.w3.org/2000/svg" width="${T.W * S}" height="${T.H * S}" style="background:#111"><rect width="100%" height="100%" fill="#16161c"/>`;
  for (const s of T.segs) { const c = { wall: '#ccc', rubber: '#fff', sling: '#f44', drop: '#fc0', target: '#0cf', gate: '#0f0' }[s.kind] || '#ccc'; o += `<line x1="${X(s.ax)}" y1="${Y(s.ay)}" x2="${X(s.bx)}" y2="${Y(s.by)}" stroke="${c}" stroke-width="2"/>`; }
  for (const c of T.circs) o += `<circle cx="${X(c.x)}" cy="${Y(c.y)}" r="${(c.r * S).toFixed(1)}" fill="${c.kind === 'bumper' ? '#d33' : '#aaa'}"/>`;
  for (const l of T.lines) o += `<line x1="${X(l.ax)}" y1="${Y(l.ay)}" x2="${X(l.bx)}" y2="${Y(l.by)}" stroke="${l.spinner ? '#f0f' : '#4a4'}" stroke-width="1.5" stroke-dasharray="3 2"/><text x="${X(l.ax)}" y="${Y(l.ay) - 2}" fill="#6c6" font-size="9">${l.id}</text>`;
  for (const s of T.saucers) o += `<circle cx="${X(s.x)}" cy="${Y(s.y)}" r="${(s.r * S).toFixed(1)}" fill="none" stroke="#fa0" stroke-width="2"/><text x="${X(s.x) + 8}" y="${Y(s.y)}" fill="#fa0" font-size="10">${s.id}</text>`;
  for (const r of T.rails) { o += `<polyline points="${r.pts.map(p => X(p[0]) + ',' + Y(p[1])).join(' ')}" fill="none" stroke="${r.kind === 'wire' ? '#8af' : '#5f5'}" stroke-width="3" opacity=".6"/>`; if (r.mouth) o += `<line x1="${X(r.mouth.ax)}" y1="${Y(r.mouth.ay)}" x2="${X(r.mouth.bx)}" y2="${Y(r.mouth.by)}" stroke="#ff0" stroke-width="4"/><text x="${X(r.mouth.ax)}" y="${Y(r.mouth.ay) + 12}" fill="#ff0" font-size="10">${r.id}</text>`; }
  for (const f of T.flippers) { const a = f.side === 'L' ? -30 : 210; o += `<line x1="${X(f.px)}" y1="${Y(f.py)}" x2="${X(f.px + Math.cos(a * Math.PI / 180) * (f.len || .072))}" y2="${Y(f.py + Math.sin(a * Math.PI / 180) * (f.len || .072))}" stroke="#fff" stroke-width="12" stroke-linecap="round"/>`; }
  const cols = ['#0ff', '#f0f', '#ff0', '#0f0', '#f80', '#88f', '#f88', '#8f8'];
  paths.forEach((p, i) => { o += `<polyline points="${p.map(q => X(q[0]) + ',' + Y(q[1])).join(' ')}" fill="none" stroke="${cols[i % cols.length]}" stroke-width="1.2" opacity=".85"/>`; });
  for (const m of marks) o += `<circle cx="${X(m[0])}" cy="${Y(m[1])}" r="4" fill="${m[2] || '#f00'}"/>`;
  o += '</svg>'; fs.writeFileSync(file + '.svg', o);
  execSync(`python3 -c "import cairosvg;cairosvg.svg2png(url='${file}.svg',write_to='${file}.png')"`);
}
