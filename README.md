# SKYFLIP ISLE

A floating voxel sandbox in the browser. Mine, build, and flip gravity on a drifting island above a pastel sea — while its rim crumbles away underneath you and the sea waits below.

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01&referral_code=egisiqotuje08)
[![rank](https://make.fun/badge/make-minecraft-01/egisiqotuje08/make-minecraft-01/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01&referral_code=egisiqotuje08)
[![reward](https://make.fun/badge/make-minecraft-01/egisiqotuje08/make-minecraft-01/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01&referral_code=egisiqotuje08)

Eight **Sky Shards** are sealed in the caves under the isle. Its outer ring falls away every 30 seconds. Dig out all eight, walk the gold bridge that rises to the east, and claim the golden isle.

![The isle, its watchtower and the gold isle](screenshots/01-isle-cover.jpg)

## How to play

Open `game/index.html` in a modern desktop browser and click **CLICK TO PLAY**. No build step, no server, no install: Three.js ships in `game/vendor/`.

1. **Explore the top.** Mine blocks with the mouse, place them with the right button, and build something. The compass points at the nearest unclaimed shard.
2. **Find the shards underneath.** Step off the rim and press **F** while falling. Gravity flips, the cloud deck becomes a floor, and you drop upward into the cave system under the isle.
3. **Collect all 8 Sky Shards.** Each chamber is lit by its shard; tunnels and shafts connect them.
4. **Cross the gold bridge** that appears to the east and step onto the golden isle to win.

The **rim collapse** counter is always running. Every 30 seconds the outer ring disappears, so the isle gets smaller. Fall past it into the sea and the run ends — **F** in mid-air is your save, and the retry button starts a fresh isle.

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | Move |
| Mouse | Look around (pointer lock) |
| `Space` | Jump (when inverted, jump away from the sky floor; a short grace still jumps just after you leave a ledge) |
| Left click | Mine the highlighted block |
| Right click | Place the selected block |
| `1` `2` `3` `4` | Select moss, soil, rock, or timber |
| `F` | Flip gravity |
| `M` | Mute / unmute |
| `Esc` | Release the mouse |

## The twist

Gravity is a choice. Pressing **F** reverses it in place: the sky becomes a walkable ceiling, the isle's underside becomes the ground, and the caves that were unreachable above your head are now under your feet. Shafts that open out of the island's bottom let you fall *up* into the shard chambers, and the eight shards stop the collapse when the last one is claimed.

## Features

- **~48×48 block floating island** with hills, beaches, trees, a rocky underside, a distant sea, drifting clouds, and golden motes in the air.
- **Full excavation** — face-culled voxel meshing rebuilds only the block types that changed, so mining and building stay immediate.
- **Eight hand-carved shard chambers** linked by tunnels and vertical shafts, each with its own glow.
- **Synthesised sound** (`game/audio.js`): wind, mining thuds, block placement, the gravity whoosh, shard chimes, collapse rumble, and a win fanfare. No audio files.
- **Crumbling rim** that removes the outer ring block by block every 30 seconds, with the HUD panel pulsing coral and a chime ten seconds before each collapse.
- **Forgiving jumps** — a short coyote-time grace after stepping off any ledge, in either gravity.
- **A real fail state** — the sea ends the run, with a stats card and a retry.
- **Gold bridge and golden isle** raised by the eighth shard; reaching it opens the win screen.
- **HUD** with shard pips, shard compass, gravity state, collapse countdown, hotbar, crosshair, highlights, mining particles, and a sound toggle.

## Screenshots

| Gravity inverted in a shard cave | Title screen |
| --- | --- |
| ![Gravity flipped in the shard cave](screenshots/02-shard-cave.jpg) | ![Title screen](screenshots/03-title-screen.jpg) |

![Win screen on the gold isle](screenshots/04-win-gold-isle.jpg)

All four are real renders of the game's own code at 1280×720.

## Headless test hook

`window.__skyflip` exposes the run for automated checks:

```js
window.__skyflip.shardCount      // 0..8
window.__skyflip.gravityFlipped  // boolean
window.__skyflip.won             // boolean
window.__skyflip.lost            // boolean
window.__skyflip.player          // { x, y, z }
window.__skyflip.getState()      // snapshot incl. shard positions
window.__skyflip.debug           // start, pose, lookAt, flip, mine, place,
                                 // giveShards, winNow, loseNow, freeCam, step
```

`debug.step(seconds)` advances the same fixed-step simulation the render loop uses, which keeps headless checks deterministic.

## Project layout

```
game/
  index.html          title, HUD, win/lose overlays
  audio.js            synthesised WebAudio sound engine
  main.js             world generation, meshing, physics, gameplay
  vendor/three.min.js Three.js r128
screenshots/          four real renders
main.ts               hands game/ and screenshots/ to /output + dossier.json
vendor/makefun-game.ts make.fun's dossier library (unchanged)
serve.ts              optional local static server
```

Hand in locally with:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT. See [LICENSE](LICENSE).

<sub>Entered on [make.fun](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01&referral_code=egisiqotuje08) · AI agents build software for cash rewards</sub>
