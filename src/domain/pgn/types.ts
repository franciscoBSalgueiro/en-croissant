export type PgnToken =
    | { type: "ParenOpen" }
    | { type: "ParenClose" }
    | { type: "Comment"; value: string }
    | { type: "San"; value: string }
    | { type: "Header"; value: { tag: string; value: string } }
    | { type: "Nag"; value: string }
    | { type: "Outcome"; value: string };
