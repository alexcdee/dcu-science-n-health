import { after } from "next/server";

/** Runs after the response is sent. A failure is logged and never reaches the user. */
export function background(task: () => Promise<unknown>): void {
  after(async () => {
    try {
      await task();
    } catch (error) {
      console.error("Background task failed:", (error as Error).message);
    }
  });
}
