import { getDocumentContent } from "../api/getDocumentContent";
import { DocumentEntity, getDocuments } from "../api/getDocuments";

import { useWorkspacePromise } from "./useWorkspacePromise";

export function useDocuments(query: string = "", entity: DocumentEntity = { projectId: "" }) {
  const { data, error, isLoading, mutate } = useWorkspacePromise("getDocuments", getDocuments, [query, entity], {
    failureToastOptions: { title: "Failed to load documents" },
    keepPreviousData: true,
  });

  return {
    docs: data?.docs,
    docsError: error,
    isLoadingDocs: (!data && !error) || isLoading,
    supportsDocTypeahead: query.trim().length > 0 || data?.hasMoreDocs,
    mutateDocs: mutate,
  };
}

export function useDocumentContent(documentId: string) {
  const { data, error, isLoading, mutate } = useWorkspacePromise(
    "getDocumentContent",
    getDocumentContent,
    [documentId],
    {
      failureToastOptions: { title: "Failed to load document content" },
    },
  );

  return {
    doc: data,
    docError: error,
    isLoadingDoc: (!data && !error) || isLoading,
    mutateDoc: mutate,
  };
}
