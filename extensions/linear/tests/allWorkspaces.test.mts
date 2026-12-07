import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

import type { Workspace, WorkspaceSnapshot } from "../src/workspaces/workspaceStore.ts";

const root = fileURLToPath(new URL("../src/", import.meta.url));
const require = createRequire(import.meta.url);

function runtime(overrides: Record<string, unknown> = {}) {
  const modules = new Map<string, object>();
  return function load<T>(name: string): T {
    const path = resolve(root, `${name}.ts`);
    if (modules.has(path)) return modules.get(path) as T;
    const exports = {};
    modules.set(path, exports);
    const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
    });
    new Function("require", "exports", outputText)((specifier: string) => {
      if (Object.hasOwn(overrides, specifier)) return overrides[specifier];
      return specifier.startsWith(".") ? load(resolve(dirname(path), specifier)) : require(specifier);
    }, exports);
    return exports as T;
  };
}

const alpha = { id: "org-alpha", connectionId: "connection-a", credentialVersion: "key-a", name: "Alpha", urlKey: "alpha", viewerId: "viewer-a", viewerName: "Alice", needsKey: false } satisfies Workspace;
const beta = { id: "org-beta", connectionId: "connection-b", credentialVersion: "key-b", name: "Beta", urlKey: "beta", viewerId: "viewer-b", viewerName: "Bob", needsKey: false } satisfies Workspace;

test("old selections migrate to all reads while explicit and single connections keep their scope", () => {
  const { readWorkspaces } = runtime()<typeof import("../src/workspaces/readScope.ts")>("workspaces/readScope");
  const snapshot: WorkspaceSnapshot = { entries: [alpha, beta], active: alpha };
  assert.deepEqual(readWorkspaces(snapshot), [alpha, beta]);
  assert.deepEqual(readWorkspaces({ ...snapshot, readMode: "single" }), [alpha]);
  assert.deepEqual(readWorkspaces(snapshot, beta.connectionId), [beta]);
  assert.deepEqual(readWorkspaces({ entries: [beta] }), [beta]);
  assert.deepEqual(readWorkspaces(snapshot, "removed-connection"), []);
});

test("one workspace can finish and page while another is delayed or fails", async () => {
  const { createWorkspacePages } = runtime()<typeof import("../src/workspaces/workspacePages.ts")>("workspaces/workspacePages");
  const pending = Promise.withResolvers<void>();
  const requests: [string, string | undefined][] = [];
  const controller = createWorkspacePages([alpha, beta], async (workspace, cursor) => {
    requests.push([workspace.id, cursor]);
    if (workspace.id === beta.id) { await pending.promise; throw new Error("Beta unavailable"); }
    return { data: [{ title: "Same title", identifier: "ENG-1", id: cursor ? "issue-a-2" : "issue-a" }], cursor: cursor ? undefined : "alpha-next" };
  }, { onChange: () => {}, append: (current, next) => [...current, ...next] });
  const refresh = controller.refreshAll();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(controller.rows()[0].data?.[0].id, "issue-a");
  assert.equal(controller.rows()[1].loading, true);
  await controller.loadMore();
  assert.deepEqual(requests, [[alpha.id, undefined], [beta.id, undefined], [alpha.id, "alpha-next"]]);
  assert.deepEqual(controller.rows()[0].data?.map(({ id }) => id), ["issue-a", "issue-a-2"]);
  pending.resolve();
  await refresh;
  assert.match(controller.rows()[1].error?.message ?? "", /Beta unavailable/);
  assert.equal(controller.rows()[0].data?.[0].title, "Same title");
});

test("canceled searches and superseded pages cannot publish or cache old data", async () => {
  const { createWorkspacePages } = runtime()<typeof import("../src/workspaces/workspacePages.ts")>("workspaces/workspacePages");
  const pending = Promise.withResolvers<void>();
  let cached = 0;
  const controller = createWorkspacePages([alpha], async () => {
    await pending.promise;
    return { data: ["old query"] };
  }, { onChange: () => {}, writeCache: () => { cached++; } });
  const refresh = controller.refreshAll();
  controller.cancel();
  pending.resolve();
  await refresh;
  assert.equal(controller.rows()[0].data, undefined);
  assert.equal(cached, 0);
});

test("issue branding is attached to its connection and leaves the original title intact", () => {
  const { issueHeading, issueRowIdentity, workspaceInitials } =
    runtime()<typeof import("../src/workspaces/issueBranding.ts")>("workspaces/issueBranding");
  const issue = { id: "same-id", title: "Same [Issue]" };
  const logo = "file:///tmp/alpha%20logo.png";
  assert.notEqual(issueRowIdentity(alpha, issue.id), issueRowIdentity(beta, issue.id));
  assert.equal(issueHeading(alpha, issue.title, logo), "# ![Alpha](file:///tmp/alpha%20logo.png?raycast-width=24&raycast-height=24) Same \\[Issue\\]");
  assert.match(issueHeading(beta, issue.title), /^# ⟦BE⟧ Same /);
  assert.equal(workspaceInitials("東京"), "東京");
  assert.equal(workspaceInitials("Q"), "Q");
  assert.equal(workspaceInitials("   "), "L");
  assert.equal(issue.title, "Same [Issue]");
});

test("menu totals label incomplete results and count overlapping notification IDs separately", () => {
  const { notificationCount } = runtime({
    "./connection": {}, "../api/getNotifications": {}, "../api/inboxNotifications": {}, "../api/updateNotification": {},
  })<typeof import("../src/workspaces/notificationMenu.ts")>("workspaces/notificationMenu");
  assert.deepEqual(notificationCount([{ count: 2 }, { count: 3 }]), { count: 5, partial: false });
  assert.deepEqual(notificationCount([{ count: 2 }, { count: undefined }]), { count: 2, partial: true });
  assert.deepEqual(notificationCount([{ count: undefined }]), { count: 0, partial: true });
});

test("ambiguous quick writes retain a choice and explicit arguments must match references", () => {
  const { chooseQuickWorkspace } = runtime()<typeof import("../src/workspaces/quickWriteTarget.ts")>("workspaces/quickWriteTarget");
  const snapshot = { entries: [alpha, beta], active: alpha, readMode: "single" } as const;
  assert.equal(chooseQuickWorkspace({ ...snapshot, entries: [...snapshot.entries] }), undefined);
  assert.equal(chooseQuickWorkspace({ entries: [beta] }), beta);
  assert.equal(chooseQuickWorkspace({ entries: [alpha, beta] }, beta.id), beta);
  assert.equal(chooseQuickWorkspace({ entries: [alpha, beta] }, undefined, { urlKey: "alpha" }), alpha);
  assert.throws(() => chooseQuickWorkspace({ entries: [alpha, beta] }, beta.id, { urlKey: "alpha" }), /different workspace/);
});

test("an interactive quick action cannot submit twice", async () => {
  const { onceForQuickWrite } = runtime()<typeof import("../src/workspaces/quickWriteTarget.ts")>("workspaces/quickWriteTarget");
  const pending = Promise.withResolvers<void>();
  const submit = onceForQuickWrite();
  const calls: string[] = [];
  const first = submit(async () => { calls.push(alpha.id); await pending.promise; });
  await submit(async () => { calls.push(beta.id); });
  pending.resolve();
  await first;
  assert.deepEqual(calls, [alpha.id]);
});

test("organization labels disambiguate mentions without rewriting their resource URIs", () => {
  const { mergeWorkspaceMentions } = runtime({ "../workspaces/workspaceReads": {} })<typeof import("../src/tools/workspaceMentions.ts")>("tools/workspaceMentions");
  const a = { title: "Same issue", description: "ENG-1", icon: "a", uri: "linear://workspaces/org-alpha/issues/a" };
  const b = { ...a, icon: "b", uri: "linear://workspaces/org-beta/issues/b" };
  const merged = mergeWorkspaceMentions([{ workspace: alpha, data: [a, a] }, { workspace: beta, data: [b] }]);
  assert.deepEqual(merged.map(({ description, uri }) => [description, uri]), [
    ["ENG-1 • Alpha", a.uri], ["ENG-1 • Beta", b.uri], ["ENG-1 • Alpha", a.uri],
  ]);
  assert.deepEqual(mergeWorkspaceMentions([{ workspace: alpha, data: [a] }]), [a]);
});
