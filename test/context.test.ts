import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { buildContext, contextDir, DEFAULT_DIR, INSTRUCTIONS_MAX_BYTES, parseFrontmatter, readSkills } from "../server/context";
import { loadCwdFilter } from "../server/rollout";

function tempDir(): string {
  return mkdtempSync(path.join(tmpdir(), "paseo-only-skills-"));
}

function addSkill(root: string, folder: string, frontmatter: string, body = "Body.\n") {
  mkdirSync(path.join(root, "skills", folder), { recursive: true });
  writeFileSync(path.join(root, "skills", folder, "SKILL.md"), `---\n${frontmatter}\n---\n\n${body}`);
}

describe("parseFrontmatter", () => {
  test("single-line, quoted and block values", () => {
    const meta = parseFrontmatter(
      '---\nname: one\ndescription: "Quoted: with colon"\nother: |\n  line a\n  line b\nlast: >\n  folded\n---\nbody',
    );
    expect(meta).toEqual({ name: "one", description: "Quoted: with colon", other: "line a line b", last: "folded" });
  });

  test("no frontmatter, or no closing line", () => {
    expect(parseFrontmatter("# Title\n")).toEqual({});
    expect(parseFrontmatter("---\nname: x\nbody: text\n")).toEqual({});
  });

  test("plain value continued on indented lines, block with a blank line", () => {
    const meta = parseFrontmatter("---\ndescription: first\n  second\nother: |\n  para one\n\n  para two\nname: n\n---\n");
    expect(meta).toEqual({ description: "first second", other: "para one para two", name: "n" });
  });
});

describe("readSkills", () => {
  test("lists skills sorted, skips ones without a description or SKILL.md", async () => {
    const dir = tempDir();
    addSkill(dir, "b-skill", "name: beta\ndescription: Second.");
    addSkill(dir, "a-skill", "description: First.");
    addSkill(dir, "no-desc", "name: nodesc");
    mkdirSync(path.join(dir, "skills", "empty"), { recursive: true });
    const skills = await readSkills(dir);
    expect(skills.map((s) => s.name)).toEqual(["a-skill", "beta"]);
    expect(skills[0]?.file).toBe(path.join(dir, "skills", "a-skill", "SKILL.md"));
  });

  test("follows symlinked skill folders", async () => {
    const dir = tempDir();
    const outside = tempDir();
    addSkill(outside, "linked", "description: Linked.");
    mkdirSync(path.join(dir, "skills"), { recursive: true });
    symlinkSync(path.join(outside, "skills", "linked"), path.join(dir, "skills", "linked"));
    expect((await readSkills(dir)).map((s) => s.name)).toEqual(["linked"]);
  });

  test("missing skills folder gives an empty list", async () => {
    expect(await readSkills(tempDir())).toEqual([]);
  });
});

describe("buildContext", () => {
  test("empty folder gives nothing", async () => {
    expect(await buildContext(tempDir())).toBeNull();
    expect(await buildContext(path.join(tempDir(), "missing"))).toBeNull();
  });

  test("instructions and skills in one block", async () => {
    const dir = tempDir();
    writeFileSync(path.join(dir, "instructions.md"), "# Rules\n\nBe nice.\n");
    addSkill(dir, "helper", "name: helper\ndescription: Helps.");
    const block = await buildContext(dir);
    expect(block).toStartWith("<paseo_context>\n# Rules\n\nBe nice.\n\nSkills for agents running in Paseo.");
    expect(block).toContain(`- helper: Helps.\n  ${path.join(dir, "skills", "helper", "SKILL.md")}`);
    expect(block).toEndWith("</paseo_context>");
  });

  test("long instructions get cut", async () => {
    const dir = tempDir();
    writeFileSync(path.join(dir, "instructions.md"), "x".repeat(INSTRUCTIONS_MAX_BYTES + 100));
    const originalError = console.error;
    console.error = () => {};
    try {
      const block = (await buildContext(dir)) ?? "";
      expect(block).toContain("[cut: file too long]");
      expect(block.length).toBeLessThan(INSTRUCTIONS_MAX_BYTES + 100);
    } finally {
      console.error = originalError;
    }
  });

  test("instructions only", async () => {
    const dir = tempDir();
    writeFileSync(path.join(dir, "instructions.md"), "Only this.");
    expect(await buildContext(dir)).toBe("<paseo_context>\nOnly this.\n</paseo_context>");
  });
});

describe("contextDir", () => {
  test("default, ~ and relative overrides", () => {
    expect(contextDir({})).toBe(DEFAULT_DIR);
    expect(contextDir({ PASEO_ONLY_SKILLS_DIR: "  " })).toBe(DEFAULT_DIR);
    expect(contextDir({ PASEO_ONLY_SKILLS_DIR: "~/x" })).toBe(path.join(homedir(), "x"));
    expect(contextDir({ PASEO_ONLY_SKILLS_DIR: "/abs/y" })).toBe("/abs/y");
  });
});

describe("loadCwdFilter", () => {
  test("no file allows everything", () => {
    expect(loadCwdFilter(path.join(tempDir(), "rollout.json"))("/anywhere")).toBe(true);
  });

  test("prefixes match whole path segments", () => {
    const file = path.join(tempDir(), "rollout.json");
    writeFileSync(file, JSON.stringify({ cwdPrefixes: ["/home/u/a/"] }));
    const allowed = loadCwdFilter(file);
    expect(allowed("/home/u/a")).toBe(true);
    expect(allowed("/home/u/a/b")).toBe(true);
    expect(allowed("/home/u/ab")).toBe(false);
    expect(allowed("/home/u/x")).toBe(false);
  });

  test("~ in a prefix means the home folder", () => {
    const file = path.join(tempDir(), "rollout.json");
    writeFileSync(file, JSON.stringify({ cwdPrefixes: ["~/proj"] }));
    expect(loadCwdFilter(file)(path.join(homedir(), "proj", "sub"))).toBe(true);
  });

  test("null prefixes allow everything, a broken file allows nothing", () => {
    const dir = tempDir();
    const open = path.join(dir, "open.json");
    const broken = path.join(dir, "broken.json");
    writeFileSync(open, JSON.stringify({ cwdPrefixes: null }));
    writeFileSync(broken, "{not json");
    expect(loadCwdFilter(open)("/x")).toBe(true);
    const originalError = console.error;
    console.error = () => {};
    try {
      expect(loadCwdFilter(broken)("/x")).toBe(false);
    } finally {
      console.error = originalError;
    }
  });
});
