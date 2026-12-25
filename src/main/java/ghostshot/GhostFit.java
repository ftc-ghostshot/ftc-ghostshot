package ghostshot;

/**
 * GhostFit (optional, separate from GhostShot): wheel speed and hood as smooth low-order
 * polynomials of the distance to the target, fitted by least squares to your own measured shots.
 *
 * <p>Why: a point table has no data outside the area you measured. A smooth fit of a few numbers
 * keeps going in a sensible direction, and it refuses (valid == false) beyond a stated margin.
 * Use it with {@link GhostShot}: pass {@code Shot.distance} to {@link #lookup}.
 *
 * <pre>{@code
 * GhostFit fit = new GhostFit(dist, wheel, hood, 1, 2)   // wheel linear, hood quadratic
 *         .limits(0, 2000, 0.52, 0.67).margin(10);
 * GhostFit.Result r = fit.lookup(shot.distance);
 * if (r.valid) { shooter.set(r.wheel); hood.set(r.hood); } else { /* your fallback *&#47; }
 * }</pre>
 *
 * <p>What it is not: wheel speed and hood are fitted independently against distance, so if your
 * measured shots used very different wheel/hood mixes at the same distance, the fit averages them.
 * Look at {@link #wheelResiduals()} and {@link #wheelLeaveOneOut()} before trusting it.
 *
 * <p>Safety: {@link #lookup} never throws and does not allocate (it returns one reused
 * {@link Result}); NaN or infinite distance, or a fit that would give a non-finite setpoint, gives
 * {@code valid == false} (wheel and hood are then NaN: do not use them). Constructor and setters
 * throw {@link IllegalArgumentException} for bad data; call them at init. Not thread-safe.
 * Java 8, no dependencies.
 *
 * <p>MIT License. Copyright (c) 2026 GhostShot contributors.
 *
 * <p>Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction, including
 * without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the
 * following conditions: The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * <p>THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
 * LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO
 * EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
 * IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR
 * THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
public final class GhostFit {

    /** Result of {@link GhostFit#lookup}; one instance is reused. */
    public static final class Result {
        /** Wheel speed, in the unit of your data, clamped to the limits. */
        public double wheel;
        /** Hood setting, clamped to the limits. */
        public double hood;
        /** False if the distance is outside the fitted range plus margin, or not a number. */
        public boolean valid;
        /** True if the clamp changed wheel or hood. */
        public boolean clamped;

        @Override
        public String toString() {
            return "Result{wheel=" + wheel + ", hood=" + hood + ", valid=" + valid + ", clamped=" + clamped + "}";
        }
    }

    private final double[] dist;
    private final double[] wheelData;
    private final double[] hoodData;
    private final int wheelDegree;
    private final int hoodDegree;
    private final double center;
    private final double scale;
    private final double dMin;
    private final double dMax;
    private final double[] wheelCoef;
    private final double[] hoodCoef;
    private double margin = 0.0;
    private double wheelMin = Double.NEGATIVE_INFINITY;
    private double wheelMax = Double.POSITIVE_INFINITY;
    private double hoodMin = Double.NEGATIVE_INFINITY;
    private double hoodMax = Double.POSITIVE_INFINITY;
    private final Result result = new Result();

    /**
     * Fit now. Degrees are 0 to 3 (use 1 or 2: with 14 points, 3 gives more wiggle than accuracy).
     * Needs at least degree + 3 points for each fit and at least 2 distinct distances.
     */
    public GhostFit(double[] distances, double[] wheel, double[] hood, int wheelDegree, int hoodDegree) {
        if (distances == null || wheel == null || hood == null || distances.length != wheel.length
                || distances.length != hood.length) {
            throw new IllegalArgumentException("need three equal-length arrays");
        }
        if (wheelDegree < 0 || wheelDegree > 3 || hoodDegree < 0 || hoodDegree > 3) {
            throw new IllegalArgumentException("degree must be 0..3");
        }
        final int n = distances.length;
        if (n < Math.max(wheelDegree, hoodDegree) + 3) {
            throw new IllegalArgumentException("too few points: " + n);
        }
        double lo = Double.POSITIVE_INFINITY;
        double hi = Double.NEGATIVE_INFINITY;
        double sum = 0.0;
        for (int i = 0; i < n; i++) {
            if (!isFinite(distances[i]) || !isFinite(wheel[i]) || !isFinite(hood[i])) {
                throw new IllegalArgumentException("non-finite data in row " + i);
            }
            lo = Math.min(lo, distances[i]);
            hi = Math.max(hi, distances[i]);
            sum += distances[i];
        }
        if (!(hi > lo)) {
            throw new IllegalArgumentException("all distances equal");
        }
        if (!(isFinite(sum) && isFinite(hi - lo))) {
            throw new IllegalArgumentException("distances are too large to fit (overflow)");
        }
        this.dist = distances.clone();
        this.wheelData = wheel.clone();
        this.hoodData = hood.clone();
        this.wheelDegree = wheelDegree;
        this.hoodDegree = hoodDegree;
        this.center = sum / n;
        this.scale = (hi - lo) / 2.0;
        this.dMin = lo;
        this.dMax = hi;
        this.wheelCoef = fit(wheelData, wheelDegree, -1);
        this.hoodCoef = fit(hoodData, hoodDegree, -1);
        if (wheelCoef == null || hoodCoef == null) {
            throw new IllegalArgumentException("fit is singular (too few distinct distances for the degree)");
        }
        for (int i = 0; i < wheelCoef.length; i++) {
            if (!isFinite(wheelCoef[i])) {
                throw new IllegalArgumentException("wheel fit is not finite");
            }
        }
        for (int i = 0; i < hoodCoef.length; i++) {
            if (!isFinite(hoodCoef[i])) {
                throw new IllegalArgumentException("hood fit is not finite");
            }
        }
    }

    /** Clamp outputs. Defaults: no clamping. Example: {@code limits(0, 2000, 0.52, 0.67)}. */
    public GhostFit limits(double wheelMin, double wheelMax, double hoodMin, double hoodMax) {
        if (!(wheelMin <= wheelMax) || !(hoodMin <= hoodMax)) {
            throw new IllegalArgumentException("min must be <= max");
        }
        this.wheelMin = wheelMin;
        this.wheelMax = wheelMax;
        this.hoodMin = hoodMin;
        this.hoodMax = hoodMax;
        return this;
    }

    /**
     * How far (same unit as distance) outside the measured range {@link #minDistance()} to
     * {@link #maxDistance()} a lookup is still accepted. Default 0: only inside the data.
     */
    public GhostFit margin(double distanceUnits) {
        if (!(distanceUnits >= 0.0 && isFinite(distanceUnits))) {
            throw new IllegalArgumentException("margin must be finite and >= 0");
        }
        this.margin = distanceUnits;
        return this;
    }

    public double minDistance() {
        return dMin;
    }

    public double maxDistance() {
        return dMax;
    }

    /** Wheel and hood for this distance. Reused result object; copy fields if you keep them. */
    public Result lookup(double distance) {
        final Result r = result;
        r.clamped = false;
        if (!isFinite(distance) || distance < dMin - margin || distance > dMax + margin) {
            r.wheel = Double.NaN;
            r.hood = Double.NaN;
            r.valid = false;
            return r;
        }
        final double u = (distance - center) / scale;
        final double w = eval(wheelCoef, u);
        final double h = eval(hoodCoef, u);
        if (!(isFinite(w) && isFinite(h))) {
            r.wheel = Double.NaN;
            r.hood = Double.NaN;
            r.valid = false;
            return r;
        }
        r.wheel = Math.min(wheelMax, Math.max(wheelMin, w));
        r.hood = Math.min(hoodMax, Math.max(hoodMin, h));
        r.clamped = r.wheel != w || r.hood != h;
        r.valid = true;
        return r;
    }

    /** Data minus fit at each input row, wheel. */
    public double[] wheelResiduals() {
        return residuals(wheelData, wheelCoef);
    }

    /** Data minus fit at each input row, hood. */
    public double[] hoodResiduals() {
        return residuals(hoodData, hoodCoef);
    }

    /** For each row: data minus the prediction of a fit made WITHOUT that row (wheel). */
    public double[] wheelLeaveOneOut() {
        return leaveOneOut(wheelData, wheelDegree);
    }

    /** For each row: data minus the prediction of a fit made WITHOUT that row (hood). */
    public double[] hoodLeaveOneOut() {
        return leaveOneOut(hoodData, hoodDegree);
    }

    private double[] residuals(double[] y, double[] c) {
        final double[] out = new double[y.length];
        for (int i = 0; i < y.length; i++) {
            out[i] = y[i] - eval(c, (dist[i] - center) / scale);
        }
        return out;
    }

    private double[] leaveOneOut(double[] y, int degree) {
        final double[] out = new double[y.length];
        for (int k = 0; k < y.length; k++) {
            final double[] c = fit(y, degree, k);
            out[k] = c == null ? Double.NaN : y[k] - eval(c, (dist[k] - center) / scale);
        }
        return out;
    }

    private static double eval(double[] c, double u) {
        double acc = 0.0;
        for (int i = c.length - 1; i >= 0; i--) {
            acc = acc * u + c[i]; // c[i] multiplies u^i
        }
        return acc;
    }

    /** Least squares by normal equations on the scaled variable; null if singular. */
    private double[] fit(double[] y, int degree, int skip) {
        final int m = degree + 1;
        final double[][] a = new double[m][m + 1];
        int used = 0;
        for (int k = 0; k < y.length; k++) {
            if (k == skip) {
                continue;
            }
            used++;
            final double u = (dist[k] - center) / scale;
            final double[] pw = new double[2 * m];
            pw[0] = 1.0;
            for (int p = 1; p < 2 * m; p++) {
                pw[p] = pw[p - 1] * u;
            }
            for (int i = 0; i < m; i++) {
                for (int j = 0; j < m; j++) {
                    a[i][j] += pw[i + j];
                }
                a[i][m] += pw[i] * y[k];
            }
        }
        if (used < m) {
            return null;
        }
        for (int col = 0; col < m; col++) {
            int best = col;
            for (int r = col + 1; r < m; r++) {
                if (Math.abs(a[r][col]) > Math.abs(a[best][col])) {
                    best = r;
                }
            }
            if (Math.abs(a[best][col]) < 1e-10) {
                return null;
            }
            final double[] tmp = a[col];
            a[col] = a[best];
            a[best] = tmp;
            for (int r = 0; r < m; r++) {
                if (r != col) {
                    final double f = a[r][col] / a[col][col];
                    for (int j = col; j <= m; j++) {
                        a[r][j] -= f * a[col][j];
                    }
                }
            }
        }
        final double[] c = new double[m];
        for (int i = 0; i < m; i++) {
            c[i] = a[i][m] / a[i][i];
        }
        return c;
    }

    private static boolean isFinite(double v) {
        return !Double.isNaN(v) && !Double.isInfinite(v);
    }
}
