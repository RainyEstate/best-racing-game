# best-racing-game

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/RainyEstate/best-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/RainyEstate/best-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Ember Circuit — an original top-down 2D arcade racer: three tracks, six cars, five AI rivals, three laps, all in pure canvas + vanilla JS. No external assets, no network requests; every sound is synthesised with WebAudio.

Three original circuits (Catmull-Rom spline centrelines): Ashloop (easy), Cinder Twist (medium), Ember Ridge (hard). Six cars with distinct top speed, acceleration, grip and steering. Five AI rivals with individual skill and racing lines — they brake for corners, drift the hairpins and rubber-band so the field stays close. Three laps with checkpoint gates (no cutting), lap counter, speed readout, live position, race timer, best lap, minimap, off-track slowdown, wall scrapes with sparks, car-to-car collisions, handbrake drift with smoke and skid marks, 3-2-1-GO countdown, pause, restart and mute. Menus for track and car select, a watch-demo mode, and a results screen with full standings.

## Run it

```sh
node serve.ts
# then open http://localhost:8080 in a desktop browser
```

Drive with arrow keys or WASD, Space to drift, P to pause, R to restart, M to mute. URL params for testing: `?demo=1`, `?track=N`, `?car=N`, `?ff=N` (time scale, max 8).

---

<sub>Entered on [make.fun](https://make.fun/?ref=xvwhjkra&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
