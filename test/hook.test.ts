import { afterEach, beforeEach, describe, expect, jest, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import contribute from "../index.server";
import * as context from "../server/context";

type Handler = (event: { request: Record<string, unknown> }) => Promise<unknown>;

const ENV_KEYS = ["PASEO_ONLY_SKILLS_DIR", "PASEO_HOME"] as const;
const saved: Record<string, string | undefined> = {};
let contextFolder: string;
let paseoHome: string;

const created: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "paseo-only-skills-hook-"));
  created.push(dir);
  return dir;
}

/** Runs contribute() with a fake server and returns the hook handler it registers. */
function register(): Handler {
  let handler: Handler | undefined;
  const server = {
    handle() {},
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
  for (const dir of created.splice(0)) rmSync(dir, { recursive: true, force: true });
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

const BLOCK = "<paseo_context>\nBe nice.\n</paseo_context>";

/** A promise the test settles by hand, to stand in for a read that hangs. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Lets pending promise callbacks run without moving the fake clock. */
async function flush() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

function blocksIn(result: unknown): string[] {
  const entries = (result as { appendSystemPrompt?: string[] } | undefined)?.appendSystemPrompt ?? [];
  return entries.filter((entry) => entry.includes("<paseo_context>"));
}

describe("slow or failing context read", () => {
  let errors: unknown[][];
  let read: ReturnType<typeof spyOn<typeof context, "buildContext">>;
  let logged: ReturnType<typeof spyOn<typeof console, "error">>;

  beforeEach(() => {
    jest.useFakeTimers();
    errors = [];
    logged = spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args);
    });
    // Calls go through to the real reader unless a test queues a stand-in.
    read = spyOn(context, "buildContext");
    writeFileSync(path.join(contextFolder, "instructions.md"), "Be nice.");
  });

  afterEach(() => {
    read.mockRestore();
    logged.mockRestore();
    jest.useRealTimers();
  });

  test("a normal open leaves no timer behind", async () => {
    const result = await register()({ request: { ...base } });
    expect(blocksIn(result)).toEqual([BLOCK]);
    expect(jest.getTimerCount()).toBe(0);
    expect(errors).toEqual([]);
  });

  test("a stalled read opens the agent without the context after 5 s, later opens get it once", async () => {
    const stalled = deferred<string | null>();
    read.mockImplementationOnce(() => stalled.promise);
    const handler = register();

    let settled = false;
    const open = handler({ request: { ...base, appendSystemPrompt: ["existing"] } }).then((value) => {
      settled = true;
      return value;
    });
    await flush();
    expect(read).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(4_999);
    await flush();
    expect(settled).toBe(false);

    jest.advanceTimersByTime(1);
    expect(await open).toBeUndefined();
    expect(errors).toHaveLength(1);
    expect(String(errors[0]?.[0])).toContain("timed out after 5000 ms");
    expect(jest.getTimerCount()).toBe(0);

    // The same handler reads the folder again on the next opens.
    for (let i = 0; i < 2; i++) {
      const result = await handler({ request: { ...base, appendSystemPrompt: ["existing"] } });
      expect((result as { appendSystemPrompt: string[] }).appendSystemPrompt).toEqual(["existing", BLOCK]);
    }

    // The abandoned read finishing late is dropped.
    stalled.resolve("<paseo_context>\nstale\n</paseo_context>");
    await flush();
    expect(blocksIn(await handler({ request: { ...base } }))).toEqual([BLOCK]);
    expect(errors).toHaveLength(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  test("a stalled read that fails late is ignored", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);
    try {
      const stalled = deferred<string | null>();
      read.mockImplementationOnce(() => stalled.promise);
      const handler = register();
      const open = handler({ request: { ...base } });
      await flush();
      jest.advanceTimersByTime(5_000);
      expect(await open).toBeUndefined();

      stalled.reject(new Error("late failure"));
      await flush();
      // Unhandled rejections are reported on a later tick of the real clock.
      jest.useRealTimers();
      await new Promise((resolve) => setTimeout(resolve, 5));
      expect(unhandled).toEqual([]);
      expect(errors).toHaveLength(1);
      expect(blocksIn(await handler({ request: { ...base } }))).toEqual([BLOCK]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  test("a stalled open does not hold up another open", async () => {
    const stalled = deferred<string | null>();
    read.mockImplementationOnce(() => stalled.promise);
    const handler = register();
    const slow = handler({ request: { ...base } });
    expect(blocksIn(await handler({ request: { ...base } }))).toEqual([BLOCK]);
    jest.advanceTimersByTime(5_000);
    expect(await slow).toBeUndefined();
    expect(jest.getTimerCount()).toBe(0);
  });

  test("a read error skips the context, the next open recovers", async () => {
    // A folder where the file should be makes the read throw.
    const bad = tempDir();
    process.env.PASEO_ONLY_SKILLS_DIR = bad;
    mkdirSync(path.join(bad, "instructions.md"));
    const handler = register();
    expect(await handler({ request: { ...base } })).toBeUndefined();
    expect(errors).toHaveLength(1);
    expect(String(errors[0]?.[0])).toContain("hook skipped");
    expect(jest.getTimerCount()).toBe(0);

    rmdirSync(path.join(bad, "instructions.md"));
    writeFileSync(path.join(bad, "instructions.md"), "Be nice.");
    expect(blocksIn(await handler({ request: { ...base } }))).toEqual([BLOCK]);
    expect(errors).toHaveLength(1);
  });

  test("history and background opens never read the folder", async () => {
    const handler = register();
    expect(await handler({ request: { ...base, purpose: "history" } })).toBeUndefined();
    expect(await handler({ request: { ...base, background: true } })).toBeUndefined();
    expect(read).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  test("opening the same request again gives one block each time", async () => {
    const handler = register();
    const request = { ...base };
    const first = await handler({ request });
    const second = await handler({ request });
    expect(blocksIn(first)).toEqual([BLOCK]);
    expect(blocksIn(second)).toEqual([BLOCK]);
    expect(request).toEqual(base);
  });
});

test("command discovery requires unique private entries and respects rollout on submit", async () => {
  writeRollout(["/work"]);
  let list!: (input: { cwd?: string }) => Promise<string[]>;
  contribute({
    handle(_contract: unknown, handler: typeof list) { list = handler; },
    addHook() { return () => {}; },
  } as never);
  function skill(name: string, folder = name) {
    const dir = path.join(contextFolder, "skills", folder);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: example\n---\n`);
  }
  expect(await list({})).toEqual([]);
  skill("paseo-advisor");
  expect(await list({})).toEqual([]);
  skill("paseo");
  skill("other");
  expect(await list({})).toEqual(["paseo-advisor"]);
  expect(await list({ cwd: "/work/project" })).toEqual(["paseo-advisor"]);
  expect(await list({ cwd: "/workshop" })).toEqual([]);
  skill("paseo-advisor", "duplicate");
  expect(await list({})).toEqual([]);
});
