import { resolveMilestone } from "./linearUtils";
import { serializeMilestone } from "./serializers";
import { withLinear } from "./withLinear";
interface Input {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  project: string;
  query: string;
}
const execute = withLinear({ references: { project: "projects", query: "milestones" } })(
  async ({ project, query }: Input, session) => serializeMilestone(await resolveMilestone(session, project, query)),
);

export default function getMilestone(input: Input) {
  return execute(input);
}
