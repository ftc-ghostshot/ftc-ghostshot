package ghostshot;

import static org.junit.jupiter.api.Assertions.*;

import java.lang.management.ManagementFactory;
import java.util.Random;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Tests for the one-line API GhostShot.lead(). Synthetic data and an injected clock only. */
class GhostShotLeadTest {

    private static final double GX = 57.0, GY = 55.0;
    private static final double T = 0.55;

    @BeforeEach
    void fresh() {
        GhostShot.reset();
        GhostShot.enabled = true;
        GhostShot.flightSeconds = T;
        GhostShot.jumpResets = 0;
    }

    private static long ns(double seconds) {
        return Math.round(seconds * 1e9);
    }

    /** Drive at constant velocity (vx, vy) at loop period dt for secs seconds; returns the last shot (copied). */
    private static double[] drive(double x0, double y0, double vx, double vy, double dt, double secs) {
        double[] out = null;
        for (double t = 0; t <= secs + 1e-9; t += dt) {
            GhostShot.Shot a = GhostShot.lead(x0 + vx * t, y0 + vy * t, GX, GY, ns(t));
            out = new double[] {a.x, a.y, a.valid ? 1 : 0, x0 + vx * t, y0 + vy * t};
        }
        return out;
    }

    @Test
    void constantVelocityLeadsByVelocityTimesFlight() {
        for (double dt : new double[] {0.005, 0.01, 0.02, 0.05}) {
            GhostShot.reset();
            double[] r = drive(80, 10, 30, -12, dt, 1.0);
            assertEquals(1.0, r[2], 0.0, "valid at dt " + dt);
            assertEquals(r[3] + 30 * T, r[0], 1e-6, "x at dt " + dt);
            assertEquals(r[4] - 12 * T, r[1], 1e-6, "y at dt " + dt);
        }
    }

    @Test
    void shotFieldsAreConsistent() {
        drive(80, 10, 30, 0, 0.02, 1.0);
        GhostShot.Shot a = GhostShot.lead(80 + 30 * 1.02, 10, GX, GY, ns(1.02));
        assertEquals(Math.hypot(GX - a.x, GY - a.y), a.distance, 1e-9);
        assertEquals(Math.atan2(GY - a.y, GX - a.x), a.angle, 1e-9);
        assertEquals(T, a.flightTime, 0.0);
    }

    @Test
    void parkedReturnsExactlyTheInput() {
        for (int i = 0; i < 100; i++) {
            GhostShot.Shot a = GhostShot.lead(80.123456, 10.654321, GX, GY, ns(i * 0.02));
            assertEquals(80.123456, a.x, 0.0);
            assertEquals(10.654321, a.y, 0.0);
            assertFalse(a.valid);
        }
    }

    @Test
    void parkedWithJitterAlmostNeverMoves() {
        Random r = new Random(5);
        int moved = 0;
        double worst = 0;
        int n = 5000;
        for (int i = 0; i < n; i++) {
            double x = 80 + r.nextGaussian() * 0.1, y = 10 + r.nextGaussian() * 0.1;
            GhostShot.Shot a = GhostShot.lead(x, y, GX, GY, ns(i * 0.02 * (0.8 + 0.4 * r.nextDouble())));
            double d = Math.hypot(a.x - x, a.y - y);
            if (d > 0) {
                moved++;
                worst = Math.max(worst, d);
            }
        }
        assertTrue(moved < n * 0.05, "moved " + moved + " of " + n);
        assertTrue(worst < 1.5, "worst shift " + worst);
    }

    @Test
    void disabledReturnsTheInput() {
        drive(80, 10, 30, 0, 0.02, 1.0);
        GhostShot.enabled = false;
        GhostShot.Shot a = GhostShot.lead(110.6, 10, GX, GY, ns(1.02));
        assertEquals(110.6, a.x, 0.0);
        assertEquals(10, a.y, 0.0);
        assertFalse(a.valid);
        GhostShot.enabled = true;
        a = GhostShot.lead(111.2, 10, GX, GY, ns(1.04));
        assertTrue(a.valid, "history keeps filling while disabled, so enabling mid-drive leads at once");
        assertEquals(111.2 + 30 * T, a.x, 1e-6);
    }

    @Test
    void firstCallsAndLongGapsReturnTheInput() {
        GhostShot.Shot a = GhostShot.lead(80, 10, GX, GY, ns(0));
        assertEquals(80, a.x, 0.0);
        a = GhostShot.lead(80.6, 10, GX, GY, ns(0.02));
        assertEquals(80.6, a.x, 0.0);
        drive(80, 10, 30, 0, 0.02, 1.0);
        // gap of 0.3 s: start over
        a = GhostShot.lead(130, 10, GX, GY, ns(1.3));
        assertEquals(130, a.x, 0.0);
        assertFalse(a.valid);
        a = GhostShot.lead(130.6, 10, GX, GY, ns(1.32));
        assertEquals(130.6, a.x, 0.0);
    }

    @Test
    void clockGoingBackwardsStartsOver() {
        drive(80, 10, 30, 0, 0.02, 1.0);
        GhostShot.Shot a = GhostShot.lead(200, 10, GX, GY, ns(0.5));
        assertEquals(200, a.x, 0.0);
    }

    @Test
    void badInputReturnsTheInputAndDoesNotPoisonTheHistory() {
        drive(80, 10, 30, 0, 0.02, 0.6);
        double[] bad = {Double.NaN, Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY};
        for (double b : bad) {
            GhostShot.Shot a = GhostShot.lead(b, 10, GX, GY, ns(0.62));
            assertTrue(Double.isNaN(a.x) || Double.isInfinite(a.x));
            a = GhostShot.lead(80, b, GX, GY, ns(0.62));
            assertEquals(80, a.x, 0.0);
            a = GhostShot.lead(80, 10, b, GY, ns(0.62));
            assertEquals(80, a.x, 0.0);
            assertFalse(a.valid);
        }
        GhostShot.flightSeconds = Double.NaN;
        assertFalse(GhostShot.lead(80, 10, GX, GY, ns(0.64)).valid);
        GhostShot.flightSeconds = 99;
        assertFalse(GhostShot.lead(80, 10, GX, GY, ns(0.66)).valid);
        GhostShot.flightSeconds = T;
        // goal exactly at the position
        assertFalse(GhostShot.lead(GX, GY, GX, GY, ns(0.68)).valid);
        // history still fine: continue driving
        GhostShot.reset();
        double[] r = drive(80, 10, 30, 0, 0.02, 1.0);
        assertEquals(r[3] + 30 * T, r[0], 1e-6);
    }

    @Test
    void sixInchJumpMidDriveRestartsTheHistoryAndRecoversWithinAboutADozenLoops() {
        double vx = 30;
        double dt = 0.02;
        int jumpAt = 60;
        for (int i = 0; i < 160; i++) {
            double t = i * dt;
            double px = 70 + vx * t + (i >= jumpAt ? 6.0 : 0.0);
            GhostShot.Shot a = GhostShot.lead(px, 10, GX, GY, ns(t));
            if (i == jumpAt) {
                assertFalse(a.valid, "no lead on the jump sample itself");
            }
            if (i > jumpAt && a.valid) {
                assertEquals(vx * T, a.x - px, 0.05, "never a wrong lead, i=" + i);
            }
            if (i >= jumpAt + 8) {
                assertTrue(a.valid, "lead is back, i=" + i);
            }
        }
        assertEquals(1, GhostShot.jumpResets);
    }

    @Test
    void aSingleBadReadingCostsAFewLoopsButNeverGivesAWildLead() {
        for (int i = 0; i < 100; i++) {
            double t = i * 0.02;
            double px = 70 + 30 * t + (i == 40 ? 6.0 : 0.0);
            GhostShot.Shot a = GhostShot.lead(px, 10, GX, GY, ns(t));
            if (i > 40 && a.valid) {
                assertTrue(Math.abs(a.x - px) < 30 * T + 1.0, "i=" + i + " shift " + (a.x - px));
            }
            if (i >= 50) {
                assertTrue(a.valid, "i=" + i);
                assertEquals(30 * T, a.x - px, 0.05, "i=" + i);
            }
        }
    }

    @Test
    void jumpsFasterThanAnyRobotAreCaughtAndRestartTheHistory() {
        // {loop, speed, jump}: each jump implies more than 3 goal-distances per second
        double[][] cases = {{0.01, 10, 6}, {0.01, 60, 6}, {0.05, 10, 12}, {0.05, 60, 12}};
        for (double[] c : cases) {
            GhostShot.reset();
            GhostShot.jumpResets = 0;
            int n = (int) (1.2 / c[0]);
            for (int i = 0; i < n; i++) {
                double px = 70 + c[1] * i * c[0] + (i >= n / 2 ? c[2] : 0.0);
                GhostShot.lead(px, 10, GX, GY, ns(i * c[0]));
            }
            assertEquals(1, GhostShot.jumpResets, "dt " + c[0] + " v " + c[1]);
        }
    }

    @Test
    void aSmallerJumpIsNotRestartedAndOverLeadsForAtMostAFewLoops() {
        // 6 in at 50 ms and 10 in/s is 120 in/s: below the absurd-speed limit. The line fit goes bad and the noise test
        // switches the lead off or lets one or two loops over-lead (by 14 in here); it is over within the window.
        GhostShot.reset();
        int bad = 0;
        for (int i = 0; i < 24; i++) {
            double px = 70 + 10 * i * 0.05 + (i >= 12 ? 6.0 : 0.0);
            GhostShot.Shot a = GhostShot.lead(px, 10, GX, GY, ns(i * 0.05));
            if (i >= 12 && a.valid && (a.x - px) > 10 * T + 3.0) {
                bad++;
            }
        }
        assertTrue(bad <= 3, "loops with an over-lead: " + bad);
    }

    @Test
    void callingTwiceInOneLoopChangesNothing() {
        GhostShot.Shot a1 = null;
        double[] once = new double[60];
        for (int i = 0; i < 60; i++) {
            a1 = GhostShot.lead(70 + 25 * i * 0.02, 10 + 5 * i * 0.02, GX, GY, ns(i * 0.02));
            once[i] = a1.x;
        }
        GhostShot.reset();
        for (int i = 0; i < 60; i++) {
            GhostShot.lead(70 + 25 * i * 0.02, 10 + 5 * i * 0.02, GX, GY, ns(i * 0.02));
            GhostShot.Shot b = GhostShot.lead(70 + 25 * i * 0.02, 10 + 5 * i * 0.02, GX, GY, ns(i * 0.02 + 0.0004));
            assertEquals(once[i], b.x, 1e-12, "i=" + i);
        }
    }

    @Test
    void slowLocalizerWithRepeatedPositionsGivesTheSameEstimate() {
        // localizer updates every 20 ms, loop runs every 5 ms and repeats the last position
        double lastX = 0;
        GhostShot.Shot a = null;
        for (int i = 0; i <= 400; i++) {
            double t = i * 0.005;
            if (i % 4 == 0) {
                lastX = 70 + 30 * t;
            }
            a = GhostShot.lead(lastX, 10, GX, GY, ns(t));
        }
        assertEquals(lastX + 30 * T, a.x, 1e-6);
    }

    @Test
    void unitsDoNotMatter() {
        double[] in = drive(80, 10, 30, -12, 0.02, 1.0);
        double shiftInches = in[0] - in[3];
        // same motion in millimetres and metres: only the numbers change
        for (double u : new double[] {25.4, 0.0254}) {
            GhostShot.reset();
            double lastShift = 0;
            double lastX = 0;
            for (double t = 0; t <= 1.0 + 1e-9; t += 0.02) {
                GhostShot.Shot a = GhostShot.lead((80 + 30 * t) * u, (10 - 12 * t) * u, GX * u, GY * u, ns(t));
                lastShift = a.x - (80 + 30 * t) * u;
                lastX = a.x;
            }
            assertEquals(shiftInches * u, lastShift, 1e-9 * Math.max(1, u * 100), "unit factor " + u);
            assertTrue(lastX != 0);
        }
    }

    @Test
    void acceleratingRobotIsTrackedWithAShortLag() {
        // a straight line over the last ~0.08 s is late by about half that time times the acceleration
        // (60 in/s^2 x 0.04 s = 2.4 in/s = 1.3 in of lead); it is never ahead of the robot
        double a = 60;
        double dt = 0.02;
        double last = 0;
        for (int i = 0; i <= 60; i++) {
            double t = i * dt;
            double px = 70 + 0.5 * a * t * t;
            GhostShot.Shot s = GhostShot.lead(px, 10, GX, GY, ns(t));
            last = s.x - px;
            if (t > 0.4) {
                assertTrue(last <= a * t * T + 1e-6 && last > a * t * T - 1.6, "t " + t + " lead " + last);
            }
        }
        assertTrue(last > 0);
    }

    @Test
    void turretPivotOnATurningRobotIsFollowed() {
        // the robot drives at 30 in/s while turning 1.5 rad/s; the pivot is 2.5 in behind the centre
        double off = -2.5;
        double w = 1.5;
        double dt = 0.01;
        double worst = 0;
        for (int i = 0; i <= 150; i++) {
            double t = i * dt;
            double h = 1.4 + w * t;
            double px = 70 + 30 * t + off * Math.cos(h);
            double py = 10 + off * Math.sin(h);
            double vx = 30 - off * w * Math.sin(h);
            double vy = off * w * Math.cos(h);
            GhostShot.Shot s = GhostShot.lead(px, py, GX, GY, ns(t));
            if (t > 0.5) {
                worst = Math.max(worst, Math.hypot(s.x - px - vx * T, s.y - py - vy * T));
            }
        }
        assertTrue(worst < 0.1, "worst error " + worst);
    }

    @Test
    void noisyJitteryLoopsStayCloseToTheTrueLead() {
        Random r = new Random(11);
        for (double dt : new double[] {0.005, 0.01, 0.02, 0.05}) {
            GhostShot.reset();
            double t = 0;
            double sum = 0;
            int n = 0;
            for (int i = 0; i < 400; i++) {
                t += dt * (0.75 + 0.5 * r.nextDouble());
                double px = Math.round((70 + 40 * t + r.nextGaussian() * 0.1) / 0.01) * 0.01;
                double py = Math.round((10 + r.nextGaussian() * 0.1) / 0.01) * 0.01;
                GhostShot.Shot s = GhostShot.lead(px, py, GX, GY, ns(t));
                if (t > 0.6) {
                    double e = (s.x - px) - 40 * T;
                    sum += e * e;
                    n++;
                }
            }
            double rms = Math.sqrt(sum / n);
            assertTrue(rms < 2.5, "rms lead error " + rms + " at dt " + dt);
        }
    }

    @Test
    void absurdSpeedIsNotBelieved() {
        // circling the goal at radius 50 with 400 units/s: far more than 3 goal-distances per second
        for (int i = 0; i < 60; i++) {
            double ang = i * 0.02 * 8.0;
            double px = GX + 50 * Math.cos(ang), py = GY + 50 * Math.sin(ang);
            GhostShot.Shot s = GhostShot.lead(px, py, GX, GY, ns(i * 0.02));
            assertEquals(px, s.x, 0.0, "i=" + i);
            assertEquals(py, s.y, 0.0, "i=" + i);
        }
    }

    @Test
    void returnsTheSameObjectAndNeverThrows() {
        assertSame(GhostShot.lead(1, 2, GX, GY, ns(0)), GhostShot.lead(3, 4, GX, GY, ns(0.01)));
        Random r = new Random(9);
        double[] pool = {0, -0.0, 1e300, -1e300, Double.NaN, Double.MAX_VALUE, Double.MIN_VALUE, Double.POSITIVE_INFINITY, 1, -1};
        long t = 0;
        for (int i = 0; i < 50000; i++) {
            t += r.nextInt(40_000_000) - 5_000_000;
            double[] v = new double[4];
            for (int k = 0; k < 4; k++) {
                v[k] = r.nextInt(3) == 0 ? pool[r.nextInt(pool.length)] : (r.nextDouble() - 0.3) * 300;
            }
            GhostShot.Shot a = GhostShot.lead(v[0], v[1], v[2], v[3], t);
            if (a.valid) {
                assertTrue(Double.isFinite(a.x) && Double.isFinite(a.y) && Double.isFinite(a.angle));
            }
        }
    }

    @Test
    void noAllocationPerCall() {
        java.lang.management.ThreadMXBean bean = ManagementFactory.getThreadMXBean();
        if (!(bean instanceof com.sun.management.ThreadMXBean)) {
            return; // not measurable on this JVM
        }
        com.sun.management.ThreadMXBean sun = (com.sun.management.ThreadMXBean) bean;
        long id = Thread.currentThread().getId();
        for (int i = 0; i < 5000; i++) {
            GhostShot.lead(70 + 30 * i * 0.02, 10 + i * 0.001, GX, GY, ns(i * 0.02));
        }
        long before = sun.getThreadAllocatedBytes(id);
        for (int i = 5000; i < 55000; i++) {
            GhostShot.lead(70 + 30 * i * 0.02, 10 + i * 0.001, GX, GY, ns(i * 0.02));
        }
        long used = sun.getThreadAllocatedBytes(id) - before;
        assertTrue(used < 20000, "allocated " + used + " bytes in 50000 calls");
    }

    @Test
    void instanceApiStillWorksWithAnExactVelocity() {
        GhostShot s = new GhostShot(0.5);
        GhostShot.Shot a = s.adjust(10, 10, 20, -8, 40, 100);
        assertEquals(20, a.x, 1e-12);
        assertEquals(6, a.y, 1e-12);
    }

    @Test
    void feedingItsOwnOutputBackInDoesNotRunAway() {
        // a team keeps x, y in fields and writes the shifted position back without re-reading the localizer
        double x = 70, y = 10;
        double firstShift = 0;
        for (int i = 0; i < 300; i++) {
            if (i < 40) {
                x = 70 + 30 * i * 0.02; // fresh localizer reading while driving
                y = 10;
            }
            // from i = 40 on the fields are NOT refreshed any more: the output is fed back as the next input
            GhostShot.Shot s = GhostShot.lead(x, y, GX, GY, ns(i * 0.02));
            if (i == 39) {
                firstShift = s.x - x;
                assertTrue(firstShift > 10, "leading while driving");
            }
            x = s.x;
            y = s.y;
            if (i >= 40) {
                assertTrue(Math.abs(x - (70 + 30 * 39 * 0.02)) <= firstShift + 1e-9, "i=" + i + " x=" + x);
            }
        }
    }

    @Test
    void feedingItsOwnOutputBackInWhileParkedStaysPut() {
        double x = 80, y = 10;
        for (int i = 0; i < 200; i++) {
            GhostShot.Shot s = GhostShot.lead(x, y, GX, GY, ns(i * 0.02));
            x = s.x;
            y = s.y;
        }
        assertEquals(80, x, 0.0);
        assertEquals(10, y, 0.0);
    }
}
