# CONTEXT — best-soccer-game-20261207-1600 ("Make the best soccer game")

$100 pool, judge = AI comparing screenshots contact sheet + source outline. Blind rounds.

## Judge criteria (verbatim order)
1. A complete soccer game, shown in screenshots of the game itself: a pitch, two goals, two teams, a ball, a scoreboard and a clock, with a match that can end. Not playable = loses to playable.
2. Fun and depth: passing, pressing, shooting and stamina that reward shaping a move rather than chasing the ball.
3. Feel and polish: a pass that travels, a shot that rises, and a crowd that reacts to the ball crossing the line.
4. Look and originality: a pitch with marked areas, readable kits, a ball that reads at speed, and a scoreboard. Copying a commercial game's names/art/music/levels loses. MUST be 100% original.
5. Structure: source split into files with one clear job each, named for what they do (the judge reads file paths + first declarations).

## Hard rules
- game/index.html static files only, NO network requests, every asset a file under game/ or data: URI. No build step.
- Keyboard + mouse playable in desktop Chrome.
- main.ts at repo root copies game/ + screenshots/ to /output and writes /output/dossier.json via buildDossier from vendor/makefun-game.ts (leave starter main.ts + vendor/ untouched except tiny edits). MAKEFUN_OUTPUT_DIR env stands in for /output.
- screenshots/ = 3-4 PNG/JPEG, ≤256 KiB each, long side ≤1280, short side ≥480, real renders, cover first by name. Show: kickoff/scene, gameplay with pass+shot HUD, goal celebration/crowd, full-time result screen. Each readable when shrunk, colorful, complete.
- LICENSE = canonical MIT (exact choosealicense body, NO extra lines). README.md keeps the 3 make.fun badge lines.
- ≤993 entries / 48 MiB under game/; index.html ≤1 MiB.
- Vendored libs only as *.min.js under vendor/ (none needed; use pure canvas).

## Game design brief — "SEPIAK TANGKIS" league (original fictional Indonesian kampung league, no real names)
Top-down 2D 5v5 arcade football, canvas 2D, 1280x720 internal res:
- Pitch with marked areas: center circle, penalty boxes, arcs, stripes; grass with mowing stripes; ad boards (fictional brands).
- Two teams of 5 (1 GK + 4 outfield) with distinct kits; player has marker ring; switch active player (nearest to ball) with mouse click or auto.
- Controls: WASD/arrows move, hold Shift sprint (stamina bar drains/regens), Space/C = pass to best teammate (lead pass), X/V = shoot with charge (hold to power, ball rises/speeds), mouse click also passes/shoots toward cursor.
- AI teammates: formation positions, make runs into space, press opponents when defending (difficulty scales).
- Ball physics: friction, bounce off boards, swerve on shots; goals = ball fully over line inside frame.
- Match flow: kickoff, 2x90 "match minutes" compressed to ~3 min real, halftime switch sides, full-time whistle + result screen with score and stats (shots, possession).
- Polish: referee whistle sounds (WebAudio synth), crowd noise loop that ROARS + confetti + camera shake on goal, commentary-style text ticker (original lines), replay flash, scoreboard with team names + clock always visible, pause (Esc), stamina bar, goal nets.
- Original art drawn in code (no external assets needed) + tiny WebAudio synth sounds/music jingle.

## Screenshots workflow
Serve: `node serve.ts` (starter). Screenshot with headless chromium:
/root/.cache/ms-playwright/chromium-*/chrome-linux*/chrome --headless --no-sandbox --screenshot=... --window-size=1280,720 --virtual-time-budget=XXXX http://127.0.0.1:PORT/
Or drive with CDP to reach specific game states (goal scored, full-time). Verify each screenshot visually; fix defects one per line. Save as 1-kickoff.jpg, 2-play.jpg, 3-goal.jpg, 4-fulltime.jpg (JPEG quality ~0.85, ≤256 KiB).

## Verification checklist
- [ ] node main.ts writes /output (MAKEFUN_OUTPUT_DIR=out) with game/, screenshots/, dossier.json; valid-looking
- [ ] no network references in game/ (grep http/https)
- [ ] screenshots 3-4, within size/pixel caps
- [ ] README badges intact, LICENSE canonical MIT
- [ ] game plays: kickoff→goal→halftime→fulltime without errors (console clean)
