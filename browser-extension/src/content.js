(() => {
  "use strict";
  const key = "__enCroissantContentScript";
  if (globalThis[key]) return;
  const { getContext, deepLink } = globalThis.EnCroissantExtension;
  const label = "Analyze in En Croissant";
  const buttons = new Map();
  let timer = null;
  let interval = null;
  let observer = null;
  let running = false;

  function removeAll() {
    for (const button of buttons.values()) button.remove();
    buttons.clear();
  }

  // The game-over modal sizes its secondary row with flex insets. Copy the row
  // geometry so the injected link lines up with Rematch/New game. The sidebar
  // stacks its buttons natively, so it only mirrors the Game Review button's
  // width instead.
  function applyNativeGeometry(button, spec, site) {
    const clear = () => {
      if (button.hasAttribute("style")) button.removeAttribute("style");
    };
    if (site !== "chess" || !spec.nativeClasses?.length) {
      return clear();
    }
    if (spec.kind === "sidebar") {
      const primary = spec.nativePrimary;
      const parent = button.parentElement;
      if (!primary || !parent) return clear();
      const box = primary.getBoundingClientRect();
      const parentBox = parent.getBoundingClientRect();
      if (!box.width || !parentBox.width) return clear();
      const parentStyle = parent.ownerDocument.defaultView.getComputedStyle(parent);
      const left = parentBox.left + (parseFloat(parentStyle.paddingLeft) || 0);
      const right = parentBox.right - (parseFloat(parentStyle.paddingRight) || 0);
      button.style.setProperty("--ec-inset-left", `${Math.round(box.left - left)}px`);
      button.style.setProperty("--ec-inset-right", `${Math.round(right - box.right)}px`);
      if (button.style.getPropertyValue("--ec-height")) button.style.removeProperty("--ec-height");
      // Balance the visible gaps above and below so the link sits centered
      // between its neighbours. Measure the real controls, not their wrappers:
      // New game/Rematch are inside a row that may carry its own padding.
      const edge = (element, side) => {
        if (!element) return null;
        const nodes = element.matches("a, button")
          ? [element]
          : Array.from(element.querySelectorAll("a, button")).filter((node) => {
              const rect = node.getBoundingClientRect();
              return rect.height > 0 && rect.width > 0;
            });
        if (!nodes.length) {
          const rect = element.getBoundingClientRect();
          return rect.height ? rect[side] : null;
        }
        const boxes = nodes.map((node) => node.getBoundingClientRect());
        return side === "bottom"
          ? Math.max(...boxes.map((rect) => rect.bottom))
          : Math.min(...boxes.map((rect) => rect.top));
      };
      const prevTop = edge(button.previousElementSibling, "bottom");
      const nextTop = edge(button.nextElementSibling, "top");
      const buttonBox = button.getBoundingClientRect();
      if (prevTop !== null && nextTop !== null && buttonBox.height) {
        const above = buttonBox.top - prevTop;
        const below = nextTop - buttonBox.bottom;
        const delta = Math.round(below - above);
        if (Math.abs(delta) >= 2) {
          const view = button.ownerDocument.defaultView;
          const current = parseFloat(view.getComputedStyle(button).marginTop) || 0;
          button.style.marginTop = `${Math.round(current + delta)}px`;
        }
      } else {
        button.style.removeProperty("margin-top");
      }
      return;
    }
    if (spec.kind !== "modal") return clear();
    const row = spec.nativeButton?.closest(
      '[class*="game-over-secondary-actions-row-component"]',
    );
    const parent = button.parentElement;
    if (!row || !parent) return clear();
    const parentBox = parent.getBoundingClientRect();
    const rowBox = row.getBoundingClientRect();
    if (!parentBox.width || !rowBox.width) return;
    const parentStyle = parent.ownerDocument.defaultView.getComputedStyle(parent);
    const left = parentBox.left + (parseFloat(parentStyle.paddingLeft) || 0);
    const right = parentBox.right - (parseFloat(parentStyle.paddingRight) || 0);
    button.style.setProperty("--ec-inset-left", `${Math.round(rowBox.left - left)}px`);
    button.style.setProperty("--ec-inset-right", `${Math.round(right - rowBox.right)}px`);
    button.style.setProperty("--ec-height", `${Math.round(rowBox.height)}px`);
  }

  // The sidebar places Game Review first and the New game/Rematch stack after
  // it. Keep the link between the two, not at the bottom of the column.
  function placeSidebar(button, spec) {
    const secondary = spec.nativeButton;
    let stack = secondary;
    while (stack && stack.parentElement !== spec.target) stack = stack.parentElement;
    if (!stack || stack.parentElement !== spec.target) {
      if (button.parentElement !== spec.target) spec.target.append(button);
      return;
    }
    const primary = spec.nativePrimary;
    if (primary && stack.contains(primary)) {
      if (button.previousElementSibling !== primary) primary.after(button);
      return;
    }
    if (button.parentElement === spec.target && button.nextElementSibling === stack) return;
    spec.target.insertBefore(button, stack);
  }

  function createButton() {
    const button = document.createElement("a");
    button.dataset.enCroissant = "analyze";
    button.textContent = label;
    button.title = "Open this game in the En Croissant desktop app (installation required)";
    button.setAttribute("aria-label", label);
    // A real link preserves keyboard access and the browser's user gesture
    // for external-protocol prompts. Revalidate synchronously on activation
    // so a SPA cannot launch the previous game's stale URL.
    const activate = (event) => {
      const current = getContext(document, location.href);
      if (!current || !event.isTrusted) {
        event.preventDefault();
        if (!current) reconcile();
        return;
      }
      button.href = deepLink(current.gameUrl);
      event.stopPropagation();
    };
    button.addEventListener("click", activate);
    button.addEventListener("auxclick", activate);
    return button;
  }

  function reconcile() {
    timer = null;
    const context = getContext(document, location.href);
    if (!context) {
      removeAll();
      return;
    }
    const active = new Set();
    for (const spec of context.targets) {
      active.add(spec.kind);
      let button = buttons.get(spec.kind);
      if (!button) {
        button = createButton();
        buttons.set(spec.kind, button);
      }
      const nativeClasses = spec.nativeClasses ?? [];
      const className =
        context.site === "lichess"
          ? "ec-analyze ec-analyze--lichess button button-metal"
          : nativeClasses.length
            ? ["ec-analyze", "ec-analyze--chess", "ec-analyze--native", ...nativeClasses].join(" ")
            : "ec-analyze ec-analyze--chess cc-button-component cc-button-secondary";
      if (button.className !== className) button.className = className;
      const href = deepLink(context.gameUrl);
      if (button.getAttribute("href") !== href) button.setAttribute("href", href);
      if (spec.kind === "sidebar") placeSidebar(button, spec);
      else if (button.parentElement !== spec.target) spec.target.append(button);
      applyNativeGeometry(button, spec, context.site);
    }
    for (const [kind, button] of buttons) {
      if (active.has(kind)) continue;
      button.remove();
      buttons.delete(kind);
    }
  }

  function insideInjected(node) {
    for (const button of buttons.values()) {
      if (button.contains(node)) return true;
    }
    return false;
  }

  function schedule() {
    if (running && timer === null) timer = setTimeout(reconcile, 100);
  }

  function start() {
    if (running) return;
    running = true;
    observer = new MutationObserver((records) => {
      if (records.some((record) => !insideInjected(record.target))) schedule();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["class", "hidden", "aria-hidden", "href", "style"],
    });
    // pushState/replaceState do not emit popstate, and page history lives in
    // another JS world. A small fallback poll covers URL-only SPA navigation.
    interval = setInterval(() => {
      if (!document.hidden) schedule();
    }, 1000);
    reconcile();
  }

  function stop() {
    running = false;
    observer?.disconnect();
    clearInterval(interval);
    clearTimeout(timer);
    timer = null;
    removeAll();
  }

  addEventListener("popstate", schedule);
  addEventListener("hashchange", schedule);
  addEventListener("pagehide", stop);
  addEventListener("pageshow", start);
  document.addEventListener("visibilitychange", schedule);
  globalThis[key] = { stop };
  start();
})();
