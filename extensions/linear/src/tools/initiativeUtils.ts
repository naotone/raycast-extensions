import { Initiative, InitiativeStatus, LinearClient } from "@linear/sdk";

import type { WorkspaceSession } from "../workspaces/connection";

import { resolveInitiative, resolveInitiativeLabel, resolveTeam, resolveUser } from "./linearUtils";

export function initiativeStatus(value?: string): InitiativeStatus | undefined {
  if (!value) return undefined;
  const found = Object.values(InitiativeStatus).find((status) => status.toLowerCase() === value.toLowerCase());
  if (!found) throw new Error(`Invalid initiative status: "${value}".`);
  return found;
}

export async function initiativeInput(
  session: WorkspaceSession,
  input: {
    name?: string;
    summary?: string;
    description?: string;
    color?: string;
    icon?: string;
    status?: string;
    priority?: number;
    targetDate?: string;
    owner?: string | null;
    leadTeam?: string | null;
    labels?: string[];
  },
) {
  return {
    name: input.name,
    description: input.summary,
    content: input.description,
    color: input.color,
    icon: input.icon,
    status: initiativeStatus(input.status),
    priority: input.priority,
    targetDate: input.targetDate,
    ownerId:
      input.owner === null
        ? null
        : typeof input.owner === "string"
          ? (await resolveUser(session, input.owner)).id
          : undefined,
    leadTeamId:
      input.leadTeam === null
        ? null
        : typeof input.leadTeam === "string"
          ? (await resolveTeam(session, input.leadTeam)).id
          : undefined,
    labelIds: input.labels
      ? await Promise.all(input.labels.map(async (label) => (await resolveInitiativeLabel(session, label)).id))
      : undefined,
  };
}

export async function addParentInitiatives(session: WorkspaceSession, initiative: Initiative, values?: string[]) {
  if (!values?.length) return;

  const existingParentId = initiative.parentInitiativeId;
  const requestedParentIds = new Set<string>();
  for (const value of values) requestedParentIds.add((await resolveInitiative(session, value)).id);

  for (const parentId of requestedParentIds) {
    if (parentId === initiative.id) throw new Error("An initiative cannot be its own parent.");
    if (parentId === existingParentId) continue;
    await session.linearClient.createInitiativeRelation({ initiativeId: parentId, relatedInitiativeId: initiative.id });
  }
}

export type InitiativeUpdateInput = Parameters<LinearClient["updateInitiative"]>[1];
