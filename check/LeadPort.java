package ghostshot;

import java.io.BufferedReader;
import java.io.InputStreamReader;

/**
 * Test harness for check/sim.mjs. Lives in package ghostshot because it calls the package-private
 * GhostShot.lead(x, y, goalX, goalY, nanos). Reads commands on stdin, prints one result line per L:
 *   R                      GhostShot.reset()
 *   E enabled flight       GhostShot.enabled, GhostShot.flightSeconds
 *   L x y gx gy nanos      GhostShot.lead(...); prints valid x y distance angle flightTime iterations velocityX velocityY
 */
public class LeadPort {
    public static void main(String[] a) throws Exception {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
        String line;
        while ((line = in.readLine()) != null) {
            line = line.trim();
            if (line.isEmpty()) continue;
            String[] t = line.split(" ");
            if (t[0].equals("R")) {
                GhostShot.reset();
            } else if (t[0].equals("E")) {
                GhostShot.enabled = t[1].equals("1");
                GhostShot.flightSeconds = Double.parseDouble(t[2]);
            } else {
                GhostShot.Shot s = GhostShot.lead(d(t[1]), d(t[2]), d(t[3]), d(t[4]), Long.parseLong(t[5]));
                System.out.println(s.valid + " " + s.x + " " + s.y + " " + s.distance + " " + s.angle + " " + s.flightTime
                        + " " + s.iterations + " " + GhostShot.velocityX + " " + GhostShot.velocityY);
            }
        }
    }

    static double d(String s) {
        return Double.parseDouble(s);
    }
}
