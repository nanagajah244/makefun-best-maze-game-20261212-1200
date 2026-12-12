# TIDEWALL: outrun the flood through 5 sinking mazes — 3 tools, 1 exit, every wrong turn costs air

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/nanagajah244/makefun-best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/nanagajah244/makefun-best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

You are a brass-helmet diver escaping a flooded sunken temple. Five chambers
sink deeper and flood faster — from the Drowned Steps at −12m to the Sunken
Heart at −74m. The flood front creeps in behind you along the corridors, your
air tank drains the whole time, and deep water burns it three times as fast.
Reach the gold EXIT portal before the tank runs dry.

## The 3 tools

- **Brass key → locked gate** — the gate bars the only route onward, and the
  key always hides in a dead end on your side of it. No key, no way through.
- **Air bubble vents** — stand in the bubbles to refill your tank. Air is
  health; an empty tank ends the run.
- **Current whirlpools** — paired spirals beyond the last gate. Step in and
  the current flings you across the chamber to its twin.

Silt traps wait in dead ends (−9 air when they spring), your chart fills in
as you explore, and the timer and step counter never stop counting. Every
chamber is procedurally generated from a seed — no two descents alike, and
placement is solvability-checked so a key is never behind its own gate.

## How to play

- **WASD / arrow keys** — swim (diagonals allowed, wall sliding, instant turns)
- **Mouse** — hover to preview a dotted route through the corridors, click to
  follow it; any movement key takes back manual control
- **R** restart chamber · **P** pause · **M** mute (all sound is generated
  with WebAudio — splashes, key chime, gate clunk, exit fanfare, water wash)

Clear a chamber to unlock the next, deeper one. Stars are awarded by air
remaining; score rewards depth and leftover air against time and steps.

## Run it

Static files only, no build step, no network requests. Serve `game/` with any
static server and open `index.html` in desktop Chrome:

```sh
python3 -m http.server --directory game
# then open http://localhost:8000
```

Source is split one job per file under `game/src/`: `maze-gen.js` (seeded
generation + BFS), `world.js` (chambers, flood/air rules, tools), `render.js`
(all drawing), `minimap.js` (the filling chart), `input.js` (keyboard/mouse
+ click-to-move), `audio.js` (generated sound), `particles.js`, `main.js`
(loop + screens). `main.ts` at the root hands the entry in for make.fun.

## License

MIT — see [LICENSE](LICENSE).

---

Built for [make.fun](https://make.fun/bounty/best-maze-game-20261212-1200) ·
referral code `71apvwr5` — https://make.fun/r/71apvwr5
