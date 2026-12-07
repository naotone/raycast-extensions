import { addParentInitiatives, initiativeInput, InitiativeUpdateInput } from "./initiativeUtils";
import { applyPatch, ContentPatch, resolveInitiative } from "./linearUtils";
import { serializeInitiative } from "./serializers";
import { withLinear } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces. Required when multiple workspaces are connected. */
  workspaceId?: string;
  /** Connection ID from list-workspaces, search-workspaces, or the resource. */
  workspaceConnectionId?: string;
  id?: string;
  name?: string;
  summary?: string;
  description?: string;
  patch?: {
    op: "replace" | "insert_before" | "insert_after" | "prepend" | "append" | "replace_range";
    old_string?: string;
    new_string?: string;
    replace_all?: boolean;
    anchor?: string;
    text?: string;
    from?: string;
    to?: string;
  }[];
  color?: string;
  icon?: string;
  status?: string;
  priority?: number;
  targetDate?: string;
  /** User ID, name, email, me, or the literal string null to remove the owner. */
  owner?: string;
  /** Team name, key, ID, or the literal string null to remove the lead team. */
  leadTeam?: string;
  parentInitiatives?: string[];
  labels?: string[];
}

const execute = withLinear({
  write: true,
  references: {
    id: "initiatives",
    owner: "users",
    leadTeam: "teams",
    parentInitiatives: "initiatives",
    labels: "labels",
  },
})(async (input: Input, session) => {
  const existing = input.id ? await resolveInitiative(session, input.id) : undefined;
  if (!existing && !input.name) throw new Error("name is required when creating an initiative.");
  if (input.description !== undefined && input.patch) throw new Error("Pass description or patch, not both.");
  const description = input.patch
    ? applyPatch(existing?.content ?? "", input.patch as ContentPatch[])
    : input.description;
  const resolved = await initiativeInput(session, {
    ...input,
    description,
    owner: input.owner === "null" ? null : input.owner,
    leadTeam: input.leadTeam === "null" ? null : input.leadTeam,
  });
  let initiative;
  if (existing) {
    const result = await session.linearClient.updateInitiative(existing.id, resolved as InitiativeUpdateInput);
    if (!result.success || !result.initiative) throw new Error("Failed to update initiative.");
    initiative = await result.initiative;
  } else {
    const result = await session.linearClient.createInitiative({ ...resolved, name: input.name! });
    if (!result.success || !result.initiative) throw new Error("Failed to create initiative.");
    initiative = await result.initiative;
  }
  await addParentInitiatives(session, initiative, input.parentInitiatives);
  return serializeInitiative(initiative);
});

export default function saveInitiative(input: Input) {
  return execute(input);
}
