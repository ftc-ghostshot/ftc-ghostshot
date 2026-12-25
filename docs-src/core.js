/* Simulator core. No DOM. check/sim.mjs runs this exact text.
   The world is the library's HIVE benchmark (bench/ghostshot/BenchHive.java): a goal built from the published HIVE dimensions, a made-up shooter with a
   made-up shot table, a quadratic-drag ball and noisy odometry. "Lead" is a port of GhostShot.lead; GhostShot is a port of adjust.
   A pass is four moments to shoot (one hopper). Both settings get the same moments: same robot path, same readings, same scatter. With the rule on
   (opt.rule, see holdWhy: the distance looked up is in the table, and with GhostShot on the shot is led unless the robot is parked) a setting HOLDS a shot the rule stops: the ball stays in the hopper,
   and the shot is never a hit or a miss. Where it would have gone is worked out too, so the page can show why it was held. */
const Core = (function () {
  'use strict';
  var FIELD = { w: 144, h: 144 };
  var PHYS = { g: 386.0885826771654, drag: 0.0004, z0: 12, dt: 0.001 };
  var NOISE = { speed: 0.012, elev: 0.8 * Math.PI / 180, az: 1.2 * Math.PI / 180, pos: 0.05, loop: 0.02 };
  var N_SHOTS = 4, SHOT_T0 = 0.15, SHOT_DT = 0.15, MODES = ['off', 'on'];
  var ROBOT = { size: 18 };

  function isFin(v) { return typeof v === 'number' && isFinite(v); }

  /* ---------- port of GhostShot.java: the instance API (adjust) ---------- */
  var MAX_FLIGHT = 5.0;
  function GhostShot(flight) {
    this.fn = null; this.tabD = null; this.tabT = null; this.constT = 0;
    if (typeof flight === 'number') {
      if (!(flight >= 0 && flight <= MAX_FLIGHT)) throw new Error('flight time must be 0..5 s');
      this.constT = flight;
    } else if (typeof flight === 'function') {
      this.fn = flight;
    } else if (flight && flight.d && flight.t) {
      var d = flight.d, t = flight.t;
      if (d.length !== t.length || d.length < 1) throw new Error('bad table');
      for (var i = 0; i < d.length; i++) {
        if (!(t[i] >= 0 && t[i] <= MAX_FLIGHT) || !isFin(d[i]) || (i > 0 && !(d[i] > d[i - 1]))) throw new Error('bad table row ' + i);
      }
      this.tabD = d.slice(); this.tabT = t.slice();
    } else throw new Error('bad flight time');
    this.rDelay = 0; this.offF = 0; this.offL = 0; this.maxSp = Infinity; this.maxIter = 12; this.tol = 1e-5;
    this.shot = { x: 0, y: 0, distance: 0, angle: 0, flightTime: 0, iterations: 0, valid: false };
  }
  GhostShot.prototype.releaseDelay = function (s) { if (!(s >= 0 && s <= 1)) throw new Error('release delay'); this.rDelay = s; return this; };
  GhostShot.prototype.launcherOffset = function (f, l) { if (!(isFin(f) && isFin(l))) throw new Error('offset'); this.offF = f; this.offL = l; return this; };
  GhostShot.prototype.maxSpeed = function (v) { if (!(v > 0)) throw new Error('max speed'); this.maxSp = v; return this; };
  GhostShot.prototype.iterations = function (n, tol) { if (n < 1 || !(tol > 0 && tol < 1)) throw new Error('iterations'); this.maxIter = n; this.tol = tol; return this; };
  GhostShot.prototype.flight = function (d) {
    if (this.fn) return this.fn(d);
    if (this.tabD) {
      var D = this.tabD, T = this.tabT, n = D.length;
      if (!(d > D[0])) return T[0];
      if (d >= D[n - 1]) return T[n - 1];
      var i = 1; while (d > D[i]) i++;
      var f = (d - D[i - 1]) / (D[i] - D[i - 1]);
      return T[i - 1] + f * (T[i] - T[i - 1]);
    }
    return this.constT;
  };
  function validTime(t) { return t >= 0 && t <= MAX_FLIGHT; }
  function fail(s, x, y, tx, ty) {
    s.x = x; s.y = y; s.distance = Math.hypot(tx - x, ty - y); s.angle = Math.atan2(ty - y, tx - x);
    s.flightTime = NaN; s.iterations = 0; s.valid = false; return s;
  }
  /* A shifted position is refused if it is not finite, at or beyond the goal, or closer than a tenth of the real distance. */
  function reachable(sx, sy, x, y, tx, ty) {
    if (!(isFin(sx) && isFin(sy))) return false;
    var nd = Math.hypot(tx - sx, ty - sy), d = Math.hypot(tx - x, ty - y);
    return isFin(nd) && isFin(d) && (tx - sx) * (tx - x) + (ty - sy) * (ty - y) > 0.0 && nd >= 0.1 * d;
  }
  GhostShot.prototype.adjust6 = function (x, y, vx, vy, tx, ty) {
    if (this.offF !== 0 || this.offL !== 0) return fail(this.shot, x, y, tx, ty);
    return this.solve(x, y, 0, vx, vy, 0, tx, ty);
  };
  GhostShot.prototype.adjust8 = function (x, y, heading, vx, vy, omega, tx, ty) {
    return this.solve(x, y, heading, vx, vy, omega, tx, ty);
  };
  GhostShot.prototype.solve = function (x, y, heading, vx, vy, omega, tx, ty) {
    var s = this.shot;
    var poseOk = isFin(x) && isFin(y) && isFin(heading);
    var c0 = poseOk ? Math.cos(heading) : 1.0, s0 = poseOk ? Math.sin(heading) : 0.0;
    var lnX = poseOk ? x + (c0 * this.offF - s0 * this.offL) : x, lnY = poseOk ? y + (s0 * this.offF + c0 * this.offL) : y;
    var nowX = isFin(lnX) && isFin(lnY) ? lnX : x, nowY = isFin(lnX) && isFin(lnY) ? lnY : y;   // absurd offsets overflow: fall back to the input centre
    if (!(poseOk && isFin(vx) && isFin(vy) && isFin(omega) && isFin(tx) && isFin(ty))) return fail(s, nowX, nowY, tx, ty);
    var hr = heading + omega * this.rDelay;
    var ca = Math.cos(hr), sa = Math.sin(hr);
    var rx = ca * this.offF - sa * this.offL, ry = sa * this.offF + ca * this.offL;
    var lx = x + vx * this.rDelay + rx, ly = y + vy * this.rDelay + ry;
    var ux = vx - omega * ry, uy = vy + omega * rx;
    if (!(Math.hypot(vx, vy) <= this.maxSp && Math.hypot(ux, uy) <= this.maxSp)) return fail(s, nowX, nowY, tx, ty);
    var t = this.flight(Math.hypot(tx - lx, ty - ly));
    if (!validTime(t)) return fail(s, nowX, nowY, tx, ty);
    var sx = lx + ux * t, sy = ly + uy * t;
    var converged = false, n = 0;
    while (n < this.maxIter) {
      n++;
      var tn = this.flight(Math.hypot(tx - sx, ty - sy));
      if (!validTime(tn)) return fail(s, nowX, nowY, tx, ty);
      var done = Math.abs(tn - t) <= this.tol;
      t = tn; sx = lx + ux * t; sy = ly + uy * t;
      if (done) { converged = true; break; }
    }
    if (!converged || !reachable(sx, sy, nowX, nowY, tx, ty)) return fail(s, nowX, nowY, tx, ty);
    s.x = sx; s.y = sy; s.distance = Math.hypot(tx - sx, ty - sy); s.angle = Math.atan2(ty - sy, tx - sx);
    s.flightTime = t; s.iterations = n; s.valid = true; return s;
  };

  /* ---------- port of GhostShot.lead: velocity from the last positions, no velocity input ---------- */
  var GAP_NANOS = 250000000, SAME_TIME_NANOS = 1000000, MAX_SPAN = 0.30, STALL_MIN = 0.02, CAP = 128;
  var SPEED_CAP_PER_DIST = 3.0, NOISE_K = 3.0, NOISE_DOF = 8.0, KNEE_LO = 0.004, KNEE_HI = 0.012, MIN_SPAN = 0.03;
  function Lead() {
    this.enabled = true; this.flightSeconds = 0.55; this.window = 0.06; this.minPoints = 4;
    this.histT = new Array(CAP).fill(0); this.histX = new Array(CAP).fill(0); this.histY = new Array(CAP).fill(0);
    this.pT = new Array(CAP).fill(0); this.pX = new Array(CAP).fill(0); this.pY = new Array(CAP).fill(0);
    this.shot = { x: 0, y: 0, distance: 0, angle: 0, flightTime: 0, iterations: 0, valid: false };
    this.velocityX = 0; this.velocityY = 0; this.jumpResets = 0;
    this.reset();
  }
  Lead.prototype.reset = function () {
    this.histN = 0; this.histHead = 0; this.lastShifted = false; this.lastOutX = 0; this.lastOutY = 0;
    this.updInterval = 0; this.updAge = 0; this.velocityX = 0; this.velocityY = 0;
  };
  Lead.prototype.lead = function (x, y, goalX, goalY, nanos) {
    if (this.lastShifted && x === this.lastOutX && y === this.lastOutY) return fail(this.shot, x, y, goalX, goalY);
    var s = this.estimate(x, y, goalX, goalY, nanos);
    this.lastOutX = s.x; this.lastOutY = s.y; this.lastShifted = s.valid;
    return s;
  };
  Lead.prototype.estimate = function (x, y, goalX, goalY, nanos) {
    var s = this.shot;
    fail(s, x, y, goalX, goalY);
    var flight = this.flightSeconds;
    if (!(isFin(x) && isFin(y) && isFin(goalX) && isFin(goalY)) || !(flight >= 0.0 && flight <= MAX_FLIGHT)) return s;
    var dist = Math.hypot(goalX - x, goalY - y);
    if (!(dist > 0.0)) return s;
    var hT = this.histT, hX = this.histX, hY = this.histY;
    if (this.histN > 0) {
      var dt0 = nanos - hT[this.histHead];
      if (dt0 < 0 || dt0 > GAP_NANOS) this.histN = 0;
    }
    if (this.histN > 0 && nanos - hT[this.histHead] < SAME_TIME_NANOS) {
      hX[this.histHead] = x; hY[this.histHead] = y;
    } else {
      if (this.histN > 0 && (x !== hX[this.histHead] || y !== hY[this.histHead])) {
        this.points();   // sets updAge: how long ago the position last changed
        var sinceChange = this.updAge + (nanos - hT[this.histHead]) * 1e-9;
        if (Math.hypot(x - hX[this.histHead], y - hY[this.histHead]) > SPEED_CAP_PER_DIST * dist * sinceChange) { this.histN = 0; this.jumpResets++; }
      }
      this.histHead = (this.histHead + 1) % CAP;
      hT[this.histHead] = nanos; hX[this.histHead] = x; hY[this.histHead] = y;
      if (this.histN < CAP) this.histN++;
    }
    if (!this.enabled) return s;
    var m = this.points();
    this.velocityX = 0.0; this.velocityY = 0.0;
    if (m < 3 || this.updAge > Math.max(STALL_MIN, 1.6 * this.updInterval)) return s;
    var pT = this.pT, pX = this.pX, pY = this.pY;
    var span = -pT[0];
    var st = 0, sx = 0, sy = 0, stt = 0, stx = 0, sty = 0, i;
    for (i = 0; i < m; i++) { st += pT[i]; sx += pX[i]; sy += pY[i]; stt += pT[i] * pT[i]; stx += pT[i] * pX[i]; sty += pT[i] * pY[i]; }
    var det = m * stt - st * st;
    if (!(det > 1e-12)) return s;
    var vx = (m * stx - st * sx) / det, vy = (m * sty - st * sy) / det;
    var ssr = 0.0;
    for (i = 0; i < m; i++) {
      var ex = pX[i] - (sx - vx * st) / m - vx * pT[i], ey = pY[i] - (sy - vy * st) / m - vy * pT[i];
      ssr += ex * ex + ey * ey;
    }
    var sigma = Math.sqrt(ssr / (2.0 * (m - 2)));
    var sigmaV = sigma * Math.sqrt(m / det);
    var speed = Math.hypot(vx, vy);
    if (!(isFin(speed) && isFin(sigma)) || span < MIN_SPAN) return s;
    this.velocityX = vx; this.velocityY = vy;
    if (!(speed <= SPEED_CAP_PER_DIST * dist)) return s;
    if (speed < (NOISE_K + NOISE_DOF / (m - 2)) * sigmaV) return s;
    var r = NOISE_K * sigmaV / speed;
    var scale = r >= 1.0 ? 0.0 : 1.0 - r * r;
    if (scale <= 0.0) return s;
    var rel = speed * scale * flight / dist;
    if (rel <= KNEE_LO) return s;
    if (rel < KNEE_HI) scale *= (rel - KNEE_LO) / (KNEE_HI - KNEE_LO);
    var k = scale * flight;
    var shx = x + vx * k, shy = y + vy * k;
    if (!reachable(shx, shy, x, y, goalX, goalY)) return s;
    s.x = shx; s.y = shy; s.distance = Math.hypot(goalX - s.x, goalY - s.y); s.angle = Math.atan2(goalY - s.y, goalX - s.x);
    s.flightTime = flight; s.iterations = 0; s.valid = true;
    return s;
  };
  Lead.prototype.points = function () {
    var hT = this.histT, hX = this.histX, hY = this.histY, pT = this.pT, pX = this.pX, pY = this.pY;
    var now = hT[this.histHead], m = 0, i;
    this.updAge = this.histN > 0 ? (now - hT[(this.histHead - this.histN + 1 + CAP) % CAP]) * 1e-9 : 0.0;
    for (i = 0; i < this.histN; i++) {
      var idx = (this.histHead - i + CAP) % CAP;
      var age = (now - hT[idx]) * 1e-9;
      if (age > MAX_SPAN || (age > this.window && m >= this.minPoints)) break;
      var prev = (idx - 1 + CAP) % CAP;
      if (i === this.histN - 1 || hX[idx] !== hX[prev] || hY[idx] !== hY[prev]) {
        if (m === 0) this.updAge = age;
        pT[m] = -age; pX[m] = hX[idx] - hX[this.histHead]; pY[m] = hY[idx] - hY[this.histHead];
        m++;
      }
    }
    for (var a = 0, b = m - 1; a < b; a++, b--) {
      var t = pT[a]; pT[a] = pT[b]; pT[b] = t;
      t = pX[a]; pX[a] = pX[b]; pX[b] = t;
      t = pY[a]; pY[a] = pY[b]; pY[b] = t;
    }
    this.updInterval = m >= 3 ? (pT[m - 1] - pT[0]) / (m - 1) : 0.0;
    return m;
  };



  /* ---------- the HIVE: the published dimensions, inches (game manual section 9.6); the same model as BenchHive.java ---------- */
  var HV = { frameW: 49.46, frameD: 38.95, pivotZ: 43.95, pitch: 25.5, gap: 18.84, deep: 12.04, openW: 20.0, openH: 14.0, shoulder: 7.61, bottomZ: 53.5,
    tilt: Math.PI / 6, apexHalf: 0.6, ballR: 1.4, hy: FIELD.h / 2, lowestZ: 30.6, openTopZ: 65.6 };
  HV.hx = FIELD.w / 2 - HV.pitch / 2;                                   // the red HIVE, left of centre; its raised CELL faces the robots (towards -y)
  HV.cos = Math.cos(HV.tilt); HV.sin = Math.sin(HV.tilt);
  HV.lout = HV.gap / 2 + HV.deep;                                       // the opening's distance from the pivot axis along the tipped bar
  HV.v0 = (HV.bottomZ - HV.pivotZ - HV.lout * HV.sin) / HV.cos;        // bottom edge of the opening, up its own plane from the bar line
  var P0 = [HV.hx, HV.hy - HV.lout * HV.cos + HV.v0 * HV.sin, HV.pivotZ + HV.lout * HV.sin + HV.v0 * HV.cos];
  var B = [0, -HV.cos, HV.sin], EV = [0, HV.sin, HV.cos];               // B points out of the CELL (outward and up); EV up the opening's plane
  var POLY = [[-HV.openW / 2, 0], [HV.openW / 2, 0], [HV.openW / 2, HV.shoulder], [HV.apexHalf, HV.openH], [-HV.apexHalf, HV.openH], [-HV.openW / 2, HV.shoulder]];
  function clearance(u, v) {                                            // distance from (u, v) to the rim, positive inside the opening
    var best = Infinity;
    for (var i = 0; i < POLY.length; i++) {
      var a = POLY[i], b = POLY[(i + 1) % POLY.length], ex = b[0] - a[0], ey = b[1] - a[1];
      best = Math.min(best, (ex * (v - a[1]) - ey * (u - a[0])) / Math.hypot(ex, ey));
    }
    return best;
  }
  var AIM_V = (function () { var bv = 0, bc = -1; for (var k = 0; k <= 1400; k++) { var v = k * 0.01, c = clearance(0, v); if (c > bc) { bc = c; bv = v; } } return bv; })();
  var GOAL = { x: P0[0], y: P0[1] + AIM_V * EV[1], z: P0[2] + AIM_V * EV[2] };   // GhostShot's goal: the aim point on the plan, and its height

  /* ---------- ball flight (the benchmark's integrator): a hit is the ball's centre going in through the opening's plane, a ball radius clear of the rim ---------- */
  function sideOf(x, y, z) { return (x - P0[0]) * B[0] + (y - P0[1]) * B[1] + (z - P0[2]) * B[2]; }
  function newBall(x0, y0, speed, elev, az, ux, uy) {
    var b = { x: x0, y: y0, z: PHYS.z0, t: 0, vx: speed * Math.cos(elev) * Math.cos(az) + ux, vy: speed * Math.cos(elev) * Math.sin(az) + uy, vz: speed * Math.sin(elev), cross: null };
    b.side = sideOf(b.x, b.y, b.z); return b;
  }
  /* returns 1 when the ball went in through the plane (b.cross set), -1 when it hit the floor, else 0 */
  function stepBall(b, dt) {
    var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz), D = PHYS.drag;
    var nvx = b.vx + (-D * sp * b.vx) * dt, nvy = b.vy + (-D * sp * b.vy) * dt, nvz = b.vz + (-PHYS.g - D * sp * b.vz) * dt;
    var nx = b.x + nvx * dt, ny = b.y + nvy * dt, nz = b.z + nvz * dt, ns = sideOf(nx, ny, nz), out = 0;
    if (b.side > 0 && ns <= 0) {
      var f = b.side / (b.side - ns), qx = b.x + f * (nx - b.x), qy = b.y + f * (ny - b.y), qz = b.z + f * (nz - b.z);
      var u = qx - P0[0], v = (qy - P0[1]) * EV[1] + (qz - P0[2]) * EV[2], clr = clearance(u, v);
      b.cross = { u: u, v: v, vz: nvz, t: b.t + f * dt, clr: clr, hit: clr >= HV.ballR, x: qx, y: qy, z: qz, vx: nvx, vy: nvy }; out = 1;
    }
    b.vx = nvx; b.vy = nvy; b.vz = nvz; b.x = nx; b.y = ny; b.z = nz; b.t += dt; b.side = ns;
    if (out === 0 && b.z < 0) out = -1;
    return out;
  }
  function fly(x0, y0, speed, elev, az, ux, uy) {
    var b = newBall(x0, y0, speed, elev, az, ux, uy);
    while (b.t < 4.0) { var r = stepBall(b, PHYS.dt); if (r === 1) { var c = b.cross; return [c.u, c.v, c.vz, c.t, c.clr]; } if (r < 0) return null; }
    return null;
  }

  /* ---------- the made-up shooter (BenchHive's shooter 2): ONE wheel speed, only the hood follows the distance.
     The wheel speed and the distances were chosen by BenchHive's rule from parked shots only; the hood angle for each distance is solved here the same way the bench does
     (the steepest hood inside the 45 to 80 degree travel that sends a noise-free parked ball down through the aim point). check/sync.mjs compares all of it with the bench output. ---------- */
  var WHEEL = 216, TABLE_DIST = [30, 35, 40, 45, 50], HOOD_MIN = 45, HOOD_MAX = 80;
  function reach(d, speed, elev) { var r = fly(GOAL.x, GOAL.y - d, speed, elev, Math.PI / 2, 0, 0); return r === null || r[2] >= 0 ? NaN : r[1]; }
  function solveHood(d, speed) {
    var best = NaN, prevV = NaN, prevE = 0;
    for (var e = HOOD_MIN; e <= HOOD_MAX + 1e-9; e += 0.1) {
      var v = reach(d, speed, e * Math.PI / 180);
      if (!isNaN(prevV) && !isNaN(v) && (prevV - AIM_V) * (v - AIM_V) <= 0) {
        var lo = prevE, hi = e;
        for (var k = 0; k < 40; k++) {
          var mid = 0.5 * (lo + hi), vm = reach(d, speed, mid * Math.PI / 180);
          if (isNaN(vm) || (vm - AIM_V) * (prevV - AIM_V) > 0) lo = mid; else hi = mid;
        }
        best = hi * Math.PI / 180;
      }
      prevV = v; prevE = e;
    }
    return best;
  }
  function buildTable() {
    var TD = [], TV = [], TE = [], TT = [];
    for (var i = 0; i < TABLE_DIST.length; i++) {
      var d = TABLE_DIST[i], e = solveHood(d, WHEEL), r = fly(GOAL.x, GOAL.y - d, WHEEL, e, Math.PI / 2, 0, 0);
      TD.push(d); TV.push(WHEEL); TE.push(e); TT.push(r[3]);
    }
    return { d: TD, speed: TV, elev: TE, time: TT };
  }
  var TABLE = buildTable();
  function lookup(col, d) {                                             // the nearest row outside the table, no extrapolation (as the bench)
    var D = TABLE.d, n = D.length;
    if (d <= D[0]) return col[0];
    if (d >= D[n - 1]) return col[n - 1];
    var i = 1; while (d > D[i]) i++;
    var f = (d - D[i - 1]) / (D[i] - D[i - 1]);
    return col[i - 1] + f * (col[i] - col[i - 1]);
  }
  function angDiff(a, b) { return Math.atan2(Math.sin(a - b), Math.cos(a - b)); }
  var FLIGHT = lookup(TABLE.time, 0.5 * (TABLE.d[0] + TABLE.d[TABLE.d.length - 1]));   // GhostShot.flightSeconds: the table's flight time at the middle of its range

  /* what one setting does with one shot (BenchHive.command): your own lookup and aim, run on the real x, y (off) or on s.x, s.y (on). mode: 0 off, 1 on.
     d0, az0: distance and direction from the real position; dS, azS: the same from s.x, s.y. */
  function command(mode, d0, az0, dS, azS) {
    var dl = mode === 1 ? dS : d0, az = mode === 1 ? azS : az0;
    return { dist: dl, az: az, wheel: lookup(TABLE.speed, dl), elev: lookup(TABLE.elev, dl) };
  }
  function launchCalc(mode, d0, az0, dS, azS, g1, g2, g3, r0) {
    var c = command(mode, d0, az0, dS, azS);
    return fly(r0[0], r0[1], c.wheel * (1 + NOISE.speed * g1), c.elev + NOISE.elev * g2, c.az + NOISE.az * g3, r0[2], r0[3]);
  }

  function rng(seed) {
    var a = seed >>> 0;
    function u() { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    return { u: u, g: function () { var u1 = u() || 1e-12, u2 = u(); return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2); } };
  }

  /* ---------- the cases: where the robot is at the start of the pass (the pass clock is 0), its direction and speed. Shot k leaves at 0.15 + 0.15 k s. ---------- */
  var CASES = {
    parked: { label: 'Parked', speed: 0, dir: [0, 0], start: [GOAL.x, GOAL.y - 38] },
    across20: { label: '20 in/s across', speed: 20, dir: [1, 0], start: [GOAL.x - 2.5 * 0.15 * 20, GOAL.y - 38] },
    across40: { label: '40 in/s across', speed: 40, dir: [1, 0], start: [GOAL.x - 2.5 * 0.15 * 40, GOAL.y - 38] },
    toward40: { label: '40 in/s toward', speed: 40, dir: [0, 1], start: [GOAL.x, GOAL.y - 47] },
    away40: { label: '40 in/s away', speed: 40, dir: [0, -1], start: [GOAL.x, GOAL.y - 17] }
  };
  var CASE_IDS = ['parked', 'across20', 'across40', 'toward40', 'away40'];

  /* ---------- a lane anywhere on the field: the robot passes `want` half way through its shots. The whole drive, run-up and stop included, stays inside the walls and clear of
     the HIVE's frame, for an 18 in robot whose middle is the turret pivot. A fast drive that has no room for four shots there makes fewer (n: 4 .. 1; the other balls stay on board).
     When not even one fits, the drive moves to the nearest place where it does, and exact is false so the page can say so. ---------- */
  var DIRS = { right: [1, 0], left: [-1, 0], toward: [0, 1], away: [0, -1] }, HALF = ROBOT.size / 2, BRAKE = 120;
  var KEEP = { x0: FIELD.w / 2 - HV.frameW / 2 - HALF - 1, x1: FIELD.w / 2 + HV.frameW / 2 + HALF + 1, y0: FIELD.h / 2 - HV.frameD / 2 - HALF - 1, y1: FIELD.h / 2 + HV.frameD / 2 + HALF + 1 };   // where the robot's middle cannot be: the frame, plus half a robot and an inch
  function openSpot(x, y) { return !(x > KEEP.x0 && x < KEEP.x1 && y > KEEP.y0 && y < KEEP.y1); }
  /* is a straight drive from (ax, ay) to (bx, by), along x or y, inside the walls and clear of the frame all the way? */
  function clear(ax, ay, bx, by) {
    var x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by), e = 1e-9;
    return x0 >= HALF - e && x1 <= FIELD.w - HALF + e && y0 >= HALF - e && y1 <= FIELD.h - HALF + e && !(x1 > KEEP.x0 + e && x0 < KEEP.x1 - e && y1 > KEEP.y0 + e && y0 < KEEP.y1 - e);
  }
  function laneFor(speed, dirName, x, y, n) {                                                   // null when it does not fit
    var d = speed > 0 ? DIRS[dirName] : [0, 0], half = (n - 1) / 2 * SHOT_DT, back = speed * (SHOT_T0 + half), stop = speed * speed / (2 * BRAKE), S0 = [x - d[0] * back, y - d[1] * back];
    var end = function (cruise) { var a = speed * (half + cruise) + stop; return clear(S0[0], S0[1], x + d[0] * a, y + d[1] * a); };
    if (!end(0)) return null;
    var c = 0.45; while (c > 0 && !end(c)) c = Math.max(0, c - 0.05);                            // keeps driving a little after the last shot when there is room
    return { speed: speed, dir: d, dirName: dirName, at: [x, y], start: S0, cruise: c, n: n };
  }
  function laneAt(speed, dirName, x, y, most) {                                                  // most: at most this many shots (default 4)
    var L = null, n, best = null, bd = 1e9; most = most || N_SHOTS;
    for (n = most; n > 0 && !L; n--) L = laneFor(speed, dirName, x, y, n);
    if (!L) {
      for (var i = HALF; i <= FIELD.w - HALF; i += 1.5) for (var j = HALF; j <= 58; j += 1.5) { var q = Math.hypot(i - x, j - y); if (q < bd && laneFor(speed, dirName, i, j, 1)) { bd = q; best = [i, j]; } }
      for (n = most; n > 0 && !L; n--) L = laneFor(speed, dirName, best[0], best[1], n);
    }
    L.want = [x, y]; L.exact = L.at[0] === x && L.at[1] === y; return L;
  }
  function inTable(d) { return d >= TABLE.d[0] && d <= TABLE.d[TABLE.d.length - 1]; }           // false for NaN
  /* The firing rule, the same as the page's snippet and BenchHeat.mayFire: the distance looked up is in the table, and with GhostShot on the shot is really led (valid) unless the
     robot is parked. Returns '' to fire, or why not: 'table' or 'lead'. */
  function holdWhy(mode, dist, valid, parked) { return !inTable(dist) ? 'table' : mode === 1 && !valid && !parked ? 'lead' : ''; }

  /* ---------- one pass: four shots, fired in both settings from one robot path, one set of readings and one set of scatter numbers ---------- */
  function createRun(opt) {
    var cs = opt.lane || CASES[opt.caseId], total = cs.n || N_SHOTS, LAST = SHOT_T0 + (total - 1) * SHOT_DT, rule = !!opt.rule, seed = opt.seed == null ? 1 : opt.seed, speed = cs.speed, dx = cs.dir[0], dy = cs.dir[1], S0 = cs.start;
    var rLoop = rng(seed * 2 + 1), rShot = rng(seed * 2 + 2);
    var lead = new Lead(); lead.flightSeconds = FLIGHT; if (opt.leadEnabled === false) lead.enabled = false;
    var tCruise = LAST + (cs.cruise == null ? 0.45 : cs.cruise), tStop = tCruise + speed / BRAKE;     // keeps cruising a little after the last shot, then brakes
    function posAt(t) {
      if (speed <= 0) return [S0[0], S0[1]];
      var s, v;
      if (t <= tCruise) { s = speed * t; v = speed; }
      else { var dt = t - tCruise, tb = speed / BRAKE; if (dt < tb) { s = speed * tCruise + speed * dt - 0.5 * BRAKE * dt * dt; v = speed - BRAKE * dt; } else { s = speed * tCruise + speed * speed / (2 * BRAKE); v = 0; } }
      return [S0[0] + dx * s, S0[1] + dy * s, dx * v, dy * v];
    }
    var run = {
      caseId: opt.caseId, lane: cs, speed: speed, seed: seed, rule: rule, t: 0, done: false, total: total, tLast: LAST, taken: 0, balls: [], landed: [], shots: [], acc: 0,
      tally: [0, 1].map(function () { return { fired: 0, held: 0, inn: 0, landed: 0 }; }),
      robot: { x: S0[0], y: S0[1], vx: 0, vy: 0 }, cmd: [null, null], loop: null, log: []
    };
    run.onBoard = function (m) { return N_SHOTS - run.tally[m].fired; };
    var simT = 0, nextLoop = 0;
    function loopTick(tl) {
      var p = posAt(tl);
      var rx = Math.round((p[0] + NOISE.pos * rLoop.g()) / 0.01) * 0.01, ry = Math.round((p[1] + NOISE.pos * rLoop.g()) / 0.01) * 0.01;
      var a = lead.lead(rx, ry, GOAL.x, GOAL.y, 1000000000 + Math.round(tl * 1e9));
      var d0 = Math.hypot(GOAL.x - rx, GOAL.y - ry), az0 = Math.atan2(GOAL.y - ry, GOAL.x - rx), dS = Math.hypot(GOAL.x - a.x, GOAL.y - a.y), azS = Math.atan2(GOAL.y - a.y, GOAL.x - a.x);   // on: your lookup and aim on s.x, s.y
      run.loop = { t: tl, rx: rx, ry: ry, d0: d0, az0: az0, dS: dS, azS: azS, valid: a.valid, sx: a.x, sy: a.y, inTable: [inTable(d0), inTable(dS)], why: [holdWhy(0, d0, a.valid, speed <= 0), holdWhy(1, dS, a.valid, speed <= 0)] };
      if (opt.log) run.log.push({ nanos: 1000000000 + Math.round(tl * 1e9), rx: rx, ry: ry, d0: d0, az0: az0, dS: dS, azS: azS, sd: a.distance, sa: a.angle, valid: a.valid });
      for (var m = 0; m < 2; m++) run.cmd[m] = command(m, d0, az0, dS, azS);
      run.loop.sd = a.distance; run.loop.sa = a.angle;
      nextLoop = tl + NOISE.loop * (0.75 + 0.5 * rLoop.u());
    }
    function landing(b, r) {
      var hit = r === 1 && b.cross.hit;
      return r === 1 ? { hit: hit, u: b.cross.u, v: b.cross.v, clr: b.cross.clr, x: b.cross.x, y: b.cross.y, z: b.cross.z } : { hit: false, u: NaN, v: NaN, clr: -Infinity, x: b.x, y: b.y, z: b.z };
    }
    function fire() {
      var p = posAt(simT), g1 = rShot.g(), g2 = rShot.g(), g3 = rShot.g(), L = run.loop, sh = { k: run.taken, t: simT, origin: [p[0], p[1]], vel: [p[2] || 0, p[3] || 0], scatter: [g1, g2, g3], loop: L, mode: [], land: [null, null], held: [false, false], why: ['', ''], would: [null, null] };
      for (var m = 0; m < 2; m++) {
        var c = run.cmd[m], b = newBall(p[0], p[1], c.wheel * (1 + NOISE.speed * g1), c.elev + NOISE.elev * g2, c.az + NOISE.az * g3, p[2] || 0, p[3] || 0);
        sh.mode.push({ wheel: c.wheel, elev: c.elev, az: c.az, dist: c.dist });
        if (rule && L.why[m]) {                           // held: the ball stays in the hopper. Fly it on paper only, to show where it would have gone
          sh.held[m] = true; sh.why[m] = L.why[m]; run.tally[m].held++;
          var path = [b.x, b.y, b.z], r = 0, n = 0; while (r === 0 && b.t < 4) { r = stepBall(b, PHYS.dt); if (++n % 12 === 0) path.push(b.x, b.y, b.z); }
          if (r === 1) path.push(b.cross.x, b.cross.y, b.cross.z);
          sh.would[m] = { land: landing(b, r), path: path }; continue;
        }
        b.mode = m; b.k = run.taken; b.n = 0; b.sx = p[0]; b.sy = p[1];
        run.balls.push(b); run.tally[m].fired++;
      }
      run.shots.push(sh); run.taken++;
    }
    var p0 = posAt(0); run.robot.x = p0[0]; run.robot.y = p0[1];
    loopTick(0);
    run.advance = function (dt) {
      simT += dt; run.t = simT;
      var p = posAt(simT); run.robot.x = p[0]; run.robot.y = p[1]; run.robot.vx = p[2] || 0; run.robot.vy = p[3] || 0;
      while (nextLoop <= simT) loopTick(nextLoop);
      if (run.taken < total && simT >= SHOT_T0 + SHOT_DT * run.taken - 1e-9) fire();
      for (var i = run.balls.length - 1; i >= 0; i--) {
        var b = run.balls[i], r = stepBall(b, PHYS.dt);
        if (r !== 0 || b.t > 4) {
          var land = landing(b, r); run.tally[b.mode].landed++; if (land.hit) run.tally[b.mode].inn++;
          run.shots[b.k].land[b.mode] = land; b.land = land; b.state = r === 1 ? 'crossed' : 'floor';
          run.landed.push(b); run.balls.splice(i, 1);
        }
      }
      if (run.taken === total && run.balls.length === 0 && simT >= tStop + 0.3) run.done = true;   // a pass that held every shot still shows the whole drive
    };
    /* advance by real time; fixed 1 ms steps, the remainder carries over */
    run.step = function (seconds) {
      run.acc += seconds; var n = Math.floor(run.acc / PHYS.dt + 1e-9); run.acc -= n * PHYS.dt;
      for (var i = 0; i < n && !run.done; i++) run.advance(PHYS.dt);
    };
    run.finish = function () { var guard = 0; while (!run.done && guard++ < 20000000) run.advance(PHYS.dt); };
    run.posAt = posAt; run.tStop = tStop;
    return run;
  }

  return { FIELD: FIELD, PHYS: PHYS, NOISE: NOISE, ROBOT: ROBOT, N_SHOTS: N_SHOTS, MODES: MODES, TABLE: TABLE, FLIGHT: FLIGHT, WHEEL: WHEEL, HOOD_MIN: HOOD_MIN, HOOD_MAX: HOOD_MAX, HIVE: HV, P0: P0, B: B, EV: EV, POLY: POLY, AIM_V: AIM_V, GOAL: GOAL,
    CASES: CASES, CASE_IDS: CASE_IDS, DIRS: DIRS, KEEP: KEEP, laneAt: laneAt, openSpot: openSpot, inTable: inTable, holdWhy: holdWhy, SHOT_T0: SHOT_T0, SHOT_DT: SHOT_DT, GhostShot: GhostShot, Lead: Lead, createRun: createRun, fly: fly, lookup: lookup, command: command, launchCalc: launchCalc,
    clearance: clearance, angDiff: angDiff, sideOf: sideOf, stepBall: stepBall, newBall: newBall };
})();
