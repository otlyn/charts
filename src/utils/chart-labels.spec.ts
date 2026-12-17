import assert from "node:assert/strict"
import test from "node:test"

import {
  chartOption,
  PLOT_BLEED,
  stackBounds,
  stackedBarPieces,
  toSeriesSpec,
  valuePosition,
  type ChartSize,
  type ChartSpec,
  type ChartTheme,
  type SeriesInput,
} from "./chart-options"
import {
  defaultLabelSide,
  labelSide,
  pieAngles,
  seriesLabelAnchors,
  stackLabelAnchors,
  type SeriesLabelAnchor,
} from "./chart-labels"
import { echarts } from "./chart-theme"

const theme: ChartTheme = {
  palette: ["c1", "c2", "c3", "c4", "c5", "c6"],
  foreground: "fg",
  mutedForeground: "muted",
  grid: "grid",
  card: "card",
  background: "background",
  fontFamily: "sans",
}

const size: ChartSize = { width: 416, height: 216 }

const months = [
  { month: "January", desktop: 186, mobile: 80, net: -40 },
  { month: "February", desktop: 305, mobile: 200, net: 60 },
  { month: "March", desktop: 237, mobile: 120, net: -90 },
  { month: "April", desktop: 73, mobile: 190, net: 30 },
]

const browsers = [
  { browser: "Chrome", visitors: 275 },
  { browser: "Safari", visitors: 200 },
  { browser: "Firefox", visitors: 187 },
  { browser: "Edge", visitors: 3 },
  { browser: "Other", visitors: 90 },
]

const stages = [
  { name: "Cart", value: 420 },
  { name: "Visited", value: 1200 },
  { name: "Viewed", value: 860 },
  { name: "Bought", value: 180 },
]

const specOf = (
  rows: readonly object[],
  inputs: readonly SeriesInput[],
  overrides: Partial<ChartSpec> = {}
): ChartSpec => ({
  series: inputs.map((input, index) => toSeriesSpec(rows, input, index)),
  orientation: "vertical",
  hidden: [],
  grid: false,
  axis: false,
  tooltip: false,
  ...overrides,
})

const field = (
  type: "bar" | "line",
  value: string,
  extra: Partial<Extract<SeriesInput, { name: string }>> = {}
): SeriesInput => ({ type, name: "month", value, label: value, ...extra })

test("stack labels use visible net values at the positive edge of each stack", () => {
  const size = { width: 380, height: 260 }
  const rows = [
    { month: "Jan", a: 1, b: 10, c: -4, d: 5 },
    { month: "Feb", a: 0, b: 0, c: 0 },
    { month: "Mar", a: 4, c: -4 },
    { month: "Apr", a: 1, c: -4 },
    { month: "May", c: -4 },
    { month: "Jun" },
  ]
  const inputs = [
    field("bar", "a", { stack: "first", minSize: 20 }),
    field("bar", "b", { stack: "first" }),
    field("bar", "c", { stack: "first" }),
    field("bar", "d", { stack: "second" }),
  ]

  for (const orientation of ["vertical", "horizontal"] as const) {
    const spec = specOf(rows, inputs, { orientation })
    const owner = spec.series[0]!
    const anchors = stackLabelAnchors(spec, owner, size)
    assert.deepEqual(
      anchors.map(({ index, value }) => [index, value]),
      [
        [0, 7],
        [2, 0],
        [3, -3],
        [4, -4],
      ]
    )
    const [net] = anchors
    assert.equal(net?.share, 7 / 20)
    assert.equal(net?.id, "a")
    const [regular] = stackLabelAnchors(spec, owner, size, spec.series[2])
    assert.equal(regular?.id, "c")
    assert.equal(regular?.value, -4)
    assert.equal(regular?.share, 4 / 20)
    assert.equal(regular?.x, net?.x)
    assert.equal(regular?.y, net?.y)
    assert.equal(stackLabelAnchors(spec, owner, size, spec.series[1]).length, 1)
    assert.deepEqual(
      stackLabelAnchors(spec, spec.series[3]!, size).map(({ value }) => value),
      [5]
    )

    const { at: piecesAt } = stackedBarPieces(spec, owner, size)
    assert.ok(stackBounds(piecesAt(0)).high > 11)
    assert.equal(stackBounds(piecesAt(4)).high, 0)
    const position = valuePosition(spec, size)
    const length =
      (orientation === "vertical" ? size.height : size.width) - 2 * PLOT_BLEED
    for (const anchor of anchors) {
      const { high } = stackBounds(piecesAt(anchor.index))
      if (orientation === "vertical") {
        assert.equal(anchor.y, position(high) - 4 / length)
        assert.equal(anchor.dy, -1)
      } else {
        assert.equal(anchor.x, position(high) + 6 / length)
        assert.equal(anchor.dx, 1)
      }
    }

    const partiallyHidden = { ...spec, hidden: ["a", "c", "d"] }
    const visible = stackLabelAnchors(partiallyHidden, owner, size).filter(
      ({ hidden }) => !hidden
    )
    assert.deepEqual(
      visible.map(({ value, share }) => [value, share]),
      [[10, 1]]
    )
    assert.ok(
      stackLabelAnchors(
        { ...spec, hidden: ["a", "b", "c"] },
        owner,
        size
      ).every(({ hidden }) => hidden)
    )
  }
})

type Point = readonly [x: number, y: number]

type SeriesData = {
  count(): number
  getItemLayout(index: number): Record<string, unknown>
}

// ECharts, drawn without animation, for reading where it put each shape.
const drawn = <T>(
  spec: ChartSpec,
  read: (chart: {
    seriesData(index: number): SeriesData
    toPixel(point: Point): Point
  }) => T
): T => {
  const chart = echarts.init(null, undefined, { ssr: true, ...size })
  try {
    chart.setOption({
      ...chartOption(spec, theme, size, () => ""),
      animation: false,
    })
    const model = (
      chart as unknown as {
        getModel(): {
          getSeriesByIndex(index: number): { getData(): SeriesData }
        }
      }
    ).getModel()
    return read({
      seriesData: (index) => model.getSeriesByIndex(index).getData(),
      toPixel: (point) =>
        chart.convertToPixel({ gridIndex: 0 }, [...point]) as unknown as Point,
    })
  } finally {
    chart.dispose()
  }
}

// An anchor in the canvas' pixels. A cartesian plot is inset by the bleed.
const pixel = (
  anchor: SeriesLabelAnchor,
  bleed: number,
  canvas: ChartSize = size
): Point => {
  const width = canvas.width - 2 * bleed
  const height = canvas.height - 2 * bleed
  const reach = (anchor.radius * Math.min(width, height)) / 2
  const radians = (anchor.angle * Math.PI) / 180

  return [
    bleed + anchor.x * width + Math.sin(radians) * reach,
    bleed + anchor.y * height - Math.cos(radians) * reach,
  ]
}

const assertNear = (actual: Point, expected: Point, message: string) => {
  assert.ok(
    Math.abs(actual[0] - expected[0]) < 0.5 &&
      Math.abs(actual[1] - expected[1]) < 0.5,
    `${message}: got ${actual.map((value) => value.toFixed(2))}, expected ${expected.map((value) => value.toFixed(2))}`
  )
}

type Rect = { x: number; y: number; width: number; height: number }

const center = ({ x, y, width, height }: Rect): Point => [
  x + width / 2,
  y + height / 2,
]

test("side-by-side bar labels sit inside or past the top or right edge regardless of sign", () => {
  for (const orientation of ["vertical", "horizontal"] as const) {
    for (const hidden of [[], ["mobile"]]) {
      const spec = specOf(
        months,
        [field("bar", "net"), field("bar", "mobile")],
        { orientation, hidden }
      )
      const bars = drawn(spec, ({ seriesData }) =>
        spec.series.map((_, index) =>
          Array.from(
            { length: months.length },
            (_, point) =>
              seriesData(index).getItemLayout(point) as unknown as Rect
          )
        )
      )
      spec.series.forEach((series, index) => {
        if (hidden.includes(series.id as never)) {
          return
        }
        const inside = seriesLabelAnchors(spec, series.id, size, "inside")
        const outside = seriesLabelAnchors(spec, series.id, size, "outside")
        bars[index]!.forEach((bar, point) => {
          const label = `${orientation} ${series.id} ${point} hidden=${hidden}`
          assertNear(pixel(inside[point]!, PLOT_BLEED), center(bar), label)
          const plot = {
            width: size.width - 2 * PLOT_BLEED,
            height: size.height - 2 * PLOT_BLEED,
          }
          assertNear(
            [
              inside[point]!.width * plot.width,
              inside[point]!.height * plot.height,
            ],
            [Math.abs(bar.width), Math.abs(bar.height)],
            `${label} size`
          )
          const end: Point =
            orientation === "vertical"
              ? [bar.x + bar.width / 2, Math.min(bar.y, bar.y + bar.height) - 4]
              : [Math.max(bar.x, bar.x + bar.width) + 6, bar.y + bar.height / 2]
          assertNear(pixel(outside[point]!, PLOT_BLEED), end, label)
          assert.equal(outside[point]!.value, series.values[point])
          assert.deepEqual(
            [outside[point]!.dx, outside[point]!.dy],
            orientation === "vertical" ? [0, -1] : [1, 0]
          )
        })
      })
    }
  }
})

test("a hidden series' labels are hidden, and sit where its bars would be", () => {
  const spec = specOf(months, [field("bar", "desktop"), field("bar", "mobile")])
  const shown = seriesLabelAnchors(spec, "mobile", size, "inside")
  const hidden = seriesLabelAnchors(
    { ...spec, hidden: ["mobile"] },
    "mobile",
    size,
    "inside"
  )

  assert.ok(shown.every((anchor) => !anchor.hidden))
  assert.ok(hidden.every((anchor) => anchor.hidden))
  assert.deepEqual(
    hidden.map(({ x, y }) => [x, y]),
    shown.map(({ x, y }) => [x, y])
  )
})

test("stacked bar labels follow their segments, below zero too, and a hidden segment collapses", () => {
  for (const hidden of [[], ["mobile"]]) {
    const spec = specOf(
      months,
      ["desktop", "mobile", "net"].map((value) =>
        field("bar", value, { stack: "a", minSize: 0 })
      ),
      { hidden }
    )
    // Each segment's ends, stacked as ECharts is given them.
    const ends = (point: number) => {
      const row = months[point]!
      const values = spec.series.map((series) =>
        hidden.includes(series.id as never)
          ? 0
          : (row[series.id as keyof typeof row] as number)
      )
      return values.map((value, index) => {
        const base = values
          .slice(0, index)
          .filter((other) => other < 0 === value < 0)
          .reduce((total, other) => total + other, 0)
        return [base, base + value] as const
      })
    }
    drawn(spec, ({ toPixel }) =>
      spec.series.forEach((series, index) => {
        const inside = seriesLabelAnchors(spec, series.id, size, "inside")
        const outside = seriesLabelAnchors(spec, series.id, size, "outside")
        months.forEach((_, point) => {
          const [from, to] = ends(point)[index]!
          const label = `${series.id} ${point} hidden=${hidden}`
          assertNear(
            pixel(inside[point]!, PLOT_BLEED),
            toPixel([point, (from + to) / 2]),
            label
          )
          const [x, y] = toPixel([point, to])
          const sign = to < from ? -1 : 1
          assertNear(
            pixel(outside[point]!, PLOT_BLEED),
            [x, y - sign * 4],
            label
          )
          assert.equal(outside[point]!.dy, -sign)
          assert.equal(
            inside[point]!.hidden,
            hidden.includes(series.id as never)
          )
        })
      })
    )
  }
})

test("line labels sit on their points, stacked as ECharts stacks them", () => {
  const spec = specOf(months, [
    field("line", "desktop", { stack: "a", areaStyle: true }),
    field("line", "mobile", { stack: "a", areaStyle: true }),
    field("line", "net"),
  ])
  drawn(spec, ({ toPixel }) => {
    const stacked = [
      months.map(({ desktop }) => desktop),
      months.map(({ desktop, mobile }) => desktop + mobile),
      months.map(({ net }) => net),
    ]
    spec.series.forEach((series, index) => {
      const inside = seriesLabelAnchors(spec, series.id, size, "inside")
      const outside = seriesLabelAnchors(spec, series.id, size)
      months.forEach((_, point) => {
        const at = toPixel([point, stacked[index]![point]!])
        assertNear(pixel(inside[point]!, PLOT_BLEED), at, series.id)
        assertNear(pixel(outside[point]!, PLOT_BLEED), at, series.id)
        assert.equal(outside[point]!.value, series.values[point])
      })
    })
  })
})

test("pie angles share a shorter sweep, as ECharts does", () => {
  assert.deepEqual(pieAngles([1, 1, 2], 0, undefined, 180), [
    { start: 0, angle: 45 },
    { start: 45, angle: 45 },
    { start: 90, angle: 90 },
  ])
  // ECharts finds the slices to raise by spreading the values over a full
  // turn, then shares what is left of the sweep by value.
  const raised = pieAngles([1, 99], 36, undefined, 180)
  assert.equal(raised[0]!.angle, 36)
  assert.ok(Math.abs(raised[1]!.angle - 144) < 1e-9)
  // A rose by area is shared by value too, over a shorter sweep.
  assert.deepEqual(
    pieAngles([1, 3], 0, "area", 180).map(({ angle }) => angle),
    [45, 135]
  )
})

test("pie angles raise slices to the minimum angle and share the rest", () => {
  assert.deepEqual(pieAngles([1, 1, 2], 0), [
    { start: 0, angle: 90 },
    { start: 90, angle: 90 },
    { start: 180, angle: 180 },
  ])
  // A hidden slice sits, at no size, where it would start.
  assert.deepEqual(
    pieAngles([1, null, 3], 0).map(({ start, angle }) => [start, angle]),
    [
      [0, 90],
      [90, 0],
      [90, 270],
    ]
  )
  const raised = pieAngles([1, 99], 36)
  assert.equal(raised[0]!.angle, 36)
  assert.ok(Math.abs(raised[1]!.angle - 324) < 1e-9)
  assert.deepEqual(
    pieAngles([1, 4], 0, "area").map(({ angle }) => angle),
    [180, 180]
  )
})

test("pie labels sit in the middle of each slice, as ECharts lays them out", () => {
  const pie = (extra: Partial<Extract<SeriesInput, { name: string }>> = {}) =>
    ({
      type: "pie",
      name: "browser",
      value: "visitors",
      label: "Visitors",
      ...extra,
    }) as const
  for (const [input, hidden] of [
    [pie(), []],
    [pie({ radius: ["50%", "80%"] }), ["Safari"]],
    [pie({ roseType: "radius" }), []],
    [pie({ minSize: 0 }), ["Chrome", "Other"]],
    // Over a sweep: a half donut over the top, with a slice raised to the
    // minimum angle; a sweep off to one side; and a rose over a half turn,
    // whose slices ECharts shares by value.
    [pie({ radius: ["50%", "80%"], angle: [-90, 90] }), []],
    [pie({ angle: [30, 300] }), ["Safari"]],
    [pie({ roseType: "area", angle: [0, 180] }), []],
    [pie({ radius: ["50%", "80%"], angle: [-120, 120] }), ["Chrome"]],
  ] as const) {
    const spec = specOf(browsers, [input], { hidden })
    const slices = drawn(spec, ({ seriesData }) => {
      const data = seriesData(0)
      return Array.from(
        { length: data.count() },
        (_, index) =>
          data.getItemLayout(index) as {
            startAngle: number
            endAngle: number
            r: number
            r0: number
            cx: number
            cy: number
          }
      )
    })
    const inside = seriesLabelAnchors(spec, "visitors", size)
    const outside = seriesLabelAnchors(spec, "visitors", size, "outside")
    const shown = inside.filter(({ hidden }) => !hidden)
    assert.equal(slices.length, shown.length)
    slices.forEach((slice, index) => {
      const anchor = shown[index]!
      const middle = (slice.startAngle + slice.endAngle) / 2
      const at = (radius: number): Point => [
        slice.cx + Math.cos(middle) * radius,
        slice.cy + Math.sin(middle) * radius,
      ]
      const label = `${JSON.stringify(input)} ${anchor.id}`
      assertNear(pixel(anchor, 0), at((slice.r + slice.r0) / 2), label)
      const out = outside.find(({ id }) => id === anchor.id)!
      assertNear(pixel(out, 0), at(slice.r + 6), label)
      assert.ok(Math.abs(out.dx - Math.cos(middle)) < 1e-6, label)
      assert.ok(Math.abs(out.dy - Math.sin(middle)) < 1e-6, label)
    })
    assert.deepEqual(
      inside.filter(({ hidden }) => hidden).map(({ id }) => id),
      hidden
    )
  }
})

type TreeNode = {
  name: string
  viewChildren?: readonly TreeNode[]
  getLayout(): Rect | null
}

test("treemap labels sit in the middle of each drawn tile, nested or hidden", () => {
  const flat = [
    { name: "Chrome", value: 275 },
    { name: "Safari", value: 200 },
    { name: "Firefox", value: 187 },
    { name: "Edge", value: 173 },
    { name: "Other", value: 90 },
    // Too small to draw at this size; ECharts drops it.
    { name: "Tiny", value: 0.01 },
  ]
  const nested = [
    {
      name: "Chrome",
      children: [
        { name: "Chrome - Jan", value: 90 },
        { name: "Chrome - Feb", value: 120 },
        { name: "Chrome - Mar", value: 65 },
      ],
    },
    {
      name: "Safari",
      children: [
        { name: "Safari - Jan", value: 80 },
        { name: "Safari - Feb", value: 80 },
      ],
    },
    { name: "Edge", value: 173 },
  ]
  for (const [data, hidden] of [
    [flat, []],
    [flat, ["Safari"]],
    [nested, []],
    [nested, ["Edge"]],
  ] as const) {
    const spec = specOf([], [{ type: "treemap", id: "t", label: "T", data }], {
      hidden,
    })
    const tiles = drawn(spec, ({ seriesData }) => {
      const root = (seriesData(0) as unknown as { tree: { root: TreeNode } })
        .tree.root
      const walk = (
        node: TreeNode,
        x: number,
        y: number
      ): readonly { name: string; rect: Rect }[] => {
        const layout = node.getLayout()!
        const rect = { ...layout, x: x + layout.x, y: y + layout.y }
        const children = node.viewChildren ?? []
        return children.length > 0
          ? children.flatMap((child) => walk(child, rect.x, rect.y))
          : [{ name: node.name, rect }]
      }
      return walk(root, 0, 0)
    })
    const anchors = seriesLabelAnchors(spec, "t", size)
    const shown = anchors.filter((anchor) => !anchor.hidden)
    assert.ok(tiles.length >= 3)
    assert.ok(!shown.some(({ name }) => name === "Tiny"))
    assert.deepEqual(
      shown.map(({ name }) => name).sort(),
      tiles.map(({ name }) => name).sort(),
      `tiles for hidden=${hidden}`
    )
    tiles.forEach(({ name, rect }) => {
      const anchor = shown.find((item) => item.name === name)!
      const label = `${name} hidden=${hidden}`
      assertNear(pixel(anchor, 0), center(rect), label)
      assertNear(
        [anchor.width * size.width, anchor.height * size.height],
        [rect.width, rect.height],
        `${label} size`
      )
    })
    const ids = new Set(anchors.map(({ id }) => id))
    assert.ok([...ids].every((id) => data.some((node) => node.name === id)))
    assert.deepEqual(
      [...new Set(anchors.filter((a) => a.hidden).map(({ id }) => id))],
      hidden
    )
  }
})

test("funnel and pile labels sit in the middle of each stage, or beside it", () => {
  for (const type of ["funnel", "pile"] as const) {
    for (const hidden of [[], ["Viewed"], ["Visited", "Bought"]]) {
      const spec = specOf(
        [],
        [{ type, id: "conversion", label: "Visitors", data: stages }],
        { hidden }
      )
      const quads = drawn(spec, ({ seriesData }) => {
        const data = seriesData(0)
        return Array.from({ length: data.count() }, (_, index) => {
          const { points } = data.getItemLayout(index) as {
            points: readonly Point[]
          }
          return points
        })
      })
      const ordered = type === "pile" ? [...quads].reverse() : quads
      const inside = seriesLabelAnchors(spec, "conversion", size)
      const outside = seriesLabelAnchors(spec, "conversion", size, "outside")
      assert.deepEqual(
        inside.map(({ name }) => name),
        ["Visited", "Viewed", "Cart", "Bought"]
      )
      inside.forEach((anchor, position) => {
        const [a, b, c, d] = ordered[position]!
        const middle: Point = [
          (a![0] + b![0] + c![0] + d![0]) / 4,
          (a![1] + b![1] + c![1] + d![1]) / 4,
        ]
        const label = `${type} ${anchor.name} hidden=${hidden}`
        assertNear(pixel(anchor, 0), middle, label)
        const right = (b![0] + c![0]) / 2
        assertNear(pixel(outside[position]!, 0), [right + 6, middle[1]], label)
        assert.equal(anchor.hidden, hidden.includes(anchor.name as never))
      })
    }
  }
})

test("shares compare each value with its category, the shown slices, or the widest stage", () => {
  const bars = specOf(months, [field("bar", "desktop"), field("bar", "mobile")])
  assert.equal(
    seriesLabelAnchors(bars, "mobile", size)[0]!.share,
    80 / (186 + 80)
  )
  assert.equal(
    seriesLabelAnchors({ ...bars, hidden: ["desktop"] }, "mobile", size)[0]!
      .share,
    1
  )
  const pie = specOf(
    browsers,
    [{ type: "pie", name: "browser", value: "visitors", label: "V" }],
    { hidden: ["Chrome"] }
  )
  const slices = seriesLabelAnchors(pie, "visitors", size)
  assert.equal(slices[1]!.share, 200 / (200 + 187 + 3 + 90))
  assert.equal(slices[0]!.share, 275 / (275 + 200 + 187 + 3 + 90))
  const funnel = specOf(
    [],
    [{ type: "funnel", id: "f", label: "F", data: stages }],
    { hidden: ["Visited"] }
  )
  assert.deepEqual(
    seriesLabelAnchors(funnel, "f", size).map(({ name, share }) => [
      name,
      share,
    ]),
    [
      ["Visited", 1],
      ["Viewed", 1],
      ["Cart", 420 / 860],
      ["Bought", 180 / 860],
    ]
  )
})

test("labels default outside on bar and line charts and inside slices and stages", () => {
  assert.equal(
    defaultLabelSide(specOf(months, [field("bar", "desktop")])),
    "outside"
  )
  assert.equal(
    defaultLabelSide(
      specOf(browsers, [
        { type: "pie", name: "browser", value: "visitors", label: "V" },
      ])
    ),
    "inside"
  )
  assert.equal(
    defaultLabelSide(
      specOf([], [{ type: "pile", id: "p", label: "P", data: stages }])
    ),
    "inside"
  )
})

test("treemap labels are always inside their tiles", () => {
  const treemap = specOf(
    [],
    [{ type: "treemap", id: "t", label: "T", data: [{ name: "A", value: 1 }] }]
  )
  const bars = specOf(months, [field("bar", "desktop")])
  assert.equal(labelSide(treemap, "t", "outside"), "inside")
  assert.equal(labelSide(bars, "desktop"), "outside")
  assert.equal(labelSide(bars, "desktop", "inside"), "inside")
})

test("series without labels yet have none", () => {
  const radar = specOf(months, [
    { type: "radar", name: "month", value: "desktop", label: "D" },
  ])
  assert.deepEqual(seriesLabelAnchors(radar, "desktop", size), [])
  assert.deepEqual(seriesLabelAnchors(radar, "missing", size), [])
})

test("sunburst labels track sorted sectors and keep the original rings when branches hide", () => {
  const data = [
    { name: "Shallow", value: 2 },
    {
      name: "Deep",
      children: [
        { name: "First", value: 3 },
        { name: "Second", value: 3 },
        { name: "Zero", value: 0 },
      ],
    },
  ]
  const spec = specOf([], [{ type: "sunburst", id: "s", label: "S", data }])
  const inside = seriesLabelAnchors(spec, "s", size)
  const outside = seriesLabelAnchors(spec, "s", size, "outside")
  assert.deepEqual(
    inside.map(({ name, angle }) => [name, angle]),
    [
      ["Deep", 135],
      ["First", 67.5],
      ["Second", 202.5],
      ["Shallow", 315],
    ]
  )
  assert.deepEqual(
    outside.map(({ name }) => name),
    ["First", "Second", "Shallow"]
  )
  assert.ok(outside.every(({ radius }) => radius > 0.9))
  const [shallow] = seriesLabelAnchors({ ...spec, hidden: ["Deep"] }, "s", size)
  assert.equal(shallow?.angle, 180)
  assert.equal(
    shallow?.radius,
    inside.find(({ name }) => name === "Shallow")?.radius
  )
})

test("anchors don't change the spec they read", () => {
  const spec = specOf(months, [field("bar", "desktop", { stack: "a" })], {
    hidden: ["desktop"],
  })
  const snapshot = JSON.stringify(spec)
  seriesLabelAnchors(spec, "desktop", size, "outside")
  assert.equal(JSON.stringify(spec), snapshot)
})
