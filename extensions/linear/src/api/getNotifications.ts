import { Organization, Comment, User, IssueNotification, ProjectUpdate, Project, ActorBot } from "@linear/sdk";

import { IssueFragment, IssueResult } from "./getIssues";
import type { LinearClients } from "./linearClient";

export type NotificationResult = Pick<
  IssueNotification,
  "id" | "type" | "createdAt" | "readAt" | "reactionEmoji" | "snoozedUntilAt"
> & {
  title: string;
  subtitle: string;
  url: string;
} & {
  comment?: Pick<Comment, "body" | "url">;
} & {
  issue?: IssueResult;
} & {
  actor?: Pick<User, "displayName" | "avatarUrl">;
} & {
  projectUpdate?: Pick<ProjectUpdate, "url">;
} & {
  project?: Pick<Project, "url" | "name">;
} & {
  botActor?: Pick<ActorBot, "name">;
};

export type OrganizationResult = Pick<Organization, "urlKey">;

export async function getNotificationPage(clients: LinearClients, after?: string) {
  const { graphQLClient } = clients;
  const { data } = await graphQLClient.rawRequest<
    { notifications: { nodes: NotificationResult[]; pageInfo: { hasNextPage: boolean; endCursor?: string } } } & {
      organization: OrganizationResult;
    },
    Record<string, unknown>
  >(
    `
      query NotificationsPage($after: String) {
        notifications(first: 50, after: $after) {
          nodes {
            id
            type
            createdAt
            readAt
            snoozedUntilAt
            title
            subtitle
            url
            actor {
              displayName
              avatarUrl
            }
            botActor {
              name
            }
            ... on IssueNotification {
              reactionEmoji
              comment {
                body
                url
              }
              issue {
                ${IssueFragment}
              }
            }
            ... on ProjectNotification {
              project {
                url
                name
              }
              projectUpdate {
                url
              }
            }
          }
          pageInfo { hasNextPage endCursor }
        }
        organization {
          urlKey
        }
      }
    `,
    { after },
  );

  const pageInfo = data?.notifications.pageInfo;
  return {
    data: { notifications: data?.notifications.nodes, urlKey: data?.organization.urlKey },
    cursor: pageInfo?.hasNextPage ? pageInfo.endCursor : undefined,
  };
}

export async function getNotifications(clients: LinearClients) {
  return (await getNotificationPage(clients)).data;
}
