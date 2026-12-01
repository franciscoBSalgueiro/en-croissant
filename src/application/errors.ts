export class CommandError extends Error {
    readonly name = "CommandError";

    constructor(readonly rawMessage: string) {
        super(rawMessage);
    }
}
