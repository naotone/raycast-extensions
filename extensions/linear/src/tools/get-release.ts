import { resolveRelease } from "./linearUtils";
import { serializeRelease } from "./serializers";
import { withLinear } from "./withLinear";
interface Input {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  id: string;
  includeReleaseNotes?: boolean;
}
const execute = withLinear({ references: { id: "releases" } })(async ({ id, includeReleaseNotes }: Input, session) => {
  const release = await resolveRelease(session, id);
  return serializeRelease(release, { releaseNotes: includeReleaseNotes });
});

export default function getRelease(input: Input) {
  return execute(input);
}
