import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

const fixtureEnv = {
  ...process.env,
  WORKSPACE_ENABLED: "true",
  SUPABASE_URL: "https://aaaaaaaaaaaaaaaaaaaa.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
  SUPABASE_DB_URL: "postgresql://postgres.aaaaaaaaaaaaaaaaaaaa:fixture@aws-1-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=verify-full",
};

function preflight(github, env = fixtureEnv) {
  return spawnSync(process.execPath, ["--input-type=module", "-"], {
    encoding: "utf8",
    env,
    input: `
      import assert from "node:assert/strict";
      globalThis.fetch = async (url, options) => {
        assert.equal(url.href, process.env.SUPABASE_URL + "/auth/v1/settings");
        assert.equal(options.headers.apikey, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
        assert.equal(options.redirect, "error");
        return Response.json({ external: { github: ${github} } });
      };
      process.argv.push("--verify-auth");
      await import("./scripts/configure-workspace-host.mjs");
    `,
  });
}

test("workspace deploy accepts a matching project with GitHub sign-in enabled", () => {
  const result = preflight(true);
  assert.equal(result.status, 0, result.stderr);
});

test("workspace deploy stops when GitHub sign-in is disabled", () => {
  const result = preflight(false);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Enable the GitHub sign-in provider/);
  assert.doesNotMatch(result.stderr, /sb_publishable_fixture|:fixture@/);
});

test("workspace deploy rejects a connection for another project", () => {
  const result = preflight(true, {
    ...fixtureEnv,
    SUPABASE_DB_URL: fixtureEnv.SUPABASE_DB_URL.replace("postgres.aaaaaaaaaaaaaaaaaaaa", "postgres.bbbbbbbbbbbbbbbbbbbb"),
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /target the same Supabase project/);
});
