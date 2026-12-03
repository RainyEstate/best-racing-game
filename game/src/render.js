// Ember Circuit — canvas rendering.
// The track itself is painted once onto an offscreen layer (ground, road,
// kerbs, start line). Each frame the layer is drawn through the camera
// transform, then the moving pieces — skid marks, particles, cars — are drawn
// on top, and finally a screen-space minimap.

import { checkpointPoints, curvatureAt } from './tracks.js';

const MARGIN = 260;

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  let layer = null;
  let layerOX = 0;
  let layerOY = 0;

  function tracePath(c, pts, offset = 0) {
    c.beginPath();
    pts.forEach((p, i) => {
      if (i === 0) c.moveTo(p.x + offset, p.y + offset);
      else c.lineTo(p.x + offset, p.y + offset);
    });
    c.closePath();
  }

  function buildLayer(track) {
    const b = track.bounds;
    const w = Math.ceil(b.maxX - b.minX) + MARGIN * 2;
    const h = Math.ceil(b.maxY - b.minY) + MARGIN * 2;
    layerOX = b.minX - MARGIN;
    layerOY = b.minY - MARGIN;
    layer = document.createElement('canvas');
    layer.width = w;
    layer.height = h;
    const c = layer.getContext('2d');
    const pts = track.points.map((p) => ({ x: p.x - layerOX, y: p.y - layerOY }));
    const def = track.def;

    c.fillStyle = def.ground;
    c.fillRect(0, 0, w, h);
    // Ground speckle: deterministic dots so the layer is stable frame to frame.
    let seed = 1234567;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (let i = 0; i < 900; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = 1 + rnd() * 3;
      c.fillStyle = rnd() < 0.06 ? 'rgba(255,110,30,0.35)' : 'rgba(0,0,0,0.16)';
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }

    // Road body with a dark border.
    c.lineJoin = 'round';
    c.lineCap = 'round';
    tracePath(c, pts);
    c.strokeStyle = '#101013';
    c.lineWidth = def.width + 18;
    c.stroke();
    tracePath(c, pts);
    c.strokeStyle = def.road;
    c.lineWidth = def.width;
    c.stroke();

    // Kerbs on the outside of sharp corners: alternating red and white dashes.
    const n = track.points.length;
    for (let i = 0; i < n; i++) {
      const curv = curvatureAt(track, i);
      if (Math.abs(curv) < 0.055) continue;
      const t = track.tangents[i];
      const side = curv > 0 ? 1 : -1;
      const nx = -t.y * side;
      const ny = t.x * side;
      const j = (i + 1) % n;
      const ax = pts[i].x + nx * (track.half + 4);
      const ay = pts[i].y + ny * (track.half + 4);
      const bx = pts[j].x + nx * (track.half + 4);
      const by = pts[j].y + ny * (track.half + 4);
      c.beginPath();
      c.moveTo(ax, ay);
      c.lineTo(bx, by);
      c.strokeStyle = Math.floor(i / 6) % 2 === 0 ? '#d33' : '#eee';
      c.lineWidth = 9;
      c.stroke();
    }

    // Edge lines and a dashed centre line.
    tracePath(c, pts);
    c.strokeStyle = def.edge;
    c.lineWidth = 3;
    c.globalAlpha = 0.75;
    c.stroke();
    c.globalAlpha = 1;
    tracePath(c, pts);
    c.setLineDash([20, 30]);
    c.strokeStyle = 'rgba(240,220,140,0.55)';
    c.lineWidth = 3;
    c.stroke();
    c.setLineDash([]);

    // Checkered start line at progress 0.
    const p0 = pts[0];    const t0 = track.tangents[0];
    const nx = -t0.y;
    const ny = t0.x;
    const sq = def.width / 8;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 8; col++) {
        const cx = p0.x + nx * (col - 4 + 0.5) * sq + t0.x * (row - 1 + 0.5) * sq;
        const cy = p0.y + ny * (col - 4 + 0.5) * sq + t0.y * (row - 1 + 0.5) * sq;
        c.fillStyle = (row + col) % 2 === 0 ? '#f5f5f5' : '#111';
        c.save();
        c.translate(cx, cy);
        c.rotate(Math.atan2(t0.y, t0.x));
        c.fillRect(-sq / 2, -sq / 2, sq, sq);
        c.restore();
      }
    }

    // Checkpoint gates: glowing amber ticks across the road at 25/50/75%.
    for (const cp of checkpointPoints(track)) {
      const cx = cp.x - layerOX;
      const cy = cp.y - layerOY;
      const nx = -cp.ty;
      const ny = cp.tx;
      c.strokeStyle = 'rgba(255,176,46,0.85)';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(cx - nx * (track.half - 6), cy - ny * (track.half - 6));
      c.lineTo(cx + nx * (track.half - 6), cy + ny * (track.half - 6));
      c.stroke();
    }
  }

  function drawCar(car) {
    ctx.save();
    ctx.translate(car.x - layerOX, car.y - layerOY);
    ctx.rotate(car.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(2, 4, 20, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    roundRectPath(ctx, -19, -10, 38, 20, 6);
    ctx.fillStyle = car.color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    roundRectPath(ctx, -6, -8, 14, 16, 4);
    ctx.fillStyle = 'rgba(20,20,26,0.88)';
    ctx.fill();
    ctx.fillStyle = 'rgba(160,200,230,0.85)';
    ctx.fillRect(4, -7, 3, 14);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(-19, -1.5, 38, 3);
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.arc(18, -6, 2, 0, Math.PI * 2);
    ctx.arc(18, 6, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), 0, 0.5);
    ctx.restore();
    if (car.isPlayer) {
      ctx.save();
      ctx.translate(car.x - layerOX, car.y - layerOY - 30);
      ctx.fillStyle = '#ff7a1a';
      ctx.beginPath();
      ctx.moveTo(-7, -4);
      ctx.lineTo(7, -4);
      ctx.lineTo(0, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawMinimap(state) {
    const track = state.track;
    const bw = 196;
    const bh = 128;
    const bx = W - bw - 16;
    const by = H - bh - 16;
    const b = track.bounds;
    const sc = Math.min((bw - 24) / (b.maxX - b.minX), (bh - 24) / (b.maxY - b.minY));
    const ox = bx + 12 - b.minX * sc + ((bw - 24) - (b.maxX - b.minX) * sc) / 2;
    const oy = by + 12 - b.minY * sc + ((bh - 24) - (b.maxY - b.minY) * sc) / 2;
    ctx.save();
    roundRectPath(ctx, bx, by, bw, bh, 10);
    ctx.fillStyle = 'rgba(10,8,6,0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    track.points.forEach((p, i) => {
      const x = ox + p.x * sc;
      const y = oy + p.y * sc;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = '#888';
    ctx.lineWidth = 3;
    ctx.stroke();
    for (const car of state.cars) {
      ctx.beginPath();
      ctx.arc(ox + car.x * sc, oy + car.y * sc, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = car.isPlayer ? '#ff7a1a' : car.color;
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  return {
    buildLayer,
    /** Draw one frame. `state` carries track, cars, player, particles, skids. */
    draw(state) {
      ctx.fillStyle = '#0d0906';
      ctx.fillRect(0, 0, W, H);
      if (!layer || !state.track) return;
      const player = state.cars[state.playerIndex];
      let camX = state.camera ? state.camera.x : player.x;
      let camY = state.camera ? state.camera.y : player.y;
      let scale = state.camera ? state.camera.scale : 0.58;
      if (!state.camera && player) {
        const spdN = Math.min(1, Math.abs(player.speed) / player.model.top);
        scale = 0.68 - spdN * 0.08;
        camX = player.x + player.vx * 0.32;
        camY = player.y + player.vy * 0.32;
      }
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(scale, scale);
      ctx.translate(-(camX - layerOX), -(camY - layerOY));
      ctx.drawImage(layer, 0, 0);
      for (const s of state.skids) {
        ctx.beginPath();
        ctx.moveTo(s.x1 - layerOX, s.y1 - layerOY);
        ctx.lineTo(s.x2 - layerOX, s.y2 - layerOY);
        ctx.strokeStyle = `rgba(18,14,10,${(s.life * 0.45).toFixed(3)})`;
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      for (const p of state.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x - layerOX, p.y - layerOY, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      for (const car of state.cars) drawCar(car);
      ctx.restore();
      // Speed streaks at the screen edges when flat out.
      if (player && Math.abs(player.speed) / player.model.top > 0.72 && state.state === 'racing') {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.10)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
          const y = ((i * 97 + Math.floor(state.time * 900)) % 720);
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(60, y);
          ctx.moveTo(W, (y + 360) % 720);
          ctx.lineTo(W - 60, (y + 360) % 720);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (state.showMinimap) drawMinimap(state);
    },
    shade,
  };
}
