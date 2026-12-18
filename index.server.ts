import type { PluginServerContext } from "@getpaseo/plugin/server";
import { buildContext, contextDir } from "./server/context";
import { PLUGIN_ID, loadCwdFilter } from "./server/rollout";

/** The open waits on this hook (30 s limit). Local file reads need far less. */
const HOOK_TIMEOUT_MS = 5_000;

function timeout(ms: number): Promise<undefined> {
  return new Promise((resolve) => setTimeout(() => resolve(undefined), ms).unref?.());
}

/**
 * Appends the context folder's instructions and skill list to every visible agent Paseo opens.
 * Providers that ignore appended system prompts (ACP agents) simply don't get it.
 * Any error skips this plugin's addition instead of failing the open.
 */
export default function contribute(server: PluginServerContext) {
  const cwdAllowed = loadCwdFilter();
  const dir = contextDir();
  return server.addHook("agent.open.before", async ({ request }) => {
    try {
      // History opens never run a turn. Hidden helper agents stay lean and shouldn't spawn more agents.
      if (request.purpose !== "interactive" || request.background) return;
      if (!cwdAllowed(request.cwd)) return;
      const block = await Promise.race([buildContext(dir), timeout(HOOK_TIMEOUT_MS)]);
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
