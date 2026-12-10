import type { IssueDateOrder, IssueResult } from "../api/getIssues";

import type { WorkspacePage } from "./workspacePages";
import { WorkspaceError } from "./workspaceStore";

function issueTime(issue: IssueResult, orderBy: IssueDateOrder) {
  return new Date(issue[orderBy]).getTime();
}

function issuePagination(rows: WorkspacePage<IssueResult[]>[], orderBy: IssueDateOrder) {
  const cursors = rows.flatMap((row) => {
    if (!row.cursor || row.error) return [];
    const lastIssue = row.data?.at(-1);
    return [{ row, time: lastIssue ? issueTime(lastIssue, orderBy) : Infinity }];
  });
  // An unfinished workspace can still have issues older than its last loaded issue.
  const boundary = Math.max(-Infinity, ...cursors.map((cursor) => cursor.time));
  return { cursors, boundary };
}

export function mergeWorkspaceIssuePages(rows: WorkspacePage<IssueResult[]>[], orderBy: IssueDateOrder) {
  const { cursors, boundary } = issuePagination(rows, orderBy);
  const issues = rows
    .flatMap(({ workspace, data, error, revision }) =>
      error instanceof WorkspaceError
        ? []
        : (data ?? []).map((issue) => ({ workspace, issue, revision, time: issueTime(issue, orderBy) })),
    )
    .filter((item) => item.time >= boundary)
    .sort(
      (a, b) =>
        b.time - a.time ||
        a.workspace.connectionId.localeCompare(b.workspace.connectionId) ||
        a.issue.id.localeCompare(b.issue.id),
    );
  const next = cursors
    .filter(({ row, time }) => !row.loading && time === boundary)
    .map(({ row }) => row.workspace.connectionId);
  return { issues, next };
}

function oldestVisibleTime(rows: WorkspacePage<IssueResult[]>[], orderBy: IssueDateOrder) {
  const { boundary } = issuePagination(rows, orderBy);
  if (boundary !== -Infinity) return boundary;

  let oldest = Infinity;
  for (const { data, error } of rows) {
    if (error instanceof WorkspaceError) continue;
    for (const issue of data ?? []) {
      const time = issueTime(issue, orderBy);
      if (time < oldest) oldest = time;
    }
  }
  return oldest;
}

export function preserveVisibleIssueRange(readRows: () => WorkspacePage<IssueResult[]>[], orderBy: IssueDateOrder) {
  let earliest = oldestVisibleTime(readRows(), orderBy);
  return (issues: IssueResult[]) => {
    earliest = Math.min(earliest, oldestVisibleTime(readRows(), orderBy));
    const oldest = issues.at(-1);
    return earliest === Infinity || (oldest !== undefined && issueTime(oldest, orderBy) <= earliest);
  };
}
