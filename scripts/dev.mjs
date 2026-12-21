import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { apiHealthPath, isDevApiRunning } from "../server/src/utils/apiHealth.js";

const api = {
  name: "API", folder: "server", port: 4000, healthPath: apiHealthPath,
  args: ["src/index.js"],
};
const vite = ["node_modules/vite/bin/vite.js", "--strictPort"];
const storefront = {
  name: "Storefront", folder: "frontend", port: 5173,
  title: "<title>D2 Clothing", args: vite,
};
const admin = {
  name: "Admin", folder: "backend", port: 5174,
  title: "<title>D2 Store Admin</title>", args: vite,
};

const children = new Set();
const shutdown = new AbortController();

function stop(exitCode) {
  if (shutdown.signal.aborted) return;
  process.exitCode = exitCode;
  shutdown.abort();
  for (const child of children) child.kill("SIGTERM");
}

process.on("SIGINT", () => stop(130));
process.on("SIGTERM", () => stop(143));

async function isRunning(app) {
  if (app === api) return isDevApiRunning(app.port);

  let response;
  try {
    response = await fetch(`http://127.0.0.1:${app.port}/`, {
      redirect: "manual",
      signal: AbortSignal.timeout(2000),
    });
  } catch (error) {
    if (error.cause?.code === "ECONNREFUSED") return false;
    throw new Error(`Could not check port ${app.port} for the D2 ${app.name}.`);
  }

  if (response.ok && (await response.text()).includes(app.title)) return true;

  throw new Error(`Port ${app.port} is in use by another service. Free it before starting the D2 ${app.name}.`);
}

function start(app) {
  const child = spawn(process.execPath, app.args, {
    cwd: new URL(`../${app.folder}/`, import.meta.url),
    env: app === api ? { ...process.env, PORT: String(api.port) } : process.env,
    stdio: ["ignore", "inherit", "inherit"],
    detached: process.platform !== "win32",
  });
  children.add(child);
  child.on("error", (error) => {
    console.error(`${app.name} could not start. ${error.message}`);
    stop(1);
  });
  child.on("exit", (code) => {
    children.delete(child);
    if (shutdown.signal.aborted) return;
    console.error(`${app.name} exited. Stopping the other apps started by this command.`);
    stop(code || 1);
  });
}

try {
  const apps = [api, storefront, admin];
  const running = await Promise.all(apps.map(isRunning));
  for (const [index, app] of apps.entries()) {
    if (running[index]) console.log(`D2 ${app.name} is already running at http://localhost:${app.port}${app.healthPath ?? "/"}`);
  }

  if (!running[0]) {
    start(api);
    const deadline = Date.now() + 20000;
    while (!(await isRunning(api))) {
      if (Date.now() >= deadline) throw new Error("The D2 API did not become ready. Check the API output and MongoDB connection.");
      await delay(250, undefined, { signal: shutdown.signal });
    }
  }

  for (const [index, app] of apps.entries()) {
    if (index > 0 && !running[index] && !shutdown.signal.aborted) start(app);
  }
} catch (error) {
  if (!shutdown.signal.aborted) {
    console.error(error.message);
    stop(1);
  }
}
