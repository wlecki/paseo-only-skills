# Changelog

## 1.2.1

- The listing explains when agents receive private skills and how to pick up changes in a new chat. It also covers prompt support in Antigravity.

## 1.2.0

- Added `/paseo-advisor`, `/paseo-committee` and `/paseo-handoff` to existing Paseo chats with private copies of those skills and the `paseo` reference. Each command queues a request for the current agent.
- Requires Paseo 0.18.2 or later so a command can wait for an active turn to finish.

## 1.1.1

- The README shows how to check copied skills after a Paseo 0.23 update, keep local edits and find models in the target workspace or on a remote host.
- The listing now warns you to back up edits before deselecting skills. The sample images no longer show version numbers.

The plugin still reads your local files. This release doesn't bundle skills or change how agents open.
