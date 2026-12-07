import { PaginationOrderBy } from "@linear/sdk";

import { getCustomViews } from "../api/getCustomViews";
import { getDocumentPage } from "../api/getDocuments";
import { getSubscribedIssuesPage, searchIssues } from "../api/getIssues";
import { getProjects } from "../api/getProjects";
import { getUserMentionFilter, mentionURI } from "../helpers/mentions";
import type { WorkspaceSession } from "../workspaces/connection";
import type { Page } from "../workspaces/workspacePages";
import { readWorkspaceGroups } from "../workspaces/workspaceReads";

import { listWorkspaceNotifications } from "./get-notifications";

interface Input {
  resource:
    | "issues"
    | "projects"
    | "documents"
    | "users"
    | "teams"
    | "custom-views"
    | "notifications"
    | "initiatives"
    | "cycles";
  /** Search text. Leave blank to list recent resources. */
  query?: string;
  /** For issues only, use each workspace's viewer. */
  myIssues?: "assigned" | "created" | "subscribed";
  /** For notifications only, return unread notifications. */
  unreadOnly?: boolean;
  /** Organization IDs from list-workspaces. Omit to search all connected workspaces. */
  workspaceIds?: string[];
  /** Up to 50 results per workspace. Defaults to 20. */
  limitPerWorkspace?: number;
  /** Follow a workspace's nextCursor with the same resource, query, and filters. */
  cursors?: { workspaceId: string; cursor: string }[];
}

type Item = { id: string; title: string; url?: string; identifier?: string; uri?: string };
type SearchResult = {
  partial: boolean;
  workspaces: {
    workspaceId: string;
    workspaceConnectionId: string;
    workspaceName: string;
    items: Item[];
    nextCursor?: string;
    error?: string;
  }[];
};
type Nodes<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor?: string | null } };

function map<T>(page: Nodes<T>, convert: (item: T) => Item): Page<Item[]> {
  return {
    data: page.nodes.map(convert),
    cursor: page.pageInfo.hasNextPage ? (page.pageInfo.endCursor ?? undefined) : undefined,
  };
}

function localPage(items: Item[], query: string, cursor: string | undefined, first: number): Page<Item[]> {
  const found = items.filter((item) =>
    `${item.title} ${item.identifier ?? ""}`.toLowerCase().includes(query.toLowerCase()),
  );
  if (cursor && !/^offset:\d+$/.test(cursor)) throw new Error("Use a cursor from the same workspace and search.");
  const offset = cursor ? Number(cursor.slice(7)) : 0;
  return {
    data: found.slice(offset, offset + first),
    cursor: found.length > offset + first ? `offset:${offset + first}` : undefined,
  };
}

async function read(session: WorkspaceSession, input: Input, after?: string): Promise<Page<Item[]>> {
  const { linearClient, workspace } = session;
  const first = Math.min(50, Math.max(1, Math.floor(input.limitPerWorkspace ?? 20)));
  const query = input.query?.trim() ?? "";
  const paging = { first, after, orderBy: PaginationOrderBy.UpdatedAt };
  const titleFilter = query ? { containsIgnoreCase: query } : undefined;

  switch (input.resource) {
    case "issues": {
      const issue = ({ id, title, identifier, url }: Item & { identifier: string }) => ({
        id,
        title,
        identifier,
        url,
        uri: mentionURI(workspace.id, "issues", id),
      });
      if (input.myIssues === "subscribed") {
        const { data, cursor } = await getSubscribedIssuesPage(session, after, first, query);
        return { data: data.map(issue), cursor };
      }
      if (input.myIssues) {
        const viewer = await linearClient.viewer;
        const source =
          input.myIssues === "assigned" ? await viewer.assignedIssues(paging) : await viewer.createdIssues(paging);
        const page = map(source, issue);
        if (query)
          page.data = page.data.filter(({ title, identifier }) =>
            `${title} ${identifier}`.toLowerCase().includes(query.toLowerCase()),
          );
        return page;
      }
      if (query) {
        const { issues, pageInfo } = await searchIssues(session, query, after, first);
        return { data: (issues ?? []).map(issue), cursor: pageInfo?.hasNextPage ? pageInfo.endCursor : undefined };
      }
      return map(await linearClient.issues(paging), issue);
    }
    case "projects": {
      const page = await getProjects(session, { first, after, searchText: query });
      return {
        data: page.data.map(({ id, name, url }) => ({
          id,
          title: name,
          url,
          uri: mentionURI(workspace.id, "projects", id),
        })),
        cursor: page.hasMore ? (page.cursor ?? undefined) : undefined,
      };
    }
    case "documents": {
      const page = await getDocumentPage(session, query, undefined, after, first);
      return { data: page.docs.map(({ id, title, url }) => ({ id, title, url })), cursor: page.nextCursor };
    }
    case "users":
      return map(await linearClient.users({ ...paging, filter: getUserMentionFilter(query) }), (user) => ({
        id: user.id,
        title: user.displayName || user.name,
        url: user.url,
        uri: mentionURI(workspace.id, "users", user.id),
      }));
    case "teams":
      return map(
        await linearClient.teams({
          ...paging,
          filter: query ? { or: [{ name: titleFilter }, { key: titleFilter }] } : undefined,
        }),
        (team) => ({ id: team.id, title: team.name, identifier: team.key }),
      );
    case "initiatives":
      return map(await linearClient.initiatives({ ...paging, filter: { name: titleFilter } }), (initiative) => ({
        id: initiative.id,
        title: initiative.name,
        url: initiative.url,
      }));
    case "cycles":
      return map(await linearClient.cycles({ ...paging, filter: { name: titleFilter } }), (cycle) => ({
        id: cycle.id,
        title: cycle.name ?? `Cycle ${cycle.number}`,
        identifier: String(cycle.number),
      }));
    case "custom-views":
      return localPage(
        (await getCustomViews(session)).map(({ id, name, url }) => ({ id, title: name, url })),
        query,
        after,
        first,
      );
    case "notifications": {
      const page = await listWorkspaceNotifications(
        session,
        { unreadOnly: input.unreadOnly, cursor: after, limit: first },
        query,
      );
      return {
        data: page.nodes.map(({ id, title, url, issue, project }) => ({
          id,
          title,
          url: url || issue?.url || project?.url,
        })),
        cursor: page.nextCursor,
      };
    }
  }
}

export default async function searchWorkspaces(input: Input): Promise<SearchResult> {
  const cursors = new Map(input.cursors?.map(({ workspaceId, cursor }) => [workspaceId.toLowerCase(), cursor]));
  const groups = await readWorkspaceGroups((session) => read(session, input, cursors.get(session.workspace.id)), {
    workspaceIds: input.workspaceIds ?? (cursors.size ? [...cursors.keys()] : undefined),
  });
  return {
    partial: groups.some(({ error }) => !!error),
    workspaces: groups.map(({ workspace, data, error }) => ({
      workspaceId: workspace.id,
      workspaceConnectionId: workspace.connectionId,
      workspaceName: workspace.name,
      items: data?.data ?? [],
      nextCursor: data?.cursor,
      error: error?.message,
    })),
  };
}
