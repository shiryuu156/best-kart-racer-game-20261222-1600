# Cinder Circuit — Kart Racer

[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![Rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/shiryuu156/best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![Reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/shiryuu156/best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

Six karts, three laps, one finish line — a complete kart racer that runs in a
desktop browser from static files, no network needed.

- A full circuit with a hairpin, an S-curve, a sweeper and a chicane, plus a
  dirt shortcut that slices the hairpin and two boost pads on the asphalt.
- Items on the track: Turbo boost, Shell, Oil slick and Shield — pick them up
  from the floating boxes, fire them with Space or E.
- Drift with Shift to charge a mini-boost, race a live position (1st–6th), lap
  counter, race timer, best lap and a minimap.
- Five AI rivals with their own pace and item judgement; start last on the grid
  and fight to the front. Synthesised engine and effects sound, no audio files.

## Play

```sh
node serve.ts
# open http://localhost:8080
```

Drive with ↑ ↓ ← → or W A S D, drift with Shift, use an item with Space or E,
reset to the track with R, pause with P, mute with M. Click or press Space to
start; first across the line after 3 laps wins.

## Layout

- `game/` — the playable game as static files (`index.html` + ES modules).
- `main.ts` — the entry program: copies `game/` and `screenshots/` to `/output`
  and writes `/output/dossier.json` with the vendored make.fun library.
- `screenshots/` — 4 real renders of the game's own code (1280×720).
- `shots.json` — the `?shot=` scenes the screenshots were staged from.
- `serve.ts` — a tiny static server for local playtesting.
- `vendor/makefun-game.ts` — the kit's library, unchanged.
