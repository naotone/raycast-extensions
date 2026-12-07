import { resolveInitiative } from "./linearUtils";
import { defaultInitiativeFields, InitiativeField, serializeInitiative } from "./serializers";
import { withLinear } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  query: string;
  includeProjects?: boolean;
  includeSubInitiatives?: boolean;
}

const execute = withLinear({ references: { query: "initiatives" } })(async (input: Input, session) => {
  const initiative = await resolveInitiative(session, input.query);
  const fields: InitiativeField[] = [
    ...defaultInitiativeFields,
    ...(input.includeProjects ? (["projects"] as const) : []),
    ...(input.includeSubInitiatives ? (["subInitiatives"] as const) : []),
  ];
  return serializeInitiative(initiative, fields);
});

export default function getInitiative(input: Input) {
  return execute(input);
}
