export const grades = {
    brilliant: { name: "Brilliant", icon: "!!", color: "#087f83" },
    great: { name: "Great", icon: "!", color: "#2464b2" },
    best: { name: "Best", icon: "★", color: "#427825" },
    interesting: { name: "Interesting", icon: "!?", color: "#6551ac" },
    inaccuracy: { name: "Inaccuracy", icon: "?!", color: "#946007" },
    mistake: { name: "Mistake", icon: "?", color: "#bc4b0a" },
    blunder: { name: "Blunder", icon: "??", color: "#bf3036" },
};
export type Grade = keyof typeof grades;

export function reviewGrade(
    mark: string | undefined,
    san?: string | null,
    best?: string,
): Grade | undefined {
    switch (mark) {
        case "!!":
            return "brilliant";
        case "!":
            return "great";
        case "!?":
            return "interesting";
        case "?!":
            return "inaccuracy";
        case "?":
            return "mistake";
        case "??":
            return "blunder";
        default:
            return san && san === best ? "best" : undefined;
    }
}

// Only signal a downward crossing. Increments and duplicate clock updates are silent.
export function clockSignal(previous: number | null, now: number | null) {
    if (previous == null || now == null || now <= 0 || now >= previous) return;
    const left = Math.ceil(now / 1000);
    if (Math.ceil(previous / 1000) === left) return;
    if (left <= 3) return "tick";
    if (left <= 10 && previous > 10000) return "warning";
}
