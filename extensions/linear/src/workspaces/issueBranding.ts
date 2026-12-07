import type { WorkspaceRef } from "./workspaceStore";

export function issueRowIdentity(workspace: WorkspaceRef, issueId: string) {
  return `${workspace.connectionId}:${issueId}`;
}

function inlineText(value: string) {
  return value.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}[\]<>!]/g, "\\$&");
}

export function workspaceInitials(name: string) {
  const words = name.normalize("NFC").toUpperCase().split(/\s+/);
  const latin = words.map((word) => word.normalize("NFKD").match(/[A-Z]/g)).filter((letters) => letters !== null);
  const [first, second] = latin.length
    ? latin
    : words.map((word) => word.match(/[\p{L}\p{N}]/gu)).filter((letters) => letters !== null);
  return second ? first[0] + second[0] : first?.slice(0, 2).join("") || "L";
}

export function issueHeading(workspace: { name: string }, title: string, imageUrl?: string) {
  const mark = imageUrl
    ? `![${inlineText(workspace.name)}](${imageUrl}?raycast-width=24&raycast-height=24)`
    : `⟦${inlineText(workspaceInitials(workspace.name))}⟧`;
  return `# ${mark} ${inlineText(title)}`;
}
