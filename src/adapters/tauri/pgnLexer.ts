import { commands, type Token } from "@/bindings";
import type { PgnLexer } from "@/application/pgn/types";
import type { PgnToken } from "@/domain/pgn";
import { commandData } from "./commandResult";

function toDomainToken(token: Token): PgnToken {
    switch (token.type) {
        case "ParenOpen":
            return { type: "ParenOpen" };
        case "ParenClose":
            return { type: "ParenClose" };
        case "Comment":
        case "San":
        case "Nag":
        case "Outcome":
            return { type: token.type, value: token.value };
        case "Header":
            return { type: "Header", value: { tag: token.value.tag, value: token.value.value } };
    }
}

export function createTauriPgnLexer(lexPgn: typeof commands.lexPgn = commands.lexPgn): PgnLexer {
    return {
        async lex(pgn) {
            return commandData(await lexPgn(pgn)).map(toDomainToken);
        },
    };
}

export const tauriPgnLexer = createTauriPgnLexer();
