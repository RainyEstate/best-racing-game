// main.js — Ember Circuit: the game itself.
//
// A top-down arcade racer: six cars, three original tracks, three laps,
// five AI rivals that brake for corners and rubber-band to keep the field
// close. States: menu -> countdown -> racing -> (paused) -> results.
// Everything is drawn on one canvas; every sound is synthesised.

import { TRACKS, LAPS } from './tracks.js';
import { Car, CAR_DEFS, DRIVERS } from './cars.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { Particles, drawWorld, drawCar, drawHud } from './render.js';
import { drawMenu, drawResults, drawPause, hitButton } from './ui.js';

const VIEW_W = 1280;
const VIEW_H = 720;

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.input = new Input(canvas);
    this.audio = new AudioEngine();
    this.particles = new Particles();
    this.view = { width: VIEW_W, height: VIEW_H, camX: 0, camY: 0, zoom: 0.9 };
    this.state = 'menu'; // menu | countdown | racing | paused | results
    this.selectedTrack = 0;
    this.selectedCar = 0;
    this.demo = false;
    this.timeScale = 1;
    this.cars = [];
    this.player = null;
    this.track = TRACKS[0];
    this.raceMs = 0;
    this.countdownMs = 0;
    this.countdownValue = 3;
    this.countdownLastBeep = 4;
    this.toast = '';
    this.toastMs = 0;
    this.announcedFinalLap = false;
    this.resultsAtMs = 0;
    this.skids = [];
    this.camX = 0;
    this.camY = 0;
    this.menuButtons = [];
    this.resultsButtons = [];
    this.pauseButtons = [];
    this.lapFlashMs = 0;

    const params = new URLSearchParams(window.location.search);
    if (params.get('track')) {
      const t = Number(params.get('track'));
      if (Number.isInteger(t) && t >= 0 && t < TRACKS.length) this.selectedTrack = t;
    }
    if (params.get('car')) {
      const c = Number(params.get('car'));
      if (Number.isInteger(c) && c >= 0 && c < CAR_DEFS.length) this.selectedCar = c;
    }
    if (params.get('ff')) {
      const ff = Number(params.get('ff'));
      if (ff > 0 && ff <= 8) this.timeScale = ff;
    }
    if (params.get('demo') === '1') {
      this.demo = true;
      this.startRace();
    }

    // Mute / pause / restart keys are global, not per-state.
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM') this.audio.setMuted(!this.audio.muted);
      if (e.code === 'KeyP' && (this.state === 'racing' || this.state === 'paused')) {
        this.state = this.state === 'racing' ? 'paused' : 'racing';
      }
      if (e.code === 'KeyR' && (this.state === 'racing' || this.state === 'paused' || this.state === 'countdown')) {
        this.startRace();
      }
    });
    window.addEventListener('pointerdown', () => this.audio.ensure(), { once: true });
    window.addEventListener('keydown', () => this.audio.ensure(), { once: true });

    this.lastTs = performance.now();
    requestAnimationFrame((ts) => this.frame(ts));
  }

  startRace() {
    this.track = TRACKS[this.selectedTrack];
    this.cars = [];
    // Player first on the grid order, placed at the back (slot 5).
    const playerDef = CAR_DEFS[this.selectedCar];
    this.player = new Car(playerDef, true, 'YOU');
    this.player.number = this.selectedCar + 1;
    this.player.demoDrive = this.demo;
    this.player.ai = { skill: 0.93, line: 6, aggression: 0.7 };
    this.player.onLapCrossed = () => this.onLapCrossed(this.player);
    this.player.onBoost = () => this.audio.boost();
    this.player.onBump = () => this.audio.bump();
    this.cars.push(this.player);
    DRIVERS.forEach((d, i) => {
      const car = new Car(CAR_DEFS[d.car], false, d.name);
      car.number = d.car + 1;
      car.ai = { skill: d.skill, line: d.line, aggression: d.aggression };
      car.racePlayer = this.player;
      car.onLapCrossed = () => this.onLapCrossed(car);
      car.onBoost = () => {};
      car.onBump = () => {};
      this.cars.push(car);
    });
    // Grid: rivals ahead, player last — the comeback is the fun.
    const order = [1, 2, 3, 4, 5, 0]; // car indices in grid-slot order
    order.forEach((carIndex, slot) => {
      this.cars[carIndex].placeOnGrid(this.track, slot, 6);
    });
    this.raceMs = 0;
    this.skids = [];
    this.particles = new Particles();
    this.toast = '';
    this.announcedFinalLap = false;
    this.resultsAtMs = 0;
    this.finishSeq = 0;
    this.camX = this.player.x;
    this.camY = this.player.y;
    this.view.camX = this.player.x;
    this.view.camY = this.player.y;
    this.state = 'countdown';
    this.countdownMs = 0;
    this.countdownValue = 3;
    this.countdownLastBeep = 4;
    this.audio.ensure();
  }

  onLapCrossed(car) {
    const now = this.raceMs;
    if (car.lap > LAPS + 1) return;
    if (car.lap === LAPS + 1) {
      // Finished the race.
      car.finished = true;
      car.finishMs = now;
      car.finishSeq = ++this.finishSeq;
      if (car.isPlayer) {
        this.audio.fanfare();
        this.resultsAtMs = now + 2500;
        this.toast = car.position === 1 ? 'YOU WIN!' : 'FINISH!';
        this.toastMs = 2500;
      }
      return;
    }
    // A lap completed (lap 2..LAPS): record the time. A lap under 3 seconds
    // is a timing artefact, never a real lap.
    const lapMs = now - car.lapStart;
    if (lapMs < 3000) return;
    car.lastLapMs = lapMs;
    if (car.bestLapMs == null || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
    car.lapStart = now;
    if (car.isPlayer) {
      this.lapFlashMs = 1200;
      if (car.lap === LAPS) {
        this.toast = 'FINAL LAP!';
        this.toastMs = 2200;
        this.announcedFinalLap = true;
        this.audio.countdownBeep(true);
      } else {
        this.toast = `LAP ${car.lap}`;
        this.toastMs = 1400;
      }
    }
  }

  updatePositions() {
    // Finished cars rank by the order they crossed the line (a photo
    // finish inside one physics step keeps the order the cars crossed in);
    // the rest rank by how far along the track they are.
    const score = (c) => (c.finished ? 1e12 - (c.finishSeq ?? 0) : c.progress);
    const sorted = [...this.cars].sort((a, b) => score(b) - score(a));
    sorted.forEach((c, i) => {
      c.position = i + 1;
    });
  }

  frame(ts) {
    const rawDt = Math.min(0.05, (ts - this.lastTs) / 1000);
    this.lastTs = ts;
    const dt = rawDt * this.timeScale;
    this.update(dt, rawDt);
    this.draw();
    this.input.endFrame();
    requestAnimationFrame((t) => this.frame(t));
  }

  update(dt, rawDt) {
    // Global keys.
    if (this.input.wasPressed('Enter') && this.state === 'menu') this.startRace();
    if (this.input.wasPressed('Enter') && this.state === 'results') this.startRace();
    if (this.input.wasPressed('Escape') && this.state === 'results') this.state = 'menu';
    if (this.input.wasPressed('Escape') && this.state === 'paused') this.state = 'menu';

    if (this.state === 'menu') {
      this.updateMenu();
      return;
    }
    if (this.state === 'paused') {
      this.updatePause();
      return;
    }
    if (this.state === 'results') {
      this.updateResults();
      return;
    }

    if (this.state === 'countdown') {
      this.countdownMs += dt * 1000;
      const value = 3 - Math.floor(this.countdownMs / 800);
      this.countdownValue = Math.max(0, value);
      if (this.countdownValue < this.countdownLastBeep) {
        this.countdownLastBeep = this.countdownValue;
        this.audio.countdownBeep(this.countdownValue === 0);
        if (this.countdownValue === 0) {
          // Green light: start the clocks.
          this.state = 'racing';
          for (const c of this.cars) c.lapStart = 0;
        }
      }
      // Hold the cars on the grid while the lights count down.
      return;
    }

    // Racing.
    this.raceMs += dt * 1000;
    if (this.toastMs > 0) this.toastMs -= dt * 1000;
    else this.toast = '';
    if (this.lapFlashMs > 0) this.lapFlashMs -= dt * 1000;

    const drive = this.input.drive();
    // Substep the physics at 60 Hz: a slow frame (or fast-forward) must
    // never take one giant step, or the cars spin and the AI oscillates.
    const substeps = Math.max(1, Math.ceil(dt / (1 / 60)));
    const sdt = dt / substeps;
    const prevPos = this.cars.map((c) => ({ x: c.x, y: c.y }));
    for (let k = 0; k < substeps; k++) {
      for (const car of this.cars) {
        car.step(sdt, this.track, car.isPlayer ? drive : null, this.cars);
      }
    }
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      const prevX = prevPos[i].x;
      const prevY = prevPos[i].y;
      // Skid marks from the rear wheels while sliding.
      if (car.skid > 0.45 && Math.abs(car.speed) > 120) {
        const backX = car.x - Math.cos(car.angle) * 12;
        const backY = car.y - Math.sin(car.angle) * 12;
        const nx = Math.cos(car.angle + Math.PI / 2);
        const ny = Math.sin(car.angle + Math.PI / 2);
        this.skids.push({ x1: backX + nx * 7, y1: backY + ny * 7, x2: prevX - Math.cos(car.angle) * 12 + nx * 7, y2: prevY - Math.sin(car.angle) * 12 + ny * 7 });
        this.skids.push({ x1: backX - nx * 7, y1: backY - ny * 7, x2: prevX - Math.cos(car.angle) * 12 - nx * 7, y2: prevY - Math.sin(car.angle) * 12 - ny * 7 });
        if (this.skids.length > 900) this.skids.splice(0, this.skids.length - 900);
        if (Math.random() < 0.6) this.particles.smoke(backX, backY, 1);
      }
      if (car.scraping && Math.abs(car.speed) > 150 && Math.random() < 0.5) {
        this.particles.sparks(car.x, car.y, 2);
      }
      if (car.boostTimer > 0) {
        this.particles.boostFlame(car.x, car.y, car.angle);
      }
    }
    this.particles.update(dt);
    this.updatePositions();

    // Camera follows the player, zooming out a touch at speed.
    const speedNorm = Math.min(1, Math.abs(this.player.speed) / this.player.def.topSpeed);
    const targetZoom = 0.92 - speedNorm * 0.18;
    this.view.zoom += (targetZoom - this.view.zoom) * Math.min(1, rawDt * 3);
    this.camX += (this.player.x - this.camX) * Math.min(1, rawDt * 6);
    this.camY += (this.player.y - this.camY) * Math.min(1, rawDt * 6);
    this.view.camX = this.camX;
    this.view.camY = this.camY;

    // Engine + skid audio from the player's car.
    this.audio.update(speedNorm, this.player.skid, true);

    // Player finished: show results once the field settles.
    if (this.player.finished && this.resultsAtMs > 0 && this.raceMs >= this.resultsAtMs) {
      this.state = 'results';
      this.resultsAtMs = 0;
      this.audio.update(0, 0, false);
    }
    // If every rival finished before the player, keep racing: the player
    // still has a position to fight for.
  }

  updateMenu() {
    const mouse = this.input.mouse;
    if (!mouse.clicked) return;
    for (const b of this.menuButtons) {
      if (!hitButton(b, mouse)) continue;
      this.audio.ensure();
      if (b.kind === 'track') {
        this.selectedTrack = b.index;
        this.audio.beep(660, 0.07, 'triangle', 0.12);
      } else if (b.kind === 'car') {
        this.selectedCar = b.index;
        this.audio.beep(660, 0.07, 'triangle', 0.12);
      } else if (b.kind === 'start') {
        this.demo = false;
        this.startRace();
      } else if (b.kind === 'demo') {
        this.demo = true;
        this.startRace();
      }
      return;
    }
  }

  updatePause() {
    const mouse = this.input.mouse;
    if (!mouse.clicked) return;
    for (const b of this.pauseButtons) {
      if (!hitButton(b, mouse)) continue;
      if (b.kind === 'resume') this.state = 'racing';
      else if (b.kind === 'menu') this.state = 'menu';
      return;
    }
  }

  updateResults() {
    const mouse = this.input.mouse;
    if (mouse.clicked) {
      for (const b of this.resultsButtons) {
        if (!hitButton(b, mouse)) continue;
        if (b.kind === 'retry') this.startRace();
        else if (b.kind === 'next') {
          this.selectedTrack = (this.selectedTrack + 1) % TRACKS.length;
          this.startRace();
        } else if (b.kind === 'menu') this.state = 'menu';
        return;
      }
    }
  }

  draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    if (this.state === 'menu') {
      this.menuButtons = drawMenu(ctx, this);
      return;
    }
    // World + cars, in every race state.
    drawWorld(ctx, this.track, this.view, this.skids, this.particles);
    // Draw the cars furthest back first so overlaps look right.
    const sorted = [...this.cars].sort((a, b) => a.y - b.y);
    ctx.save();
    ctx.translate(VIEW_W / 2, VIEW_H / 2);
    ctx.scale(this.view.zoom, this.view.zoom);
    ctx.translate(-this.view.camX, -this.view.camY);
    for (const car of sorted) drawCar(ctx, car);
    ctx.restore();
    if (this.state === 'racing' || this.state === 'countdown') {
      drawHud(ctx, this);
    } else if (this.state === 'paused') {
      drawHud(ctx, this);
      this.pauseButtons = drawPause(ctx, this);
    } else if (this.state === 'results') {
      this.resultsButtons = drawResults(ctx, this);
    }
  }
}

function boot() {
  const canvas = document.getElementById('game');
  if (!canvas) return;
  const game = new Game(canvas);
  // Test hook: lets automated checks read the live state.
  window.__game = game;
  window.addEventListener('error', (e) => {
    window.__gameError = String(e.message || e.error);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
