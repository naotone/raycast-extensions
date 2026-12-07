import { resolveDocument } from "./linearUtils";
import { serializeDocument } from "./serializers";
import { withLinear } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  /** Document ID or slug */ id: string;
}

const execute = withLinear({
  references: { id: "documents" },
})(async ({ id }: Input, session) => serializeDocument(await resolveDocument(session, id)));

export default function getDocument(input: Input) {
  return execute(input);
}
