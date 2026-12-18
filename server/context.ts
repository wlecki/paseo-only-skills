import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

/** Default folder. `PASEO_ONLY_SKILLS_DIR` in the daemon's environment overrides it. */
export const DEFAULT_DIR = path.join(homedir(), ".agents", "paseo");

/** Max bytes of instructions.md that go into a prompt. */
export const INSTRUCTIONS_MAX_BYTES = 32 * 1024;

export function expandHome(value: string): string {
  if (value === "~") return homedir();
  if (value.startsWith("~/")) return path.join(homedir(), value.slice(2));
  return value;
}

export function contextDir(env: NodeJS.ProcessEnv = process.env): string {
  const value = env.PASEO_ONLY_SKILLS_DIR?.trim();
  if (!value) return DEFAULT_DIR;
  return path.resolve(expandHome(value));
}

export interface Skill {
  name: string;
  description: string;
  file: string;
}

function unquote(value: string): string {
  const v = value.trim();
  if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
    return v.slice(1, -1);
  }
  return v;
}

/**
 * Reads `name` and `description` from SKILL.md frontmatter. Covers single-line values, quoted
 * values, plain values continued on indented lines, and `|` / `>` block values (blank lines
 * allowed). Every multi-line value is joined into one line. Without a closing `---` there is no
 * frontmatter. Anything fancier is not needed here.
 */
export function parseFrontmatter(source: string): Record<string, string> {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  if (lines[0]?.trim() !== "---") return {};
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
  if (end === -1) return {};
  const isContinuation = (line: string | undefined) => line !== undefined && (/^\s+\S/.test(line) || line.trim() === "");
  const out: Record<string, string> = {};
  for (let i = 1; i < end; i++) {
    const line = lines[i] ?? "";
    const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1] as string;
    const raw = (match[2] ?? "").trim();
    const block = raw === "" || /^[|>][+-]?$/.test(raw);
    const parts: string[] = block ? [] : [raw];
    while (i + 1 < end && isContinuation(lines[i + 1])) {
      i++;
      const part = (lines[i] ?? "").trim();
      if (part) parts.push(part);
    }
    out[key] = block || parts.length > 1 ? parts.join(" ") : unquote(raw);
  }
  return out;
}

export async function readSkills(dir: string): Promise<Skill[]> {
  const root = path.join(dir, "skills");
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const skills: Skill[] = [];
  for (const entry of entries) {
    // Symlinked skill folders count too. A link to a file or a broken link fails the read below.
    if (!(entry.isDirectory() || entry.isSymbolicLink()) || entry.name.startsWith(".")) continue;
    const file = path.join(root, entry.name, "SKILL.md");
    let source: string;
    try {
      source = await readFile(file, "utf8");
    } catch {
      continue;
    }
    const meta = parseFrontmatter(source);
    const description = meta.description?.trim();
    // Same rule as the Agent Skills spec: no description, no routing, so skip it.
    if (!description) continue;
    skills.push({ name: meta.name?.trim() || entry.name, description, file });
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name));
}

async function readInstructions(dir: string): Promise<string> {
  try {
    const buffer = await readFile(path.join(dir, "instructions.md"));
    if (buffer.length <= INSTRUCTIONS_MAX_BYTES) return buffer.toString("utf8").trim();
    console.error(`[paseo-only-skills] instructions.md is over ${INSTRUCTIONS_MAX_BYTES} bytes, so it was cut`);
    // Cutting mid-character leaves a replacement char at worst.
    return `${buffer.subarray(0, INSTRUCTIONS_MAX_BYTES).toString("utf8").trim()}\n[cut: file too long]`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

export function formatBlock(instructions: string, skills: readonly Skill[]): string | null {
  if (!instructions && skills.length === 0) return null;
  const parts: string[] = [];
  if (instructions) parts.push(instructions);
  if (skills.length > 0) {
    parts.push(
      [
        "Skills for agents running in Paseo. Your harness may not load them by itself: when a task matches a description, read that SKILL.md with your file tools and follow it. Resolve relative paths in it against the skill's folder. When a skill says to read another skill by name, use the path listed here.",
        ...skills.map((skill) => `- ${skill.name}: ${skill.description}\n  ${skill.file}`),
      ].join("\n"),
    );
  }
  return `<paseo_context>\n${parts.join("\n\n")}\n</paseo_context>`;
}

/** Reads the folder fresh, so edits apply at the next agent open without a plugin reload. */
export async function buildContext(dir: string): Promise<string | null> {
  const [instructions, skills] = await Promise.all([readInstructions(dir), readSkills(dir)]);
  return formatBlock(instructions, skills);
}
