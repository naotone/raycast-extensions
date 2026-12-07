import type { MutatePromise } from "@raycast/utils";

import type { IssueResult } from "../api/getIssues";
import useMe from "../hooks/useMe";
import usePriorities from "../hooks/usePriorities";
import { issueRowIdentity } from "../workspaces/issueBranding";

import IssueListItem from "./IssueListItem";
import { useWorkspace } from "./WorkspaceContext";

export function WorkspaceIssueRows({
  issues,
  mutate,
}: {
  issues: IssueResult[];
  mutate?: MutatePromise<IssueResult[] | undefined>;
}) {
  const { workspace } = useWorkspace();
  const { priorities } = usePriorities();
  const { me } = useMe();
  return issues.map((issue) => (
    <IssueListItem
      key={issueRowIdentity(workspace, issue.id)}
      issue={issue}
      mutateList={mutate}
      priorities={priorities}
      me={me}
    />
  ));
}
