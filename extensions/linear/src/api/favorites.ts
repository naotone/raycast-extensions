import { CustomView, Cycle, Document, IssueLabel, Project, Initiative, Team, User } from "@linear/sdk";

import { IssueFragment, type IssueResult } from "./getIssues";
import type { LinearClients } from "./linearClient";

export type Favorite = {
  id: string;
  // Type is defined as a string in Linear's SDK so let's narrow down the type from this page:
  // https://linear.app/docs/favorites
  type: "customView" | "cycle" | "document" | "issue" | "label" | "project" | "user" | "initiative";
  url: string;
  customView?: Pick<CustomView, "id" | "name" | "icon" | "color">;
  cycle?: Pick<Cycle, "id" | "number" | "startsAt" | "endsAt" | "completedAt"> & {
    team: Pick<Team, "key">;
  };
  document?: Pick<Document, "id" | "color" | "title" | "slugId">;
  issue?: IssueResult;
  label?: Pick<IssueLabel, "id" | "name" | "color">;
  project?: Pick<Project, "id" | "name" | "icon" | "color" | "url">;
  initiative?: Pick<Initiative, "id" | "name" | "color" | "icon">;
  user?: Pick<User, "id" | "displayName" | "name" | "avatarUrl" | "url">;
  updatedAt: string;
};

export async function getFavorites(clients: LinearClients) {
  const { graphQLClient } = clients;
  const { data } = await graphQLClient.rawRequest<
    { viewer: { organization: { urlKey: string } }; favorites: { nodes: Favorite[] } },
    Record<string, unknown>
  >(
    `
      query {
        viewer {
          organization {
            urlKey
          }
        }
        favorites {
          nodes {
            id
            type
            url
            customView {
              id
              color
              icon
              name
            }
            cycle {
              id
              number
              startsAt
              endsAt
              completedAt
              team {
                key
              }
            }
            document {
              id
              color
              slugId
              title
            }
            issue {
              ${IssueFragment}
            }
            label {
              id
              color
              name
            }
            project {
              id
              color
              icon
              name
              url
            }
            initiative {
              id
              color
              icon
              name
            }
            user {
              id
              avatarUrl
              displayName
              name
              url
            }
            updatedAt
          }
        }
      }
    `,
  );

  return { organization: data?.viewer.organization, favorites: data?.favorites.nodes };
}
