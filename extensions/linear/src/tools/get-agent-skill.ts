import { serializeAgentSkill } from "./serializers";
import { withLinear } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  /** Agent skill ID */ id: string;
}
const execute = withLinear()(async ({ id }: Input, session) =>
  serializeAgentSkill(await session.linearClient.agentSkill(id)),
);

export default function getAgentSkill(input: Input) {
  return execute(input);
}
