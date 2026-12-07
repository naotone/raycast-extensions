import { resolveInitiativeLabel } from "./linearUtils";
import { serializeLabel } from "./serializers";
import { withLinear } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces. Required when multiple workspaces are connected. */
  workspaceId?: string;
  /** Connection ID from list-workspaces, search-workspaces, or the resource. */
  workspaceConnectionId?: string;
  name: string;
  description?: string;
  color?: string;
  parent?: string;
  isGroup?: boolean;
}
const execute = withLinear({ write: true, references: { parent: "labels" } })(async (input: Input, session) => {
  const parentId = input.parent ? (await resolveInitiativeLabel(session, input.parent)).id : undefined;
  const result = await session.linearClient.createInitiativeLabel({
    name: input.name,
    description: input.description,
    color: input.color,
    parentId,
    isGroup: input.isGroup ?? false,
  });
  if (!result.success) throw new Error("Failed to create initiative label.");
  const label = await result.initiativeLabel;
  if (!label) throw new Error("Failed to create initiative label.");
  return serializeLabel(label);
});

export default function createInitiativeLabel(input: Input) {
  return execute(input);
}
