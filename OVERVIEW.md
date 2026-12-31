# Paseo-only Skills

Gives agents that Paseo starts extra skills and instructions. The same CLI (Claude Code, Codex, Pi, ...) run in a plain terminal doesn't get them.

## Do you need it?

Agent CLIs read the same AGENTS.md, CLAUDE.md and skill folders wherever they run, and Paseo's own skills are installed there too. Most people are fine with that.

Use this plugin when something only makes sense inside Paseo, like "start second opinions as Paseo agents so I can follow them in the app". In a terminal that rule points at tools that aren't there.

Without it nothing breaks. Agents in Paseo just don't get those extras. If you only need a prompt for some agents, a profile's System prompt may be enough.

## How it works

It does nothing until you add files to `~/.agents/paseo`:

- `instructions.md`: added to the system prompt as is (up to 32 KB).
- `skills/<name>/SKILL.md`: listed by name, description and path. The agent reads the file itself when a task matches, so it works in any CLI that can read files.

Both go in a `<paseo_context>` block. The folder is read each time an agent opens, so edits apply without a reload.

## Keep Paseo's skills out of the terminal

1. Back up any local edits first. Paseo can remove entire skill folders when you deselect them.
2. In your host's settings, open Tools & prompts → Paseo skills → Choose skills. Turn off All skills if needed, deselect the ones you want only in Paseo and save. Check your CLI skill folders for leftover copies that terminal sessions can still see.
3. Copy the skill folders from [Paseo's repository](https://github.com/getpaseo/paseo/tree/main/skills) at the tag for your Paseo version into `~/.agents/paseo/skills/`. Reapply any edits you want to keep.

The plugin doesn't bundle or update these copies. The [README](https://github.com/wlecki/paseo-only-skills#check-copied-skills-after-a-paseo-update) explains how to compare them with a new Paseo release and keep your edits.

## Settings

- `PASEO_ONLY_SKILLS_DIR` in the daemon's environment: use another folder.
- `<PASEO_HOME>/plugin-data/paseo-only-skills/rollout.json` (optional): only add the context in some projects, for example `{ "cwdPrefixes": ["/home/me/project-a"] }`. No file or `null` means every agent. A broken file turns the plugin off. Reload the plugin after editing it.

## What it touches

- Reads the folder and `rollout.json`. Writes nothing.
- Adds text to the system prompt of every interactive agent Paseo opens. Background helper agents are skipped.
- Your instructions can tell agents to do things. The plugin passes them on as written.

## Limits

- ACP providers (GitHub Copilot, for example) don't get anything: Paseo doesn't pass system prompts to them.
- Installing or reloading the plugin can reopen agent sessions, which can stop background work the CLI doesn't report to Paseo.
- If the folder can't be read within 5 seconds, the extras are left out that time and the plugin logs it. The next agent open reads the folder again.
