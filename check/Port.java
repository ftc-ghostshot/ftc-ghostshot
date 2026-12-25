import ghostshot.GhostShot;
import java.io.*;
import java.util.*;

/** Reads test cases on stdin, prints GhostShot.adjust results with full precision. See sim.mjs for the format. */
public class Port {
    public static void main(String[] a) throws Exception {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
        String line;
        while ((line = in.readLine()) != null) {
            line = line.trim();
            if (line.isEmpty()) continue;
            String[] t = line.split(" ");
            int i = 0;
            int form = Integer.parseInt(t[i++]);   // 6 or 8 argument form
            int kind = Integer.parseInt(t[i++]);   // 0 constant, 1 table, 2 function a + b d
            double x = d(t[i++]), y = d(t[i++]), h = d(t[i++]), vx = d(t[i++]), vy = d(t[i++]), om = d(t[i++]);
            double tx = d(t[i++]), ty = d(t[i++]), rd = d(t[i++]), of = d(t[i++]), ol = d(t[i++]);
            GhostShot s;
            if (kind == 0) {
                s = new GhostShot(d(t[i++]));
            } else if (kind == 1) {
                int n = Integer.parseInt(t[i++]);
                double[] D = new double[n], T = new double[n];
                for (int k = 0; k < n; k++) { D[k] = d(t[i++]); T[k] = d(t[i++]); }
                s = new GhostShot(D, T);
            } else {
                final double fa = d(t[i++]), fb = d(t[i++]);
                s = new GhostShot(dist -> fa + fb * dist);
            }
            s.releaseDelay(rd).launcherOffset(of, ol);
            GhostShot.Shot r = form == 6 ? s.adjust(x, y, vx, vy, tx, ty) : s.adjust(x, y, h, vx, vy, om, tx, ty);
            System.out.println(r.valid + " " + r.x + " " + r.y + " " + r.distance + " " + r.angle + " " + r.flightTime + " " + r.iterations);
        }
    }
    static double d(String s) { return Double.parseDouble(s); }
}
