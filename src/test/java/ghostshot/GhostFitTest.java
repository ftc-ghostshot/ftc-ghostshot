package ghostshot;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Random;
import org.junit.jupiter.api.Test;

/** Synthetic data only. */
class GhostFitTest {

    private static double[] range(double lo, double hi, int n) {
        double[] d = new double[n];
        for (int i = 0; i < n; i++) {
            d[i] = lo + (hi - lo) * i / (n - 1);
        }
        return d;
    }

    @Test
    void recoversExactLineAndQuadratic() {
        double[] d = range(30, 80, 12);
        double[] w = new double[d.length];
        double[] h = new double[d.length];
        for (int i = 0; i < d.length; i++) {
            w[i] = 1000 + 7.5 * d[i];
            h[i] = 0.9 - 0.012 * d[i] + 0.00006 * d[i] * d[i];
        }
        GhostFit f = new GhostFit(d, w, h, 1, 2).margin(100);
        for (double x : new double[] {10, 30, 55.5, 80, 120}) {
            GhostFit.Result r = f.lookup(x);
            assertTrue(r.valid);
            assertEquals(1000 + 7.5 * x, r.wheel, 1e-6);
            assertEquals(0.9 - 0.012 * x + 0.00006 * x * x, r.hood, 1e-9);
        }
        for (double e : f.wheelResiduals()) {
            assertEquals(0.0, e, 1e-6);
        }
        for (double e : f.hoodLeaveOneOut()) {
            assertEquals(0.0, e, 1e-9);
        }
    }

    @Test
    void refusesBeyondMarginAndNotANumber() {
        double[] d = range(30, 80, 10);
        double[] y = new double[10];
        GhostFit f = new GhostFit(d, y, y, 1, 1).margin(10);
        assertTrue(f.lookup(20).valid);
        assertTrue(f.lookup(90).valid);
        assertFalse(f.lookup(19.99).valid);
        assertFalse(f.lookup(90.01).valid);
        assertFalse(f.lookup(Double.NaN).valid);
        assertFalse(f.lookup(Double.POSITIVE_INFINITY).valid);
        assertTrue(Double.isNaN(f.lookup(500).wheel));
    }

    @Test
    void defaultMarginIsZero() {
        double[] d = range(30, 80, 10);
        GhostFit f = new GhostFit(d, d, d, 1, 1);
        assertTrue(f.lookup(30).valid);
        assertTrue(f.lookup(80).valid);
        assertFalse(f.lookup(80.001).valid);
    }

    @Test
    void clampsToLimitsAndSaysSo() {
        double[] d = range(30, 80, 10);
        double[] w = new double[10];
        double[] h = new double[10];
        for (int i = 0; i < 10; i++) {
            w[i] = 10 * d[i];
            h[i] = 0.01 * d[i];
        }
        GhostFit f = new GhostFit(d, w, h, 1, 1).margin(50).limits(0, 600, 0.0, 0.5);
        GhostFit.Result r = f.lookup(40);
        assertTrue(r.valid);
        assertFalse(r.clamped);
        r = f.lookup(80);
        assertEquals(600.0, r.wheel, 0.0);
        assertEquals(0.5, r.hood, 0.0);
        assertTrue(r.clamped);
        r = f.lookup(0);
        assertEquals(0.0, r.wheel, 1e-9);
        assertTrue(r.valid);
    }

    @Test
    void leaveOneOutIsBiggerThanResidualOnNoisyData() {
        Random rnd = new Random(7);
        double[] d = range(30, 80, 14);
        double[] w = new double[14];
        for (int i = 0; i < 14; i++) {
            w[i] = 1200 + 8 * d[i] + rnd.nextGaussian() * 20;
        }
        GhostFit f = new GhostFit(d, w, w, 1, 1);
        double r2 = 0;
        double l2 = 0;
        double[] r = f.wheelResiduals();
        double[] l = f.wheelLeaveOneOut();
        for (int i = 0; i < 14; i++) {
            r2 += r[i] * r[i];
            l2 += l[i] * l[i];
            assertTrue(Math.abs(l[i]) >= Math.abs(r[i]) - 1e-9, "LOO error is never smaller than the residual");
        }
        assertTrue(l2 > r2);
    }

    @Test
    void leaveOneOutMatchesManualRefit() {
        double[] d = {30, 40, 50, 60, 70, 80};
        double[] w = {1, 4, 9, 17, 25, 38};
        GhostFit full = new GhostFit(d, w, w, 1, 1);
        double[] loo = full.wheelLeaveOneOut();
        // drop index 2, fit a line by hand
        double[] dd = {30, 40, 60, 70, 80};
        double[] ww = {1, 4, 17, 25, 38};
        double mx = 0;
        double my = 0;
        for (int i = 0; i < 5; i++) {
            mx += dd[i] / 5;
            my += ww[i] / 5;
        }
        double sxy = 0;
        double sxx = 0;
        for (int i = 0; i < 5; i++) {
            sxy += (dd[i] - mx) * (ww[i] - my);
            sxx += (dd[i] - mx) * (dd[i] - mx);
        }
        double b = sxy / sxx;
        double a = my - b * mx;
        assertEquals(9 - (a + b * 50), loo[2], 1e-9);
    }

    @Test
    void badInputThrowsAtConstruction() {
        double[] d = range(30, 80, 6);
        double[] y = new double[6];
        assertThrows(IllegalArgumentException.class, () -> new GhostFit(null, y, y, 1, 1));
        assertThrows(IllegalArgumentException.class, () -> new GhostFit(d, new double[5], y, 1, 1));
        assertThrows(IllegalArgumentException.class, () -> new GhostFit(d, y, y, 4, 1));
        assertThrows(IllegalArgumentException.class, () -> new GhostFit(d, y, y, 1, -1));
        assertThrows(IllegalArgumentException.class, () -> new GhostFit(new double[] {1, 2}, new double[2], new double[2], 1, 1));
        double[] nan = d.clone();
        nan[2] = Double.NaN;
        assertThrows(IllegalArgumentException.class, () -> new GhostFit(nan, y, y, 1, 1));
        assertThrows(IllegalArgumentException.class, () -> new GhostFit(new double[] {5, 5, 5, 5, 5}, new double[5], new double[5], 1, 1));
        assertThrows(IllegalArgumentException.class, () -> new GhostFit(d, y, y, 1, 1).margin(-1));
        assertThrows(IllegalArgumentException.class, () -> new GhostFit(d, y, y, 1, 1).limits(5, 1, 0, 1));
    }

    @Test
    void reusesOneResultAndNeverThrows() {
        double[] d = range(30, 80, 8);
        GhostFit f = new GhostFit(d, d, d, 2, 2).margin(5);
        assertSame(f.lookup(40), f.lookup(41));
        Random rnd = new Random(3);
        double[] pool = {0, -0.0, 1e300, -1e300, Double.NaN, Double.MAX_VALUE, Double.MIN_VALUE, Double.NEGATIVE_INFINITY};
        for (int i = 0; i < 5000; i++) {
            double x = rnd.nextInt(2) == 0 ? pool[rnd.nextInt(pool.length)] : (rnd.nextDouble() - 0.3) * 200;
            GhostFit.Result r = f.lookup(x);
            if (r.valid) {
                assertTrue(Double.isFinite(r.wheel) && Double.isFinite(r.hood));
            }
        }
    }

    @Test
    void worksWithLargeOffsetsAndSmallSpread() {
        // conditioning: distances near 1e4 with tiny spread
        double[] d = range(10000, 10010, 8);
        double[] w = new double[8];
        for (int i = 0; i < 8; i++) {
            w[i] = 5 + 0.5 * (d[i] - 10000);
        }
        GhostFit f = new GhostFit(d, w, w, 1, 1);
        assertEquals(5 + 0.5 * 4.0, f.lookup(10004).wheel, 1e-6);
    }

    @Test
    void extremeDistancesAreRejectedAtInitAndNeverGiveNonFiniteSetpoints() {
        double[] d = {20, 30, 40, 50, 60}, wheel = {1230, 1330, 1430, 1530, 1630}, hood = {.56, .58, .60, .62, .64};
        double[] big = {Double.MAX_VALUE * .1, Double.MAX_VALUE * .2, Double.MAX_VALUE * .3, Double.MAX_VALUE * .4, Double.MAX_VALUE * .5};
        org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException.class, () -> new GhostFit(big, wheel, hood, 1, 2));
        GhostFit fit = new GhostFit(d, wheel, hood, 1, 2).limits(0, 2000, .52, .67).margin(20);
        org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException.class, () -> fit.margin(Double.POSITIVE_INFINITY));
        GhostFit.Result r = fit.lookup(40);
        org.junit.jupiter.api.Assertions.assertTrue(r.valid);
        org.junit.jupiter.api.Assertions.assertTrue(Double.isFinite(r.wheel) && Double.isFinite(r.hood));
        org.junit.jupiter.api.Assertions.assertFalse(fit.lookup(Double.MAX_VALUE).valid);
    }
}
