/* Original clubs and athletes. No real league, team, or player names. */
export const TEAMS = [
  { id: 'hk', city: 'Harbor', name: 'Kings', abbr: 'HAR', pri: '#0b1f4d', sec: '#e0b43a', trim: '#f4f1e6', crowd: '#1a3a7a' },
  { id: 'ir', city: 'Iron Range', name: 'Miners', abbr: 'IRN', pri: '#1a1a1c', sec: '#d4651a', trim: '#f0e6d8', crowd: '#3a2a22' },
  { id: 'cs', city: 'Cascade', name: 'Storm', abbr: 'CAS', pri: '#0c4f55', sec: '#d7e4ea', trim: '#7ad0d6', crowd: '#1a5a62' },
  { id: 'rm', city: 'Red Mesa', name: 'Outlaws', abbr: 'MSA', pri: '#7a1420', sec: '#e6c48a', trim: '#f3e6c8', crowd: '#6a2430' },
  { id: 'nw', city: 'Northline', name: 'Wolves', abbr: 'NLW', pri: '#0e2a44', sec: '#c9d7e8', trim: '#8fb4d6', crowd: '#1c3d5c' },
  { id: 'bv', city: 'Bayou', name: 'Vipers', abbr: 'BAY', pri: '#0d3b24', sec: '#d4b03a', trim: '#e8f0d8', crowd: '#1a4a30' },
  { id: 'mv', city: 'Metro', name: 'Voltage', abbr: 'MET', pri: '#3a1466', sec: '#c6f04a', trim: '#f2e8ff', crowd: '#4a2080' },
  { id: 'ph', city: 'Prairie', name: 'Hawks', abbr: 'PRA', pri: '#4a2e14', sec: '#e8c15a', trim: '#f6edd4', crowd: '#5a3a1c' },
];

const FIRST = ['Jalen','Marcus','Theo','Andre','Cole','Darius','Evan','Felix','Grant','Hugo','Isaiah','Jonah','Kai','Leon','Malik','Nico','Omar','Paul','Quinn','Rafa','Seth','Troy','Uri','Vince','Wes','Xavier','Yuri','Zane','Adrian','Boone','Caleb','Desmond','Ellis','Ford','Gideon','Hank','Ivan','Jules','Knox','Lamar'];
const LAST = ['Voss','Hale','Crowe','Briggs','Lang','Phelps','Okada','Reeve','Sloan','Dunn','Keene','Marsh','Pritchard','Yates','Colter','Boone','Hart','Ibarra','Joss','Kline','Laird','Mott','Nash','Ortega','Poe','Quill','Rourke','Sutter','Thorne','Underhill','Vega','Walsh','York','Zimmer','Ashford','Bellamy','Carver','Dalton','Ellison','Frost'];

const OFF_ROLES = ['QB','HB','FB','WRX','WRZ','TE','LT','LG','C','RG','RT'];
const DEF_ROLES = ['LE','NT','DT','RE','LOLB','MLB','ROLB','LCB','RCB','FS','SS'];
export const ALL_ROLES = OFF_ROLES.concat(DEF_ROLES);

const ROLE_NUM = { QB: 12, HB: 24, FB: 38, WRX: 81, WRZ: 11, TE: 87, LT: 72, LG: 64, C: 55, RG: 66, RT: 77, LE: 90, NT: 96, DT: 93, RE: 91, LOLB: 52, MLB: 54, ROLB: 58, LCB: 21, RCB: 26, FS: 32, SS: 41 };

function ratingsFor(role, rng) {
  const r = (b, s = 8) => Math.round(clamp(b + (rng() - 0.5) * s * 2, 48, 97));
  const base = {
    QB: { spd: 72, acc: 84, str: 62, agi: 74, awr: 86, tak: 40, cth: 55, kck: 40, blk: 42 },
    HB: { spd: 88, acc: 50, str: 74, agi: 88, awr: 76, tak: 48, cth: 74, kck: 40, blk: 58 },
    FB: { spd: 78, acc: 46, str: 84, agi: 72, awr: 78, tak: 62, cth: 68, kck: 40, blk: 82 },
    WRX: { spd: 90, acc: 48, str: 62, agi: 90, awr: 80, tak: 42, cth: 86, kck: 40, blk: 52 },
    WRZ: { spd: 89, acc: 48, str: 60, agi: 89, awr: 78, tak: 42, cth: 84, kck: 40, blk: 50 },
    TE: { spd: 78, acc: 48, str: 80, agi: 74, awr: 80, tak: 55, cth: 80, kck: 40, blk: 78 },
    LT: { spd: 68, acc: 40, str: 88, agi: 70, awr: 82, tak: 50, cth: 40, kck: 40, blk: 88 },
    LG: { spd: 66, acc: 40, str: 90, agi: 68, awr: 84, tak: 52, cth: 40, kck: 40, blk: 90 },
    C: { spd: 64, acc: 42, str: 86, agi: 68, awr: 88, tak: 50, cth: 42, kck: 40, blk: 88 },
    RG: { spd: 66, acc: 40, str: 89, agi: 68, awr: 82, tak: 52, cth: 40, kck: 40, blk: 88 },
    RT: { spd: 68, acc: 40, str: 87, agi: 70, awr: 80, tak: 50, cth: 40, kck: 40, blk: 86 },
    LE: { spd: 80, acc: 40, str: 84, agi: 78, awr: 78, tak: 80, cth: 48, kck: 40, blk: 50 },
    NT: { spd: 68, acc: 40, str: 92, agi: 66, awr: 76, tak: 82, cth: 42, kck: 40, blk: 52 },
    DT: { spd: 72, acc: 40, str: 90, agi: 70, awr: 76, tak: 82, cth: 44, kck: 40, blk: 52 },
    RE: { spd: 82, acc: 40, str: 82, agi: 80, awr: 78, tak: 80, cth: 48, kck: 40, blk: 50 },
    LOLB: { spd: 82, acc: 42, str: 78, agi: 80, awr: 80, tak: 84, cth: 62, kck: 40, blk: 55 },
    MLB: { spd: 80, acc: 42, str: 82, agi: 78, awr: 86, tak: 88, cth: 64, kck: 40, blk: 55 },
    ROLB: { spd: 83, acc: 42, str: 76, agi: 82, awr: 80, tak: 84, cth: 62, kck: 40, blk: 55 },
    LCB: { spd: 91, acc: 42, str: 62, agi: 90, awr: 82, tak: 70, cth: 78, kck: 40, blk: 48 },
    RCB: { spd: 90, acc: 42, str: 62, agi: 89, awr: 80, tak: 70, cth: 76, kck: 40, blk: 48 },
    FS: { spd: 88, acc: 44, str: 68, agi: 86, awr: 86, tak: 76, cth: 80, kck: 40, blk: 50 },
    SS: { spd: 84, acc: 44, str: 76, agi: 82, awr: 84, tak: 84, cth: 74, kck: 40, blk: 52 },
    K: { spd: 70, acc: 40, str: 60, agi: 72, awr: 74, tak: 40, cth: 50, kck: 86, blk: 40 },
    P: { spd: 70, acc: 42, str: 62, agi: 72, awr: 76, tak: 42, cth: 52, kck: 84, blk: 40 },
    LS: { spd: 64, acc: 40, str: 80, agi: 66, awr: 80, tak: 50, cth: 48, kck: 40, blk: 70 },
    H: { spd: 72, acc: 50, str: 60, agi: 74, awr: 78, tak: 40, cth: 70, kck: 40, blk: 42 },
  }[role];
  const o = {};
  for (const k of Object.keys(base)) o[k] = r(base[k]);
  if (role === 'QB') o.kck = r(55, 10);
  return o;
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

export function rosterFor(teamId, seed = 1) {
  const team = TEAMS.find(t => t.id === teamId) || TEAMS[0];
  let s = (seed + teamId.charCodeAt(0) * 97) >>> 0;
  const rng = () => { s = Math.imul(s ^ s >>> 15, 1 | s); s ^= s + Math.imul(s ^ s >>> 7, 61 | s); return ((s ^ s >>> 14) >>> 0) / 4294967296; };
  const used = new Set();
  const mk = (role, i) => {
    let name;
    do { name = FIRST[Math.floor(rng() * FIRST.length)] + ' ' + LAST[Math.floor(rng() * LAST.length)]; } while (used.has(name));
    used.add(name);
    const skin = ['#f0c7a0', '#e0ac7e', '#c68642', '#8d5524', '#5c3317', '#f3d1b0'][Math.floor(rng() * 6)];
    return { id: team.id + '-' + role, team: team.id, role, name, num: ROLE_NUM[role] + (i % 3), ratings: ratingsFor(role, rng), skin, height: role.match(/T$|G$|^C$|NT|DT|TE|FB/) ? 1.96 : 1.86 };
  };
  const offense = OFF_ROLES.map((r, i) => mk(r, i));
  const defense = DEF_ROLES.map((r, i) => mk(r, i));
  const specialists = [
    mk('K', 0), mk('P', 1), mk('LS', 2), mk('H', 3),
  ].map((p, i) => {
    p.role = ['K', 'P', 'LS', 'H'][i];
    p.ratings.kck = 78 + Math.floor(rng() * 16);
    p.num = [3, 8, 49, 15][i];
    return p;
  });
  return { team, offense, defense, specialists };
}

export function teamById(id) { return TEAMS.find(t => t.id === id) || TEAMS[0]; }

export { OFF_ROLES, DEF_ROLES };
