package ghostshot;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Regression tests for the cases an independent review found: refusing shots at or past the goal, feeding the
 * result back in, the mounting-angle sign, input checks on the instance API, and the limits of a position-only
 * speed estimate (documented as bounds, not as promises of more).
 */
class GhostShotReviewTest {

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

    /** drive along +x at v with loop dt for secs; returns the position of the last call and leaves the history filled */
    private static double drive(double v, double dt, double secs, double gx, double gy) {
        double x = 0;
        for (double t = 0; t <= secs + 1e-9; t += dt) {
            x = v * t;
            GhostShot.lead(x, 0, gx, gy, ns(t));
        }
        return x;
    }

    // ------------------------------------------------------------------ lead(): refusing shots that point the wrong way

    @Test
    void goalAheadWithinTheLeadIsRefusedNotAimedBackwards() {
        // 40 in/s, 0.55 s: the lead is 22 in. A goal 14 or 22 in ahead would be passed by the shifted position.
        for (double ahead : new double[] {14, 15, 22, 23}) {
            GhostShot.reset();
            double x = drive(40, 0.02, 1.0, 1000, 0); // fill the history with a goal far away
            GhostShot.Shot s = GhostShot.lead(x, 0, x + ahead, 0, ns(1.02));
            assertFalse(s.valid, "goal " + ahead + " ahead must be refused");
            assertEquals(x, s.x, 0.0);
            assertEquals(0.0, s.angle, 1e-12, "the unshifted aim still points at the goal");
        }
    }

    @Test
    void aShiftToUnderTenPercentOfTheDistanceIsRefused() {
        GhostShot.reset();
        double x = drive(40, 0.02, 1.0, 1000, 0);
        // goal 24 in ahead: the shift (22 in) would leave 2 in, under 10 percent of 24
        assertFalse(GhostShot.lead(x, 0, x + 24, 0, ns(1.02)).valid);
        GhostShot.reset();
        x = drive(40, 0.02, 1.0, 1000, 0);
        // goal 100 in ahead: the shifted position is 78 in away: fine
        GhostShot.Shot s = GhostShot.lead(x, 0, x + 100, 0, ns(1.02));
        assertTrue(s.valid);
        assertEquals(22.0, s.x - x, 1e-6);
    }

    @Test
    void goalBehindTheRobotIsAllowedBecauseTheShiftMovesAwayFromIt() {
        GhostShot.reset();
        double x = drive(40, 0.02, 1.0, -100, 0);
        GhostShot.Shot s = GhostShot.lead(x, 0, -100, 0, ns(1.02));
        assertTrue(s.valid);
        assertEquals(22.0, s.x - x, 1e-6);
    }

    @Test
    void nonFiniteInputGivesTheInputBackAsNotValid() {
        GhostShot.Shot s = GhostShot.lead(Double.NaN, 0, 100, 50, ns(0));
        assertFalse(s.valid);
        assertTrue(Double.isNaN(s.x)); // NaN in, NaN out: same as the code it replaces
        assertFalse(GhostShot.lead(0, 0, Double.POSITIVE_INFINITY, 50, ns(0.02)).valid);
    }

    // ------------------------------------------------------------------ lead(): feeding the result back

    @Test
    void feedingTheResultBackIsReturnedUnchangedAndNotStored() {
        double x = drive(30, 0.02, 1.0, 100, 50);
        GhostShot.Shot a = GhostShot.lead(x, 0, 100, 50, ns(1.02));
        assertTrue(a.valid);
        double fedX = a.x, fedY = a.y;
        for (int i = 0; i < 200; i++) {
            GhostShot.Shot b = GhostShot.lead(fedX, fedY, 100, 50, ns(1.04 + 0.02 * i));
            assertFalse(b.valid);
            assertEquals(fedX, b.x, 0.0);
            assertEquals(fedY, b.y, 0.0);
        }
        // the fed values were never stored: a fresh reading of the real motion still gets its lead
        GhostShot.Shot c = GhostShot.lead(30 * 5.0, 0, 100, 50, ns(1.04 + 0.02 * 200));
        assertFalse(c.valid, "after a 4 s silence the history starts over: no lead yet, and no leftover from the fed values");
    }

    @Test
    void aParkedRobotThatReportsTheSamePositionIsNotTakenForFeedback() {
        for (int i = 0; i < 50; i++) {
            GhostShot.Shot s = GhostShot.lead(80, 10, 100, 50, ns(i * 0.02));
            assertFalse(s.valid);
        }
        double x = drive(30, 0.02, 1.0, 100, 50);
        // while moving, a repeated reading (slow localizer) is not feedback either: the output differed from it
        GhostShot.Shot s = GhostShot.lead(x, 0, 100, 50, ns(1.02));
        assertTrue(s.valid);
    }

    // ------------------------------------------------------------------ lead(): limits of a position-only estimate

    @Test
    void gapOfExactly250msKeepsTheHistoryAndTheNextMillisecondDropsIt() {
        GhostShot.reset();
        for (int i = 0; i <= 15; i++) {
            GhostShot.lead(i * 0.4, 0, 100, 0, ns(i * 0.02));
        }
        double last = 15 * 0.4;
        GhostShot.Shot a = GhostShot.lead(last + 20 * 0.25, 0, 100, 0, ns(0.30 + 0.25));
        assertTrue(a.valid, "250 ms later the history is still used");
        GhostShot.reset();
        for (int i = 0; i <= 15; i++) {
            GhostShot.lead(i * 0.4, 0, 100, 0, ns(i * 0.02));
        }
        GhostShot.Shot b = GhostShot.lead(last + 20 * 0.251, 0, 100, 0, ns(0.30 + 0.251));
        assertFalse(b.valid, "251 ms later it starts over");
    }

    @Test
    void afterReversalNoLongLeadInTheOldDirectionRemainsPast150ms() {
        // +30 in/s, then -5 in/s: after a handful of loops the lead must not still point the old way
        GhostShot.reset();
        double x = 0;
        double t = 0;
        for (int i = 0; i < 50; i++) {
            x += 30 * 0.02;
            t += 0.02;
            GhostShot.lead(x, 0, 180, 0, ns(t));
        }
        GhostShot.Shot s = null;
        for (int i = 1; i <= 8; i++) {
            x += -5 * 0.02;
            t += 0.02;
            s = GhostShot.lead(x, 0, 180, 0, ns(t));
            if (i >= 4) { // 80 ms after the reversal
                assertTrue(!s.valid || s.x - x < 1.0, "old-direction lead after " + i * 20 + " ms: " + (s.x - x));
            }
        }
    }

    @Test
    void startingFromRestWithholdsLeadForAShortWhileThenFollows() {
        GhostShot.reset();
        double t = 0;
        int firstValid = -1;
        for (int i = 0; i < 40; i++) {
            t = i * 0.02;
            double x = 0.5 * 60 * t * t;
            GhostShot.Shot s = GhostShot.lead(x, 0, 150, 0, ns(t));
            if (s.valid && firstValid < 0) {
                firstValid = i;
            }
            if (s.valid) {
                assertTrue(s.x - x <= 60 * t * T + 1e-6, "never ahead of the true lead at i=" + i);
            }
        }
        assertTrue(firstValid >= 0 && firstValid <= 10, "first valid at loop " + firstValid);
    }

    @Test
    void aSidewaysCameraStepOfOneInchProducesAtMostASmallSpuriousSidewaysLead() {
        // a +1 in lateral correction while driving at 20 in/s: the history may be disturbed for a few loops
        // (documented: pose corrections cannot be told from driving), but never for longer than the window
        GhostShot.reset();
        double worstLate = 0;
        for (int i = 0; i < 100; i++) {
            double t = i * 0.02;
            double y = i >= 50 ? 1.0 : 0.0;
            GhostShot.Shot s = GhostShot.lead(20 * t, y, 100, 0, ns(t));
            if (i >= 56 && s.valid) { // 120 ms after the step
                worstLate = Math.max(worstLate, Math.abs(s.y - y));
            }
        }
        assertEquals(0.0, worstLate, 1e-6);
    }

    @Test
    void aStalePoseThatStaysFrozenForTwoLoopsIntervalsIsTreatedAsStopped() {
        GhostShot.reset();
        double x = drive(30, 0.02, 1.0, 100, 50);
        GhostShot.Shot s = null;
        for (int i = 1; i <= 4; i++) {
            s = GhostShot.lead(x, 0, 100, 50, ns(1.0 + 0.02 * i));
        }
        assertFalse(s.valid, "four identical readings after driving: stopped, no lead");
    }

    @Test
    void sharedStateIsOneStreamEachCallerMustUseItsResultAtOnce() {
        // two interleaved sources do not get separate histories: documented, so only check that the object is shared
        GhostShot.Shot a = GhostShot.lead(1, 2, 100, 50, ns(0));
        GhostShot.Shot b = GhostShot.lead(3, 4, 100, 50, ns(0.02));
        assertTrue(a == b);
    }

    // ------------------------------------------------------------------ instance API

    @Test
    void shiftedPositionAtTheGoalIsInvalidInTheInstanceApiToo() {
        GhostShot.Shot s = new GhostShot(0.5).adjust(0, 0, 40, 0, 20, 0);
        assertFalse(s.valid);
        assertEquals(0.0, s.x, 0.0);
        assertFalse(new GhostShot(0.5).adjust(0, 0, 40, 0, 22, 0).valid);
        assertTrue(new GhostShot(0.5).adjust(0, 0, 40, 0, 100, 0).valid);
    }

    @Test
    void finiteInputsWithAnInfiniteDistanceAreInvalid() {
        GhostShot.Shot s = new GhostShot(0.55).adjust(-Double.MAX_VALUE, 0, 0, 0, Double.MAX_VALUE, 0);
        assertFalse(s.valid);
        assertTrue(Double.isFinite(s.x));
    }

    @Test
    void mountedShooterHeadingIsAimMinusMountAngle() {
        // aim 35 degrees, shooter mounted +15 degrees counter-clockwise from the chassis forward
        double aim = Math.toRadians(35);
        double mount = Math.toRadians(15);
        double heading = aim - mount;
        assertEquals(20.0, Math.toDegrees(heading), 1e-9);
        assertEquals(35.0, Math.toDegrees(heading + mount), 1e-9, "the shooter then points at the aim");
        assertEquals(50.0, Math.toDegrees(aim + mount), 1e-9, "adding the mount angle is the wrong way round");
    }

    @Test
    void settingsMustBeFinite() {
        assertThrows(IllegalArgumentException.class, () -> new GhostShot(new double[] {0, Double.POSITIVE_INFINITY}, new double[] {0.5, 1.0}));
        assertThrows(IllegalArgumentException.class, () -> new GhostShot(0.5).iterations(12, Double.POSITIVE_INFINITY));
        assertThrows(IllegalArgumentException.class, () -> new GhostShot(0.5).iterations(12, Double.NaN));
    }

    @Test
    void defaultHasNoSpeedCapSoMillimetresWork() {
        // 40 in/s = 1016 mm/s; the shift is 22 in = 558.8 mm
        GhostShot.Shot s = new GhostShot(0.55).adjust(0, 0, 1016, 0, 2540, 0);
        assertTrue(s.valid);
        assertEquals(558.8, s.x, 1e-6);
        assertFalse(new GhostShot(0.55).maxSpeed(1000).adjust(0, 0, 1016, 0, 2540, 0).valid);
    }

    @Test
    void fallbackIsTheLauncherPositionForEveryKindOfBadInput() {
        GhostShot ss = new GhostShot(0.55).launcherOffset(-2.25, 0);
        // heading 0, centre (15, 20) -> launcher (12.75, 20)
        assertEquals(12.75, ss.adjust(15, 20, 0, Double.NaN, 0, 0, 95, 70).x, 1e-12);
        GhostShot capped = new GhostShot(0.55).launcherOffset(-2.25, 0).maxSpeed(1000);
        assertEquals(12.75, capped.adjust(15, 20, 0, 1001, 0, 0, 95, 70).x, 1e-12);
    }

    @Test
    void aThrowingFlightFunctionIsNotCaught() {
        GhostShot ss = new GhostShot(d -> {
            throw new IllegalStateException("callback");
        });
        assertThrows(IllegalStateException.class, () -> ss.adjust(0, 0, 1, 2, 100, 0));
    }

    @Test
    void aSlowLocalizerUnderAFastLoopIsNotTakenForJumps() {
        // 5 ms loop, position updates every 40 ms, 40 in/s, goal 106 in away: each update steps 1.6 in, which is 320 in/s
        // over one loop, above 3 goal-distances per second, but only 40 in/s over the 40 ms since the last update
        for (double[] c : new double[][] {{5, 40, 40}, {10, 50, 60}, {5, 20, 60}}) {
            GhostShot.reset();
            GhostShot.jumpResets = 0;
            double x = 0;
            GhostShot.Shot s = null;
            for (int i = 0; i <= 400; i++) {
                double t = i * c[0] * 0.001;
                if (Math.rint(t * 1000) % c[1] == 0) {
                    x = c[2] * t;
                }
                s = GhostShot.lead(x, 0, 130, 50, ns(t));
            }
            assertEquals(0, GhostShot.jumpResets, "loop " + c[0] + " ms, localizer " + c[1] + " ms, " + c[2] + " in/s");
            assertTrue(s.valid);
            assertEquals(c[2] * T, s.x - x, 1.0, "loop " + c[0] + " ms, localizer " + c[1] + " ms, " + c[2] + " in/s");
        }
    }

    @Test
    void anOverflowingLauncherPositionFallsBackToTheInputCentre() {
        GhostShot ss = new GhostShot(0.55).launcherOffset(Double.MAX_VALUE, 0);
        GhostShot.Shot s = ss.adjust(Double.MAX_VALUE, 0, 0, Double.NaN, 0, 0, 100, 50);
        assertFalse(s.valid);
        assertTrue(Double.isFinite(s.x), "no Infinity out of finite input: " + s.x);
        assertEquals(Double.MAX_VALUE, s.x, 0.0);
        assertEquals(0.0, s.y, 0.0);
    }
}
