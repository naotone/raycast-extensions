import { withLinear } from "./withLinear";
interface Input {
  /** Linear organization ID from list-workspaces. Required when multiple workspaces are connected. */
  workspaceId?: string;
  /** Connection ID from list-workspaces, search-workspaces, or the resource. */
  workspaceConnectionId?: string;
  /** Comment ID */ id: string;
}
const execute = withLinear({ write: true, references: { id: "comments" } })(async ({ id }: Input, session) => {
  const result = await session.linearClient.deleteComment(id);
  return { success: result.success, entityId: result.entityId };
});

export default function deleteComment(input: Input) {
  return execute(input);
}
