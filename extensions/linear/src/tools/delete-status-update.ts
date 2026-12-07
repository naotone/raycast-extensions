import { withLinear } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces. Required when multiple workspaces are connected. */
  workspaceId?: string;
  /** Connection ID from list-workspaces, search-workspaces, or the resource. */
  workspaceConnectionId?: string;
  type: "project" | "initiative";
  id: string;
}

const execute = withLinear({ write: true, references: { id: "status-updates" } })(async (input: Input, session) => {
  const result =
    input.type === "project"
      ? await session.linearClient.archiveProjectUpdate(input.id)
      : await session.linearClient.archiveInitiativeUpdate(input.id);
  return { success: result.success };
});

export default function deleteStatusUpdate(input: Input) {
  return execute(input);
}
