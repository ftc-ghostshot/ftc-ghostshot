# Contributing to FTC GhostShot

GhostShot is an experimental preview for FIRST Tech Challenge robots. It has been tested in simulation only. The most useful thing you can send is **what happened on a real robot**, good or bad. Code comes second.

Please read the [code of conduct](CODE_OF_CONDUCT.md). It is short.

## Ways to help, in order of need

1. **Run the driving test and send a robot test report.** The driving test is in the README. Report your result, good or bad, with the [robot test form](https://github.com/ftc-ghostshot/ftc-ghostshot/issues/new?template=robot-test.yml). Please include: the loop time, the localizer, what you did, what you expected, what happened, and the shots taken and made with GhostShot off and on. Numbers from a real robot are worth more than anything else here.
2. **Say what confused you.** If the README or the page lost you, open an issue or fix the words.
3. **Bugs and tests.** A failing test that shows a wrong answer is the best bug report.
4. **Localizers and other languages.** A note or a tiny adapter that shows how to read x and y from your localizer, or a Kotlin helper.
5. **Code.** Small, focused changes. For anything bigger than a fix, open an issue first so we can agree it fits. Wanted, not built yet (each needs a test and a bench row):
   - a call that takes the position's **capture timestamp** instead of reading the clock (uneven polling of a slower localizer changes the estimate);
   - a **"steady driving" flag** or an acceleration output, so shot code can refuse to fire while braking or turning a corner;
   - a **flight-time table** for `lead()` (the benchmark's `+table` column shows why it matters when driving toward the goal);
   - a more robust speed estimate for uneven position timing, and a check in the OnBot editor.

## Run the tests

```
./gradlew test
```

It works offline after the first fetch of dependencies. If you change the maths in `lead`, also run the benchmark (needs a JDK 11 or newer) and say in your pull request which numbers moved:

```
bench/run.sh
```

The benchmark uses a made-up shooter, ball and odometry. It is not a robot. If your robot disagrees with its numbers, that is a finding, not a bug in your set-up: please report it.

## The rules that keep it simple

- **One core file.** The library is `GhostShot.java`. `GhostFit.java` is optional and separate. New features go into these files unless there is a strong reason for a new one.
- **Java 8, no dependencies.** It must work in OnBot Java and in old Android projects. Nothing to download but the file.
- **No allocation per loop call.** Robot loops run many times a second. Reuse objects.
- **No exception from the loop calls.** Bad input (NaN, infinity, a jump) gives `valid == false` and your input position back. Setup methods may throw `IllegalArgumentException` at init. An exception thrown by a callback you pass in is yours.
- **Standing still must give back your position.** `adjust` with zero velocity returns its input exactly. `lead` does the same when the positions show no motion, apart from sensor noise, which can occasionally fool it. If your change makes that worse, say so.
- **No claim without evidence.** If a change helps, show it in a test or in the benchmark and say which. Do not write "proven" until a robot has done it.

## Pull requests

1. Fork, make a branch, keep the change small.
2. Add or change a test for any behaviour you change.
3. Run `./gradlew test`.
4. Fill in the pull request template.

A maintainer approves every merge. This is a volunteer project, so replies can take a while.

## Privacy

Do not put full names, contact details or photos of minors in issues, pull requests, code, test data or videos.

## Licence

By contributing you agree that your work is released under the MIT licence, the same as the rest of the project.
