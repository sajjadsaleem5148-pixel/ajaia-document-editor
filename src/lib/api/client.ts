"use client";

import axios, { AxiosError } from "axios";

import { getClientAuth } from "@/lib/firebase/client";

/** Axios instance for /api/*. Every request carries the caller's Firebase ID token. */
export const api = axios.create({ baseURL: "/api", timeout: 20_000 });

api.interceptors.request.use(async (config) => {
  const user = getClientAuth().currentUser;
  if (user) {
    // getIdToken() returns the cached token and refreshes it when near expiry.
    config.headers.Authorization = `Bearer ${await user.getIdToken()}`;
  }
  return config;
});

export interface ApiErrorBody {
  error: { code: string; message: string };
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Normalizes Axios failures into an ApiError with the server's message when available. */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof AxiosError) {
    const body = error.response?.data as Partial<ApiErrorBody> | undefined;
    if (error.response && body?.error) {
      return new ApiError(error.response.status, body.error.code, body.error.message);
    }
    if (error.response) {
      return new ApiError(error.response.status, "HTTP_ERROR", `Request failed (${error.response.status}).`);
    }
    return new ApiError(0, "NETWORK_ERROR", "Network error. Check your connection and try again.");
  }
  return new ApiError(0, "UNKNOWN", "Something went wrong.");
}
