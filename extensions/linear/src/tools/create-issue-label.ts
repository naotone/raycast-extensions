import { resolveIssueLabel } from "./linearUtils";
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
  teamId?: string;
  parent?: string;
  isGroup?: boolean;
}
const execute = withLinear({ write: true, references: { teamId: "teams", parent: "labels" } })(async (
  input: Input,
  session,
) => {
  const parentId = input.parent ? (await resolveIssueLabel(session, input.parent)).id : undefined;
  const result = await session.linearClient.createIssueLabel({
    name: input.name,
    description: input.description,
    color: input.color,
    teamId: input.teamId,
    parentId,
    isGroup: input.isGroup ?? false,
  });
  if (!result.success) throw new Error("Failed to create issue label.");
  const label = await result.issueLabel;
  if (!label) throw new Error("Failed to create issue label.");
  return serializeLabel(label);
});

export default function createIssueLabel(input: Input) {
  return execute(input);
}
