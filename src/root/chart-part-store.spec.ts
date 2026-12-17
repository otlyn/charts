import assert from "node:assert/strict"
import { test } from "node:test"
import { createPartStore, type PartHandlers } from "./chart-part-store"

test("registration retains snapshots for identical data and updates handlers without redrawing", () => {
  const store = createPartStore()
  let notifications = 0
  const unsubscribe = store.subscribe(() => notifications++)
  const first: PartHandlers = { showTooltip: () => "first" }
  const second: PartHandlers = { showTooltip: () => "second" }
  store.set("tooltip", { kind: "tooltip" }, first)
  const registered = store.getSnapshot()
  assert.equal(notifications, 1)
  store.set("tooltip", { kind: "tooltip" }, second)
  assert.equal(store.getSnapshot(), registered)
  assert.equal(store.handlers("tooltip"), second)
  assert.equal(notifications, 1)
  store.remove("tooltip")
  assert.deepEqual(store.getSnapshot(), [])
  assert.equal(store.handlers("tooltip"), undefined)
  assert.equal(notifications, 2)
  unsubscribe()
  store.set("grid", { kind: "grid" })
  assert.equal(notifications, 2)
})

test("series registration keys only the fields the series reads", () => {
  const store = createPartStore()
  const input = {
    type: "bar",
    name: "month",
    value: "amount",
    label: "Amount",
  } as const
  const circular: Record<string, unknown> = {}
  circular.self = circular
  const rows = (amount: number) => [
    { month: "Jan", amount, recordId: 1n, meta: circular },
  ]
  store.set("series", { kind: "series", input, data: rows(12) })
  const registered = store.getSnapshot()
  store.set("series", { kind: "series", input, data: rows(12) })
  assert.equal(store.getSnapshot(), registered)
  store.set("series", { kind: "series", input, data: rows(13) })
  assert.notEqual(store.getSnapshot(), registered)
})
