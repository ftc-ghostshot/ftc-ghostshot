package ghostshot;

import java.util.ArrayList;
import java.util.Locale;
import java.util.Random;

/**
 * Stop-and-go: the same HIVE, ball, noise and made-up shooters as {@link BenchHive}, but the robot never drives steadily for long. Public match logs from two robots at two events
 * show the stick is mostly used in short bursts (medians 0.2 to 0.4 s, 81 to 96 percent under 1 s). This bench drives like that and shoots at random moments under
 * {@link BenchHeat#mayFire the firing rule}, off and on, with the same path, readings and scatter. The settings below were written down before the first run and not changed after it.
 *
 * <p>Driving: a burst asks for 60 in/s in a random field direction, for a log-normal time (median 0.3 s, 90 percent under 1 s). Then, half the time, the stick is let go for 0.1 to 0.5 s;
 * otherwise the next burst follows at once in a new random direction. The robot's velocity moves towards what is asked at a fixed acceleration, speeding up and braking alike. The levels
 * 60, 120 and 240 in/s^2 are ASSUMED, not measured: 60 is the first benchmark's, 240 is about 0.6 g, near what a wheel on tiles can grip.
 *
 * <p>Shots: the robot starts at rest; the shot comes 0.5 to 2 s later, on a random spot of the heat map's grid. A path that leaves the walls or touches the HIVE's frame before the shot is drawn again.
 * The code uses its newest loop. {@code parked} is the true state: stopped for at least 0.1 s. There is no other ready check, so nothing else hides a bad moment.
 *
 * <p>Run: {@code bench/bursts.sh}, or {@code bench/bursts.sh --json} for the landing page's line.
 */
public final class BenchBursts {
    static final double[] ACCEL = {60, 120, 240};
    static final int QUOTED = 1, MOMENTS = 20000;                        // the page quotes ACCEL[QUOTED]
    static final double ASK = 60, MEDIAN = 0.3, SIGMA = Math.log(1 / MEDIAN) / 1.2815515655446004, SETTLED = 0.1, DT = 0.001;
    static final int UP = 0, STEADY = 1, SETTLED_ROW = 2, BRAKING = 3, STOPPED = 4, ALL = 5;
    static final String[] SPLIT = {"speeding up", "steady", "  steady 0.1 s or more", "braking", "stopped", "all moments"};
    static final String[] KEY = {"up", "steady", "settled", "braking", "stopped", "all"};

    /** a drive from rest, every millisecond up to the shot: position, velocity, how long the velocity has not changed, and what the speed is doing */
    static final class Path {
        final double[] x, y, vx, vy, same;
        final int[] what;
        final int n;

        Path(Random r, double a, double end) {
            n = (int) Math.round(end / DT) + 1;
            x = new double[n]; y = new double[n]; vx = new double[n]; vy = new double[n]; same = new double[n]; what = new int[n];
            double wx = 0, wy = 0, until = 0;                            // the velocity the stick asks for, and until when
            boolean go = false;
            what[0] = STOPPED;
            for (int k = 1; k < n; k++) {
                final double t = (k - 1) * DT;
                if (t >= until - 1e-9) {
                    go = !go || r.nextBoolean();                         // after a burst: half the time straight into the next one
                    if (go) {
                        final double h = 2 * Math.PI * r.nextDouble();
                        wx = ASK * Math.cos(h); wy = ASK * Math.sin(h);
                        until = t + MEDIAN * Math.exp(SIGMA * r.nextGaussian());
                    } else {
                        wx = 0; wy = 0;
                        until = t + 0.1 + 0.4 * r.nextDouble();
                    }
                }
                final double ex = wx - vx[k - 1], ey = wy - vy[k - 1], e = Math.hypot(ex, ey), before = Math.hypot(vx[k - 1], vy[k - 1]);
                if (e <= a * DT) { vx[k] = wx; vy[k] = wy; } else { vx[k] = vx[k - 1] + ex / e * a * DT; vy[k] = vy[k - 1] + ey / e * a * DT; }
                final double after = Math.hypot(vx[k], vy[k]);
                same[k] = e == 0 ? same[k - 1] + DT : 0;
                what[k] = e == 0 ? (after == 0 ? STOPPED : STEADY) : after > before ? UP : BRAKING;
                x[k] = x[k - 1] + (vx[k - 1] + vx[k]) / 2 * DT;
                y[k] = y[k - 1] + (vy[k - 1] + vy[k]) / 2 * DT;
            }
        }
    }

    static boolean fits(Path p, double sx, double sy) {
        for (int k = 0; k < p.n; k++) {
            final double x = sx + p.x[k], y = sy + p.y[k];
            if (x < BenchHeat.HALF || x > BenchHive.FIELD - BenchHeat.HALF || y < BenchHeat.HALF || y > BenchHive.FIELD - BenchHeat.HALF || !BenchHeat.open(x, y)) {
                return false;
            }
        }
        return true;
    }

    /** MOMENTS shots at one acceleration level: [row of SPLIT][off, on] */
    static BenchHeat.Tally[][] run(BenchHive.Shooter s, double accel, long seed) {
        final Random r = new Random(seed);
        final BenchHeat.Tally[][] all = new BenchHeat.Tally[SPLIT.length][2];
        for (BenchHeat.Tally[] t : all) { t[0] = new BenchHeat.Tally(); t[1] = new BenchHeat.Tally(); }
        for (int n = 0; n < MOMENTS; n++) {
            Path p;
            double sx, sy;
            do {
                p = new Path(r, accel, 0.5 + 1.5 * r.nextDouble());
                do {
                    sx = BenchHeat.X0 + BenchHeat.STEP * r.nextInt(BenchHeat.NX);
                    sy = BenchHeat.Y0 + BenchHeat.STEP * r.nextInt(BenchHeat.NY);
                } while (!BenchHeat.open(sx, sy));
                sx -= p.x[p.n - 1];
                sy -= p.y[p.n - 1];
            } while (!fits(p, sx, sy));
            GhostShot.reset();
            GhostShot.enabled = true;
            GhostShot.flightSeconds = s.flight;
            final double end = (p.n - 1) * DT;
            GhostShot.Shot q = null;
            double rx = 0, ry = 0;
            boolean parked = false;
            for (double t = 0; t <= end; t += Bench.LOOP * (0.75 + 0.5 * r.nextDouble())) {
                final int k = (int) Math.round(t / DT);
                rx = Math.rint((sx + p.x[k] + Bench.POS_NOISE * r.nextGaussian()) / 0.01) * 0.01;
                ry = Math.rint((sy + p.y[k] + Bench.POS_NOISE * r.nextGaussian()) / 0.01) * 0.01;
                q = GhostShot.lead(rx, ry, BenchHive.AX, BenchHive.AY, 1_000_000_000L + Math.round(t * 1e9));
                parked = p.what[k] == STOPPED && p.same[k] >= SETTLED;
            }
            final int k = p.n - 1, w = p.what[k];
            final BenchHeat.Tally[] one = {new BenchHeat.Tally(), new BenchHeat.Tally()};
            BenchHeat.shoot(s, one, rx, ry, q, parked, sx + p.x[k], sy + p.y[k], p.vx[k], p.vy[k], r.nextGaussian(), r.nextGaussian(), r.nextGaussian());
            for (int m = 0; m < 2; m++) {
                all[w][m].add(one[m]);
                all[ALL][m].add(one[m]);
                if (w == STEADY && p.same[k] >= SETTLED) { all[SETTLED_ROW][m].add(one[m]); }
            }
        }
        return all;
    }

    static void table(BenchHive.Shooter s, String name) {
        System.out.println();
        System.out.printf("%s, table %.0f to %.0f in%n", name, s.d[0], s.d[s.d.length - 1]);
        System.out.println("acceleration   at the shot               moments |  off: fired  scored |  on: fired  scored |  makes per 100 moments: off   on");
        for (int a = 0; a < ACCEL.length; a++) {
            final BenchHeat.Tally[][] t = run(s, ACCEL[a], 97 + a);
            for (int w = 0; w < SPLIT.length; w++) {
                System.out.printf("%5.0f in/s^2    %-24s  %6d |  %9s%%  %5s%% |  %8s%%  %5s%% |  %26s  %3s%n", ACCEL[a], SPLIT[w], t[w][0].shots,
                        t[w][0].firedPct(), t[w][0].scoredPct(), t[w][1].firedPct(), t[w][1].scoredPct(), t[w][0].madePct(), t[w][1].madePct());
            }
        }
    }

    public static void main(String[] args) {
        Locale.setDefault(Locale.ROOT);
        final BenchHive.Shooter s1 = BenchHive.buildShooter1();
        BenchHive.cur = s1;
        final BenchHive.Shooter s2 = BenchHive.tuneFixed(new ArrayList<>());
        if (args.length > 0 && args[0].equals("--json")) {
            final StringBuilder o = new StringBuilder(String.format("{\"ask\":%.0f,\"quoted\":\"%.0f\",\"levels\":{", ASK, ACCEL[QUOTED]));
            for (int a = 0; a < ACCEL.length; a++) {
                final BenchHeat.Tally[][] t = run(s2, ACCEL[a], 97 + a);
                o.append(String.format("%s%n\"%.0f\":{", a == 0 ? "" : ",", ACCEL[a]));
                for (int w = 0; w < KEY.length; w++) {
                    o.append(String.format("%s%n\"%s\":{\"moments\":%d,\"off\":{\"fired\":%d,\"made\":%d},\"on\":{\"fired\":%d,\"made\":%d}}", w == 0 ? "" : ",", KEY[w], t[w][0].shots, t[w][0].fired, t[w][0].made, t[w][1].fired, t[w][1].made));
                }
                o.append("}");
            }
            System.out.println(o.append("}}"));
            return;
        }
        System.out.printf("Stop-and-go: %d random moments per acceleration level, bursts asking for %.0f in/s (median %.1f s, 90%% under 1 s), the same firing rule, MADE-UP shooters. Simulated, not a robot.%n", MOMENTS, ASK, MEDIAN);
        System.out.println("The acceleration levels are assumed, not measured. fired = share of the moments the rule lets through; scored = share of the fired shots that clear the opening.");
        table(s2, "one wheel speed, only the hood follows the distance (the page's shooter)");
        table(s1, "wheel speed and hood both follow the distance");
    }
}
