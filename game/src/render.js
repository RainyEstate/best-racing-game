// render.js — everything the game draws, on one canvas.
//
// World: grass with a mow pattern, asphalt stroked along the centreline,
// red-and-white curbs, a chequered start line, glowing boost pads, trees
// and grandstands. Cars are drawn as distinct silhouettes (body, nose,
// windshield, spoiler, number) so rivals are told apart at a glance.
// The HUD stays off the road: lap, position, timer and speed at the edges,
// a minimap in the corner.

import { TRACK_HALF_WIDTH } from './tracks.js';
import { CAR_LENGTH, CAR_WIDTH } from './cars.js';

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function fmtTime(ms) {
  if (ms == null) return '--:--.---';
  const total = Math.max(0, ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const milli = Math.floor(total % 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(milli).padStart(3, '0')}`;
}

export function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

/** Short-lived puffs, sparks and boost flames. */
export class Particles {
  constructor() {
    this.list = [];
  }

  smoke(x, y, n = 1) {
    for (let i = 0; i < n; i++) {
      this.list.push({
        kind: 'smoke', x: x + (Math.random() - 0.5) * 10, y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
        life: 0.7, max: 0.7, size: 7 + Math.random() * 8,
      });
    }
  }

  sparks(x, y, n = 4) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 120 + Math.random() * 160;
      this.list.push({
        kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.35, max: 0.35, size: 2 + Math.random() * 2,
      });
    }
  }

  boostFlame(x, y, angle) {
    this.list.push({
      kind: 'flame', x: x - Math.cos(angle) * 18, y: y - Math.sin(angle) * 18,
      vx: -Math.cos(angle) * 90, vy: -Math.sin(angle) * 90,
      life: 0.3, max: 0.3, size: 9 + Math.random() * 5,
    });
  }

  update(dt) {
    for (const p of this.list) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.2, dt);
      p.vy *= Math.pow(0.2, dt);
    }
    this.list = this.list.filter((p) => p.life > 0);
    if (this.list.length > 500) this.list.splice(0, this.list.length - 500);
  }

  draw(ctx) {
    for (const p of this.list) {
      const a = Math.max(0, p.life / p.max);
      if (p.kind === 'smoke') {
        ctx.fillStyle = `rgba(210,210,215,${0.35 * a})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'spark') {
        ctx.fillStyle = `rgba(255,214,90,${a})`;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else {
        ctx.fillStyle = `rgba(80,220,255,${0.8 * a})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function tracePath(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
}

export function drawWorld(ctx, track, view, skids, particles) {
  const { camX, camY, zoom, width, height } = view;
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);

  // Grass: two-tone mow stripes across the whole view.
  const x0 = camX - width / zoom / 2 - 60;
  const x1 = camX + width / zoom / 2 + 60;
  const y0 = camY - height / zoom / 2 - 60;
  const y1 = camY + height / zoom / 2 + 60;
  const stripe = 120;
  for (let x = Math.floor(x0 / stripe) * stripe; x < x1; x += stripe) {
    ctx.fillStyle = (Math.round(x / stripe) % 2 === 0) ? track.grassA : track.grassB;
    ctx.fillRect(x, y0, stripe, y1 - y0);
  }

  // Asphalt: wide dark stroke, then a slightly narrower inner one.
  tracePath(ctx, track.points);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#2b2f38';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 14;
  ctx.stroke();
  tracePath(ctx, track.points);
  ctx.strokeStyle = '#3a3f4a';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2;
  ctx.stroke();

  // Centre dashes.
  tracePath(ctx, track.points);
  ctx.strokeStyle = 'rgba(230,235,245,0.5)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Edge lines.
  tracePath(ctx, track.points);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Red-and-white curbs on the outside of the two tightest bends: draw
  // short curb dashes where the road bends hardest.
  drawCurbs(ctx, track);

  // Boost pads: glowing cyan chevrons across the road.
  for (const bs of track.boosts) {
    const p = track.pointAt(bs);
    const h = track.headingAt(bs);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(h);
    ctx.fillStyle = 'rgba(56,217,255,0.9)';
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.moveTo(-14 + k * 0, -TRACK_HALF_WIDTH + 8);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-14, TRACK_HALF_WIDTH - 8);
      ctx.lineTo(-20, TRACK_HALF_WIDTH - 8);
      ctx.lineTo(-8, 0);
      ctx.lineTo(-20, -TRACK_HALF_WIDTH + 8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Start / finish: chequered band across the road.
  drawStartLine(ctx, track);

  // Decorations: grandstands, then trees (drawn after the road).
  for (const [x, y, w, h] of track.stands) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#20242e';
    roundRect(ctx, -w / 2, -h / 2, w, h, 8);
    ctx.fill();
    ctx.fillStyle = '#39415a';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(-w / 2 + 10, -h / 2 + 7 + i * 9, w - 20, 5);
    }
    ctx.fillStyle = '#ff5a3c';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('EMBER CIRCUIT', 0, 4);
    ctx.restore();
  }
  for (const [x, y, size] of track.trees) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(x + 4, y + 5, size * 0.7, size * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e7a34';
    ctx.beginPath();
    ctx.arc(x, y, size * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2fa04a';
    ctx.beginPath();
    ctx.arc(x - size * 0.14, y - size * 0.14, size * 0.36, 0, Math.PI * 2);
    ctx.fill();
  }

  // Skid marks left by drifting tyres.
  ctx.strokeStyle = 'rgba(15,15,20,0.4)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (const mark of skids) {
    ctx.beginPath();
    ctx.moveTo(mark.x1, mark.y1);
    ctx.lineTo(mark.x2, mark.y2);
    ctx.stroke();
  }

  particles.draw(ctx);
  ctx.restore();
}

function drawCurbs(ctx, track) {
  // Curb dashes at the sharpest bends: sample the bend every 90 px.
  const step = 90;
  for (let s = 0; s < track.length; s += step) {
    if (track.bendAhead(s, 120) < 0.16) continue;
    const p = track.pointAt(s);
    const h = track.headingAt(s);
    const nx = Math.cos(h + Math.PI / 2);
    const ny = Math.sin(h + Math.PI / 2);
    // Curb on the outside of the bend: use the bend's sign.
    const h1 = track.headingAt(s + 60);
    let d = h1 - h;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const side = d > 0 ? -1 : 1;
    const cx = p.x + nx * side * (TRACK_HALF_WIDTH + 4);
    const cy = p.y + ny * side * (TRACK_HALF_WIDTH + 4);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(h);
    ctx.fillStyle = (Math.floor(s / step) % 2 === 0) ? '#e8452c' : '#f4f6fa';
    ctx.fillRect(-16, -7, 32, 14);
    ctx.restore();
  }
}

function drawStartLine(ctx, track) {
  const p = track.pointAt(0);
  const h = track.headingAt(0);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(h);
  const rows = 2;
  const cols = 8;
  const cw = (TRACK_HALF_WIDTH * 2) / cols;
  const ch = 10;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111318' : '#f4f6fa';
      ctx.fillRect(-TRACK_HALF_WIDTH + c * cw, -ch + r * ch, cw, ch);
    }
  }
  ctx.restore();
}

export function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  const def = car.def;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  roundRect(ctx, -CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 + 3, CAR_LENGTH, CAR_WIDTH, 6);
  ctx.fill();
  // Body: nose, cockpit, spoiler — a silhouette, not a box.
  ctx.fillStyle = def.dark;
  roundRect(ctx, -CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 7);
  ctx.fill();
  ctx.fillStyle = def.color;
  roundRect(ctx, -CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 + 2, CAR_LENGTH - 4, CAR_WIDTH - 4, 6);
  ctx.fill();
  // Nose stripe.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(CAR_LENGTH / 2 - 8, -3, 5, 6);
  // Windshield and roof.
  ctx.fillStyle = '#101826';
  roundRect(ctx, -4, -CAR_WIDTH / 2 + 4, 12, CAR_WIDTH - 8, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  roundRect(ctx, -2, -CAR_WIDTH / 2 + 5, 4, CAR_WIDTH - 10, 2);
  ctx.fill();
  // Spoiler.
  ctx.fillStyle = def.dark;
  ctx.fillRect(-CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 - 1, 5, CAR_WIDTH + 2);
  // Wheels.
  ctx.fillStyle = '#0c0e12';
  for (const [wx, wy] of [[10, -CAR_WIDTH / 2 - 2], [10, CAR_WIDTH / 2 - 2], [-11, -CAR_WIDTH / 2 - 2], [-11, CAR_WIDTH / 2 - 2]]) {
    roundRect(ctx, wx - 4, wy - 1, 9, 4, 1);
    ctx.fill();
  }
  // Driver number on the roof, readable from above.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number ?? ''), -8, 0);
  ctx.restore();

  // Boost flame behind the car.
  if (car.boostTimer > 0) {
    ctx.save();
    ctx.translate(car.x - Math.cos(car.angle) * (CAR_LENGTH / 2 + 6), car.y - Math.sin(car.angle) * (CAR_LENGTH / 2 + 6));
    ctx.fillStyle = 'rgba(80,220,255,0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, 7 + Math.random() * 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** The race HUD: lap, position, timer, speed, boost meter, minimap. */
export function drawHud(ctx, game) {
  const { width, height } = game.view;
  const player = game.player;
  const track = game.track;
  ctx.save();
  ctx.textBaseline = 'alphabetic';

  // Top-left: lap and position.
  panel(ctx, 16, 14, 210, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(player.lap, 3)}/3`, 30, 46);
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillStyle = player.position === 1 ? '#ffd94a' : '#ffffff';
  ctx.fillText(`${ordinal(player.position)} / 6`, 30, 76);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(track.name, 30, 96 - 8);

  // Top-centre: race clock and best lap.
  ctx.textAlign = 'center';
  panel(ctx, width / 2 - 120, 14, 240, 62);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(fmtTime(game.raceMs), width / 2, 42);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText(`Best lap ${fmtTime(player.bestLapMs)}`, width / 2, 64);

  // Top-right: boost meter and mute state.
  panel(ctx, width - 196, 14, 180, 62);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('BOOST', width - 182, 36);
  ctx.fillStyle = '#12303a';
  roundRect(ctx, width - 182, 44, 152, 12, 6);
  ctx.fill();
  if (player.boostTimer > 0) {
    ctx.fillStyle = '#38d9ff';
    roundRect(ctx, width - 182, 44, 152 * Math.min(1, player.boostTimer / 0.9), 12, 6);
    ctx.fill();
  }
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '13px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(game.audio.muted ? 'M — muted' : 'M — sound on', width - 16, 92);

  // Bottom-right: speed, big and readable.
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(10,14,22,0.55)';
  roundRect(ctx, width - 196, height - 96, 180, 80, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText(String(player.kmh), width - 30, height - 38);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('km/h', width - 96, height - 38);
  // Speed bar under the number.
  const norm = Math.abs(player.speed) / player.def.topSpeed;
  ctx.fillStyle = '#12303a';
  roundRect(ctx, width - 182, height - 28, 152, 8, 4);
  ctx.fill();
  ctx.fillStyle = norm > 0.92 ? '#ff5a3c' : '#38d9ff';
  roundRect(ctx, width - 182, height - 28, 152 * Math.min(1, norm), 8, 4);
  ctx.fill();

  // Bottom-left: minimap with every car as a dot.
  drawMinimap(ctx, game, 16, height - 116, 168, 100);

  // Centre messages: countdown, final lap, wrong way.
  ctx.textAlign = 'center';
  if (game.state === 'countdown') {
    const n = game.countdownValue;
    ctx.font = 'bold 120px system-ui, sans-serif';
    ctx.fillStyle = n === 0 ? '#7dff5e' : '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 24;
    ctx.fillText(n === 0 ? 'GO!' : String(n), width / 2, height / 2 - 40);
    ctx.shadowBlur = 0;
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillStyle = '#dfe7f2';
    ctx.fillText('Hold UP / W to launch', width / 2, height / 2 + 30);
  } else if (game.state === 'racing') {
    if (player.lap === 3 && !game.announcedFinalLap) {
      // handled by the toast below
    }
    if (game.toast) {
      ctx.font = 'bold 34px system-ui, sans-serif';
      ctx.fillStyle = '#ffd94a';
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 16;
      ctx.fillText(game.toast, width / 2, 150);
      ctx.shadowBlur = 0;
    }
    if (player.wrongWayTimer > 0.8) {
      ctx.font = 'bold 30px system-ui, sans-serif';
      ctx.fillStyle = '#ff5a3c';
      ctx.fillText('WRONG WAY!', width / 2, 190);
    }
  }

  // Pause hint.
  ctx.fillStyle = 'rgba(223,231,242,0.75)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('P pause · R restart · Space drift · M mute', width / 2, height - 12);

  ctx.restore();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,14,22,0.55)';
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
}

function drawMinimap(ctx, game, x, y, w, h) {
  const track = game.track;
  // Fit the track bounds into the box.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of track.points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const scale = Math.min((w - 16) / (maxX - minX), (h - 16) / (maxY - minY));
  const ox = x + (w - (maxX - minX) * scale) / 2;
  const oy = y + (h - (maxY - minY) * scale) / 2;
  const map = (px, py) => [ox + (px - minX) * scale, oy + (py - minY) * scale];

  panel(ctx, x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  track.points.forEach((p, i) => {
    const [mx, my] = map(p.x, p.y);
    if (i === 0) ctx.moveTo(mx, my);
    else ctx.lineTo(mx, my);
  });
  ctx.closePath();
  ctx.stroke();
  for (const car of game.cars) {
    const [mx, my] = map(car.x, car.y);
    ctx.fillStyle = car.isPlayer ? '#ffffff' : car.def.color;
    ctx.beginPath();
    ctx.arc(mx, my, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ff5a3c';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}
