// Shim: the test harness imports scripts/tests/setup.cjs for localStorage.
// validate.mjs lives outside scripts/tests; resolve relatively to this file
// (URL resolution, not cwd-relative paths — correct on Windows too).
await import(new URL("../../scripts/tests/setup.cjs", import.meta.url).href);
