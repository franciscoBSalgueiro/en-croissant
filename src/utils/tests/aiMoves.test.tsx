import { parseUci } from "chessops";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { expect, test } from "vitest";
import {
  CHESSMOVE_SCHEME,
  createMoveLinkPlugin,
  findAnyMoveInMainLine,
  findMoveInMainLine,
  findMoveTokens,
  normalizeSan,
  parseChessMoveHref,
  questionMoveFens,
} from "@/utils/aiMoves";
import { aiRehypePlugins } from "@/utils/markdown";
import { type TreeNode } from "@/utils/treeReducer";

function makeNode(
  fen: string,
  san: string | null,
  halfMoves: number,
  children: TreeNode[],
  uci?: string,
): TreeNode {
  return {
    fen,
    move: san ? (uci ? (parseUci(uci) ?? null) : null) : null,
    san,
    children,
    score: null,
    depth: null,
    halfMoves,
    shapes: [],
    annotations: [],
    comment: "",
  };
}

const FEN_START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const FEN_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const FEN_E4_E5 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
const FEN_E4_E5_NF3 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2";

// 1.e4 e5 2.Nf3
const threePly: TreeNode = makeNode(FEN_START, null, 0, [
  makeNode(
    FEN_E4,
    "e4",
    1,
    [makeNode(FEN_E4_E5, "e5", 2, [makeNode(FEN_E4_E5_NF3, "Nf3", 3, [])], "e7e5")],
    "e2e4",
  ),
]);

// Mid-game start: after 1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Ba4 Nf6 5.O-O, Black to move
const FEN_MIDGAME = "r1bqkb1r/pppp1ppp/p1n2n2/4p3/1B2P3/8/PPPP1PPP/RNBQ1RK1 b kq - 3 5";
const midgame: TreeNode = makeNode(FEN_MIDGAME, null, 9, []);

// 1.Nf3 Nf6 2.Ng1 Ng8 3.Nf3 — "Nf3" occurs twice on the mainline
const knightShuttle: TreeNode = makeNode("start", null, 0, [
  makeNode("p1", "Nf3", 1, [
    makeNode("p2", "Nf6", 2, [
      makeNode("p3", "Ng1", 3, [makeNode("p4", "Ng8", 4, [makeNode("p5", "Nf3", 5, [])])]),
    ]),
  ]),
]);

test("normalizeSan strips check/mate suffixes and normalizes castling", () => {
  expect(normalizeSan("Nf3+")).toBe("Nf3");
  expect(normalizeSan("Qh4#")).toBe("Qh4");
  expect(normalizeSan("0-0")).toBe("O-O");
  expect(normalizeSan("0-0-0")).toBe("O-O-O");
  expect(normalizeSan("dxe8=Q+")).toBe("dxe8=Q");
  expect(normalizeSan("Nb5")).toBe("Nb5");
});

test("findMoveTokens extracts numbered moves in the common formats", () => {
  const tokens = findMoveTokens("White played 5.f4, Black answered 5...Qf6, see 12. Nb5+.");
  expect(tokens).toHaveLength(3);
  expect(tokens[0]).toMatchObject({ moveNumber: 5, isBlack: false, san: "f4" });
  expect(tokens[1]).toMatchObject({ moveNumber: 5, isBlack: true, san: "Qf6" });
  expect(tokens[2]).toMatchObject({ moveNumber: 12, isBlack: false, san: "Nb5" });
  // The original text (number, dots, spacing, suffix) is preserved for display
  expect(tokens[2].end - tokens[2].index).toBe("12. Nb5+".length);
});

test("findMoveTokens handles castling and promotions", () => {
  expect(findMoveTokens("1.O-O and 1...0-0-0")).toEqual([
    { index: 0, end: 5, moveNumber: 1, isBlack: false, san: "O-O" },
    { index: 10, end: 19, moveNumber: 1, isBlack: true, san: "O-O-O" },
  ]);
  expect(findMoveTokens("8. dxe8=Q")).toHaveLength(1);
  expect(findMoveTokens("8. dxe8=Q")[0].san).toBe("dxe8=Q");
});

test("findMoveTokens ignores plain numbers, bare SAN and embedded numbers", () => {
  expect(findMoveTokens("That took 40 moves in 2.5 minutes")).toHaveLength(0);
  expect(findMoveTokens("the score was 1.0, depth 18")).toHaveLength(0);
  expect(findMoveTokens("Nf3 alone is ambiguous")).toHaveLength(0);
  expect(findMoveTokens("1/2-1/2 is a draw")).toHaveLength(0);
  expect(findMoveTokens("2024.01.01")).toHaveLength(0);
  expect(findMoveTokens("move22.Nb5")).toHaveLength(0);
  // Multi-digit numbers are read greedily
  expect(findMoveTokens("15.f4")).toEqual([
    { index: 0, end: 5, moveNumber: 15, isBlack: false, san: "f4" },
  ]);
});

test("parseChessMoveHref parses plugin links and rejects anything else", () => {
  expect(parseChessMoveHref("chessmove://5...Qf6")).toEqual({
    moveNumber: 5,
    isBlack: true,
    san: "Qf6",
  });
  expect(parseChessMoveHref("chessmove://22.Nb5")).toEqual({
    moveNumber: 22,
    isBlack: false,
    san: "Nb5",
  });
  expect(parseChessMoveHref(`${CHESSMOVE_SCHEME}1.O-O`)).toEqual({
    moveNumber: 1,
    isBlack: false,
    san: "O-O",
  });
  expect(parseChessMoveHref("https://example.com/5.f4")).toBeNull();
});

test("findMoveInMainLine matches by move number, side and SAN", () => {
  expect(findMoveInMainLine(threePly, "e4", 1, false)).toEqual([0]);
  expect(findMoveInMainLine(threePly, "e5", 1, true)).toEqual([0, 0]);
  expect(findMoveInMainLine(threePly, "Nf3", 2, false)).toEqual([0, 0, 0]);
  // Suffixes on the query are ignored
  expect(findMoveInMainLine(threePly, "Nf3+", 2, false)).toEqual([0, 0, 0]);
  // Wrong number, wrong side, or a move that was never played
  expect(findMoveInMainLine(threePly, "e5", 2, false)).toBeNull();
  expect(findMoveInMainLine(threePly, "Nf3", 1, false)).toBeNull();
  expect(findMoveInMainLine(threePly, "e4", 1, true)).toBeNull();
  expect(findMoveInMainLine(threePly, "Qh4", 2, true)).toBeNull();
});

test("findAnyMoveInMainLine is resilient to miscounted move numbers", () => {
  expect(findAnyMoveInMainLine(threePly, "e4")).toEqual([0]);
  expect(findAnyMoveInMainLine(threePly, "Nf3")).toEqual([0, 0, 0]);
  expect(findAnyMoveInMainLine(threePly, "a3")).toBeNull();
  // Ambiguous SANs are not guessed
  expect(findAnyMoveInMainLine(knightShuttle, "Nf3")).toBeNull();
  expect(findAnyMoveInMainLine(knightShuttle, "Ng1")).toEqual([0, 0, 0]);
});

// --- questionMoveFens ---

test("questionMoveFens returns the before/after FENs of referenced moves", () => {
  expect(questionMoveFens(threePly, "Why did Black play 1...e5 instead of 1.e4?")).toEqual([
    { ref: "1...e5", san: "e5", beforeFen: FEN_E4, afterFen: FEN_E4_E5, path: [0, 0] },
    { ref: "1.e4", san: "e4", beforeFen: FEN_START, afterFen: FEN_E4, path: [0] },
  ]);
});

test("questionMoveFens skips unmatched and bare-SAN references and deduplicates", () => {
  // 3.d4 was never played, "Nf3" without a number is ambiguous, the
  // duplicated 2.Nf3 is only reported once
  expect(questionMoveFens(threePly, "Was 3.d4 possible? Or Nf3, or 2.Nf3 again?")).toEqual([
    { ref: "2.Nf3", san: "Nf3", beforeFen: FEN_E4_E5, afterFen: FEN_E4_E5_NF3, path: [0, 0, 0] },
  ]);
});

test("questionMoveFens falls back to the unique SAN when the number is off", () => {
  expect(questionMoveFens(threePly, "What about 3.e4?")).toEqual([
    { ref: "3.e4", san: "e4", beforeFen: FEN_START, afterFen: FEN_E4, path: [0] },
  ]);
});

test("questionMoveFens disambiguates repeated SANs by move number", () => {
  expect(questionMoveFens(knightShuttle, "Compare 1.Nf3 with 3.Nf3.")).toEqual([
    { ref: "1.Nf3", san: "Nf3", beforeFen: "start", afterFen: "p1", path: [0] },
    { ref: "3.Nf3", san: "Nf3", beforeFen: "p4", afterFen: "p5", path: [0, 0, 0, 0, 0] },
  ]);
});

test("questionMoveFens finds nothing in a question without move references", () => {
  expect(questionMoveFens(threePly, "Who won and why?")).toEqual([]);
});

// --- the remark plugin ---

type TestNode = { type: string; value?: string; url?: string; children?: TestNode[] };

function para(...children: TestNode[]): TestNode {
  return { type: "root", children: [{ type: "paragraph", children }] };
}

function linkUrls(tree: TestNode): string[] {
  const urls: string[] = [];
  const walk = (node: TestNode) => {
    if (node.type === "link") urls.push(node.url!);
    for (const child of node.children ?? []) walk(child);
  };
  walk(tree);
  return urls;
}

test("createMoveLinkPlugin links validated moves and leaves the rest plain", () => {
  const tree = para({
    type: "text",
    value: "White played 1.e4, Black replied 1...e5, and 2.Nf3 developed a piece.",
  });
  createMoveLinkPlugin(threePly)()(tree);
  expect(linkUrls(tree)).toEqual(["chessmove://1.e4", "chessmove://1...e5", "chessmove://2.Nf3"]);

  const paragraph = tree.children![0];
  // Surrounding text and the display of the moves are preserved
  expect(paragraph.children![0]).toEqual({ type: "text", value: "White played " });
  expect(paragraph.children![1]).toMatchObject({
    type: "link",
    url: "chessmove://1.e4",
    children: [{ type: "text", value: "1.e4" }],
  });
  expect(paragraph.children![paragraph.children!.length - 1]).toEqual({
    type: "text",
    value: " developed a piece.",
  });
});

test("createMoveLinkPlugin does not link moves that are illegal at that number", () => {
  // 3.d4 is beyond the end of the 3-ply game
  let tree = para({ type: "text", value: "Perhaps 3.d4 next." });
  createMoveLinkPlugin(threePly)()(tree);
  expect(linkUrls(tree)).toEqual([]);

  // 2...exf4 is illegal (f4 is empty), 1...Qh4 is blocked by the e7 pawn
  tree = para({ type: "text", value: "2...exf4 or maybe 1...Qh4." });
  createMoveLinkPlugin(threePly)()(tree);
  expect(linkUrls(tree)).toEqual([]);
});

test("createMoveLinkPlugin works for games started from a mid-game FEN", () => {
  // The PGN numbering seen by the AI starts at move 5 for Black
  const tree = para({ type: "text", value: "Black should answer 5...Ne7, not 5.e4." });
  createMoveLinkPlugin(midgame)()(tree);
  expect(linkUrls(tree)).toEqual(["chessmove://5...Ne7"]);
});

test("createMoveLinkPlugin links bold moves but not code or existing links", () => {
  const tree = para(
    { type: "strong", children: [{ type: "text", value: "2.Nf3" }] },
    { type: "inlineCode", value: "1.e4" },
    { type: "link", url: "https://example.com", children: [{ type: "text", value: "1...e5" }] },
  );
  createMoveLinkPlugin(threePly)()(tree);
  expect(linkUrls(tree)).toEqual(["chessmove://2.Nf3", "https://example.com"]);
});

test("chessmove links survive the full markdown pipeline", () => {
  // Regression guard: both the sanitizer (unknown protocol) and react-markdown's
  // default URL transform strip chessmove://, so AiMarkdown must allow both.
  const html = renderToStaticMarkup(
    <Markdown
      remarkPlugins={[remarkGfm, createMoveLinkPlugin(threePly)]}
      rehypePlugins={aiRehypePlugins}
      urlTransform={(url) => (url.startsWith(CHESSMOVE_SCHEME) ? url : defaultUrlTransform(url))}
      components={{
        a: ({ node: _node, href, children, ...props }) =>
          href?.startsWith(CHESSMOVE_SCHEME) ? (
            <a data-move href={href}>
              {children}
            </a>
          ) : (
            <a {...props} href={href}>
              {children}
            </a>
          ),
      }}
    >
      {`White played **1.e4**, Black replied 1...e5, see <https://example.com>.`}
    </Markdown>,
  );
  expect(html).toContain('href="chessmove://1.e4">1.e4</a>');
  expect(html).toContain('href="chessmove://1...e5">1...e5</a>');
  // Ordinary links are still rendered as anchors with their text
  expect(html).toContain('href="https://example.com">https://example.com</a>');
  expect(html).not.toContain("javascript:");
});
