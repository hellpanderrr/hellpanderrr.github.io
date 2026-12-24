// Shim: the test harness imports scripts/tests/setup.cjs for localStorage.
// validate.mjs lives outside scripts/tests, so it cannot `import "../setup.cjs"`
// relatively. This re-exports the real setup by absolute Windows file URL.
import { pathToFileURL } from "node:url";
import path from "node:path";
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\//, ""));
await import(pathToFileURL(path.join(HERE, "../../scripts/tests/setup.cjs")).href);
