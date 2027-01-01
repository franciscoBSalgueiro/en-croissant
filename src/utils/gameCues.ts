export type Side = "white" | "black";
export type GameCue = "start" | "win" | "loss" | "draw";

export function resultCue(result: string, home: Side): GameCue | undefined {
    if (result === "1/2-1/2") return "draw";
    if (result !== "1-0" && result !== "0-1") return undefined;
    const winner = result === "1-0" ? "white" : "black";
    return winner === home ? "win" : "loss";
}

export function moveCue(san: string, side?: Side, home: Side = "white") {
    if (san.includes("#")) return "check";
    if (san.startsWith("O-O")) return "castle";
    if (/=[QRBN]/.test(san)) return "promotion";
    if (san.includes("+")) return "check";
    if (san.includes("x")) return "capture";
    return side && side !== home ? "opponent" : "self";
}
