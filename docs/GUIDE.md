# FTC GhostShot guide

Back to the [README](../README.md). Version 0.4.0, experimental preview: nothing here has been run on a robot. Every number in this
repository is simulated, with made-up shooters (`bench/run.sh`, `bench/heat.sh`, `bench/bursts.sh`). None is a claim about a robot's accuracy.

## How `lead` works

A ball leaves a moving robot with the robot's own velocity. If it flies for time `t`, it lands (without air drag) where a ball from a **parked** ghost bot
(an imagined robot standing at `launcher + velocity * t`) would land. `lead(x, y, goalX, goalY)` returns that parked position, using a velocity it estimates itself. The shift is up to
estimated velocity x `flightSeconds`: the estimate can shrink it or refuse it (below).

* **Estimate.** Every call is a sample (time from `System.nanoTime()`, position). Positions that repeat are not counted again. A straight line is fitted to the
  different positions of the last 0.06 s, or of as many seconds as it takes to find four (never further back than 0.3 s); with fewer than three different positions
  there is no lead. The slope is the velocity, the scatter around the line is the noise. A speed that is not clearly above its own standard error counts as parked.
  The lead is also faded in over a shift of 0.4 to 1.2 percent of the goal distance and is zero below that, so the same pose and speed can give a lead at 30 in from the
  goal and none at 150 in. A slower localizer is **not** equivalent to a faster one: the window grows to hold enough positions, so the lead trails more while accelerating,
  and the result depends on when you call relative to when the position was captured (a 30 ms localizer polled at uneven times reported 39 to 42 in/s for a true 40).
  Capture timestamps would fix that; there is no timed call yet (see CONTRIBUTING). A pose that is A seconds old moves the whole shot by speed x A (40 ms at 40 in/s is 1.6 in).
  A localizer that stops updating for 0.3 s while you drive misses by about 33 in at 40 in/s whether GhostShot is on or off: it sees a stopped robot and leads nothing.
* **Steady driving only.** The line has no model of speeding up, braking or turning corners, and `valid` does not tell you when that hurts. In the simulation (`bench/bursts.sh`, table in the README) 86 to 92 percent of the fired shots went in once the
  speed had been steady for 0.1 s, but only 78 while speeding up at an assumed 120 in/s² and 38 at 240. Add your own check that the robot is not speeding up, braking or turning, and hold fire until it has settled. After a stop 0.1 s was enough there
  (longer if your position updates slower than every 20 ms). After a smooth reversal the lead can point the old way for a few loops.
* **Stops.** If the position has not changed for clearly longer than the localizer's usual update interval (1.6 intervals), the robot is taken to be
  stopped and there is no lead. A localizer that stalls for that long while the robot is really driving looks the same.
* **Jumps.** A position that implies more than 3 goal-distances per second restarts the history. A smaller jump (a vision correction, a collision) is not
  told from driving: it makes the fit bad and the noise test usually switches the lead off until the jump has left the window. In 12 simulated corrections (3, 8 and 20 in, four directions)
  the lead was off for 2 to 3 loops (40 to 60 ms) and never over-led. Do not fire in those loops, or call `reset()` when your localizer flags a correction.
* **Refusals.** The shifted position is refused (`valid == false`, input returned) if it is at or past the goal (the direction to the goal turns by 90
  degrees or more), closer than 10 percent of the real distance, or not finite.
* **Static state.** The history, `enabled`, `flightSeconds` and the result object are static: one position source, one loop thread, use the result at
  once. Two callers would share one history. Set `reset()`, `enabled` and `flightSeconds` in `init`: they survive from one OpMode to the next, and
  `reset()` does not restore `enabled` or `flightSeconds`.
* **Gaps.** A silence of more than 0.25 s between calls starts over (exactly 0.25 s does not). An OpMode change is not detected: call `reset()` in `init`.
* **Feeding the result back.** If the input is exactly the shifted position returned last time, it is returned unchanged with `valid == false` and not
  stored. Read `x` and `y` fresh each loop.

## Using the result: default and shortcut

The default is one new line with its own name, and the shot code (lookup **and** aim) reads from it. The drive code keeps the real `x` and `y`:

```java
GhostShot.Shot ghost = GhostShot.lead(x, y, goalX, goalY);   // the one new line
double lookupDistance = ghost.distance;                      // shot code: lookup
double aimAngle = ghost.angle;                               // shot code: aim from the same shifted position
boolean canShoot = lookupDistance >= TABLE_MIN && lookupDistance <= TABLE_MAX   // your nearest and farthest tuned distance; false for NaN
    && (!GhostShot.enabled || ghost.valid || parked);        // really led, or no lead needed; parked comes from your drive code
if (canShoot) {                                              // send nothing to the hardware otherwise
    shooter.setTarget(speedFor(lookupDistance));
    hood.set(hoodFor(lookupDistance));
    turret.aimFieldAngle(aimAngle);
}
if (canShoot && readyToShoot) feeder.fire();                 // readyToShoot: your own checks
```

Replacing only the lookup leaves the aim pointing at the real position; replacing the variables everyone shares moves the drive code's position as well. The shortcut
`{ GhostShot.Shot ghost = GhostShot.lead(x, y, goalX, goalY); x = ghost.x; y = ghost.y; }` is only for `x` and `y` that are used for nothing but the shot and are read fresh every loop
(`QuickstartTest` shows both behaviours). `valid == false` with a finite `ghost.distance` is the unshifted shot: right when the robot is parked or GhostShot is off, wrong while it moves. A non-finite `ghost.distance` is bad input (position or goal): do not look up, aim or fire. `canShoot` is false then.

**Use the spot for the lookup and the aim, not one of them.** `ghost.x, ghost.y` replace the real `x, y` in the shot code that looks up the wheel speed and hood angle and in the code that aims
(`ghost.distance` and `ghost.angle` are the same two numbers, worked out from `ghost.x, ghost.y`). GhostShot sends nothing to a turret, hood or wheel; your code does that, from the spot. In the HIVE benchmark
(`bench/run.sh`, last table in the README) driving 40 in/s across the field scores 0 percent with your code on the real `x, y` and 98 percent with it on `ghost.x, ghost.y`
(one nominal launch speed, only the hood follows the distance), or 100 percent if the wheel is assumed to keep up. Those numbers come from made-up shooters in simulation, not a robot.

## Only fire when the spot is in your table and the shot is led

The spot is up to `speed x flight time` away from the robot: with a 0.7 s flight, 14 in at 20 in/s and 28 in at 40. Your table was measured over some range of distances, and the spot can be closer or farther than all of them.
Then the lookup returns a row that belongs to another shot. In the HIVE benchmark (`bench/heat.sh`, table in the README) 91 to 98 percent of the allowed shots go in at 20 and 30 in/s (one wheel speed); of the skipped ones, 23 to 49 would have,
if fired anyway. For an x/y table the same rule is: `ghost.x, ghost.y` is inside the area you measured.

* **You may have to do something.** Keep driving until the spot is back in the table, slow down (the spot moves back towards the robot), or stop. Straight at the goal or straight away from it uses up the table fastest.
* **A wider table lets you shoot from more of the field.** Tune the nearest and the farthest shot you can make parked, and put both in the table.
* **Moving but not led means hold.** `lead` returns your real position with `valid == false` when the spot would land at or past the goal, in the first loops, when the position is stuck, and when a slow drive looks like position noise. That
  position can be inside the table although the shot is not led.
* **`parked` comes from your drive code**, for example: the measured wheel or odometry speed has been near zero for 0.1 s and the last position is fresh. Do not use zero stick (the robot may still be rolling), and do not use
  `GhostShot.velocityX, velocityY`: they are also zero with no history, and keep their last value after you switch GhostShot off. (An earlier version of this guide did that; it was wrong in both cases.)
* **`!GhostShot.enabled` is there for your off switch.** Off, you shoot from the real position, as before; the range check still applies.

## Give it an exact velocity instead

If your localizer gives a trustworthy velocity (field frame, same unit per second), the instance API takes it and also a flight-time table:

```java
GhostShot ss = new GhostShot(0.50)                         // flight time in seconds (init, once)
        .maxSpeed(100);                                    // optional: a physical limit in YOUR unit per second (in/s here); default: none
// every loop:
GhostShot.Shot a = ss.adjust(x, y, vx, vy, goalX, goalY); // x,y = launcher position, v = FIELD frame
double d = a.valid ? a.distance : Math.hypot(goalX - x, goalY - y);
turret.aimFieldAngle(a.valid ? a.angle : Math.atan2(goalY - y, goalX - x)); // radians, field frame
```

**x/y table:** `a.x, a.y` is where to look up; `turret.aimFieldAngle(a.angle)`. **Fixed shooter (no turret):** turn the robot so the shooter points at
`a.angle`: heading `= wrap(a.angle - mountAngle)` (subtract the mounting angle, counter-clockwise positive). Do not add a separate lead correction.

```java
GhostShot ss = new GhostShot(0.50);          // as above
ss.releaseDelay(0.08);                 // seconds from "aim/spin command" to ball leaving
ss.launcherOffset(-2.5, 0.0);          // launcher/turret pivot from robot centre: forward, left (robot frame)
GhostShot.Shot a = ss.adjust(x, y, heading, vx, vy, omega, gx, gy); // centre pose, turn rate rad/s
```

With the 8-argument form `x, y` is the robot centre and the returned `a.x, a.y` is the launcher. If you set an offset and use the 6-argument form you get
`valid == false` rather than a quiet wrong answer. Flight time can also be a table (`new GhostShot(distances, seconds)`) or a function
(`new GhostShot(d -> 0.20 + 0.004 * d)`; an exception thrown inside your function is not caught).

`adjust` refuses (valid == false, the unshifted launcher position) on non-finite input, a speed above `maxSpeed` (default: no limit), no convergence,
or a shifted position at or past the goal / closer than a tenth of the real distance / not finite. The default of 12 fixed-point iterations is a default,
not a guarantee: a flight time that changes quickly with distance may not converge (raise it with `iterations`).

**The frame.** Road Runner's `updatePoseEstimate()` returns a robot-frame velocity (the quickstart names it `robotVelRobot`): rotate it to the field before `adjust()`. `lead()` takes no velocity, so there is no velocity frame to get wrong; the position and the goal must still share the same origin, axes and unit. `vx, vy` must be **field-frame** (same axes as `x, y`), in the **same length unit per second**. Robot-frame velocity gives a shot that is right
when you face one way and wrong when you turn. Check once with a printout: drive toward +x with the robot facing sideways; `vx` must be positive. Angular
velocity is radians per second, counter-clockwise positive. Pedro Pathing 3.0.2's `follower.velocity()` returns a `Velocity` with `vx, vy` in the field frame
and `omega` in rad/s.

## How to measure flight time (phone, slow motion)

The landing page and the examples write `FLIGHT_SECONDS` because it has to be your number. The 0.733 s and 0.630 s in the benchmark belong to made-up shooters.

1. Film a normal stand-still shot from the side in 240 fps slow motion, camera still, whole flight in frame.
2. Step frame by frame: the frame where the ball leaves the launcher, the frame where it reaches the target.
3. Seconds = (end frame - start frame) / 240. Do five shots, average. Do it at two or three distances.
4. Use that number for `GhostShot.flightSeconds`. Air drag makes the effective lead time a little shorter than the flight time. If it changes a lot with
   distance, one constant for `lead` is a weak point; the instance API takes a table.
5. No camera? `GhostShot.flightTime(distance, launchAngleRad, heightGain, gravity)` gives a no-drag first guess `t = sqrt(2 * (d * tan(angle) - h) / g)`:
   the time at which a drag-free ball launched at that angle passes the point (d, h). It may still be rising there, and it ignores drag, so expect it to be
   off by 10 percent or more. Use `G_INCHES` or `G_METERS`.

## Release delay

The one-line `lead` has no release-delay setting; it leads by the flight time only. The instance API has `releaseDelay`: the time between the code computing
aim and speed and the ball leaving. Film the robot and its telemetry together in slow motion, or log the time of the "shoot" command and the frame where the
ball leaves. If the turret, hood and wheel keep tracking right up to release, the delay that matters is only your servo and loop lag.

## Troubleshooting (driving test, on carpet, before trusting anything)

1. Stand still, shoot 10 balls at a fixed spot: your baseline.
2. Strafe left at a steady 20 in/s across the line of fire and shoot as you pass; then right. Record where each shot lands with
   `GhostShot.enabled` false and then true, and compare with the baseline.
3. Misses on **opposite** sides mean the net lead is too small or too large on one of the two directions: that
   alone cannot say whether the cause is flight time, release delay, scale, or a sign. Try `flightSeconds` first (it is the only knob of `lead`). Misses on
   the **same** side suggest a frame or sign problem. Release delay cannot be read from either pattern (a 0.1 s delay at +20 and -20 in/s gives misses on opposite sides, same as
   a wrong flight time): measure it separately, see the delay section, and use the instance API with `releaseDelay`.
4. Repeat toward the target, then away, then at 30 and 40 in/s. Moving away needs the shot table to cover the longer virtual distance.
5. Only then try turning while driving.

Rule of thumb (an approximation for a calibrated table): landing error ~ robot speed x error in the lead time. At 40 in/s a lead time that is 0.05 s too long
or too short puts the ball about 2 in off. The same goes for a release delay: 0.1 s at 40 in/s is 4 in.

## Turning while shooting: turret lag

A turret that trails its command by `lag` seconds points `omega x lag` too far in the direction of spin while the chassis turns. If your aim command has a
turn-rate feed-forward term, set it to `-57.3 x lag` degrees per (rad/s) (for 0.1 s: -5.7), with `omega` counter-clockwise positive and the turret angle added
to the robot heading. It is a constant-lag model. Measure the lag: with tracking on, spin the robot in place at about 2 rad/s (read `omega` from your
localizer) with a laser or a visible stick on the turret aimed at a floor mark, film from above at 240 fps. If the laser is `e` degrees ahead of the mark in
the spin direction, the value is `-e / omega`. Check the sign: after setting it, the laser should sit on the mark.

## Optional: GhostFit, for shots outside the measured table

A point table has no data outside the area you measured, and a moving robot's shifted position often lands outside it. `GhostFit` fits wheel speed and hood as
low-order polynomials of distance to the target, clamps to your limits, and says `valid == false` beyond a margin from the measured distances, or if a
setpoint would not be finite (wheel and hood are then NaN: do not use them).

```java
GhostFit fit = new GhostFit(dist, wheel, hood, 1, 2).limits(0, 2000, 0.52, 0.67).margin(20);
GhostShot.Shot shot = GhostShot.lead(x, y, goalX, goalY);
GhostFit.Result r = fit.lookup(shot.distance);          // distance from GhostShot
if (r.valid) { setWheel(r.wheel); setHood(r.hood); } else { /* your table */ }
```

Check `wheelResiduals()` and `wheelLeaveOneOut()` first: the fit is only as good as your points. Use it where the table has no point nearby; at your own
measured points the table is better, because a fit is off by a few percent there. Wheel and hood are fitted independently against distance, so very different
wheel/hood mixes at one distance are averaged. No gain from it is claimed here: it has not been benchmarked or run on a robot.

## Limits

* The idea is exact only without air drag, for a constant velocity during the flight, on a flat field.
* It does not fix your shot table. A shifted position outside the area you measured asks for a shot the table never saw; many lookups clamp to the nearest row
  and under-power it. Check that the spot stays inside your measured area, or hold the shot (see "Only fire when the spot is in your table and the shot is led").
* It does not make a slow flywheel faster, and it does not decide when to fire.
* A turret that lags behind a fast-turning command misses regardless of this library.
* Velocity from odometry is noisy and lags; the one-line API fits positions itself, the instance API wants the filtered value your localizer gives.
* Slip, collisions and slowly blended vision corrections look like driving to a position-only estimate and cannot be detected by it.

## Behaviour guarantees (instance API)

* `adjust` does not allocate (a flight-time function you supply may) and returns the same `Shot` object each call (copy fields if you keep them). It is not thread-safe.
* Zero velocity (and zero offset) returns the input position exactly.
* NaN or infinite input, a speed above `maxSpeed`, flight time outside 0 to 5 s, no convergence, or a refused shifted position returns `valid == false` and the
  **unshifted** launcher position. One exception: if computing the launcher position itself overflows (absurd offsets near `Double.MAX_VALUE`), the input centre is returned.
* Constructors and setters throw `IllegalArgumentException` for bad settings (non-finite table distances and tolerance included). Call them at init. An exception
  thrown by a flight-time function you supply is not caught.

## Build and test

```
./gradlew test            # JUnit 5; works offline after the first fetch of dependencies
bench/run.sh              # the benchmarks the README quotes
bench/heat.sh             # the HIVE, spot by spot, under the firing rule (--json prints the landing page's map)
bench/bursts.sh           # short bursts instead of steady driving, under the same rule
```

MIT license: see `LICENSE`.
