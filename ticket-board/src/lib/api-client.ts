import { BASE_PATH } from "./config";

type Envelope<T> = { success: boolean; data: T | null; error: string | null };

export const getApi = <T>(path: string): Promise<T> => callApi<T>(path, undefined, "GET");

export async function callApi<T>(path: string, body: unknown, method = "POST"): Promise<T> {
  let envelope: Envelope<T>;
  try {
    const response = await fetch(`${BASE_PATH}/api${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    envelope = (await response.json()) as Envelope<T>;
  } catch {
    throw new Error("Could not reach the server. Check your connection and try again.");
  }
  if (!envelope.success || envelope.data === null) {
    throw new Error(envelope.error ?? "Something went wrong. Please try again.");
  }
  return envelope.data;
}
