import type { WorkspaceSession } from "../workspaces/connection";

import { resolveRelease, resolveReleasePipeline } from "./linearUtils";
import { serializeRelease } from "./serializers";
import { withLinear } from "./withLinear";

function date(value?: string): Date | null | undefined {
  return value === "null" ? null : value === undefined ? undefined : new Date(value);
}

function nullable(value?: string): string | null | undefined {
  return value === "null" ? null : value;
}

interface Input {
  /** Linear organization ID from list-workspaces. Required when multiple workspaces are connected. */
  workspaceId?: string;
  /** Connection ID from list-workspaces, search-workspaces, or the resource. */
  workspaceConnectionId?: string;
  id?: string;
  name?: string;
  description?: string;
  version?: string;
  pipeline?: string;
  stage?: string;
  /** Estimated start date, or the literal string "null" to remove it. */
  startDate?: string;
  /** Estimated completion date, or the literal string "null" to remove it. */
  targetDate?: string;
  createdAt?: string;
  /** Started timestamp, or the literal string "null" to remove it. */
  startedAt?: string;
  /** Completed timestamp, or the literal string "null" to remove it. */
  completedAt?: string;
  commitSha?: string;
}
async function resolveStage(session: WorkspaceSession, pipelineId: string, query?: string) {
  if (!query) return undefined;
  const stages = (await (await session.linearClient.releasePipeline(pipelineId)).stages({ first: 250 })).nodes;
  const normalized = query.toLowerCase();
  const stage = stages.find(
    (item) => item.id === query || item.name.toLowerCase() === normalized || item.type === normalized,
  );
  if (!stage) throw new Error(`No release stage found for "${query}".`);
  return stage.id;
}
const execute = withLinear({ write: true, references: { id: "releases", pipeline: "release-pipelines" } })(async (
  input: Input,
  session,
) => {
  if (input.id) {
    const release = await resolveRelease(session, input.id);
    if (input.pipeline) {
      const pipeline = await resolveReleasePipeline(session, input.pipeline);
      if (pipeline.id !== release.pipelineId)
        throw new Error("Changing a release pipeline is not supported by Linear.");
    }
    if (!release.pipelineId) throw new Error("Release has no pipeline.");
    const result = await release.update({
      name: input.name,
      description: input.description,
      version: input.version,
      stageId: await resolveStage(session, release.pipelineId, input.stage),
      startDate: nullable(input.startDate),
      targetDate: nullable(input.targetDate),
      startedAt: date(input.startedAt),
      completedAt: date(input.completedAt),
      commitSha: input.commitSha,
    });
    const updated = result.success ? await result.release : undefined;
    if (!updated) throw new Error("Failed to update release.");
    return serializeRelease(updated);
  }
  if (!input.name || !input.pipeline) throw new Error("name and pipeline are required when creating a release.");
  const pipeline = await resolveReleasePipeline(session, input.pipeline);
  const result = await session.linearClient.createRelease({
    name: input.name,
    pipelineId: pipeline.id,
    description: input.description,
    version: input.version,
    stageId: await resolveStage(session, pipeline.id, input.stage),
    startDate: nullable(input.startDate),
    targetDate: nullable(input.targetDate),
    createdAt: date(input.createdAt),
    startedAt: date(input.startedAt),
    completedAt: date(input.completedAt),
    commitSha: input.commitSha,
  });
  const created = result.success ? await result.release : undefined;
  if (!created) throw new Error("Failed to create release.");
  return serializeRelease(created);
});

export default function saveRelease(input: Input) {
  return execute(input);
}
