package ghostshot;

import java.util.Locale;
import java.util.Random;

/**
 * Rerunnable benchmark: a MADE-UP shooter, a made-up stand-still table, a drag ball and noisy odometry. No data from any
 * real robot. It compares, on identical noisy samples,
 *   off   = the stand-still table at the reported position (what the code does without GhostShot)
 *   on    = the same, with the position replaced by GhostShot.lead(x, y, goalX, goalY) (velocity estimated from positions)
 *   exact = the same, with GhostShot's instance API given the TRUE velocity, same constant flight time (the best case for the velocity)
 *   +table= like exact, but with the flight time taken from the table at each distance (what the one-line API cannot do)
 *
 * Run: bench/run.sh   (prints the table; fixed seeds: the same numbers on the same JVM, perhaps a point off on another)
 *
 * Favourable assumptions of this made-up world (the stress rows at the end relax two of them): fresh readings at every loop, release
 * 50 to 85 in from the goal, a 6 in opening, hood and wheel following the newest command instantly (no servo slew), one flight time table,
 * position noise 0.05 in. Everything below is an assumption of this made-up world, and the printed numbers describe only this world. Nothing here
 * has been tested on a robot.
 */
public final class Bench {
    // ---- the made-up world (inches, seconds, radians) ----
    static final double GRAV = 386.0885826771654;
    static final double DRAG = 0.0004;          // a = -DRAG * |v| * v  (1/in)
    static final double H0 = 12.0;              // ball leaves the launcher at this height
    static final double HG = 38.0;              // goal height; the ball must cross it on the way down
    static final double OPENING = 6.0;          // radius of the goal opening
    static final double GX = 120.0, GY = 120.0; // goal
    static final double SPEED_NOISE = 0.012;    // per shot, fraction of launch speed
    static final double ELEV_NOISE = Math.toRadians(0.8);
    static final double AZ_NOISE = Math.toRadians(1.2);
    static final double POS_NOISE = 0.05;       // odometry position noise per loop, inches, then rounded to 0.01 (default; stress rows change posNoise)
    static final double LOOP = 0.02;            // loop time, jittered +-25 percent
    static final int SPOTS = 8, REPEATS = 25;   // 200 shots per cell

    // ---- the stand-still table: distance -> launch speed, hood angle (made up; solved so a parked robot is accurate) ----
    static final double[] TD = new double[12], TV = new double[12], TE = new double[12], TT = new double[12];
    static double meanFlight;
    static double posNoise = POS_NOISE;         // used by shoot(); the stress rows change it
    static double cmdAge = 0.0;                 // seconds: the commands in force at release were computed this long before release (0 = the newest loop)

    /** Flies a ball; returns {x, y, t} where it crosses the goal height going down, or null. Launch is relative to the robot. */
    static double[] fly(double x0, double y0, double speed, double elev, double az, double ux, double uy) {
        double vx = speed * Math.cos(elev) * Math.cos(az) + ux;
        double vy = speed * Math.cos(elev) * Math.sin(az) + uy;
        double vz = speed * Math.sin(elev);
        double x = x0, y = y0, z = H0, t = 0;
        final double dt = 0.001;
        while (t < 6.0) {
            final double sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
            final double ax = -DRAG * sp * vx, ay = -DRAG * sp * vy, az2 = -GRAV - DRAG * sp * vz;
            final double nvx = vx + ax * dt, nvy = vy + ay * dt, nvz = vz + az2 * dt;
            final double nx = x + nvx * dt, ny = y + nvy * dt, nz = z + nvz * dt;
            if (nvz < 0 && z >= HG && nz < HG) {
                final double f = (z - HG) / (z - nz);
                return new double[] {x + f * (nx - x), y + f * (ny - y), t + f * dt};
            }
            vx = nvx; vy = nvy; vz = nvz; x = nx; y = ny; z = nz;
            t += dt;
            if (z < 0) {
                return null;
            }
        }
        return null;
    }

    static void buildTable() {
        for (int i = 0; i < TD.length; i++) {
            final double d = 20 + 10 * i;
            final double e = Math.toRadians(66 - 0.15 * (d - 20));
            double lo = 100, hi = 1000;
            double[] r = null;
            for (int k = 0; k < 50; k++) {
                final double mid = 0.5 * (lo + hi);
                r = fly(0, 0, mid, e, 0, 0, 0);
                if (r == null || r[0] < d) {
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
            r = fly(0, 0, hi, e, 0, 0, 0);
            TD[i] = d; TV[i] = hi; TE[i] = e; TT[i] = r[2];
        }
        meanFlight = lookup(TT, 70.0); // the flight time a team would measure at a typical shooting distance
    }

    static double lookup(double[] col, double d) {
        if (d <= TD[0]) {
            return col[0];
        }
        if (d >= TD[TD.length - 1]) {
            return col[TD.length - 1];
        }
        int i = 1;
        while (d > TD[i]) {
            i++;
        }
        final double f = (d - TD[i - 1]) / (TD[i] - TD[i - 1]);
        return col[i - 1] + f * (col[i] - col[i - 1]);
    }

    // ---- scenarios: where the robot is and how fast it moves at time t (release is t = 0) ----
    interface Motion {
        /** returns {x, y, vx, vy} */
        double[] at(double t);
    }

    static Motion cruise(double px, double py, double dx, double dy, double v) {
        return t -> new double[] {px + dx * v * t, py + dy * v * t, dx * v, dy * v};
    }

    static Motion accelerating(double px, double py, double dx, double dy, double v, double a) {
        final double t0 = -v / a;
        return t -> {
            if (t <= t0) {
                final double s0 = -v * v / (2 * a);
                return new double[] {px + dx * s0, py + dy * s0, 0, 0};
            }
            final double s = v * t + 0.5 * a * t * t;
            return new double[] {px + dx * s, py + dy * s, dx * (v + a * t), dy * (v + a * t)};
        };
    }

    /** drives at v, brakes at decel to a stop at t = -delay, stays; the release at 0 is delay seconds after the stop */
    static Motion brakeThenStand(double px, double py, double dx, double dy, double v, double decel, double delay) {
        final double tb = v / decel, sg = -delay;
        return t -> {
            double s, sp;
            if (t >= sg) {
                s = 0; sp = 0;
            } else if (t >= sg - tb) {
                s = -0.5 * decel * (sg - t) * (sg - t); sp = decel * (sg - t);
            } else {
                s = -0.5 * decel * tb * tb - v * (sg - tb - t); sp = v;
            }
            return new double[] {px + dx * s, py + dy * s, dx * sp, dy * sp};
        };
    }

    /** One shot; mode 0 = off, 1 = on, 2 = exact, 3 = exact with a flight-time table. Returns true if it goes in. */
    static boolean shoot(Motion m, int mode, Random rnd, double span) {
        GhostShot.reset();
        GhostShot.enabled = true;
        GhostShot.flightSeconds = meanFlight;
        final GhostShot exact = mode == 3 ? new GhostShot(TD, TT) : new GhostShot(meanFlight);
        final long base = 1_000_000_000L;
        double t = -span + rnd.nextDouble() * LOOP;
        double cx = 0, cy = 0; // the command from the newest loop: look-up position
        while (true) {
            final double[] s = m.at(t);
            final double rx = Math.rint((s[0] + posNoise * rnd.nextGaussian()) / 0.01) * 0.01;
            final double ry = Math.rint((s[1] + posNoise * rnd.nextGaussian()) / 0.01) * 0.01;
            if (mode == 1) {
                final GhostShot.Shot a = GhostShot.lead(rx, ry, GX, GY, base + Math.round(t * 1e9));
                cx = a.x; cy = a.y;
            } else if (mode >= 2) {
                final GhostShot.Shot a = exact.adjust(rx, ry, s[2], s[3], GX, GY);
                cx = a.x; cy = a.y;
            } else {
                cx = rx; cy = ry;
            }
            final double next = t + LOOP * (0.75 + 0.5 * rnd.nextDouble());
            if (next > -cmdAge) {
                break; // this loop's command is the one in force at release
            }
            t = next;
        }
        final double d = Math.hypot(GX - cx, GY - cy);
        final double speed = lookup(TV, d) * (1 + SPEED_NOISE * rnd.nextGaussian());
        final double elev = lookup(TE, d) + ELEV_NOISE * rnd.nextGaussian();
        final double az = Math.atan2(GY - cy, GX - cx) + AZ_NOISE * rnd.nextGaussian();
        final double[] r0 = m.at(0);
        final double[] land = fly(r0[0], r0[1], speed, elev, az, r0[2], r0[3]);
        return land != null && Math.hypot(land[0] - GX, land[1] - GY) <= OPENING;
    }

    interface Maker {
        /** px, py: where the robot is at release; (ux, uy): unit vector toward the goal; sg: +1 or -1, alternates shot by shot */
        Motion make(double px, double py, double ux, double uy, double sg);
    }

    /** hit share (percent) for off, on, exact, exact+table over SPOTS x REPEATS shots with a fixed seed */
    static double[] cell(long seed, Maker maker, double span) {
        final double[] hits = new double[4];
        for (int mode = 0; mode < 4; mode++) {
            final Random place = new Random(seed);
            final Random noise = new Random(seed * 31 + 7);
            int n = 0, h = 0;
            for (int sp = 0; sp < SPOTS; sp++) {
                // spots 50..85 in from the goal, on the near side
                final double dist = 50 + 35 * place.nextDouble();
                final double bearing = Math.toRadians(180 + 12 + 66 * place.nextDouble());
                final double px = GX + dist * Math.cos(bearing), py = GY + dist * Math.sin(bearing);
                final double ux = (GX - px) / dist, uy = (GY - py) / dist;
                for (int rep = 0; rep < REPEATS; rep++) {
                    final Motion m = maker.make(px, py, ux, uy, rep % 2 == 0 ? 1 : -1);
                    n++;
                    if (shoot(m, mode, noise, span)) {
                        h++;
                    }
                }
            }
            hits[mode] = 100.0 * h / n;
        }
        return hits;
    }

    static String row(String label, double[] h) {
        return String.format("%-66s %6.0f %6.0f %6.0f %7.0f", label, h[0], h[1], h[2], h[3]);
    }

    public static void main(String[] args) {
        Locale.setDefault(Locale.ROOT);
        buildTable();
        System.out.println("FTC GhostShot benchmark: a MADE-UP shooter, table, drag ball and odometry. Not a robot.");
        System.out.print("table (distance in: speed in/s, hood deg, flight s):");
        for (int i = 0; i < TD.length; i++) {
            System.out.printf(" [%.0f: %.0f, %.1f, %.2f]", TD[i], TV[i], Math.toDegrees(TE[i]), TT[i]);
        }
        System.out.println();
        System.out.printf("table: %d distances %.0f..%.0f in, flight %.3f s at 70 in (GhostShot.flightSeconds and the exact column use it); opening radius %.1f in;%n",
                TD.length, TD[0], TD[TD.length - 1], meanFlight, OPENING);
        System.out.printf("noise: speed %.1f%%, elevation %.1f deg, azimuth %.1f deg per shot; odometry %.2f in per %d ms loop (+-25%% jitter).%n",
                100 * SPEED_NOISE, Math.toDegrees(ELEV_NOISE), Math.toDegrees(AZ_NOISE), POS_NOISE, Math.round(LOOP * 1000));
        System.out.println("favourable assumptions: fresh readings every loop; release 50 to 85 in from the goal; hood and wheel at the newest command at release (no servo slew);");
        System.out.println("  the table is exact for this ball; no wheel slip, no camera corrections. Read the last two rows as the same code with two of these relaxed.");
        System.out.printf("%d shots per cell (%d spots x %d), fixed seeds. Hit share, percent:%n%n", SPOTS * REPEATS, SPOTS, REPEATS);
        System.out.println(String.format("%-66s %6s %6s %6s %7s", "case", "off", "on", "exact", "+table"));
        System.out.println(row("parked", cell(1, (px, py, ux, uy, sg) -> cruise(px, py, ux, uy, 0), 1.0)));
        final String[] names = {"across", "toward the goal", "away from the goal"};
        for (double v : new double[] {20, 40, 60}) {
            for (int k = 0; k < 3; k++) {
                final int kk = k;
                final Maker mk = (px, py, ux, uy, sg) -> {
                    final double dx = kk == 0 ? -uy * sg : kk == 1 ? ux : -ux;
                    final double dy = kk == 0 ? ux * sg : kk == 1 ? uy : -uy;
                    return cruise(px, py, dx, dy, v);
                };
                System.out.println(row(String.format("%.0f in/s %s", v, names[k]), cell(10 + (long) v + k, mk, 1.0)));
            }
        }
        {
            final Maker mk = (px, py, ux, uy, sg) -> accelerating(px, py, -uy * sg, ux * sg, 40, 60);
            System.out.println(row("accelerating 60 in/s^2 to 40 in/s, across", cell(50, mk, 1.2)));
        }
        for (double delay : new double[] {0, 0.05, 0.10, 0.20}) {
            final Maker mk = (px, py, ux, uy, sg) -> brakeThenStand(px, py, -uy * sg, ux * sg, 40, 150, delay);
            System.out.println(row(String.format("40 in/s, brake 150 in/s^2, shoot %.0f ms after the stop", delay * 1000), cell(60 + (long) (delay * 1000), mk, 1.5)));
        }
        // stress rows
        posNoise = 0.50;
        {
            final Maker mk = (px, py, ux, uy, sg) -> cruise(px, py, -uy * sg, ux * sg, 20);
            System.out.println(row("STRESS 20 in/s across, odometry noise 0.50 in", cell(70, mk, 1.0)));
        }
        posNoise = POS_NOISE;
        cmdAge = 0.080;
        {
            final Maker mk = (px, py, ux, uy, sg) -> brakeThenStand(px, py, -uy * sg, ux * sg, 40, 150, 0.05);
            System.out.println(row("STRESS 40 in/s, brake, shoot 50 ms after stop, commands 80 ms old", cell(110, mk, 1.5)));
        }
        cmdAge = 0.0;
    }
}
