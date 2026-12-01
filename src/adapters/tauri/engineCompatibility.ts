import { commands } from "@/bindings";

export function isBmi2Compatible(): Promise<boolean> {
    return commands.isBmi2Compatible();
}
