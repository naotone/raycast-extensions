import { serializeOrganization } from "./serializers";
import { withLinear, type WorkspaceInput } from "./withLinear";
const execute = withLinear()(async (_input: WorkspaceInput, session) =>
  serializeOrganization(await session.linearClient.organization),
);

export default function getWorkspace(input: WorkspaceInput) {
  return execute(input);
}
