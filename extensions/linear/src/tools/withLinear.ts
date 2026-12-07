import type { Tool } from "@raycast/api";

import { openWorkspace, type WorkspaceSession } from "../workspaces/connection";
import { parseReference, type ReferenceKind, type WorkspaceReference } from "../workspaces/references";

import type { Plain } from "./serializers";

export type WorkspaceInput = {
  workspaceId?: string;
  workspaceConnectionId?: string;
};

type Options = {
  write?: boolean;
  confirmation?: boolean;
  references?: Record<string, ReferenceKind>;
};

function withWorkspace<Input extends WorkspaceInput, Output>(
  fn: (input: Input, session: WorkspaceSession) => Promise<Output>,
  options: Options,
) {
  return async (input: Input): Promise<Output> => {
    const workspaceId = input.workspaceId?.trim().toLowerCase();
    const connectionId = input.workspaceConnectionId?.trim();
    if ((options.confirmation || input.workspaceConnectionId !== undefined) && !workspaceId) {
      throw new Error("Provide a workspaceId for this Linear connection. Use list-workspaces.");
    }
    if ((options.confirmation || input.workspaceConnectionId !== undefined) && !connectionId) {
      throw new Error("Provide a workspaceConnectionId for the Linear connection. Use list-workspaces.");
    }
    const normalized = { ...input };
    const references: WorkspaceReference[] = [];

    for (const [name, kind] of Object.entries(options.references ?? {})) {
      const field = name as keyof Input;
      const value = input[field];
      if (value === undefined) continue;
      const resolve = (item: unknown) => {
        if (typeof item !== "string") return item;
        const reference = parseReference(item, kind);
        if (!reference) return item;
        references.push(reference.workspace);
        return reference.id;
      };
      normalized[field] = (Array.isArray(value) ? value.map(resolve) : resolve(value)) as Input[typeof field];
    }

    const session = await openWorkspace({
      workspaceId: input.workspaceId,
      ref: workspaceId && connectionId ? { id: workspaceId, connectionId } : undefined,
      explicitForMultiple: options.write,
      singleRead: !options.write,
      references,
    });
    return fn(normalized, session);
  };
}

// Require plain results so credentials and SDK models stay inside the tool.
export function withLinear(options: Options = {}) {
  return <Input extends WorkspaceInput, Output extends Plain>(
    fn: (input: Input, session: WorkspaceSession) => Promise<Output>,
  ) => withWorkspace(fn, options);
}

export function withLinearConfirmation<Input extends WorkspaceInput>(
  fn: (input: Input, session: WorkspaceSession) => ReturnType<Tool.Confirmation<Input>>,
  references: Options["references"],
): Tool.Confirmation<Input> {
  return withWorkspace(
    async (input: Input, session) => {
      const confirmation = await fn(input, session);
      if (!confirmation) return undefined;
      return {
        ...confirmation,
        info: [{ name: "Workspace", value: session.workspace.name }, ...(confirmation.info ?? [])],
      };
    },
    { references, confirmation: true, write: true },
  );
}
