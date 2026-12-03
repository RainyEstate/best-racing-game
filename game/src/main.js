// Ember Circuit — game entry point and race loop.
// Owns the state machine (menu, countdown, racing, paused, finished), the
// fixed-step physics loop, particles and skid marks, and the `window.__ember`
// hook the end-to-end tests use. Rendering, physics, input and audio live in
// their own modules; this file only wires them together.

import { TRACKS, buildTrack } from './tracks.js';
import { CAR_MODELS, Car } from './cars.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { createUI, fmtTime } from './ui.js';

const TOTAL_LAPS = 3;
const STEP = 1 / 60;
const params = new URLSearchParams(location.search);

const canvas = document.getElementById('game');
const renderer = createRenderer(canvas);
const input = createInput();
const audio = createAudio();
input.attach();

const game = {
  state: 'menu',
  trackIdx: 0,
  carIdx: 0,
  track: null,
  cars: [],
  playerIndex: 5,
  time: 0,
  countdownT: 0,
  countdownStep: -1,
  particles: [],
  skids: [],
  totalLaps: TOTAL_LAPS,
  demo: false,
  ff: 1,
  camera: null,
  standings: [],
};

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function makeField(track, carIdx) {
  const others = shuffle(CAR_MODELS.map((m, i) => i).filter((i) => i !== carIdx));
  const cars = [];
  others.forEach((mi, k) => {
    const car = new Car(CAR_MODELS[mi], mi + 1, false);
    car.reset(track, k);
    cars.push(car);
  });
  const player = new Car(CAR_MODELS[carIdx], carIdx + 1, true);
  player.reset(track, 5);
  cars.push(player);
  return cars;
}

function setupAttract(trackIdx, carIdx) {
  game.trackIdx = trackIdx;
  game.carIdx = carIdx;
  game.track = buildTrack(TRACKS[trackIdx]);
  renderer.buildLayer(game.track);
  game.cars = makeField(game.track, carIdx);
  game.playerIndex = game.cars.length - 1;
  game.particles = [];
  game.skids = [];
  game.camera = { x: 0, y: 0, scale: 0.42 };
}

const ui = createUI({
  onStart(t, c) {
    audio.unlock();
    startRace(t, c, { demo: false, ff: 1 });
  },
  onDemo(t, c) {
    audio.unlock();
    startRace(t, c, { demo: true, ff: 1 });
  },
  onRestart() {
    audio.unlock();
    startRace(game.trackIdx, game.carIdx, { demo: game.demo, ff: game.ff });
  },
  onMenu() {
    backToMenu();
  },
  onResume() {
    resumeRace();
  },
  onMute() {
    audio.unlock();
    return audio.toggleMute();
  },
  onSelect() {
    const s = ui.getSelection();
    setupAttract(s.trackIdx, s.carIdx);
  },
});

function startRace(trackIdx, carIdx, opts) {
  game.trackIdx = trackIdx;
  game.carIdx = carIdx;
  game.demo = !!opts.demo;
  game.ff = opts.ff || 1;
  game.track = buildTrack(TRACKS[trackIdx]);
  renderer.buildLayer(game.track);
  game.cars = makeField(game.track, carIdx);
  game.playerIndex = game.cars.length - 1;
  game.time = 0;
  game.countdownT = 0;
  game.countdownStep = -1;
  game.particles = [];
  game.skids = [];
  game.camera = null;
  game.standings = [];
  game.state = 'countdown';
  input.clear();
  ui.hideMenu();
  ui.hideResults();
  ui.showPause(false);
  ui.showHUD(TRACKS[trackIdx].name);
  ui.updateHUD(game);
}

function backToMenu() {
  game.state = 'menu';
  game.demo = false;
  game.ff = 1;
  audio.setEngine(0, false);
  audio.setSkid(false);
  const s = ui.getSelection();
  setupAttract(s.trackIdx, s.carIdx);
  ui.hideHUD();
  ui.hideCountdown();
  ui.hideResults();
  ui.showPause(false);
  ui.showMenu();
}

function pauseRace() {
  if (game.state !== 'racing' && game.state !== 'countdown') return;
  game.state = 'paused';
  audio.setEngine(0, false);
  audio.setSkid(false);
  ui.showPause(true);
}

function resumeRace() {
  if (game.state !== 'paused') return;
  game.state = game.countdownT < 2.25 && game.time === 0 ? 'countdown' : 'racing';
  ui.showPause(false);
}

function finishRace() {
  game.state = 'finished';
  const player = game.cars[game.playerIndex];
  audio.setEngine(0, false);
  audio.setSkid(false);
  audio.fanfare();
  game.standings = [...game.cars]
    .sort((a, b) => b.lap - a.lap || b.dist - a.dist || (a.finishTime || 1e9) - (b.finishTime || 1e9))
    .map((car) => ({ car, timeAtEnd: game.time }));
  if (player.bestLap) ui.saveBest(game.track.def.id, player.bestLap);
  ui.showResults(game.standings, player);
  ui.toast(player === game.standings[0].car ? 'You won!' : `Finished P${player.position} — nice drive.`);
}

function spawnParticles(car, dt) {
  const spd = Math.abs(car.speed);
  if (car.offTrack && spd > 120 && Math.random() < 0.6) {
    game.particles.push({
      x: car.x - Math.cos(car.angle) * 16,
      y: car.y - Math.sin(car.angle) * 16,
      vx: (Math.random() - 0.5) * 40,
      vy: (Math.random() - 0.5) * 40,
      life: 0.7,
      maxLife: 0.7,
      size: 3 + Math.random() * 4,
      color: 'rgba(150,120,80,0.7)',
    });
  }
  if (car.drifting && Math.random() < 0.8) {
    game.particles.push({
      x: car.x - Math.cos(car.angle) * 16,
      y: car.y - Math.sin(car.angle) * 16,
      vx: (Math.random() - 0.5) * 30,
      vy: (Math.random() - 0.5) * 30,
      life: 0.5,
      maxLife: 0.5,
      size: 2 + Math.random() * 3,
      color: 'rgba(220,220,220,0.6)',
    });
  }
  if (car.scraping && Math.random() < 0.7) {
    game.particles.push({
      x: car.x,
      y: car.y,
      vx: (Math.random() - 0.5) * 160,
      vy: (Math.random() - 0.5) * 160,
      life: 0.35,
      maxLife: 0.35,
      size: 1.5 + Math.random() * 2,
      color: 'rgba(255,180,60,0.9)',
    });
  }
  if (game.particles.length > 240) game.particles.splice(0, game.particles.length - 240);
}

function stepPhysics(dt) {
  game.time += dt;
  const player = game.cars[game.playerIndex];
  const lapBefore = player ? player.lap : 0;
  for (const car of game.cars) {
    const ctrl = car.isPlayer
      ? game.demo
        ? car.aiControl(game.track, player.dist, game.time)
        : input.drive()
      : car.aiControl(game.track, player.dist, game.time);
    const wasScraping = car.scraping;
    car.step(dt, ctrl, game.track, game.cars, game.time);
    if (car.isPlayer && car.scraping && !wasScraping) audio.thud();
    if (car.drifting) {
      if (car.skidX !== undefined) {
        game.skids.push({ x1: car.skidX, y1: car.skidY, x2: car.x, y2: car.y, life: 1 });
      }
      car.skidX = car.x;
      car.skidY = car.y;
    } else {
      car.skidX = undefined;
      car.skidY = undefined;
    }
    spawnParticles(car, dt);
  }
  if (player && player.lap > lapBefore && !player.finished) {
    audio.lapBeep();
    ui.toast(`Lap ${player.lap + 1} — last lap ${fmtTime(player.lastLap)}`);
  }
  // Positions from lap count, then distance along the loop.
  const order = [...game.cars].sort((a, b) => b.lap - a.lap || b.dist - a.dist);
  order.forEach((car, i) => {
    car.position = i + 1;
  });
  for (const s of game.skids) s.life -= dt * 0.22;
  game.skids = game.skids.filter((s) => s.life > 0);
  if (game.skids.length > 420) game.skids.splice(0, game.skids.length - 420);
  for (const p of game.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  if (player) {
    audio.setEngine(Math.min(1, Math.abs(player.speed) / player.model.top), player.drifting);
    audio.setSkid(player.drifting);
  }
  if (player && player.finished) finishRace();
}

let lastT = 0;
let acc = 0;

function frame(t) {
  requestAnimationFrame(frame);
  const now = t / 1000;
  let dt = lastT ? now - lastT : 0.016;
  lastT = now;
  if (dt > 0.1) dt = 0.1;

  if (game.state === 'menu') {
    const b = game.track.bounds;
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const a = now * 0.07;
    game.camera = { x: cx + Math.cos(a) * 620, y: cy + Math.sin(a) * 420, scale: 0.42 };
    if (input.wasPressed('confirm')) {
      const s = ui.getSelection();
      audio.unlock();
      startRace(s.trackIdx, s.carIdx, { demo: false, ff: 1 });
    }
  } else if (game.state === 'countdown') {
    game.countdownT += dt;
    const step = Math.floor(game.countdownT / 0.75);
    if (step !== game.countdownStep) {
      game.countdownStep = step;
      if (step < 3) {
        ui.showCountdown(String(3 - step));
        audio.beep(660, 0.12);
      } else {
        ui.showCountdown('GO!');
        audio.goBeep();
        setTimeout(() => ui.hideCountdown(), 450);
        game.state = 'racing';
      }
    }
  } else if (game.state === 'racing') {
    acc += dt * game.ff;
    let n = 0;
    while (acc >= STEP && n < 240) {
      stepPhysics(STEP);
      acc -= STEP;
      n++;
      if (game.state !== 'racing') break;
    }
    if (n >= 240) acc = 0;
    ui.updateHUD(game);
    if (input.wasPressed('pause')) pauseRace();
    if (input.wasPressed('restart')) startRace(game.trackIdx, game.carIdx, { demo: game.demo, ff: game.ff });
    if (input.wasPressed('menu')) backToMenu();
  } else if (game.state === 'paused') {
    if (input.wasPressed('pause')) resumeRace();
    if (input.wasPressed('restart')) startRace(game.trackIdx, game.carIdx, { demo: game.demo, ff: game.ff });
    if (input.wasPressed('menu')) backToMenu();
  } else if (game.state === 'finished') {
    if (input.wasPressed('restart')) startRace(game.trackIdx, game.carIdx, { demo: game.demo, ff: game.ff });
    if (input.wasPressed('menu')) backToMenu();
  }

  if (input.wasPressed('mute')) {
    audio.unlock();
    const muted = audio.toggleMute();
    const btn = document.getElementById('btn-mute');
    if (btn) btn.textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
  }
  input.endFrame();

  renderer.draw({
    track: game.track,
    cars: game.cars,
    playerIndex: game.playerIndex,
    particles: game.particles,
    skids: game.skids,
    camera: game.camera,
    showMinimap: game.state !== 'menu',
    state: game.state,
    time: now,
  });
}

// Boot: attract mode behind the menu, then the loop.
const bootTrack = Math.min(2, Math.max(0, parseInt(params.get('track') || '0', 10) || 0));
const bootCar = Math.min(5, Math.max(0, parseInt(params.get('car') || '0', 10) || 0));
ui.setSelection(bootTrack, bootCar);
setupAttract(bootTrack, bootCar);
ui.showMenu();
requestAnimationFrame(frame);

// Auto-start for demos and tests: ?demo=1&track=N&car=N&ff=N.
if (params.get('demo') === '1') {
  const ff = Math.min(8, Math.max(1, parseFloat(params.get('ff') || '1') || 1));
  setTimeout(() => startRace(bootTrack, bootCar, { demo: true, ff }), 300);
}

window.__ember = {
  game,
  startRace,
  backToMenu,
  pauseRace,
  resumeRace,
  TRACKS,
  CAR_MODELS,
};
