# Maintaining the FTC GhostShot page

For the person who owns the repo. The public page is one file, `docs/index.html` (under 1 MB). It makes no network requests. The file is built from the pieces in `docs-src/` (see below), so edit those, not the built file. The page has two halves: the left explains the idea in three pictures, the right is a 3D scene of a made-up robot with a turret, an adjustable hood and a four-ball hopper shooting at a HIVE, with one GhostShot switch, a speed slider and a direction choice. Under the scene, one map shows how many more shots per 100 GhostShot scores from each spot, for that speed and direction. three.js is bundled into the file.

## How the page gets to https://ftc-ghostshot.github.io/

A second repo, `ftc-ghostshot/ftc-ghostshot.github.io`, holds one workflow and no copy of the page. The workflow takes `index.html`, `og.png` and `favicon.svg` from `docs/` on this repo's `main` and deploys them. It runs once a day; to publish a change now, open that repo's **Actions > deploy page > Run workflow**. GitHub pauses daily runs in a repo with no activity for 60 days; a manual run still works, and the Actions tab has a button to turn the daily run back on.

## Repo settings (once)

1. In `ftc-ghostshot.github.io`: Settings > Pages, source **GitHub Actions**.
2. Leave Pages off in this repo.
3. Settings > Code security: turn on **Private vulnerability reporting** (SECURITY.md depends on it).
4. Settings > General > Features: Issues on. Open one issue from `robot-test.yml` and check the form renders.
5. Settings > Branches: require a pull request and one approval before merging to `main` (the "a maintainer approves every merge" promise).

`docs/.nojekyll` stops GitHub from running Jekyll over the folder. Leave it.

## Build setup (once)

Needs Node 20 or newer. In the repo root: `npm ci` installs the two pinned build tools from `package-lock.json`: `three` 0.180.0 (bundled into the page, MIT) and `esbuild` 0.28.2. They are only used to build; nothing is fetched when the page loads.

## Where things live

| File | What it is |
|---|---|
| `docs-src/template.html` | the page: text, styles, layout |
| `docs-src/facts.json` | version, the code line, the Gradle line, the limit lines, repo URL, the HIVE benchmark rows (`hive.rows`, written by `check/bench.mjs --write`), the scene's opening drive (`scene`: speed, direction, spot, seed) |
| `docs-src/heat.json` | the gain map's data: exactly what the library's `bench/heat.sh --json` prints. Never edit it; `check/bench.mjs --write` refreshes it |
| `docs-src/bursts.json` | what the library's `bench/bursts.sh --json` prints; never edit it, `check/bench.mjs --write` refreshes it |
| `docs-src/story.js` | the ghost-bot story: the shot, the captions, the field map and the shot table drawing |
| `docs-src/heatmap.js` | draws the map as SVG from that data; the build uses it too, so the map is there with JavaScript off |
| `docs-src/snippets.json` | the two code blocks (`init`, `use`), Java and Kotlin (each row says whether it must appear in the README); `use.title`, `use.head`, `use.note` are the step-2 heading and sentence, `need` is the install sentence. This file is the one place to swap the drop-in snippet and its words |
| `docs-src/core.js` | the simulator: ports of `adjust` and `lead` from `GhostShot.java`, and the made-up HIVE world from `bench/ghostshot/BenchHive.java` (HIVE numbers, the fixed-wheel shot table, the two settings off and on, one lookup returning wheel and hood), a drive through any spot in any of four directions (`laneAt`), and the firing rule (`holdWhy`). The 3D scene draws exactly what this produces |
| `docs-src/scene/` | the 3D scene: `robot.js` (chassis, wheels, hopper), `turret.js` (turntable, flywheel, hood, feed), `hive.js` (the HIVE, built from the numbers in `core.js`), `field.js` (floor, walls), `main.js` (lights, camera, balls, trails, orbit), `geo.js` (helpers), `entry.js` |
| `docs-src/ui.js` | the controls, the run loop, copy buttons |
| `docs-src/still-light.webp`, `still-dark.webp` | rendered stills of the scene: the picture shown with JavaScript off, without WebGL, and before the scene loads |

Run `node check/build.mjs` to write `docs/index.html`. `node check/build.mjs --check` fails if the built file is stale.

## The 3D scene

- **The HIVE** (`scene/hive.js`) is built from the numbers in `core.js` (`HIVE`), which are the published ones (game manual section 9.6, Figures 9-7 to 9-11): frame 49.46 x 38.95 in, pivots 43.95 in up, two HIVEs 25.5 in apart, each a bar carrying two CELLS 18.84 in apart, tipped 30 degrees, each CELL a 20 x 14 in pentagon opening (7.61 in to the shoulder) 12.04 in deep, the raised opening 53.5 to 65.6 in above the tiles. Red is on the left, blue on the right. The yellow banner is plain (a honeycomb, no lettering) and the tag clusters are plain markers, not real tags. Nothing is traced from the manual's drawings. `check/sync.mjs` fails if `hive.js` hard-codes one of those numbers.
- **The robot** is an original, generic design modelled in code. `scene/robot.js` has the chassis, mecanum wheels and hopper; `scene/turret.js` has everything that turns: a ring gear and pinion, a flywheel with its belt and motor, a curved hood concentric with the wheel and driven by a rack and pinion, three feed rollers, and the stack of four balls. The hood moves with the looked-up angle and the stack empties as it shoots; a held shot keeps its ball. It fits an 18 in cube. `check/robotshare.cjs` checks that, the pinch between wheel and hood, and that the exit path clears the hopper. It is not a copy of any team's robot. Do not paste CAD or mesh data from any team into this repo.
- **The ghost-bot story.** "How it works" tells one shot, fired twice (`docs-src/story.js`): your bot alone, the ghost bot, the copy, both fire. `Story.make` takes everything from one `Core.createRun()` pass with one shot. The ghost stands at the x, y that pass got back from GhostShot, parked, and fires the release your bot fires with GhostShot on, with the same scatter, drag and gravity. Your bot's ball is the run's own ball. The ghost's ball is worked out in `story.js`, apart from the run, so it can never score. Neither is ever steered: when they land apart, the caption says how far. `ui.js` keeps the clock (`S.step`, `S.p`) and hands the progress `K` to the scene and to the two drawings, so all three show the same moment. The shooter is shooter 2 of `bench/ghostshot/BenchHive.java` (one wheel speed, only the hood follows; table 30 to 50 in).
- **The one bar.** Speed, direction and the GhostShot switch change the scene, both drawings and the gain map, so they sit in one bar above all of them (`.bar`, sticky inside `.demo`, so it leaves with the gain map). Below 980 px it floats at the foot of the screen. The four steps and Play change the scene and the drawings: they are in the bar on a wide screen and under the scene on a phone. A changed setting calls `settle()`: the finished answer at once in every area, no replay. The story plays once on first view, and when asked for.
- **The words on the field map** are placed by `label()` in `story.js`: each takes the nearest place clear of the other words and of every line. The map prints the speed GhostShot measured from noisy positions, so it is a little off the bar's speed and says "measured".
- **The two drawings.** `Story.plan` (field map, to scale) and `Story.table` (shot table) return SVG at the width they are shown, so their text is never scaled down. `check/build.mjs` puts the finished drawings and the four captions in the page for JavaScript off and no WebGL.
- **Aim** is the turret's angle from the robot's front. The ghost faces the way your bot does, so the same number is the same shot on both. The map and both cards print the same words for it ("80° left of front").
- **Why the aim moves** is in the captions (`PUSH` in `story.js`): the ghost stands one push away, so its aim, copied, points one push to the other side of the HIVE, and the motion brings the ball back. `check/story.mjs` measures the direction and the inches for every drive.
- **The first screen.** The top of the page is short so that the bar and all three areas fit a 1224 x 735 window on a fresh load; on a phone the result line stands after the demo for the same reason. The story waits until the whole scene can be seen.
- **The firing rule.** A shot is fired only when the looked-up distance is inside the table AND (GhostShot is off, OR `s.valid`, OR the robot is parked). It is the same rule in the page's code, the scene (`holdWhy` in `core.js`), the benches (`mayFire` in `BenchHeat.java`), the README, its AI prompt and the guide: change all of them or none. A shot that is not allowed is held: never a hit or a miss, the score is hits out of shots fired, the ball stays in the hopper (a flat amber bar, not a dot), the amber banner says why, and a dotted path labelled "if fired" shows where the ball would have gone.
- **The 13 cases.** `check/cases.mjs` holds the rule's cases once. `snippets.mjs` runs them on the page's Java and on every README and guide block that fires; `kotlin.mjs` runs them on the page's Kotlin.
- **Room to drive.** `laneAt` in `core.js` gives a pass four shots, or three, two or one when there is less room. If not even one fits at the picked spot, the pick stays, the preview runs at a dashed square and the text says so. `check/sim.mjs` drives every spot of the map at every speed and direction and fails if the robot leaves the field or touches the HIVE's frame.
- **The gain map.** `bench/heat.sh` puts the robot on a 3 in grid and gives it 50 chances per spot (one shot is exactly 2 per 100), for each speed from 0 to 60 in/s and each direction, off and on, under the firing rule. The map shows On minus Off in makes per 100 chances; a held chance is no make. Teal is more, orange is fewer (any loss, however small), plain is the same, hatched is where GhostShot holds fire at least half the time (over orange or teal too), the outline is where it does not. Every patch of two or more losing spots gets a printed minus number. The headline, the numbers and the "Exact numbers" table are worked out from the data (`heatmap.js`); `check/sync.mjs` recomputes them. Pointing at a spot reads out Off, On and the gain; a tap or the arrow keys pick exactly that map square.
- **Stop-and-go.** `bench/bursts.sh` drives in short bursts at three ASSUMED acceleration levels; the plan was written before the first run. The page's Limits line is filled in from `docs-src/bursts.json` by `check/build.mjs`.
- Every ball is a ball from `Core.createRun`. After the opening's plane the picture lets the ball carry on under the same drag and gravity (into the CELL and to rest in it, or off the rim, the frame and the floor); that part is for show and changes no score. A ball whose centre is within one ball radius of the rim counts as a miss in the score and in the table. A ball that scores gets a solid teal trail and a ring; a ball that misses gets a grey dashed trail and a cross at the plane crossing (or at the top of its arc if it went over), and the score row says which way (left, right, long, short, rim, over). A pass that scores 4 of 4 leaves no cross.
- The camera is a chase camera (`scene/main.js`, `place()` and `fit()`): it tries several sides and heights and takes the one where the robot, the ghost and the raised opening all fit and the robot is largest. When the ghost would hide the robot there, it also tries both sides and wider angles and avoids such views. The search uses the ghost's real place, looks all the way round, and never trades your bot's size for a clear view.
- Trails start where the ball starts and are drawn in world space. Landing markers: a ring for a ball that went in (fades after about a second, because the ball is then resting in the CELL), a cross where it did not.
- With reduced motion the page opens on the finished picture and nothing moves; the four step buttons show each step as a still.
- `node check/sync.mjs` fails if the field size, ball size, launch height or HIVE numbers stop matching `core.js`.
- After any change to `scene/`, `core.js` or the palette, refresh the pictures: `node check/build.mjs`, `node check/stills.cjs` (writes both stills and `docs/og.png`), `node check/build.mjs` again. `stills.cjs` needs Python 3 with Pillow for the WebP files.
- `node check/robotshare.cjs` fails if the robot fills less than 30% of the picture's width on a desktop, 28% elsewhere (25% from 30 in/s up, except in the opening pass) at any moment while it shoots, or if the robot, the raised opening or the ghost leaves the picture. Run it after any camera, card-shape or robot change.
- three.js's MIT notice is kept in the page (`check/build.mjs` writes it above the bundle). Keep it when upgrading three: change the version in `package.json`, run `npm install`, rebuild, run `check/page.cjs`.
- Speed: the scene draws about 50 calls and 100 thousand triangles (run `check/perf.cjs` for today's numbers). On a slow device the page lowers the pixel ratio, then switches to hard-edged shadows (`ui.js`). `node check/perf.cjs` prints the numbers.
- Screenshots: `node check/shoot.cjs` writes into `shots/v5/look/` (set `SHOTS_DIR` for another folder): the four steps, three sizes, light and dark, plus the first screen, several drives, and close-ups of the hood at two angles, the hopper before and after the shot, and the HIVE.

## Change a number once

- **Benchmark numbers** are never typed by hand. Run `node check/bench.mjs --write`: it runs the library's `bench/run.sh` (HIVE table and version into `facts.json`), `bench/heat.sh --json` (into `heat.json`; about a minute and a half) and `bench/bursts.sh --json` (into `bursts.json`). `node check/bench.mjs --readme` puts the tables of the last two into the library's README. Then build. `sync.mjs` reruns everything and compares.
- **Version, the code line, the Gradle line, links:** edit `facts.json`. Links in `template.html` are written out in full (they must work with JavaScript off); `check/sync.mjs` fails if one does not match `repo`, `branch` and `filePath`, or if the Gradle line differs from the README or `build.gradle`.
- **Share card:** `node check/stills.cjs` renders `docs/og.png` from the scene. The `og:` tags in the template hold the page URL as text; change them by hand if the account or repo name changes.

## Checks before every release

Needs Node, a JDK 11 or newer (`JAVA_HOME`), and `playwright-core` with a Chromium (`PLAYWRIGHT_CORE`, and `CHROMIUM_PATH` if Playwright has no browser of its own). `GHOSTSHOT_LIB` points at the library repo (default: the folder above `check/`); `GHOSTSHOT_JAVA_SRC` at its `src/main/java`.

```
node check/build.mjs --check # the page is built from the sources
node check/sim.mjs           # both settings fire the same shots; the drop-in (s.x, s.y give the command s.distance and s.angle give); the page's hit shares next to the benchmark's; the JS port against GhostShot.java (adjust, lead) and against the HIVE benchmark's own Java code (table, aim point, each setting's command, where the ball crosses the opening, distance to the rim)
node check/snippets.mjs      # the Java code blocks compile against GhostShot.java and the use block gets all 13 firing-rule cases right, as do the README's and guide's blocks that fire
node check/kotlin.mjs        # the page's and the README's Kotlin compile (and Double.isFinite(s.distance) is rejected); needs any Gradle distribution already downloaded (its lib/ holds the Kotlin compiler); exits 2 and says SKIP if none is found
node check/sync.mjs          # code lines, Gradle line, version, numbers equal the README and a rerun of bench/run.sh; words on the page must agree with the numbers and the heat map equals a fresh bench/heat.sh --json, byte for byte; the 3D goal equals the simulation's
node check/page.cjs          # three sizes, light and dark: errors, outside requests, first screen, targets, contrast, the map follows the speed and direction, same shots in both settings, held shots never counted, keyboard, copy, clipboard denied, no JavaScript, no WebGL, reduced motion, touch scrolling (about 5 minutes in software WebGL)
node check/words.cjs 350     # visible words on the page (limit 350 for this page), in each state
node check/perf.cjs          # draw calls, triangles, pixel ratio, frame cost
node check/story.mjs         # the ghost stands where the run says; your bot copies what its own table gives from there; its ball is the run's; every number shown is the run's; how far apart the balls land
node check/bar.cjs           # the control bar: all three areas in view at 1224 x 735, floating on a phone, settled answers at once, nothing hidden under it when focused
node check/labels.cjs        # every word on the two drawings there, whole and clear of the others and of the lines: every open square, 25 drives, 3 moments, 3 window sizes (takes minutes; STEP=6 for a quick look)
node check/fold.cjs          # a fresh load at 1224x735, 1280x900, 1440x900 and 393x852: the story never plays where it can't be seen, and after a scroll to the simulator it is whole on screen, cards included; stills at 1, 3, 6, 8, 10 s
node check/look.cjs          # stills of the story at both sizes and themes (shots/v5/), console errors, outside requests, sideways scroll, text size and collisions
node check/states.cjs        # the other endings (held, parked, fast), reduced motion, no WebGL, JavaScript off
node check/robotshare.cjs    # robot size, nothing leaves the picture, and the robot's build
SETS=steps,first,cases,closeups node check/shoot.cjs   # screenshots into shots/v5/look/ to look at
bash check/leaks.sh          # no private strings; set LEAK_EXTRA to a private file of names to add
```

`sync.mjs` is the one that catches the page drifting from the library. Run it after every library commit.

## When the status changes

Change the words only after a real robot has used it. The alpha line under the headline and "Simulated" in the results line and Limits stay until a robot test report with numbers has come in and you have read it. Then say what it showed and how many shots, and still do not say "proven" from one report.

## Replying to people

- Robot test reports first. Thank them, ask for missing numbers, and keep a running list in one issue.
- No reply time is promised anywhere. Keep it that way unless someone will keep the promise.
- Every merge needs your approval. Run `./gradlew test` on the branch yourself.
- Remove anything with full names, contact details or photos of minors, even if it was posted in good faith.

## Releases

Tag a version (`v0.3.0`), write short release notes that say what changed and what is still untested, and keep `version` in `build.gradle` and `facts.json` the same (`sync.mjs` checks).


## Building somewhere else

- `PAGE=/some/file.html node check/build.mjs` builds somewhere else; the browser checks take the same `PAGE`.
