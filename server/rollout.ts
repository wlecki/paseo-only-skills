import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { expandHome } from "./context";

export const PLUGIN_ID = "paseo-only-skills";

export function dataRoot(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(env.PASEO_HOME || path.join(homedir(), ".paseo"), "plugin-data", PLUGIN_ID);
}

/**
 * Optional limit for a staged rollout: `<data folder>/rollout.json` with `cwdPrefixes`
 * (a list, or null for no limit). Without the file every agent gets the context.
 * Read once at start; run `paseo plugin reload paseo-only-skills` after editing it.
 */
export type CwdFilter = (cwd: string) => boolean;

export function loadCwdFilter(file = path.join(dataRoot(), "rollout.json")): CwdFilter {
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return () => true;
    console.error(`[${PLUGIN_ID}] can't read ${file}, so no agent gets the context`, error);
    return () => false;
  }
  let prefixes: readonly string[] | null;
  try {
    const value = (JSON.parse(source) as Record<string, unknown>).cwdPrefixes;
    if (value === null || value === undefined) prefixes = null;
    else if (Array.isArray(value) && value.every((item) => typeof item === "string")) prefixes = value;
    else throw new Error("cwdPrefixes must be a list of strings or null");
  } catch (error) {
    // A broken file shouldn't quietly turn the plugin on everywhere.
    console.error(`[${PLUGIN_ID}] ${file} is invalid, so no agent gets the context`, error);
    return () => false;
  }
  if (prefixes === null) return () => true;
  const list = prefixes.map((prefix) => expandHome(prefix.trim()).replace(/\/+$/, ""));
  for (const prefix of list) {
    if (!path.isAbsolute(prefix)) console.error(`[${PLUGIN_ID}] rollout prefix "${prefix}" isn't absolute, so it matches nothing`);
  }
  return (cwd) => list.some((prefix) => cwd === prefix || cwd.startsWith(`${prefix}/`));
}
