import { IssuePriorityValue, User } from "@linear/sdk";
import { List } from "@raycast/api";
import { MutatePromise } from "@raycast/utils";
import { groupBy, uniqBy } from "lodash";

import { IssueResult } from "../api/getIssues";
import { getOrderedStates, StateType } from "../helpers/states";

import IssueListItem from "./IssueListItem";

type StateIssueListProps = {
  mutateList?: MutatePromise<IssueResult[] | undefined>;
  issues: IssueResult[] | undefined;
  priorities: IssuePriorityValue[] | undefined;
  me: User | undefined;
};

export function groupIssuesByState(issues: IssueResult[]) {
  const states = uniqBy(
    issues.map((issue) => issue.state),
    (state) => state.id,
  );

  const orderedStates = getOrderedStates(states || [], [
    StateType.triage,
    StateType.started,
    StateType.unstarted,
    StateType.backlog,
    StateType.completed,
    StateType.canceled,
  ]);
  const groupedIssues = groupBy(issues, (issue) => issue.state.id);
  return orderedStates.map((state) => ({ state, issues: groupedIssues[state.id] ?? [] }));
}

export default function StateIssueList({ mutateList, issues, priorities, me }: StateIssueListProps) {
  return (
    <>
      {groupIssuesByState(issues ?? []).map(({ state, issues }) => {
        const numberOfIssues = issues.length === 1 ? "1 issue" : `${issues.length} issues`;

        return (
          <List.Section title={state.name} key={state.id} subtitle={numberOfIssues}>
            {issues.map((issue) => (
              <IssueListItem issue={issue} key={issue.id} mutateList={mutateList} priorities={priorities} me={me} />
            ))}
          </List.Section>
        );
      })}
    </>
  );
}
