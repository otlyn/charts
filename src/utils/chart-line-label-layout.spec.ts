import assert from "node:assert/strict"
import { test } from "node:test"
import { placeLineLabels } from "./chart-line-label-layout"

test("line labels stay inside the plot, flip to avoid collisions, and omit labels that cannot fit", () => {
  const labels = [
    { x: 0, y: 0, width: 30, height: 10, alignment: "start" },
    { x: 160, y: 30, width: 30, height: 10, alignment: "end" },
    { x: 80, y: 35, width: 20, height: 10, alignment: "middle" },
    { x: 82, y: 52, width: 20, height: 10, alignment: "middle" },
    { x: 81, y: 35, width: 20, height: 10, alignment: "middle" },
    { x: 80, y: 10, width: 161, height: 10, alignment: "middle" },
  ] as const
  assert.deepEqual(placeLineLabels(labels, 160, 70, false), [
    1,
    -1,
    -1,
    1,
    null,
    null,
  ])
})

test("horizontal line labels align inward along the category axis and flip at the value boundary", () => {
  const labels = [
    { x: 100, y: 0, width: 30, height: 10, alignment: "start" },
    { x: 0, y: 60, width: 30, height: 10, alignment: "end" },
  ] as const
  assert.deepEqual(placeLineLabels(labels, 100, 60, true), [-1, 1])
})

test("line labels reserve 26 px between neighboring boxes without adding plot padding", () => {
  const label = { y: 16, width: 20, height: 10, alignment: "middle" } as const
  const labels = [25, 70, 71].map((x) => ({ ...label, x }))

  assert.deepEqual(placeLineLabels(labels, 81, 30, false), [-1, null, -1])
})
