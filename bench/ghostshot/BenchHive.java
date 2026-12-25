package ghostshot;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Random;

/**
 * Second benchmark scenario: a shot into a HIVE-like goal, from MADE-UP shooters with made-up shot tables. No data from any real robot.
 *
 * <p>The goal is built from the published game dimensions (the game manual, section 9.6): a frame 49.46 in wide and 38.95 in deep, pivots 43.95 in
 * above the tiles, two HIVEs 25.5 in apart (centre to centre), each HIVE two CELLS 18.84 in apart, each CELL an opening 20 in wide and 14 in
 * tall (pentagon, 7.61 in to the shoulder) and 12.04 in deep. A HIVE is tipped 30 degrees so one CELL faces up and out. This file models the opening
 * of that raised CELL as a plane with a pentagon in it. A shot counts when the ball's centre crosses that plane going in, with at least one ball
 * radius (1.4 in, a 2.8 in ball) between the ball and the rim. Nothing else is modelled: no bounce-outs, no rim bounce-ins, no other balls.
 *
 * <p>What GhostShot does is ONE thing: it swaps the robot's real position (x, y) for the position a parked robot would shoot from (s.x, s.y). The team's own
 * lookup and aim then run from that spot, unchanged. GhostShot sends nothing to a turret, hood or wheel. Two settings, same shots, same scatter:
 * <pre>
 *   off   your shot code reads the real x, y:     lookup at hypot(goal - real), aim at atan2(goal - real)
 *   on    your shot code reads s.x, s.y instead:  lookup at hypot(goal - s),    aim at atan2(goal - s)       (s = GhostShot.lead(x, y, goalX, goalY))
 * </pre>
 * The bench runs "on" exactly like that, from s.x and s.y, and also checks that those give the same distance and angle as s.distance and s.angle.
 *
 * <p>Run: bench/run.sh (prints this after the first benchmark), or {@code java -cp OUT ghostshot.BenchHive --parked} for the parked row only,
 * {@code --toward} for a per-shot look at the toward-the-HIVE lane. Everything below is an assumption of this made-up world. Nothing here has been tested on a robot.
 *
 * <p>Shooter 1 (the wheel keeps up): every distance has its own wheel speed and hood angle. How it was tuned (parked shot only, before any moving result was looked at):
 * <ol>
 *   <li>Shape: 8 distances, 25 to 60 in from the aim point. Hood angle is a straight line in distance, {@code HOOD_AT_30 - HOOD_SLOPE * (d - 30)}; the wheel speed
 *       is solved, per distance, so a noise-free ball released at that distance and hood angle passes through the aim point (6.52 in up the opening's plane)
 *       with the same drag the simulation uses. The solver accepts only a ball that is going down when it reaches the opening.</li>
 *   <li>First tries (steepest hood first) failed the parked row: a hood so steep at close range that the solve found no speed, or a speed so low the ball grazed the rim.</li>
 *   <li>The line {@code 76 deg at 30 in, minus 0.40 deg per inch} gives wheel speeds of 202 to 222 in/s and flight times of 0.61 to 0.63 s. With it the parked row is 100 percent.</li>
 *   <li>Stopped there. Nothing was changed after the moving rows were read. {@code --hood=76,0.4} sets the two numbers.</li>
 * </ol>
 *
 * <p>Shooter 2 (one fixed wheel speed, only the hood changes with distance), added because a real flywheel may not change speed quickly while driving. Rule fixed
 * before any moving row was run, tuned on parked shots only:
 * <ol>
 *   <li>Hood travel 45 to 80 degrees. Candidate table distances 25, 30 .. 60 in. One wheel speed V tried from 200 to 270 in/s in steps of 2.</li>
 *   <li>For V and a distance, the hood angle is the one that sends a noise-free parked ball through the aim point, going down (the steepest of the solutions inside the travel).</li>
 *   <li>A row is kept when 200 noisy parked shots from that distance (the bench's own noise) score at least 95 percent.</li>
 *   <li>The table is the longest run of neighbouring kept rows; the V with the longest run wins (the lowest V on a tie).</li>
 *   <li>"Holds up" means that run is at least 20 in long. If it does not, the page keeps shooter 1 and says the wheel is assumed to keep up. Moving rows play no part in any of this.</li>
 * </ol>
 * Lookups outside a table's distances use its nearest row (no extrapolation), as the first benchmark does.
 */
public final class BenchHive {
    // ---- the HIVE, from the manual (inches) ----
    static final double FRAME_W = 49.46, FRAME_D = 38.95, PIVOT_Z = 43.95, HIVE_PITCH = 25.5;
    static final double CELL_GAP = 18.84, CELL_DEEP = 12.04, OPEN_W = 20.0, OPEN_H = 14.0, OPEN_SHOULDER = 7.61;
    static final double OPEN_BOTTOM_Z = 53.5;                 // figure 9-10: bottom of the HIVE opening above the tiles
    static final double TILT = Math.toRadians(30.0);          // figure 9-10: the HIVE is tipped 30 degrees
    static final double APEX_HALF = 0.6;                      // the apex of the pentagon is rounded: a flat 1.2 in wide
    static final double BALL_R = 1.4;                         // 2.8 in ball
    // ---- where it stands: the middle of a 144 in field; the red HIVE is left of centre; its raised CELL faces the robots, towards -y ----
    static final double FIELD = 144.0, HY = FIELD / 2, HX = FIELD / 2 - HIVE_PITCH / 2;
    static final double COS = Math.cos(TILT), SIN = Math.sin(TILT);
    static final double LOUT = CELL_GAP / 2 + CELL_DEEP;      // the opening's distance from the pivot axis along the tipped bar
    static final double V0 = (OPEN_BOTTOM_Z - PIVOT_Z - LOUT * SIN) / COS; // bottom edge of the opening, up its own plane from the bar line
    // the opening's plane: origin = bottom middle of the opening; B points out of the CELL (outward and up), EV up the plane, EU along +x
    static final double[] P0 = {HX, HY - LOUT * COS + V0 * SIN, PIVOT_Z + LOUT * SIN + V0 * COS};
    static final double[] B = {0, -COS, SIN}, EV = {0, SIN, COS};
    /** the pentagon in the plane (u across, v up), counter-clockwise */
    static final double[][] POLY = {{-OPEN_W / 2, 0}, {OPEN_W / 2, 0}, {OPEN_W / 2, OPEN_SHOULDER}, {APEX_HALF, OPEN_H}, {-APEX_HALF, OPEN_H}, {-OPEN_W / 2, OPEN_SHOULDER}};

    /** distance from (u, v) to the rim, positive inside the opening */
    static double clearance(double u, double v) {
        double best = Double.POSITIVE_INFINITY;
        for (int i = 0; i < POLY.length; i++) {
            final double[] a = POLY[i], b = POLY[(i + 1) % POLY.length];
            final double ex = b[0] - a[0], ey = b[1] - a[1];
            best = Math.min(best, (ex * (v - a[1]) - ey * (u - a[0])) / Math.hypot(ex, ey));
        }
        return best;
    }

    static double aimV() { // the point of the opening farthest from the rim: where a team would aim
        double bv = 0, bc = -1;
        for (double v = 0; v <= OPEN_H; v += 0.01) {
            final double c = clearance(0, v);
            if (c > bc) { bc = c; bv = v; }
        }
        return bv;
    }

    static final double AIM_V = aimV();
    /** the aim point on the ground plan and its height: GhostShot's goal */
    static final double AX = P0[0], AY = P0[1] + AIM_V * EV[1], AZ = P0[2] + AIM_V * EV[2];

    // ---- the made-up shooters ----
    static final double H0 = Bench.H0;
    /** a shot table: distance in, wheel speed in/s, hood angle rad, flight time s, and the constant GhostShot.flightSeconds the team would set */
    static final class Shooter {
        final String name;
        final double[] d, v, e, t;
        double flight;
        Shooter(String name, int n) { this.name = name; d = new double[n]; v = new double[n]; e = new double[n]; t = new double[n]; }
    }
    static double HOOD_AT_30 = 76.0, HOOD_SLOPE = 0.4;       // shooter 1: hood degrees at 30 in, and degrees lost per inch
    static final double HOOD_MIN = 45, HOOD_MAX = 80;         // shooter 2: hood travel, degrees
    static Shooter cur;                                       // the table the lookup below reads

    /** Flies a ball launched at the robot position; returns {u, v, vz, t, clearance} where the ball's centre goes through the opening's plane, or null. */
    static double[] fly(double x0, double y0, double speed, double elev, double az, double ux, double uy) {
        double vx = speed * Math.cos(elev) * Math.cos(az) + ux;
        double vy = speed * Math.cos(elev) * Math.sin(az) + uy;
        double vz = speed * Math.sin(elev);
        double x = x0, y = y0, z = H0, t = 0;
        final double dt = 0.001;
        double side = (x - P0[0]) * B[0] + (y - P0[1]) * B[1] + (z - P0[2]) * B[2];
        while (t < 4.0) {
            final double sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
            final double nvx = vx + (-Bench.DRAG * sp * vx) * dt, nvy = vy + (-Bench.DRAG * sp * vy) * dt, nvz = vz + (-Bench.GRAV - Bench.DRAG * sp * vz) * dt;
            final double nx = x + nvx * dt, ny = y + nvy * dt, nz = z + nvz * dt;
            final double ns = (nx - P0[0]) * B[0] + (ny - P0[1]) * B[1] + (nz - P0[2]) * B[2];
            if (side > 0 && ns <= 0) {                                   // went in through the plane
                final double f = side / (side - ns);
                final double qx = x + f * (nx - x), qy = y + f * (ny - y), qz = z + f * (nz - z);
                final double u = qx - P0[0], v = (qy - P0[1]) * EV[1] + (qz - P0[2]) * EV[2];
                return new double[] {u, v, nvz, t + f * dt, clearance(u, v)};
            }
            vx = nvx; vy = nvy; vz = nvz; x = nx; y = ny; z = nz; side = ns;
            t += dt;
            if (z < 0) {
                return null;
            }
        }
        return null;
    }

    /** the point of the opening's plane a noise-free parked ball reaches (v), or NaN if it does not arrive going down */
    static double reach(double d, double speed, double elev) {
        final double[] r = fly(AX, AY - d, speed, elev, Math.PI / 2, 0, 0);
        return r == null || r[2] >= 0 ? Double.NaN : r[1];
    }

    /** shooter 1: lowest wheel speed at which a parked robot straight in front, d inches from the aim point, hood at elev, sends the ball down through the aim point */
    static double solveSpeed(double d, double elev) {
        double prev = Double.NaN, prevSp = 0;
        for (double sp = 120; sp < 500; sp += 0.5) {
            final double v = reach(d, sp, elev);
            if (!Double.isNaN(prev) && !Double.isNaN(v) && (prev - AIM_V) * (v - AIM_V) <= 0) {
                double lo = prevSp, hi = sp;
                for (int k = 0; k < 50; k++) {
                    final double mid = 0.5 * (lo + hi);
                    final double vm = reach(d, mid, elev);
                    if (Double.isNaN(vm) || (vm - AIM_V) * (prev - AIM_V) > 0) { lo = mid; } else { hi = mid; }
                }
                return hi;
            }
            prev = v; prevSp = sp;
        }
        return Double.NaN;
    }

    /** shooter 2: the steepest hood angle (radians) inside the hood travel that sends a parked ball at the fixed wheel speed down through the aim point, or NaN */
    static double solveHood(double d, double speed) {
        double best = Double.NaN, prevV = Double.NaN, prevE = 0;
        for (double e = HOOD_MIN; e <= HOOD_MAX + 1e-9; e += 0.1) {
            final double v = reach(d, speed, Math.toRadians(e));
            if (!Double.isNaN(prevV) && !Double.isNaN(v) && (prevV - AIM_V) * (v - AIM_V) <= 0) {
                double lo = prevE, hi = e;
                for (int k = 0; k < 40; k++) {
                    final double mid = 0.5 * (lo + hi);
                    final double vm = reach(d, speed, Math.toRadians(mid));
                    if (Double.isNaN(vm) || (vm - AIM_V) * (prevV - AIM_V) > 0) { lo = mid; } else { hi = mid; }
                }
                best = Math.toRadians(hi);
            }
            prevV = v; prevE = e;
        }
        return best;
    }

    static Shooter buildShooter1() {
        final Shooter s = new Shooter("1", 8);
        for (int i = 0; i < s.d.length; i++) {
            final double d = 25 + 5 * i;
            final double e = Math.toRadians(HOOD_AT_30 - HOOD_SLOPE * (d - 30));
            final double sp = solveSpeed(d, e);
            final double[] r = fly(AX, AY - d, sp, e, Math.PI / 2, 0, 0);
            s.d[i] = d; s.v[i] = sp; s.e[i] = e; s.t[i] = r == null ? Double.NaN : r[3];
        }
        s.flight = lookup(s, s.t, 40.0);
        return s;
    }

    static Shooter makeFixed(double speed, double[] ds, double[] hoods) {
        final Shooter s = new Shooter("2", ds.length);
        for (int i = 0; i < ds.length; i++) {
            final double[] r = fly(AX, AY - ds[i], speed, hoods[i], Math.PI / 2, 0, 0);
            s.d[i] = ds[i]; s.v[i] = speed; s.e[i] = hoods[i]; s.t[i] = r == null ? Double.NaN : r[3];
        }
        s.flight = s.d.length == 0 ? Double.NaN : lookup(s, s.t, 0.5 * (s.d[0] + s.d[s.d.length - 1]));
        return s;
    }

    /** the rule for shooter 2 (see the class comment). Prints the log of the tuning to out when out is not null. */
    static Shooter tuneFixed(List<String> out) {
        Shooter best = null; double bestV = Double.NaN, bestW = -1;
        for (double speed = 200; speed <= 270.001; speed += 2) {
            final List<double[]> rows = new ArrayList<>();            // {d, hood}
            for (double d = 25; d <= 60.001; d += 5) {
                final double e = solveHood(d, speed);
                if (!Double.isNaN(e)) { rows.add(new double[] {d, e}); }
            }
            if (rows.isEmpty()) { continue; }
            final Shooter all = new Shooter("all", rows.size());
            for (int i = 0; i < rows.size(); i++) { all.d[i] = rows.get(i)[0]; all.e[i] = rows.get(i)[1]; all.v[i] = speed; all.t[i] = 0.6; }
            all.flight = 0.6;                                         // unused: a parked robot is never led
            final Shooter keep = cur; cur = all;
            final boolean[] good = new boolean[rows.size()];
            final StringBuilder sb = new StringBuilder(String.format("  V=%.0f in/s:", speed));
            for (int i = 0; i < rows.size(); i++) {
                final double pct = cell(1, new Lane("p", 0, 0, 0, AX, AY - all.d[i]))[0];
                good[i] = pct >= 95;
                sb.append(String.format(" %.0f(%.0f deg,%.0f%%)", all.d[i], Math.toDegrees(all.e[i]), pct));
            }
            cur = keep;
            int bi = -1, bn = 0, run = 0;
            for (int i = 0; i < rows.size(); i++) {
                if (good[i] && (i == 0 || (all.d[i] - all.d[i - 1] == 5 && good[i - 1]))) { run++; } else { run = good[i] ? 1 : 0; }
                if (run > bn) { bn = run; bi = i - run + 1; }
            }
            final double w = bn == 0 ? 0 : (all.d[bi + bn - 1] - all.d[bi]);
            sb.append(String.format("  -> longest kept run %d rows, %.0f in", bn, w));
            if (out != null) { out.add(sb.toString()); }
            if (bn > 0 && w > bestW + 1e-9) {
                bestW = w; bestV = speed;
                final double[] ds = new double[bn], hs = new double[bn];
                for (int i = 0; i < bn; i++) { ds[i] = all.d[bi + i]; hs[i] = all.e[bi + i]; }
                best = makeFixed(speed, ds, hs);
            }
        }
        if (out != null) { out.add(String.format("  chosen: V=%.0f in/s, %s", bestV, best == null ? "none" : String.format("distances %.0f to %.0f in, a run of %.0f in", best.d[0], best.d[best.d.length - 1], bestW))); }
        return best;
    }

    static double lookup(Shooter s, double[] col, double d) {
        final int n = s.d.length;
        if (d <= s.d[0]) {
            return col[0];
        }
        if (d >= s.d[n - 1]) {
            return col[n - 1];
        }
        int i = 1;
        while (d > s.d[i]) {
            i++;
        }
        final double f = (d - s.d[i - 1]) / (s.d[i] - s.d[i - 1]);
        return col[i - 1] + f * (col[i] - col[i - 1]);
    }

    // ---- one pass: four shots (one hopper), fired in two settings from one robot path, one set of readings and one set of scatter numbers ----
    static final int SHOTS = 4, PASSES = 50;                 // 4 x 50 = 200 shots per cell
    static final double SHOT_T0 = 0.15, SHOT_DT = 0.15;      // shot k leaves SHOT_T0 + SHOT_DT * k seconds after the pass starts
    static final String[] MODES = {"off", "on"};
    // what the checks and the per-shot look need
    static double maxDistDiff = 0, maxAngDiff = 0;           // |hypot(goal - s) - s.distance|, |atan2(goal - s) - s.angle| over every loop run
    static long loops = 0, loopsShifted = 0;
    static final double[] shotD0 = new double[SHOTS], shotDS = new double[SHOTS];
    static final int[][] shotHit = new int[SHOTS][2];
    static final int[] shotClamped = new int[SHOTS];
    static int shotN = 0;
    static boolean collect = false;

    /** A lane: where the robot is when the pass starts, which way it drives and how fast (in/s). All lanes are the page's. */
    static final class Lane {
        final String label;
        final double speed, dx, dy, sx, sy;
        Lane(String label, double speed, double dx, double dy, double sx, double sy) {
            this.label = label; this.speed = speed; this.dx = dx; this.dy = dy; this.sx = sx; this.sy = sy;
        }
    }

    static final Lane PARKED = new Lane("parked", 0, 0, 0, AX, AY - 38);
    static Lane across(double v) {
        return new Lane(String.format("%.0f in/s across", v), v, 1, 0, AX - 2.5 * SHOT_DT * v, AY - 38);   // shots 1.5, 0.5 .. in front of and behind the HIVE's middle
    }
    static final Lane TOWARD = new Lane("40 in/s toward the HIVE", 40, 0, 1, AX, AY - 47);                  // shots 41, 35, 29, 23 in from the aim point
    static final Lane AWAY = new Lane("40 in/s away from the HIVE", 40, 0, -1, AX, AY - 17);                 // shots 23, 29, 35, 41 in out

    /** One pass; returns hit[shot][setting]. */
    static boolean[][] pass(Lane ln, Random rnd) {
        GhostShot.reset();
        GhostShot.enabled = true;
        GhostShot.flightSeconds = cur.flight;
        final long base = 1_000_000_000L;
        final boolean[][] hit = new boolean[SHOTS][2];
        double t = 0, d0 = 0, az0 = 0, dS = 0, azS = 0;
        int k = 0;
        while (k < SHOTS) {
            // a loop at time t: read the position, run GhostShot
            final double rx = Math.rint((ln.sx + ln.dx * ln.speed * t + Bench.POS_NOISE * rnd.nextGaussian()) / 0.01) * 0.01;
            final double ry = Math.rint((ln.sy + ln.dy * ln.speed * t + Bench.POS_NOISE * rnd.nextGaussian()) / 0.01) * 0.01;
            final GhostShot.Shot a = GhostShot.lead(rx, ry, AX, AY, base + Math.round(t * 1e9));
            // the team's own shot code, run on the real position (off) and on s.x, s.y (on): the same lookup distance and the same aim
            d0 = Math.hypot(AX - rx, AY - ry);
            az0 = Math.atan2(AY - ry, AX - rx);
            dS = Math.hypot(AX - a.x, AY - a.y);
            azS = Math.atan2(AY - a.y, AX - a.x);
            if (Double.isFinite(a.distance)) {
                maxDistDiff = Math.max(maxDistDiff, Math.abs(dS - a.distance));
                maxAngDiff = Math.max(maxAngDiff, Math.abs(azS - a.angle));
            }
            loops++;
            if (a.valid) { loopsShifted++; }
            final double next = t + Bench.LOOP * (0.75 + 0.5 * rnd.nextDouble());
            // every shot that leaves before the next loop uses this loop's command
            while (k < SHOTS && SHOT_T0 + SHOT_DT * k < next - 1e-12) {
                final double ts = SHOT_T0 + SHOT_DT * k;
                final double g1 = rnd.nextGaussian(), g2 = rnd.nextGaussian(), g3 = rnd.nextGaussian();
                final double[] r0 = {ln.sx + ln.dx * ln.speed * ts, ln.sy + ln.dy * ln.speed * ts, ln.dx * ln.speed, ln.dy * ln.speed};
                for (int m = 0; m < 2; m++) {
                    final double[] r = launch(m, d0, az0, dS, azS, g1, g2, g3, r0);
                    hit[k][m] = r != null && r[4] >= BALL_R;
                }
                if (collect) {
                    shotD0[k] += d0; shotDS[k] += dS; shotN = Math.max(shotN, 0);
                    shotHit[k][0] += hit[k][0] ? 1 : 0; shotHit[k][1] += hit[k][1] ? 1 : 0;
                    if (dS < cur.d[0] - 1e-9 || dS > cur.d[cur.d.length - 1] + 1e-9) { shotClamped[k]++; }
                }
                k++;
            }
            t = next;
        }
        return hit;
    }

    /**
     * What one setting does with one shot. d0, az0: distance and direction from the real reading; dS, azS: the same from s.x, s.y.
     * g1..g3: the shot's scatter; r0: {x, y, vx, vy} of the robot at release. Returns the ball's crossing of the opening's plane (see fly) or null.
     */
    static double[] launch(int mode, double d0, double az0, double dS, double azS, double g1, double g2, double g3, double[] r0) {
        final double[] c = command(mode, d0, az0, dS, azS);
        return fly(r0[0], r0[1], c[2] * (1 + Bench.SPEED_NOISE * g1), c[3] + Bench.ELEV_NOISE * g2, c[1] + Bench.AZ_NOISE * g3, r0[2], r0[3]);
    }

    /** the lookup distance, the direction, the wheel speed and the hood angle a setting commands: {distance, azimuth, wheel, hood} */
    static double[] command(int mode, double d0, double az0, double dS, double azS) {
        final double dl = mode == 1 ? dS : d0;
        final double az = mode == 1 ? azS : az0;
        return new double[] {dl, az, lookup(cur, cur.v, dl), lookup(cur, cur.e, dl)};
    }

    static String row(String label, double[] h) {
        return String.format("%-30s %6.0f %6.0f", label, h[0], h[1]);
    }

    /** hit share (percent) per setting over PASSES passes of the lane, with a fixed seed */
    static double[] cell(long seed, Lane ln) {
        final Random rnd = new Random(seed);
        final int[] hits = new int[2];
        for (int p = 0; p < PASSES; p++) {
            final boolean[][] h = pass(ln, rnd);
            for (int k = 0; k < SHOTS; k++) {
                for (int m = 0; m < 2; m++) {
                    if (h[k][m]) {
                        hits[m]++;
                    }
                }
            }
        }
        final double[] pct = new double[2];
        for (int m = 0; m < 2; m++) {
            pct[m] = 100.0 * hits[m] / (PASSES * SHOTS);
        }
        return pct;
    }

    static void printShooter(Shooter s, String title, boolean parkedOnly) {
        cur = s;
        System.out.println();
        System.out.println(title);
        System.out.print("table (distance in: speed in/s, hood deg, flight s):");
        double tmin = 9, tmax = 0;
        for (int i = 0; i < s.d.length; i++) {
            System.out.printf(" [%.0f: %.0f, %.1f, %.2f]", s.d[i], s.v[i], Math.toDegrees(s.e[i]), s.t[i]);
            tmin = Math.min(tmin, s.t[i]); tmax = Math.max(tmax, s.t[i]);
        }
        System.out.println();
        System.out.printf("table: %d distances %.0f..%.0f in; flight time %.2f to %.2f s across the table, GhostShot.flightSeconds = %.3f (one constant, the table's flight at %.0f in).%n",
                s.d.length, s.d[0], s.d[s.d.length - 1], tmin, tmax, s.flight, s.name.equals("1") ? 40.0 : 0.5 * (s.d[0] + s.d[s.d.length - 1]));
        System.out.println(String.format("%-30s %6s %6s", "HIVE case", "off", "on"));
        System.out.println(row(PARKED.label, cell(1, PARKED)));
        if (parkedOnly) {
            return;
        }
        System.out.println(row(across(20).label, cell(30, across(20))));
        System.out.println(row(across(40).label, cell(31, across(40))));
        System.out.println(row(TOWARD.label, cell(32, TOWARD)));
        System.out.println(row(AWAY.label, cell(33, AWAY)));
    }

    /** a per-shot look at one lane: where each shot is, where GhostShot's spot is, whether that distance is inside the table, and the hit share */
    static void why(Shooter s, Lane ln, long seed) {
        cur = s;
        for (int k = 0; k < SHOTS; k++) { shotD0[k] = 0; shotDS[k] = 0; shotHit[k][0] = 0; shotHit[k][1] = 0; shotClamped[k] = 0; }
        collect = true;
        cell(seed, ln);
        collect = false;
        System.out.printf("per shot, %s, shooter %s (table %.0f to %.0f in), %d passes:%n", ln.label, s.name, s.d[0], s.d[s.d.length - 1], PASSES);
        System.out.println("shot  real distance  GhostShot's spot (distance)  spot outside table  off hit%  on hit%");
        for (int k = 0; k < SHOTS; k++) {
            System.out.printf("%4d  %13.1f  %27.1f  %17.0f%%  %8.0f  %7.0f%n", k + 1, shotD0[k] / PASSES, shotDS[k] / PASSES, 100.0 * shotClamped[k] / PASSES, 100.0 * shotHit[k][0] / PASSES, 100.0 * shotHit[k][1] / PASSES);
        }
    }

    public static void main(String[] args) {
        Locale.setDefault(Locale.ROOT);
        for (String a : args) {
            if (a.startsWith("--hood=")) { // for the tuning log: hood degrees at 30 in, and the slope
                final String[] p = a.substring(7).split(",");
                HOOD_AT_30 = Double.parseDouble(p[0]);
                HOOD_SLOPE = Double.parseDouble(p[1]);
            }
        }
        final java.util.List<String> argl = java.util.Arrays.asList(args);
        final boolean parkedOnly = argl.contains("--parked");
        final Shooter s1 = buildShooter1();
        cur = s1;
        final List<String> log = new ArrayList<>();
        final Shooter s2 = tuneFixed(log);
        System.out.println();
        System.out.println("HIVE benchmark: MADE-UP shooters and shot tables aimed at a HIVE built from the published dimensions. Not a robot.");
        System.out.printf("HIVE: frame %.2f x %.2f in, pivots %.2f in up, two HIVEs %.1f in apart; raised CELL opening %.0f x %.0f in (%.2f in to the shoulder), %.2f in deep,%n",
                FRAME_W, FRAME_D, PIVOT_Z, HIVE_PITCH, OPEN_W, OPEN_H, OPEN_SHOULDER, CELL_DEEP);
        System.out.printf("  tipped %.0f deg: opening from %.2f to %.2f in above the tiles; aim point %.2f in up its plane (%.1f in above the tiles); ball radius %.1f in clear of the rim.%n",
                Math.toDegrees(TILT), P0[2], P0[2] + OPEN_H * COS, AIM_V, AZ, BALL_R);
        System.out.println("GhostShot swaps the real x, y for a simulated parked spot s.x, s.y; your own lookup and aim then run from it. off = your code on x, y. on = your code on s.x, s.y.");
        System.out.printf("noise: speed %.1f%%, elevation %.1f deg, azimuth %.1f deg per shot; odometry %.2f in per %d ms loop (+-25%% jitter), as in the first benchmark.%n",
                100 * Bench.SPEED_NOISE, Math.toDegrees(Bench.ELEV_NOISE), Math.toDegrees(Bench.AZ_NOISE), Bench.POS_NOISE, Math.round(Bench.LOOP * 1000));
        System.out.println("favourable assumptions: fresh readings every loop; hood and wheel follow the newest command at release; the table is exact for this ball;");
        System.out.println("  no wheel slip; no bounce-outs and no rim bounce-ins; no other balls. A ball whose centre is within one ball radius of the rim counts as a miss.");
        System.out.printf("%d shots per cell (%d passes of %d shots, one hopper, %.2f s apart), fixed seeds, the same shots in both settings. Hit share, percent.%n",
                PASSES * SHOTS, PASSES, SHOTS, SHOT_DT);
        System.out.println("fixed-wheel tuning log (parked shots only; each entry is distance (hood angle, parked hit share)):");
        for (String l : log) { System.out.println(l); }
        final boolean holds = s2 != null && (s2.d[s2.d.length - 1] - s2.d[0]) >= 20;
        printShooter(s1, "SHOOTER 1: wheel speed and hood both follow the distance (the wheel is assumed to keep up, instantly).", parkedOnly);
        if (s2 != null) {
            printShooter(s2, String.format("SHOOTER 2: one fixed wheel speed (%.0f in/s), only the hood follows the distance; tuned on parked shots, scores from %.0f to %.0f in.", s2.v[0], s2.d[0], s2.d[s2.d.length - 1]), parkedOnly);
        }
        System.out.printf("parked row of shooter 2 %s (a run of at least 20 in): the page uses shooter %s.%n", holds ? "holds up" : "does not hold up", holds ? "2" : "1");
        if (argl.contains("--toward")) {
            System.out.println();
            why(s1, TOWARD, 32);
            if (s2 != null) { why(s2, TOWARD, 32); }
        }
        if (!parkedOnly) {
            System.out.printf("check: %d loops (%d led); using s.x, s.y in the same lookup and aim gives the same distance and angle as s.distance and s.angle: largest difference %.1e in, %.1e rad.%n",
                    loops, loopsShifted, maxDistDiff, maxAngDiff);
            if (maxDistDiff > 1e-9 || maxAngDiff > 1e-9) {
                System.out.println("CHECK FAILED");
                System.exit(1);
            }
        }
    }
}
