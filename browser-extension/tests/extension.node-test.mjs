import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { JSDOM } from "jsdom";

const core = await readFile(new URL("../src/core.js", import.meta.url), "utf8");
const content = await readFile(new URL("../src/content.js", import.meta.url), "utf8");
const dom = new JSDOM("", { runScripts: "outside-only" });
dom.window.eval(core);
const { canonicalGameUrl, deepLink } = dom.window.EnCroissantExtension;
const chess = "https://www.chess.com/game/live/123456789";
const lichess = "https://lichess.org/Ab12Cd34";

for (const input of [
  chess,
  "https://chess.com/analysis/game/live/123456789?tab=review#42",
  "https://www.chess.com/live/game/123456789",
  "https://www.chess.com/play/online/game/123456789",
  "https://www.chess.com/play/online?gameId=123456789",
  "https://www.chess.com/analysis?gameId=123456789",
])
  test(`canonical Chess.com URL: ${input}`, () => assert.equal(canonicalGameUrl(input), chess));

for (const input of [
  lichess,
  `${lichess}/black#42`,
  `${lichess}SeCr/white?foo=bar`,
  "https://lichess.org/game/Ab12Cd34",
  "https://lichess.org/game/Ab12Cd34/black#42",
  "https://lichess.org/game/Ab12Cd34SeCr/white?foo=bar",
  "https://lichess.org/game/Ab12Cd34/white/analysis",
]) {
  test(`canonical Lichess URL: ${input}`, () => assert.equal(canonicalGameUrl(input), lichess));
}

for (const input of [
  "http://lichess.org/Ab12Cd34",
  "https://lichess.org.evil.test/Ab12Cd34",
  "https://www.chess.com.evil.test/game/live/123",
  "https://evil.test/?url=" + chess,
  "https://user:password@lichess.org/Ab12Cd34",
  "https://lichess.org:444/Ab12Cd34",
  "javascript:alert(1)",
  "encroissant://import?url=x",
  "not a URL",
  "https://lichess.org/analysis",
  "https://lichess.org/training",
  "https://lichess.org/study/Ab12Cd34",
  "https://lichess.org/analysis/standard/Ab12Cd34",
  "https://www.chess.com/game/live/0",
  "https://www.chess.com/game/live/123/garbage",
  "https://www.chess.com/member/test?gameId=123",
  "https://www.chess.com/analysis?gameId=1&gameId=2",
  "https://lichess.org/Ab12Cd34/evil",
  "https://lichess.org/Ab12%2f34",
  "https://lichess.org/game/export/Ab12Cd34",
  "https://lichess.org/game/Ab12Cd34/note",
  "https://lichess.org/game/Ab12Cd34/evil",
])
  test(`reject unsupported URL: ${input}`, () => assert.equal(canonicalGameUrl(input), null));

test("daily games retain their type", () => {
  assert.equal(
    canonicalGameUrl("https://www.chess.com/analysis/game/daily/456"),
    "https://www.chess.com/game/daily/456",
  );
  assert.equal(
    canonicalGameUrl("https://www.chess.com/play/daily?gameId=456"),
    "https://www.chess.com/game/daily/456",
  );
});

test("deep link round-trips through the desktop contract without player secrets", () => {
  const link = new URL(deepLink(`${lichess}SeCr/black?token=secret#4`));
  assert.equal(link.protocol, "encroissant:");
  assert.equal(link.host, "import");
  assert.equal(link.searchParams.get("url"), lichess);
  assert.equal(deepLink("https://evil.test/game/live/1"), null);
});

const chessAnalysis =
  '<main class="analysis-layout-main"><aside class="board-layout-sidebar"><div class="analysis-controls-component"></div></aside></main>';
const chessLive =
  '<main id="board-layout-main"></main><aside class="board-layout-sidebar"><div class="game-controls-component"></div></aside>';
const lichessRound =
  '<main class="round__app"><div class="moves"></div><div class="rcontrols"></div></main>';
const lichessRoundEnd =
  '<main class="round__app"><div class="moves"><div class="result-wrap"><p class="result">1-0</p></div></div><div class="rcontrols"></div></main>';
const lichessAnalysis =
  '<main class="analyse"><div class="analyse__tools"><div class="result">½-½</div></div><div class="analyse__underboard"></div></main>';
const chessGameOver = `<main id="board-layout-main">
  <div class="game-over-modal-shell-container">
    <div class="game-over-modal-shell-content">
      <div class="game-over-modal-header-component">Game over</div>
      <div class="game-over-stats-component">1-0</div>
      <div class="game-over-modal-shell-buttons">
        <a class="cc-button-component cc-button-primary cc-bg-primary cc-button-x-large" href="/analysis/game/live/189040724834">Game Review</a>
        <div class="game-over-secondary-actions-row-component">
          <button class="cc-button-component cc-button-secondary cc-bg-secondary cc-button-large">Rematch</button>
          <button class="cc-button-component cc-button-secondary cc-bg-secondary cc-button-large">New game</button>
        </div>
      </div>
    </div>
  </div>
</main>`;
const chessSidebar = `<aside class="board-layout-sidebar">
  <div class="live-game-tab">
    <div class="game-review-emphasis-component">
      <div class="game-review-emphasis-content">
        <a class="cc-button-component cc-button-primary cc-bg-primary cc-button-x-large" href="/analysis/game/live/189040724834?tab=review">Game Review</a>
        <div class="new-game-buttons">
          <button class="cc-button-component cc-button-secondary cc-bg-secondary cc-button-large">New game</button>
          <button class="cc-button-component cc-button-secondary cc-bg-secondary cc-button-large">Rematch</button>
        </div>
      </div>
    </div>
  </div>
</aside>`;
const chessGameOverSidebar = `<main id="board-layout-main"></main>${chessSidebar}`;
const chessSidebarWrapped = `<main id="board-layout-main"></main>
<aside class="board-layout-sidebar">
  <div class="live-game-tab">
    <div class="game-review-emphasis-component">
      <div class="game-review-emphasis-content">
        <div class="game-review-button-wrapper">
          <a class="cc-button-component cc-button-primary cc-bg-primary cc-button-x-large" href="/analysis/game/live/189040724834?tab=review">Game Review</a>
        </div>
        <div class="new-game-buttons">
          <button class="cc-button-component cc-button-secondary cc-bg-secondary cc-button-large">New game</button>
          <button class="cc-button-component cc-button-secondary cc-bg-secondary cc-button-large">Rematch</button>
        </div>
      </div>
    </div>
  </div>
</aside>`;
const chessAnalysisNative =
  '<main class="analysis-layout-main"><aside class="board-layout-sidebar"><div class="analysis-controls-component"><button class="cc-button-component_b359d5b cc-button-secondary_b359d5b cc-button-large_b359d5b">Analyze</button></div></aside></main>';

function setup(t, url, html) {
  const instance = new JSDOM(html, { url, runScripts: "outside-only", pretendToBeVisual: true });
  t.after(() => instance.window.close());
  instance.window.eval(core);
  return instance.window;
}
const getButton = (window) => window.document.querySelector('[data-en-croissant="analyze"]');
const settle = () => new Promise((resolve) => setTimeout(resolve, 160));

test("a direct Chess.com game route alone does not prove completion", async (t) => {
  const window = setup(
    t,
    chess,
    chessLive + '<div class="game-result">Unrelated archive result</div>',
  );
  window.eval(content);
  assert.equal(getButton(window), null);
  window.document.querySelector(".game-controls-component").innerHTML =
    '<div class="game-result">1-0</div>';
  await settle();
  assert.ok(getButton(window));
});

test("historical Chess.com page gets one accessible native-style link", (t) => {
  const window = setup(t, chess.replace("/game/", "/analysis/game/"), chessAnalysis);
  window.eval(content);
  const button = getButton(window);
  assert.equal(button.textContent, "Analyze in En Croissant");
  assert.equal(button.getAttribute("aria-label"), button.textContent);
  assert.equal(new URL(button.href).searchParams.get("url"), chess);
  assert.ok(button.classList.contains("cc-button-component"));
  assert.ok(button.closest(".analysis-controls-component"));
  window.eval(content);
  assert.equal(window.document.querySelectorAll(".ec-analyze").length, 1);
});

test("live Chess.com game stays hidden until completion, then disappears on rematch", async (t) => {
  const window = setup(t, chess.replace("/game/live/", "/play/online/game/"), chessLive);
  window.eval(content);
  assert.equal(getButton(window), null);
  const complete = window.document.createElement("div");
  complete.className = "game-over-modal-content";
  window.document.querySelector("aside").append(complete);
  await settle();
  assert.ok(getButton(window));
  complete.remove();
  window.history.pushState({}, "", "/play/online/game/987");
  await settle();
  assert.equal(getButton(window), null);
});

test("generic live route resolves only an unambiguous completed-game link", (t) => {
  const window = setup(t, "https://www.chess.com/play/online", chessLive);
  const { getContext } = window.EnCroissantExtension;
  window.document.querySelector("aside").innerHTML =
    '<div class="game-over-modal-content"><a href="/analysis/game/live/123456789">Review</a></div>';
  assert.equal(getContext(window.document, window.location.href).gameUrl, chess);
  window.document
    .querySelector(".game-over-modal-content")
    .insertAdjacentHTML("beforeend", '<a href="/game/live/987">Other game</a>');
  assert.equal(getContext(window.document, window.location.href), null);
});

test("unrelated archive links and hidden completion dialogs cannot enable import", (t) => {
  const window = setup(
    t,
    "https://www.chess.com/play/online",
    chessLive +
      `<a href="${chess}">Archive</a><div class="game-over-modal-content" hidden><a href="${chess}">Review</a></div>`,
  );
  window.eval(content);
  assert.equal(getButton(window), null);
});

test("completed Lichess round on the /game/ route gets the button", (t) => {
  const window = setup(t, "https://lichess.org/game/Ab12Cd34/black", lichessRoundEnd);
  window.eval(content);
  const button = getButton(window);
  assert.ok(button);
  assert.equal(new URL(button.href).searchParams.get("url"), lichess);
  assert.ok(button.closest(".rcontrols"));
});

test("completed Lichess analysis uses native button classes and public game ID", (t) => {
  const window = setup(t, `${lichess}SeCr/black`, lichessAnalysis);
  window.eval(content);
  const button = getButton(window);
  assert.ok(button.classList.contains("button-metal"));
  assert.equal(new URL(button.href).searchParams.get("url"), lichess);
  assert.ok(button.closest(".analyse__underboard"));
});

test("Lichess round button appears on terminal result text updates", async (t) => {
  const window = setup(t, lichess, lichessRound);
  window.eval(content);
  assert.equal(getButton(window), null);
  const result = window.document.createElement("div");
  result.className = "result";
  result.textContent = "*";
  window.document.querySelector(".moves").append(result);
  await settle();
  assert.equal(getButton(window), null);
  result.firstChild.data = "1-0";
  await settle();
  assert.ok(getButton(window));
});

test("ongoing Lichess analysis, studies, puzzles, and tools do not get a button", (t) => {
  for (const [path, html] of [
    ["/Ab12Cd34", lichessAnalysis.replace("½-½", "*")],
    ["/game/Ab12Cd34", lichessAnalysis.replace("½-½", "*")],
    ["/study/Ab12Cd34", lichessAnalysis],
    ["/analysis", lichessAnalysis],
    ["/training/Ab12Cd34", lichessAnalysis],
  ]) {
    const window = setup(t, `https://lichess.org${path}`, html);
    window.eval(content);
    assert.equal(getButton(window), null, path);
  }
});

test("replaces a removed host control without duplicating the button", async (t) => {
  const window = setup(t, chess, chessAnalysis);
  window.eval(content);
  const old = getButton(window);
  window.document.querySelector(".analysis-controls-component").outerHTML =
    '<div class="analysis-controls-component"></div>';
  await settle();
  assert.equal(getButton(window), old);
  assert.equal(window.document.querySelectorAll(".ec-analyze").length, 1);
});

test("URL-only pushState updates links and removes unsupported destinations", async (t) => {
  const window = setup(t, chess, chessAnalysis);
  window.eval(content);
  window.history.pushState({}, "", "/game/daily/987");
  await new Promise((resolve) => setTimeout(resolve, 1200));
  assert.equal(
    new URL(getButton(window).href).searchParams.get("url"),
    "https://www.chess.com/game/daily/987",
  );
  window.history.replaceState({}, "", "/member/test");
  window.dispatchEvent(new window.PopStateEvent("popstate"));
  await settle();
  assert.equal(getButton(window), null);
});

test("stale and synthetic activation is prevented synchronously", (t) => {
  const window = setup(t, chess, chessAnalysis);
  window.eval(content);
  const button = getButton(window);
  const synthetic = new window.MouseEvent("click", { bubbles: true, cancelable: true });
  button.dispatchEvent(synthetic);
  assert.equal(synthetic.defaultPrevented, true);
  window.history.pushState({}, "", "/member/test");
  const stale = new window.MouseEvent("click", { bubbles: true, cancelable: true });
  button.dispatchEvent(stale);
  assert.equal(stale.defaultPrevented, true);
  assert.equal(getButton(window), null);
});

test("bfcache pagehide tears down and pageshow restores the controller", (t) => {
  const window = setup(t, chess, chessAnalysis);
  window.eval(content);
  window.dispatchEvent(new window.PageTransitionEvent("pagehide", { persisted: true }));
  assert.equal(getButton(window), null);
  window.dispatchEvent(new window.PageTransitionEvent("pageshow", { persisted: true }));
  assert.ok(getButton(window));
  window.dispatchEvent(new window.PageTransitionEvent("pageshow", { persisted: true }));
  assert.equal(window.document.querySelectorAll(".ec-analyze").length, 1);
});

test("Chess.com game-over modal appends the link inside the button column", (t) => {
  const window = setup(t, "https://www.chess.com/play/online", chessGameOver);
  window.eval(content);
  const button = getButton(window);
  const container = window.document.querySelector(".game-over-modal-shell-buttons");
  assert.ok(button);
  assert.equal(button.parentElement, container);
  assert.equal(container.lastElementChild, button);
  assert.ok(
    button.previousElementSibling?.classList.contains("game-over-secondary-actions-row-component"),
  );
  assert.equal(
    button.getAttribute("href"),
    "encroissant://import?url=https%3A%2F%2Fwww.chess.com%2Fgame%2Flive%2F189040724834",
  );
});

test("Chess.com game-over modal clones the native secondary classes", (t) => {
  const window = setup(t, "https://www.chess.com/play/online", chessGameOver);
  window.eval(content);
  const button = getButton(window);
  for (const name of [
    "ec-analyze--native",
    "cc-button-component",
    "cc-button-secondary",
    "cc-bg-secondary",
    "cc-button-large",
  ])
    assert.ok(button.classList.contains(name), name);
  assert.equal(button.classList.contains("cc-button-primary"), false);
  assert.equal(button.classList.contains("cc-bg-primary"), false);
});

test("Chess.com sidebar gets its own link between Game Review and New game", (t) => {
  const window = setup(t, "https://www.chess.com/play/online", chessGameOverSidebar);
  window.eval(content);
  const button = getButton(window);
  const container = window.document.querySelector(".game-review-emphasis-content");
  assert.ok(button);
  assert.equal(button.parentElement, container);
  assert.ok(button.previousElementSibling?.classList.contains("cc-button-primary"));
  assert.equal(button.nextElementSibling?.className, "new-game-buttons");
  assert.ok(button.classList.contains("cc-button-secondary"));
  assert.ok(button.classList.contains("cc-bg-secondary"));
  assert.equal(button.hasAttribute("style"), false);
  assert.equal(
    button.getAttribute("href"),
    "encroissant://import?url=https%3A%2F%2Fwww.chess.com%2Fgame%2Flive%2F189040724834",
  );
});

test("Chess.com sidebar link matches the Game Review button insets", (t) => {
  const window = setup(t, "https://www.chess.com/play/online", chessGameOverSidebar);
  const container = window.document.querySelector(".game-review-emphasis-content");
  const primary = window.document.querySelector(".game-review-emphasis-content .cc-button-primary");
  const box = (left, top, width, height) => () => ({
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    x: left,
    y: top,
    toJSON() {
      return this;
    },
  });
  container.getBoundingClientRect = box(0, 0, 480, 320);
  primary.getBoundingClientRect = box(8, 120, 464, 56);
  window.eval(content);
  const button = getButton(window);
  assert.equal(button.style.getPropertyValue("--ec-inset-left"), "8px");
  assert.equal(button.style.getPropertyValue("--ec-inset-right"), "8px");
  assert.equal(button.style.getPropertyValue("--ec-height"), "");
});

test("Chess.com sidebar width accounts for a wrapped Game Review button", (t) => {
  const window = setup(t, "https://www.chess.com/play/online", chessSidebarWrapped);
  const container = window.document.querySelector(".game-review-emphasis-content");
  const wrapper = window.document.querySelector(".game-review-button-wrapper");
  const primary = wrapper.querySelector(".cc-button-primary");
  const box = (left, top, width, height) => () => ({
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    x: left,
    y: top,
    toJSON() {
      return this;
    },
  });
  container.getBoundingClientRect = box(0, 0, 480, 320);
  wrapper.getBoundingClientRect = box(10, 120, 460, 56);
  primary.getBoundingClientRect = box(10, 120, 460, 56);
  window.eval(content);
  const button = getButton(window);
  assert.equal(button.parentElement, container);
  assert.ok(button.previousElementSibling?.classList.contains("game-review-button-wrapper"));
  assert.equal(button.style.getPropertyValue("--ec-inset-left"), "10px");
  assert.equal(button.style.getPropertyValue("--ec-inset-right"), "10px");
});

test("Chess.com sidebar balances the gaps around the link", async (t) => {
  const window = setup(t, "https://www.chess.com/play/online", chessGameOverSidebar);
  window.eval(content);
  const container = window.document.querySelector(".game-review-emphasis-content");
  const primary = window.document.querySelector(".game-review-emphasis-content .cc-button-primary");
  const next = window.document.querySelector(".game-review-emphasis-content .new-game-buttons");
  const nextButton = next.querySelector("button");
  const button = getButton(window);
  const box = (left, top, width, height) => () => ({
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    x: left,
    y: top,
    toJSON() {
      return this;
    },
  });
  container.getBoundingClientRect = box(0, 0, 480, 400);
  primary.getBoundingClientRect = box(8, 120, 464, 56); // bottom 176
  next.getBoundingClientRect = box(8, 244, 464, 48); // padded wrapper top 244
  nextButton.getBoundingClientRect = box(8, 252, 464, 36); // visible control top 252
  button.getBoundingClientRect = box(8, 188, 464, 36); // 12 above, 28 below
  window.dispatchEvent(new window.Event("visibilitychange"));
  await settle();
  assert.equal(button.style.marginTop, "16px");
});

test("Chess.com modal and sidebar both keep one link while visible", (t) => {
  const window = setup(
    t,
    "https://www.chess.com/play/online",
    chessGameOver.replace("</main>", `</main>${chessSidebar}`),
  );
  window.eval(content);
  const modal = window.document.querySelector(".game-over-modal-shell-buttons");
  const sidebar = window.document.querySelector(".game-review-emphasis-content");
  assert.equal(modal.querySelectorAll('[data-en-croissant="analyze"]').length, 1);
  assert.equal(sidebar.querySelectorAll('[data-en-croissant="analyze"]').length, 1);
  assert.equal(window.document.querySelectorAll(".ec-analyze").length, 2);
  window.eval(content);
  assert.equal(window.document.querySelectorAll(".ec-analyze").length, 2);
});

test("Chess.com game-over link matches the secondary row insets and height", (t) => {
  const window = setup(t, "https://www.chess.com/play/online", chessGameOver);
  const container = window.document.querySelector(".game-over-modal-shell-buttons");
  const row = window.document.querySelector(".game-over-secondary-actions-row-component");
  const box = (left, top, width, height) => () => ({
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    x: left,
    y: top,
    toJSON() {
      return this;
    },
  });
  container.getBoundingClientRect = box(0, 0, 480, 200);
  row.getBoundingClientRect = box(24, 120, 432, 56);
  window.eval(content);
  const button = getButton(window);
  assert.equal(button.style.getPropertyValue("--ec-inset-left"), "24px");
  assert.equal(button.style.getPropertyValue("--ec-inset-right"), "24px");
  assert.equal(button.style.getPropertyValue("--ec-height"), "56px");
});

test("Chess.com analysis panels keep the scoped classes instead of native ones", (t) => {
  const window = setup(t, chess.replace("/game/", "/analysis/game/"), chessAnalysisNative);
  window.eval(content);
  const button = getButton(window);
  assert.ok(button);
  assert.equal(button.classList.contains("ec-analyze--native"), false);
  assert.ok(button.classList.contains("cc-button-secondary"));
  assert.equal(button.hasAttribute("style"), false);
});

test("content styles embed the app icon as a data URL", async () => {
  const css = await readFile(new URL("../src/content.css", import.meta.url), "utf8");
  assert.match(css, /a\.ec-analyze\[data-en-croissant="analyze"\]::before/);
  assert.ok(css.includes("data:image/png;base64,"));
});

test("manifest limits site access and uses no privileged APIs or remote code", async () => {
  const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.permissions, undefined);
  assert.equal(manifest.background, undefined);
  assert.deepEqual(manifest.content_scripts[0].matches, [
    "https://www.chess.com/*",
    "https://chess.com/*",
    "https://lichess.org/*",
  ]);
  for (const path of [
    ...manifest.content_scripts[0].js,
    ...manifest.content_scripts[0].css,
    ...Object.values(manifest.icons),
  ]) {
    assert.ok((await readFile(new URL(`../${path}`, import.meta.url))).length > 0, path);
  }
});
