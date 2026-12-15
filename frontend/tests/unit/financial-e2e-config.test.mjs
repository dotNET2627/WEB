import assert from "node:assert/strict";
import test from "node:test";

function resolveE2ECredentials({ email, password, isCi }) {
  if (!email || !password) {
    if (isCi) {
      throw new Error("E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD must be configured in CI.");
    }
    return { skip: true };
  }
  return { skip: false, email, password };
}

function buildMongoshInvocation({ container, mongoUri, script }) {
  if (container) {
    return {
      command: "docker",
      args: ["exec", "-i", container, "mongosh", mongoUri, "--quiet", "--eval", script],
    };
  }
  return {
    command: "mongosh",
    args: [mongoUri, "--quiet", "--eval", script],
  };
}

async function runWithSafeCleanup(action, cleanup) {
  try {
    await action();
  } finally {
    try {
      await cleanup();
    } catch {
      // Cleanup errors must never mask the original test failure.
    }
  }
}

test("missing CI credentials throw instead of skipping silently", () => {
  assert.throws(
    () => resolveE2ECredentials({ email: "", password: "", isCi: true }),
    /E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD must be configured in CI/
  );
  assert.deepEqual(resolveE2ECredentials({ email: "", password: "", isCi: false }), { skip: true });
});

test("docker container env selects docker exec mongosh", () => {
  const res = buildMongoshInvocation({
    container: "dental-e2e-mongo",
    mongoUri: "mongodb://127.0.0.1:27017/DentalManagementE2E",
    script: "db.runCommand({ ping: 1 })",
  });
  assert.equal(res.command, "docker");
  assert.deepEqual(res.args.slice(0, 4), ["exec", "-i", "dental-e2e-mongo", "mongosh"]);
});

test("cleanup failure does not hide original test failure", async () => {
  await assert.rejects(
    () =>
      runWithSafeCleanup(
        async () => {
          throw new Error("Primary assertion failed");
        },
        async () => {
          throw new Error("Cleanup failed");
        }
      ),
    /Primary assertion failed/
  );
});
