// ui.js — menus and results screens, drawn on the same canvas.
//
// Title screen: pick one of three tracks and one of six cars, or watch a
// demo race. Results: the full standings with lap times, then next track,
// retry, or back to the menu. Buttons are rectangles tested against the
// mouse; Enter/Space also start.

import { TRACKS, LAPS } from './tracks.js';
import { CAR_DEFS } from './cars.js';
import { fmtTime, ordinal, roundRect } from './render.js';

export function makeButton(x, y, w, h, label, opts = {}) {
  return { x, y, w, h, label, ...opts };
}

export function drawButton(ctx, b, hover) {
  ctx.save();
  ctx.fillStyle = hover ? (b.accent ? '#ff7a5c' : '#2c3a52') : (b.accent ? '#ff5a3c' : '#1d2739');
  roundRect(ctx, b.x, b.y, b.w, b.h, 10);
  ctx.fill();
  ctx.strokeStyle = hover ? '#ffffff' : 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${b.small ? 16 : 19}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.restore();
}

export function hitButton(b, mouse) {
  return mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h;
}

/** Title screen. Returns the buttons it drew, for click handling. */
export function drawMenu(ctx, game) {
  const { width, height } = game.view;
  const mouse = game.input.mouse;
  ctx.save();
  // Backdrop: the first track, dimmed, with cars parked on the grid.
  ctx.fillStyle = '#0d1526';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = '#ff5a3c';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('EMBER CIRCUIT', width / 2, 108);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Six cars. Three laps. One finish line that means something.', width / 2, 142);

  // Track cards.
  const cardW = 300;
  const gap = 24;
  const totalW = cardW * 3 + gap * 2;
  const x0 = (width - totalW) / 2;
  const y0 = 178;
  const cardH = 178;
  const buttons = [];
  TRACKS.forEach((track, i) => {
    const x = x0 + i * (cardW + gap);
    const selected = game.selectedTrack === i;
    ctx.fillStyle = selected ? '#1c2f4d' : '#141d2e';
    roundRect(ctx, x, y0, cardW, cardH, 14);
    ctx.fill();
    ctx.strokeStyle = selected ? '#38d9ff' : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.stroke();
    // Tiny track outline drawn from its centreline.
    drawTrackThumb(ctx, track, x + 20, y0 + 18, cardW - 40, 74);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(track.name, x + 20, y0 + 122);
    ctx.fillStyle = '#9fb2c8';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(track.tagline, x + 20, y0 + 146, cardW - 40);
    ctx.fillStyle = '#ffd94a';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText('★'.repeat(track.difficulty) + '☆'.repeat(3 - track.difficulty), x + 20, y0 + 168);
    buttons.push(makeButton(x, y0, cardW, cardH, '', { kind: 'track', index: i }));
  });

  // Car picker: six swatches with names and stats.
  const cy = y0 + cardH + 34;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Your car', x0, cy);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('Each one drives differently — top speed, launch and grip.', x0 + 90, cy);
  const swW = (totalW - gap * 5) / 6;
  const swH = 92;
  CAR_DEFS.forEach((def, i) => {
    const x = x0 + i * (swW + gap);
    const y = cy + 14;
    const selected = game.selectedCar === i;
    ctx.fillStyle = selected ? '#1c2f4d' : '#141d2e';
    roundRect(ctx, x, y, swW, swH, 12);
    ctx.fill();
    ctx.strokeStyle = selected ? def.color : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.stroke();
    // Car seen from above, nose up.
    ctx.save();
    ctx.translate(x + swW / 2, y + 30);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = def.dark;
    roundRect(ctx, -17, -9, 34, 18, 6);
    ctx.fill();
    ctx.fillStyle = def.color;
    roundRect(ctx, -15, -7, 30, 14, 5);
    ctx.fill();
    ctx.fillStyle = '#101826';
    roundRect(ctx, -2, -5, 10, 10, 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(def.name, x + swW / 2, y + 62);
    ctx.fillStyle = '#9fb2c8';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(def.desc, x + swW / 2, y + 80);
    buttons.push(makeButton(x, y, swW, swH, '', { kind: 'car', index: i }));
  });

  // Start / demo buttons.
  const by = cy + 14 + swH + 30;
  const start = makeButton(width / 2 - 190, by, 180, 54, 'START RACE', { accent: true, kind: 'start' });
  const demo = makeButton(width / 2 + 10, by, 180, 54, 'WATCH DEMO', { kind: 'demo' });
  drawButton(ctx, start, hitButton(start, mouse));
  drawButton(ctx, demo, hitButton(demo, mouse));
  buttons.push(start, demo);

  ctx.fillStyle = '#9fb2c8';
  ctx.font = '14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Drive: Up / W accelerate · Left / Right steer · Space drift · P pause · R restart · M mute', width / 2, by + 84);
  ctx.fillText('3 laps · 5 rivals · boost pads glow cyan · grass slows you down', width / 2, by + 106);
  ctx.restore();
  return buttons;
}

function drawTrackThumb(ctx, track, x, y, w, h) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of track.points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const scale = Math.min(w / (maxX - minX), h / (maxY - minY));
  const ox = x + (w - (maxX - minX) * scale) / 2;
  const oy = y + (h - (maxY - minY) * scale) / 2;
  ctx.strokeStyle = '#5a6b85';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  track.points.forEach((p, i) => {
    const mx = ox + (p.x - minX) * scale;
    const my = oy + (p.y - minY) * scale;
    if (i === 0) ctx.moveTo(mx, my);
    else ctx.lineTo(mx, my);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = '#e8edf5';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Start line tick.
  const s = track.pointAt(0);
  ctx.fillStyle = '#ff5a3c';
  ctx.beginPath();
  ctx.arc(ox + (s.x - minX) * scale, oy + (s.y - minY) * scale, 4, 0, Math.PI * 2);
  ctx.fill();
}

/** Results screen. Returns its buttons. */
export function drawResults(ctx, game) {
  const { width, height } = game.view;
  const mouse = game.input.mouse;
  ctx.save();
  ctx.fillStyle = 'rgba(8,12,20,0.82)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';

  const player = game.player;
  const won = player.position === 1;
  ctx.fillStyle = won ? '#ffd94a' : '#ffffff';
  ctx.font = 'bold 52px system-ui, sans-serif';
  ctx.fillText(won ? 'YOU WIN!' : `${ordinal(player.position)} PLACE`, width / 2, 118);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '19px system-ui, sans-serif';
  ctx.fillText(`${game.track.name} · ${LAPS} laps · your time ${fmtTime(player.finishMs)}`, width / 2, 150);

  // Standings table.
  const tableW = 560;
  const x0 = (width - tableW) / 2;
  const y0 = 186;
  const rowH = 44;
  ctx.textAlign = 'left';
  // Header.
  ctx.fillStyle = '#9fb2c8';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('POS', x0 + 16, y0);
  ctx.fillText('DRIVER', x0 + 84, y0);
  ctx.fillText('BEST LAP', x0 + 300, y0);
  ctx.fillText('TOTAL', x0 + 430, y0);
  // Same order as the live positions: finish order, then progress.
  const standings = [...game.cars].sort((a, b) => {
    const score = (c) => (c.finished ? 1e12 - (c.finishSeq ?? 0) : c.progress);
    return score(b) - score(a);
  });
  standings.forEach((car, i) => {
    const y = y0 + 14 + i * rowH;
    const isPlayer = car.isPlayer;
    ctx.fillStyle = isPlayer ? 'rgba(56,217,255,0.14)' : 'rgba(255,255,255,0.04)';
    roundRect(ctx, x0, y, tableW, rowH - 6, 8);
    ctx.fill();
    ctx.fillStyle = isPlayer ? '#38d9ff' : '#ffffff';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(ordinal(i + 1), x0 + 16, y + 27);
    // Colour chip.
    ctx.fillStyle = car.def.color;
    roundRect(ctx, x0 + 66, y + 12, 12, 12, 3);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `${isPlayer ? 'bold ' : ''}17px system-ui, sans-serif`;
    ctx.fillText(isPlayer ? 'YOU' : car.driverName, x0 + 88, y + 27);
    ctx.fillStyle = '#9fb2c8';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(car.def.name, x0 + 170, y + 27);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(fmtTime(car.bestLapMs), x0 + 300, y + 27);
    ctx.fillText(car.finishMs != null ? fmtTime(car.finishMs) : '—', x0 + 430, y + 27);
  });

  const by = y0 + 14 + standings.length * rowH + 26;
  const next = makeButton(width / 2 - 290, by, 180, 52, 'NEXT TRACK', { accent: true, kind: 'next' });
  const retry = makeButton(width / 2 - 90, by, 180, 52, 'RACE AGAIN', { kind: 'retry' });
  const menu = makeButton(width / 2 + 110, by, 180, 52, 'MAIN MENU', { kind: 'menu' });
  for (const b of [next, retry, menu]) drawButton(ctx, b, hitButton(b, mouse));
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Enter — race again · Esc — main menu', width / 2, by + 82);
  ctx.restore();
  return [next, retry, menu];
}

/** Pause overlay. Returns its buttons. */
export function drawPause(ctx, game) {
  const { width, height } = game.view;
  const mouse = game.input.mouse;
  ctx.save();
  ctx.fillStyle = 'rgba(8,12,20,0.72)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 48px system-ui, sans-serif';
  ctx.fillText('PAUSED', width / 2, height / 2 - 60);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText(`${game.track.name} · Lap ${Math.min(game.player.lap, 3)}/3 · ${ordinal(game.player.position)}`, width / 2, height / 2 - 24);
  const resume = makeButton(width / 2 - 190, height / 2 + 10, 180, 52, 'RESUME', { accent: true, kind: 'resume' });
  const quit = makeButton(width / 2 + 10, height / 2 + 10, 180, 52, 'QUIT TO MENU', { kind: 'menu' });
  for (const b of [resume, quit]) drawButton(ctx, b, hitButton(b, mouse));
  ctx.restore();
  return [resume, quit];
}
