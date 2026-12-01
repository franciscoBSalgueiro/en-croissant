import { CommandError } from "@/application/errors";

export type CommandResult<T> = { status: "ok"; data: T } | { status: "error"; error: string };

export function commandData<T>(result: CommandResult<T>): T {
    if (result.status === "error") throw new CommandError(result.error);
    return result.data;
}
