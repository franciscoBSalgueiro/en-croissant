import { error } from "@tauri-apps/plugin-log";
import { feedback } from "@/application/feedback/feedback";
import { mantineFeedback } from "@/adapters/feedback/mantineFeedback";

type Result<T, E> = { status: "ok"; data: T } | { status: "error"; error: E };

export function unwrap<T>(result: Result<T, string>): T {
  if (result.status === "ok") {
    return result.data;
  }
  error(result.error);
  mantineFeedback.show(null, feedback.genericError(result.error));
  throw new Error(result.error);
}
