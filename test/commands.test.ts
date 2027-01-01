import { expect, mock, test } from "bun:test";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import contribute from "../index.client";
import { commandNames, listCommands } from "../shared/commands";

type Command = Parameters<PluginClientContext["addSlashCommand"]>[0];

async function setup(names: readonly string[] = commandNames) {
  const commands = new Map<string, Command>();
  const rpc = mock(async () => names);
  const stop = contribute({
    rpc,
    addSlashCommand(command: Command) {
      commands.set(command.name, command);
      return () => { commands.delete(command.name); };
    },
  } as never);
  await Promise.resolve();
  const send = mock(async (_message: string, _options: unknown) => {});
  const ref = mock((_id: string) => ({ send }));
  const submit = (name: string, args = "", background = false) => {
    const command = commands.get(name);
    if (command?.context !== "agent") throw new Error("Missing agent command");
    return command.onSubmit({
      args, rpc, agent: { id: "current", cwd: "/project", background }, paseo: { agents: { ref } },
    } as never);
  };
  return { commands, rpc, stop, send, ref, submit };
}

test("only offers available commands and removes them on cleanup", async () => {
  const { commands, stop } = await setup(["paseo-advisor"]);
  expect([...commands.keys()]).toEqual(["paseo-advisor"]);
  await stop();
  expect(commands.size).toBe(0);
});

test("cleanup cancels pending command registration", async () => {
  const addSlashCommand = mock();
  const stop = contribute({ rpc: async () => commandNames, addSlashCommand } as never);
  await stop();
  expect(addSlashCommand).not.toHaveBeenCalled();
});

test.each(commandNames)("%s queues one private skill request in the same chat", async (name) => {
  const { rpc, ref, send, submit } = await setup();
  const args = "review this plan\nkeep the scope small";
  await submit(name, args);
  expect(rpc).toHaveBeenLastCalledWith(listCommands, { cwd: "/project" });
  expect(ref).toHaveBeenCalledWith("current");
  expect(send).toHaveBeenCalledTimes(1);
  const [message, options] = send.mock.calls[0]!;
  expect(message).toContain(name);
  expect(message).toContain("<paseo_context>");
  expect(message).not.toMatch(/[/$]paseo/);
  expect(message).toEndWith("\n\n" + args);
  expect(options).toEqual({ activeTurnBehavior: "queue" });
});

test("skips background chats and unavailable skills", async () => {
  const { rpc, send, submit } = await setup();
  await expect(submit("paseo-advisor", "", true)).rejects.toThrow("unavailable");
  rpc.mockResolvedValueOnce([]);
  await expect(submit("paseo-committee")).rejects.toThrow("unavailable");
  expect(send).not.toHaveBeenCalled();
});

test("a host that rejects queueing gets no interrupting retry", async () => {
  const { send, submit } = await setup();
  send.mockRejectedValueOnce(new Error("unsupported"));
  await expect(submit("paseo-handoff")).rejects.toThrow("unsupported");
  expect(send).toHaveBeenCalledTimes(1);
});
