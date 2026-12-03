// tracks.js — the three circuits of Ember Circuit.
//
// A track is a closed loop of control points. A Catmull-Rom spline turns
// them into a dense centreline, and every piece of racing logic (lap
// counting, off-track checks, the AI racing line, the minimap) reads that
// centreline. Nothing here knows about drawing or input.

export const TRACK_HALF_WIDTH = 46; // half the drivable asphalt, in world px
export const LAPS = 3;

/** One sampled point of a track's centreline. */
export class CentrePoint {
  constructor(x, y, s) {
    this.x = x;
    this.y = y;
    this.s = s; // distance along the loop from the start line
  }
}

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Sample a closed Catmull-Rom spline through `points` into a centreline. */
function buildCentreline(points, samplesPerSpan = 24) {
  const raw = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let k = 0; k < samplesPerSpan; k++) {
      raw.push(catmullRom(p0, p1, p2, p3, k / samplesPerSpan));
    }
  }
  // Resample to near-even spacing so "distance along track" is uniform.
  const pts = [];
  let acc = 0;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    acc += d;
    pts.push(new CentrePoint(a[0], a[1], acc));
  }
  const total = acc;
  for (const p of pts) p.s = (p.s / total) * total;
  // Normalise s to start at the first point and wrap cleanly.
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    a.s = s;
    s += d;
  }
  return { points: pts, length: s };
}

export class Track {
  constructor(def) {
    this.id = def.id;
    this.name = def.name;
    this.tagline = def.tagline;
    this.difficulty = def.difficulty; // 1 easy .. 3 hard
    this.parSeconds = def.parSeconds; // a good lap, for the results screen
    this.sky = def.sky;
    this.grassA = def.grassA;
    this.grassB = def.grassB;
    const built = buildCentreline(def.points);
    this.points = built.points;
    this.length = built.length;
    this.boosts = def.boosts.map((s) => s * this.length); // fractions -> metres
    this.trees = def.trees; // [x, y, size] decorations, placed by hand
    this.stands = def.stands; // [x, y, w, h, angle] grandstands
    // Start line heading: direction of the centreline at s = 0.
    const p0 = this.points[0];
    const p1 = this.points[8];
    this.startAngle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
  }

  /** Nearest centreline point to (x, y): { point, index, dist }. */
  nearest(x, y) {
    let best = null;
    let bestD2 = Infinity;
    let bestI = 0;
    const pts = this.points;
    for (let i = 0; i < pts.length; i++) {
      const dx = pts[i].x - x;
      const dy = pts[i].y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = pts[i];
        bestI = i;
      }
    }
    return { point: best, index: bestI, dist: Math.sqrt(bestD2) };
  }

  /** Centreline point at distance s along the loop (wraps). */
  pointAt(s) {
    const L = this.length;
    const wrapped = ((s % L) + L) % L;
    const pts = this.points;
    // Binary search on the monotone s values.
    let lo = 0;
    let hi = pts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pts[mid].s < wrapped) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(0, lo - 1);
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const span = (b.s - a.s + L) % L || 1;
    const t = Math.min(1, Math.max(0, (wrapped - a.s) / span));
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  /** Heading of the centreline at distance s (radians). */
  headingAt(s) {
    const a = this.pointAt(s);
    const b = this.pointAt(s + 12);
    return Math.atan2(b.y - a.y, b.x - a.x);
  }

  /** How sharply the road bends ahead of s: 0 straight, ~1 hairpin. */
  bendAhead(s, lookAhead = 140) {
    const h0 = this.headingAt(s);
    const h1 = this.headingAt(s + lookAhead);
    let d = h1 - h0;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return Math.abs(d) / Math.PI;
  }
}

export const TRACKS = [
  new Track({
    id: 'ember-oval',
    name: 'Ember Oval',
    tagline: 'Wide sweepers, one long straight — learn the ropes.',
    difficulty: 1,
    parSeconds: 14,
    sky: '#0d1526',
    grassA: '#1d5c2e',
    grassB: '#174a26',
    points: [
      [-620, -260], [-260, -330], [180, -330], [560, -300],
      [700, -120], [700, 140], [560, 300], [180, 330],
      [-260, 330], [-620, 300], [-740, 120], [-740, -120],
    ],
    boosts: [0.42],
    trees: [[-820, -380, 26], [820, -380, 30], [820, 420, 26], [-820, 420, 28], [0, -520, 24], [0, 520, 24], [-420, 420, 22], [420, -420, 22]],
    stands: [[-40, -430, 420, 46, 0], [-40, 430, 420, 46, 0]],
  }),
  new Track({
    id: 'serpent-pass',
    name: 'Serpent Pass',
    tagline: 'S-curves and a hairpin that punishes late braking.',
    difficulty: 2,
    parSeconds: 22,
    sky: '#101a2e',
    grassA: '#1c5230',
    grassB: '#143d23',
    points: [
      [-700, -80], [-420, -300], [-80, -330], [220, -180],
      [420, -330], [720, -280], [760, -40], [520, 120],
      [620, 320], [260, 330], [40, 160], [-260, 330],
      [-620, 320], [-780, 140],
    ],
    boosts: [0.3, 0.78],
    trees: [[-860, -400, 28], [860, -420, 26], [880, 420, 30], [-880, 420, 24], [120, -440, 22], [-160, 440, 26], [480, 440, 22], [-480, -440, 24], [900, 40, 26], [-900, -40, 26]],
    stands: [[-420, -440, 380, 46, 0], [300, 440, 380, 46, 0]],
  }),
  new Track({
    id: 'neon-harbour',
    name: 'Neon Harbour',
    tagline: 'A flat-out straight, then chicanes that bite back.',
    difficulty: 3,
    parSeconds: 24,
    sky: '#0b1220',
    grassA: '#173f4a',
    grassB: '#12303a',
    points: [
      [-760, -220], [-760, 240], [-420, 300], [-300, 120],
      [-80, 300], [160, 300], [300, 120], [300, -120],
      [520, -260], [780, -240], [800, 60], [560, 220],
      [560, 20], [420, -40], [120, -60], [-120, -260],
      [-480, -300],
    ],
    boosts: [0.18, 0.55],
    trees: [[-880, -500, 26], [880, -420, 28], [900, 360, 26], [-880, 400, 28], [0, 520, 22], [660, -380, 24], [-620, 420, 22]],
    stands: [[-760, -420, 420, 46, 0], [380, -420, 380, 46, 0], [-40, 420, 420, 46, 0]],
  }),
];
