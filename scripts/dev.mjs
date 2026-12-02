import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { startManagedProcess, stopProcessTree } from "../frontend/scripts/managed-process.mjs";

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
if (process.platform !== "win32") throw new Error("Use this local restart command on Windows.");
const powershell = path.join(process.env.SystemRoot || "C:\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
const cleanup = spawnSync(powershell, [
  "-NoProfile", "-ExecutionPolicy", "RemoteSigned", "-File", path.join(workspace, "scripts/Stop-Dev.ps1"),
], { cwd: workspace, stdio: "inherit", windowsHide: true });
if (cleanup.error) throw cleanup.error;
if (cleanup.status !== 0) process.exit(cleanup.status ?? 1);
if (process.argv.includes("stop")) process.exit(0);

const backend = startManagedProcess("dotnet", [
  "run", "--project", "src/DentalManagement.Api", "--launch-profile", "http",
], { cwd: workspace });
const frontend = startManagedProcess(process.execPath, [
  path.join(workspace, "frontend/scripts/dev.mjs"),
], { cwd: workspace });

for (const [name, child, other] of [["Backend", backend, frontend], ["Frontend", frontend, backend]]) {
  child.once("error", error => {
    console.error(name + ": " + error.message);
    stopProcessTree(other);
    process.exitCode = 1;
  });
  child.once("exit", code => {
    stopProcessTree(other);
    if (code) process.exitCode = code;
  });
}
console.log("Starting backend and frontend. Press Ctrl+C to stop both.");
