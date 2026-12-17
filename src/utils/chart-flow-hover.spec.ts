import assert from "node:assert/strict"
import test from "node:test"
import { flowHighlights, type FlowHover } from "./chart-runtime"

const port: FlowHover = {
  seriesIndex: 0,
  dataType: "node",
  dataIndex: 0,
  group: { node: [0, 2], edge: [0] },
}
const portHub: FlowHover = {
  seriesIndex: 0,
  dataType: "edge",
  dataIndex: 0,
  group: { node: [0, 2], edge: [0] },
}
const hub: FlowHover = {
  seriesIndex: 0,
  dataType: "node",
  dataIndex: 2,
  group: { node: [0, 1, 2, 3], edge: [0, 1, 2] },
}
const target = (
  dataType: "node" | "edge",
  dataIndex: number | number[],
  notBlur = true
) => ({
  seriesIndex: 0,
  dataType,
  dataIndex,
  highlightKey: "flow",
  ...(notBlur && { notBlur: true }),
})

test("hovering a flow part highlights it, fading the rest, then its whole group alongside", () => {
  assert.deepEqual(flowHighlights(null, port), [
    {
      type: "highlight",
      batch: [
        target("node", 0, false),
        target("node", [0, 2]),
        target("edge", [0]),
      ],
    },
  ])
})

test("moving to another part downplays only what the new group leaves out, and re-highlights the new group whole", () => {
  assert.deepEqual(flowHighlights(port, portHub), [
    {
      type: "highlight",
      batch: [
        target("edge", 0, false),
        target("node", [0, 2]),
        target("edge", [0]),
      ],
    },
  ])
  assert.deepEqual(flowHighlights(hub, port), [
    {
      type: "downplay",
      batch: [target("node", [1, 3]), target("edge", [1, 2])],
    },
    {
      type: "highlight",
      batch: [
        target("node", 0, false),
        target("node", [0, 2]),
        target("edge", [0]),
      ],
    },
  ])
})

test("leaving downplays the whole group", () => {
  assert.deepEqual(flowHighlights(port, null), [
    { type: "downplay", batch: [target("node", [0, 2]), target("edge", [0])] },
  ])
  assert.deepEqual(flowHighlights(null, null), [])
})
