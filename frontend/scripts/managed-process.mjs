import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

export function stopProcessTree(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === "win32") {
    const taskkill = path.join(process.env.SystemRoot || "C:\Windows", "System32", "taskkill.exe");
    spawnSync(taskkill, ["/PID", String(child.pid), "/T", "/F"], {
      windowsHide: true, stdio: "ignore", timeout: 10_000,
    });
  } else {
    try { process.kill(-child.pid, "SIGTERM"); }
    catch (error) { if (error.code !== "ESRCH") throw error; }
  }
}

export function startManagedProcess(command, args, options = {}) {
  const child = spawn(command, args, {
    ...options, stdio: "inherit", detached: process.platform !== "win32",
  });
  const cleanup = () => stopProcessTree(child);
  const terminate = () => {
    cleanup();
    process.exitCode = 0;
  };
  process.once("exit", cleanup);
  process.once("SIGINT", terminate);
  process.once("SIGTERM", terminate);
  child.once("close", () => {
    process.removeListener("exit", cleanup);
    process.removeListener("SIGINT", terminate);
    process.removeListener("SIGTERM", terminate);
  });
  return child;
}
