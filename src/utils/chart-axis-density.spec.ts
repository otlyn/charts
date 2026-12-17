import assert from "node:assert/strict"
import test from "node:test"
import { visibleAxisLabelIndices } from "./chart-axis-density"

const months = Array.from({ length: 12 }, (_, index) => index)
const bounds = (spacing: number, width: number) =>
  months.map((index) => ({
    index,
    position: index / 11,
    start: index * spacing - width / 2,
    end: index * spacing + width / 2,
  }))

for (const { name, spacing, width, expected } of [
  { name: "wide plot", spacing: 70, width: 50, expected: months },
  {
    name: "narrow plot preserves both endpoints",
    spacing: 40,
    width: 50,
    expected: [0, 3, 6, 9, 11],
  },
  {
    name: "smaller plot increases stride",
    spacing: 20,
    width: 50,
    expected: [0, 4, 8, 11],
  },
  {
    name: "custom React content uses its rendered width",
    spacing: 40,
    width: 100,
    expected: [0, 4, 8, 11],
  },
]) {
  test(`density: ${name}`, () => {
    assert.deepEqual(visibleAxisLabelIndices(bounds(spacing, width)), expected)
  })
}

test("resize recomputes density without mutating the previous measurements", () => {
  const narrow = bounds(20, 50).map((label) => Object.freeze(label))
  Object.freeze(narrow)
  const before = structuredClone(narrow)
  assert.deepEqual(visibleAxisLabelIndices(narrow), [0, 4, 8, 11])
  assert.deepEqual(visibleAxisLabelIndices(bounds(70, 50)), months)
  assert.deepEqual(visibleAxisLabelIndices(narrow), [0, 4, 8, 11])
  assert.deepEqual(narrow, before)
})

test("endpoint priority omits a colliding penultimate label before the last", () => {
  assert.deepEqual(
    visibleAxisLabelIndices([
      { index: 0, position: 0, start: 0, end: 30 },
      { index: 1, position: 0.5, start: 50, end: 80 },
      { index: 2, position: 1, start: 75, end: 105 },
    ]),
    [0, 2]
  )
})

test("when even the endpoints overlap, only the first visual endpoint survives", () => {
  assert.deepEqual(
    visibleAxisLabelIndices([
      { index: 2, position: 1, start: 20, end: 100 },
      { index: 0, position: 0, start: 0, end: 80 },
      { index: 1, position: 0.5, start: 10, end: 90 },
    ]),
    [0]
  )
})

test("reversed vertical categories select in visual order, not data order", () => {
  assert.deepEqual(
    visibleAxisLabelIndices([
      { index: 0, position: 1, start: 75, end: 105 },
      { index: 1, position: 0.5, start: 50, end: 80 },
      { index: 2, position: 0, start: 0, end: 30 },
    ]),
    [2, 0]
  )
})

test("multiple rendered nodes for a tick union their bounds, while distinct duplicate labels keep their indices", () => {
  const duplicate = [
    { index: 0, position: 0, start: 0, end: 20 },
    { index: 0, position: 0, start: 20, end: 65 },
    { index: 1, position: 0.5, start: 60, end: 80 },
    { index: 2, position: 1, start: 100, end: 120 },
  ].map((label) => Object.freeze(label))
  const before = structuredClone(duplicate)
  assert.deepEqual(visibleAxisLabelIndices(duplicate), [0, 2])
  assert.deepEqual(duplicate, before)
  assert.deepEqual(
    visibleAxisLabelIndices([
      { index: 0, position: 0, start: 0, end: 20 },
      { index: 1, position: 1, start: 28, end: 48 },
    ]),
    [0, 1]
  )
})

test("the eight-pixel gap is inclusive and empty/single inputs are stable", () => {
  assert.deepEqual(visibleAxisLabelIndices([]), [])
  assert.deepEqual(visibleAxisLabelIndices(bounds(0, 100).slice(0, 1)), [0])
  const first = { index: 0, position: 0, start: 0, end: 20 }
  assert.deepEqual(
    visibleAxisLabelIndices([
      first,
      { index: 1, position: 1, start: 28, end: 48 },
    ]),
    [0, 1]
  )
  assert.deepEqual(
    visibleAxisLabelIndices([
      first,
      { index: 1, position: 1, start: 27.99, end: 48 },
    ]),
    [0]
  )
})
