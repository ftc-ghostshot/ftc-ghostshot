package ghostshot;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * The README's default snippet from a student's point of view: drive code and shot code share the variables x and y.
 * The drive code must see the real position; the shot code (lookup and aim) must see the led position.
 */
class QuickstartTest {

    // the student's code: shared fields
    private double x, y;
    private final double goalX = 100, goalY = 50;
    // what the drive code and the shot code saw in the last loop
    private double driveSawX, driveSawY, lookupDistance, aimAngle;
    private boolean fire;

    @BeforeEach
    void init() {
        GhostShot.reset();
        GhostShot.enabled = true;
        GhostShot.flightSeconds = 0.55;
    }

    private static long ns(int loop) {
        return loop * 20_000_000L;
    }

    private void drive(double dx, double dy) { // stands in for field-centric drive and path following
        driveSawX = dx;
        driveSawY = dy;
    }

    /** the default snippet: one new line with its own name; the shot code uses s, drive code uses x and y */
    private void loopDefault(int loop, double rawX, double rawY) {
        x = rawX;
        y = rawY; // read fresh from the localizer
        GhostShot.Shot s = GhostShot.lead(x, y, goalX, goalY, ns(loop)); // the one new line
        lookupDistance = Math.hypot(goalX - s.x, goalY - s.y);          // shot code: lookup from s
        aimAngle = Math.atan2(goalY - s.y, goalX - s.x);                // shot code: aim from s
        fire = Double.isFinite(s.distance);                             // plus the team's own ready checks
        drive(x, y);                                                    // drive code: the real position
    }

    /** the shortcut: only for code whose x and y are used for nothing but the shot */
    private void loopShortcut(int loop, double rawX, double rawY) {
        x = rawX;
        y = rawY;
        {
            GhostShot.Shot s = GhostShot.lead(x, y, goalX, goalY, ns(loop));
            x = s.x;
            y = s.y;
        }
        lookupDistance = Math.hypot(goalX - x, goalY - y);
        aimAngle = Math.atan2(goalY - y, goalX - x);
        drive(x, y);
    }

    @Test
    void defaultSnippetLeavesDriveCodeWithTheRealPositionAndLeadsLookupAndAim() {
        for (int i = 0; i < 25; i++) {
            loopDefault(i, i * 0.6, 0.0); // 30 in/s
        }
        double rawX = 24 * 0.6;
        assertEquals(rawX, driveSawX, 0.0, "drive code must see the real position");
        assertEquals(0.0, driveSawY, 0.0);
        assertEquals(rawX, x, 0.0, "the shared variable is untouched");
        double rawDistance = Math.hypot(goalX - rawX, goalY - 0.0);
        double rawAim = Math.atan2(goalY, goalX - rawX);
        assertTrue(lookupDistance < rawDistance - 10, "lookup is led: " + lookupDistance + " vs raw " + rawDistance);
        assertTrue(Math.abs(aimAngle - rawAim) > 0.05, "aim is led too: " + aimAngle + " vs raw " + rawAim);
        // both come from the same shifted position
        double shiftedX = rawX + 30 * 0.55;
        assertEquals(Math.hypot(goalX - shiftedX, goalY), lookupDistance, 0.5);
        assertEquals(Math.atan2(goalY, goalX - shiftedX), aimAngle, 0.01);
        assertTrue(fire);
    }

    @Test
    void shortcutChangesTheSharedVariablesWhichIsWhyItIsOnlyForShotOnlyCode() {
        for (int i = 0; i < 25; i++) {
            loopShortcut(i, i * 0.6, 0.0);
        }
        double rawX = 24 * 0.6;
        assertNotEquals(rawX, driveSawX, 1.0, "drive code sharing x would see the shifted position (that is the hazard)");
        assertEquals(rawX + 16.5, driveSawX, 1.0);
    }

    @Test
    void shortcutDoesNotAccumulateWhenXAndYAreReadFreshEveryLoop() {
        for (int i = 0; i < 200; i++) {
            loopShortcut(i, i * 0.6, 0.0);
            if (i >= 30) {
                assertEquals(i * 0.6 + 16.5, driveSawX, 1.0, "loop " + i);
            }
        }
    }

    @Test
    void nonFiniteRawPoseGivesNoFire() {
        for (int i = 0; i < 25; i++) {
            loopDefault(i, i * 0.6, 0.0);
        }
        loopDefault(25, Double.NaN, 0.0);
        assertFalse(fire, "NaN in gives NaN out: the finite check must stop the shot");
        assertTrue(Double.isNaN(lookupDistance));
        assertTrue(Double.isNaN(driveSawX));
    }

    @Test
    void anyNonFiniteInputFailsTheOneFiniteCheckAndNeverHidesInAFiniteDistance() {
        double[] bad = {Double.NaN, Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY};
        for (boolean on : new boolean[] {true, false}) {
            for (int input = 0; input < 4; input++) {
                for (double b : bad) {
                    GhostShot.reset();
                    GhostShot.enabled = on;
                    for (int i = 0; i < 25; i++) {
                        GhostShot.lead(i * 0.6, 0.0, goalX, goalY, ns(i));
                    }
                    double[] in = {25 * 0.6, 0.0, goalX, goalY};
                    in[input] = b;
                    GhostShot.Shot s = GhostShot.lead(in[0], in[1], in[2], in[3], ns(25));
                    assertFalse(Double.isFinite(s.distance), "input " + input + " = " + b + ", enabled " + on);
                    assertFalse(s.valid);
                    // the next good loop is usable again
                    assertTrue(Double.isFinite(GhostShot.lead(26 * 0.6, 0.0, goalX, goalY, ns(26)).distance));
                }
            }
        }
    }

    @Test
    void validFalseWithFinitePositionIsTheUnshiftedShot() {
        GhostShot.enabled = false;
        for (int i = 0; i < 25; i++) {
            loopDefault(i, i * 0.6, 0.0);
        }
        assertTrue(fire, "switched off: finite, unshifted, the shot is simply not led");
        assertEquals(Math.hypot(goalX - 24 * 0.6, goalY), lookupDistance, 1e-9);
    }
}
