import { spawn } from "node:child_process";
import { existsSync, readdirSync, statSync, watch } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const watchedDirs = new Set();
let child = null;
let restartTimer = null;
let lastRestartAt = 0;
let lastRestartReason = "";
let restarting = false;
let shuttingDown = false;

startServer();
watchRoot();
watchSourceTree(join(rootDir, "src"));

function startServer() {
  child = spawn(process.execPath, ["server.mjs"], {
    cwd: rootDir,
    stdio: "inherit",
    env: {
      ...process.env,
      PREVIEW_LIVE_RELOAD: "true"
    }
  });

  child.on("exit", (code, signal) => {
    if (shuttingDown || restarting) return;
    if (code !== 0) {
      console.log(`Preview server exited with ${signal || code}.`);
    }
  });
}

function watchRoot() {
  watch(rootDir, (_eventType, filename) => {
    if (String(filename || "") === "server.mjs") {
      scheduleRestart("server.mjs");
    }
  }).on("error", (error) => console.error("Preview root watcher failed", error));
}

function watchSourceTree(dir) {
  if (watchedDirs.has(dir) || !existsSync(dir)) return;
  watchedDirs.add(dir);

  watch(dir, (_eventType, filename) => {
    const name = String(filename || "");
    if (!name) return;
    const fullPath = join(dir, name);
    if (existsSync(fullPath) && statSync(fullPath).isDirectory()) {
      watchSourceTree(fullPath);
      return;
    }
    if (/\.(mjs|js|json)$/i.test(name)) {
      scheduleRestart(fullPath);
    }
  }).on("error", (error) => console.error("Preview source watcher failed", error));

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      watchSourceTree(join(dir, entry.name));
    }
  }
}

function scheduleRestart(reason) {
  const now = Date.now();
  if (reason === lastRestartReason && now - lastRestartAt < 1200) return;
  lastRestartAt = now;
  lastRestartReason = reason;
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => restartServer(reason), 120);
  restartTimer.unref?.();
}

function restartServer(reason) {
  if (shuttingDown) return;
  console.log(`Restarting preview server after ${reason} changed.`);
  restarting = true;

  const previous = child;
  if (!previous || previous.exitCode !== null) {
    restarting = false;
    startServer();
    return;
  }

  const forceKillTimer = setTimeout(() => previous?.kill("SIGKILL"), 3000);
  forceKillTimer.unref?.();

  previous?.once("exit", () => {
    clearTimeout(forceKillTimer);
    restarting = false;
    startServer();
  });
  previous?.kill("SIGTERM");
}

function stop() {
  shuttingDown = true;
  clearTimeout(restartTimer);
  child?.kill("SIGTERM");
}

process.on("SIGINT", () => {
  stop();
  process.exit(130);
});

process.on("SIGTERM", () => {
  stop();
  process.exit(143);
});
