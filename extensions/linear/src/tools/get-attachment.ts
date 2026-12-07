import { serializeAttachment } from "./serializers";
import { withLinear } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  id: string;
}
const execute = withLinear()(async ({ id }: Input, session) =>
  serializeAttachment(await session.linearClient.attachment(id)),
);

export default function getAttachment(input: Input) {
  return execute(input);
}
