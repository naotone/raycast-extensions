import { resolveReleaseNote } from "./linearUtils";
import { serializeRelease, serializeReleaseNote } from "./serializers";
import { withLinear } from "./withLinear";
interface Input {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  id: string;
  includeReleases?: boolean;
}
const execute = withLinear({ references: { id: "release-notes" } })(async ({ id, includeReleases }: Input, session) => {
  const note = await resolveReleaseNote(session, id);
  return {
    ...serializeReleaseNote(note, { content: true }),
    releases: includeReleases ? (await note.releases).map((release) => serializeRelease(release)) : undefined,
  };
});

export default function getReleaseNote(input: Input) {
  return execute(input);
}
