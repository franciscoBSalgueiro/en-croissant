import type { PgnToken } from "@/domain/pgn";

export interface PgnLexer {
    lex(pgn: string): Promise<PgnToken[]>;
}
