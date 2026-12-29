import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cli = fileURLToPath(new URL("../bin/sarvam.js", import.meta.url));
const pkg = createRequire(import.meta.url)("../../package.json");

test("version matches the packed module without credentials", () => {
  for (const flag of ["--version", "-v"]) {
    assert.equal(execFileSync(process.execPath, [cli, flag], {encoding: "utf8"}).trim(), pkg.version);
  }
});

test("rejects invalid timeouts before provider setup", () => {
  for (const args of [[], ["no"], ["-1"], ["0"], ["1.5"], ["2147484"]]) {
    const result = spawnSync(process.execPath, [cli, "--shell-timeout", ...args], {encoding: "utf8"});
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Invalid shell timeout/);
  }
});

test("config timeout reaches the shell and the flag takes precedence", t => {
  const home = mkdtempSync(join(tmpdir(), "cli-timeout-"));
  t.after(() => rmSync(home, {recursive: true, force: true}));
  mkdirSync(join(home, ".sarvam"));
  writeFileSync(join(home, ".sarvam/config.json"), JSON.stringify({shellTimeout: 1}));
  const run = (args: string[]) => spawnSync(process.execPath, [cli, ...args], {
    cwd: home, env: {...process.env, HOME: home, USERPROFILE: home, SARVAM_API_KEY: "test-only"},
    input: '! node -e "setTimeout(()=>console.log(42), 1450)"\n', encoding: "utf8", timeout: 8000
  });
  const configured = run([]);
  assert.match(configured.stdout, /timed out after 1s/);
  const overridden = run(["--shell-timeout", "5"]);
  assert.doesNotMatch(overridden.stdout, /timed out/);
  assert.match(overridden.stdout, /42/);
});
