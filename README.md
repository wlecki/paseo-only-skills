# Paseo-only Skills

Give agents extra skills and instructions from `~/.agents/paseo` when you run them in [Paseo](https://paseo.sh). The same CLI in a terminal doesn't see them.

The provider needs to accept extra system instructions, and the agent needs to be able to read the skill files. If a resumed chat keeps the old list, start a new one.

See [OVERVIEW.md](OVERVIEW.md) for what it does, the folder layout and settings.

## Shortcuts

Requires Paseo 0.18.2 or later on the host and in the app.

In an existing chat, try `/paseo-advisor review this change`, `/paseo-committee investigate this failure` or `/paseo-handoff`. The plugin queues the request in that chat. See [Slash commands](OVERVIEW.md#slash-commands) for the required private skills and supported versions.

## Develop

```bash
npm install
npm run typecheck && npm test
paseo plugin install "$PWD"      # first time
paseo plugin reload paseo-only-skills
```

To try it in a few projects first, create `rollout.json` (see OVERVIEW.md) before the first install.

Reloading can reopen open agents before their next prompt, which can kill background work the CLI doesn't report to Paseo. Do it when nothing is running.

## Check copied skills after a Paseo update

The plugin reads your local skills when an agent opens. It doesn't bundle Paseo's skills or update your copies.

If you copied skills from Paseo, record each folder name and its original Paseo tag in `~/.agents/paseo/upstream-skills.txt`. This example tracks two copies from v0.22.3.

```text
paseo v0.22.3
paseo-advisor v0.22.3
```

Run the checker from the plugin repository on the machine with your copies. If you use `PASEO_ONLY_SKILLS_DIR`, set it in that shell too.

```bash
sh scripts/compare-upstream.sh             # compare with the installed Paseo version
sh scripts/compare-upstream.sh -l v0.23.2  # compare with a tag and show local edits separately
```

The script downloads each upstream `SKILL.md` from GitHub and prints the differences. It leaves your files alone. Exit code `1` means upstream changed, `2` means a check failed and `0` means no upstream changes. The plugin never runs the script or contacts GitHub.

Merge the upstream changes you want into `skills/<name>/SKILL.md` in your context folder. Update each tag in `upstream-skills.txt` only after reviewing that skill. Run the checker again with `-l` to check that only your intended edits remain. No plugin reload is needed.

### What to check for Paseo 0.23

If you copied the [paseo skill](https://github.com/getpaseo/paseo/blob/v0.23.2/skills/paseo/SKILL.md), review its launch examples. They no longer hardcode a model or request full access.

- `list_profiles` reads profiles on the calling daemon. For workspace-specific models, call `list_models` from an agent in the target workspace. Passing a different `workspaceId` to `create_agent` doesn't change that lookup.
- `paseo --host <endpoint> provider models <provider>` lists the remote daemon's global catalog. You need direct CLI access to the endpoint. A registered `serverId` alone won't work. The catalog can miss workspace models or include models you can't use there.

## License

MIT
