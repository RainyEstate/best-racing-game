// Ember Circuit — cars: arcade physics and AI drivers.
// A car is a point with a heading and a velocity vector. Forward speed is a
// scalar along the heading; the velocity keeps a lateral component that grip
// bleeds away, which is what makes a handbrake slide feel like a slide. AI
// drivers steer at a point ahead on the centreline and brake for corners.

import { closestOnTrack, curvatureAt, pointAt } from './tracks.js';

/** The six cars to pick from. Top speed is world units per second. */
export const CAR_MODELS = [
  { name: 'Ember GT', color: '#ff5a2e', top: 560, accel: 330, grip: 0.82, steer: 1.0 },
  { name: 'Ash Fox', color: '#ffb02e', top: 585, accel: 300, grip: 0.74, steer: 0.95 },
  { name: 'Cinder Dart', color: '#2e9dff', top: 545, accel: 360, grip: 0.86, steer: 1.08 },
  { name: 'Magma Hawk', color: '#c44dff', top: 600, accel: 285, grip: 0.68, steer: 0.9 },
  { name: 'Coal Runner', color: '#37d67a', top: 530, accel: 345, grip: 0.9, steer: 1.12 },
  { name: 'Spark Coupe', color: '#f2f2f2', top: 570, accel: 315, grip: 0.78, steer: 1.0 },
];

const CHECKPOINTS = [0.25, 0.5, 0.75, 1.0];
const CAR_HALF = 13;
const BODY_R = 15;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Shortest signed angle from `a` to `b`, in (-PI, PI]. */
function angleTo(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

export class Car {
  constructor(model, number, isPlayer) {
    this.model = model;
    this.number = number;
    this.isPlayer = isPlayer;
    this.color = model.color;
    // Skill jitter for AI drivers: each one is a little different.
    this.skill = 0.94 + Math.random() * 0.1;
    this.wobble = Math.random() * Math.PI * 2;
    this.reset(null, 0);
  }

  /** Place the car on the grid behind the start line. `slot` 0 is the front. */
  reset(track, slot) {
    this.x = 0;
    this.y = 0;
    this.angle = 0;
    this.speed = 0;
    this.vx = 0;
    this.vy = 0;
    this.lap = 0;
    this.dist = 0;
    this.lapBase = 0;
    this.nextCp = 0;
    this.checks = [false, false, false];
    this.hint = 0;
    this.progress = 0;
    this.lateral = 0;
    this.offTrack = false;
    this.scraping = false;
    this.wasScraping = false;
    this.drifting = false;
    this.finished = false;
    this.finishTime = 0;
    this.lapStart = 0;
    this.lastLap = 0;
    this.bestLap = 0;
    this.raceTime = 0;
    if (track) {
      const back = 46 + slot * 56;
      const side = slot % 2 === 0 ? -30 : 30;
      const at = pointAt(track, 1 - back / track.length);
      const nx = -at.ty;
      const ny = at.tx;
      this.x = at.x + nx * side;
      this.y = at.y + ny * side;
      this.angle = Math.atan2(at.ty, at.tx);
      this.dist = -back;
      this.hint = 0;
    }
  }

  /** One physics step. `ctrl` is {up, down, left, right, drift}. */
  step(dt, ctrl, track, others, now) {
    const m = this.model;
    const top = m.top * (this.offTrack ? 0.46 : 1);
    // Throttle, brake and reverse.
    if (ctrl.up) this.speed += m.accel * dt;
    if (ctrl.down) {
      if (this.speed > 40) this.speed -= 620 * dt;
      else this.speed -= 260 * dt;
    }
    // Drag and rolling resistance, stronger off the road.
    const drag = this.offTrack ? 0.9 : 0.28;
    this.speed -= this.speed * drag * dt;
    if (this.speed > top) this.speed = top;
    if (this.speed < -95) this.speed = -95;
    if (!ctrl.up && !ctrl.down && Math.abs(this.speed) < 6) this.speed = 0;

    // Steering: less bite at high speed, none when standing still.
    const spdN = clamp(Math.abs(this.speed) / m.top, 0, 1);
    const steerInput = (ctrl.left ? -1 : 0) + (ctrl.right ? 1 : 0);
    const bite = 2.5 * (0.35 + 0.65 * (1 - spdN)) * m.steer;
    this.angle += steerInput * bite * clamp(spdN * 1.6, 0.12, 1) * dt * (this.speed >= 0 ? 1 : -1);

    // Split the velocity into forward and lateral parts; grip eats the lateral
    // part, slowly while drifting, which is the slide.
    const fx = Math.cos(this.angle);
    const fy = Math.sin(this.angle);
    let fwd = this.vx * fx + this.vy * fy;
    let latX = this.vx - fwd * fx;
    let latY = this.vy - fwd * fy;
    fwd = this.speed;
    const keep = ctrl.drift && Math.abs(this.speed) > 180 ? 0.965 : 1 - m.grip * 0.16;
    const decay = Math.pow(keep, dt * 60);
    latX *= decay;
    latY *= decay;
    this.drifting = ctrl.drift && Math.abs(this.speed) > 180 && Math.hypot(latX, latY) > 26;
    this.vx = fwd * fx + latX;
    this.vy = fwd * fy + latY;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Walls: the road edge pushes the car back and scrubs speed.
    const near = closestOnTrack(track, this.x, this.y, this.hint);
    this.hint = near.index;
    this.progress = near.progress;
    this.lateral = near.dist;
    this.offTrack = near.dist > track.half - 6;
    this.scraping = false;
    if (near.dist > track.half - CAR_HALF) {
      const over = near.dist - (track.half - CAR_HALF);
      const nx = (near.px - this.x) / (near.dist || 1);
      const ny = (near.py - this.y) / (near.dist || 1);
      this.x += nx * over;
      this.y += ny * over;
      const outward = this.vx * -nx + this.vy * -ny;
      if (outward > 0) {
        this.vx += nx * outward * 1.4;
        this.vy += ny * outward * 1.4;
      }
      this.speed *= Math.pow(0.995, dt * 60);
      if (!this.wasScraping) this.speed *= 0.86;
      this.scraping = true;
    }
    this.wasScraping = this.scraping;

    // Car-to-car shoves: soft circles that trade a little speed.
    for (const other of others) {
      if (other === this) continue;
      const dx = this.x - other.x;
      const dy = this.y - other.y;
      const d = Math.hypot(dx, dy);
      const min = BODY_R * 2 - 2;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const ux = dx / d;
        const uy = dy / d;
        this.x += ux * push;
        this.y += uy * push;
        other.x -= ux * push;
        other.y -= uy * push;
        const swap = this.speed * 0.06;
        this.speed -= swap;
        other.speed += swap * 0.5;
      }
    }

    // Progress and laps: distance along the loop only moves through the local
    // closest point, so cutting across the infield cannot skip a checkpoint.
    const raw = near.along;
    let delta = raw - this.lastAlong;
    if (this.lastAlong === undefined) delta = 0;
    if (delta < -track.length / 2) delta += track.length;
    if (delta > track.length / 2) delta -= track.length;
    this.lastAlong = raw;
    if (!this.finished) {
      this.dist += delta;
      const L = track.length;
      while (this.dist >= this.lapBase + CHECKPOINTS[this.nextCp] * L) {
        if (this.nextCp < 3) {
          this.checks[this.nextCp] = true;
          this.nextCp++;
        } else {
          if (this.checks[0] && this.checks[1] && this.checks[2]) {
            this.lap++;
            const lapTime = now - this.lapStart;
            this.lastLap = lapTime;
            if (this.bestLap === 0 || lapTime < this.bestLap) this.bestLap = lapTime;
            this.lapStart = now;
            if (this.lap >= 3) {
              this.finished = true;
              this.finishTime = now;
            }
          }
          this.lapBase += L;
          this.nextCp = 0;
          this.checks = [false, false, false];
        }
      }
    }
    this.raceTime = now;
  }

  /**
   * Drive like an AI rival: aim at a point ahead on the centreline, brake for
   * corners, drift the hairpins, and ease off when a long way ahead of the
   * player so the field stays close.
   */
  aiControl(track, playerDist, time) {
    const m = this.model;
    const look = 110 + Math.abs(this.speed) * 0.7;
    const ahead = pointAt(track, this.progress + look / track.length);
    const want = Math.atan2(ahead.y - this.y, ahead.x - this.x);
    const steer = angleTo(this.angle, want);
    const bend = curvatureAt(track, (this.hint + 26) % track.points.length);
    const sharp = Math.abs(bend) > 0.055;
    const rubber = clamp((playerDist - this.dist) / 1600, -0.045, 0.05);
    const targetTop = m.top * this.skill * (1 + rubber);
    const ctrl = { up: false, down: false, left: false, right: false, drift: false };
    if (Math.abs(this.speed) < targetTop * 0.96) ctrl.up = true;
    if (sharp && Math.abs(this.speed) > targetTop * 0.52) ctrl.down = true;
    if (steer > 0.1) ctrl.right = true;
    else if (steer < -0.1) ctrl.left = true;
    if (sharp && Math.abs(steer) > 0.55 && Math.abs(this.speed) > 300) ctrl.drift = true;
    // A touch of human wobble: occasionally coast straight for a beat instead
    // of holding the perfect line, so rivals do not all take the identical arc.
    if (Math.sin(time * 1.4 + this.wobble) > 0.9 && Math.abs(this.speed) > 200) {
      ctrl.left = false;
      ctrl.right = false;
    }
    return ctrl;
  }
}
