# Paseo-only Skills

Give agents extra skills and instructions in Paseo. Run the same CLI in a terminal and those extras stay out of the session.

## Do you need it?

Agents often read the same project instructions and skill folders in Paseo and in a terminal.

Use this plugin when something only makes sense inside Paseo, like "start second opinions as Paseo agents so I can follow them in the app". In a terminal that rule points at tools that aren't there.

Without it nothing breaks. Agents in Paseo just don't get those extras. If you only need a prompt for some agents, a profile's System prompt may be enough.

## How it works

It does nothing until you add files to `~/.agents/paseo`:

- `instructions.md`: added to the system prompt as is (up to 32 KB).
- `skills/<name>/SKILL.md`: listed by name, description and path. The agent needs permission to read the file when a task matches.

Both go in a `<paseo_context>` block. The plugin reads the folder each time an agent opens. Start a new chat to pick up edits if your provider keeps the original prompt on resume.

## Keep Paseo's skills out of the terminal

1. Back up any local edits first. Paseo can remove entire skill folders when you deselect them.
2. In your host's settings, open Tools & prompts → Paseo skills → Choose skills. Turn off All skills if needed, deselect the ones you want only in Paseo and save. Check your CLI skill folders for leftover copies that terminal sessions can still see.
3. Copy the skill folders from [Paseo's repository](https://github.com/getpaseo/paseo/tree/main/skills) at the tag for your Paseo version into `~/.agents/paseo/skills/`. Reapply any edits you want to keep.

The plugin doesn't bundle or update these copies. The [README](https://github.com/wlecki/paseo-only-skills#check-copied-skills-after-a-paseo-update) explains how to compare them with a new Paseo release and keep your edits.

## Slash commands

In an existing Paseo chat, start a message with one of these commands. Add any instructions after the name.

- `/paseo-handoff` hands the task to another agent.
- `/paseo-advisor check the migration plan` asks for a second opinion.
- `/paseo-committee compare these two designs` asks two agents to investigate.

Each command needs a single private copy of its skill and the `paseo` reference. The plugin checks the folder when the client loads. Reopen the client after adding or removing a skill to refresh the menu. A plugin command takes precedence over a provider command with the same name.

The plugin requires Paseo 0.18.2 or later on the host and in the app. It queues a message in the current chat asking the agent to read the private files and follow your instructions. If the host rejects the message, the plugin won't retry or interrupt the active turn.

Use a text-only message. Draft chats, attachments, inline mentions and native `$` completion aren't supported. A command can appear outside a rollout folder, but the plugin checks the folder again before sending.

## Settings

- `PASEO_ONLY_SKILLS_DIR` in the daemon's environment: use another folder.
- `<PASEO_HOME>/plugin-data/paseo-only-skills/rollout.json` (optional): only add the context in some projects, for example `{ "cwdPrefixes": ["/home/me/project-a"] }`. No file or `null` means every agent. A broken file turns the plugin off. Reload the plugin after editing it.

## What it touches

- Reads the folder and `rollout.json`. Sends the available command names to the client and leaves the files alone.
- Asks Paseo to add the block to the system prompt for interactive chats. It skips background agents.
- The agent provider receives the prompt block and any command arguments. When the agent reads a skill, its contents can reach the provider too.

## Compatibility

The provider needs to accept extra system instructions. This varies even among providers that use ACP. In a new chat on Paseo 0.23.3, Antigravity received the skill list and read a private `SKILL.md` file.

## Limits

- A command can appear even if the agent didn't get the block it needs to find the files.
- Installing or reloading the plugin can reopen agent sessions, which can stop background work the CLI doesn't report to Paseo.
- If the folder can't be read within 5 seconds, the extras are left out that time and the plugin logs it. The next agent open reads the folder again.
