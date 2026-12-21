# Zephyr Patrol

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/endg9/zephyr-patrol/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/endg9/zephyr-patrol/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

An entry in the [make.fun best flight game bounty](https://make.fun/bounty/best-flight-game-20261220-1200).
An original, offline flight game for the desktop browser. You fly the **Petrel S-2**, a
high-wing taildragger, out of a grass-and-apron strip on Nipa, the largest island of the
**Kelapa Reach** — a small archipelago of olive hills, lagoon mouths and coral cays with its own
landmarks, its own runway layout and its own light.

Everything is plain static files under `game/`: no build step, no bundler, no network request at
run time. The only library is three.js 0.169.0, vendored minified under `game/vendor/`.

## Fly it

```bash
node serve.ts          # serves game/ and prints the local URL
```

Open the printed `http://localhost:8080` in desktop Chrome. Or serve `game/` with any static
server — `game/index.html` is the whole entry point.

### Controls

| Input | Action |
| --- | --- |
| `W` / `S` | throttle up / down |
| `A` / `D` | roll left / right (stick) |
| `↑` / `↓` (or mouse) | pitch down / up |
| `Q` / `E` | rudder left / right |
| `G` | gear down / up |
| `F` | flaps in steps |
| `B` | wheel brakes |
| `X` | release cargo |
| `C` | camera: chase / cockpit / orbit |
| `R` | restart the sortie |
| `P` | pause |

## What is in the box

- **A real flight model** (`game/src/flight-model.js`): angle-of-attack lift with a stall, induced
  and parasite drag, propeller thrust falling with airspeed, ground effect, wheel friction and
  braking, and a touchdown that is judged (`smooth`, `firm`, `hard`, `bounced`).
- **An island world** (`terrain.js`, `landscape.js`, `scenery.js`, `sky.js`): analytic terrain with
  islands, a lagoon, a spit and cays; a runway with painted numerals and edge lights, an apron,
  windsock and camp; palms, wrecks, buoys; a sky dome, sun, clouds and haze in one warm style.
- **Three missions** (`missions.js`): a training circuit with a landing back on 27, a six-gate ring
  run through the lagoon and the hills, and a supply drop onto the camp square.
- **A full glass cockpit** (`instruments.js`): airspeed and altitude tapes with a barber-pole,
  attitude indicator, heading compass, next-target pointer, and an engine strip with throttle, RPM,
  fuel, gear, flaps, brakes and low-fuel / overspeed / stall / damage lamps.
- **Scoring and sortie state** (`main.js`): points for gates, drops, smooth landings and staying
  alive; damage, fuel burn and a mission panel that reads out objective, time, altitude and fuel.

## Screenshots

`screenshots/` holds four real renders of the game (1280×720 JPEG): the final approach to runway 27
on the cover, a crate away over the camp, a gate lined up over the lagoon, and the takeoff roll.
`shots.json` records the in-game preset query each one was taken with.

## Handing in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to `/output` and writes
`/output/dossier.json` with the vendored `vendor/makefun-game.ts`:

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Licence

MIT — see `LICENSE`. All art, sound, text and names in the game are the author's own; three.js is
the work of its authors, under its own MIT licence, vendored minified.
