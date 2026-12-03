// Ember Circuit — track data and geometry.
// A track is a closed loop defined by control points. The loop is sampled with a
// Catmull-Rom spline into a dense centreline, and every query (closest point,
// progress, curvature) works on that centreline. All coordinates are world units,
// y grows downwards, and the loop runs clockwise.

export const TRACKS = [
  {
    id: 'ashloop',
    name: 'Ashloop',
    difficulty: 'Easy',
    stars: 1,
    blurb: 'A wide, forgiving loop with one gentle chicane.',
    width: 108,
    controls: [
      [500, 520], [980, 390], [1560, 370], [2080, 480], [2290, 820],
      [2240, 1160], [1890, 1430], [1380, 1490], [980, 1430], [560, 1340],
      [330, 1060], [310, 760],
    ],
    ground: '#241a14',
    road: '#3a3a41',
    edge: '#e8e2d4',
    accent: '#ff7a1a',
  },
  {
    id: 'cinder-twist',
    name: 'Cinder Twist',
    difficulty: 'Medium',
    stars: 2,
    blurb: 'A kidney loop with a pinched hairpin that punishes late braking.',
    width: 100,
    controls: [
      [620, 500], [1180, 380], [1780, 420], [2180, 640], [2290, 990],
      [2060, 1250], [1620, 1150], [1410, 1390], [1690, 1540], [1180, 1600],
      [700, 1500], [360, 1210], [330, 810],
    ],
    ground: '#1d1610',
    road: '#38383f',
    edge: '#e8e2d4',
    accent: '#ffb02e',
  },
  {
    id: 'ember-ridge',
    name: 'Ember Ridge',
    difficulty: 'Hard',
    stars: 3,
    blurb: 'S-curves, a blind crest and a hairpin at the end of a long straight.',
    width: 96,
    controls: [
      [520, 620], [900, 410], [1300, 660], [1700, 410], [2100, 560],
      [2300, 900], [2010, 1110], [1610, 950], [1400, 1300], [1700, 1510],
      [1200, 1590], [700, 1460], [400, 1160], [360, 860],
    ],
    ground: '#221410',
    road: '#36363d',
    edge: '#e8e2d4',
    accent: '#ff4d2e',
  },
];

/** Samples of a closed Catmull-Rom spline through `controls`, `per` points per span. */
export function sampleLoop(controls, per = 24) {
  const n = controls.length;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const p0 = controls[(i - 1 + n) % n];
    const p1 = controls[i];
    const p2 = controls[(i + 1) % n];
    const p3 = controls[(i + 2) % n];
    for (let s = 0; s < per; s++) {
      const t = s / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      pts.push({ x, y });
    }
  }
  return pts;
}

/**
 * Build a raceable track from a definition: sampled centreline, per-point tangents,
 * cumulative distances and the world bounds of the loop.
 */
export function buildTrack(def) {
  const points = sampleLoop(def.controls, 24);
  const n = points.length;
  const tangents = [];
  const cum = [0];
  let length = 0;
  for (let i = 0; i < n; i++) {
    const a = points[(i - 1 + n) % n];
    const b = points[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const m = Math.hypot(dx, dy) || 1;
    tangents.push({ x: dx / m, y: dy / m });
    if (i > 0) {
      length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
      cum.push(length);
    }
  }
  length += Math.hypot(points[0].x - points[n - 1].x, points[0].y - points[n - 1].y);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    def,
    points,
    tangents,
    cum,
    length,
    half: def.width / 2,
    bounds: { minX, minY, maxX, maxY },
  };
}

/** Squared distance between two points. */
function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

/**
 * The centreline point nearest (x, y), searching a window around `hint` so the
 * result moves smoothly as a car drives. Returns the projected point on the
 * centreline, its lateral distance, its progress around the loop (0..1) and the
 * sample index. Progress is measured along the loop from sample 0.
 */
export function closestOnTrack(track, x, y, hint = 0) {
  const pts = track.points;
  const n = pts.length;
  const span = 48;
  let best = -1;
  let bestD = Infinity;
  for (let k = -span; k <= span; k++) {
    const i = (((hint + k) % n) + n) % n;
    const d = dist2(x, y, pts[i].x, pts[i].y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  // Refine by projecting onto the segment best -> best+1.
  const a = pts[best];
  const b = pts[(best + 1) % n];
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby || 1;
  let t = ((x - a.x) * abx + (y - a.y) * aby) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = a.x + abx * t;
  const py = a.y + aby * t;
  const lateral = Math.hypot(x - px, y - py);
  const segLen = Math.sqrt(len2);
  const along = track.cum[best] + segLen * t;
  const progress = (((along % track.length) + track.length) % track.length) / track.length;
  return { index: best, dist: lateral, progress, along, px, py, tx: track.tangents[best].x, ty: track.tangents[best].y };
}

/** The centreline point and tangent at `progress` (0..1) around the loop. */
export function pointAt(track, progress) {
  const p = ((progress % 1) + 1) % 1;
  const target = p * track.length;
  const cum = track.cum;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= target) lo = mid;
    else hi = mid;
  }
  const segLen = (cum[lo + 1] ?? track.length) - cum[lo];
  const t = segLen > 0 ? (target - cum[lo]) / segLen : 0;
  const a = track.points[lo];
  const b = track.points[(lo + 1) % track.points.length];
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    tx: track.tangents[lo].x,
    ty: track.tangents[lo].y,
  };
}

/** How sharply the track turns at sample `index` (radians per sample, signed). */
export function curvatureAt(track, index) {
  const n = track.points.length;
  const a = track.tangents[(index - 2 + n) % n];
  const b = track.tangents[(index + 2) % n];
  return Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
}

/** The three checkpoint gates (25%, 50%, 75% around the loop) as centre points. */
export function checkpointPoints(track) {
  return [0.25, 0.5, 0.75].map((p) => pointAt(track, p));
}
