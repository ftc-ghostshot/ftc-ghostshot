package ghostshot;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.tools.Diagnostic;
import javax.tools.DiagnosticCollector;
import javax.tools.JavaCompiler;
import javax.tools.JavaFileObject;
import javax.tools.SimpleJavaFileObject;
import javax.tools.ToolProvider;
import org.junit.jupiter.api.Test;

/**
 * Compiles every {@code java} code fence in README.md and docs/GUIDE.md against the library, with stub declarations for the
 * names a team's own code would provide, so a snippet cannot drift from the API.
 */
class SnippetsCompileTest {

    private static final String STUBS = ""
            + "package ghostshot;\n"
            + "class Pt { double x, y; }\n"
            + "class ShotParams { double wheel, hood; }\n"
            + "class Table { ShotParams lookup(double x, double y) { return new ShotParams(); } }\n"
            + "class TurretStub { void aimFieldAngle(double a) {} }\n"
            + "class Num { double get(double d) { return d; } void set(double d) {} void setTarget(double d) {} void fire() {} }\n"
            + "class Pad { boolean a; }\n"
            + "class Tele { void addData(String k, Object v) {} }\n"
            + "public class Snip {\n"
            + "    double x, y, vx, vy, omega, heading, goalX, goalY, gx, gy, turretX, turretY, mountAngle;\n"
            + "    double[] dist = {20, 30, 40, 50, 60}, wheel = {1230, 1330, 1430, 1530, 1630}, hood = {.56, .58, .6, .62, .64};\n"
            + "    boolean aWas, readyToShoot, parked;\n"
            + "    double speedFor(double d) { return d; } double hoodFor(double d) { return d; }\n"
            + "    static final double TABLE_MIN = 30, TABLE_MAX = 50, FLIGHT_SECONDS = 0.6;\n"
            + "    Pt goal = new Pt(); Table table = new Table(); TurretStub turret = new TurretStub();\n"
            + "    Num shooter = new Num(), feeder = new Num();\n"
            + "    Pad gamepad1 = new Pad(); Tele telemetry = new Tele();\n"
            + "    static double wrap(double a) { return a; }\n"
            + "    void setWheel(double w) {} void setHood(double h) {}\n"
            + "    void run() throws Exception {\n"
            + "%s\n"
            + "    }\n"
            + "}\n";

    static List<String> fences(Path file) throws Exception {
        String text = new String(Files.readAllBytes(file), StandardCharsets.UTF_8);
        Matcher m = Pattern.compile("```java\\n(.*?)```", Pattern.DOTALL).matcher(text);
        List<String> out = new ArrayList<>();
        while (m.find()) {
            out.add(m.group(1));
        }
        return out;
    }

    private static class Source extends SimpleJavaFileObject {
        private final String code;

        Source(String name, String code) {
            super(URI.create("string:///ghostshot/" + name + ".java"), Kind.SOURCE);
            this.code = code;
        }

        @Override
        public CharSequence getCharContent(boolean ignoreEncodingErrors) {
            return code;
        }
    }

    private static int compileAll(Path file, List<String> errors) throws Exception {
        JavaCompiler jc = ToolProvider.getSystemJavaCompiler();
        assertNotNull(jc, "needs a JDK (not a JRE) to compile the snippets");
        int n = 0;
        Path out = Files.createTempDirectory("snippets");
        String cp = System.getProperty("java.class.path");
        for (String fence : fences(file)) {
            DiagnosticCollector<JavaFileObject> diags = new DiagnosticCollector<>();
            // "hood" is a column of numbers in the GhostFit example and a servo in the shot code
            String stubs = fence.contains("hood.set(") ? STUBS.replace(", hood = {.56, .58, .6, .62, .64};", "; Num hood = new Num();") : STUBS;
            String code = String.format(stubs, fence);
            boolean ok;
            Path dir = Files.createDirectories(out.resolve("s" + n));
            List<String> options = new ArrayList<>();
            options.add("-d");
            options.add(dir.toString());
            options.add("-cp");
            options.add(cp);
            options.add("--release");
            options.add("8");
            ok = jc.getTask(null, null, diags, options, null, Collections.singletonList(new Source("Snip", code))).call();
            if (!ok) {
                for (Diagnostic<? extends JavaFileObject> d : diags.getDiagnostics()) {
                    if (d.getKind() == Diagnostic.Kind.ERROR) {
                        errors.add(file.getFileName() + " fence " + n + ": " + d.getMessage(null) + "\n" + fence);
                    }
                }
            }
            n++;
        }
        return n;
    }

    private static Path root() {
        Path p = Paths.get("").toAbsolutePath();
        return new File(p.toFile(), "README.md").exists() ? p : p.getParent();
    }

    @Test
    void everyJavaFenceInTheReadmeCompiles() throws Exception {
        List<String> errors = new ArrayList<>();
        int n = compileAll(root().resolve("README.md"), errors);
        assertTrue(n >= 6, "expected the README's java snippets, found " + n);
        assertEquals(0, errors.size(), String.join("\n---\n", errors));
    }

    @Test
    void everyJavaFenceInTheGuideCompiles() throws Exception {
        List<String> errors = new ArrayList<>();
        int n = compileAll(root().resolve("docs").resolve("GUIDE.md"), errors);
        assertTrue(n >= 3, "expected the guide's java snippets, found " + n);
        assertEquals(0, errors.size(), String.join("\n---\n", errors));
    }
}
