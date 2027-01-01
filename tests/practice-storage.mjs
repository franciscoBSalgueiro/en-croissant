import { strict as assert } from "node:assert";
import {
  gameStorage,
  practiceStorage,
  initPracticeStorage,
  clearPracticeStorage,
} from "../src/state/practiceStorage.ts";
const old = JSON.stringify({ logs: [] }),
  fresh = JSON.stringify({ logs: [1] });
const saved = new Map([["deck-first", fresh]]);
const legacy = new Map([
  ["deck-first", old],
  ["deck-second", old],
  ["other", "not json"],
]);
globalThis.localStorage = {
  get length() {
    return legacy.size;
  },
  key: (i) => [...legacy.keys()][i],
  getItem: (k) => legacy.get(k),
  removeItem: (k) => legacy.delete(k),
};
globalThis.sessionStorage = {
  setItem() {
    throw new DOMException("Full", "QuotaExceededError");
  },
  getItem: () => null,
  removeItem() {},
};
globalThis.indexedDB = {
  open(name, version) {
    assert.equal(name, "EnCroissantPractice");
    assert.equal(version, 1);
    const req = {
      result: {
        transaction(store, mode) {
          assert.equal(store, "decks");
          const tx = {
            objectStore: () => ({
              openCursor() {
                const it = saved.entries(),
                  cursor = {};
                function advance() {
                  queueMicrotask(() => {
                    const { value, done } = it.next();
                    cursor.result = done
                      ? null
                      : { key: value[0], value: value[1], continue: advance };
                    cursor.onsuccess();
                    if (done) tx.oncomplete();
                  });
                }
                advance();
                return cursor;
              },
              add(v, k) {
                assert(!saved.has(k));
                saved.set(k, v);
              },
              put(v, k) {
                saved.set(k, v);
              },
              delete(k) {
                saved.delete(k);
              },
              clear() {
                saved.clear();
              },
            }),
          };
          if (mode === "readwrite") queueMicrotask(() => tx.oncomplete());
          return tx;
        },
      },
    };
    queueMicrotask(() => req.onsuccess());
    return req;
  },
};
await initPracticeStorage((data) => assert(Array.isArray(data.logs)));
assert.equal(practiceStorage.getItem("deck-first"), fresh);
assert.equal(saved.get("deck-second"), old);
assert.equal(saved.size, 2);
practiceStorage.setItem("deck-second", fresh);
assert.equal(saved.get("deck-second"), fresh);
practiceStorage.removeItem("deck-first");
assert(!legacy.has("deck-first") && !saved.has("deck-first"));
gameStorage.setItem("test", "pgn");
assert.equal(gameStorage.getItem("test"), "pgn");
gameStorage.removeItem("test");
assert.equal(gameStorage.getItem("test"), null);
await clearPracticeStorage();
assert.equal(saved.size, 0);
console.log("Storage adapter tests passed");
