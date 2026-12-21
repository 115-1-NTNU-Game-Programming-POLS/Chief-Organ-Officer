# Chief Organ Officer

Chief Organ Officer is a browser game set inside a single cell. The player controls a motor protein (a molecular machine that carries cargo along microtubules, the cell's transport fibres) or a nucleic acid polymerase, and drives off invading pathogens with cellular components that really exist, such as the lysosome (溶酶體, `macrophage`), the ubiquitin tag (泛素標記, `complement`) and the autophagosome (自噬體, `nets`). The player only moves; the weapons attack automatically and push back large crowds of enemies. Every cell decision (細胞決策, a special upgrade offered at intervals) is a choice about borrowing energy from the future, and the goal is to accumulate as high a kill value (擊殺價值) as possible before the character's ATP, which serves as its health, runs out.

The game is a project of Group 7 for the course "Game Programming" (115-1) at National Taiwan Normal University. It is a redesign of the earlier game Body Inc. (人體股份有限公司). The setting, the character concepts and the verified health-education content were carried over; the art is now generated entirely by code with no image files; and the gameplay changed from exploration and adventure to a roguelike horde survivor, in which every run starts afresh and a different build is assembled from random choices of three cards (similar in spirit to Vampire Survivors and Brotato). The game interface is in Traditional Chinese; the code, comments and documents are in English.

The game is deployed at https://115-1-ntnu-game-programming-pols.github.io/Chief-Organ-Officer/ . A gameplay overview video is at https://youtu.be/77szdmVOr2w .

## Status

The game is a playable prototype with the following content, all of which can be traced in `src/sim/data.ts` and `src/sim/config.ts`.

Movement uses only WASD or the arrow keys. There are 11 base weapons, each acting automatically, in several attack styles (projectiles, orbiting rings, ground zones under the character, a shield ring and the clathrin cage (網格蛋白籠, `clathrin`)), of which at most 5 can be held at once, and 2 costly strong weapons (the inflammasome (發炎體, `cytokine`) and the integrated stress response (整合壓力反應, `cortisol`), obtained through decision cards and not counted against the 5 slots). Each weapon and each of the 7 automatically cast duties (勤務) has upgrade cards assigned to an upgrade track (升級路線), and there are 58 weapon mods (改造) and 21 duty mods, which change the colour and shape of an attack; a weapon takes at most three mods and a duty at most two, and one pair of lysosome mods, ring release (環形釋放, `macrophage.ring`) and twin release (雙向釋放, `macrophage.twin`), excludes each other (the mod clash rule, `MOD_CLASH`). Some combinations of weapons held together trigger hidden synergies that the game does not announce and the biochemistry handbook (生化手冊) only hints at through biological facts.

There are four characters in two families, chosen in two steps (family first, then member): the motor proteins (kinesin 驅動蛋白 `kinesin` and dynein 動力蛋白 `dynein`) and the nucleic acid polymerases (RNA polymerase RNA 聚合酶 `rnap` and DNA polymerase DNA 聚合酶 `dnap`). Each character has advancement branches (轉職), 16 in total, that can be taken during a run. The cell has three regions that affect play (cytoplasm, the perinuclear region and the cortex), landmarks (organelle stations) that appear and give rewards, and microtubule lanes along which a motor protein walks faster in its own direction.

The enemies are 11 ordinary kinds and 3 boss kinds. Each run announces an infection type (感染類型, bacterial infection, viral infection or co-infection) that changes the mix of enemies, and only weapon counters (剋制) with a biological basis exist. Environmental events occur at random: four ordinary ones (nutrient influx, cytoplasmic streaming, an oxidative stress zone and viral attachment) and, after 200 seconds, three major environmental events (大型環境事件) that occupy much of the screen (cytotoxic killing, mitosis and tissue pressure). Experience crystals (經驗結晶) drive a three-card level-up, and after every 5 level-ups a cell decision appears, which offers decision cards, loans (借貸), protein aggregates and rest stops. Difficulty grows without limit with time. The skill tree, opened at any moment with the T key, shows every upgrade direction before and during a run. At level 75 experience flows into the experience bank and is spent in the endgame forge (終局工坊, opened with G) to refine or dismantle weapons, summon bosses, restore ATP or redraw cards.

The first boss, the giant virus (巨型病毒, `virus`), arrives at 10 minutes (600 seconds) and a stronger boss follows every 5 minutes; from the second boss on, the kind is drawn from the giant virus, the prion (普利昂蛋白, `prion`) and the giant rod bacterium (巨型桿菌, `fission`). A run ends with a defeat investigation report (倒下調查報告) and a local best record. Growth points (養成點數) earned in each run buy permanent upgrades (永久強化) on the permanent upgrades screen (能力養成) and masteries (精通) in the skill tree, where each node of the map shows its mastery level without being opened. Sound effects are synthesized procedurally; the background music is a set of public-domain classical recordings that turns from calm to epic four minutes into a run and plays a lullaby on the defeat report, as described in [docs/music.md](docs/music.md). Music and effects have separate volume sliders, in the settings dialog and on the pause screen, and both can be muted. The title screen offers a cloud save dialog and a settings dialog, and it reminds the player when progress has not yet been saved to the cloud. After a run, the score can be uploaded to the global leaderboard (排行榜), which also shows how many runs each player has played; its rules and setup are in [docs/leaderboard.md](docs/leaderboard.md).

## Running, testing, building and deploying

Install Node.js 22.18 or later (the tool scripts run TypeScript files directly), then run the following in the project folder. Commands marked "script" are the `npm run` names defined in `package.json`; the direct command beside each is equivalent and is the form to use when `npm run` misbehaves in a given environment.

| Task | Script | Direct command |
| --- | --- | --- |
| Install dependencies | `npm install` | (same; `.npmrc` sets `legacy-peer-deps=true`) |
| Development server | `npm run dev` | `npx vite` |
| Type check (simulation alone, then everything) | `npm run typecheck` | `npx tsc --noEmit -p tsconfig.core.json` and `npx tsc --noEmit -p .` |
| Tests | `npm run test` | `npx vitest run` |
| Simulation boundary check | `npm run check` | `node tools/check-boundaries.ts` |
| Production build into `dist` | `npm run build` | `npx vite build` |
| Preview the build | `npm run preview` | `npx vite preview` |
| Build size budget | `npm run budget` | `node tools/check-budget.ts` |
| Everything above in sequence | `npm run verify` | the commands above in this order |

On 2026-12-21 the type check passed, 35 test files with 564 tests passed, the boundary check reported 0 violations and the size budget was met (JavaScript 274.1 kB of 285 kB, CSS 9.4 kB of 20 kB, HTML 4.8 kB of 20 kB, all gzipped, and eight MP3 music files of about 20.1 MB within their 20 MiB budget). Two URL parameters help during testing: `?seed=<number>` fixes the random seed of a run and `?infection=bacterial|viral|mixed` forces the infection type; in the development server only, `?debug` also shows a statistics overlay and exposes debug hooks.

The simulation can also be run without rendering, which is how balance is tuned. `node tools/sim/headless.ts [seeds] [maxSeconds]` runs a steering bot over several seeds, and the other scripts in `tools/sim/` (for example `starters.ts`, `characters.ts`, `boss.ts`, `endgame.ts`) measure specific questions; they are listed in [docs/balance.md](docs/balance.md).

Deployment is automatic. The repository's GitHub Pages source is set to GitHub Actions, and every push to the `main` branch runs `.github/workflows/pages.yml`, which repeats the type check, tests, boundary check, build and budget check and, if they pass, publishes `dist`. The workflow can also be started by hand from the Actions tab to redeploy without a new commit. A second workflow, `.github/workflows/ci.yml`, runs the same verification on pull requests and on pushes to `main`.

## Project layout

The simulation in `src/sim/` is deterministic, runs at a fixed 60 ticks per second and must not import the renderer or any browser interface; this is enforced by `tsconfig.core.json` and `tools/check-boundaries.ts`. Rendering and everything else sit around it.

| Path | Contents |
| --- | --- |
| `src/sim/` | Game rules and numbers (`config.ts`, `data.ts`), entities, weapons, bosses, environmental events, saves of permanent progress |
| `src/render/` | Three.js scene, shaders, effects and boss attack markers |
| `src/ui/` | HTML and CSS interface, game text (`text.ts`), bestiary, handbook, skill tree, forge, cloud save logic |
| `src/audio/` | Procedural Web Audio sound effects (`sound.ts`) and the background music player (`music.ts`) |
| `src/net/` | Leaderboard and cloud save protocol (Google Form and Google Sheet), identity and signatures |
| `public/music/` | The eight public-domain music recordings |
| `src/main.ts`, `index.html` | Application entry, game loop and page structure |
| `test/` | Vitest suites |
| `tools/` | `check-boundaries.ts`, `check-budget.ts` and the headless balance simulations in `tools/sim/` |
| `docs/` | Design, balance, fact-check, technical, music and leaderboard documents (below) |
| `.github/workflows/` | `ci.yml` and `pages.yml` |

## Documents

[docs/design.md](docs/design.md) is the game design document. It covers the flow of a run, controls and combat, weapons and duties with the two layers of upgrades (level-ups and cell decisions), loans, examples of decision cards, the scene inside the cell, the characters, growth between runs, and open issues and risks. The sources and limits of the fact lines and names it uses are recorded in [docs/factcheck.md](docs/factcheck.md).

[docs/design-cell.md](docs/design-cell.md) is the original proposal for replacing the player character with a motor protein and moving the whole world inside a cell. It has since been implemented and merged into the design document, and is kept as the record of the proposal and of where the implementation departed from it; the design document and the code are authoritative.

[docs/balance.md](docs/balance.md) records how balance is measured with headless bots, the results and their limits.

[docs/factcheck.md](docs/factcheck.md) records the verification of the health-education and immunology text shown in the game, with the open items. It draws on the predecessor's verification table and covers the sentences added in this game.

[docs/leaderboard.md](docs/leaderboard.md) explains the records and ranking rules of the global leaderboard, the signed nickname and passphrase scheme, the cloud save, the setup steps for the Google Form and Sheet, and the limits.

[docs/tech.md](docs/tech.md) is the technical choices document. It covers the Three.js, TypeScript and Vite stack, the layering of the simulation and the renderer, the lighting and frame budget, the build checks and the GitHub Pages deployment, the benchmark results, and the items still unverified.

[docs/music.md](docs/music.md) records the background music: the source and license of each recording, how the files were edited, the loudness calibration against the sound effects, and how the game chooses what to play.

## License

Copyright (C) 2026 Chief Organ Officer contributors (Group 7, Game Programming 115-1, National Taiwan Normal University).

This program is free software: it can be redistributed and modified under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License or (at the user's option) any later version. It is distributed in the hope that it will be useful, but without any warranty, without even the implied warranty of merchantability or fitness for a particular purpose. The full text is in [LICENSE](LICENSE). The license covers the code, the documents and the in-game text.

The music recordings in `public/music/` are not covered by this license. They are public-domain recordings by other performers, listed with their sources in [docs/music.md](docs/music.md) and credited in the game's settings dialog; Musopen asks that derived works credit it for the recordings it released. The game bundles Three.js, which is under the MIT License; the build writes its notice to `third-party-licenses.md` beside the game.

## Predecessor

The code, design document and health-education fact-check table of the predecessor, Body Inc., are in [body-inc](https://github.com/115-1-NTNU-Game-Programming-POLS/body-inc), and the game can be played online at https://115-1-ntnu-game-programming-pols.github.io/body-inc/ .
