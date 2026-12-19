import type { Chess } from "chessops";
import { match } from "ts-pattern";
import { type GameHeaders, getNodeAtPath, type TreeNode } from "./treeReducer";

function calculateProgress(
    root: TreeNode,
    clock: number | null,
    tc: TimeControlField | undefined,
) {
    if (!clock) {
        return 0;
    }
    if (tc) {
        return tc.seconds > 0 ? clock / (tc.seconds / 1000) : 0;
    }
    if (root.children.length > 0 && root.children[0].clock) {
        return clock / root.children[0].clock;
    }
    return 0;
}

export type TimeControlField = {
    seconds: number;
    increment?: number;
    moves?: number;
};

type TimeControl = TimeControlField[];

type ClockInfo = {
    progress: number;
    value: number | undefined;
};

function parseTimeControl(timeControl: string): TimeControl {
    const fields = timeControl.split(":");
    const timeControlFields: TimeControl = [];
    for (const field of fields) {
        const match = field.match(/(?:(\d+)\/)?(\d+)(?:\+(\d+))?/);
        if (!match) {
            continue;
        }
        const moves = match[1];
        const seconds = match[2];
        const increment = match[3];
        const timeControlField: TimeControlField = {
            seconds: Number.parseInt(seconds) * 1000,
        };
        if (increment) {
            timeControlField.increment = Number.parseInt(increment) * 1000;
        }
        if (moves) {
            timeControlField.moves = Number.parseInt(moves);
        }
        timeControlFields.push(timeControlField);
    }
    return timeControlFields;
}

export function getClockInfo({
    headers,
    root,
    currentClock,
    pos,
    position,
    whiteTime,
    blackTime,
}: {
    headers: GameHeaders;
    root: TreeNode;
    currentClock: number | undefined;
    pos: Chess | null;
    position: number[];
    whiteTime?: number;
    blackTime?: number;
}): {
    white: ClockInfo;
    black: ClockInfo;
} {
    const shared = headers.time_control ? parseTimeControl(headers.time_control)[0] : undefined;
    function initialControl(control?: string | null) {
        return control ? (parseTimeControl(control)[0] ?? shared) : shared;
    }
    const whiteTc = initialControl(headers.white_time_control);
    const blackTc = initialControl(headers.black_time_control);

    let { whiteSeconds, blackSeconds } = match(pos?.turn)
        .with("white", () => ({
            whiteSeconds: getNodeAtPath(root, position.slice(0, -1))?.clock,
            blackSeconds: currentClock,
        }))
        .with("black", () => ({
            whiteSeconds: currentClock,
            blackSeconds: getNodeAtPath(root, position.slice(0, -1))?.clock,
        }))
        .otherwise(() => {
            return {
                whiteSeconds: undefined,
                blackSeconds: undefined,
            };
        });
    if (position.length <= 1) {
        if (whiteTc) whiteSeconds ??= whiteTc.seconds / 1000;
        if (blackTc) blackSeconds ??= blackTc.seconds / 1000;
    }
    if (whiteTime !== undefined) {
        whiteSeconds = whiteTime / 1000;
    }
    if (blackTime !== undefined) {
        blackSeconds = blackTime / 1000;
    }

    return {
        white: {
            value: whiteSeconds,
            progress: calculateProgress(root, whiteSeconds ?? null, whiteTc),
        },
        black: {
            value: blackSeconds,
            progress: calculateProgress(root, blackSeconds ?? null, blackTc),
        },
    };
}
