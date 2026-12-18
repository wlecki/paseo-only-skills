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

Reloading reopens every open agent before its next prompt, which can kill background work the CLI doesn't report to Paseo. Do it when nothing is running.

## License

MIT
