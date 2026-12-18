import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import contribute from "../index.server";

type Handler = (event: { request: Record<string, unknown> }) => Promise<unknown>;

const ENV_KEYS = ["PASEO_ONLY_SKILLS_DIR", "PASEO_HOME"] as const;
const saved: Record<string, string | undefined> = {};
let contextFolder: string;
let paseoHome: string;

function tempDir(): string {
  return mkdtempSync(path.join(tmpdir(), "paseo-only-skills-hook-"));
}

/** Runs contribute() with a fake server and returns the hook handler it registers. */
function register(): Handler {
  let handler: Handler | undefined;
  const server = {
    addHook(name: string, fn: Handler) {
      expect(name).toBe("agent.open.before");
      handler = fn;
      return () => {};
    },
  };
  contribute(server as never);
  if (!handler) throw new Error("no hook registered");
  return handler;
}

function writeRollout(prefixes: string[] | null) {
  const dir = path.join(paseoHome, "plugin-data", "paseo-only-skills");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "rollout.json"), JSON.stringify({ cwdPrefixes: prefixes }));
}

const base = { purpose: "interactive", background: false, cwd: "/work/proj" };

beforeEach(() => {
  for (const key of ENV_KEYS) saved[key] = process.env[key];
  contextFolder = tempDir();
  paseoHome = tempDir();
  process.env.PASEO_ONLY_SKILLS_DIR = contextFolder;
  process.env.PASEO_HOME = paseoHome;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

describe("agent.open.before hook", () => {
  test("history opens are skipped", async () => {
    writeFileSync(path.join(contextFolder, "instructions.md"), "Be nice.");
    expect(await register()({ request: { ...base, purpose: "history" } })).toBeUndefined();
  });

  test("background agents are skipped", async () => {
    writeFileSync(path.join(contextFolder, "instructions.md"), "Be nice.");
    expect(await register()({ request: { ...base, background: true } })).toBeUndefined();
  });

  test("interactive open appends the block and keeps existing entries", async () => {
    writeFileSync(path.join(contextFolder, "instructions.md"), "Be nice.");
    writeRollout(["/work"]);
    const request = { ...base, appendSystemPrompt: ["existing"] };
    const result = (await register()({ request })) as typeof request;
    expect(result).toEqual({
      ...request,
      appendSystemPrompt: ["existing", "<paseo_context>\nBe nice.\n</paseo_context>"],
    });
    // The original request is not mutated.
    expect(request.appendSystemPrompt).toEqual(["existing"]);
  });

  test("works without an existing appendSystemPrompt", async () => {
    writeFileSync(path.join(contextFolder, "instructions.md"), "Be nice.");
    const result = (await register()({ request: { ...base } })) as { appendSystemPrompt: string[] };
    expect(result.appendSystemPrompt).toEqual(["<paseo_context>\nBe nice.\n</paseo_context>"]);
  });

  test("cwd outside the rollout is skipped", async () => {
    writeFileSync(path.join(contextFolder, "instructions.md"), "Be nice.");
    writeRollout(["/other"]);
    expect(await register()({ request: { ...base } })).toBeUndefined();
  });

  test("empty context folder is skipped", async () => {
    expect(await register()({ request: { ...base } })).toBeUndefined();
  });
});
