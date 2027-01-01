import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const commandNames = ["paseo-advisor", "paseo-committee", "paseo-handoff"] as const;

export const listCommands = defineRpc({
  name: "skills.commands",
  input: z.object({ cwd: z.string().optional() }),
  output: z.array(z.enum(commandNames)),
});
