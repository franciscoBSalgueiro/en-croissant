/* Shared by both browsers; runs in the content script's isolated world. */
(() => {
  "use strict";

  const CHESS_HOSTS = new Set(["chess.com", "www.chess.com"]);
  const RESERVED = new Set([
    "analysis",
    "training",
    "practice",
    "insights",
    "features",
    "password",
    "streamer",
    "timeline",
    "patron",
    "signup",
    "account",
    "security",
  ]);

  function parseUrl(value, base) {
    try {
      const url = new URL(value, base);
      if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
      return url;
    } catch {
      return null;
    }
  }

  // Return only URLs understood by src/utils/import.ts. Never forward query
  // strings, fragments, Lichess player secrets, or arbitrary page-provided URLs.
  function canonicalGameUrl(value, base) {
    const url = parseUrl(value, base);
    if (!url) return null;
    if (CHESS_HOSTS.has(url.hostname)) {
      const path = url.pathname.replace(/\/$/, "");
      const match =
        path.match(/^\/(?:analysis\/)?game\/(live|daily)\/([1-9]\d*)(?:\/analysis)?$/) ||
        path.match(/^\/(live|daily)\/game\/([1-9]\d*)$/) ||
        path.match(/^\/play\/(online|daily)\/game\/([1-9]\d*)$/);
      if (match) {
        const type = match[1] === "online" ? "live" : match[1];
        return `https://www.chess.com/game/${type}/${match[2]}`;
      }
      if (/^\/(?:analysis(?:\/game)?|play\/(?:online|daily)|live)\/?$/.test(path)) {
        const ids = url.searchParams.getAll("gameId");
        if (ids.length === 1 && /^[1-9]\d*$/.test(ids[0])) {
          const type =
            path.includes("daily") || url.searchParams.get("gameType") === "daily"
              ? "daily"
              : "live";
          return `https://www.chess.com/game/${type}/${ids[0]}`;
        }
      }
    } else if (url.hostname === "lichess.org") {
      // Lichess moved game pages from /<id> to /game/<id>. Keep accepting the
      // legacy path and the full 12-character player id.
      const match =
        url.pathname.match(
          /^\/([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:white|black))?\/?$/,
        ) ||
        url.pathname.match(
          /^\/game\/([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:white|black))?(?:\/analysis)?\/?$/,
        );
      if (match && !RESERVED.has(match[1])) return `https://lichess.org/${match[1]}`;
    }
    return null;
  }

  function deepLink(value) {
    const canonical = canonicalGameUrl(value);
    return canonical ? `encroissant://import?url=${encodeURIComponent(canonical)}` : null;
  }

  const selectors = {
    chess: {
      root: "#board-layout-main, .board-layout-main, .analysis-layout-main, #board-layout-sidebar, .board-layout-sidebar",
      complete:
        ".game-over-modal-shell-container, .game-over-modal-shell-buttons, .game-over-modal-content, .game-over-modal, [data-cy='game-over-modal'], .game-over-component, .game-over-header-component, .game-review-emphasis-component, .game-review-emphasis-content, .game-controls-component .game-result, .game-controls-component .result-component",
      controls: [
        ".game-over-modal-shell-buttons",
        ".game-review-emphasis-content",
        ".game-over-modal-content",
        "[data-cy='game-over-modal']",
        ".game-over-modal",
        ".game-over-component",
        ".review-buttons-component",
        ".analysis-controls-component",
        ".game-controls-component",
        ".board-layout-sidebar",
        "#board-layout-sidebar",
      ],
    },
    lichess: {
      root: ".round__app, main.analyse, .analyse__app",
      controls: [
        ".round__app .rcontrols",
        ".analyse__underboard .analyse__panel",
        ".analyse__underboard",
        ".analyse__tools",
      ],
    },
  };

  // Avoid injecting into hidden dialogs left behind during SPA transitions.
  function visible(element) {
    if (!element?.isConnected) return false;
    for (
      let node = element;
      node instanceof element.ownerDocument.defaultView.Element;
      node = node.parentElement
    ) {
      if (node.hidden || node.getAttribute("aria-hidden") === "true") return false;
      const style = node.ownerDocument.defaultView.getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden") return false;
    }
    return true;
  }

  function firstVisible(document, selector) {
    return Array.from(document.querySelectorAll(selector)).find(visible) || null;
  }

  function allVisible(document, selector) {
    return Array.from(document.querySelectorAll(selector)).filter(visible);
  }

  // Chess.com's post-game controls ship their own button skin. Reuse those
  // classes so the link matches the adjacent Rematch/New game buttons, but never
  // copy them onto the regular analysis panels.
  const NATIVE_CLASS = /^(?:cc-button|cc-bg)-[a-z-]+(?:_[a-z0-9]+)?$/i;

  function nativeControls(target, kind) {
    if (!kind || kind === "generic") {
      return { nativeClasses: [], nativeButton: null };
    }
    const isInjected = (element) => element.matches("[data-en-croissant]");
    const pick = (selector) =>
      Array.from(target.querySelectorAll(selector)).find(
        (element) => visible(element) && !isInjected(element),
      ) || null;
    const nativePrimary = pick('[class*="cc-button-primary_"], .cc-button-primary');
    const nativeButton =
      pick('[class*="cc-button-secondary_"], .cc-button-secondary') || nativePrimary;
    const nativeClasses = nativeButton
      ? Array.from(nativeButton.classList).filter((name) => NATIVE_CLASS.test(name))
      : [];
    return { nativeClasses, nativeButton, nativePrimary };
  }

  // The post-game UI can be split across the board modal and the sidebar, and
  // both may be visible at once. Collect every visible button column so each
  // gets its own link, then fall back to the legacy single-control lookup.
  function collectTargets(document, site, config) {
    const targets = [];
    if (site === "chess") {
      const modal = firstVisible(document, ".game-over-modal-shell-buttons");
      if (modal) targets.push({ target: modal, kind: "modal" });
      const sidebar = firstVisible(document, ".game-review-emphasis-content");
      if (sidebar && !sidebar.closest(".game-over-modal-shell-buttons")) {
        targets.push({ target: sidebar, kind: "sidebar" });
      }
      if (targets.length) return targets;
    }
    for (const selector of config.controls) {
      const target = firstVisible(document, selector);
      if (target) return [{ target, kind: "generic" }];
    }
    return [];
  }

  function getContext(document, href) {
    const page = parseUrl(href);
    if (!page) return null;
    const site = CHESS_HOSTS.has(page.hostname)
      ? "chess"
      : page.hostname === "lichess.org"
        ? "lichess"
        : null;
    if (!site) return null;
    const config = selectors[site];
    if (!firstVisible(document, config.root)) return null;
    let gameUrl = canonicalGameUrl(href);

    if (site === "lichess") {
      if (!gameUrl) return null;
      // The analysis app can also show an ongoing game. Require a rendered
      // terminal result, rather than assuming that analysis means completed.
      const result = firstVisible(
        document,
        ".round__app .result, main.analyse .result, .analyse__app .result, .game__meta .result",
      );
      const hasResult =
        result &&
        /^(?:1\s*[-–]\s*0|0\s*[-–]\s*1|[½]|1\/2\s*[-–]\s*1\/2)/.test(result.textContent.trim());
      if (!hasResult && !firstVisible(document, ".round__app .result-wrap")) return null;
    } else {
      const analysisRoute = /^\/analysis(?:\/game(?:\/(?:live|daily)\/\d+)?)?\/?$/.test(
        page.pathname,
      );
      const historicalGame =
        /^\/game\/(?:live|daily)\/\d+(?:\/analysis)?\/?$/.test(page.pathname) &&
        firstVisible(
          document,
          ".analysis-layout-main, .analysis-controls-component, .review-buttons-component",
        );
      const historical = analysisRoute || historicalGame;
      // Completion UI can be split across sibling subtrees on /play/online,
      // so scan every visible completion root rather than only the first one.
      const completions = allVisible(document, config.complete);
      const completion = completions[0] || null;
      if (!historical && !completion) return null;
      // Chess.com's live SPA may keep /play/online in the address bar.
      // Only consult the current game UI, never archive cards or global links.
      if (!gameUrl && /^\/(?:play\/(?:online|daily)|live)\/?$/.test(page.pathname) && completion) {
        const candidates = new Set();
        for (const root of completions) {
          for (const anchor of root.querySelectorAll("a[href]")) {
            const candidate = canonicalGameUrl(anchor.getAttribute("href"), page.href);
            if (candidate?.startsWith("https://www.chess.com/")) candidates.add(candidate);
          }
        }
        if (candidates.size === 1) gameUrl = candidates.values().next().value;
      }
      // Unsupported pages cannot borrow a game ID from unrelated page markup.
      if (!gameUrl) return null;
    }

    const targets = collectTargets(document, site, config).map(({ target, kind }) => ({
      target,
      kind,
      ...nativeControls(target, kind),
    }));
    if (!targets.length) return null;
    return { site, gameUrl, target: targets[0].target, targets };
  }

  globalThis.EnCroissantExtension = Object.freeze({ canonicalGameUrl, deepLink, getContext });
})();
