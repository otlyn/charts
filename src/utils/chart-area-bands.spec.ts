import assert from "node:assert/strict"
import { test } from "node:test"
import { areaBands, areaOwner } from "./chart-area-bands"

const paths = Object.freeze(["Chrome", "Safari", "Firefox", "Other"])
const bands = areaBands(paths)

test("bands follow legend order, with the final series extending to the baseline", () => {
  assert.deepEqual(bands, [
    { index: 0, lower: 1, occluders: [] },
    { index: 1, lower: 2, occluders: [0] },
    { index: 2, lower: 3, occluders: [0, 1] },
    { index: 3, lower: undefined, occluders: [0, 1, 2] },
  ])
  assert.deepEqual(paths, ["Chrome", "Safari", "Firefox", "Other"])
})

test("ordered curves expose each band independently", () => {
  assert.equal(areaOwner(bands, [true, false, false, false]), 0)
  assert.equal(areaOwner(bands, [true, true, false, false]), 1)
  assert.equal(areaOwner(bands, [true, true, true, false]), 2)
  assert.equal(areaOwner(bands, [true, true, true, true]), 3)
  assert.equal(areaOwner(bands, [false, false, false, false]), undefined)
})

test("crossing bands resolve overlaps by legend priority, not vertical rank", () => {
  assert.equal(areaOwner(bands, [true, false, true, false]), 0)
  assert.equal(areaOwner(bands, [true, false, false, true]), 0)
  assert.equal(areaOwner(bands, [false, true, false, true]), 1)
  assert.equal(areaOwner(bands, [false, false, true, false]), 2)
})

test("the baseline retains its color when upper curves cross", () => {
  assert.equal(areaOwner(bands, [true, true, true, true]), 3)
  assert.equal(areaOwner(bands, [false, true, true, true]), 3)
  assert.equal(areaOwner(bands, [false, false, true, true]), 3)
})

test("coincident curves give their band to the first series without duplicate fills", () => {
  const coincident = areaBands(["same", "same", "lower"])
  assert.deepEqual(coincident, [
    { index: 0, lower: 2, occluders: [] },
    { index: 1, lower: 1, occluders: [0] },
    { index: 2, lower: undefined, occluders: [0] },
  ])
  assert.equal(areaOwner(coincident, [true, true, false]), 0)
  assert.equal(areaOwner(coincident, [true, true, true]), 2)
  assert.equal(areaOwner(areaBands(["same", "same"]), [true, true]), 0)
})

test("single and empty charts have no neighboring clipping dependency", () => {
  const single = areaBands(["only"])
  assert.deepEqual(single, [{ index: 0, lower: undefined, occluders: [] }])
  assert.equal(areaOwner(single, [true]), 0)
  assert.equal(areaOwner(single, [false]), undefined)
  assert.deepEqual(areaBands([]), [])
  assert.equal(areaOwner([], []), undefined)
})
