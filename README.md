# Sepak Tangkis League

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/alexbot233/best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/alexbot233/best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

**Sepak Tangkis League** is an original top-down 5v5 arcade soccer game set in a fictional Indonesian kampung league: **RW 04 Merah** vs **RT 07 Biru**.

## How to play

- **Move:** WASD or Arrow keys
- **Sprint:** Hold Shift (drains stamina, regenerates when resting)
- **Pass:** Space / C (passes to the best teammate with a lead pass)
- **Shoot:** Hold X / V to charge power, release to shoot
- **Mouse:** Click a teammate to pass, click upfield to shoot, or click to switch to the nearest player
- **Pause:** P or Esc
- **Start/Restart:** Enter or click

## Match rules

- 5v5 (1 GK + 4 outfielders per team)
- 2 x 45 match minutes (compressed to ~3 real minutes total)
- Halftime switches sides, full-time shows result and stats
- Goals, shots, and possession are tracked on the scoreboard

## Run locally

```bash
node serve.ts
# open http://localhost:8080
```

## Build output

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

This copies `game/` and `screenshots/` into the output directory and writes `dossier.json`.
