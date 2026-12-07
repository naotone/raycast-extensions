import { parseMentionURI, readMentionResource } from "./helpers/mentions";
import {
  related,
  serializeIssue,
  serializeMilestone,
  serializeProject,
  serializeProjectStatus,
  serializeUser,
  teamRef,
  userRef,
} from "./tools/serializers";
import { openWorkspace } from "./workspaces/connection";

interface Input {
  /** Optional Linear organization ID. It must match the workspace in the URI. */
  workspaceId?: string;
  /** The URI of a user, issue, or project selected from Linear's mention searches. */
  uri: string;
}

export default async function readResource({ uri, workspaceId }: Input) {
  const reference = parseMentionURI(uri);
  const { linearClient, workspace } = await openWorkspace({ workspaceId, references: [reference] });
  return readMentionResource(
    uri,
    {
      users: async (id) => serializeUser(await linearClient.user(id)),
      issues: async (id) => serializeIssue(await linearClient.issue(id)),
      // Who works on the project and where it stands, so a project mentioned beside a person or an
      // issue can be related to them without another lookup.
      projects: async (id) => {
        const project = await linearClient.project(id);
        const [status, lead, teams, members, milestones] = await Promise.all([
          related(project.status, serializeProjectStatus),
          related(project.lead, userRef),
          project.teams({ first: 50 }),
          project.members({ first: 100 }),
          project.projectMilestones({ first: 50 }),
        ]);
        return {
          ...serializeProject(project),
          status,
          lead,
          teams: teams.nodes.map(teamRef),
          teamsPageInfo: { hasNextPage: teams.pageInfo.hasNextPage },
          members: members.nodes.map(userRef),
          membersPageInfo: { hasNextPage: members.pageInfo.hasNextPage },
          milestones: milestones.nodes.map(serializeMilestone),
          milestonesPageInfo: { hasNextPage: milestones.pageInfo.hasNextPage },
        };
      },
    },
    { workspaceName: workspace.name, workspaceConnectionId: workspace.connectionId },
  );
}
