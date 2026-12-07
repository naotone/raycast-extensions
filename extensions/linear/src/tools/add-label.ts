import { Issue } from "@linear/sdk";

import type { WorkspaceSession } from "../workspaces/connection";

import { resolveIssueLabel, resolveIssueLabelForTeam } from "./linearUtils";
import { serializeIssue } from "./serializers";
import { withLinear, withLinearConfirmation } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces for the workspace being confirmed. */
  workspaceId: string;
  /** Connection ID from list-workspaces, search-workspaces, or the resource. */
  workspaceConnectionId: string;
  /** The issue ID or identifier. Format is a combination of a team key and a unique number, like `ENG-123` */
  issueId: string;

  /** Label name or ID to add to the issue. Other labels on the issue are kept. */
  label: string;
}

const execute = withLinear({
  write: true,
  confirmation: true,
  references: { issueId: "issues", label: "labels" },
})(async ({ issueId, label }: Input, session) => {
  const { linearClient } = session;
  const issue = await linearClient.issue(issueId);
  const labelId = (await resolveLabelForIssue(session, issue, label)).id;
  const currentLabelIds = issue.labelIds || [];
  const result = await linearClient.updateIssue(issue.id, {
    labelIds: [...currentLabelIds, labelId],
  });

  if (!result.success) {
    throw new Error("Failed to add label");
  }

  const updatedIssue = await result.issue;
  if (!updatedIssue) {
    throw new Error("Failed to add label");
  }

  return serializeIssue(updatedIssue);
});

export default function addLabel(input: Input) {
  return execute(input);
}

export const confirmation = withLinearConfirmation(
  async ({ issueId, label: labelQuery }: Input, session) => {
    const { linearClient } = session;
    const issue = await linearClient.issue(issueId);
    const label = await resolveLabelForIssue(session, issue, labelQuery);

    return {
      info: [
        { name: "Issue", value: issue.title },
        { name: "Label", value: label.name },
      ],
    };
  },
  { issueId: "issues", label: "labels" },
);

/** Resolves the label within the issue's team, where shared names like "Bug" are unambiguous, falling back to the workspace when the issue has no team ID. */
function resolveLabelForIssue(session: WorkspaceSession, issue: Issue, query: string) {
  return issue.teamId ? resolveIssueLabelForTeam(session, query, issue.teamId) : resolveIssueLabel(session, query);
}
