package ghostshot;

import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * What lead() does right after the robot stops, reverses, starts, turns, or the localizer stalls.
 * Synthetic motion only. Error = |shift applied - shift a perfect estimator would apply|, in the unit of
 * the positions (inches here), for a goal 60 away and the default 0.55 s flight time. For a stop the perfect
 * shift is zero, so the error is simply the shift still applied.
 *
 * <p>Run {@code main} (after compiling) to print the whole table; the tests assert the limits.
 */
public class BrakeTest {
    static final double T = 0.55;
    static final double STEP = 0.0005; // trajectory resolution, seconds
    static final double T0 = -1.2, T1 = 1.0;
    static final long BASE = 5_000_000_000L;

    /** A path built from a velocity profile. */
    interface Vel {
        void at(double t, double[] out);
    }

    static final class Path {
        final double[] px, py, vx, vy;

        Path(Vel v) {
            int n = (int) Math.round((T1 - T0) / STEP) + 2;
            px = new double[n];
            py = new double[n];
            vx = new double[n];
            vy = new double[n];
            double[] o = new double[2];
            double x = 0, y = 0;
            // integrate from T0, then shift so that the position at t = 0 is the origin
            for (int i = 0; i < n; i++) {
                v.at(T0 + i * STEP, o);
                vx[i] = o[0];
                vy[i] = o[1];
                px[i] = x;
                py[i] = y;
                x += o[0] * STEP;
                y += o[1] * STEP;
            }
            int i0 = (int) Math.round(-T0 / STEP);
            double ox = px[i0], oy = py[i0];
            for (int i = 0; i < n; i++) {
                px[i] -= ox;
                py[i] -= oy;
            }
        }

        int idx(double t) {
            return Math.max(0, Math.min(px.length - 1, (int) Math.round((t - T0) / STEP)));
        }
    }

    /** Result per "after" time: worst error over runs. */
    static double[] worst(Path path, double[] after, double dt, double noise, double localizerPeriod, double freezeAt, double freezeLen,
                          double[] sinceTruth, int runs) {
        double[] worst = new double[after.length];
        for (int run = 0; run < runs; run++) {
            Random r = new Random(run);
            GhostShot.reset();
            double t = T0 + r.nextDouble() * dt;
            double phase = r.nextDouble() * localizerPeriod;
            double lastX = 0, lastY = 0, lastUpdate = -1e9;
            while (t < after[after.length - 1] + 2 * dt) {
                double mx, my;
                if (localizerPeriod <= 0) {
                    mx = Math.rint((path.px[path.idx(t)] + noise * r.nextGaussian()) / 0.01) * 0.01;
                    my = Math.rint((path.py[path.idx(t)] + noise * r.nextGaussian()) / 0.01) * 0.01;
                    if (freezeLen > 0 && t >= freezeAt && t < freezeAt + freezeLen) {
                        mx = lastX;
                        my = lastY;
                    } else {
                        lastX = mx;
                        lastY = my;
                    }
                } else {
                    double tu = Math.floor((t - phase) / localizerPeriod) * localizerPeriod + phase;
                    if (tu != lastUpdate) {
                        lastUpdate = tu;
                        lastX = Math.rint((path.px[path.idx(tu)] + noise * r.nextGaussian()) / 0.01) * 0.01;
                        lastY = Math.rint((path.py[path.idx(tu)] + noise * r.nextGaussian()) / 0.01) * 0.01;
                    }
                    mx = lastX;
                    my = lastY;
                }
                GhostShot.Shot s = GhostShot.lead(mx, my, 0, 60, BASE + (long) (t * 1e9));
                int i = path.idx(t);
                double ex = (s.x - mx) - path.vx[i] * T, ey = (s.y - my) - path.vy[i] * T;
                double e = Math.hypot(ex, ey);
                for (int k = 0; k < after.length; k++) {
                    if (t >= after[k] && t < after[k] + dt * 1.3) {
                        worst[k] = Math.max(worst[k], e);
                    }
                }
                t += dt * (1 + 0.25 * (2 * r.nextDouble() - 1));
            }
        }
        return worst;
    }

    static Vel stop(double v, double a) {
        return (t, o) -> {
            double sp = t >= 0 ? 0 : (a > 1e6 ? v : Math.min(v, a * -t));
            o[0] = sp;
            o[1] = 0;
        };
    }

    static Vel reversal(double v, double a) {
        return (t, o) -> {
            o[0] = t < 0 ? v : (a > 1e6 ? -v : Math.max(-v, v - a * t));
            o[1] = 0;
        };
    }

    static Vel start(double v, double a) {
        return (t, o) -> {
            o[0] = t < 0 ? 0 : Math.min(v, a * t);
            o[1] = 0;
        };
    }

    static Vel turn90(double v) {
        return (t, o) -> {
            o[0] = t < 0 ? v : 0;
            o[1] = t < 0 ? 0 : v;
        };
    }

    static Vel cruise(double v) {
        return (t, o) -> {
            o[0] = v;
            o[1] = 0;
        };
    }

    static final double[] AFTER = {0, 0.02, 0.06, 0.1, 0.15, 0.2, 0.3};

    static String header() {
        StringBuilder sb = new StringBuilder(String.format("%-52s", "case (worst of 40 runs; ms after the event ->)"));
        for (double a : AFTER) {
            sb.append(String.format("%7.0f", a * 1000));
        }
        return sb.toString();
    }

    static String row(String label, double[] w) {
        StringBuilder sb = new StringBuilder(String.format("%-52s", label));
        for (double x : w) {
            sb.append(String.format("%7.1f", x));
        }
        return sb.toString();
    }

    /** index of the AFTER column for the limit: 60 ms for 10 and 20 ms loops, 150 ms for 50 ms loops */
    static int limitCol(double dt) {
        return dt >= 0.05 ? 4 : 2;
    }

    // ---------------------------------------------------------------- the table (main) and the limits (tests)

    /** rms lead error over t in [from, to] seconds, 20 runs, loop-rate localizer, 0.01 quantisation. */
    static double rms(Path path, double dt, double noise, double from, double to) {
        double sum = 0;
        int n = 0;
        for (int run = 0; run < 20; run++) {
            Random r = new Random(100 + run);
            GhostShot.reset();
            double t = T0 + r.nextDouble() * dt;
            while (t < to) {
                int i = path.idx(t);
                double mx = Math.rint((path.px[i] + noise * r.nextGaussian()) / 0.01) * 0.01;
                double my = Math.rint((path.py[i] + noise * r.nextGaussian()) / 0.01) * 0.01;
                GhostShot.Shot s = GhostShot.lead(mx, my, 0, 60, BASE + (long) (t * 1e9));
                if (t >= from) {
                    double ex = (s.x - mx) - path.vx[i] * T, ey = (s.y - my) - path.vy[i] * T;
                    sum += ex * ex + ey * ey;
                    n++;
                }
                t += dt * (1 + 0.25 * (2 * r.nextDouble() - 1));
            }
        }
        return Math.sqrt(sum / n);
    }

    static Vel ramp(double a) {
        return (t, o) -> {
            o[0] = a * (t - T0);
            o[1] = 0;
        };
    }

    /** Steady and accelerating lead error for the current window: rms in inches, loops 5/10/20/50 ms, noise 0.02/0.05/0.1. */
    static void steady() {
        Path c = new Path(cruise(40));
        Path a = new Path(ramp(60));
        StringBuilder sb = new StringBuilder(String.format("window=%.2f  rms lead error, in (const 40 in/s | accelerating 60 in/s^2)%n", GhostShot.window));
        for (double nz : new double[] {0.02, 0.05, 0.1}) {
            sb.append(String.format("  noise %.2f:", nz));
            for (double dt : new double[] {0.005, 0.01, 0.02, 0.05}) {
                sb.append(String.format("  %.0fms %.2f|%.2f", dt * 1000, rms(c, dt, nz, -0.5, 0.0), rms(a, dt, nz, -0.5, 0.0)));
            }
            sb.append('\n');
        }
        System.out.print(sb);
    }

    /** One line per window setting: the worst stop error at the limit columns. */
    static void study() {
        double worstStop = 0, worstStopNoise0 = 0, worstStopNoise = 0;
        for (double v : new double[] {20, 40, 60}) {
            for (double a : new double[] {80, 150, 1e9}) {
                for (double nz : new double[] {0, 0.02}) {
                    for (double dt : new double[] {0.01, 0.02, 0.05}) {
                        double e = worst(new Path(stop(v, a)), AFTER, dt, nz, 0, 0, 0, null, 40)[limitCol(dt)];
                        worstStop = Math.max(worstStop, e);
                        if (nz == 0) {
                            worstStopNoise0 = Math.max(worstStopNoise0, e);
                        } else {
                            worstStopNoise = Math.max(worstStopNoise, e);
                        }
                    }
                }
            }
        }
        System.out.printf("window=%.2f minPoints=%d  worst stop error at limit columns: %.1f in (noise 0: %.1f, noise 0.02: %.1f)%n",
                GhostShot.window, GhostShot.minPoints, worstStop, worstStopNoise0, worstStopNoise);
    }

    public static void main(String[] args) {
        if (args.length > 0) {
            GhostShot.window = Double.parseDouble(args[0]);
            if (args.length > 1) {
                GhostShot.minPoints = Integer.parseInt(args[1]);
            }
            if (args.length > 2) {
                study();
                steady();
                return;
            }
        }
        System.out.println("Error (in) = |lead applied - perfect lead|; goal 60 in away; 0.55 s flight; limit 1.0 in at the 60 ms column (10, 20 ms loops) or 150 ms column (50 ms loops)");
        System.out.println(header());
        for (double v : new double[] {20, 40, 60}) {
            for (double a : new double[] {80, 150, 1e9}) {
                for (double nz : new double[] {0, 0.02}) {
                    for (double dt : new double[] {0.01, 0.02, 0.05}) {
                        System.out.println(row(String.format("stop v=%.0f brake=%s noise=%.2f loop=%.0fms", v, a > 1e6 ? "instant" : String.format("%.0f", a), nz, dt * 1000),
                                worst(new Path(stop(v, a)), AFTER, dt, nz, 0, 0, 0, null, 40)));
                    }
                }
            }
        }
        for (double v : new double[] {20, 40, 60}) {
            for (double a : new double[] {150, 1e9}) {
                for (double dt : new double[] {0.01, 0.02, 0.05}) {
                    System.out.println(row(String.format("reverse v=%.0f brake=%s noise=0.02 loop=%.0fms", v, a > 1e6 ? "instant" : String.format("%.0f", a), dt * 1000),
                            worst(new Path(reversal(v, a)), AFTER, dt, 0.02, 0, 0, 0, null, 40)));
                }
            }
            for (double dt : new double[] {0.01, 0.02}) {
                System.out.println(row(String.format("start v=%.0f accel=150 noise=0.02 loop=%.0fms", v, dt * 1000), worst(new Path(start(v, 150)), AFTER, dt, 0.02, 0, 0, 0, null, 40)));
                System.out.println(row(String.format("turn 90 deg v=%.0f noise=0.02 loop=%.0fms", v, dt * 1000), worst(new Path(turn90(v)), AFTER, dt, 0.02, 0, 0, 0, null, 40)));
                System.out.println(row(String.format("frozen 60 ms while driving v=%.0f loop=%.0fms (ms after freeze ENDS)", v, dt * 1000),
                        worst(new Path(cruise(v)), shifted(0.06), dt, 0.02, 0, 0.0, 0.06, null, 40)));
            }
            for (double[] lp : new double[][] {{0.02, 0.005}, {0.05, 0.01}}) {
                for (double a : new double[] {150, 1e9}) {
                    for (double nz : new double[] {0, 0.02}) {
                        System.out.println(row(String.format("stop v=%.0f brake=%s noise=%.2f localizer %.0f Hz loop=%.0fms", v, a > 1e6 ? "instant" : String.format("%.0f", a), nz, 1 / lp[0], lp[1] * 1000),
                                worst(new Path(stop(v, a)), AFTER, lp[1], nz, lp[0], 0, 0, null, 40)));
                    }
                }
            }
        }
    }

    static double[] shifted(double d) {
        double[] a = new double[AFTER.length];
        for (int i = 0; i < a.length; i++) {
            a[i] = AFTER[i] + d;
        }
        return a;
    }

    @Test
    void stopLimitsHoldAtLoopRateLocalizer() {
        StringBuilder bad = new StringBuilder();
        for (double v : new double[] {20, 40, 60}) {
            for (double a : new double[] {80, 150, 1e9}) {
                for (double nz : new double[] {0, 0.02}) {
                    for (double dt : new double[] {0.01, 0.02, 0.05}) {
                        double[] w = worst(new Path(stop(v, a)), AFTER, dt, nz, 0, 0, 0, null, 40);
                        double e = w[limitCol(dt)];
                        if (!(e < 1.0)) {
                            bad.append(String.format("v=%.0f a=%.0f noise=%.2f dt=%.0f: %.2f in%n", v, a, nz, dt * 1000, e));
                        }
                    }
                }
            }
        }
        assertTrue(bad.length() == 0, "shift still applied after a stop:\n" + bad);
    }

    @Test
    void afterAStopTheOldLeadIsGoneWithinAFewLoopsAtAnyLocalizerSpeed() {
        // a 50 Hz localizer under a 5 ms loop and a 20 Hz localizer under a 10 ms loop cannot know sooner than
        // about two localizer updates; require < 1 in after 4 updates (80 ms and 200 ms).
        double[][] lp = {{0.02, 0.005, 4}, {0.05, 0.01, 4}};
        StringBuilder bad = new StringBuilder();
        for (double[] l : lp) {
            for (double v : new double[] {20, 40, 60}) {
                for (double a : new double[] {150, 1e9}) {
                    for (double nz : new double[] {0, 0.02}) {
                        double[] w = worst(new Path(stop(v, a)), new double[] {l[0] * l[2]}, l[1], nz, l[0], 0, 0, null, 40);
                        if (!(w[0] < 1.0)) {
                            bad.append(String.format("localizer %.0f Hz v=%.0f a=%.0f noise=%.2f: %.2f in at %.0f ms%n", 1 / l[0], v, a, nz, w[0], l[0] * l[2] * 1000));
                        }
                    }
                }
            }
        }
        assertTrue(bad.length() == 0, bad.toString());
    }

    @Test
    void afterAReversalOrTurnOrStartTheLeadIsBackWithin300ms() {
        StringBuilder bad = new StringBuilder();
        Vel[] vs = {reversal(40, 150), reversal(40, 1e9), turn90(40), start(40, 150)};
        String[] names = {"reversal 150", "reversal instant", "turn 90", "start"};
        for (int i = 0; i < vs.length; i++) {
            double[] w = worst(new Path(vs[i]), new double[] {0.3, 0.35}, 0.02, 0.02, 0, 0, 0, null, 40);
            if (!(w[0] < 7.5 && w[1] < 7.5)) { // a smooth reversal at 150 in/s^2: the lead is late by about 4 in (window/2 + a loop) x acceleration x flight time, plus the wider gate for few points (7 in at 300 ms; was 4.9 in before the gate was widened to stop leading parked, jittery poses)
                bad.append(names[i]).append(" ").append(w[0]).append(" ").append(w[1]).append('\n');
            }
        }
        assertTrue(bad.length() == 0, bad.toString());
    }

    @Test
    void aFrozenReadingWhileDrivingRecoversAfterItEnds() {
        for (double dt : new double[] {0.01, 0.02}) {
            double[] w = worst(new Path(cruise(40)), new double[] {0.06 + 0.2}, dt, 0.02, 0, 0.0, 0.06, null, 40);
            assertTrue(w[0] < 3.0, "error 200 ms after a 60 ms freeze ended: " + w[0]);
        }
    }
}
