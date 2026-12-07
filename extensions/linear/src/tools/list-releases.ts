import { LinearClient, PaginationOrderBy, ReleaseStageType } from "@linear/sdk";

import { afterDate, collect, isUuid, PageInput, resolveReleasePipeline } from "./linearUtils";
import { serializeRelease, serializeReleaseStage } from "./serializers";
import { withLinear } from "./withLinear";

type ReleaseFilter = NonNullable<Parameters<LinearClient["releases"]>[0]>["filter"];

interface Input extends PageInput {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  /** Max results (default 50, max 250) */ limit?: number;
  /** Next page cursor */ cursor?: string;
  /** Sort: createdAt | updatedAt */ orderBy?: "createdAt" | "updatedAt";
  query?: string;
  pipeline?: string;
  stage?: string;
  stageType?: "planned" | "started" | "completed" | "canceled";
  version?: string;
  hasReleaseNotes?: boolean;
  includeReleaseNotes?: boolean;
  createdAt?: string;
  updatedAt?: string;
  includeArchived?: boolean;
}

const execute = withLinear({ references: { pipeline: "release-pipelines" } })(async (input: Input, session) => {
  const pipeline = input.pipeline ? await resolveReleasePipeline(session, input.pipeline) : undefined;
  const createdAfter = afterDate(input.createdAt);
  const updatedAfter = afterDate(input.updatedAt);
  const filter: ReleaseFilter = {
    or: input.query
      ? [{ name: { containsIgnoreCase: input.query } }, { version: { containsIgnoreCase: input.query } }]
      : undefined,
    pipeline: pipeline ? { id: { eq: pipeline.id } } : undefined,
    stage:
      input.stage || input.stageType
        ? {
            and: [
              ...(input.stage
                ? [
                    {
                      or: [
                        ...(isUuid(input.stage) ? [{ id: { eq: input.stage } }] : []),
                        { name: { eqIgnoreCase: input.stage } },
                      ],
                    },
                  ]
                : []),
              ...(input.stageType ? [{ type: { eq: input.stageType as ReleaseStageType } }] : []),
            ],
          }
        : undefined,
    version: input.version ? { eq: input.version } : undefined,
    hasReleaseNotes: input.hasReleaseNotes === undefined ? undefined : { eq: input.hasReleaseNotes },
    createdAt: createdAfter ? { gte: createdAfter } : undefined,
    updatedAt: updatedAfter ? { gte: updatedAfter } : undefined,
  };
  const result = await collect(
    ({ first, after }) =>
      session.linearClient.releases({
        first,
        after,
        filter,
        includeArchived: input.includeArchived,
        orderBy: input.orderBy === "createdAt" ? PaginationOrderBy.CreatedAt : PaginationOrderBy.UpdatedAt,
      }),
    input,
  );
  return {
    ...result,
    nodes: await Promise.all(
      result.nodes.map(async (release) => {
        const stage = input.stage || input.stageType ? await release.stage : undefined;
        return {
          ...serializeRelease(release, { releaseNotes: input.includeReleaseNotes }),
          stage: stage ? serializeReleaseStage(stage) : undefined,
        };
      }),
    ),
  };
});

export default function listReleases(input: Input) {
  return execute(input);
}
