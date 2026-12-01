import { feedback as feedbackMessages, type FeedbackPort } from "@/application/feedback/feedback";
import type {
    AccountLogPort,
    AccountDownloadFilePort,
    AccountProgressPort,
    ChessComDownloadPort,
    LichessDownloadPort,
} from "./ports";

export async function downloadChessComGames(
    username: string,
    timestamp: number | null,
    ports: {
        provider: ChessComDownloadPort;
        files: AccountDownloadFilePort;
        progress: AccountProgressPort;
        feedback: FeedbackPort;
        log: AccountLogPort;
    },
): Promise<void> {
    const timestampDate = new Date(timestamp ?? 0);
    const approximateDate = new Date(timestampDate.getFullYear(), timestampDate.getMonth(), 1);
    const archives = await ports.provider.getArchives(username);
    const file = await ports.files.pathFor(`${username}_chesscom.pgn`);
    ports.log.info(`Found ${archives.length} archives for ${username}`);
    ports.files.clear(file);

    const filteredArchives = archives.filter((archive) => {
        const [year, month] = archive.split("/").slice(-2);
        const archiveDate = new Date(Number.parseInt(year), Number.parseInt(month) - 1);
        return archiveDate >= approximateDate;
    });

    for (const archive of filteredArchives) {
        ports.log.info(`Fetching games for ${username} from ${archive}`);
        const result = await ports.provider.getGames(archive);
        if (result.kind === "invalid_response") {
            ports.log.error(`Failed to fetch Chess.com games: ${result.status} ${result.url}`);
            ports.feedback.fail(null, feedbackMessages.chessComGamesNotFound(username, archive));
            return;
        }

        ports.files.append(file, result.games.map((game) => game.pgn).join("\n"));
        ports.progress.emit(
            `chesscom_${username}`,
            (filteredArchives.indexOf(archive) / filteredArchives.length) * 100,
        );
    }
    ports.progress.emit(`chesscom_${username}`, 100);
}

export async function downloadLichessGames(
    username: string,
    timestamp: number | null,
    games: number,
    token: string | undefined,
    port: LichessDownloadPort,
): Promise<void> {
    let url = `https://lichess.org/api/games/user/${username}?perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence&rated=true&sort=dateAsc`;
    if (timestamp) url += `&since=${timestamp}`;

    await port.download({
        username,
        url,
        token,
        totalSize: games > 0 ? games * 900 : null,
    });
}
