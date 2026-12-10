import {
  Comment,
  Cycle,
  Issue,
  IssueLabel,
  IssueRelation,
  Project,
  ProjectMilestone,
  Team,
  User,
  WorkflowState,
  type LinearClient,
} from "@linear/sdk";
import { getPreferenceValues } from "@raycast/api";

import { LabelResult } from "./getLabels";
import type { LinearClients } from "./linearClient";
import { getPaginated, PageInfo } from "./pagination";

type IssueFilter = NonNullable<Parameters<LinearClient["issues"]>[0]>["filter"];
export type IssueDateOrder = "createdAt" | "updatedAt";

const DEFAULT_PAGE_SIZE = 50;
const DEFAULT_LIMIT = 50;

const preferences = getPreferenceValues<Preferences>();

function getPageLimits() {
  const limit = preferences.limit ? +preferences.limit : DEFAULT_LIMIT;
  const pageSize = Math.min(DEFAULT_PAGE_SIZE, limit);
  const pageLimit = Math.floor(limit / pageSize);
  return { pageSize, pageLimit };
}

function getCompletedIssuesFilter(
  {
    inFilterBlock,
    addComma,
    inParentheses,
  }: { inFilterBlock?: boolean; addComma?: boolean; inParentheses?: boolean } = {
    inFilterBlock: false,
    inParentheses: false,
    addComma: true,
  },
) {
  return !preferences.shouldHideRedundantIssues
    ? ""
    : [
        ...(inParentheses ? ["("] : []),
        ...(addComma ? [", "] : []),
        ...(!inFilterBlock ? ["filter: { "] : []),
        "completedAt: { null: true }, canceledAt: { null: true }",
        ...(!inFilterBlock ? [" }"] : []),
        ...(inParentheses ? [")"] : []),
      ].join("");
}

export const IssueFragment = `
  id
  identifier
  title
  branchName
  priority
  priorityLabel
  estimate
  dueDate
  createdAt
  updatedAt
  url
  number
  labels {
    nodes {
      id
      name
      color
    }
  }
  state {
    id
    type
    name
    color
  }
  assignee {
    id
    displayName
    email
    avatarUrl
  }
  team {
    id
    issueEstimationType
    issueEstimationAllowZero
    issueEstimationExtended
    activeCycle {
      id
    }
  }
  cycle {
    id
    number
    startsAt
    endsAt
    completedAt
  }
  parent {
    id
    title
    number
    state {
      type
      color
      name
    }
  }
  project {
    id
    name
    icon
    color
  }
  projectMilestone {
    id
    name
  }
`;

export type IssueState = Pick<WorkflowState, "id" | "type" | "name" | "color">;

export type IssueResult = Pick<
  Issue,
  | "id"
  | "identifier"
  | "title"
  | "priority"
  | "url"
  | "branchName"
  | "priorityLabel"
  | "createdAt"
  | "updatedAt"
  | "estimate"
  | "dueDate"
  | "number"
> & {
  assignee?: Pick<User, "id" | "displayName" | "avatarUrl" | "email">;
} & {
  state: IssueState;
} & {
  labels: {
    nodes: LabelResult[];
  };
} & {
  team: Pick<Team, "id" | "issueEstimationType" | "issueEstimationAllowZero" | "issueEstimationExtended"> & {
    activeCycle?: Pick<Cycle, "id">;
  };
} & {
  cycle?: Pick<Cycle, "id" | "number" | "startsAt" | "endsAt" | "completedAt">;
} & {
  parent?: Pick<Issue, "id" | "title" | "number"> & {
    state: Pick<WorkflowState, "type" | "color"> & { name?: string };
  };
} & {
  project?: Pick<Project, "id" | "name" | "icon" | "color">;
} & {
  projectMilestone?: Pick<ProjectMilestone, "id" | "name" | "targetDate">;
};

export async function getRecentIssues(clients: LinearClients, after?: string, orderBy: IssueDateOrder = "updatedAt") {
  const { graphQLClient } = clients;
  const { data } = await graphQLClient.rawRequest<
    { issues: { nodes: IssueResult[]; pageInfo: { endCursor: string; hasNextPage: boolean } } },
    { after?: string; orderBy: IssueDateOrder }
  >(
    `
      query($after: String, $orderBy: PaginationOrderBy!) {
        issues(first: 25, orderBy: $orderBy, after: $after${getCompletedIssuesFilter()}) {
          nodes {
            ${IssueFragment}
          }
          pageInfo {
            hasNextPage
            endCursor
          }
        }
      }
    `,
    { after, orderBy },
  );

  return { issues: data?.issues.nodes, pageInfo: data?.issues.pageInfo };
}

export async function searchIssues(
  clients: LinearClients,
  query: string,
  after?: string,
  first = 25,
  filter?: IssueFilter,
  orderBy?: IssueDateOrder,
) {
  const { graphQLClient } = clients;
  const { data } = await graphQLClient.rawRequest<
    { searchIssues: { nodes: IssueResult[]; pageInfo: { endCursor: string; hasNextPage: boolean } } },
    {
      term: string;
      after?: string;
      first: number;
      includeArchived: boolean;
      filter?: IssueFilter;
      orderBy?: IssueDateOrder;
    }
  >(
    `
      query($term: String!, $after: String, $first: Int, $includeArchived: Boolean, $filter: IssueFilter, $orderBy: PaginationOrderBy) {
        searchIssues(first: $first, term: $term, after: $after, includeArchived: $includeArchived, filter: $filter, orderBy: $orderBy) {
          nodes {
            ${IssueFragment}
          }
          pageInfo {
            endCursor
            hasNextPage
          }
        }
      }
    `,
    { term: query, after, first, includeArchived: false, filter, orderBy },
  );

  return { issues: data?.searchIssues.nodes, pageInfo: data?.searchIssues.pageInfo };
}

export async function filterIssues(clients: LinearClients, filter: string, after?: string, first = 25) {
  const { graphQLClient } = clients;
  const { data } = await graphQLClient.rawRequest<
    { issues: { nodes: IssueResult[]; pageInfo: { endCursor: string; hasNextPage: boolean } } },
    { filter: string; after?: string; first?: number }
  >(
    `
      query($filter: IssueFilter!, $after: String, $first: Int) {
        issues(first: $first, filter: $filter, after: $after${getCompletedIssuesFilter()}) {
          nodes {
            ${IssueFragment}
          }
          pageInfo {
            endCursor
            hasNextPage
          }
        }
      }
    `,
    { filter: JSON.parse(filter), after, first },
  );

  return { issues: data?.issues.nodes, pageInfo: data?.issues.pageInfo };
}

export async function getLastCreatedIssues(clients: LinearClients) {
  const { graphQLClient } = clients;
  const { data } = await graphQLClient.rawRequest<{ issues: { nodes: IssueResult[] } }, Record<string, unknown>>(
    `
      query {
        issues(orderBy: createdAt${getCompletedIssuesFilter()}) {
          nodes {
            ${IssueFragment}
          }
        }
      }
    `,
  );

  return data?.issues.nodes;
}

async function getViewerIssuePage(clients: LinearClients, field: "assignedIssues" | "createdIssues", after?: string) {
  const { graphQLClient } = clients;
  const { data } = await graphQLClient.rawRequest<
    { viewer: Record<typeof field, { nodes: IssueResult[]; pageInfo: PageInfo }> },
    Record<string, unknown>
  >(
    `
      query MyWorkspaceIssues($after: String) {
        viewer {
          ${field}(first: 50, after: $after, orderBy: updatedAt${getCompletedIssuesFilter()}) {
            nodes {
              ${IssueFragment}
            }
            pageInfo { hasNextPage endCursor }
          }
        }
      }
    `,
    { after },
  );
  const page = data?.viewer[field];
  return { data: page?.nodes ?? [], cursor: page?.pageInfo.hasNextPage ? page.pageInfo.endCursor : undefined };
}

export async function getMyIssues(clients: LinearClients) {
  return (await getViewerIssuePage(clients, "assignedIssues")).data;
}

export async function getCreatedIssues(clients: LinearClients) {
  return (await getViewerIssuePage(clients, "createdIssues")).data;
}

async function querySubscribedIssues(clients: LinearClients, after: string | undefined, first: number, query?: string) {
  const filter: IssueFilter = {
    subscribers: { some: { isMe: { eq: true } } },
    ...(preferences.shouldHideRedundantIssues ? { completedAt: { null: true }, canceledAt: { null: true } } : {}),
  };
  if (query) {
    const { issues, pageInfo } = await searchIssues(clients, query, after, first, filter);
    return { nodes: issues ?? [], pageInfo };
  }

  const { data } = await clients.graphQLClient.rawRequest<
    { issues: { nodes: IssueResult[]; pageInfo: PageInfo } },
    { after?: string; first: number; filter: IssueFilter }
  >(
    `
      query SubscribedIssues($after: String, $first: Int!, $filter: IssueFilter!) {
        issues(first: $first, after: $after, orderBy: updatedAt, filter: $filter) {
          nodes {
            ${IssueFragment}
          }
          pageInfo {
            hasNextPage
            endCursor
          }
        }
      }
    `,
    { after, first, filter },
  );
  return { nodes: data?.issues.nodes ?? [], pageInfo: data?.issues.pageInfo };
}

export async function getSubscribedIssuesPage(
  clients: LinearClients,
  after?: string,
  first = getPageLimits().pageSize,
  query?: string,
) {
  const { nodes, pageInfo } = await querySubscribedIssues(clients, after, first, query);
  return { data: nodes, cursor: pageInfo?.hasNextPage ? pageInfo.endCursor : undefined };
}

export async function getSubscribedIssues(clients: LinearClients) {
  const { pageSize, pageLimit } = getPageLimits();
  return getPaginated(
    (after) => querySubscribedIssues(clients, after, pageSize),
    (page) => page.pageInfo,
    (issues: IssueResult[], { nodes }) => issues.concat(nodes),
    [],
    pageLimit,
  );
}

export type MyIssuesView = "assigned" | "created" | "subscribed";

export async function getMyIssuesPage(clients: LinearClients, view: MyIssuesView, after?: string) {
  if (view === "subscribed") return getSubscribedIssuesPage(clients, after);
  return getViewerIssuePage(clients, view === "assigned" ? "assignedIssues" : "createdIssues", after);
}

export function getMyIssuesByView(clients: LinearClients, view: MyIssuesView) {
  switch (view) {
    case "assigned":
      return getMyIssues(clients);
    case "created":
      return getCreatedIssues(clients);
    case "subscribed":
      return getSubscribedIssues(clients);
  }
}

export async function getActiveCycleIssues(clients: LinearClients, cycleId?: string) {
  if (!cycleId) {
    return [];
  }

  const { graphQLClient } = clients;

  const { pageSize, pageLimit } = getPageLimits();

  const nodes = getPaginated(
    async (cursor) =>
      graphQLClient.rawRequest<
        { cycle: { issues: { nodes: IssueResult[]; pageInfo: PageInfo } } },
        Record<string, unknown>
      >(
        `
          query($cycleId: String!, $cursor: String) {
            cycle(id: $cycleId) {
              issues(first: ${pageSize}, after: $cursor${getCompletedIssuesFilter()}) {
                nodes {
                  ${IssueFragment}
                }
                pageInfo {
                  hasNextPage
                  endCursor
                }
              }
            }
          }
        `,
        { cycleId, cursor },
      ),
    (r) => r.data?.cycle.issues.pageInfo,
    (accumulator: IssueResult[], currentValue) => accumulator.concat(currentValue.data?.cycle.issues.nodes || []),
    [],
    pageLimit,
  );

  return nodes;
}

export async function getProjectIssues(clients: LinearClients, projectId: string) {
  const { graphQLClient } = clients;
  const { data } = await graphQLClient.rawRequest<{ issues: { nodes: IssueResult[] } }, Record<string, unknown>>(
    `
      query($projectId: ID) {
        issues(filter: { project: { id: { eq: $projectId } }${getCompletedIssuesFilter({
          inFilterBlock: true,
          addComma: true,
        })} } ) {
          nodes {
            ${IssueFragment}
          }
        }
      }
    `,
    { projectId },
  );

  return data?.issues.nodes;
}

export async function getProjectMilestoneIssues(clients: LinearClients, milestoneId: string) {
  const { graphQLClient } = clients;
  const { data } = await graphQLClient.rawRequest<{ issues: { nodes: IssueResult[] } }, Record<string, unknown>>(
    `
      query($milestoneId: ID) {
        issues(filter: { projectMilestone: { id: { eq: $milestoneId } }${getCompletedIssuesFilter({
          inFilterBlock: true,
          addComma: true,
        })} } ) {
          nodes {
            ${IssueFragment}
          }
        }
      }
    `,
    { milestoneId },
  );

  return data?.issues.nodes;
}

export async function getSubIssues(clients: LinearClients, issueId: string) {
  const { graphQLClient } = clients;
  const { data } = await graphQLClient.rawRequest<
    { issue: { children: { nodes: IssueResult[] } } },
    Record<string, unknown>
  >(
    `
      query($issueId: String!) {
        issue(id: $issueId) {
          children${getCompletedIssuesFilter({ inParentheses: true })} {
            nodes {
              ${IssueFragment}
              sortOrder
            }
          }
        }
      }
    `,
    { issueId },
  );

  if (!data) {
    throw new Error("Cannot find the Linear issue");
  }

  return data.issue.children.nodes;
}

export type IssuePromptRelative = Pick<Issue, "id" | "identifier" | "title" | "description">;

export type IssuePromptResult = Pick<Issue, "identifier" | "title" | "branchName" | "description"> & {
  team?: Pick<Team, "name">;
  labels: { nodes: Pick<IssueLabel, "name">[] };
  project?: Pick<Project, "name" | "description">;
  parent?: IssuePromptRelative;
  children: { nodes: IssuePromptRelative[] };
};

export async function getIssuePromptData(clients: LinearClients, issueId: string) {
  const { graphQLClient } = clients;

  const { data } = await graphQLClient.rawRequest<{ issue: IssuePromptResult }, Record<string, unknown>>(
    `
      query($issueId: String!) {
        issue(id: $issueId) {
          identifier
          title
          branchName
          description
          team {
            name
          }
          labels {
            nodes {
              name
            }
          }
          project {
            name
            description
          }
          parent {
            id
            identifier
            title
            description
          }
          children {
            nodes {
              id
              identifier
              title
              description
            }
          }
        }
      }
    `,
    { issueId },
  );

  if (!data) {
    throw new Error("Cannot find the Linear issue");
  }

  return data.issue;
}

export type CommentResult = Pick<Comment, "id" | "body" | "createdAt" | "url"> & {
  user: Pick<User, "id" | "displayName" | "avatarUrl" | "email">;
};

export async function getComments(clients: LinearClients, issueId: string) {
  const { graphQLClient } = clients;

  const { data } = await graphQLClient.rawRequest<
    { issue: { comments: { nodes: CommentResult[] } } },
    Record<string, unknown>
  >(
    `
      query($issueId: String!) {
        issue(id: $issueId) {
          comments {
            nodes {
              id
              body
              createdAt
              url
              user {
                id
                displayName
                email
                avatarUrl
              }
            }
          }
        }
      }
    `,
    { issueId },
  );

  if (!data) {
    throw new Error("Cannot find the Linear issue");
  }

  return data.issue.comments.nodes;
}

export type Attachment = {
  id: string;
  title: string;
  subtitle: string;
  source?: {
    imageUrl?: string;
  };
  url: string;
  updatedAt: string;
};

export type IssueDetailResult = IssueResult &
  Pick<Issue, "description" | "dueDate"> & {
    attachments?: {
      nodes: Attachment[];
    };
    relations?: {
      nodes: [
        Pick<IssueRelation, "id" | "type"> & {
          relatedIssue: Pick<Issue, "identifier" | "title"> & {
            state: Pick<WorkflowState, "type" | "color">;
          };
        },
      ];
    };
  };

export async function getIssueDetail(clients: LinearClients, issueId: string) {
  const { graphQLClient } = clients;

  const { data } = await graphQLClient.rawRequest<{ issue: IssueDetailResult }, Record<string, unknown>>(
    `
      query($issueId: String!) {
        issue(id: $issueId) {
          ${IssueFragment}
          attachments {
            nodes {
              id
              title
              subtitle
              source
              url
              updatedAt
            }
          }
          description
          relations {
            nodes {
              id
              type
              relatedIssue {
                id
                identifier
                title
                state {
                  color
                  type
                }
              }
            }
          }
        }
      }
    `,
    { issueId },
  );

  if (!data) {
    throw new Error("Cannot find the Linear issue");
  }

  return data.issue;
}
