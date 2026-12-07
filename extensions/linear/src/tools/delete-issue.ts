import { resolveIssue } from "./linearUtils";
import { withLinear, withLinearConfirmation } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces for the workspace being confirmed. */
  workspaceId: string;
  /** Connection ID from list-workspaces, search-workspaces, or the resource. */
  workspaceConnectionId: string;
  /** Issue ID or identifier (e.g. LIN-123). */
  id: string;
}

const execute = withLinear({ write: true, confirmation: true, references: { id: "issues" } })(async (
  { id }: Input,
  session,
) => {
  const issue = await resolveIssue(session, id);
  const result = await session.linearClient.deleteIssue(issue.id);

  if (!result.success) throw new Error(`Failed to delete ${issue.identifier}.`);

  return {
    success: true,
    id: issue.id,
    identifier: issue.identifier,
    title: issue.title,
    url: issue.url,
  };
});

export default function deleteIssue(input: Input) {
  return execute(input);
}

export const confirmation = withLinearConfirmation(
  async ({ id }: Input, session) => {
    const issue = await resolveIssue(session, id);

    return {
      message: `Delete [${issue.identifier}: ${issue.title}](${issue.url})? The issue can be restored from Linear's Recently deleted issues for 30 days.`,
      info: [{ name: "Issue", value: issue.identifier }],
    };
  },
  { id: "issues" },
);
