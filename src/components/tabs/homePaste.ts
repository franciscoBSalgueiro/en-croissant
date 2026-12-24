import { parseFen } from "chessops/fen";
import { parsePgn } from "chessops/pgn";
import { parseGameUrl } from "@/utils/gameUrl";

export function getHomePaste(event: ClipboardEvent) {
    if (
        event.defaultPrevented ||
        document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]') ||
        (event.target instanceof Element &&
            event.target.closest('input, textarea, select, [contenteditable], [role="textbox"]'))
    ) {
        return;
    }

    const image = Array.from(event.clipboardData?.files ?? []).find((file) =>
        file.type.startsWith("image/"),
    );
    if (image) return { type: "Image", image } as const;

    const clipboard = event.clipboardData?.getData("text/plain").trim();
    if (!clipboard) return;
    const text = clipboard.match(/^\[(https?:\/\/\S+)\]\(\1\)$/i)?.[1] ?? clipboard;

    if (parseGameUrl(text)?.isGame) return { type: "Link", text } as const;
    if (text.includes("/") && parseFen(text).isOk) return { type: "FEN", text } as const;

    // The PGN parser also accepts prose containing isolated chess moves.
    if (!/^(?:\[|[{;]|\d+\.|(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]|O-O)\b)/.test(text)) return;
    const [game] = parsePgn(text, () => new Map());
    if (game && (game.headers.size || game.moves.children.length)) {
        return { type: "PGN", text } as const;
    }
}
