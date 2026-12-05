import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export function createStore(root) {
  const dataDir = path.join(root, "data");
  const routePath = path.join(dataDir, "route.json");
  const sessionsPath = path.join(dataDir, "sessions.json");
  let chain = Promise.resolve();

  function lock(fn) {
    const run = chain.then(fn, fn);
    chain = run.then(
      () => {},
      () => {},
    );
    return run;
  }

  async function readJson(file, fallback) {
    try {
      return JSON.parse(await readFile(file, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT" && arguments.length > 1) return fallback;
      throw error;
    }
  }

  async function writeJson(file, value) {
    await mkdir(dataDir, { recursive: true });
    await writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
  }

  return {
    readRoute() {
      return readJson(routePath);
    },
    readSessions() {
      return readJson(sessionsPath, []);
    },
    update(fn) {
      return lock(async () => {
        const route = await readJson(routePath);
        const sessions = await readJson(sessionsPath, []);
        const result = await fn({ route, sessions });
        if (result.route) await writeJson(routePath, result.route);
        if (result.sessions) await writeJson(sessionsPath, result.sessions);
        return result.response;
      });
    },
  };
}
