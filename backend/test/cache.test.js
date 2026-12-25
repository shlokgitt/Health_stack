import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryCache } from "../services/cache.js";

test("caches values with TTL expiration and LRU eviction", () => {
  let clock = 0;
  const cache = createMemoryCache({ maxEntries: 2, now: () => clock });

  cache.set("a", 1, 100);
  cache.set("b", 2, 100);
  assert.equal(cache.get("a"), 1); // refreshes "a" as most recent
  cache.set("c", 3, 100); // evicts "b"

  assert.equal(cache.get("b"), null);
  assert.equal(cache.get("a"), 1);
  assert.equal(cache.get("c"), 3);

  clock = 101;
  assert.equal(cache.get("a"), null);
  assert.equal(cache.get("c"), null);
});
