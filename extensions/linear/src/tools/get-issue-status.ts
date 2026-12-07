import { resolveWorkflowState } from "./issueUtils";
import { serializeWorkflowState } from "./serializers";
import { withLinear } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  id: string;
  name: string;
  team: string;
}

const execute = withLinear({ references: { team: "teams" } })(async (input: Input, session) => {
  const status = await resolveWorkflowState(session, input.id, input.team);
  if (status.name.toLowerCase() !== input.name.toLowerCase()) {
    throw new Error(`Status ${input.id} is named "${status.name}", not "${input.name}".`);
  }
  return serializeWorkflowState(status);
});

export default function getIssueStatus(input: Input) {
  return execute(input);
}
