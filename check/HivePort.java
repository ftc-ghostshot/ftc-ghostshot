package ghostshot;

import java.io.BufferedReader;
import java.io.InputStreamReader;

/**
 * Test harness for check/sim.mjs: the HIVE benchmark's own code, driven from stdin. Lives in package ghostshot because BenchHive's helpers are package-private.
 *   T                              prints the aim point, its height, the flight time, then one line per table row: distance speed hood time
 *   M mode d0 az0 dS azS           prints what a setting commands: lookup distance, azimuth, wheel, hood
 *   X mode d0 az0 dS azS g1 g2 g3 x y vx vy   prints where the ball goes through the opening's plane: u v vz t clearance (or null)
 *   C u v                          prints the distance from (u, v) to the rim
 */
public class HivePort {
    public static void main(String[] a) throws Exception {
        BenchHive.cur = BenchHive.buildShooter1();
        final BenchHive.Shooter s2 = BenchHive.tuneFixed(null);          // the bench's own rule; the page uses shooter 2 when it holds up
        if (s2 != null && s2.d[s2.d.length - 1] - s2.d[0] >= 20) { BenchHive.cur = s2; }
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
        String line;
        while ((line = in.readLine()) != null) {
            line = line.trim();
            if (line.isEmpty()) continue;
            String[] t = line.split(" ");
            if (t[0].equals("T")) {
                System.out.println(BenchHive.AX + " " + BenchHive.AY + " " + BenchHive.AZ + " " + BenchHive.AIM_V + " " + BenchHive.cur.flight);
                for (int i = 0; i < BenchHive.cur.d.length; i++) System.out.println(BenchHive.cur.d[i] + " " + BenchHive.cur.v[i] + " " + BenchHive.cur.e[i] + " " + BenchHive.cur.t[i]);
            } else if (t[0].equals("M")) {
                double[] c = BenchHive.command(Integer.parseInt(t[1]), d(t[2]), d(t[3]), d(t[4]), d(t[5]));
                System.out.println(c[0] + " " + c[1] + " " + c[2] + " " + c[3]);
            } else if (t[0].equals("X")) {
                double[] r = BenchHive.launch(Integer.parseInt(t[1]), d(t[2]), d(t[3]), d(t[4]), d(t[5]), d(t[6]), d(t[7]), d(t[8]), new double[] {d(t[9]), d(t[10]), d(t[11]), d(t[12])});
                System.out.println(r == null ? "null" : r[0] + " " + r[1] + " " + r[2] + " " + r[3] + " " + r[4]);
            } else if (t[0].equals("C")) {
                System.out.println(BenchHive.clearance(d(t[1]), d(t[2])));
            }
        }
    }

    static double d(String s) {
        return Double.parseDouble(s);
    }
}
