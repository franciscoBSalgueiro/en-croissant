import { error } from "@tauri-apps/plugin-log";
import { feedback } from "@/application/feedback/feedback";
import { mantineFeedback } from "@/adapters/feedback/mantineFeedback";

type Result<T, E> = { status: "ok"; data: T } | { status: "error"; error: E };

export function reportCommandError(rawMessage: string): void {
  error(rawMessage);
  mantineFeedback.show(null, feedback.genericError(rawMessage));
}

export function unwrap<T>(result: Result<T, string>): T {
  if (result.status === "ok") {
    return result.data;
  }
  reportCommandError(result.error);
  throw new Error(result.error);
}
