import { Cycle, Organization, Team } from "@linear/sdk";
import { sortBy } from "lodash";

import type { LinearClients } from "./linearClient";

export type TeamResult = Pick<
  Team,
  | "id"
  | "name"
  | "key"
  | "icon"
  | "color"
  | "issueEstimationType"
  | "issueEstimationAllowZero"
  | "issueEstimationExtended"
> & {
  activeCycle?: Pick<Cycle, "id" | "number">;
} & {
  membership?: {
    sortOrder: number;
  };
};

export type OrganizationResult = Pick<Organization, "logoUrl">;

export type TeamsAndOrgResult = {
  teams: { nodes: TeamResult[]; pageInfo: { hasNextPage: boolean; endCursor?: string } };
  organization: OrganizationResult;
};

export async function getTeams(clients: LinearClients, query = "", after?: string) {
  const { graphQLClient, linearClient } = clients;

  const me = await linearClient.viewer;

  const { data } = await graphQLClient.rawRequest<TeamsAndOrgResult, Record<string, unknown>>(
    `
      query($userId: String!, $query: String!, $after: String) {
        organization {
          logoUrl
        }
        teams(first: 50, after: $after, filter: {
          or: [{name: {containsIgnoreCase: $query}}, {key: {containsIgnoreCase: $query}}]
        }) {
          nodes {
            id
            name
            icon
            color
            key
            membership(userId: $userId) {
              sortOrder
            }
            issueEstimationType
            issueEstimationAllowZero
            issueEstimationExtended
            activeCycle {
              id
              number
            }
          }
          pageInfo {
            hasNextPage
            endCursor
          }
        }
      }
    `,
    { userId: me.id, query, after },
  );

  const teams = sortBy(data?.teams.nodes ?? [], (team) => team.membership?.sortOrder ?? Infinity);
  const organization = data?.organization;
  const hasMoreTeams = !!data?.teams.pageInfo.hasNextPage;
  const nextCursor = hasMoreTeams ? data?.teams.pageInfo.endCursor : undefined;
  if (hasMoreTeams && (!nextCursor || nextCursor === after))
    throw new Error("Linear did not return the next page of teams.");
  return { teams, organization, hasMoreTeams, nextCursor };
}

export async function getTeamPage(clients: LinearClients, query: string, after?: string) {
  const data = await getTeams(clients, query, after);
  return { data, cursor: data.nextCursor };
}

export async function getAllTeams(clients: LinearClients) {
  const first = await getTeams(clients);
  const teams = new Map(first.teams.map((team) => [team.id, team]));
  const cursors = new Set<string>();
  let cursor = first.nextCursor;
  while (cursor) {
    if (cursors.has(cursor)) throw new Error("Linear did not return the next page of teams.");
    cursors.add(cursor);
    const page = await getTeams(clients, "", cursor);
    page.teams.forEach((team) => teams.set(team.id, team));
    cursor = page.nextCursor;
  }
  return {
    ...first,
    teams: sortBy([...teams.values()], (team) => team.membership?.sortOrder ?? Infinity),
    hasMoreTeams: false,
  };
}
