import { LinearClient, PaginationOrderBy } from "@linear/sdk";

import type { WorkspaceSession } from "../workspaces/connection";

import { afterDate, collect, PageInput, resolveInitiative, resolveProject, resolveUser, tryGet } from "./linearUtils";
import { mapPage, serializeStatusUpdate } from "./serializers";
import { withLinear } from "./withLinear";

type ProjectUpdateFilter = NonNullable<Parameters<LinearClient["projectUpdates"]>[0]>["filter"];
type InitiativeUpdateFilter = NonNullable<Parameters<LinearClient["initiativeUpdates"]>[0]>["filter"];

interface Input extends PageInput {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  /** Max results (default 50, max 250) */ limit?: number;
  /** Next page cursor */ cursor?: string;
  /** Sort: createdAt | updatedAt */ orderBy?: "createdAt" | "updatedAt";
  /** Defaults to "initiative" when only `initiative` is given, otherwise "project". */
  type?: "project" | "initiative";
  id?: string;
  project?: string;
  initiative?: string;
  user?: string;
  createdAt?: string;
  updatedAt?: string;
  includeArchived?: boolean;
}

/** Lists project or initiative status updates, or fetches one by `id`. The update kind is inferred when `type` is omitted, so asking for "recent updates" does not fail on a missing discriminator. */
const execute = withLinear({
  references: { id: "status-updates", project: "projects", initiative: "initiatives", user: "users" },
})(async (input: Input, session) => {
  const type = input.type ?? (input.initiative && !input.project ? "initiative" : "project");
  if (input.id) return serializeStatusUpdate(await fetchStatusUpdate(session, input.id, input.type));
  const project = input.project ? await resolveProject(session, input.project) : undefined;
  const initiative = input.initiative ? await resolveInitiative(session, input.initiative) : undefined;
  const user = input.user ? await resolveUser(session, input.user) : undefined;
  const createdAfter = afterDate(input.createdAt);
  const updatedAfter = afterDate(input.updatedAt);
  const orderBy = input.orderBy === "createdAt" ? PaginationOrderBy.CreatedAt : PaginationOrderBy.UpdatedAt;
  if (type === "project") {
    const filter: ProjectUpdateFilter = {
      project: project ? { id: { eq: project.id } } : undefined,
      user: user ? { id: { eq: user.id } } : undefined,
      createdAt: createdAfter ? { gte: createdAfter } : undefined,
      updatedAt: updatedAfter ? { gte: updatedAfter } : undefined,
    };
    const page = await collect(
      ({ first, after }) =>
        session.linearClient.projectUpdates({
          first,
          after,
          filter,
          includeArchived: input.includeArchived,
          orderBy,
        }),
      input,
    );
    return mapPage(page, serializeStatusUpdate);
  }
  const filter: InitiativeUpdateFilter = {
    initiative: initiative ? { id: { eq: initiative.id } } : undefined,
    user: user ? { id: { eq: user.id } } : undefined,
    createdAt: createdAfter ? { gte: createdAfter } : undefined,
    updatedAt: updatedAfter ? { gte: updatedAfter } : undefined,
  };
  const page = await collect(
    ({ first, after }) =>
      session.linearClient.initiativeUpdates({
        first,
        after,
        filter,
        includeArchived: input.includeArchived,
        orderBy,
      }),
    input,
  );
  return mapPage(page, serializeStatusUpdate);
});

export default function getStatusUpdates(input: Input) {
  return execute(input);
}

/** Fetches a single status update. Without an explicit type, an ID that is not a project update is retried as an initiative update. */
async function fetchStatusUpdate(session: WorkspaceSession, id: string, type: Input["type"]) {
  if (type === "initiative") return session.linearClient.initiativeUpdate(id);
  if (type === "project") return session.linearClient.projectUpdate(id);
  return (await tryGet(() => session.linearClient.projectUpdate(id))) ?? session.linearClient.initiativeUpdate(id);
}
