import type { PluginClientContext } from "@getpaseo/plugin/client";
import { listCommands } from "./shared/commands";

const descriptions = {
  "paseo-advisor": "Ask another agent for a second opinion",
  "paseo-committee": "Ask two agents to investigate and propose a plan",
  "paseo-handoff": "Hand this task to another agent",
};

export default function contribute(client: PluginClientContext) {
  let stopped = false;
  const removals: Array<ReturnType<PluginClientContext["addSlashCommand"]>> = [];

  async function register() {
    const names = await client.rpc(listCommands, {});
    if (stopped) return;
    for (const name of names) {
      const remove = client.addSlashCommand({
        name,
        context: "agent",
        description: descriptions[name],
        argumentHint: name === "paseo-advisor" ? "[--profile <name>] <question>" : "[instructions]",
        async onSubmit({ agent, args, paseo, rpc }) {
          if (agent.background || !(await rpc(listCommands, { cwd: agent.cwd })).includes(name)) {
            throw new Error(`The ${name} skill is unavailable in this chat.`);
          }
          // Native skill mentions could resolve to an older copy in a shared folder.
          const prompt = [
            `Read and follow the ${name} SKILL.md at the path listed in <paseo_context>.`,
            "Use the paseo reference from that same list.",
            "If either entry is missing or unreadable, stop and tell me.",
          ].join(" ");
          await paseo.agents.ref(agent.id).send(args ? `${prompt}\n\n${args}` : prompt, {
            activeTurnBehavior: "queue",
          });
        },
      });
      removals.push(remove);
    }
  }

  void register().catch((error) => {
    if (!stopped) console.error("[paseo-only-skills] couldn't register slash commands", error);
  });
  return async () => {
    stopped = true;
    await Promise.all(removals.map((remove) => remove()));
  };
}
