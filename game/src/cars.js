// cars.js — cars, arcade physics and the AI drivers.
//
// A car is a point with a heading and a speed, driven either by the player
// or by a small racing brain: follow a point up the road, brake when the
// road bends, and keep a personal racing line. No file here draws anything.

import { TRACK_HALF_WIDTH } from './tracks.js';

export const CAR_LENGTH = 34;
export const CAR_WIDTH = 18;

// Six original cars. Same top speed family, different feel: a quick car
// that slides, a grippy car that tops out early, and the balanced middle.
export const CAR_DEFS = [
  { id: 'ember', name: 'Ember GT', color: '#ff5a3c', dark: '#a32c16', topSpeed: 380, accel: 300, grip: 3.4, desc: 'Balanced all-rounder.' },
  { id: 'volt', name: 'Volt RS', color: '#38d9ff', dark: '#14708a', topSpeed: 410, accel: 260, grip: 3.0, desc: 'Fastest top end.' },
  { id: 'moss', name: 'Moss R', color: '#7dff5e', dark: '#2f7a1e', topSpeed: 360, accel: 330, grip: 4.2, desc: 'Grips and launches.' },
  { id: 'plum', name: 'Plum S', color: '#c77dff', dark: '#6a2fb0', topSpeed: 390, accel: 280, grip: 3.5, desc: 'Smooth and quick.' },
  { id: 'gold', name: 'Gold Rush', color: '#ffc93c', dark: '#9a7410', topSpeed: 370, accel: 310, grip: 3.8, desc: 'Strong brakes.' },
  { id: 'snow', name: 'Snow Fox', color: '#eef4ff', dark: '#7d8aa5', topSpeed: 385, accel: 290, grip: 3.6, desc: 'Calm and quick.' },
];

// The five AI rivals. Each has a skill (how close to the ideal line and
// speed it drives), a racing-line offset and a little aggression.
export const DRIVERS = [
  { name: 'Vex', car: 1, skill: 0.97, line: -14, aggression: 0.9 },
  { name: 'Mira', car: 3, skill: 0.94, line: 12, aggression: 0.7 },
  { name: 'Juno', car: 4, skill: 0.91, line: -8, aggression: 0.8 },
  { name: 'Kip', car: 2, skill: 0.88, line: 16, aggression: 0.6 },
  { name: 'Rook', car: 5, skill: 0.84, line: -18, aggression: 0.5 },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export class Car {
  constructor(def, isPlayer, driverName) {
    this.def = def;
    this.isPlayer = isPlayer;
    this.driverName = driverName;
    this.x = 0;
    this.y = 0;
    this.angle = 0;
    this.speed = 0; // px/s along the heading
    this.steer = 0;
    this.drifting = false;
    this.offTrack = false;
    this.scraping = false;
    this.boostTimer = 0;
    this.progress = 0; // total distance raced (can go negative at the start)
    this.s = 0; // distance along the loop this lap
    this.lap = 1;
    this.lapStart = 0;
    this.lastLapMs = null;
    this.bestLapMs = null;
    this.finished = false;
    this.finishMs = null;
    this.wrongWayTimer = 0;
    this.ai = null; // { skill, line, aggression } for rivals
    this.steerTarget = 0;
    this.throttle = 0;
    this.brake = 0;
    this.skid = 0; // 0..1, how hard the tyres are sliding
    this.spin = 0; // brief wobble after a hard hit
  }

  get kmh() {
    return Math.round(Math.abs(this.speed) * 0.85);
  }

  placeOnGrid(track, slot, slots) {
    // Grid slots: two columns behind the start line, player at the back.
    const row = Math.floor(slot / 2);
    const col = slot % 2;
    const back = 46 + row * 52;
    const lateral = col === 0 ? -22 : 22;
    const p = track.pointAt(-back);
    const heading = track.headingAt(-back);
    const nx = Math.cos(heading + Math.PI / 2);
    const ny = Math.sin(heading + Math.PI / 2);
    this.x = p.x + nx * lateral;
    this.y = p.y + ny * lateral;
    this.angle = heading;
    this.s = track.length - back;
    this.progress = -back;
    this.speed = 0;
  }

  /** One physics step. `input` is { up, down, left, right, drift }. */
  step(dt, track, input, others) {
    if (this.finished) {
      // A finished car cruises to a stop off the racing line.
      this.speed = Math.max(0, this.speed - 300 * dt);
    } else if (this.isPlayer && !this.demoDrive) {
      this.applyPlayerInput(dt, input);
    } else {
      this.applyAi(dt, track);
    }

    // Drift: handbrake cuts grip, lets the tail step out, keeps speed.
    // Steering authority shrinks as speed rises, so the car stays
    // controllable flat-out and still turns in the hairpins.
    const maxSteer = 0.55 - Math.min(0.47, Math.abs(this.speed) / 1150);
    this.steer += (this.steerTarget - this.steer) * Math.min(1, dt * 10);
    const steerAngle = clamp(this.steer, -maxSteer, maxSteer);
    const gripNorm = 0.75 + this.def.grip * 0.08;
    const turnRate =
      steerAngle * (Math.abs(this.speed) / 46) * gripNorm * (this.drifting ? 0.6 : 1) * (this.speed < 0 ? -1 : 1);
    this.angle += turnRate * dt;
    if (this.spin !== 0) {
      this.angle += this.spin * dt;
      this.spin *= Math.pow(0.12, dt);
      if (Math.abs(this.spin) < 0.05) this.spin = 0;
    }

    // Move.
    const vx = Math.cos(this.angle) * this.speed;
    const vy = Math.sin(this.angle) * this.speed;
    this.x += vx * dt;
    this.y += vy * dt;

    // Track: how far from the centreline, and where along it.
    const near = track.nearest(this.x, this.y);
    const prevS = this.s;
    this.s = near.point.s;
    let ds = this.s - prevS;
    const L = track.length;
    if (ds > L / 2) ds -= L;
    if (ds < -L / 2) ds += L;
    this.progress += ds;

    // Lap counting from progress alone: crossing the line after a full loop.
    // Progress starts slightly negative (the grid sits behind the line),
    // so clamp the lap at 1 until the first full loop is done.
    const lapNow = Math.max(1, Math.floor(this.progress / L) + 1);
    if (lapNow !== this.lap) {
      this.lap = lapNow;
      this.onLapCrossed?.();
    }

    // Wrong way: progress shrinking for a while.
    if (ds < -0.5 && this.speed > 40) this.wrongWayTimer += dt;
    else this.wrongWayTimer = Math.max(0, this.wrongWayTimer - dt * 2);

    // Off-track grass drags hard; the wall scrapes and bounces.
    this.offTrack = near.dist > TRACK_HALF_WIDTH;
    this.scraping = near.dist > TRACK_HALF_WIDTH - 4 && near.dist <= TRACK_HALF_WIDTH + 14;
    if (this.offTrack) {
      this.speed *= Math.pow(0.25, dt);
      if (Math.abs(this.speed) > 180) this.speed = 180 * Math.sign(this.speed);
    }
    if (near.dist > TRACK_HALF_WIDTH + 10) {
      // Push back inside the wall and bleed speed.
      const push = (near.dist - (TRACK_HALF_WIDTH + 10)) * 0.9;
      const dx = (near.point.x - this.x) / near.dist;
      const dy = (near.point.y - this.y) / near.dist;
      this.x += dx * push;
      this.y += dy * push;
      this.speed *= Math.pow(0.55, dt);
      this.skid = Math.max(this.skid, 0.7);
    }

    // Boost pads: a strip across the road at a fixed distance along it.
    if (this.boostTimer > 0) this.boostTimer -= dt;
    for (const bs of track.boosts) {
      const rel = ((this.s - bs) % L + L) % L;
      if (rel < 26 && near.dist < TRACK_HALF_WIDTH && this.boostTimer <= 0) {
        this.boostTimer = 0.9;
        this.speed = Math.min(this.speed + 90, this.def.topSpeed * 1.18);
        this.onBoost?.();
      }
    }

    // Car-to-car: soft circles, push apart, trade a little speed.
    for (const other of others) {
      if (other === this) continue;
      const dx = other.x - this.x;
      const dy = other.y - this.y;
      const d = Math.hypot(dx, dy);
      const min = 30;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        this.x -= nx * push;
        this.y -= ny * push;
        other.x += nx * push;
        other.y += ny * push;
        const closing = (this.speed - other.speed) * 0.12;
        this.speed -= closing;
        other.speed += closing;
        if (Math.abs(closing) > 60) {
          this.spin = (Math.random() - 0.5) * 2.2;
          this.onBump?.();
        }
      }
    }

    // Skid amount for smoke and sound: sliding sideways or drifting.
    const headingVx = Math.cos(this.angle);
    const headingVy = Math.sin(this.angle);
    const lateral = Math.abs(-vx * headingVy + vy * headingVx) / Math.max(1, Math.abs(this.speed));
    this.skid = clamp(Math.max(this.drifting ? 0.8 : 0, lateral * 1.4, this.skid - dt * 2.4), 0, 1);
  }

  applyPlayerInput(dt, input) {
    const def = this.def;
    this.drifting = !!input.drift && Math.abs(this.speed) > 120;
    if (input.up) {
      const boost = this.boostTimer > 0 ? 1.35 : 1;
      this.speed += def.accel * boost * dt;
    } else if (input.down) {
      this.speed -= (this.speed > 30 ? 620 : 260) * dt; // brake, then reverse
    } else {
      this.speed -= this.speed * 0.55 * dt; // coast drag
    }
    const top = def.topSpeed * (this.boostTimer > 0 ? 1.15 : 1);
    this.speed = clamp(this.speed, -160, top);
    const steerIn = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    this.steerTarget = steerIn * (this.drifting ? 1.25 : 1);
    this.throttle = input.up ? 1 : 0;
    this.brake = input.down ? 1 : 0;
  }

  applyAi(dt, track) {
    const ai = this.ai || { skill: 0.93, line: 6, aggression: 0.7 };
    const L = track.length;
    // Rubber-banding: a rival far behind the player gets a little extra
    // pace, one far ahead eases off, so the field stays close all race.
    const player = this.racePlayer;
    let pace = ai.skill;
    if (player && !player.finished) {
      const gap = player.progress - this.progress;
      pace = clamp(ai.skill + gap / 5200, 0.78, 1.04);
    }
    const lookAhead = 70 + Math.abs(this.speed) * 0.32;
    const targetS = this.s + lookAhead;
    const target = track.pointAt(targetS);
    const heading = track.headingAt(targetS);
    const nx = Math.cos(heading + Math.PI / 2);
    const ny = Math.sin(heading + Math.PI / 2);
    // Each driver holds a slightly different line, wandering a touch.
    const wander = Math.sin(this.s / 260 + ai.line) * 7;
    const tx = target.x + nx * (ai.line + wander);
    const ty = target.y + ny * (ai.line + wander);
    const want = Math.atan2(ty - this.y, tx - this.x);
    const diff = angleDiff(want, this.angle);
    this.steerTarget = clamp(diff * 2.4, -1, 1);

    // Brake early for bends: the sharper the road ahead, the slower.
    const bend = track.bendAhead(this.s + 60, 170);
    const cornerSpeed = this.def.topSpeed * (1 - bend * 0.62) * pace;
    if (this.speed > cornerSpeed) {
      this.speed -= 640 * dt;
      this.brake = 1;
      this.throttle = 0;
    } else {
      this.speed += this.def.accel * 0.92 * pace * dt;
      this.throttle = 1;
      this.brake = 0;
    }
    const top = this.def.topSpeed * pace * (this.boostTimer > 0 ? 1.15 : 1);
    this.speed = clamp(this.speed, 0, top);
    this.drifting = bend > 0.42 && this.speed > 300;
  }
}
