/* Playbook: formations, routes, blocks, defensive calls. Coordinates are yards
   relative to the ball: +x offense's right, +z downfield for the offense. */

export const OFF_PLAYS = [
  { id: 'inside', name: 'Inside Zone', form: 'iform', type: 'run', hole: 0.4, carrier: 'HB', lead: 'FB',
    routes: { WRX: 'stalk', WRZ: 'stalk', TE: 'base', FB: 'lead', HB: 'iso' },
    blocks: { LT: 'drive', LG: 'drive', C: 'drive', RG: 'drive', RT: 'drive', TE: 'base' },
    read: 'Hit the A-gap behind the left guard. LG must seal the shade.' },
  { id: 'power', name: 'Power O', form: 'iform', type: 'run', hole: -1.6, carrier: 'HB', lead: 'FB', pull: 'LG',
    routes: { WRX: 'stalk', WRZ: 'stalk', TE: 'down', FB: 'kick', HB: 'power' },
    blocks: { LT: 'down', LG: 'pull', C: 'back', RG: 'drive', RT: 'drive', TE: 'down' },
    read: 'LG pulls and kicks the end. Follow the fullback through the B-gap.' },
  { id: 'stretch', name: 'Stretch Right', form: 'single', type: 'run', hole: 3.4, carrier: 'HB',
    routes: { WRX: 'stalk', WRZ: 'stalk', TE: 'reach', HB: 'stretch' },
    blocks: { LT: 'reach', LG: 'reach', C: 'reach', RG: 'reach', RT: 'reach', TE: 'reach' },
    read: 'Press the edge, then cut up if the alley closes.' },
  { id: 'dive', name: 'Goal-Line Dive', form: 'goal', type: 'run', hole: 0.2, carrier: 'FB',
    routes: { WRX: 'stalk', TE: 'down', FB: 'dive', HB: 'fake' },
    blocks: { LT: 'drive', LG: 'drive', C: 'drive', RG: 'drive', RT: 'drive', TE: 'down' },
    read: 'Fourth and one. FB hits the pile. LG has to win the first half-step.' },
  { id: 'boot', name: 'Play-Action Boot', form: 'iform', type: 'pass', playAction: true, drop: 5, carrier: 'HB',
    routes: { WRX: 'comeback', WRZ: 'flat', TE: 'drag', FB: 'flatL', HB: 'fake', QB: 'bootR' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'slideR', TE: 'chip' },
    read: 'Sell the dive, boot right. TE drag is the hot throw if the edge crashes.' },
  { id: 'slant', name: 'Quick Slant', form: 'gun', type: 'pass', drop: 3,
    routes: { WRX: 'slant', WRZ: 'slant', SLOT: 'bubble', TE: 'flat', HB: 'check', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass', HB: 'scan' },
    read: 'Three-step. Slant beats press if the release is clean; bubble if they bail.' },
  { id: 'curl', name: 'Curl Flat', form: 'gun', type: 'pass', drop: 5,
    routes: { WRX: 'curl', WRZ: 'curl', SLOT: 'flat', TE: 'seam', HB: 'flat', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Sit in the hole of the zone. If they squat, take the flat.' },
  { id: 'post', name: 'Post Dig', form: 'gun', type: 'pass', drop: 7,
    routes: { WRX: 'post', WRZ: 'dig', SLOT: 'out', TE: 'seam', HB: 'check', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass', HB: 'scan' },
    read: 'Hold the safety with the post. Dig comes open behind the linebackers.' },
  { id: 'screen', name: 'HB Screen', form: 'gun', type: 'pass', drop: 3, screen: true,
    routes: { WRX: 'stalk', WRZ: 'stalk', SLOT: 'stalk', TE: 'release', HB: 'screen', QB: 'gun' },
    blocks: { LT: 'screen', LG: 'screen', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Let the rush come. Guards release to the alley.' },
  { id: 'draw', name: 'QB Draw', form: 'gun', type: 'run', hole: 0, carrier: 'QB', draw: true,
    routes: { WRX: 'go', WRZ: 'go', SLOT: 'go', TE: 'go', HB: 'scan', QB: 'draw' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Show pass, then burst through the A-gap after the rush widens.' },
  { id: 'smash', name: 'Smash', form: 'gun', type: 'pass', drop: 5,
    routes: { WRX: 'hitch', WRZ: 'corner', SLOT: 'seam', TE: 'flat', HB: 'check', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Corner over the hitch. High-low the corner.' },
  { id: 'mesh', name: 'Mesh', form: 'gun', type: 'pass', drop: 5,
    routes: { WRX: 'drag', WRZ: 'dragR', SLOT: 'sit', TE: 'corner', HB: 'angle', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Rub routes. Find the first man who clears the mesh.' },
  { id: 'flood', name: 'Flood Right', form: 'gun', type: 'pass', drop: 5,
    routes: { WRX: 'comeback', WRZ: 'go', SLOT: 'out', TE: 'flat', HB: 'flat', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'slideR', RT: 'slideR' },
    read: 'Three levels to the right. Take the first open window.' },
  { id: 'sneak', name: 'QB Sneak', form: 'goal', type: 'run', hole: 0, carrier: 'QB', sneak: true,
    routes: { WRX: 'stalk', TE: 'down', FB: 'dive', HB: 'fake', QB: 'sneak' },
    blocks: { LT: 'drive', LG: 'drive', C: 'drive', RG: 'drive', RT: 'drive' },
    read: 'Short yardage. Center snap, QB follows the guard\'s hip.' },
  { id: 'spike', name: 'Spike', form: 'gun', type: 'spike', drop: 1,
    routes: { QB: 'gun' }, blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Stop the clock.' },
  { id: 'kneel', name: 'Kneel', form: 'victory', type: 'kneel',
    routes: { QB: 'kneel' }, blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Victory. Take a knee.' },
  { id: 'hail', name: 'Hail Mary', form: 'gun', type: 'pass', drop: 7,
    routes: { WRX: 'fade', WRZ: 'fade', SLOT: 'go', TE: 'seam', HB: 'check', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Launch it to the end zone and go get it.' },
  { id: 'pa-deep', name: 'Play-Action Post', form: 'iform', type: 'pass', playAction: true, drop: 7, carrier: 'HB',
    routes: { WRX: 'post', WRZ: 'go', TE: 'seam', FB: 'flat', HB: 'fake', QB: 'drop' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Sell the run. Post over the top if the safety bites.' },
  { id: 'toss', name: 'Toss Sweep', form: 'iform', type: 'run', hole: 6.2, carrier: 'HB', toss: true,
    routes: { WRX: 'stalk', WRZ: 'crack', TE: 'reach', FB: 'kick', HB: 'toss' },
    blocks: { LT: 'reach', LG: 'pull', C: 'reach', RG: 'reach', RT: 'reach', TE: 'reach' },
    read: 'Pitch wide. LG pulls around the edge.' },
  { id: 'stick', name: 'Stick', form: 'gun', type: 'pass', drop: 3,
    routes: { WRX: 'fade', WRZ: 'hitch', SLOT: 'stick', TE: 'flat', HB: 'check', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Stick vs zone, fade vs press.' },
  { id: 'iso', name: 'Iso Lead', form: 'iform', type: 'run', hole: 0.6, carrier: 'HB', lead: 'FB',
    routes: { WRX: 'stalk', WRZ: 'stalk', TE: 'base', FB: 'lead', HB: 'iso' },
    blocks: { LT: 'drive', LG: 'drive', C: 'drive', RG: 'drive', RT: 'drive', TE: 'base' },
    read: 'Fullback leads through the A-gap. Follow his hip.' },
  { id: 'counter', name: 'Counter Weak', form: 'iform', type: 'run', hole: -2.2, carrier: 'HB', pull: 'RG',
    routes: { WRX: 'stalk', WRZ: 'stalk', TE: 'down', FB: 'kick', HB: 'power' },
    blocks: { LT: 'down', LG: 'down', C: 'back', RG: 'pull', RT: 'drive', TE: 'down' },
    read: 'False step one way, then hit the backside behind the puller.' },
  { id: 'zone-read', name: 'Zone Read', form: 'gun', type: 'run', hole: 1.1, carrier: 'HB',
    routes: { WRX: 'stalk', WRZ: 'stalk', SLOT: 'stalk', TE: 'base', HB: 'iso', QB: 'mesh' },
    blocks: { LT: 'reach', LG: 'reach', C: 'reach', RG: 'reach', RT: 'reach' },
    read: 'Read the end. Give if he crashes, keep if he sits.' },
  { id: 'pitch', name: 'Speed Option', form: 'gun', type: 'run', hole: 5.4, carrier: 'HB', toss: true,
    routes: { WRX: 'stalk', WRZ: 'crack', SLOT: 'stalk', TE: 'reach', HB: 'toss' },
    blocks: { LT: 'reach', LG: 'pull', C: 'reach', RG: 'reach', RT: 'reach' },
    read: 'Pitch wide and turn the corner.' },
  { id: 'duo', name: 'Duo', form: 'single', type: 'run', hole: -0.3, carrier: 'HB',
    routes: { WRX: 'stalk', WRZ: 'stalk', TE: 'down', HB: 'iso' },
    blocks: { LT: 'drive', LG: 'drive', C: 'drive', RG: 'drive', RT: 'drive', TE: 'down' },
    read: 'Double teams at the point. Press until the crease shows.' },
  { id: 'levels', name: 'Levels', form: 'gun', type: 'pass', drop: 5,
    routes: { WRX: 'dig', WRZ: 'in', SLOT: 'sit', TE: 'drag', HB: 'flat', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'High-low the linebackers. Dig over the sit route.' },
  { id: 'y-cross', name: 'Y Cross', form: 'gun', type: 'pass', drop: 5,
    routes: { WRX: 'post', WRZ: 'comeback', SLOT: 'flat', TE: 'drag', HB: 'check', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Tight end crosses the field. Comeback if the cross is covered.' },
  { id: 'four-verts', name: 'Four Verticals', form: 'gun', type: 'pass', drop: 5,
    routes: { WRX: 'go', WRZ: 'go', SLOT: 'seam', TE: 'seam', HB: 'check', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass', HB: 'scan' },
    read: 'Stretch the safeties. Take the first seam that stays open.' },
  { id: 'dagger', name: 'Dagger', form: 'gun', type: 'pass', drop: 7,
    routes: { WRX: 'dig', WRZ: 'go', SLOT: 'seam', TE: 'flat', HB: 'check', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Clear the safety with the go. Dig sits behind the linebackers.' },
  { id: 'spacing', name: 'Spacing', form: 'gun', type: 'pass', drop: 3,
    routes: { WRX: 'hitch', WRZ: 'hitch', SLOT: 'stick', TE: 'flat', HB: 'flat', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Five underneath. Throw the first window before the rush arrives.' },
  { id: 'sail', name: 'Sail', form: 'gun', type: 'pass', drop: 5,
    routes: { WRX: 'comeback', WRZ: 'corner', SLOT: 'out', TE: 'flat', HB: 'flat', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'slideR', RT: 'slideR' },
    read: 'Corner, out, flat. Work high to low.' },
  { id: 'sluggo', name: 'Sluggo', form: 'gun', type: 'pass', drop: 5,
    routes: { WRX: 'fade', WRZ: 'go', SLOT: 'slant', TE: 'seam', HB: 'angle', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Sell the slant, then go. Best against squat corners.' },
  { id: 'pa-cross', name: 'Play-Action Cross', form: 'iform', type: 'pass', playAction: true, drop: 5, carrier: 'HB',
    routes: { WRX: 'drag', WRZ: 'post', TE: 'dragR', FB: 'flat', HB: 'fake', QB: 'drop' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Sell the dive. Crossers come open behind the linebackers.' },
  { id: 'boot-left', name: 'Boot Left', form: 'iform', type: 'pass', playAction: true, drop: 5, carrier: 'HB',
    routes: { WRX: 'flat', WRZ: 'comeback', TE: 'dragR', FB: 'flatL', HB: 'fake', QB: 'bootR' },
    blocks: { LT: 'slideR', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass', TE: 'chip' },
    read: 'Boot away from the tight end. Throw the drag or the flat.' },
  { id: 'te-seam', name: 'TE Seam', form: 'gun', type: 'pass', drop: 5,
    routes: { WRX: 'out', WRZ: 'hitch', SLOT: 'flat', TE: 'seam', HB: 'check', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Tight end up the seam if the safety widens.' },
  { id: 'hb-angle', name: 'HB Angle', form: 'gun', type: 'pass', drop: 3,
    routes: { WRX: 'slant', WRZ: 'go', SLOT: 'flat', TE: 'flat', HB: 'angle', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Back swings late. Check him if the slant is jumped.' },
  { id: 'fade-out', name: 'Fade Out', form: 'gun', type: 'pass', drop: 5,
    routes: { WRX: 'fade', WRZ: 'out', SLOT: 'corner', TE: 'flat', HB: 'check', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Fade the boundary, out to the field.' },
  { id: 'mesh-sit', name: 'Mesh Sit', form: 'gun', type: 'pass', drop: 5,
    routes: { WRX: 'drag', WRZ: 'dragR', SLOT: 'sit', TE: 'corner', HB: 'angle', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Let the mesh clear, then hit the sit or the angle.' },
  { id: 'red-smash', name: 'Red Zone Smash', form: 'gun', type: 'pass', drop: 3,
    routes: { WRX: 'hitch', WRZ: 'corner', SLOT: 'flat', TE: 'fade', HB: 'check', QB: 'gun' },
    blocks: { LT: 'pass', LG: 'pass', C: 'pass', RG: 'pass', RT: 'pass' },
    read: 'Corner over the hitch in the tight red zone.' },
  { id: 'qb-power', name: 'QB Power', form: 'goal', type: 'run', hole: -1.2, carrier: 'QB',
    routes: { WRX: 'stalk', TE: 'down', FB: 'lead', HB: 'fake', QB: 'sneak' },
    blocks: { LT: 'down', LG: 'pull', C: 'back', RG: 'drive', RT: 'drive' },
    read: 'Quarterback follows the puller. Short yardage.' },
];

export const DEF_PLAYS = [
  { id: 'goal', name: 'Goal Line', front: 'goal', cover: 'man', rush: 6, shell: 'tight',
    read: 'Eight in the box. Spill everything inside.' },
  { id: 'cover0', name: 'Cover 0 Blitz', front: 'over', cover: 'man', rush: 6, blitz: ['MLB', 'SS'], shell: 'press',
    read: 'All-out. Win now or the slant is gone.' },
  { id: 'cover1', name: 'Cover 1 Man', front: 'under', cover: 'man', rush: 4, shell: 'press',
    read: 'Man under. Safety is the last help.' },
  { id: 'cover2', name: 'Cover 2', front: 'under', cover: 'cover2', rush: 4, shell: 'off',
    read: 'Two deep. Squat corners, hook-curl backers.' },
  { id: 'cover3', name: 'Cover 3', front: 'over', cover: 'cover3', rush: 4, shell: 'off',
    read: 'Three deep. Force the ball underneath.' },
  { id: 'tampa', name: 'Tampa 2', front: 'under', cover: 'tampa', rush: 4, shell: 'off',
    read: 'Mike carries the seam. Safeties split the field.' },
  { id: 'nickel', name: 'Nickel Zone', front: 'nickel', cover: 'cover3', rush: 4, shell: 'off',
    read: 'Five DBs. Rally to the flat.' },
  { id: 'fire', name: 'Fire Zone', front: 'over', cover: 'cover3', rush: 5, blitz: ['LOLB'], shell: 'off',
    read: 'Zone blitz. Drop the end, bring the backer.' },
  { id: 'prevent', name: 'Prevent', front: 'under', cover: 'prevent', rush: 3, shell: 'deep',
    read: 'Keep everything in front. Protect the end zone.' },
  { id: 'contain', name: 'Contain Rush', front: 'over', cover: 'cover2', rush: 4, contain: true, shell: 'off',
    read: 'Rush lanes. Do not let the boot escape.' },
  { id: 'cover4', name: 'Cover 4 Quarters', front: 'under', cover: 'cover3', rush: 4, shell: 'deep',
    read: 'Four across. Match verticals and rally late.' },
  { id: 'cover6', name: 'Cover 6', front: 'over', cover: 'cover2', rush: 4, shell: 'off',
    read: 'Quarter-quarter-half. Cloud the boundary.' },
  { id: 'mike', name: 'Mike Blitz', front: 'under', cover: 'cover1', rush: 5, blitz: ['MLB'], shell: 'press',
    read: 'Mike through the A-gap. Man behind it.' },
  { id: 'sam', name: 'Sam Fire', front: 'over', cover: 'cover3', rush: 5, blitz: ['ROLB'], shell: 'off',
    read: 'Sam off the edge. Zone behind the pressure.' },
  { id: 'bear', name: 'Bear Front', front: 'goal', cover: 'man', rush: 5, shell: 'tight',
    read: 'Nose and ends covered. Stuff the interior.' },
  { id: 'dime', name: 'Dime Prevent', front: 'nickel', cover: 'prevent', rush: 3, shell: 'deep',
    read: 'Extra defensive back. Keep the ball in front.' },
  { id: 'overload', name: 'Overload Right', front: 'over', cover: 'cover1', rush: 5, blitz: ['ROLB', 'SS'], shell: 'press',
    read: 'Load the right side. Man coverage away from the pressure.' },
  { id: 'tampa-fire', name: 'Tampa Fire', front: 'under', cover: 'tampa', rush: 5, blitz: ['LOLB'], shell: 'off',
    read: 'Will blitz, Mike carries the seam.' },
];

export const ST_PLAYS = {
  kickoff: { id: 'kickoff', name: 'Kickoff', type: 'kickoff' },
  onside: { id: 'onside', name: 'Onside Kick', type: 'onside' },
  punt: { id: 'punt', name: 'Punt', type: 'punt' },
  fg: { id: 'fg', name: 'Field Goal', type: 'fg' },
  xp: { id: 'xp', name: 'Extra Point', type: 'xp' },
  two: { id: 'two', name: 'Two-Point', type: 'two' },
};

export const FOURTH_OFF = ['dive', 'boot', 'slant'];
export const FOURTH_DEF = ['goal', 'cover0', 'cover2', 'contain'];

export function playById(id) {
  return OFF_PLAYS.find(p => p.id === id) || DEF_PLAYS.find(p => p.id === id) || ST_PLAYS[id] || OFF_PLAYS[0];
}

export function offenseCalls(situation) {
  if (!situation) return OFF_PLAYS.filter(p => !['spike', 'kneel', 'hail'].includes(p.id));
  const { down, toGo, yard, clock, scoreDiff, quarter } = situation;
  const list = OFF_PLAYS.filter(p => !['spike', 'kneel'].includes(p.id));
  if (clock <= 5 && quarter >= 4 && scoreDiff < 0) return OFF_PLAYS.filter(p => ['hail', 'slant', 'spike'].includes(p.id));
  if (clock <= 40 && scoreDiff > 0 && quarter >= 4) return OFF_PLAYS.filter(p => ['kneel', 'inside', 'dive'].includes(p.id));
  if (yard >= 97) return OFF_PLAYS.filter(p => ['dive', 'sneak', 'slant', 'inside', 'boot'].includes(p.id));
  if (down === 3 && toGo >= 8) return OFF_PLAYS.filter(p => p.type === 'pass' || p.id === 'screen' || p.id === 'draw');
  if (toGo <= 2) return OFF_PLAYS.filter(p => ['dive', 'sneak', 'inside', 'power', 'slant'].includes(p.id));
  return list;
}

export function defenseCalls(situation) {
  if (!situation) return DEF_PLAYS;
  if (situation.yard >= 95) return DEF_PLAYS.filter(p => ['goal', 'cover0', 'cover1', 'contain'].includes(p.id));
  if (situation.down >= 3 && situation.toGo >= 8) return DEF_PLAYS.filter(p => ['nickel', 'cover2', 'cover3', 'prevent', 'fire'].includes(p.id));
  if (situation.clock <= 20 && situation.scoreDiff > 0) return DEF_PLAYS.filter(p => ['prevent', 'cover3', 'tampa'].includes(p.id));
  return DEF_PLAYS.filter(p => p.id !== 'prevent');
}

/* Formation spots: role -> [x, z] offense-relative, z negative is backfield. */
export const FORMS = {
  iform: { QB: [0, -4.2], HB: [0, -7.0], FB: [0, -5.4], WRX: [-18.5, -0.8], WRZ: [18.5, -0.8], TE: [4.2, -0.6], SLOT: [-8, -0.8],
    LT: [-2.7, -0.5], LG: [-1.35, -0.5], C: [0, -0.5], RG: [1.35, -0.5], RT: [2.7, -0.5] },
  single: { QB: [0, -4.5], HB: [0, -6.6], FB: [0, -5.2], WRX: [-18, -0.8], WRZ: [16, -0.8], TE: [4.2, -0.6], SLOT: [-7.5, -1.2],
    LT: [-2.7, -0.5], LG: [-1.35, -0.5], C: [0, -0.5], RG: [1.35, -0.5], RT: [2.7, -0.5] },
  gun: { QB: [0, -5.0], HB: [-2.2, -5.0], FB: [2.4, -4.2], WRX: [-20, -0.6], WRZ: [20, -0.6], TE: [5.0, -0.8], SLOT: [-8.5, -0.8],
    LT: [-2.7, -0.5], LG: [-1.35, -0.5], C: [0, -0.5], RG: [1.35, -0.5], RT: [2.7, -0.5] },
  goal: { QB: [0, -1.6], HB: [0, -4.6], FB: [0, -3.0], WRX: [-12, -0.6], WRZ: [12, -0.6], TE: [3.8, -0.5], SLOT: [-6, -0.6],
    LT: [-2.4, -0.4], LG: [-1.2, -0.4], C: [0, -0.4], RG: [1.2, -0.4], RT: [2.4, -0.4] },
  victory: { QB: [0, -2.2], HB: [0, -4.5], FB: [1.5, -3.2], WRX: [-10, -0.6], WRZ: [10, -0.6], TE: [3.6, -0.5], SLOT: [-5, -0.6],
    LT: [-2.5, -0.4], LG: [-1.25, -0.4], C: [0, -0.4], RG: [1.25, -0.4], RT: [2.5, -0.4] },
  punt: { QB: [0, -14.5], HB: [-6, -8], FB: [6, -8], WRX: [-20, -1], WRZ: [20, -1], TE: [4, -1], SLOT: [-4, -1],
    LT: [-2.7, -0.5], LG: [-1.35, -0.5], C: [0, -0.5], RG: [1.35, -0.5], RT: [2.7, -0.5], P: [0, -14.5] },
  fg: { QB: [0, -7.2], HB: [2, -7], FB: [-2, -7], WRX: [-8, -0.6], WRZ: [8, -0.6], TE: [4, -0.5], SLOT: [-4, -0.6],
    LT: [-2.7, -0.5], LG: [-1.35, -0.5], C: [0, -0.5], RG: [1.35, -0.5], RT: [2.7, -0.5], K: [0, -8.4], H: [0, -7.2] },
};

export const FRONTS = {
  over: { LE: [-4.4, 1.0], DT: [-1.1, 1.0], NT: [1.3, 1.0], RE: [4.4, 1.0], LOLB: [-3.6, 4.4], MLB: [0.2, 4.6], ROLB: [3.8, 4.4],
    LCB: [-18.5, 7.2], RCB: [18.5, 7.2], FS: [-4, 13.5], SS: [6.5, 9.5] },
  under: { LE: [-4.2, 1.0], DT: [-1.4, 1.0], NT: [1.0, 1.0], RE: [4.6, 1.0], LOLB: [-5.2, 3.8], MLB: [-0.4, 4.4], ROLB: [4.0, 4.2],
    LCB: [-18, 6.8], RCB: [18, 6.8], FS: [0, 13], SS: [7, 8.5] },
  goal: { LE: [-3.6, 0.9], DT: [-1.2, 0.9], NT: [0.1, 0.9], RE: [3.6, 0.9], LOLB: [-2.4, 2.4], MLB: [0, 2.6], ROLB: [2.4, 2.4],
    LCB: [-10, 4.5], RCB: [10, 4.5], FS: [-3, 8], SS: [3.5, 6.5] },
  nickel: { LE: [-4.2, 1.0], DT: [-1.2, 1.0], NT: [1.2, 1.0], RE: [4.2, 1.0], LOLB: [-3.2, 4.2], MLB: [1.0, 4.5], ROLB: [8.2, 5.5],
    LCB: [-19, 7], RCB: [19, 7], FS: [0, 13.5], SS: [-8.2, 6.2] },
};

export function routePoint(route, t, side) {
  const s = side || 1;
  const T = Math.max(0, t);
  switch (route) {
    case 'slant': return [s * (0 - Math.min(6, T * 4.2)), Math.min(3.2, T * 3.4) + Math.max(0, T - 0.7) * 2.2];
    case 'curl': return [0, Math.min(10, T * 7) - (T > 1.4 ? Math.min(1.6, (T - 1.4) * 3) : 0)];
    case 'hitch': return [0, Math.min(5.5, T * 7) - (T > 0.85 ? 0.8 : 0)];
    case 'go': case 'fade': return [s * (route === 'fade' ? Math.min(3, T) : 0), T * 8.4];
    case 'post': return [s * -Math.min(8, Math.max(0, T - 1.1) * 5), Math.min(12, T * 7.5) + Math.max(0, T - 1.1) * 4];
    case 'corner': return [s * Math.min(8, Math.max(0, T - 1.1) * 5), Math.min(10, T * 7) + Math.max(0, T - 1.1) * 3.5];
    case 'dig': case 'out': return [s * (route === 'out' ? 1 : -1) * Math.min(10, Math.max(0, T - 1.15) * 7), Math.min(11, T * 7.2)];
    case 'drag': return [s * Math.min(14, T * 6.5), Math.min(2.4, T * 3)];
    case 'dragR': return [-s * Math.min(14, T * 6.5), Math.min(2.4, T * 3)];
    case 'flat': return [s * Math.min(8, T * 6), Math.min(1.5, T * 2) + Math.max(0, T - 0.6) * 1.2];
    case 'flatL': return [-Math.min(8, T * 6), Math.min(1.2, T * 2)];
    case 'comeback': return [s * 1.2, Math.min(13, T * 8) - (T > 1.6 ? Math.min(3, (T - 1.6) * 4) : 0)];
    case 'seam': return [s * 1.5, T * 8];
    case 'bubble': return [s * Math.min(6, T * 5), -Math.min(1.5, T)];
    case 'stick': return [s * Math.min(2, Math.max(0, T - 0.7) * 4), Math.min(5.5, T * 6)];
    case 'sit': return [0, Math.min(6, T * 6)];
    case 'angle': return [s * Math.min(6, T * 4), Math.min(4, T * 3.5)];
    case 'check': return [s * 2, -1 + Math.min(2, T)];
    case 'screen': return [s * Math.min(7, Math.max(0, T - 0.8) * 5), -2 + Math.min(3, T)];
    case 'stalk': case 'crack': return [s * 0.4, Math.min(3, T * 2)];
    case 'base': case 'down': case 'reach': return [0, 0.4];
    case 'lead': case 'kick': case 'dive': case 'iso': case 'power': case 'stretch': case 'toss': case 'fake': return [0, 1];
    default: return [0, Math.min(6, T * 5)];
  }
}

// Diagram and field art only. The sim keeps the short run-route points above.
export function artPoint(route, t, side) {
  const s = side || 1;
  const T = Math.max(0, t);
  switch (route) {
    case 'dive': case 'iso': case 'power': return [0, Math.min(5.4, 0.35 + T * 2.3)];
    case 'lead': return [s * 0.3, Math.min(4.6, 0.3 + T * 2.0)];
    case 'kick': return [s * Math.min(2.4, T * 1.4), Math.min(3.8, 0.25 + T * 1.7)];
    case 'stretch': case 'toss': return [s * Math.min(5.2, T * 2.4), Math.min(4.2, 0.25 + T * 1.8)];
    case 'fake': return [0, Math.min(2.4, T * 1.15)];
    default: return routePoint(route, t, side);
  }
}
