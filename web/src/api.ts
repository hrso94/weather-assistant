import type { Location, Profile, RecommendationResponse } from "./types";

/** An error with a message that can be shown to the user as is. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.", "NETWORK_ERROR");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    // The backend always sends { error: { code, message } }; anything else means it is not reachable.
    const message = body?.error?.message ?? "The server is not responding. Is the backend running?";
    throw new ApiError(message, body?.error?.code ?? "UNKNOWN");
  }
  return body as T;
}

export function geocode(city: string) {
  return request<{ locations: Location[] }>(`/api/geocode?city=${encodeURIComponent(city)}`);
}

export function getRecommendations(location: Location, date: string, profile: Profile) {
  return request<RecommendationResponse>("/api/recommendations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ location, date, profile }),
  });
}
