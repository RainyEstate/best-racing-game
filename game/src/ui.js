// Ember Circuit — DOM user interface.
// The canvas draws the world; this module owns everything drawn with DOM:
// the menu, the HUD, the countdown, the pause overlay and the results table.
// It never touches the physics or the renderer.

import { TRACKS } from './tracks.js';
import { CAR_MODELS } from './cars.js';

export function fmtTime(t) {
  if (!t || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  const whole = Math.floor(s);
  const ms = Math.floor((s - whole) * 1000);
  return `${m}:${String(whole).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function loadBests() {
  try {
    return JSON.parse(localStorage.getItem('ember-best') || '{}');
  } catch (e) {
    return {};
  }
}

function saveBest(trackId, t) {
  try {
    const bests = loadBests();
    if (!bests[trackId] || t < bests[trackId]) {
      bests[trackId] = t;
      localStorage.setItem('ember-best', JSON.stringify(bests));
    }
  } catch (e) {
    /* storage unavailable; best laps just are not remembered */
  }
}

export function createUI(cb) {
  const $ = (id) => document.getElementById(id);
  const els = {
    menu: $('menu'),
    trackList: $('track-list'),
    carList: $('car-list'),
    startBtn: $('btn-start'),
    demoBtn: $('btn-demo'),
    hud: $('hud'),
    hudLap: $('hud-lap'),
    hudPos: $('hud-pos'),
    hudSpeed: $('hud-speed'),
    hudTime: $('hud-time'),
    hudBest: $('hud-best'),
    hudTrack: $('hud-track'),
    countdown: $('countdown'),
    results: $('results'),
    resultsTitle: $('results-title'),
    resultsRows: document.querySelector('#results-rows tbody'),
    againBtn: $('btn-again'),
    menuBtn: $('btn-menu'),
    pause: $('pause'),
    resumeBtn: $('btn-resume'),
    quitBtn: $('btn-quit'),
    muteBtn: $('btn-mute'),
    toast: $('toast'),
  };
  let trackIdx = 0;
  let carIdx = 0;
  let toastTimer = 0;

  function stars(n) {
    return '★'.repeat(n) + '☆'.repeat(3 - n);
  }

  function buildMenu() {
    const bests = loadBests();
    els.trackList.innerHTML = '';
    TRACKS.forEach((t, i) => {
      const card = document.createElement('button');
      card.className = 'track-card' + (i === trackIdx ? ' selected' : '');
      card.type = 'button';
      const best = bests[t.id] ? fmtTime(bests[t.id]) : '—';
      card.innerHTML =
        `<span class="track-name">${t.name}</span>` +
        `<span class="track-diff">${stars(t.stars)} ${t.difficulty}</span>` +
        `<span class="track-blurb">${t.blurb}</span>` +
        `<span class="track-best">Best lap ${best}</span>`;
      card.addEventListener('click', () => {
        trackIdx = i;
        buildMenu();
        cb.onSelect && cb.onSelect();
      });
      els.trackList.appendChild(card);
    });
    els.carList.innerHTML = '';
    CAR_MODELS.forEach((m, i) => {
      const sw = document.createElement('button');
      sw.className = 'car-swatch' + (i === carIdx ? ' selected' : '');
      sw.type = 'button';
      sw.title = m.name;
      sw.innerHTML =
        `<span class="swatch-chip" style="background:${m.color}"></span>` +
        `<span class="swatch-name">${m.name}</span>` +
        `<span class="swatch-stat">Top ${Math.round(m.top * 0.36)} km/h</span>`;
      sw.addEventListener('click', () => {
        carIdx = i;
        buildMenu();
        cb.onSelect && cb.onSelect();
      });
      els.carList.appendChild(sw);
    });
  }

  els.startBtn.addEventListener('click', () => cb.onStart(trackIdx, carIdx));
  els.demoBtn.addEventListener('click', () => cb.onDemo(trackIdx, carIdx));
  els.againBtn.addEventListener('click', () => cb.onRestart());
  els.menuBtn.addEventListener('click', () => cb.onMenu());
  els.resumeBtn.addEventListener('click', () => cb.onResume());
  els.quitBtn.addEventListener('click', () => cb.onMenu());
  els.muteBtn.addEventListener('click', () => {
    const muted = cb.onMute();
    els.muteBtn.textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
  });

  buildMenu();

  return {
    getSelection() {
      return { trackIdx, carIdx };
    },
    setSelection(t, c) {
      trackIdx = t;
      carIdx = c;
      buildMenu();
    },
    showMenu() {
      buildMenu();
      els.menu.classList.remove('hidden');
      els.results.classList.add('hidden');
      els.pause.classList.add('hidden');
      els.hud.classList.add('hidden');
      els.countdown.classList.add('hidden');
    },
    hideMenu() {
      els.menu.classList.add('hidden');
    },
    showHUD(trackName) {
      els.hud.classList.remove('hidden');
      els.hudTrack.textContent = trackName;
    },
    hideHUD() {
      els.hud.classList.add('hidden');
    },
    /** Refresh the HUD numbers from the live game state. */
    updateHUD(game) {
      const player = game.cars[game.playerIndex];
      if (!player) return;
      els.hudLap.textContent = `Lap ${Math.min(player.lap + 1, game.totalLaps)} / ${game.totalLaps}`;
      const pos = player.position || 1;
      const suf = pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th';
      els.hudPos.innerHTML = `${pos}${suf}<small>POSITION</small>`;
      els.hudSpeed.textContent = `${Math.round(Math.abs(player.speed) * 0.36)} km/h`;
      els.hudTime.innerHTML = `Time <b>${fmtTime(game.time)}</b>`;
      els.hudBest.innerHTML = `Best <b>${player.bestLap ? fmtTime(player.bestLap) : '--:--.---'}</b>`;
    },
    showCountdown(text) {
      els.countdown.textContent = text;
      els.countdown.classList.remove('hidden');
    },
    hideCountdown() {
      els.countdown.classList.add('hidden');
    },
    showPause(show) {
      els.pause.classList.toggle('hidden', !show);
    },
    showResults(standings, playerCar) {
      els.resultsTitle.textContent =
        standings[0] && standings[0].car === playerCar ? 'You win the Ember Circuit!' : 'Race complete';
      els.resultsRows.innerHTML = '';
      standings.forEach((row, i) => {
        const tr = document.createElement('tr');
        if (row.car === playerCar) tr.className = 'you-row';
        const total = row.car.finished ? fmtTime(row.car.finishTime) : fmtTime(row.timeAtEnd);
        tr.innerHTML =
          `<td>${i + 1}</td>` +
          `<td><span class="dot" style="background:${row.car.color}"></span>${row.car.model.name}</td>` +
          `<td>${row.car.lap} / 3</td>` +
          `<td>${row.car.bestLap ? fmtTime(row.car.bestLap) : '—'}</td>` +
          `<td>${total}</td>`;
        els.resultsRows.appendChild(tr);
      });
      els.results.classList.remove('hidden');
    },
    hideResults() {
      els.results.classList.add('hidden');
    },
    toast(msg) {
      els.toast.textContent = msg;
      els.toast.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2600);
    },
    saveBest,
  };
}
