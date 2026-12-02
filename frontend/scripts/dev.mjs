import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startManagedProcess } from "./managed-process.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import nextEnv from "@next/env";

const directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
nextEnv.loadEnvConfig(directory, true);
const args = process.argv.slice(2);
const portIndex = args.findIndex(value => value === "--port" || value === "-p");
const suppliedPort = args.find(value => value.startsWith("--port="))?.split("=")[1];
const firstPort = Number(portIndex >= 0 ? args[portIndex + 1] : suppliedPort ?? process.env.PORT ?? 3000);
if (!Number.isInteger(firstPort) || firstPort < 1 || firstPort > 65535) {
  console.error("Port must be an integer between 1 and 65535.");
  process.exit(1);
}
if (portIndex >= 0) args.splice(portIndex, 2);
const forwarded = args.filter(value => !value.startsWith("--port="));

function isAvailable(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", error => {
      if (error.code === "EADDRINUSE" || error.code === "EACCES") resolve(false);
      else reject(error);
    });
    server.listen(port, () => server.close(() => resolve(true)));
  });
}

let port = firstPort;
while (port <= 65535 && !await isAvailable(port)) port++;
if (port > 65535) throw new Error("No available port was found.");
if (port !== firstPort) console.log("Port " + firstPort + " is occupied. Using http://localhost:" + port);
mkdirSync(path.join(directory, ".next-dev"), { recursive: true });
writeFileSync(path.join(directory, ".next-dev", "tsconfig.dev-" + port + ".json"), JSON.stringify({
  extends: "../tsconfig.json",
  compilerOptions: { baseUrl: ".." },
  exclude: ["../node_modules"],
  include: [
    "../next-env.d.ts", "../src/**/*.ts", "../src/**/*.tsx",
    "./dev-" + port + "/types/**/*.ts", "./dev-" + port + "/dev/types/**/*.ts",
  ],
}, null, 2));
const child = startManagedProcess(process.execPath, [
  path.join(directory, "node_modules/next/dist/bin/next"), "dev", "--port", String(port), ...forwarded,
], {
  cwd: directory,
  stdio: "inherit",
  env: {
    ...process.env,
    PORT: String(port),
    PORTAL_ORIGIN: "http://localhost:" + port,
    DENTAL_DEV_PORT: String(port),
  },
});
child.once("error", error => { console.error(error.message); process.exitCode = 1; });
child.once("exit", code => { process.exitCode = code ?? 0; });
