package ghostshot;

import java.util.ArrayList;
import java.util.Locale;
import java.util.Random;

/**
 * The HIVE benchmark, spot by spot: from every place a robot can stand in front of the raised CELL, at seven speeds and four driving directions, how many shots go in?
 * Same made-up shooters, ball, noise and HIVE as {@link BenchHive}; no data from any real robot.
 *
 * <p>Every spot gets {@link #SHOTS} chances to shoot. The robot takes a chance only if {@link #mayFire the firing rule} lets it, the same rule for both settings:
 * <pre>
 *   the distance looked up is inside the shot table   AND   (GhostShot is off  OR  s.valid  OR  the robot is parked)
 * </pre>
 * {@code off} looks up the real position, {@code on} looks up GhostShot's spot (s.x, s.y). A chance the rule skips is neither a hit nor a miss. The bench also works out where a
 * skipped shot would have gone, to show what the rule saves.
 *
 * <p>One chance: the robot has driven straight at a steady speed for 0.24 s (13 position readings, 20 ms apart, with the bench's noise) and is at (x, y) when the
 * ball leaves. Both settings get the same readings and the same scatter. The robot is 18 in square and inside the walls and clear of the HIVE's frame when it shoots; the 0.24 s
 * before that are not checked, so a spot right beside a wall or the frame may be out of reach at that speed and direction.
 *
 * <p>Run: {@code bench/heat.sh} for the table, {@code bench/heat.sh --json} for the map.
 */
public final class BenchHeat {
    static final double STEP = 3, X0 = 10.5, Y0 = 10.5;                 // robot positions (the turret pivot, in the middle of the robot), inches from the field's near left corner
    static final int NX = 42, NY = 16, SHOTS = 50;                      // 10.5 .. 133.5 across, 10.5 .. 55.5 up the field; 50 chances per spot, so one shot is exactly 2 per 100
    static final double HALF = 9, GAP = 1;                              // half an 18 in robot, and the room it keeps from the HIVE's frame
    static final double[] SPEEDS = {0, 10, 20, 30, 40, 50, 60};
    static final String[] DIR_NAMES = {"right", "left", "toward", "away"};
    static final double[][] DIRS = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};  // across the field either way, up the field to the HIVE, back down from it
    /** one character per spot: a count from 0 (A) to 50 (y), or '.' where a robot cannot be. Letters only, so the data never looks like a number. */
    static final String DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxy";

    /** The firing rule. d: the distance your code looks up (the rule is false for NaN). parked: the robot has really stopped; the team's own drive code knows that. */
    static boolean mayFire(double d, double lo, double hi, boolean enabled, boolean valid, boolean parked) {
        return d >= lo && d <= hi && (!enabled || valid || parked);
    }

    /** can the robot's middle be here? Not where its square would overlap the HIVE's frame. */
    static boolean open(double x, double y) {
        final double w = BenchHive.FRAME_W / 2 + HALF + GAP, d = BenchHive.FRAME_D / 2 + HALF + GAP;
        return !(Math.abs(x - BenchHive.FIELD / 2) < w && Math.abs(y - BenchHive.FIELD / 2) < d);
    }

    /** what the chances of one spot (or of many) came to, for one setting */
    static final class Tally {
        int shots, hits, fired, made;                                   // hits: as if every chance were fired; fired, made: only what the rule lets through
        void add(boolean hit, boolean fire) {
            shots++; hits += hit ? 1 : 0;
            if (fire) { fired++; made += hit ? 1 : 0; }
        }
        void add(Tally t) { shots += t.shots; hits += t.hits; fired += t.fired; made += t.made; }
        static String pct(int a, int b) { return b == 0 ? "-" : String.format("%.0f", 100.0 * a / b); }
        String firedPct() { return pct(fired, shots); }
        String scoredPct() { return pct(made, fired); }
        String madePct() { return pct(made, shots); }
        String skippedPct() { return pct(hits - made, shots - fired); }
        String anyPct() { return pct(hits, shots); }
    }

    /** One shot by both settings: the newest reading (rx, ry) and its lead q, the robot at (x, y) moving at (vx, vy), one set of scatter numbers. */
    static void shoot(BenchHive.Shooter s, Tally[] t, double rx, double ry, GhostShot.Shot q, boolean parked, double x, double y, double vx, double vy, double g1, double g2, double g3) {
        final double lo = s.d[0], hi = s.d[s.d.length - 1];
        final double[][] from = {{rx, ry}, {q.x, q.y}};
        for (int m = 0; m < 2; m++) {
            final double d = Math.hypot(BenchHive.AX - from[m][0], BenchHive.AY - from[m][1]);
            final double az = Math.atan2(BenchHive.AY - from[m][1], BenchHive.AX - from[m][0]);
            final double[] b = BenchHive.fly(x, y, BenchHive.lookup(s, s.v, d) * (1 + Bench.SPEED_NOISE * g1),
                    BenchHive.lookup(s, s.e, d) + Bench.ELEV_NOISE * g2, az + Bench.AZ_NOISE * g3, vx, vy);
            t[m].add(b != null && b[4] >= BenchHive.BALL_R, mayFire(d, lo, hi, m == 1, q.valid, parked));
        }
    }

    /** SHOTS chances from (x, y) at velocity (vx, vy): {off, on} */
    static Tally[] spot(BenchHive.Shooter s, double x, double y, double vx, double vy, long seed) {
        final Random r = new Random(seed);
        final Tally[] t = {new Tally(), new Tally()};
        for (int n = 0; n < SHOTS; n++) {
            GhostShot.reset();
            GhostShot.enabled = true;
            GhostShot.flightSeconds = s.flight;
            GhostShot.Shot q = null;
            double rx = 0, ry = 0;
            for (int k = 12; k >= 0; k--) {
                rx = x - vx * 0.02 * k + Bench.POS_NOISE * r.nextGaussian();
                ry = y - vy * 0.02 * k + Bench.POS_NOISE * r.nextGaussian();
                q = GhostShot.lead(rx, ry, BenchHive.AX, BenchHive.AY, 1_000_000_000L + (12 - k) * 20_000_000L);
            }
            final double g1 = r.nextGaussian(), g2 = r.nextGaussian(), g3 = r.nextGaussian();
            shoot(s, t, rx, ry, q, vx == 0 && vy == 0, x, y, vx, vy, g1, g2, g3);
        }
        return t;
    }

    /**
     * Every spot of one speed and direction. out: per spot, the letters for off fired, off made, on fired, on made.
     * spots: {all of them, those where off fires at least half its chances, the same for on}.
     */
    static Tally[] sweep(BenchHive.Shooter s, double speed, double[] dir, StringBuilder[] out, int[] spots) {
        final Tally[] all = {new Tally(), new Tally()};
        for (int j = 0; j < NY; j++) {
            for (int i = 0; i < NX; i++) {
                final double x = X0 + i * STEP, y = Y0 + j * STEP;
                if (!open(x, y)) {
                    for (StringBuilder o : out) { o.append('.'); }
                    continue;
                }
                final Tally[] t = spot(s, x, y, speed * dir[0], speed * dir[1], 7919L * (j * NX + i) + 13);   // the same scatter for every speed, direction and setting
                spots[0]++;
                for (int m = 0; m < 2; m++) {
                    all[m].add(t[m]);
                    out[2 * m].append(DIGITS.charAt(t[m].fired));
                    out[2 * m + 1].append(DIGITS.charAt(t[m].made));
                    spots[1 + m] += 2 * t[m].fired >= SHOTS ? 1 : 0;
                }
            }
        }
        return all;
    }

    static StringBuilder[] four() {
        return new StringBuilder[] {new StringBuilder(), new StringBuilder(), new StringBuilder(), new StringBuilder()};
    }

    static void table(BenchHive.Shooter s, String name) {
        System.out.println();
        System.out.printf("%s, table %.0f to %.0f in%n", name, s.d[0], s.d[s.d.length - 1]);
        System.out.println("speed  driving  |  off: fired  scored |  on: fired  scored  skipped, if fired anyway |  makes per 100 chances: off   on |  every chance fired: off   on");
        for (int v = 0; v < SPEEDS.length; v++) {
            for (int d = 0; d < (v == 0 ? 1 : 4); d++) {
                final Tally[] t = sweep(s, SPEEDS[v], DIRS[d], four(), new int[3]);
                System.out.printf("%5.0f  %-7s  |  %9s%%  %5s%% |  %8s%%  %5s%%  %23s%% |  %26s  %3s |  %23s  %3s%n", SPEEDS[v], v == 0 ? "parked" : DIR_NAMES[d],
                        t[0].firedPct(), t[0].scoredPct(), t[1].firedPct(), t[1].scoredPct(), t[1].skippedPct(), t[0].madePct(), t[1].madePct(), t[0].anyPct(), t[1].anyPct());
            }
        }
    }

    static String json(BenchHive.Shooter s) {
        final StringBuilder o = new StringBuilder(), sp = new StringBuilder();
        for (double v : SPEEDS) { sp.append(sp.length() == 0 ? "" : ",").append((int) v); }
        o.append(String.format("{\"step\":%.0f,\"x0\":%.1f,\"y0\":%.1f,\"nx\":%d,\"ny\":%d,\"shots\":%d,\"lo\":%.0f,\"hi\":%.0f,\"digits\":\"%s\",%n\"speeds\":[%s],\"dirs\":[\"right\",\"left\",\"toward\",\"away\"],%n\"map\":{",
                STEP, X0, Y0, NX, NY, SHOTS, s.d[0], s.d[s.d.length - 1], DIGITS, sp));
        for (int v = 0; v < SPEEDS.length; v++) {
            for (int d = 0; d < (v == 0 ? 1 : 4); d++) {
                final StringBuilder[] c = four();
                final int[] n = new int[3];
                final Tally[] t = sweep(s, SPEEDS[v], DIRS[d], c, n);
                o.append(String.format("%s%n\"%s\":{\"spots\":%d,\"off\":{\"in\":%d,\"fired\":%d,\"made\":%d,\"f\":\"%s\",\"m\":\"%s\"},\"on\":{\"in\":%d,\"fired\":%d,\"made\":%d,\"f\":\"%s\",\"m\":\"%s\"}}",
                        v + d == 0 ? "" : ",", v == 0 ? "0" : (int) SPEEDS[v] + DIR_NAMES[d], n[0], n[1], t[0].fired, t[0].made, c[0], c[1], n[2], t[1].fired, t[1].made, c[2], c[3]));
            }
        }
        return o.append(String.format("%n}}")).toString();
    }

    public static void main(String[] args) {
        Locale.setDefault(Locale.ROOT);
        final BenchHive.Shooter s1 = BenchHive.buildShooter1();
        BenchHive.cur = s1;
        final BenchHive.Shooter s2 = BenchHive.tuneFixed(new ArrayList<>());
        if (args.length > 0 && args[0].equals("--json")) {
            System.out.println(json(s2));
            return;
        }
        System.out.printf("The rule: fire only when the distance you look up is in your shot table AND (GhostShot is off OR s.valid OR the robot is parked). MADE-UP shooters, steady driving, %d chances at each spot of a %.0f in grid. Simulated, not a robot.%n", SHOTS, STEP);
        System.out.println("fired = share of the chances the rule lets through; scored = share of the fired shots that clear the opening; a skipped chance is not a miss. off looks up the real x, y; on looks up s.x, s.y.");
        System.out.println("right, left = across the field; toward, away = up the field to the HIVE's side, and back. The spots cover the field in front of the red HIVE's raised CELL and beside the frame.");
        System.out.println("makes per 100 chances: a skipped chance is no make (the landing page's map shows this spot by spot). every chance fired = no rule at all.");
        table(s2, "one wheel speed, only the hood follows the distance (the page's shooter)");
        table(s1, "wheel speed and hood both follow the distance");
    }
}
