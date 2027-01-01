import type { PluginServerContext } from "@getpaseo/plugin/server";
import { buildContext, contextDir, readSkills } from "./server/context";
import { commandNames, listCommands } from "./shared/commands";
import { PLUGIN_ID, loadCwdFilter } from "./server/rollout";

/** The open waits on this hook (30 s limit). Local file reads need far less. */
const HOOK_TIMEOUT_MS = 5_000;

const TIMED_OUT = Symbol("timed out");

/** Gives `work` up to `ms`. The timer is cleared either way, so finished opens leave nothing behind. */
async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), ms);
    timer.unref?.();
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Appends the context folder's instructions and skill list to every visible agent Paseo opens.
 * Providers that ignore appended system prompts (ACP agents) simply don't get it.
 * Any error or a read that takes too long skips this plugin's addition instead of failing the open.
 */
export default function contribute(server: PluginServerContext) {
  const cwdAllowed = loadCwdFilter();
  const dir = contextDir();
  // Discover commands on this host and check the active project's rollout again on submit.
  server.handle(listCommands, async ({ cwd }) => {
    if (cwd !== undefined && !cwdAllowed(cwd)) return [];
    const skills = await readSkills(dir);
    const unique = (name: string) => skills.filter((skill) => skill.name === name).length === 1;
    return unique("paseo") ? commandNames.filter(unique) : [];
  });

  return server.addHook("agent.open.before", async ({ request }) => {
    try {
      // History opens never run a turn. Hidden helper agents stay lean and shouldn't spawn more agents.
      if (request.purpose !== "interactive" || request.background) return;
      if (!cwdAllowed(request.cwd)) return;
      const block = await withTimeout(buildContext(dir), HOOK_TIMEOUT_MS);
      if (block === TIMED_OUT) {
        // The read keeps running and its result is dropped. The next open reads again.
        console.error(`[${PLUGIN_ID}] reading ${dir} timed out after ${HOOK_TIMEOUT_MS} ms, so the context was left out this time`);
        return;
      }
      if (!block) return;
      return {
        ...request,
        appendSystemPrompt: [...(request.appendSystemPrompt ?? []), block],
      };
    } catch (error) {
      console.error(`[${PLUGIN_ID}] hook skipped`, error);
      return;
    }
  });
}
