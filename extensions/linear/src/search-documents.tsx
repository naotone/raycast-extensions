import type { MutatePromise } from "@raycast/utils";
import { useState } from "react";

import { getDocumentPage, type DocumentResult } from "./api/getDocuments";
import { useWorkspace } from "./components/WorkspaceContext";
import { WorkspaceQueryList } from "./components/WorkspaceQueryList";
import { WorkspaceReadView } from "./components/WorkspaceReadView";
import { Document } from "./components/docs/Document";
import { DocumentList } from "./components/docs/DocumentList";
import { useInitiatives } from "./hooks/useInitiatives";
import useProjects from "./hooks/useProjects";
import { issueRowIdentity } from "./workspaces/issueBranding";
import { appendPageById } from "./workspaces/workspacePages";
import type { Workspace } from "./workspaces/workspaceStore";

function DocumentRows({
  docs,
  mutate,
}: {
  docs: DocumentResult[];
  mutate: MutatePromise<DocumentResult[] | undefined>;
}) {
  const { workspace } = useWorkspace();
  const { projects } = useProjects();
  const { initiatives } = useInitiatives();
  const mutateDocs: MutatePromise<{ docs: DocumentResult[]; hasMoreDocs: boolean } | undefined> = (request, options) =>
    mutate(request, {
      shouldRevalidateAfter: options?.shouldRevalidateAfter,
      optimisticUpdate: options?.optimisticUpdate
        ? (current) => options.optimisticUpdate?.(current ? { docs: current, hasMoreDocs: false } : undefined)?.docs
        : undefined,
    });
  return docs.map((doc) => (
    <Document key={issueRowIdentity(workspace, doc.id)} {...{ doc, mutateDocs, projects, initiatives }} />
  ));
}

function AllDocuments({ workspaces }: { workspaces: Workspace[] }) {
  const [query, setQuery] = useState("");
  return (
    <WorkspaceQueryList
      navigationTitle="Search Documents • All Workspaces"
      searchBarPlaceholder="Search documents across workspaces"
      onSearchTextChange={setQuery}
      throttle
      emptyTitle="No Documents Found"
      query={{
        key: JSON.stringify(["all-documents", query]),
        workspaces,
        async load(session, cursor) {
          const page = await getDocumentPage(session, query, undefined, cursor);
          return { data: page.docs, cursor: page.nextCursor };
        },
        append: (previous, next) =>
          appendPageById(previous, next).sort((a, b) => (a.sortOrder ?? Infinity) - (b.sortOrder ?? Infinity)),
      }}
      render={(row, mutate) => <DocumentRows docs={row.data ?? []} mutate={mutate} />}
    />
  );
}

export default function SearchDocuments() {
  return (
    <WorkspaceReadView single={<DocumentList />} multiple={(workspaces) => <AllDocuments workspaces={workspaces} />} />
  );
}
