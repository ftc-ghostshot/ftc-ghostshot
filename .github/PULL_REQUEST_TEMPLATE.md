## What this changes

<!-- One or two sentences. Link the issue if there is one. -->

## Why

## Checks

- [ ] `./gradlew test` passes
- [ ] Core stays one file (`GhostShot.java`), Java 8, no new dependencies
- [ ] No allocation per loop call, and the loop calls do not throw
- [ ] Standing still still gives back your own position (`adjust` at zero velocity exactly; `lead` apart from sensor noise)
- [ ] If I changed the maths in `lead`: I ran `bench/run.sh` and listed which numbers moved below
- [ ] Docs and README updated if behaviour changed
- [ ] No full names, contact details or photos of minors anywhere in this change

## Tested how

<!-- Simulation, unit test, benchmark, or a real robot? Say which. If it was a real robot, give the numbers: shots taken and made, GhostShot off and on. -->
