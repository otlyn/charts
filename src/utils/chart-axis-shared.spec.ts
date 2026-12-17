import assert from "node:assert/strict"
import { test } from "node:test"
import { tickKeys } from "./chart-axis-shared"

test("tick keys count each value's earlier repeats", () => {
  const ticks = [
    { value: "Jan" },
    { value: "Feb" },
    { value: "Jan" },
    { value: 2026 },
    { value: "Jan" },
  ]
  const before = structuredClone(ticks)

  assert.deepEqual(tickKeys(ticks), [
    "Jan#0",
    "Feb#0",
    "Jan#1",
    "2026#0",
    "Jan#2",
  ])
  assert.deepEqual(ticks, before)
})

test("tick keys for a large axis take one pass and stay unique", () => {
  const ticks = Array.from({ length: 20_000 }, (_, index) => ({
    value: `Day ${index % 365}`,
  }))
  const start = performance.now()
  const keys = tickKeys(ticks)
  const elapsed = performance.now() - start

  assert.equal(new Set(keys).size, ticks.length)
  assert.equal(keys[365], "Day 0#1")
  assert.ok(elapsed < 250, `took ${elapsed}ms`)
})
