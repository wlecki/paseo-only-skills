# Paseo-only Skills

A [Paseo](https://paseo.sh) plugin. Gives agents that Paseo starts extra skills and instructions from `~/.agents/paseo`, so the same CLI in a plain terminal doesn't see them.

See [OVERVIEW.md](OVERVIEW.md) for what it does, the folder layout and settings.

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

Skills you copied from Paseo don't update with it. List the copies in `~/.agents/paseo/upstream-skills.txt`, one per line, with the Paseo tag you copied each from:

```text
paseo v0.22.3
paseo-advisor v0.22.3
```

After a Paseo update, run this by hand:

```bash
sh scripts/compare-upstream.sh          # from the recorded tags to the installed Paseo version
sh scripts/compare-upstream.sh v0.23.0  # or to a tag you name
sh scripts/compare-upstream.sh -l       # also show your own edits to the copies
```

It downloads the upstream files from GitHub, prints what changed between the two tags and changes nothing. Merge the changes into your copies, then update the tags in the list. Your own edits don't show up as upstream changes.

The plugin never runs this script and never uses the network.

## License

MIT
