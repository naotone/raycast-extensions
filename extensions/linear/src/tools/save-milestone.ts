import { resolveMilestone, resolveProject } from "./linearUtils";
import { serializeMilestone } from "./serializers";
import { withLinear } from "./withLinear";
interface Input {
  /** Linear organization ID from list-workspaces. Required when multiple workspaces are connected. */
  workspaceId?: string;
  /** Connection ID from list-workspaces, search-workspaces, or the resource. */
  workspaceConnectionId?: string;
  /** Project name, ID, or slug. Required when creating; optional when updating by milestone ID. */
  project?: string;
  id?: string;
  name?: string;
  description?: string;
  targetDate?: string;
}
const execute = withLinear({ write: true, references: { project: "projects", id: "milestones" } })(async (
  input: Input,
  session,
) => {
  if (input.id) {
    const milestone = input.project
      ? await resolveMilestone(session, input.project, input.id)
      : await session.linearClient.projectMilestone(input.id);
    const result = await session.linearClient.updateProjectMilestone(milestone.id, {
      name: input.name,
      description: input.description,
      targetDate: input.targetDate,
    });
    const updated = result.success ? await result.projectMilestone : undefined;
    if (!updated) throw new Error("Failed to update project milestone.");
    return serializeMilestone(updated);
  }
  if (!input.project) throw new Error("project is required when creating a milestone.");
  if (!input.name) throw new Error("name is required when creating a milestone.");
  const project = await resolveProject(session, input.project);
  const result = await session.linearClient.createProjectMilestone({
    projectId: project.id,
    name: input.name,
    description: input.description,
    targetDate: input.targetDate,
  });
  const created = result.success ? await result.projectMilestone : undefined;
  if (!created) throw new Error("Failed to create project milestone.");
  return serializeMilestone(created);
});

export default function saveMilestone(input: Input) {
  return execute(input);
}
