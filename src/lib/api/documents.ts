"use client";

import type { JSONContent } from "@tiptap/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, toApiError } from "./client";

export type Role = "owner" | "editor" | "none";

export interface DocumentSummary {
  id: string;
  title: string;
  ownerEmail: string;
  role: Role;
  updatedAt: string;
}

export interface Collaborator {
  uid: string;
  email: string;
  displayName: string;
}

export interface DocumentDetail extends DocumentSummary {
  content: JSONContent;
  version: number;
  createdAt: string;
  sharedWith: Collaborator[];
}

export interface DocumentList {
  owned: DocumentSummary[];
  shared: DocumentSummary[];
}

export const queryKeys = {
  list: ["documents"] as const,
  detail: (id: string) => ["documents", id] as const,
};

/** Wraps an Axios call so failures surface as ApiError with the server's message. */
async function request<T>(fn: () => Promise<{ data: T }>): Promise<T> {
  try {
    return (await fn()).data;
  } catch (error) {
    throw toApiError(error);
  }
}

export const documentsApi = {
  list: () => request(() => api.get<DocumentList>("/documents")),
  get: (id: string) => request(() => api.get<DocumentDetail>(`/documents/${encodeURIComponent(id)}`)),
  create: (input: { title?: string } = {}) => request(() => api.post<DocumentDetail>("/documents", input)),
  update: (id: string, input: { version: number; title?: string; content?: JSONContent }) =>
    request(() => api.patch<DocumentDetail>(`/documents/${encodeURIComponent(id)}`, input)),
  remove: (id: string) => request(() => api.delete<null>(`/documents/${encodeURIComponent(id)}`)),
  share: (id: string, email: string) =>
    request(() => api.post<DocumentDetail>(`/documents/${encodeURIComponent(id)}/shares`, { email })),
  revoke: (id: string, uid: string) =>
    request(() =>
      api.delete<DocumentDetail>(`/documents/${encodeURIComponent(id)}/shares/${encodeURIComponent(uid)}`),
    ),
  importFile: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request(() => api.post<DocumentDetail>("/documents/import", form));
  },
};

export function useDocumentList() {
  return useQuery({ queryKey: queryKeys.list, queryFn: documentsApi.list });
}

export function useDocument(id: string) {
  return useQuery({
    queryKey: queryKeys.detail(id),
    queryFn: () => documentsApi.get(id),
    // Always load a fresh copy (with the current version) when the editor opens,
    // and never refetch underneath it: the editor owns the live copy.
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useCreateDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: documentsApi.create,
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.list, exact: true }),
  });
}

export function useImportDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: documentsApi.importFile,
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.list, exact: true }),
  });
}

export function useDeleteDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: documentsApi.remove,
    onSuccess: (_data, id) => {
      qc.removeQueries({ queryKey: queryKeys.detail(id) });
      void qc.invalidateQueries({ queryKey: queryKeys.list, exact: true });
    },
  });
}
