package ghostshot;

import java.util.function.DoubleUnaryOperator;

/**
 * GhostShot: turn an accurate stand-still shot into a moving shot.
 *
 * <p>A ball leaves a moving robot with the robot's own velocity <i>u</i>. If it flies for time
 * <i>t</i>, it lands where a ball from a robot <b>parked</b> at {@code launcher + u * t} would
 * land (exactly, without air drag). So this class returns that parked position. You feed it to
 * the shot table and aiming code you already trust, in place of the real position.
 *
 * <pre>{@code
 * GhostShot s = new GhostShot(0.50);                 // flight time, seconds
 * GhostShot.Shot a = s.adjust(x, y, vx, vy, goalX, goalY);
 * if (a.valid) { table.lookup(a.x, a.y); aimAt(a.angle); }   // else use x, y as before
 * }</pre>
 *
 * <p><b>One line, no velocity needed:</b> {@code GhostShot.Shot a = GhostShot.lead(x, y, goalX, goalY);}
 * estimates the velocity from the positions it is given (see {@link #lead}); then use {@code a.x},
 * {@code a.y}, {@code a.angle} and {@code a.distance} in place of your position. The instance API above is for
 * teams that have an exact velocity.
 *
 * <p>Rules: any length unit as long as position, velocity (units per second), target and the
 * flight-time table agree; angles are radians, counter-clockwise from +x; velocity must be in the
 * <b>field</b> frame (the same axes as x and y), not the robot frame.
 *
 * <p>Safety: {@code adjust} does not allocate (unless a flight-time function you supply does) and returns the same {@link Shot} object every time (copy
 * the fields if you keep them). Bad input (NaN, infinite, a speed above {@link #maxSpeed}, no convergence,
 * a shifted position that is not finite, at or beyond the goal, or closer than a tenth of the real
 * distance) gives {@code valid == false} and the <i>unshifted</i> launcher position. Zero velocity gives
 * the input position exactly. Constructors and setters throw {@link IllegalArgumentException} for bad
 * settings; call them at init, not in the loop. An exception thrown by a flight-time function you supply
 * is not caught (the no-throw promise covers this class, not your callback).
 *
 * <p>Not thread-safe: use one instance per thread.
 *
 * <p>Mounted shooter: if a fixed shooter points {@code mount} radians counter-clockwise from the chassis
 * forward, turn the chassis to {@code wrap(a.angle - mount)} (subtract; the shooter then points at
 * {@code a.angle}). Example: aim 35 degrees, mount +15 degrees: chassis heading 20 degrees.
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
 *
 * <p>Java 8, no dependencies. Experimental preview: not tested on a robot.
 */
public final class GhostShot {

    /** Standard gravity in m/s^2. */
    public static final double G_METERS = 9.80665;
    /** Standard gravity in in/s^2. */
    public static final double G_INCHES = 386.0885826771654;

    /** Result of {@link GhostShot#adjust}. One instance is reused by each GhostShot. */
    public static final class Shot {
        /** Stand-still position to use for the table lookup (x). */
        public double x;
        /** Stand-still position to use for the table lookup (y). */
        public double y;
        /** Distance from (x, y) to the target; use it for a distance table. */
        public double distance;
        /** Field-frame direction from (x, y) to the target, radians. Aim here. */
        public double angle;
        /** Flight time that the fixed-point iteration settled on, seconds. */
        public double flightTime;
        /** Iterations used (1 for a constant flight time). */
        public int iterations;
        /** False means: input was bad or no fixed point; x, y are the unshifted position. */
        public boolean valid;

        @Override
        public String toString() {
            return "Shot{x=" + x + ", y=" + y + ", distance=" + distance + ", angle=" + angle
                    + ", flightTime=" + flightTime + ", iterations=" + iterations
                    + ", valid=" + valid + "}";
        }
    }

    private static final double MAX_FLIGHT = 5.0;

    // flight-time source: function, else table, else constant
    private final DoubleUnaryOperator fn;
    private final double[] tabD;
    private final double[] tabT;
    private final double constT;

    private double releaseDelay = 0.0;
    private double offForward = 0.0;
    private double offLeft = 0.0;
    private double maxSpeed = Double.POSITIVE_INFINITY;
    private int maxIter = 12;
    private double tol = 1e-5;

    private final Shot shot = new Shot();

    /** Constant flight time in seconds (e.g. 0.50). */
    public GhostShot(double flightSeconds) {
        if (!(flightSeconds >= 0.0 && flightSeconds <= MAX_FLIGHT)) {
            throw new IllegalArgumentException("flight time must be 0..5 s, got " + flightSeconds);
        }
        this.fn = null;
        this.tabD = null;
        this.tabT = null;
        this.constT = flightSeconds;
    }

    /**
     * Flight time from a small table: seconds at each distance. Distances must be strictly
     * increasing. Linear between rows; outside the table the nearest row is used.
     */
    public GhostShot(double[] distances, double[] seconds) {
        if (distances == null || seconds == null || distances.length != seconds.length
                || distances.length < 1) {
            throw new IllegalArgumentException("need two equal-length, non-empty arrays");
        }
        for (int i = 0; i < distances.length; i++) {
            if (!(seconds[i] >= 0.0 && seconds[i] <= MAX_FLIGHT) || !isFinite(distances[i])
                    || (i > 0 && !(distances[i] > distances[i - 1]))) {
                throw new IllegalArgumentException("bad table row " + i);
            }
        }
        this.fn = null;
        this.tabD = distances.clone();
        this.tabT = seconds.clone();
        this.constT = 0.0;
    }

    /** Flight time as a function of distance (seconds). Must be cheap, pure, and smooth. */
    public GhostShot(DoubleUnaryOperator flightSecondsByDistance) {
        if (flightSecondsByDistance == null) {
            throw new IllegalArgumentException("null function");
        }
        this.fn = flightSecondsByDistance;
        this.tabD = null;
        this.tabT = null;
        this.constT = 0.0;
    }

    /**
     * Seconds from "shoot" command until the ball leaves the launcher. Default 0.
     * The robot is predicted forward by velocity x delay.
     */
    public GhostShot releaseDelay(double seconds) {
        if (!(seconds >= 0.0 && seconds <= 1.0)) {
            throw new IllegalArgumentException("release delay must be 0..1 s");
        }
        this.releaseDelay = seconds;
        return this;
    }

    /**
     * Launcher (or turret pivot) position from the robot's centre of rotation, in the robot frame:
     * forward is +x, left is +y, same length unit as positions. Default 0, 0. Only used by the
     * 8-argument {@link #adjust}; the 6-argument form returns invalid if an offset is set, so a
     * missing heading cannot silently give a wrong answer.
     */
    public GhostShot launcherOffset(double forward, double left) {
        if (!(isFinite(forward) && isFinite(left))) {
            throw new IllegalArgumentException("offset must be finite");
        }
        this.offForward = forward;
        this.offLeft = left;
        return this;
    }

    /**
     * Speeds above this (units/s) are treated as bad input. Default: no limit. Set a physical limit in
     * <b>your</b> unit (for example 100 in/s, or 2540 mm/s) if your velocity can glitch.
     */
    public GhostShot maxSpeed(double unitsPerSecond) {
        if (!(unitsPerSecond > 0.0)) {
            throw new IllegalArgumentException("max speed must be > 0");
        }
        this.maxSpeed = unitsPerSecond;
        return this;
    }

    /** Fixed-point limits: iteration cap (default 12) and flight-time tolerance in s, below 1 (default 1e-5). */
    public GhostShot iterations(int max, double toleranceSeconds) {
        if (max < 1 || !(toleranceSeconds > 0.0 && toleranceSeconds < 1.0)) {
            throw new IllegalArgumentException("bad iteration settings");
        }
        this.maxIter = max;
        this.tol = toleranceSeconds;
        return this;
    }

    /**
     * Minimal call: robot (launcher) position, FIELD-frame velocity, target.
     * Use this when the launcher is at the point you pass in and you ignore turning.
     */
    public Shot adjust(double x, double y, double vx, double vy, double targetX, double targetY) {
        if (offForward != 0.0 || offLeft != 0.0) {
            return fail(shot, x, y, targetX, targetY);
        }
        return solve(x, y, 0.0, vx, vy, 0.0, targetX, targetY);
    }

    /**
     * Full call: robot centre position and heading, FIELD-frame velocity, turn rate (rad/s,
     * counter-clockwise positive), target. Uses launcherOffset and releaseDelay. The returned
     * x, y are for the <i>launcher</i>, not the robot centre.
     */
    public Shot adjust(double x, double y, double heading, double vx, double vy, double omega,
                       double targetX, double targetY) {
        return solve(x, y, heading, vx, vy, omega, targetX, targetY);
    }

    private Shot solve(double x, double y, double heading, double vx, double vy, double omega,
                       double tx, double ty) {
        final Shot s = shot;
        // The fallback is the launcher where it is now, whenever that can be computed; else the input.
        final boolean poseOk = isFinite(x) && isFinite(y) && isFinite(heading);
        final double c0 = poseOk ? Math.cos(heading) : 1.0;
        final double s0 = poseOk ? Math.sin(heading) : 0.0;
        final double lnX = poseOk ? x + (c0 * offForward - s0 * offLeft) : x;
        final double lnY = poseOk ? y + (s0 * offForward + c0 * offLeft) : y;
        // if the launcher position itself overflows (absurd offsets), fall back to the input centre
        final double nowX = isFinite(lnX) && isFinite(lnY) ? lnX : x;
        final double nowY = isFinite(lnX) && isFinite(lnY) ? lnY : y;
        if (!(poseOk && isFinite(vx) && isFinite(vy) && isFinite(omega) && isFinite(tx) && isFinite(ty))) {
            return fail(s, nowX, nowY, tx, ty);
        }
        // Robot-frame offset rotated to the field at the heading the robot will have at release.
        final double hr = heading + omega * releaseDelay;
        final double ca = Math.cos(hr);
        final double sa = Math.sin(hr);
        final double rx = ca * offForward - sa * offLeft;
        final double ry = sa * offForward + ca * offLeft;
        final double lx = x + vx * releaseDelay + rx;
        final double ly = y + vy * releaseDelay + ry;
        // Launcher velocity: robot velocity plus omega x r.
        final double ux = vx - omega * ry;
        final double uy = vy + omega * rx;
        if (!(Math.hypot(vx, vy) <= maxSpeed && Math.hypot(ux, uy) <= maxSpeed)) {
            return fail(s, nowX, nowY, tx, ty);
        }
        double t = flight(Math.hypot(tx - lx, ty - ly));
        if (!validTime(t)) {
            return fail(s, nowX, nowY, tx, ty);
        }
        double sx = lx + ux * t;
        double sy = ly + uy * t;
        boolean converged = false;
        int n = 0;
        while (n < maxIter) {
            n++;
            final double tn = flight(Math.hypot(tx - sx, ty - sy));
            if (!validTime(tn)) {
                return fail(s, nowX, nowY, tx, ty);
            }
            final boolean done = Math.abs(tn - t) <= tol;
            t = tn;
            sx = lx + ux * t;
            sy = ly + uy * t;
            if (done) {
                converged = true;
                break;
            }
        }
        if (!converged || !reachable(sx, sy, nowX, nowY, tx, ty)) {
            return fail(s, nowX, nowY, tx, ty);
        }
        s.x = sx;
        s.y = sy;
        s.distance = Math.hypot(tx - sx, ty - sy);
        s.angle = Math.atan2(ty - sy, tx - sx);
        s.flightTime = t;
        s.iterations = n;
        s.valid = true;
        return s;
    }

    /**
     * A shifted position is refused (the caller gets the unshifted one, {@code valid == false}) if it is not
     * finite, is at or beyond the goal (the direction to the goal turns by 90 degrees or more), or is
     * closer to the goal than a tenth of the real distance.
     */
    private static boolean reachable(double sx, double sy, double x, double y, double tx, double ty) {
        if (!(isFinite(sx) && isFinite(sy))) {
            return false;
        }
        final double nd = Math.hypot(tx - sx, ty - sy);
        final double d = Math.hypot(tx - x, ty - y);
        return isFinite(nd) && isFinite(d) && (tx - sx) * (tx - x) + (ty - sy) * (ty - y) > 0.0 && nd >= 0.1 * d;
    }

    private double flight(double d) {
        if (fn != null) {
            return fn.applyAsDouble(d);
        }
        if (tabD != null) {
            final int n = tabD.length;
            if (!(d > tabD[0])) {
                return tabT[0];
            }
            if (d >= tabD[n - 1]) {
                return tabT[n - 1];
            }
            int i = 1;
            while (d > tabD[i]) {
                i++;
            }
            final double f = (d - tabD[i - 1]) / (tabD[i] - tabD[i - 1]);
            return tabT[i - 1] + f * (tabT[i] - tabT[i - 1]);
        }
        return constT;
    }

    private static boolean validTime(double t) {
        return t >= 0.0 && t <= MAX_FLIGHT; // false for NaN too
    }

    private static boolean isFinite(double v) {
        return !Double.isNaN(v) && !Double.isInfinite(v);
    }

    private static Shot fail(Shot s, double x, double y, double tx, double ty) {
        s.x = x;
        s.y = y;
        s.distance = Math.hypot(tx - x, ty - y);
        s.angle = Math.atan2(ty - y, tx - x);
        s.flightTime = Double.NaN;
        s.iterations = 0;
        s.valid = false;
        return s;
    }

    /**
     * Drag-free flight-time estimate: t = sqrt(2 * (d * tan(angle) - h) / g).
     *
     * <p>d is horizontal distance to the target, angle the launch elevation above horizontal
     * (radians), h the height gain (target height minus release height; negative if the target
     * is lower), g gravity in matching units ({@link #G_INCHES} or {@link #G_METERS}).
     * Returns NaN if no such flight exists (e.g. d * tan(angle) &lt; h).
     *
     * <p>It is the time at which a drag-free ball launched at that angle passes the point (d, h). The
     * ball may still be rising there (for a high target and a flat angle it is); this says nothing about
     * how it enters the goal. Limits: ignores air drag (a real ball takes somewhat longer and the
     * effective lead time is a bit shorter than the flight time), and assumes the stated launch angle
     * is the true release angle. Treat it as a first guess and measure with slow-motion video if you can.
     */
    public static double flightTime(double distance, double angleRadians, double heightGain,
                                    double gravity) {
        final double inner = 2.0 * (distance * Math.tan(angleRadians) - heightGain) / gravity;
        return inner >= 0.0 ? Math.sqrt(inner) : Double.NaN;
    }

    // =====================================================================================
    // One-line API: GhostShot.lead(x, y, goalX, goalY). No velocity input: it is estimated here.
    // =====================================================================================

    /** Master switch for {@link #lead}: false makes it return the input position (shoot as before). */
    public static volatile boolean enabled = true;
    /** Ball flight time used by {@link #lead}, seconds. */
    public static volatile double flightSeconds = 0.55;
    /** Last field-frame velocity estimate (input units per second), for telemetry. Zero when none. */
    public static volatile double velocityX = 0.0;
    /** See {@link #velocityX}. */
    public static volatile double velocityY = 0.0;

    private static final long GAP_NANOS = 250000000L;      // longer silence = start over
    private static final long SAME_TIME_NANOS = 1000000L;  // calls within 1 ms are one sample
    static double window = 0.06;                           // seconds of positions the line is fitted to (not private: the window study varies it)
    static int minPoints = 4;                              // ... or this many distinct positions, if the window holds fewer
    private static final double MAX_SPAN = 0.30;           // never look further back than this
    private static final double STALL_MIN = 0.02;          // a repeat longer than this and 1.6 times the usual update interval is "not moving"
    private static final int CAP = 128;
    private static final double SPEED_CAP_PER_DIST = 3.0;  // distance-to-goal per second; faster is not believed
    private static final double KNEE_LO = 0.004;           // lead shift / distance: below this no lead at all
    private static final double KNEE_HI = 0.012;           // ... above this the full lead (smooth in between)
    static double noiseK = 3.0;                            // the lead is shrunk by 1 - (noiseK * error / speed)^2 ...
    static double noiseDof = 8.0;                          // ... and dropped below noiseK + noiseDof / (points - 2) errors (not private: the study varies them)

    private static final long[] histT = new long[CAP];
    private static final double[] histX = new double[CAP];
    private static final double[] histY = new double[CAP];
    private static int histN = 0;      // samples held
    private static int histHead = 0;   // index of the newest sample
    private static final Shot leadShot = new Shot();
    private static double lastOutX, lastOutY;
    private static boolean lastShifted = false;
    private static double updInterval, updAge;       // set by points()
    private static final double[] pT = new double[CAP];
    private static final double[] pX = new double[CAP];
    private static final double[] pY = new double[CAP];
    /** Diagnostics for tests: histories thrown away. */
    static int jumpResets = 0;

    /** Forget the position history (optional; a quarter-second gap does the same). */
    public static synchronized void reset() {
        histN = 0;
        histHead = 0;
        lastShifted = false;
        velocityX = 0.0;
        velocityY = 0.0;
    }

    /**
     * One line to lead a shot: returns where a robot parked at rest would have to stand to hit the
     * goal, given where the robot is now and how it has been moving. Use {@code .x}, {@code .y} in
     * place of your position for the shot table, and {@code .angle} / {@code .distance} to aim.
     *
     * <p>Call it <b>every loop</b> with a position read fresh from the localizer, the same one your
     * shot table uses (the turret's, if you aim a turret). Velocity is a straight-line fit to the
     * last 0.06 s of positions (longer if the localizer is slow, so that at least 4 different
     * positions are used) and {@code System.nanoTime()}; there is no velocity frame or unit to get
     * wrong, and any length unit works. Call it once per loop and keep the result in its own
     * variable ({@code Shot s = lead(...)}); use {@code s.x, s.y} (or {@code s.distance, s.angle}) for both the shot lookup and
     * the aim, and leave the variables other code (drive, path following) reads alone. A repeated position because your
     * localizer is slower than your loop is not stored twice; a repeat that lasts clearly longer
     * than the localizer's usual update interval counts as "not moving". Steady driving only: it trails a changing speed.
     *
     * <p>Returns the input position unchanged (and {@code valid == false}) when {@link #enabled} is
     * false (the history keeps filling), when the robot is parked (within sensor noise), for the
     * first fraction of a second of history, after a gap of 0.25 s or more, on NaN, or on an absurd
     * speed. A position that jumps (faster than the absurd-speed limit) restarts the history; a
     * smaller jump makes the line fit badly and the noise test switches the lead off until it has
     * left the 0.06 s window. If the returned position is fed back in as
     * the next input, it is returned unchanged as not valid and not stored, so it cannot creep. Never throws; the same
     * {@link Shot} object is returned every time.
     */
    public static Shot lead(double x, double y, double goalX, double goalY) {
        return lead(x, y, goalX, goalY, System.nanoTime());
    }

    /** Same with an explicit clock (tests). */
    static synchronized Shot lead(double x, double y, double goalX, double goalY, long nanos) {
        if (lastShifted && x == lastOutX && y == lastOutY) {
            // The input is exactly the shifted position returned last time: the caller fed the result back in.
            // Return it unchanged, as not valid, and do not store it, so it cannot creep.
            return fail(leadShot, x, y, goalX, goalY);
        }
        final Shot s = estimate(x, y, goalX, goalY, nanos);
        lastOutX = s.x;
        lastOutY = s.y;
        lastShifted = s.valid;
        return s;
    }

    private static Shot estimate(double x, double y, double goalX, double goalY, long nanos) {
        final Shot s = leadShot;
        fail(s, x, y, goalX, goalY);
        final double flight = flightSeconds;
        if (!(isFinite(x) && isFinite(y) && isFinite(goalX) && isFinite(goalY)) || !(flight >= 0.0 && flight <= MAX_FLIGHT)) {
            return s;
        }
        final double dist = Math.hypot(goalX - x, goalY - y);
        if (!(dist > 0.0)) {
            return s;
        }
        // --- record the sample (every call is one; repeated positions are dropped when fitting) ---
        if (histN > 0) {
            final long dt = nanos - histT[histHead];
            if (dt < 0 || dt > GAP_NANOS) {
                histN = 0; // new OpMode, clock went backwards, or a long silence
            }
        }
        if (histN > 0 && nanos - histT[histHead] < SAME_TIME_NANOS) {
            histX[histHead] = x; // second call in the same loop
            histY[histHead] = y;
        } else {
            if (histN > 0 && (x != histX[histHead] || y != histY[histHead])) {
                points(); // sets updAge: how long ago the position last changed (a slow localizer repeats between updates)
                final double sinceChange = updAge + (nanos - histT[histHead]) * 1e-9;
                if (Math.hypot(x - histX[histHead], y - histY[histHead]) > SPEED_CAP_PER_DIST * dist * sinceChange) {
                    histN = 0; // moved faster than a robot can: a relocalisation or a bad reading, start over
                    jumpResets++;
                }
            }
            histHead = (histHead + 1) % CAP;
            histT[histHead] = nanos;
            histX[histHead] = x;
            histY[histHead] = y;
            if (histN < CAP) {
                histN++;
            }
        }
        if (!enabled) {
            return s;
        }
        // --- straight-line fit through the distinct positions of the last `window` seconds ---
        final int m = points();
        velocityX = 0.0;
        velocityY = 0.0;
        if (m < 3 || updAge > Math.max(STALL_MIN, 1.6 * updInterval)) {
            return s; // too little to go on, or nothing has moved for longer than the localizer's usual interval
        }
        final double span = -pT[0];
        double st = 0, sx = 0, sy = 0, stt = 0, stx = 0, sty = 0;
        for (int i = 0; i < m; i++) {
            st += pT[i];
            sx += pX[i];
            sy += pY[i];
            stt += pT[i] * pT[i];
            stx += pT[i] * pX[i];
            sty += pT[i] * pY[i];
        }
        final double det = m * stt - st * st;
        if (!(det > 1e-12)) {
            return s;
        }
        final double vx = (m * stx - st * sx) / det;
        final double vy = (m * sty - st * sy) / det;
        double ssr = 0.0;
        for (int i = 0; i < m; i++) {
            final double ex = pX[i] - (sx - vx * st) / m - vx * pT[i];
            final double ey = pY[i] - (sy - vy * st) / m - vy * pT[i];
            ssr += ex * ex + ey * ey;
        }
        final double sigma = Math.sqrt(ssr / (2.0 * (m - 2)));         // position noise
        final double sigmaV = sigma * Math.sqrt(m / det);              // its effect on the speed
        final double speed = Math.hypot(vx, vy);
        if (!(isFinite(speed) && isFinite(sigma)) || span < MIN_SPAN) {
            return s;
        }
        velocityX = vx;
        velocityY = vy;
        if (!(speed <= SPEED_CAP_PER_DIST * dist)) {
            return s;
        }
        // noise: a speed that is not clearly above its own standard error is treated as parked
        // gate: with few points the error estimate itself is noisy (two degrees of freedom for four points), so the
        // gate is wider there; above the gate the lead is shrunk smoothly by the plain noiseK test
        if (speed < (noiseK + noiseDof / (m - 2)) * sigmaV) {
            return s;
        }
        final double r = noiseK * sigmaV / speed;
        double scale = r >= 1.0 ? 0.0 : 1.0 - r * r;
        if (scale <= 0.0) {
            return s;
        }
        // dead band: a lead shorter than KNEE_LO of the distance is dropped, one longer than KNEE_HI is applied in full,
        // and in between it fades in. The noise test above alone lets about 8 percent of parked-with-jitter poses through.
        final double rel = speed * scale * flight / dist;
        if (rel <= KNEE_LO) {
            return s;
        }
        if (rel < KNEE_HI) {
            scale *= (rel - KNEE_LO) / (KNEE_HI - KNEE_LO);
        }
        final double k = scale * flight;
        final double shx = x + vx * k;
        final double shy = y + vy * k;
        if (!reachable(shx, shy, x, y, goalX, goalY)) {
            return s; // at or beyond the goal, or too close to it, or not finite: refuse
        }
        s.x = shx;
        s.y = shy;
        s.distance = Math.hypot(goalX - s.x, goalY - s.y);
        s.angle = Math.atan2(goalY - s.y, goalX - s.x);
        s.flightTime = flight;
        s.iterations = 0;
        s.valid = true;
        return s;
    }

    private static final double MIN_SPAN = 0.03;

    /**
     * Collects the distinct positions (each the first call that saw it) of the last {@code window}
     * seconds, or of as many seconds as it takes to find {@code minPoints}, oldest first, as time and
     * position relative to the newest sample, into pT/pX/pY. Sets updInterval (average gap between
     * them, 0 if fewer than 3) and updAge (time since the newest of them). Returns the count.
     */
    private static int points() {
        final long now = histT[histHead];
        int m = 0;
        updAge = histN > 0 ? (now - histT[(histHead - histN + 1 + CAP) % CAP]) * 1e-9 : 0.0;
        for (int i = 0; i < histN; i++) {
            final int idx = (histHead - i + CAP) % CAP;
            final double age = (now - histT[idx]) * 1e-9;
            if (age > MAX_SPAN || (age > window && m >= minPoints)) {
                break;
            }
            final int prev = (idx - 1 + CAP) % CAP;
            if (i == histN - 1 || histX[idx] != histX[prev] || histY[idx] != histY[prev]) { // the oldest sample counts: it is the first position seen
                if (m == 0) {
                    updAge = age;
                }
                pT[m] = -age;
                pX[m] = histX[idx] - histX[histHead];
                pY[m] = histY[idx] - histY[histHead];
                m++;
            }
        }
        for (int i = 0, j = m - 1; i < j; i++, j--) { // oldest first
            double t = pT[i]; pT[i] = pT[j]; pT[j] = t;
            t = pX[i]; pX[i] = pX[j]; pX[j] = t;
            t = pY[i]; pY[i] = pY[j]; pY[j] = t;
        }
        updInterval = m >= 3 ? (pT[m - 1] - pT[0]) / (m - 1) : 0.0;
        return m;
    }
}
