# FTC GhostShot

**Experimental preview, version 0.4.0. Not tested on a robot yet.** Landing page: https://ftc-ghostshot.github.io/

![A simulated robot driving across the field: shots with GhostShot off miss the goal, shots with it on go in. Experimental preview, simulation only.](docs/og.png)

Makes an FTC shooter that already works **standing still** lead its shots **while driving**: one Java file and one library call per loop. Wire both your lookup and your aim to its
result, and replace any lead code you already have. There is no velocity input: GhostShot estimates how the robot moves from the positions your code already has.
Java 8, no dependencies, MIT. A community project, not affiliated with or endorsed by FIRST.

**Already lead your shots?** If your code leads shots in some form (a shoot-on-the-move flag, "target minus velocity times flight time"), switch that off or replace it with this.
Both on doubles the lead (22 in off at 40 in/s in the simulation). **No field position?** Aiming only from a camera, with no field x, y, is not supported yet.

**Shoot on a straight, steady stretch.** Don't fire while speeding up, braking or turning: wait until fresh positions, speed and aim have settled, and skip the shot if they have not
([what short bursts do to it](#stop-and-go-driving)). After a stop, 0.1 s was enough in the simulation; a position that updates slower than every 20 ms needs longer. A pose that is A seconds old moves the
whole shot by speed x A (40 ms at 40 in/s is 1.6 in, simulated). In the simulation a localizer that stops updating for 0.3 s while driving 40 in/s misses by about 33 in, with GhostShot on or off.
**Safety first:** the first time, load no balls, put the robot on blocks or in a clear area, and watch the turret or heading. GhostShot changes only the position your shot code looks up and
aims from; it does **not** decide when to fire. Keep your own ready checks and legal-to-shoot checks (on the real position), and add **the firing rule** (step 3).

## Try it

**1. Copy one file.** Put `src/main/java/ghostshot/GhostShot.java` in your TeamCode folder and keep the MIT notice at its top. *OnBot Java:* paste it into a new
file, change its first line to `package org.firstinspires.ftc.teamcode;`, and drop the `ghostshot.` prefix. (It compiles in an unmodified FTC Gradle project; it has
not been pasted into the OnBot editor or run on a hub.)

**2. Set it up once, in `init`** (the settings are static and survive from one OpMode to the next):

```java
GhostShot.reset();                 // forget old positions
GhostShot.enabled = true;
GhostShot.flightSeconds = FLIGHT_SECONDS;   // yours, measured: seconds from the ball leaving to the ball landing; see docs/GUIDE.md
```

**3. Add one new line** where your code works out the shot, every loop (also when not shooting: it learns the motion from the last few loops). Give it the
position of the part that throws the ball: the turret pivot, or the shooter for a heading lock, never the robot centre. If the robot turns while you shoot, the centre
does not move the way the launcher does: in one simulated case (4 in offset, 2 rad/s) the centre gives a 4.7 in miss, the launcher position 0.3 in. Read it fresh from the
localizer, with the goal it aims at:

```java
GhostShot.Shot ghost = GhostShot.lead(x, y, goalX, goalY);   // the one new line
// in your shot code only, use ghost.x and ghost.y (or ghost.distance and ghost.angle) for BOTH the lookup and the aim
```
```kotlin
val ghost = ghostshot.GhostShot.lead(x, y, goalX, goalY)     // the one new line
val usable = ghost.distance.isFinite()                       // Kotlin: not Double.isFinite(...), which does not compile
```

Keep `x` and `y` for driving and path following: they stay the real position. Call it once per loop, use the result straight away, one position source and one
loop thread (the history is static). Any length unit works if position and goal use the same one.
If they differ nothing warns you: a pose in metres with the goal in inches shifted the spot 0.058 m instead of 0.559 m and still reported valid (checked in simulation).
If your table is in other units than ghost.x, ghost.y, convert at the lookup.

**The firing rule. Shoot only when all three are true:**

1. **The distance you look up is inside your shot table.** While you drive, the spot is somewhere else than the robot, so it can land closer or farther than any distance you tuned. The table has no answer
   there, and many lookups quietly return the nearest row. `TABLE_MIN` and `TABLE_MAX` are the nearest and farthest distance in **your** table.
2. **The shot is really led: `ghost.valid`, or the robot is parked, or GhostShot is off.** When GhostShot cannot lead a shot it returns your real position and `ghost.valid == false`. For a parked robot that is right.
   For a moving one it means an unled shot that misses, and your real distance can still be inside the table. It happens in the first loops, with a stuck position, and when you drive at the goal so fast that the
   spot would land past it.
3. **Your own ready checks pass** (wheel at speed, turret on target, legal to shoot, the button).

`parked` comes from your drive code: true only when the robot has really stopped and the position is fresh. Zero stick is not enough (the robot may still be rolling), and neither is
`GhostShot.velocityX`, `velocityY`: they are also zero when GhostShot has no history, and stale after you switch it off. Everything together, with the spot used for both the lookup and the aim:

```java
GhostShot.Shot ghost = GhostShot.lead(x, y, goalX, goalY);
double d = Math.hypot(goalX - ghost.x, goalY - ghost.y);   // was x, y (ghost.distance is the same number)
boolean canShoot = d >= TABLE_MIN && d <= TABLE_MAX
    && (!GhostShot.enabled || ghost.valid || parked);
if (canShoot) {
    shooter.setTarget(speedFor(d));                        // your own lookup; it must work between the measured distances (a plain map returns null there)
    hood.set(hoodFor(d));
    turret.aimFieldAngle(Math.atan2(goalY - ghost.y, goalX - ghost.x));   // was x, y (ghost.angle is the same number)
}
if (canShoot && readyToShoot) feeder.fire();               // readyToShoot: your own checks
```

`canShoot` is also false for a bad robot position or a bad goal (every comparison with NaN is false), so NaN never reaches a motor or servo. While it is false you have to do something: keep driving until the spot is
back in the table, slow down (the spot moves back towards the robot), or stop. See [the numbers](#where-the-firing-rule-lets-you-shoot).

**Shortcut, only if `x` and `y` are used for nothing but the shot, and are read fresh every loop:** write the result back into them. If drive code, path
following or telemetry reads the same variables, they see the shifted position, so use the default above.

```java
{ GhostShot.Shot ghost = GhostShot.lead(x, y, goalX, goalY); x = ghost.x; y = ghost.y; }
```
```kotlin
ghostshot.GhostShot.lead(x, y, goalX, goalY).let { x = it.x; y = it.y }
```

**4. Compare.** Add a button that flips `GhostShot.enabled`, drive sideways at about 20 in/s both ways and shoot, once off and once on:

```java
if (gamepad1.a && !aWas) GhostShot.enabled = !GhostShot.enabled;   // aWas: a boolean field, the previous button state
aWas = gamepad1.a;
telemetry.addData("GhostShot", GhostShot.enabled ? "ON" : "OFF");
```

## Common shapes (choose one)

**(a) Distance lookup, wheel speed and hood from the distance to the goal.** Both the distance and any aim come from `ghost`:

```java
GhostShot.Shot ghost = GhostShot.lead(x, y, goalX, goalY);   // the one new line
double d = ghost.distance;                                   // was Math.hypot(goalX - x, goalY - y)
double aim = ghost.angle;                                    // was Math.atan2(goalY - y, goalX - x), if you aim from the same x, y
```
If your table is indexed by 3-D range, use `Math.hypot(ghost.distance, heightGap)`: `ghost.distance` is horizontal.

**(b) x/y table with a turret.** The lookup and the aim both use `ghost`. If `turretX` and `turretY` are used only for the shot, the shortcut above is allowed. Check by searching your code for telemetry, drive, path following, zone or legal-to-shoot
checks and other shots: if anything prints or decides from those variables it will see the shifted spot, up to speed x flight time away (a legal-to-shoot check must stay on the real pose):

```java
GhostShot.Shot ghost = GhostShot.lead(turretX, turretY, goal.x, goal.y);     // the one new line
ShotParams p = table.lookup(ghost.x, ghost.y);                               // was table.lookup(turretX, turretY)
turret.aimFieldAngle(ghost.angle);                                           // was Math.atan2(goal.y - turretY, goal.x - turretX)
```
If lookup and aim live in different places, store the one result (for example in a field) and read it in both. Call `lead()` once and store the result. Two calls with different
positions (say pivot for aim, centre for lookup) fight over the history and the lead switches itself off with no message (checked in simulation: no valid result, no lead). If the lookup runs before the aim in your loop it reads last loop's result and costs up to speed x loop time (0.8 in at 40 in/s, 20 ms).

**(c) Heading lock, the robot turns to face the goal (no turret).** The mounting angle is **subtracted**:

```java
GhostShot.Shot ghost = GhostShot.lead(x, y, goalX, goalY);   // the one new line
double heading = wrap(ghost.angle - mountAngle);             // shooter mounted mountAngle counter-clockwise from the chassis forward
```
Example: aim 35 degrees, mount +15 degrees: chassis heading 20 degrees, so the shooter points at 35. If the shooter is well off the robot's centre, pass the shooter's position.

**(d) No field position (camera only).** Not supported yet.

**(e) A solver that takes velocity and predicts the release itself.** Not a fit for this one-line `lead`.

**(f) Code that already leads.** Replace it; do not add to it.

## What it needs, and when it does nothing

* At least **3** different positions in the last 0.3 s (it fits the last 0.06 s, or as long as it takes to find 4, so 4 is preferred). A slower localizer means a longer window and a lead that trails more.
* A silence of **more than 0.25 s** starts over (exactly 0.25 s does not). Call `GhostShot.reset()` in `init`; an OpMode change is not detected.
* A repeated position lasting clearly longer than your localizer's usual update interval (1.6 intervals, at least 20 ms) counts as "not moving". The lead fades in over a shift of 0.4 to 1.2 percent of the goal distance and is zero below that.
* No lead above 3 goal-distances per second (a relocalisation), or when the shifted position would be at or past the goal, under 10 percent of the real distance, or not finite.
* It does not throw and does not allocate. `GhostShot.velocityX` and `velocityY` show the estimate.

## When it will not help

* No shot table, one fixed shooting distance, or no localizer; a table valid only near the points you measured (leading asks for positions outside them).
* Driving fast straight at the goal, or away from it: the spot moves by up to the estimated speed x flight time, straight closer or farther, often out of your table. Hold fire (step 3).
* A ball whose flight time is far from `flightSeconds` or changes a lot with distance: one constant is used (the `+table` column below; the instance API in [docs/GUIDE.md](docs/GUIDE.md) takes a table).
* Poses that are not real motion (wheel slip, a collision, a vision correction) look like driving: skip the call or call `reset()` when your localizer flags one.
* Positions not read when you call it (each call is stamped with `System.nanoTime()`): call right after reading the localizer.
* Hard accelerations and stops: the estimate is a short straight line, so it trails a changing speed and needs a few loops to see a stop.
* A slow feeder, turret or wheel: it moves the aim point, not the hardware.

## Numbers

Everything here is simulated: a **made-up** shooter, table, drag ball and odometry, fixed seeds. `bench/run.sh` (JDK 11 or newer, about a second) runs this benchmark and the four-shot HIVE passes, `bench/heat.sh`
the map of the field, `bench/bursts.sh` stop-and-go driving. They show how the code behaves in that world, not on a robot, and the assumptions are favourable (listed in the output; the two STRESS rows relax two of them). Columns: `off` = the
stand-still table at the reported position; `on` = with the new line; `exact` = GhostShot given the true velocity and the same flight time; `+table` = `exact` with a flight-time table.

```text
FTC GhostShot benchmark: a MADE-UP shooter, table, drag ball and odometry. Not a robot.
[the line listing the made-up shooter's 12-row table is omitted here; bench/run.sh prints it]
table: 12 distances 20..130 in, flight 0.679 s at 70 in (GhostShot.flightSeconds and the exact column use it); opening radius 6.0 in;
noise: speed 1.2%, elevation 0.8 deg, azimuth 1.2 deg per shot; odometry 0.05 in per 20 ms loop (+-25% jitter).
favourable assumptions: fresh readings every loop; release 50 to 85 in from the goal; hood and wheel at the newest command at release (no servo slew);
  the table is exact for this ball; no wheel slip, no camera corrections. Read the last two rows as the same code with two of these relaxed.
200 shots per cell (8 spots x 25), fixed seeds. Hit share, percent:

case                                                                  off     on  exact  +table
parked                                                                 99     99     99      99
20 in/s across                                                          0     98     99      99
20 in/s toward the goal                                                 1     97     97      98
20 in/s away from the goal                                              0     95     98      99
40 in/s across                                                          0     94     95      96
40 in/s toward the goal                                                 0     33     32      96
40 in/s away from the goal                                              0     88     90      97
60 in/s across                                                          0     91     94      98
60 in/s toward the goal                                                 0     11     11      35
60 in/s away from the goal                                              0     69     72      89
accelerating 60 in/s^2 to 40 in/s, across                               0     88     96      98
40 in/s, brake 150 in/s^2, shoot 0 ms after the stop                   99     89     99      99
40 in/s, brake 150 in/s^2, shoot 50 ms after the stop                  99     99     99      99
40 in/s, brake 150 in/s^2, shoot 100 ms after the stop                 97     97     97      97
40 in/s, brake 150 in/s^2, shoot 200 ms after the stop                 97     97     97      97
STRESS 20 in/s across, odometry noise 0.50 in                           0      1     97      98
STRESS 40 in/s, brake, shoot 50 ms after stop, commands 80 ms old     100     48     81      80
```

Parked, nothing changes; across and away, `on` is close to `exact`. Toward the goal at 40 and 60 in/s `on` and `exact` are poor and `+table` is much better (one flight time
cannot follow one that runs from 0.44 s at 30 in to 0.74 s at 90 in). Right at the stop `on` is below `off`. STRESS 1 (0.5 in noise, ten times the default) loses nearly all of the gain;
STRESS 2 (commands 80 ms old, shot 50 ms after the stop) leaves `on` far below `off`. Treat the other rows as the best case.

### A HIVE scenario: what GhostShot gives back

`bench/run.sh` also runs a second scenario: the same code against a HIVE built from the published BIOBUZZ dimensions (game manual section 9, Figures 9-9 to 9-11), a raised CELL
opening 20 x 14 in, tipped 30 degrees, 53.5 to 65.6 in above the tiles. GhostShot does one thing here: it swaps your real `x, y` for the spot an imagined parked robot, the ghost bot, would shoot from,
`ghost.x, ghost.y`. Your own lookup and aim then run from that spot, unchanged. GhostShot sends nothing to a turret, hood or wheel. The two settings fire the same shots:
`off` runs your shot code on the real `x, y`, `on` runs it on `ghost.x, ghost.y`. The bench runs `on` exactly that way, from `ghost.x` and `ghost.y`, and checks that this gives the same
distance and angle as `ghost.distance` and `ghost.angle` (the last line of the output).

The shooters are **made up**, with a shot table tuned only on parked shots (the steps are in the header of `bench/ghostshot/BenchHive.java`). Shooter 1 changes both wheel speed and hood
angle with distance, instantly: the wheel is assumed to keep up. Shooter 2 was added because a real flywheel may not change speed quickly while driving: it launches every ball at one nominal speed
(a ball speed, not a measured wheel rpm) and only the hood follows the distance. That is an assumption of the bench, not a claim about how teams build their shooters. Its rule was fixed before any moving row was run: hood travel 45 to 80 degrees, keep a table distance only if 200 noisy parked shots score at least
95 percent, take the longest run of neighbouring distances, and call it good enough if that run is at least 20 in long. It is: 30 to 50 in, so the page uses shooter 2.
A ball whose centre is within one ball radius of the opening's rim counts as a miss. Same assumptions and noise as above.

```text
HIVE benchmark: MADE-UP shooters and shot tables aimed at a HIVE built from the published dimensions. Not a robot.
HIVE: frame 49.46 x 38.95 in, pivots 43.95 in up, two HIVEs 25.5 in apart; raised CELL opening 20 x 14 in (7.61 in to the shoulder), 12.04 in deep,
  tipped 30 deg: opening from 53.50 to 65.62 in above the tiles; aim point 6.52 in up its plane (59.1 in above the tiles); ball radius 1.4 in clear of the rim.
GhostShot swaps the real x, y for a simulated parked spot s.x, s.y; your own lookup and aim then run from it. off = your code on x, y. on = your code on s.x, s.y.
noise: speed 1.2%, elevation 0.8 deg, azimuth 1.2 deg per shot; odometry 0.05 in per 20 ms loop (+-25% jitter), as in the first benchmark.
favourable assumptions: fresh readings every loop; hood and wheel follow the newest command at release; the table is exact for this ball;
  no wheel slip; no bounce-outs and no rim bounce-ins; no other balls. A ball whose centre is within one ball radius of the rim counts as a miss.
200 shots per cell (50 passes of 4 shots, one hopper, 0.15 s apart), fixed seeds, the same shots in both settings. Hit share, percent.
fixed-wheel tuning log (parked shots only; each entry is distance (hood angle, parked hit share)):
  ... 36 lines, one per wheel speed from 200 to 270 in/s, left out here; bench/run.sh prints them ...
  chosen: V=216 in/s, distances 30 to 50 in, a run of 20 in

SHOOTER 1: wheel speed and hood both follow the distance (the wheel is assumed to keep up, instantly).
table (distance in: speed in/s, hood deg, flight s): [25: 202, 78.0, 0.61] [30: 204, 76.0, 0.62] [35: 207, 74.0, 0.63] [40: 209, 72.0, 0.63] [45: 212, 70.0, 0.63] [50: 215, 68.0, 0.63] [55: 218, 66.0, 0.63] [60: 222, 64.0, 0.63]
table: 8 distances 25..60 in; flight time 0.61 to 0.63 s across the table, GhostShot.flightSeconds = 0.630 (one constant, the table's flight at 40 in).
HIVE case                         off     on
parked                            100    100
20 in/s across                      0    100
40 in/s across                      0    100
40 in/s toward the HIVE            50     64
40 in/s away from the HIVE          0     91

SHOOTER 2: one fixed wheel speed (216 in/s), only the hood follows the distance; tuned on parked shots, scores from 30 to 50 in.
table (distance in: speed in/s, hood deg, flight s): [30: 216, 79.3, 0.77] [35: 216, 77.3, 0.75] [40: 216, 75.1, 0.73] [45: 216, 72.5, 0.71] [50: 216, 69.2, 0.66]
table: 5 distances 30..50 in; flight time 0.66 to 0.77 s across the table, GhostShot.flightSeconds = 0.733 (one constant, the table's flight at 40 in).
HIVE case                         off     on
parked                             99     99
20 in/s across                      0     99
40 in/s across                      0     98
40 in/s toward the HIVE            17      9
40 in/s away from the HIVE          0     33
parked row of shooter 2 holds up (a run of at least 20 in): the page uses shooter 2.
check: 233952 loops (12067 led); using s.x, s.y in the same lookup and aim gives the same distance and angle as s.distance and s.angle: largest difference 0.0e+00 in, 0.0e+00 rad.
```

Read it as: a robot shooting while driving across the field is far off with `off` (0 percent at 20 and 40 in/s) and on target with `on` (98 to 99 percent with shooter 2, 100 with shooter 1).
Driving toward or away from the HIVE is where the shooters differ. With the wheel assumed to keep up, `on` takes away from 0 to 91 and toward from 50 to 64. With one fixed wheel speed,
`on` takes away from 0 to 33 and toward goes from 17 to 9, worse than off. **This table fires every shot, also the ones no team should fire**: in those two rows most of the spots are outside the shot table.
The next section applies the rule. Do not read any of this as a robot's numbers: both shooters are invented and nothing was run on a robot.

### Where the firing rule lets you shoot

`bench/heat.sh` (about a minute and a half) takes the same HIVE, ball, noise and shooters, puts the robot on every spot of a 3 in grid in front of and beside the HIVE, and drives it steadily four ways at up to 60 in/s, with a
position every 20 ms. Each spot gets 50 chances, and the robot takes one only if the firing rule lets it. The landing page's map is `bench/heat.sh --json`, spot by spot.

**Why these speeds.** Public match logs from two robots at two events show about 27 to 34 in/s forward and 18 to 20 sideways at full stick, with the fastest one percent of the driving at 54 to 61. They do not say how fast those
robots were going when they shot. So 50 and 60 in/s are steady stress tests, not a forecast for your robot. Start testing at about 20.

```text
The rule: fire only when the distance you look up is in your shot table AND (GhostShot is off OR s.valid OR the robot is parked). MADE-UP shooters, steady driving, 50 chances at each spot of a 3 in grid. Simulated, not a robot.
fired = share of the chances the rule lets through; scored = share of the fired shots that clear the opening; a skipped chance is not a miss. off looks up the real x, y; on looks up s.x, s.y.
right, left = across the field; toward, away = up the field to the HIVE's side, and back. The spots cover the field in front of the red HIVE's raised CELL and beside the frame.
makes per 100 chances: a skipped chance is no make (the landing page's map shows this spot by spot). every chance fired = no rule at all.

one wheel speed, only the hood follows the distance (the page's shooter), table 30 to 50 in
speed  driving  |  off: fired  scored |  on: fired  scored  skipped, if fired anyway |  makes per 100 chances: off   on |  every chance fired: off   on
    0  parked   |         44%     99% |        44%     99%                       44% |                          44   44 |                       68   68
   10  right    |         44%     69% |        34%     98%                       37% |                          31   34 |                       43   58
   10  left     |         44%     69% |        38%     97%                       49% |                          30   37 |                       50   67
   10  toward   |         44%     25% |        36%     98%                       36% |                          11   35 |                       20   58
   10  away     |         44%     10% |        33%     95%                       34% |                           4   31 |                       10   54
   20  right    |         44%      0% |        37%     98%                       28% |                           0   36 |                        0   54
   20  left     |         44%      0% |        46%     97%                       49% |                           0   44 |                        6   71
   20  toward   |         44%      2% |        39%     97%                       40% |                           1   38 |                        2   62
   20  away     |         44%      0% |        31%     94%                       31% |                           0   29 |                        1   51
   30  right    |         44%      0% |        31%     97%                       24% |                           0   30 |                        0   47
   30  left     |         44%      0% |        45%     97%                       47% |                           0   44 |                        3   70
   30  toward   |         44%      1% |        35%     96%                       35% |                           0   34 |                        1   56
   30  away     |         44%      0% |        19%     91%                       23% |                           0   18 |                        0   36
   40  right    |         44%      0% |        27%     97%                       19% |                           0   26 |                        0   40
   40  left     |         44%      0% |        43%     96%                       40% |                           0   41 |                        1   64
   40  toward   |         44%      2% |        34%     93%                       32% |                           1   31 |                        2   52
   40  away     |         44%      0% |         8%     83%                       16% |                           0    7 |                        0   22
   50  right    |         44%      0% |        23%     96%                       15% |                           0   22 |                        0   34
   50  left     |         44%      0% |        38%     96%                       30% |                           0   36 |                        0   55
   50  toward   |         44%     10% |        33%     89%                       32% |                           4   29 |                        6   51
   50  away     |         44%      0% |         1%     48%                        8% |                           0    1 |                        0    9
   60  right    |         44%      0% |        18%     94%                       12% |                           0   17 |                        0   27
   60  left     |         44%      0% |        31%     94%                       21% |                           0   29 |                        0   44
   60  toward   |         44%     21% |        31%     85%                       33% |                           9   26 |                        9   49
   60  away     |         44%      0% |         0%     22%                        2% |                           0    0 |                        0    2

wheel speed and hood both follow the distance, table 25 to 60 in
speed  driving  |  off: fired  scored |  on: fired  scored  skipped, if fired anyway |  makes per 100 chances: off   on |  every chance fired: off   on
    0  parked   |         70%     99% |        70%     99%                       66% |                          69   69 |                       89   89
   10  right    |         70%     85% |        53%     99%                       60% |                          60   52 |                       71   81
   10  left     |         70%     85% |        61%     98%                       78% |                          60   60 |                       79   90
   10  toward   |         70%     56% |        56%     98%                       59% |                          39   55 |                       47   81
   10  away     |         70%     27% |        57%     98%                       41% |                          19   57 |                       25   74
   20  right    |         70%      2% |        57%     99%                       44% |                           1   56 |                        2   75
   20  left     |         70%      2% |        75%     98%                       83% |                           1   73 |                        8   94
   20  toward   |         70%     29% |        64%     98%                       67% |                          20   63 |                       22   87
   20  away     |         70%      0% |        63%     98%                       44% |                           0   61 |                        1   78
   30  right    |         70%      0% |        50%     99%                       35% |                           0   50 |                        0   68
   30  left     |         70%      0% |        74%     98%                       76% |                           0   73 |                        2   92
   30  toward   |         70%     23% |        59%     98%                       61% |                          16   57 |                       17   83
   30  away     |         70%      0% |        49%     97%                       40% |                           0   48 |                        0   68
   40  right    |         70%      0% |        44%    100%                       28% |                           0   44 |                        0   60
   40  left     |         70%      0% |        70%     98%                       59% |                           0   69 |                        0   87
   40  toward   |         70%     18% |        54%     97%                       54% |                          13   52 |                       13   77
   40  away     |         70%      0% |        35%     96%                       29% |                           0   34 |                        0   53
   50  right    |         70%      0% |        39%    100%                       21% |                           0   38 |                        0   51
   50  left     |         70%      0% |        63%     98%                       45% |                           0   62 |                        0   79
   50  toward   |         70%     11% |        52%     97%                       44% |                           8   51 |                        8   72
   50  away     |         70%      0% |        22%     95%                       19% |                           0   21 |                        0   36
   60  right    |         70%      0% |        33%     99%                       16% |                           0   32 |                        0   43
   60  left     |         70%      0% |        53%     99%                       33% |                           0   52 |                        0   68
   60  toward   |         70%      5% |        51%     97%                       31% |                           3   50 |                        3   65
   60  away     |         70%      0% |         9%     90%                       12% |                           0    8 |                        0   19
```

What it says:

* **Of the shots the rule allows, at 20 to 40 in/s and one wheel speed, GhostShot scores 91 to 98 percent, and 83 driving away at 40.** The same robot without it scores 0 to 2. When the wheel keeps up it is 97 to 100, against 0 to 29.
  Some allowed shots still miss, and some skipped ones would have gone in (the middle column).
* **The price is where you can shoot from.** Off, the rule allows 44 percent of the chances at every speed, because the real position does not shift; almost all of them miss while driving. On, at 40 in/s, it allows 43 percent driving left,
  27 driving right (the HIVE is left of centre), 34 toward and 8 away; at 60 away, next to none. A wider table gives you more of the field: 25 to 60 in instead of 30 to 50 allows 35 to 70 percent at 40 in/s.
* **At 50 and 60 in/s, across the field, it still holds** (94 to 96 percent of the allowed shots). Toward the HIVE it drops to 89 and 85, and there some shots go in *without* a lead (10 and 21 percent), so at about
  one spot in eight off beats on, by up to 100 makes per 100 chances.
* **At 10 in/s the gain is small and can be a loss.** The speed is close to the simulated position noise, so GhostShot often cannot tell driving from standing, does not lead, and the rule skips the shot. The shots it does fire score 95 to 99 percent,
  but some spots lose up to 90 makes per 100 chances, and the wide-table shooter driving right makes 52 per 100 chances with it and 60 without. If you only creep, stop and shoot.
* **Parked** there is nothing to correct; single shots differ either way because the simulated position is noisy.

These are averages over the grid, not odds in a match: one HIVE position, one release per chance, no other robots, and a "make" is a ball that clears the opening, not match points.

### Stop-and-go driving

Everything above assumes steady driving. In the same match logs 81 to 96 percent of the full-stick bursts were shorter than a second, with medians of 0.2 to 0.4 s. `bench/bursts.sh` drives like that: a burst asks for 60 in/s in a random direction
(median 0.3 s, 90 percent under 1 s), then the driver lets go or picks a new direction. The shot comes at a random moment and the same firing rule decides. The three accelerations are **assumed, not measured**: 60 in/s² is the first
benchmark's, 240 is about 0.6 g, near what a wheel on tiles can grip, and 120 is in between. The plan was written down before the first run and nothing was changed after it.

```text
Stop-and-go: 20000 random moments per acceleration level, bursts asking for 60 in/s (median 0.3 s, 90% under 1 s), the same firing rule, MADE-UP shooters. Simulated, not a robot.
The acceleration levels are assumed, not measured. fired = share of the moments the rule lets through; scored = share of the fired shots that clear the opening.

one wheel speed, only the hood follows the distance (the page's shooter), table 30 to 50 in
acceleration   at the shot               moments |  off: fired  scored |  on: fired  scored |  makes per 100 moments: off   on
   60 in/s^2    speeding up                11742 |         47%     16% |        26%     91% |                           8   23
   60 in/s^2    steady                       529 |         43%      0% |         6%     91% |                           0    5
   60 in/s^2      steady 0.1 s or more       317 |         45%      0% |         4%     86% |                           0    4
   60 in/s^2    braking                     6535 |         46%     23% |        28%     93% |                          11   26
   60 in/s^2    stopped                     1194 |         45%     98% |        22%     97% |                          44   21
   60 in/s^2    all moments                20000 |         47%     23% |        26%     92% |                          11   24
  120 in/s^2    speeding up                 8854 |         47%     13% |        25%     78% |                           6   19
  120 in/s^2    steady                      3483 |         45%      1% |        12%     89% |                           0   10
  120 in/s^2      steady 0.1 s or more      2167 |         45%      0% |        10%     92% |                           0    9
  120 in/s^2    braking                     6092 |         48%     15% |        23%     77% |                           7   18
  120 in/s^2    stopped                     1571 |         47%     98% |        22%     97% |                          46   22
  120 in/s^2    all moments                20000 |         47%     18% |        22%     80% |                           9   18
  240 in/s^2    speeding up                 6268 |         47%     12% |        23%     38% |                           6    9
  240 in/s^2    steady                      6499 |         47%      2% |        12%     84% |                           1   10
  240 in/s^2      steady 0.1 s or more      4750 |         46%      1% |        11%     86% |                           0   10
  240 in/s^2    braking                     4794 |         47%     12% |        21%     43% |                           6    9
  240 in/s^2    stopped                     2439 |         47%     99% |        23%     95% |                          47   22
  240 in/s^2    all moments                20000 |         47%     20% |        19%     57% |                           9   11

wheel speed and hood both follow the distance, table 25 to 60 in
acceleration   at the shot               moments |  off: fired  scored |  on: fired  scored |  makes per 100 moments: off   on
   60 in/s^2    speeding up                11742 |         73%     26% |        46%     95% |                          19   44
   60 in/s^2    steady                       529 |         70%      0% |        21%     97% |                           0   20
   60 in/s^2      steady 0.1 s or more       317 |         70%      0% |        19%     95% |                           0   18
   60 in/s^2    braking                     6535 |         73%     34% |        50%     97% |                          25   49
   60 in/s^2    stopped                     1194 |         70%     99% |        34%     99% |                          70   34
   60 in/s^2    all moments                20000 |         72%     32% |        46%     96% |                          23   44
  120 in/s^2    speeding up                 8854 |         72%     22% |        45%     86% |                          16   39
  120 in/s^2    steady                      3483 |         73%      1% |        28%     95% |                           1   26
  120 in/s^2      steady 0.1 s or more      2167 |         71%      1% |        26%     96% |                           1   25
  120 in/s^2    braking                     6092 |         73%     22% |        46%     90% |                          16   41
  120 in/s^2    stopped                     1571 |         74%     99% |        36%     99% |                          74   36
  120 in/s^2    all moments                20000 |         73%     24% |        42%     89% |                          18   37
  240 in/s^2    speeding up                 6268 |         73%     19% |        43%     56% |                          14   24
  240 in/s^2    steady                      6499 |         73%      1% |        30%     94% |                           1   28
  240 in/s^2      steady 0.1 s or more      4750 |         72%      0% |        28%     96% |                           0   27
  240 in/s^2    braking                     4794 |         73%     19% |        44%     67% |                          14   30
  240 in/s^2    stopped                     2439 |         73%     99% |        35%     97% |                          72   34
  240 in/s^2    all moments                20000 |         73%     23% |        38%     73% |                          17   28
```

* **GhostShot still helps, but far less when the speed changes fast.** At 120 in/s², 80 percent of the shots it fires go in, against 18 without it. At 240 it is 57, and only 38 while speeding up and 43 while braking: the estimate trails the robot.
* **Once the speed has been steady for 0.1 s it is back** at 86 to 92 percent. So add your own check that the robot is not speeding up, braking or turning, and hold fire until it has settled. `ghost.valid` does not tell you this.
* **It fires less often:** 19 to 26 percent of the moments, against 47 without it.
* **During short stops, off makes twice as many** (46 against 22 per 100 moments at 120). The bench calls the robot parked only after 0.1 s of standing still, and until then the rule skips unled shots. A quick, honest `parked` check is worth having.

`GhostShot.flightSeconds` is one constant, but a ball's flight time depends on the shot. Shooter 1's is 0.61 to 0.63 s across its table, so the constant 0.630 is within 0.02 s of it.
Shooter 2's is 0.66 to 0.77 s, so the constant 0.733 is off by up to 0.07 s, which moves the spot about 3 in at 40 in/s.

**Why "toward" is the weak row.** Driving toward the HIVE at 40 in/s, the spot is the speed times the flight constant nearer the goal than the robot: 25 in with shooter 1, 29 in with shooter 2.
For the early shots that puts it 6 to 16 in from the goal, closer than the nearest row of either table (25 in for shooter 1, 30 in for shooter 2), so the lookup returns that nearest row,
which is wrong for a ball released 29 to 41 in away. For the later shots (the fourth with shooter 1, the third and fourth with shooter 2) the spot would be at or past the goal, so `lead` returns your real
position and the shot is no better than off. Under the firing rule none of shooter 2's four shots is fired. Nothing was retuned. The per-shot numbers (`java -cp OUT ghostshot.BenchHive --toward`):

```text
per shot, 40 in/s toward the HIVE, shooter 1 (table 25 to 60 in), 50 passes:
shot  real distance  GhostShot's spot (distance)  spot outside table  off hit%  on hit%
   1           41.4                         16.4                100%       100       98
   2           35.4                         10.6                100%        90       98
   3           29.4                          5.6                 96%        10       58
   4           23.4                         23.4                100%         0        0
per shot, 40 in/s toward the HIVE, shooter 2 (table 30 to 50 in), 50 passes:
shot  real distance  GhostShot's spot (distance)  spot outside table  off hit%  on hit%
   1           41.4                         12.3                100%        20        0
   2           35.4                          6.5                100%        12        0
   3           29.4                         29.4                100%        22       22
   4           23.4                         23.4                100%        14       14
```

## Other ways to install

**Gradle (JitPack).** JitPack uses the tag text as the version, so use **`v0.4.0`**. Add
`maven { url 'https://jitpack.io' }` to `repositories` and `implementation 'com.github.ftc-ghostshot:ftc-ghostshot:v0.4.0'` to `dependencies`; the code line is the same
(`ghostshot.GhostShot.lead(...)`), no copied file. Tested by compiling one FTC project against it; not run on a robot. Build with JDK 17; the JAR is Java 8 bytecode.

**Paste-ready AI prompt.** Paste it with the file that looks up your shot and the file that aims:

```text
I use FTC GhostShot (GhostShot.java, package ghostshot), already in my project. Make my shooter lead its shots while driving with the SMALLEST change that
(1) calls GhostShot.Shot ghost = GhostShot.lead(x, y, goalX, goalY) once per loop, every loop, with x and y read fresh from the localizer, and (2) feeds BOTH the
shot lookup and the aim from that one result (ghost.x and ghost.y, or ghost.distance and ghost.angle), leaving driving untouched. Rules:
1. If I have not pasted the file that looks up the shot and the file that aims the turret or turns the robot, ask for it. Do not guess.
2. Use exactly the position the lookup already uses (the turret's if there is one) and the goal it aims at. No new offsets or unit conversion; never pass a velocity.
3. Never write the result back into x and y if anything else reads them (drive, path following, telemetry, another shot): use new names (s). The in-place form
   { GhostShot.Shot ghost = GhostShot.lead(x, y, gx, gy); x = ghost.x; y = ghost.y; } (Kotlin .let { x = it.x; y = it.y }) is allowed only if x and y are used for nothing but
   the shot and are read fresh every loop; say so when you use it.
4. If lookup and aim are in different methods or files, store the one result (a field) and read it in both. Never call lead() twice per loop.
5. A heading lock uses wrap(ghost.angle - mountAngle): the mounting angle is subtracted.
6. The firing rule: boolean canShoot = d >= TABLE_MIN && d <= TABLE_MAX && (!GhostShot.enabled || ghost.valid || parked); with d the distance from ghost. Do the lookup and the aim
   only when canShoot, and fire only when canShoot AND my existing ready checks pass. TABLE_MIN and TABLE_MAX are the nearest and farthest distance of my table: find them or ask me
   (for an x/y table: ghost.x, ghost.y is inside the measured area). parked must come from my own drive code and mean the robot has really stopped: not zero stick, not GhostShot.velocityX/Y. If I have
   no such check, ask me; do not invent one. ghost.valid == false while the robot moves means the shot is not led: hold fire. Otherwise do not change when the robot fires.
7. Add the import (Java: import ghostshot.GhostShot;) or the full name in Kotlin. For OnBot Java, change GhostShot.java's package line to
   org.firstinspires.ftc.teamcode and do not import it. Remind me to call GhostShot.reset() and set GhostShot.enabled and GhostShot.flightSeconds in init.
8. Show a unified diff and say which shape you used. If there is no shot table, one shooting distance, no localizer, or you are not sure which variables
   drive code shares, stop and ask.
```

## More

* [docs/GUIDE.md](docs/GUIDE.md): how it works, the exact-velocity API, flight time and delay, troubleshooting, the optional `GhostFit`, limits. [CONTRIBUTING.md](CONTRIBUTING.md).
* `./gradlew test` runs the tests (JUnit 5; offline after the first fetch of dependencies). It also compiles every Java snippet in this README and the guide.

## Name and credits

Not related to other projects called GhostShot.
The virtual-target idea ("aim at the goal minus robot velocity times flight time") is standard in FRC and FTC shoot-on-the-move work. Reviewed:
[eeveemara/frc-fire-control](https://github.com/eeveemara/frc-fire-control) (MIT, FRC), [CrocoDocs, "Shooting on the move"](https://crocodocs.crimsoncrocs.org/docs/season-topics/shooting-on-the-move)
(FTC; the distance-table iteration followed here), [crossbotics/ftc-helper-lib](https://github.com/crossbotics/ftc-helper-lib) (FTC; no top-level license file found: check before copying),
the [Apex Robotics 36674 code page](https://theapexrobotics.com/code) (FTC; page read, not the source). This library's addition: the output is a stand-still **position**, so a table
indexed by field x/y works unchanged, and no velocity input is needed. The search for an existing FTC library doing that was short; if one exists, use it.

## License

MIT. The full notice is at the top of each source file, in `LICENSE`, and in the JARs (`META-INF/LICENSE`). Keep it when you copy a file.
