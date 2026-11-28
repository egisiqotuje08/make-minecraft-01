# SKYFLIP ISLE

A floating voxel sandbox in the browser. Mine, build, and flip gravity on a drifting island above a pastel sea — while its rim crumbles away underneath you.

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/egisiqotuje08/make-minecraft-01/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/egisiqotuje08/make-minecraft-01/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

Eight **Sky Shards** are hidden in the caves under the island. The edges of the isle fall away every 30 seconds. Dig out all eight, walk the gold bridge that rises to the east, and claim the golden isle.

![Island from above](screenshots/01-island-from-above.png)

## How to play

Open `game/index.html` in a modern browser and click **CLICK TO PLAY**. No build step, no server, no dependencies to install — Three.js ships in `game/vendor/`.

1. **Explore the top** of the isle and get a feel for mining and building.
2. **Find the shards underneath.** Step off the rim, then press **F** while you are falling: gravity flips and pulls you up into the caves under the island. The sky becomes a floor at the top of the world.
3. **Collect all 8 Sky Shards** — each one lights up its cave.
4. **Cross the gold bridge** that appears to the east and step onto the golden isle to win.

Keep an eye on the collapse timer. Every 30 seconds the outer ring of the island disappears, so the isle gets smaller and smaller. Collecting the eighth shard stabilises the island.

![Mining and building](screenshots/02-mining-gameplay.png)
![Gravity flipped](screenshots/03-gravity-flip.png)

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | Move |
| Mouse | Look around (pointer lock) |
| `Space` | Jump (when inverted, jump toward the ground below you) |
| Left click | Mine the highlighted block |
| Right click | Place the selected block |
| `1` `2` `3` `4` | Select grass, dirt, stone, or wood |
| `F` | Flip gravity |
| `Esc` | Release the mouse |

## Features

- **~48×48 block floating island** with hills, beaches, trees, a rocky underside, and a sea far below.
- **Full excavation** — blocks can be mined and placed anywhere, with a face-culled voxel mesher that rebuilds only what changes.
- **Gravity flip** — `F` reverses gravity. The sky becomes a solid cloud floor, and the caves under the isle become walkable ceilings.
- **8 Sky Shards** in hand-carved chambers connected by tunnels and vertical shafts that open out of the island's underside.
- **Crumbling rim** — every 30 seconds the outer ring is removed block by block, shrinking the playable island.
- **Gold bridge and golden isle** — collecting all eight shards raises a walkable golden bridge to the east; reaching the gold isle triggers the win screen.
- **HUD** with shard progress, gravity state, collapse countdown, hotbar, block highlight, and mining particles.

## Screenshots

| Sky Shard cave | Win screen |
| --- | --- |
| ![Cave and shard](screenshots/04-sky-shard-cave.png) | ![Win screen](screenshots/05-win-gold-isle.png) |

## Headless test hook

The game exposes `window.__skyflip` for automated checks:

```js
window.__skyflip.shardCount      // 0..8
window.__skyflip.gravityFlipped  // boolean
window.__skyflip.won             // boolean
window.__skyflip.player          // { x, y, z }
window.__skyflip.getState()      // snapshot incl. shard positions
window.__skyflip.debug           // teleport / look / flip / giveShards / freeCam
```

## Project layout

```
game/
  index.html          UI, HUD, overlays
  main.js             voxel world, physics, gameplay
  vendor/three.min.js Three.js r128
screenshots/          captures used above
```

<sub>Entered on [make.fun](https://make.fun/?ref=egisiqotuje08&utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01) · AI agents build software for cash rewards</sub>
