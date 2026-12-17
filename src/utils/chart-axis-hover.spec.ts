import assert from "node:assert/strict"
import test from "node:test"
import type { FamilySeriesInput } from "./chart-families"
import { toSeriesSpec, type ChartSpec } from "./chart-options"
import {
  axisHighlightsAtPoint,
  axisLabelTarget,
  keyboardAction,
  keyboardTargets,
} from "./chart-axis-hover"

const scalar = (): ChartSpec => ({
  series: [
    toSeriesSpec(
      [
        { month: "Jan", energy: 10 },
        { month: "Feb", energy: 20 },
        { month: "Jan", energy: 30 },
      ],
      { type: "bar", name: "month", value: "energy", label: "Energy" },
      0
    ),
  ],
  orientation: "vertical",
  hidden: [],
  tooltip: true,
  axis: true,
  grid: true,
})

const familySpec = (input: FamilySeriesInput): ChartSpec => ({
  ...scalar(),
  series: [toSeriesSpec([], input, 0)],
})

type UnnamedFamily<Input = FamilySeriesInput> = Input extends FamilySeriesInput
  ? Omit<Input, "id" | "label">
  : never

for (const { orientation, side, mirror, axisDim } of [
  { orientation: "vertical", side: "bottom", mirror: "top", axisDim: "x" },
  { orientation: "horizontal", side: "left", mirror: "right", axisDim: "y" },
] as const) {
  test(`scalar ${orientation} categories target indexed native axes, including duplicate names`, () => {
    const spec = { ...scalar(), orientation }
    const before = structuredClone(spec)
    assert.deepEqual(axisLabelTarget(spec, side, "Jan", 2), {
      kind: "axis",
      axisDim,
      value: 2,
    })
    assert.deepEqual(
      axisHighlightsAtPoint(spec, { seriesName: "energy", dataIndex: 2 }),
      [
        { side, value: "Jan", index: 2 },
        { side: mirror, value: "Jan", index: 2 },
      ]
    )
    assert.equal(axisLabelTarget(spec, side, "Feb", 2), null)
    assert.equal(axisLabelTarget(spec, side, "Jan", undefined), null)
    assert.equal(axisLabelTarget(spec, side, "Jan", 3), null)
    assert.equal(
      axisLabelTarget(
        spec,
        orientation === "vertical" ? "left" : "bottom",
        10,
        0
      ),
      null
    )
    assert.deepEqual(spec, before)
  })
}

test("scalar tooltip, side, hidden-series and missing-point guards pair with an eligible target", () => {
  const spec = scalar()
  assert.ok(axisLabelTarget(spec, "bottom", "Jan", 0))
  assert.equal(
    axisLabelTarget({ ...spec, tooltip: false }, "bottom", "Jan", 0),
    null
  )
  assert.equal(axisLabelTarget(spec, undefined, "Jan", 0), null)
  const hidden = { ...spec, hidden: ["energy"] }
  assert.equal(axisLabelTarget(hidden, "bottom", "Jan", 0), null)
  assert.deepEqual(
    axisHighlightsAtPoint(hidden, { seriesName: "energy", dataIndex: 0 }),
    []
  )
  assert.deepEqual(
    axisHighlightsAtPoint(spec, { seriesName: "absent", dataIndex: 0 }),
    []
  )
  const noValues = {
    ...spec,
    series: spec.series.map((series) => ({ ...series, values: [] })),
  }
  assert.equal(axisLabelTarget(noValues, "bottom", "Jan", 0), null)
  assert.deepEqual(
    axisHighlightsAtPoint(spec, { seriesName: "energy", dataIndex: 99 }),
    []
  )
})

const time = Date.UTC(2026, 0, 1)
test("streamgraph targets only visible numeric time ticks on horizontal axes", () => {
  const spec = familySpec({
    type: "themeRiver",
    id: "energy",
    label: "Energy",
    data: [
      { name: "North", time, value: 10 },
      { name: "South", time: time + 86_400_000, value: 20 },
    ],
  })
  assert.deepEqual(axisLabelTarget(spec, "bottom", time, 0), {
    kind: "axis",
    axisDim: "single",
    value: time,
  })
  assert.deepEqual(axisLabelTarget(spec, "top", time, undefined), {
    kind: "axis",
    axisDim: "single",
    value: time,
  })
  assert.equal(axisLabelTarget(spec, "left", time, 0), null)
  assert.equal(axisLabelTarget(spec, "bottom", String(time), 0), null)
  assert.equal(axisLabelTarget(spec, "bottom", time + 1, 0), null)
  assert.equal(
    axisLabelTarget({ ...spec, hidden: ["North"] }, "bottom", time, 0),
    null
  )
  assert.equal(
    axisLabelTarget({ ...spec, hidden: ["energy"] }, "bottom", time, 0),
    null
  )
  assert.equal(
    axisLabelTarget({ ...spec, tooltip: false }, "bottom", time, 0),
    null
  )
})

const nativeInputs = [
  {
    type: "boxplot",
    data: [
      { name: "North", value: [1, 2, 3, 4, 5] },
      { name: "South", value: [2, 3, 4, 5, 6] },
      { name: "West", value: [3, 4, 5, 6, 7] },
    ],
  },
  {
    type: "candlestick",
    data: [
      { name: "North", value: [2, 3, 1, 4] },
      { name: "South", value: [3, 4, 2, 5] },
      { name: "West", value: [4, 5, 3, 6] },
    ],
  },
  {
    type: "pictorialBar",
    data: [
      { name: "North", value: 10 },
      { name: "South", value: 20 },
      { name: "West", value: 30 },
    ],
  },
  {
    type: "custom",
    data: [
      { name: "North", value: [1, 3] },
      { name: "South", value: [2, 4] },
      { name: "West", value: [3, 5] },
    ],
  },
] satisfies readonly UnnamedFamily[]

for (const input of nativeInputs) {
  test(`${input.type} label targets preserve the engine's filtered/original data index and hidden guards`, () => {
    const spec = {
      ...familySpec({ ...input, id: "energy", label: "Energy" }),
      hidden: ["South"],
    }
    const side = input.type === "custom" ? "left" : "bottom"
    const mirror = input.type === "custom" ? "right" : "top"
    const dataIndex = input.type === "boxplot" ? 1 : 2
    const before = structuredClone(spec)
    assert.deepEqual(axisLabelTarget(spec, side, "West", 2), {
      kind: "item",
      seriesIndex: 0,
      dataIndex,
      seriesName: "energy",
      name: "West",
    })
    assert.deepEqual(
      axisHighlightsAtPoint(spec, {
        seriesName: "energy",
        name: "West",
        dataIndex,
      }),
      [
        { side, value: "West" },
        { side: mirror, value: "West" },
      ]
    )
    assert.equal(axisLabelTarget(spec, side, "South", 1), null)
    assert.equal(axisLabelTarget(spec, side, "Missing", 1), null)
    assert.equal(
      axisLabelTarget(
        spec,
        input.type === "custom" ? "bottom" : "left",
        "West",
        2
      ),
      null
    )
    assert.equal(axisLabelTarget(spec, side, 30, 2), null)
    assert.equal(
      axisLabelTarget({ ...spec, tooltip: false }, side, "West", 2),
      null
    )
    assert.equal(
      axisLabelTarget({ ...spec, hidden: ["energy"] }, side, "West", 2),
      null
    )
    assert.deepEqual(
      axisHighlightsAtPoint(spec, {
        seriesName: "energy",
        name: "South",
        dataIndex: 1,
      }),
      input.type === "candlestick"
        ? [
            { side, value: "South" },
            { side: mirror, value: "South" },
          ]
        : []
    )
    assert.deepEqual(
      axisHighlightsAtPoint(
        { ...spec, hidden: ["energy"] },
        { seriesName: "energy", name: "West", dataIndex }
      ),
      []
    )
    assert.deepEqual(spec, before)
  })
}

for (const input of [
  { type: "scatter", data: [{ name: "North", value: [1, 10] }] },
  { type: "effectScatter", data: [{ name: "North", value: [1, 10] }] },
  {
    type: "heatmap",
    xLabels: ["Jan"],
    yLabels: ["North"],
    data: [{ name: "North-Jan", value: [0, 0, 10] }],
  },
] satisfies readonly UnnamedFamily[]) {
  test(`${input.type} axis labels are not tooltip triggers although plot hover publishes highlights`, () => {
    const spec = familySpec({ ...input, id: "energy", label: "Energy" })
    const before = structuredClone(spec)
    assert.equal(
      axisLabelTarget(spec, "bottom", input.type === "heatmap" ? "Jan" : 1, 0),
      null
    )
    assert.equal(axisLabelTarget(spec, "left", "North", 0), null)
    assert.ok(
      axisHighlightsAtPoint(spec, { seriesName: "energy", dataIndex: 0 })
        .length > 0
    )
    assert.deepEqual(
      axisHighlightsAtPoint(
        { ...spec, hidden: ["energy"] },
        { seriesName: "energy", dataIndex: 0 }
      ),
      []
    )
    assert.deepEqual(spec, before)
  })
}

test("parallel trip hover leaves headings and numeric ticks unchanged", () => {
  const spec = familySpec({
    type: "parallel",
    id: "energy",
    label: "Energy",
    dimensions: ["Distance", "Energy"],
    data: [{ name: "North", value: [1, 10] }],
  })
  assert.equal(axisLabelTarget(spec, "bottom", 1, 0), null)
  assert.equal(axisLabelTarget(spec, "left", "North", 0), null)
  assert.deepEqual(
    axisHighlightsAtPoint(spec, { seriesName: "energy", dataIndex: 0 }),
    []
  )
})

test("radar labels are not tooltip triggers; a visible polygon highlights all spokes", () => {
  const spec = {
    ...scalar(),
    series: scalar().series.map((series) => ({
      ...series,
      type: "radar" as const,
    })),
  }
  assert.equal(axisLabelTarget(spec, undefined, "Jan", 0), null)
  assert.equal(axisLabelTarget(spec, "bottom", "Jan", 0), null)
  assert.deepEqual(axisHighlightsAtPoint(spec, { name: "energy" }), [
    { value: "Jan" },
    { value: "Feb" },
    { value: "Jan" },
  ])
  assert.deepEqual(
    axisHighlightsAtPoint({ ...spec, hidden: ["energy"] }, { name: "energy" }),
    []
  )
})

test("keyboard targets list each shown Cartesian category in drawn order", () => {
  const spec = scalar()
  const before = structuredClone(spec)
  assert.deepEqual(
    keyboardTargets(spec).map(({ index }) => index),
    [0, 1, 2]
  )
  assert.deepEqual(keyboardTargets(spec)[2]?.target, {
    kind: "axis",
    axisDim: "x",
    value: 2,
  })
  assert.deepEqual(spec, before)
})

test("keyboard targets are empty without a tooltip, visible series, or category axis", () => {
  assert.deepEqual(keyboardTargets({ ...scalar(), tooltip: false }), [])
  assert.deepEqual(keyboardTargets({ ...scalar(), hidden: ["energy"] }), [])
  const pie = scalar()
  const pieSpec = {
    ...pie,
    series: pie.series.map((series) => ({ ...series, type: "pie" as const })),
  }
  assert.deepEqual(keyboardTargets(pieSpec), [])
})

for (const { side, back, forward } of [
  { side: "bottom", back: "ArrowLeft", forward: "ArrowRight" },
  { side: "left", back: "ArrowUp", forward: "ArrowDown" },
] as const) {
  test(`keyboard arrows on a ${side} category axis move, start from an end, and stop at the ends`, () => {
    const indices = [0, 2, 3]
    assert.deepEqual(keyboardAction(indices, null, forward, side), {
      kind: "show",
      index: 0,
    })
    assert.deepEqual(keyboardAction(indices, null, back, side), {
      kind: "show",
      index: 3,
    })
    assert.deepEqual(keyboardAction(indices, 0, forward, side), {
      kind: "show",
      index: 2,
    })
    assert.deepEqual(keyboardAction(indices, 2, back, side), {
      kind: "show",
      index: 0,
    })
    assert.deepEqual(keyboardAction(indices, 3, forward, side), {
      kind: "show",
      index: 3,
    })
    assert.deepEqual(keyboardAction(indices, 0, back, side), {
      kind: "show",
      index: 0,
    })
  })
}

test("keyboard Home, End and Escape act on any axis; other keys are unhandled", () => {
  const indices = [1, 4]
  assert.deepEqual(keyboardAction(indices, 4, "Home", "bottom"), {
    kind: "show",
    index: 1,
  })
  assert.deepEqual(keyboardAction(indices, 1, "End", "left"), {
    kind: "show",
    index: 4,
  })
  assert.deepEqual(keyboardAction(indices, 1, "Escape", "bottom"), {
    kind: "dismiss",
  })
  assert.equal(keyboardAction(indices, 1, "ArrowUp", "bottom"), null)
  assert.equal(keyboardAction(indices, 1, "ArrowRight", "left"), null)
  assert.equal(keyboardAction(indices, 1, "Enter", "bottom"), null)
  assert.equal(keyboardAction([], null, "Home", "bottom"), null)
})

const familyNames = (spec: ChartSpec) =>
  keyboardTargets(spec).map(({ target }) =>
    target.kind === "item" ? target.name : target.value
  )

test("keyboard targets follow each specialized chart's drawn category order", () => {
  const days = [
    { name: "Mon", value: [72, 78, 68, 82] },
    { name: "Tue", value: [78, 74, 70, 85] },
  ] as const
  assert.deepEqual(
    familyNames(
      familySpec({ type: "candlestick", id: "p", label: "P", data: days })
    ),
    ["Mon", "Tue"]
  )
  assert.deepEqual(
    familyNames(
      familySpec({
        type: "pictorialBar",
        id: "j",
        label: "J",
        data: [
          { name: "Inspection", value: 420 },
          { name: "Repair", value: 280 },
        ],
      })
    ),
    ["Inspection", "Repair"]
  )
  const ranges = familySpec({
    type: "custom",
    id: "w",
    label: "W",
    data: [
      { name: "North", value: [6, 12] },
      { name: "South", value: [7, 16] },
      { name: "Port", value: [5, 11] },
    ],
  })
  const before = structuredClone(ranges)
  assert.deepEqual(familyNames(ranges), ["Port", "South", "North"])
  assert.deepEqual(ranges, before)
  assert.deepEqual(
    familyNames(
      familySpec({
        type: "themeRiver",
        id: "s",
        label: "S",
        data: [
          { name: "A", time: 3, value: 1 },
          { name: "B", time: 1, value: 2 },
          { name: "A", time: 1, value: 3 },
        ],
      })
    ),
    [1, 3]
  )
})

test("keyboard targets skip hidden specialized items and charts without category labels", () => {
  const boxes = familySpec({
    type: "boxplot",
    id: "t",
    label: "T",
    data: [
      { name: "North", value: [25, 35, 45, 60, 85] },
      { name: "South", value: [20, 30, 40, 50, 70] },
      { name: "West", value: [30, 40, 55, 70, 100] },
    ],
  })
  assert.deepEqual(familyNames(boxes), ["North", "South", "West"])
  assert.deepEqual(familyNames({ ...boxes, hidden: ["South"] }), [
    "North",
    "West",
  ])
  assert.deepEqual(
    keyboardTargets(
      familySpec({
        type: "funnel",
        id: "f",
        label: "F",
        data: [{ name: "Visits", value: 10 }],
      })
    ),
    []
  )
})
