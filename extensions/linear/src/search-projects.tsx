import type { MutatePromise } from "@raycast/utils";
import { useState } from "react";

import { getProjects, type ProjectResult } from "./api/getProjects";
import Project from "./components/Project";
import ProjectList from "./components/ProjectList";
import { WorkspaceQueryList } from "./components/WorkspaceQueryList";
import { WorkspaceReadView } from "./components/WorkspaceReadView";
import useMe from "./hooks/useMe";
import usePriorities from "./hooks/usePriorities";
import { issueRowIdentity } from "./workspaces/issueBranding";
import { appendPageById } from "./workspaces/workspacePages";
import type { Workspace } from "./workspaces/workspaceStore";

function ProjectRows({
  projects,
  workspace,
  mutate,
}: {
  projects: ProjectResult[];
  workspace: Workspace;
  mutate: MutatePromise<ProjectResult[] | undefined>;
}) {
  const { me } = useMe();
  const { priorities } = usePriorities();
  return projects.map((project) => (
    <Project
      key={issueRowIdentity(workspace, project.id)}
      project={project}
      me={me}
      priorities={priorities}
      mutateProjects={mutate}
    />
  ));
}

function AllProjects({
  workspaces,
  query,
  setQuery,
}: {
  workspaces: Workspace[];
  query: string;
  setQuery: (query: string) => void;
}) {
  return (
    <WorkspaceQueryList
      navigationTitle="Search Projects • All Workspaces"
      searchBarPlaceholder="Search projects across workspaces"
      searchText={query}
      onSearchTextChange={setQuery}
      throttle
      emptyTitle="No Projects Found"
      query={{
        key: JSON.stringify(["all-projects", query]),
        workspaces,
        async load(session, cursor) {
          const result = await getProjects(session, { searchText: query, after: cursor, first: 20 });
          return { data: result.data, cursor: result.hasMore ? (result.cursor ?? undefined) : undefined };
        },
        append: appendPageById,
      }}
      render={(row, mutate) => <ProjectRows projects={row.data ?? []} workspace={row.workspace} mutate={mutate} />}
    />
  );
}

export default function SearchProjects() {
  const [query, setQuery] = useState("");
  return (
    <WorkspaceReadView
      single={<ProjectList searchText={query} setSearchText={setQuery} />}
      multiple={(workspaces) => <AllProjects {...{ workspaces, query, setQuery }} />}
    />
  );
}
