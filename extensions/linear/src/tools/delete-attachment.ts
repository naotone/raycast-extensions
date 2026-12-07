import { withLinear } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces. Required when multiple workspaces are connected. */
  workspaceId?: string;
  /** Connection ID from list-workspaces, search-workspaces, or the resource. */
  workspaceConnectionId?: string;
  id: string;
}
const execute = withLinear({ write: true })(async ({ id }: Input, session) => {
  const result = await session.linearClient.deleteAttachment(id);
  return { success: result.success };
});

export default function deleteAttachment(input: Input) {
  return execute(input);
}
