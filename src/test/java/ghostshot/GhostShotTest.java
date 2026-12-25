package ghostshot;

import static org.junit.jupiter.api.Assertions.*;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.Random;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** Synthetic data only. */
class GhostShotTest {

    private static final double TX = 40.0, TY = 100.0;

    /** Drag-free ball released at (lx,ly) with ground velocity (gx,gy), flying for t. */
    private static double[] land(double lx, double ly, double gx, double gy, double t) {
        return new double[] {lx + gx * t, ly + gy * t};
    }

    @Test
    void zeroVelocityReturnsInputExactly() {
        GhostShot s = new GhostShot(0.5);
        Random r = new Random(1);
        for (int i = 0; i < 2000; i++) {
            double x = r.nextDouble() * 140, y = r.nextDouble() * 140;
            GhostShot.Shot a = s.adjust(x, y, 0.0, 0.0, TX, TY);
            assertTrue(a.valid);
            assertEquals(Double.doubleToLongBits(x), Double.doubleToLongBits(a.x));
            assertEquals(Double.doubleToLongBits(y), Double.doubleToLongBits(a.y));
        }
    }

    @Test
    void zeroVelocityExactWithTableAndFunctionAndDelay() {
        GhostShot t = new GhostShot(new double[] {20, 80}, new double[] {0.3, 0.6}).releaseDelay(0.1);
        GhostShot f = new GhostShot(d -> 0.2 + 0.004 * d).releaseDelay(0.05);
        GhostShot.Shot a = t.adjust(12.25, 33.25, 0, 0, TX, TY);
        assertEquals(12.25, a.x, 0.0);
        assertEquals(33.25, a.y, 0.0);
        a = f.adjust(12.25, 33.25, 0, 0, TX, TY);
        assertEquals(12.25, a.x, 0.0);
        assertEquals(33.25, a.y, 0.0);
    }

    @Test
    void constantFlightTimeMovesParkedPositionByVelocityTimesTime() {
        GhostShot s = new GhostShot(0.5);
        GhostShot.Shot a = s.adjust(10, 10, 20, -8, TX, TY);
        assertTrue(a.valid);
        assertEquals(10 + 20 * 0.5, a.x, 1e-12);
        assertEquals(10 - 8 * 0.5, a.y, 1e-12);
        assertEquals(1, a.iterations);
        assertEquals(Math.hypot(TX - a.x, TY - a.y), a.distance, 1e-12);
        assertEquals(Math.atan2(TY - a.y, TX - a.x), a.angle, 1e-12);
    }

    @Test
    void dragFreeBallLandsOnTargetWithDistanceDependentFlightTime() {
        // Stand-still shot at distance d flies for ft(d) and lands exactly d away (drag-free
        // model). Moving ball: ground velocity = u + (T - S)/ft(|T-S|).
        GhostShot s = new GhostShot(d -> 0.20 + 0.004 * d);
        Random r = new Random(2);
        double worst = 0;
        for (int i = 0; i < 5000; i++) {
            double x = r.nextDouble() * 100, y = r.nextDouble() * 60;
            double vx = (r.nextDouble() - 0.5) * 120, vy = (r.nextDouble() - 0.5) * 120;
            GhostShot.Shot a = s.adjust(x, y, vx, vy, TX, TY);
            assertTrue(a.valid, "should converge");
            double t = 0.20 + 0.004 * a.distance;
            double relX = (TX - a.x) / t, relY = (TY - a.y) / t;
            double[] p = land(x, y, vx + relX, vy + relY, t);
            worst = Math.max(worst, Math.hypot(p[0] - TX, p[1] - TY));
        }
        assertTrue(worst < 1e-3, "worst landing error " + worst);
    }

    @Test
    void releaseDelayAndTurningOffsetMatchRigidBodyMotion() {
        double delay = 0.08, f = -2.5, l = 1.5;
        GhostShot s = new GhostShot(0.55).releaseDelay(delay).launcherOffset(f, l);
        Random r = new Random(3);
        for (int i = 0; i < 2000; i++) {
            double x = r.nextDouble() * 100, y = r.nextDouble() * 60;
            double h = r.nextDouble() * 6.28;
            double vx = (r.nextDouble() - 0.5) * 80, vy = (r.nextDouble() - 0.5) * 80;
            double w = (r.nextDouble() - 0.5) * 6;
            GhostShot.Shot a = s.adjust(x, y, h, vx, vy, w, TX, TY);
            assertTrue(a.valid);
            // Rigid body: launcher position at time t is p + v t + R(h + w t) r
            double ax = launcherX(x, vx, h, w, f, l, delay), ay = launcherY(y, vy, h, w, f, l, delay);
            double e = 1e-6;
            double ux = (launcherX(x, vx, h, w, f, l, delay + e) - launcherX(x, vx, h, w, f, l, delay - e)) / (2 * e);
            double uy = (launcherY(y, vy, h, w, f, l, delay + e) - launcherY(y, vy, h, w, f, l, delay - e)) / (2 * e);
            double t = 0.55;
            double relX = (TX - a.x) / t, relY = (TY - a.y) / t;
            double[] p = land(ax, ay, ux + relX, uy + relY, t);
            assertEquals(0.0, Math.hypot(p[0] - TX, p[1] - TY), 1e-4);
        }
    }

    private static double launcherX(double x, double vx, double h, double w, double f, double l, double t) {
        double hh = h + w * t;
        return x + vx * t + Math.cos(hh) * f - Math.sin(hh) * l;
    }

    private static double launcherY(double y, double vy, double h, double w, double f, double l, double t) {
        double hh = h + w * t;
        return y + vy * t + Math.sin(hh) * f + Math.cos(hh) * l;
    }

    @Test
    void strafeLeftAndRightMirror() {
        GhostShot s = new GhostShot(0.5);
        GhostShot.Shot l = s.adjust(0, 0, -30, 0, 0, 80);
        double lx = l.x, ly = l.y, la = l.angle;
        GhostShot.Shot r = s.adjust(0, 0, 30, 0, 0, 80);
        assertEquals(-lx, r.x, 1e-12);
        assertEquals(ly, r.y, 1e-12);
        assertEquals(Math.PI / 2 - (la - Math.PI / 2), r.angle, 1e-12);
    }

    @Test
    void badInputGivesUnshiftedInvalid() {
        GhostShot s = new GhostShot(0.5);
        double[] bad = {Double.NaN, Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY};
        for (double b : bad) {
            for (int k = 0; k < 6; k++) {
                double[] v = {10, 20, 5, 5, TX, TY};
                v[k] = b;
                GhostShot.Shot a = s.adjust(v[0], v[1], v[2], v[3], v[4], v[5]);
                assertFalse(a.valid, "arg " + k + " = " + b);
                if (k > 1) {
                    assertEquals(10, a.x, 0.0);
                    assertEquals(20, a.y, 0.0);
                }
            }
        }
        GhostShot.Shot a = s.adjust(10, 20, 5000, 0, TX, TY); // absurd speed
        assertFalse(a.valid);
        assertEquals(10, a.x, 0.0);
        assertEquals(20, a.y, 0.0);
    }

    @Test
    void noConvergenceIsInvalidAndUnshifted() {
        // Flight time grows 0.05 s per unit of distance and the robot closes on the target at 60
        // units/s: slope x speed = 3 > 1, so the fixed-point iteration diverges (a fixed point
        // exists at t = 1.25 s but the iteration cannot find it). It must say so, not guess.
        GhostShot s = new GhostShot(d -> 0.05 * d);
        GhostShot.Shot b = s.adjust(40, 0, 0, 60, TX, TY);
        assertFalse(b.valid);
        assertEquals(40, b.x, 0.0);
        assertEquals(0, b.y, 0.0);
        // Same shape of function, gentler slope: converges.
        GhostShot ok = new GhostShot(d -> 0.005 * d);
        assertTrue(ok.adjust(40, 0, 0, 60, TX, TY).valid);
    }

    @Test
    void flightTimeOutsideRangeIsInvalid() {
        GhostShot neg = new GhostShot(d -> -0.1);
        assertFalse(neg.adjust(1, 1, 1, 1, TX, TY).valid);
        GhostShot nan = new GhostShot(d -> Double.NaN);
        assertFalse(nan.adjust(1, 1, 1, 1, TX, TY).valid);
        GhostShot huge = new GhostShot(d -> 99.0);
        assertFalse(huge.adjust(1, 1, 1, 1, TX, TY).valid);
    }

    @Test
    void offsetWithSixArgCallIsInvalidNotSilentlyWrong() {
        GhostShot s = new GhostShot(0.5).launcherOffset(3, 0);
        assertFalse(s.adjust(10, 10, 5, 5, TX, TY).valid);
        assertTrue(s.adjust(10, 10, 0.0, 5, 5, 0.0, TX, TY).valid);
    }

    @Test
    void neverThrowsOnFuzz() {
        GhostShot s = new GhostShot(new double[] {10, 50, 100}, new double[] {0.3, 0.5, 0.7})
                .releaseDelay(0.05).launcherOffset(-2, 1);
        Random r = new Random(4);
        double[] pool = {0, -0.0, 1e-300, 1e300, -1e300, Double.NaN, Double.MAX_VALUE,
            Double.MIN_VALUE, Double.POSITIVE_INFINITY, 1, -1, 1e9};
        for (int i = 0; i < 20000; i++) {
            double[] v = new double[8];
            for (int k = 0; k < 8; k++) {
                v[k] = r.nextInt(3) == 0 ? pool[r.nextInt(pool.length)] : (r.nextDouble() - 0.5) * 300;
            }
            GhostShot.Shot a = s.adjust(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7]);
            if (a.valid) {
                assertTrue(Double.isFinite(a.x) && Double.isFinite(a.y) && Double.isFinite(a.angle));
            }
        }
    }

    @Test
    void reusesOneShotObject() {
        GhostShot s = new GhostShot(0.5);
        assertSame(s.adjust(1, 2, 3, 4, TX, TY), s.adjust(5, 6, 7, 8, TX, TY));
    }

    @Test
    void tableInterpolatesAndClamps() {
        GhostShot s = new GhostShot(new double[] {20, 60}, new double[] {0.30, 0.50});
        assertEquals(0.30, s.adjust(TX, TY - 5, 0, 0, TX, TY).flightTime, 1e-12);   // below range
        assertEquals(0.40, s.adjust(TX, TY - 40, 0, 0, TX, TY).flightTime, 1e-12);  // midpoint
        assertEquals(0.50, s.adjust(TX, TY - 90, 0, 0, TX, TY).flightTime, 1e-12);  // above range
    }

    @Test
    void badSettingsThrowAtInitOnly() {
        assertThrows(IllegalArgumentException.class, () -> new GhostShot(-1));
        assertThrows(IllegalArgumentException.class, () -> new GhostShot(Double.NaN));
        assertThrows(IllegalArgumentException.class, () -> new GhostShot(new double[] {1, 1}, new double[] {.1, .2}));
        assertThrows(IllegalArgumentException.class, () -> new GhostShot(0.5).releaseDelay(-1));
        assertThrows(IllegalArgumentException.class, () -> new GhostShot((java.util.function.DoubleUnaryOperator) null));
    }

    @Test
    void flightTimeHelperMatchesBallistics() {
        // launch at 45 deg, target 1.0 m higher and 3.0 m away, SI units.
        double d = 3.0, h = 1.0, a = Math.toRadians(45);
        double t = GhostShot.flightTime(d, a, h, GhostShot.G_METERS);
        // integrate: x = v cos(a) t = d  ->  v = d / (t cos a); z = v sin(a) t - g t^2 / 2 must equal h
        double v = d / (t * Math.cos(a));
        double z = v * Math.sin(a) * t - 0.5 * GhostShot.G_METERS * t * t;
        assertEquals(h, z, 1e-9);
        assertTrue(Double.isNaN(GhostShot.flightTime(1.0, Math.toRadians(10), 5.0, GhostShot.G_METERS)));
    }

    @Test
    void convergesQuicklyForRealisticTable() {
        GhostShot s = new GhostShot(d -> 0.25 + 0.0045 * d);
        GhostShot.Shot a = s.adjust(60, 10, 60, 0, 57, 55);
        assertTrue(a.valid);
        assertTrue(a.iterations <= 6, "iterations " + a.iterations);
    }

    @Test
    void coreIsOneFileAndOptionalFitIsOneMoreWithOnlyJavaImports() throws IOException {
        Path src = Paths.get("src/main/java");
        try (Stream<Path> w = Files.walk(src)) {
            List<Path> files = w.filter(p -> p.toString().endsWith(".java")).collect(Collectors.toList());
            assertEquals(2, files.size(), "GhostShot.java plus optional GhostFit.java: " + files);
            for (Path f : files) {
                String text = new String(Files.readAllBytes(f), StandardCharsets.UTF_8);
                for (String line : text.split("\\n")) {
                    if (line.startsWith("import ")) {
                        assertTrue(line.startsWith("import java."), f + ": " + line);
                    }
                }
                if (f.getFileName().toString().equals("GhostShot.java")) {
                    assertFalse(text.contains("GhostFit"), "core must not depend on the optional file");
                }
            }
        }
    }
}
