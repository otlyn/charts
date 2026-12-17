import { color } from "echarts/core"
import assert from "node:assert/strict"
import test from "node:test"
import {
  arrowHead,
  FLOW_EMPHASIS_OPACITY,
  flowGroup,
  gaugeClips,
  gaugeClosed,
  gaugeRing,
  gaugeSegments,
  paddedCircle,
  STREAMGRAPH_INSET,
  streamgraphCursorDots,
  streamgraphStretch,
  type ChartDatum,
  type FamilySeriesInput,
} from "./chart-families"
import {
  chartItems,
  chartLayout,
  chartOption,
  clickedItem,
  hoveredItem,
  isAllHidden,
  legendEmphasis,
  tooltipPayload,
  toSeriesSpec,
  type ChartSpec,
  type ChartTheme,
  type Ring,
  type TooltipItem,
} from "./chart-options"
import { echarts } from "./chart-theme"
import { chartMotion } from "./chart-motion"
import { treemapBranch } from "./chart-treemap"

const theme: ChartTheme = {
  palette: ["#123456", "#654321", "#345678", "#876543", "#456789", "#987654"],
  foreground: "#111111",
  mutedForeground: "#555555",
  grid: "#eeeeee",
  card: "#ffffff",
  background: "#fafafa",
  fontFamily: "sans-serif",
}
const named = [
  { name: "A", value: 10 },
  { name: "B", value: 20 },
]
const base = { id: "visitors", label: "Visitors" }
const hierarchy = [
  { name: "A", children: [{ name: "A1", value: 10 }] },
  { name: "B", value: 20 },
]
const links = [{ source: "A", target: "B", value: 5 }]
const inputs: readonly FamilySeriesInput[] = [
  { ...base, type: "scatter", data: [{ name: "January", value: [1, 10] }] },
  {
    ...base,
    type: "effectScatter",
    data: [{ name: "January", value: [1, 10] }],
  },
  { ...base, type: "boxplot", data: [{ name: "A", value: [1, 2, 3, 4, 5] }] },
  {
    ...base,
    type: "candlestick",
    data: [{ name: "January", value: [10, 15, 5, 20] }],
  },
  {
    ...base,
    type: "heatmap",
    data: [{ name: "A", value: [0, 0, 10] }],
    xLabels: ["January"],
    yLabels: ["A"],
  },
  { ...base, type: "tree", data: hierarchy },
  { ...base, type: "treemap", data: hierarchy },
  { ...base, type: "sunburst", data: hierarchy },
  { ...base, type: "graph", data: named, links },
  { ...base, type: "sankey", data: named, links },
  { ...base, type: "chord", data: named, links },
  { ...base, type: "funnel", data: named },
  { ...base, type: "pile", data: named },
  { ...base, type: "pictorialBar", data: named },
  { ...base, type: "gauge", data: named, max: 100 },
  {
    ...base,
    type: "map",
    data: named,
    map: {
      name: "test-regions",
      geoJSON: { type: "FeatureCollection", features: [] },
    },
  },
  {
    ...base,
    type: "lines",
    data: [
      {
        name: "A",
        value: 5,
        coords: [
          [0, 0],
          [1, 1],
        ],
      },
    ],
  },
  {
    ...base,
    type: "parallel",
    data: [{ name: "A", value: [10, 20] }],
    dimensions: ["January", "February"],
  },
  {
    ...base,
    type: "themeRiver",
    data: [
      { name: "A", time: 1704067200000, value: 10 },
      { name: "A", time: 1706745600000, value: 20 },
    ],
  },
  { ...base, type: "custom", data: [{ name: "A", value: [10, 20] }] },
]
const specOf = (
  input: FamilySeriesInput,
  hidden: readonly string[] = []
): ChartSpec => ({
  series: [toSeriesSpec([], input, 0)],
  hidden,
  orientation: "vertical",
  tooltip: true,
  axis: false,
  grid: false,
})
const seriesOf = (spec: ChartSpec) => {
  const { series } = chartOption(
    spec,
    theme,
    { width: 400, height: 300 },
    () => "tooltip"
  )
  assert.ok(Array.isArray(series))
  assert.ok(series[0])
  return series[0]
}

test("treemap legend IDs do not select or hide a namesake descendant", () => {
  const input = {
    ...base,
    type: "treemap",
    data: [
      { name: "A", children: [{ name: "B", value: 10 }] },
      { name: "B", value: 20 },
    ],
  } as const
  assert.equal(treemapBranch(specOf(input), "B"), "B")
  assert.equal(
    hoveredItem(specOf(input), {
      seriesName: base.id,
      name: "B",
      treeAncestors: [{ name: "" }, { name: "A" }, { name: "B" }],
    }),
    "A"
  )
  const hidden = specOf(input, ["B"])
  assert.equal(treemapBranch(hidden, "B"), null)
  assert.deepEqual(
    nodeColors(seriesOf(hidden).data as readonly ColoredNode[]),
    [
      ["A", first],
      ["B", first],
    ]
  )
})

for (const input of inputs) {
  test(`${input.type} builds its native family using immutable typed data and the shared theme`, () => {
    const snapshot = JSON.stringify(input)
    const spec = specOf(input)
    assert.equal(chartLayout(spec), "specialized")
    const option = chartOption(
      spec,
      theme,
      { width: 400, height: 300 },
      () => "tooltip"
    )
    // The heatmap draws its cells and the gauge its rings itself, so rows and
    // rings can glide when one hides; a pile is ECharts' funnel drawn
    // bottom-up.
    assert.equal(
      seriesOf(spec).type,
      input.type === "heatmap" ||
        input.type === "gauge" ||
        input.type === "pictorialBar"
        ? "custom"
        : input.type === "pile"
          ? "funnel"
          : input.type
    )
    assert.equal(option.textStyle?.fontFamily, theme.fontFamily)
    const allHidden = { ...spec, hidden: chartItems(spec).map(({ id }) => id) }
    assert.equal(isAllHidden(allHidden), true)
    // Only a gauge still draws, keeping its track; see the gauge tests.
    const { series: remaining } = chartOption(
      allHidden,
      theme,
      { width: 400, height: 300 },
      () => ""
    )
    assert.ok(Array.isArray(remaining))
    assert.equal(remaining.length, input.type === "gauge" ? 1 : 0)
    assert.equal(JSON.stringify(input), snapshot)
    if (input.type !== "map") {
      const chart = echarts.init(null, undefined, {
        renderer: "svg",
        ssr: true,
        width: 400,
        height: 300,
      })
      try {
        chart.setOption({ ...option, animation: false })
        assert.match(chart.renderToSVGString(), /<svg/)
        chart.setOption(
          {
            ...chartOption(
              allHidden,
              theme,
              { width: 400, height: 300 },
              () => ""
            ),
            animation: false,
          },
          { notMerge: true }
        )
        assert.match(chart.renderToSVGString(), /<svg/)
      } finally {
        chart.dispose()
      }
    }
  })
}

test("streamgraph bands use distinct stable theme colors rather than one series color", () => {
  const names = ["A", "B", "C", "D", "E", "F"]
  const input: FamilySeriesInput = {
    ...base,
    type: "themeRiver",
    data: names.flatMap((name, index) =>
      [0, 1, 2].map((month) => ({
        name,
        time: Date.UTC(2024, month, 1),
        value: 10 + index * 5 + month,
      }))
    ),
  }
  const snapshot = JSON.stringify(input)
  for (const hidden of [[], ["A", "C"], names.slice(0, -1), []]) {
    const spec = specOf(input, hidden)
    const series = seriesOf(spec)
    assert.ok(series.type === "themeRiver")
    const expected = names.flatMap((name, index) =>
      hidden.includes(name) ? [] : [theme.palette[index]!]
    )
    assert.equal(series.itemStyle?.color, undefined)
    assert.deepEqual(series.itemStyle, {
      borderColor: theme.card,
      borderWidth: 4,
    })
    assert.deepEqual(series.color, expected)
    const chart = echarts.init(null, undefined, {
      renderer: "svg",
      ssr: true,
      width: 400,
      height: 300,
    })
    try {
      chart.setOption({
        ...chartOption(spec, theme, { width: 400, height: 300 }, () => ""),
        animation: false,
      })
      const palette = theme.palette.map((value) =>
        color.parse(value)!.join(",")
      )
      const painted = [
        ...chart
          .renderToSVGString()
          .matchAll(/<path\b[^>]*\bfill="([^"]+)"[^>]*>/g),
      ]
        .map(([, fill]) => color.parse(fill!)?.join(","))
        .filter((fill) => fill && palette.includes(fill))
      assert.deepEqual(
        painted,
        expected.map((value) => color.parse(value)!.join(","))
      )
    } finally {
      chart.dispose()
    }
  }
  assert.equal(JSON.stringify(input), snapshot)
})

test("streamgraph monthly tooltips include visible original observations in legend order", () => {
  const january = Date.UTC(2024, 0, 1)
  const february = Date.UTC(2024, 1, 1)
  const input: FamilySeriesInput = {
    ...base,
    type: "themeRiver",
    data: [
      { name: "A", time: january, value: 10 },
      { name: "A", time: february, value: 20 },
      { name: "B", time: january, value: 30 },
      { name: "B", time: february, value: 40 },
      { name: "C", time: january, value: 50 },
    ],
  }
  const snapshot = JSON.stringify(input)
  for (const hidden of [[], ["A"], ["A", "B", "C"], []]) {
    const spec = specOf(input, hidden)
    for (const [time, label] of [
      [january, "Jan"],
      [february, "Feb"],
    ] as const) {
      for (const name of ["A", "B", "C"]) {
        const params = {
          seriesName: base.id,
          name,
          axisValueLabel: new Date(time).toISOString(),
          value: [time, 0, name],
        }
        const expected: TooltipItem[] = ["A", "B", "C"].flatMap(
          (name, color) => {
            const point: (ChartDatum & { time: number }) | undefined =
              input.data.find(
                (point) => point.name === name && point.time === time
              )
            return point && !hidden.includes(name)
              ? [
                  {
                    id: name,
                    label: name,
                    value: point.value,
                    color: `var(--chart-${color + 1})`,
                  },
                ]
              : []
          }
        )
        assert.deepEqual(
          tooltipPayload(spec, [params], time),
          expected.length
            ? {
                title: label,
                items: expected,
              }
            : { items: [] }
        )
      }
    }
  }
  assert.equal(JSON.stringify(input), snapshot)
})

test("streamgraph cursor dots use native band centers, original colors and the snapped month", () => {
  const items = chartItems(
    specOf({
      ...base,
      type: "themeRiver",
      data: [
        { name: "A", time: 1000, value: 10 },
        { name: "B", time: 1000, value: 20 },
        { name: "C", time: 1000, value: 0 },
      ],
    })
  )
  const points = [
    { name: "A", time: 1000, x: 20.9, y0: 40, height: 10 },
    { name: "B", time: 1000, x: 20.9, y0: 50, height: 20 },
    { name: "C", time: 1000, x: 20.9, y0: 70, height: 0 },
    { name: "A", time: 2000, x: 40.1, y0: 30, height: 30 },
    { name: "B", time: 2000, x: 40.1, y0: 60, height: 40 },
  ]
  const snapshot = JSON.stringify({ items, points })
  assert.deepEqual(streamgraphCursorDots(items, points, 1000), [
    { id: "A", color: 0, x: 21.5, y: 45 },
    { id: "B", color: 1, x: 21.5, y: 60 },
  ])
  assert.deepEqual(
    streamgraphCursorDots(
      items,
      points.filter(({ name }) => name !== "A"),
      2000
    ),
    [{ id: "B", color: 1, x: 40.5, y: 80 }]
  )
  assert.deepEqual(streamgraphCursorDots(items, points, 3000), [])
  assert.equal(JSON.stringify({ items, points }), snapshot)
})

test("streamgraph bands widen by exactly one pixel over their time axis", () => {
  const axis = chartOption(
    specOf({
      ...base,
      type: "themeRiver",
      data: [
        { name: "A", time: 1000, value: 10 },
        { name: "A", time: 2000, value: 20 },
      ],
    }),
    theme,
    { width: 400, height: 300 },
    () => ""
  ).singleAxis
  assert.ok(axis && !Array.isArray(axis))
  assert.deepEqual(
    [axis.left, axis.right, axis.top, axis.bottom],
    [
      STREAMGRAPH_INSET.left,
      STREAMGRAPH_INSET.right,
      STREAMGRAPH_INSET.top,
      STREAMGRAPH_INSET.bottom,
    ]
  )
  const span = 637 - STREAMGRAPH_INSET.left - STREAMGRAPH_INSET.right
  assert.ok(Math.abs(span * streamgraphStretch(637) - (span + 1)) < 1e-9)
  // Before the plot has a size, nothing is stretched.
  assert.equal(streamgraphStretch(0), 1)
  assert.equal(streamgraphStretch(32), 1)
})

test("streamgraph bands leave hover to CSS, without native labels or lifting", () => {
  const input: FamilySeriesInput = {
    ...base,
    type: "themeRiver",
    data: [
      { name: "A", time: 1000, value: 10 },
      { name: "A", time: 2000, value: 20 },
      { name: "B", time: 1000, value: 30 },
      { name: "B", time: 2000, value: 40 },
    ],
  }
  const series = seriesOf(specOf(input))
  assert.ok(series.type === "themeRiver")
  assert.equal(series.label?.show, false)
  assert.equal(series.emphasis?.disabled, true)
  // Legend and plot hover find a band by its palette color.
  assert.deepEqual(legendEmphasis(specOf(input), "B"), {
    kind: "band",
    color: 1,
  })
  assert.equal(legendEmphasis(specOf(input, ["B"]), "B"), null)
})

test("native area strokes at zero and the maximum retain a full pixel on each side", () => {
  const rows = [
    { month: "Jan", floor: 0, cap: 100 },
    { month: "Feb", floor: 0, cap: 100 },
  ]
  const spec: ChartSpec = {
    series: ["floor", "cap"].map((value, index) =>
      toSeriesSpec(
        rows,
        {
          type: "line",
          name: "month",
          value,
          label: value,
          areaStyle: true,
          stack: "total",
        },
        index
      )
    ),
    orientation: "vertical",
    hidden: [],
    grid: true,
    axis: true,
    tooltip: true,
  }
  const chart = echarts.init(null, undefined, {
    renderer: "svg",
    ssr: true,
    width: 400,
    height: 300,
  })
  try {
    chart.setOption({
      ...chartOption(spec, theme, { width: 400, height: 300 }, () => ""),
      animation: false,
    })
    const svg = chart.renderToSVGString()
    const centers = [...svg.matchAll(/<path[^>]+stroke-width="2"[^>]*>/g)].map(
      (match) => Number(match[0].match(/d="M[\d.]+ ([\d.]+)/)?.[1])
    )
    assert.deepEqual(
      centers.sort((a, b) => a - b),
      [9, 291]
    )
    assert.ok(centers.every((y) => y - 1 >= 8 && y + 1 <= 292))
  } finally {
    chart.dispose()
  }
})

test("native streamgraph band indexes identify their own hover and click observation", () => {
  const names = ["A", "B", "C", "D", "E", "F"]
  const input: FamilySeriesInput = {
    ...base,
    type: "themeRiver",
    data: names.flatMap((name, index) =>
      [0, 1, 2].map((month) => ({
        name,
        time: Date.UTC(2024, month, 1),
        value: 10 + index * 5 + month,
      }))
    ),
  }
  const snapshot = JSON.stringify(input)
  for (const hidden of [[], ["A", "C"], names.slice(0, -1), []]) {
    const spec = specOf(input, hidden)
    const series = seriesOf(spec)
    assert.ok(series.type === "themeRiver")
    const visible = names.filter((name) => !hidden.includes(name))
    for (const [index, name] of visible.entries()) {
      const row: unknown = series.data?.[index]
      assert.ok(Array.isArray(row))
      assert.equal(row[2], name)
      const observation: (ChartDatum & { time: number }) | undefined =
        input.data.find((datum) => datum.name === name)
      assert.ok(observation)
      const params = {
        seriesName: base.id,
        dataIndex: index,
        name,
        value: row,
      }
      assert.equal(hoveredItem(spec, params), name)
      const clicked = clickedItem(spec, params)
      assert.equal(clicked?.id, name)
      assert.equal(clicked?.value, observation.value)
      assert.equal(clicked?.index, input.data.indexOf(observation))
    }
    assert.deepEqual(
      series.data?.map((row) => JSON.stringify(row)).sort(),
      input.data
        .filter(({ name }) => !hidden.includes(name))
        .map(({ time, value, name }) => JSON.stringify([time, value, name]))
        .sort()
    )
  }
  assert.equal(JSON.stringify(input), snapshot)
})

test("streamgraph compound grid and tooltip parts control visible native gridlines and cursor", () => {
  const input: FamilySeriesInput = {
    ...base,
    type: "themeRiver",
    data: [
      { name: "A", time: 1000, value: 10 },
      { name: "B", time: 1000, value: 20 },
      { name: "A", time: 2000, value: 15 },
      { name: "B", time: 2000, value: 25 },
    ],
  }
  for (const enabled of [true, false]) {
    const option = chartOption(
      { ...specOf(input), axis: enabled, grid: enabled, tooltip: enabled },
      theme,
      { width: 400, height: 300 },
      () => ""
    )
    const axis = option.singleAxis
    assert.ok(axis && !Array.isArray(axis))
    assert.equal(axis.z, 3)
    assert.equal(axis.splitLine?.show, enabled)
    assert.deepEqual(axis.splitLine?.lineStyle, {
      color: theme.grid,
      type: "dashed",
      opacity: 1,
    })
    assert.deepEqual(axis.axisPointer, {
      show: enabled,
      type: "line",
      triggerTooltip: true,
      triggerEmphasis: false,
      snap: true,
      animation: true,
      label: { show: false },
      z: 4,
      lineStyle: {
        color: theme.foreground,
        opacity: 0.5,
        type: [4, 4],
        width: 1,
      },
    })
    assert.ok(option.tooltip && !Array.isArray(option.tooltip))
    assert.equal(option.tooltip.trigger, "axis")
    assert.equal(option.useUTC, true)
  }
})

test("streamgraph click values follow pointer time rather than the band's first row", () => {
  const input: FamilySeriesInput = {
    ...base,
    type: "themeRiver",
    data: [
      { name: "A", time: 1000, value: 10 },
      { name: "A", time: 3000, value: 30 },
      { name: "B", time: 1000, value: 100 },
      { name: "B", time: 2000, value: 200 },
      { name: "B", time: 3000, value: 300 },
    ],
  }
  const spec = specOf(input)
  for (const [name, time, value, index] of [
    ["A", 1100, 10, 0],
    ["A", 2900, 30, 1],
    ["B", 1100, 100, 2],
    ["B", 2100, 200, 3],
    ["B", 2900, 300, 4],
  ] as const) {
    const params = {
      seriesName: base.id,
      name,
      dataIndex: name === "A" ? 0 : 1,
      value: [1000, name === "A" ? 10 : 100, name],
    }
    assert.equal(clickedItem(spec, params, time)?.value, value)
    assert.equal(clickedItem(spec, params, time)?.index, index)
  }
})

test("family item legends retain colors and do not change source data when filtered", () => {
  const input: FamilySeriesInput = { ...base, type: "funnel", data: named }
  const spec = specOf(input, ["A"])
  assert.deepEqual(chartItems(spec), [
    { id: "A", label: "A", color: 0, value: 10 },
    { id: "B", label: "B", color: 1, value: 20 },
  ])
  // A hidden stage stays, collapsed to no height, so it can grow back.
  assert.deepEqual(seriesOf(spec).data, [
    {
      name: "B",
      value: 20,
      itemStyle: { color: theme.palette[1], height: "100%" },
    },
    { name: "A", value: 0, itemStyle: { color: theme.palette[0], height: 0 } },
  ])
  assert.deepEqual(legendEmphasis(spec, "B"), {
    kind: "native",
    seriesIndex: 0,
    dataIndex: 0,
  })
  assert.equal(
    hoveredItem(spec, { seriesName: base.id, name: "B", dataIndex: 0 }),
    "B"
  )
  const click = clickedItem(spec, {
    seriesName: base.id,
    name: "B",
    dataIndex: 0,
  })
  assert.equal(click?.value, 20)
  assert.equal(click?.index, 1)
  assert.equal(clickedItem(spec, { seriesName: base.id, name: "A" }), undefined)
})

test("coordinate legends target the series, preserve tuples, and report both tooltip dimensions", () => {
  const input: FamilySeriesInput = {
    ...base,
    type: "scatter",
    data: [{ name: "Jan", value: [1, 10] }],
  }
  const spec = specOf(input)
  assert.equal(chartItems(spec)[0]?.id, base.id)
  assert.deepEqual(legendEmphasis(spec, base.id), {
    kind: "native",
    seriesIndex: 0,
  })
  assert.deepEqual(seriesOf(spec).data, [{ name: "Jan", value: [1, 10] }])
  assert.deepEqual(
    clickedItem(spec, { seriesName: base.id, name: "Jan" })?.values,
    [1, 10]
  )
  assert.deepEqual(
    chartOption(
      specOf(input, [base.id]),
      theme,
      { width: 400, height: 300 },
      () => ""
    ).series,
    []
  )
  assert.deepEqual(
    tooltipPayload(spec, { seriesName: base.id, name: "Jan", dataIndex: 0 }),
    {
      title: "Jan",
      items: [
        { id: `${base.id}:0`, label: "X", value: 1, color: "var(--chart-1)" },
        { id: `${base.id}:1`, label: "Y", value: 10, color: "var(--chart-1)" },
      ],
    }
  )
})

test("filtered custom ranges keep category positions contiguous and original values intact", () => {
  const spec = specOf(
    {
      ...base,
      type: "custom",
      data: [
        { name: "A", value: [1, 3] },
        { name: "B", value: [5, 9] },
      ],
    },
    ["A"]
  )
  assert.deepEqual(seriesOf(spec).data, [
    { name: "A", value: [0, NaN, NaN, 1, 3, 0] },
    { name: "B", value: [0, 5, 9, 5, 9, 1] },
  ])
  assert.deepEqual(seriesOf({ ...spec, hidden: [] }).data, [
    { name: "A", value: [0, 1, 3, 1, 3, 1] },
    { name: "B", value: [1, 5, 9, 5, 9, 1] },
  ])
  const point = clickedItem(spec, {
    seriesName: base.id,
    name: "B",
    dataIndex: 1,
  })
  assert.equal(point?.index, 1)
  assert.equal(point?.value, 4)
  assert.deepEqual(point?.values, [5, 9])
})

type RangeBox = { x: number; y: number; width: number; height: number }

test("a hidden custom range collapses into its start, between its shown neighbors", () => {
  const spec = specOf({
    ...base,
    type: "custom",
    data: [
      { name: "A", value: [1, 3] },
      { name: "B", value: [5, 9] },
      { name: "C", value: [2, 6] },
    ],
  })
  // Rows run bottom-up, 40px apart from 200, and one value is 10px.
  const drawn = (spec: ChartSpec) => {
    const series = seriesOf(spec) as unknown as {
      data: readonly { value: readonly number[] }[]
      renderItem: (
        params: unknown,
        api: unknown
      ) => { shape: RangeBox; enterFrom: { shape: Partial<RangeBox> } }
    }
    return series.data.map(({ value }, dataIndex) => {
      const { shape, enterFrom } = series.renderItem(
        { dataIndex },
        {
          value: (index: number) => value[index],
          coord: ([x, slot]: number[]) => [x! * 10, 200 - slot! * 40],
          size: () => [0, 40],
        }
      )
      const { x, y, width, height } = shape
      return { box: { x, y, width, height }, enter: enterFrom.shape }
    })
  }
  assert.deepEqual(
    drawn(spec).map(({ box }) => box),
    [
      { x: 10, y: 188, width: 20, height: 24 },
      { x: 50, y: 148, width: 40, height: 24 },
      { x: 20, y: 108, width: 40, height: 24 },
    ]
  )
  // A shown range grows from its start out of its row's center.
  assert.deepEqual(
    drawn(spec).map(({ enter }) => enter),
    [
      { y: 200, width: 0, height: 0 },
      { y: 160, width: 0, height: 0 },
      { y: 120, width: 0, height: 0 },
    ]
  )
  // Below the first shown row, between the two shown rows, above the last.
  assert.deepEqual(drawn({ ...spec, hidden: ["A"] })[0]?.box, {
    x: 10,
    y: 220,
    width: 0,
    height: 0,
  })
  assert.deepEqual(drawn({ ...spec, hidden: ["B"] })[1]?.box, {
    x: 50,
    y: 180,
    width: 0,
    height: 0,
  })
  assert.deepEqual(drawn({ ...spec, hidden: ["C"] })[2]?.box, {
    x: 20,
    y: 140,
    width: 0,
    height: 0,
  })
})

test("heatmap legends group whole rows and target every visible cell in that row", () => {
  const spec = specOf({
    ...base,
    type: "heatmap",
    xLabels: ["Jan", "Feb"],
    yLabels: ["A", "B"],
    data: [
      { name: "A - Jan", value: [0, 0, 10] },
      { name: "A - Feb", value: [1, 0, 20] },
      { name: "B - Jan", value: [0, 1, 30] },
    ],
  })
  assert.deepEqual(
    chartItems(spec).map(({ id, value }) => [id, value]),
    [
      ["A", 30],
      ["B", 30],
    ]
  )
  assert.deepEqual(legendEmphasis(spec, "A"), {
    kind: "native",
    seriesIndex: 0,
    dataIndex: [0, 1],
  })
  assert.equal(hoveredItem(spec, { seriesName: base.id, name: "A - Feb" }), "A")
  const filtered = { ...spec, hidden: ["A"] }
  // A hidden row keeps its cells, marked hidden at the edge of the shown rows.
  assert.deepEqual(
    (seriesOf(filtered).data as readonly HeatCell[]).map(({ name, value }) => [
      name,
      value[1],
      value[3],
    ]),
    [
      ["A - Jan", 0, 0],
      ["A - Feb", 0, 0],
      ["B - Jan", 0, 1],
    ]
  )
  assert.deepEqual(legendEmphasis(filtered, "B"), {
    kind: "native",
    seriesIndex: 0,
    dataIndex: [2],
  })
})

type HeatCell = {
  name: string
  value: readonly number[]
  itemStyle: { color: string }
}

test("heatmap rows take their legend color, shaded across their own range", () => {
  const spec = specOf({
    ...base,
    type: "heatmap",
    xLabels: ["Jan", "Feb", "Mar"],
    yLabels: ["A", "B", "C"],
    data: [
      { name: "A - Jan", value: [0, 0, 10] },
      { name: "A - Feb", value: [1, 0, 20] },
      { name: "A - Mar", value: [2, 0, 30] },
      { name: "B - Jan", value: [0, 1, 5] },
      { name: "B - Feb", value: [1, 1, 5] },
      { name: "C - Jan", value: [0, 2, 100] },
      { name: "C - Feb", value: [1, 2, 0] },
    ],
  })
  const shade = (share: number, row: number) =>
    color.lerp(share, [theme.card, theme.palette[row]!])
  const cells = (spec: ChartSpec) =>
    (seriesOf(spec).data as readonly HeatCell[]).map(({ name, itemStyle }) => [
      name,
      itemStyle.color,
    ])
  assert.deepEqual(
    chartItems(spec).map(({ id, color }) => [id, color]),
    [
      ["A", 0],
      ["B", 1],
      ["C", 2],
    ]
  )
  assert.deepEqual(cells(spec), [
    ["A - Jan", shade(0.25, 0)],
    ["A - Feb", shade(0.625, 0)],
    ["A - Mar", shade(1, 0)],
    ["B - Jan", shade(1, 1)],
    ["B - Feb", shade(1, 1)],
    ["C - Jan", shade(1, 2)],
    ["C - Feb", shade(0.25, 2)],
  ])
  assert.deepEqual(cells({ ...spec, hidden: ["B"] }), cells(spec))
  assert.deepEqual(
    tooltipPayload(spec, { seriesName: base.id, name: "C - Feb" }).items.map(
      ({ color }) => color
    ),
    ["var(--chart-3)"]
  )
})

test("hiding a heatmap row collapses it and updates its axis categories without native labels", () => {
  const spec = {
    ...specOf({
      ...base,
      type: "heatmap",
      xLabels: ["Jan", "Feb"],
      yLabels: ["Alpha", "Beta", "Gamma"],
      data: [
        { name: "Alpha - Jan", value: [0, 0, 1] },
        { name: "Beta - Jan", value: [0, 1, 2] },
        { name: "Gamma - Jan", value: [0, 2, 3] },
        { name: "Gamma - Feb", value: [1, 2, 4] },
      ],
    }),
    axis: true,
  }
  const hidden = { ...spec, hidden: ["Beta"] }
  const option = (spec: ChartSpec) =>
    chartOption(spec, theme, { width: 400, height: 300 }, () => "")
  const yAxis = option(hidden).yAxis
  assert.ok(yAxis && !Array.isArray(yAxis) && yAxis.type === "category")
  assert.deepEqual(yAxis.data, ["Alpha", "Gamma"])
  assert.deepEqual(
    (seriesOf(hidden).data as readonly HeatCell[]).map(({ name, value }) => [
      name,
      value[1],
      value[3],
    ]),
    [
      ["Alpha - Jan", 0, 1],
      ["Beta - Jan", 1, 0],
      ["Gamma - Jan", 1, 1],
      ["Gamma - Feb", 1, 1],
    ]
  )
  // AxisLabel owns the DOM labels, so the engine must not duplicate them.
  const labels = (spec: ChartSpec) => {
    const chart = echarts.init(null, undefined, {
      renderer: "svg",
      ssr: true,
      width: 400,
      height: 300,
    })
    try {
      chart.setOption({ ...option(spec), animation: false })
      return [
        ...chart
          .renderToSVGString()
          .matchAll(/<text([^>]*)>(Alpha|Beta|Gamma)</g),
      ].map(([, attributes, label]) =>
        attributes?.includes('fill-opacity="0"') ? `(${label})` : label
      )
    } finally {
      chart.dispose()
    }
  }
  assert.deepEqual(labels(spec), [])
  assert.deepEqual(labels(hidden), [])
  assert.deepEqual(labels({ ...spec, axis: false }), [])
  // Hiding, emptying and restoring render as updates on one chart. SSR skips
  // transitions; the browser tests cover the animated path.
  const chart = echarts.init(null, undefined, {
    renderer: "svg",
    ssr: true,
    width: 400,
    height: 300,
  })
  try {
    const all = { ...spec, hidden: ["Alpha", "Beta", "Gamma"] }
    for (const state of [spec, hidden, all, spec]) {
      chart.setOption(option(state))
      assert.match(chart.renderToSVGString(), /<svg/)
    }
  } finally {
    chart.dispose()
  }
})

test("specialized axes and gridlines follow the compound parts and incompatible mixes fail explicitly", () => {
  const spec = specOf({
    ...base,
    type: "scatter",
    data: [{ name: "Jan", value: [1, 10] }],
  })
  for (const enabled of [false, true]) {
    const option = chartOption(
      { ...spec, axis: enabled, grid: enabled },
      theme,
      { width: 400, height: 300 },
      () => ""
    )
    assert.ok(option.yAxis && !Array.isArray(option.yAxis))
    assert.equal(option.yAxis.axisLabel?.show, false)
    assert.equal(option.yAxis.splitLine?.show, enabled)
  }
  const bar = toSeriesSpec(
    [{ month: "Jan", visitors: 10 }],
    { type: "bar", name: "month", value: "visitors", label: "Visitors" },
    1
  )
  for (const series of [
    [bar, ...spec.series],
    [...spec.series, bar],
  ]) {
    assert.throws(
      () =>
        chartOption(
          { ...spec, series },
          theme,
          { width: 400, height: 300 },
          () => ""
        ),
      /cannot be mixed/
    )
  }
})

test("parallel and streamgraph tooltips identify the original hovered observation", () => {
  const parallel = specOf({
    ...base,
    type: "parallel",
    dimensions: ["Jan", "Feb"],
    data: [{ name: "A", value: [10, 20] }],
  })
  assert.equal(
    tooltipPayload(parallel, { seriesName: base.id, name: "", dataIndex: 0 })
      .items.length,
    2
  )
  const river = specOf({
    ...base,
    type: "themeRiver",
    data: [
      { name: "A", time: 1000, value: 10 },
      { name: "A", time: 2000, value: 20 },
    ],
  })
  assert.equal(
    tooltipPayload(river, { seriesName: base.id, name: "A", dataIndex: 1 })
      .items[0]?.value,
    20
  )
  assert.equal(
    tooltipPayload(river, {
      seriesName: base.id,
      name: "A",
      value: [2000, 20, "A"],
    }).items[0]?.value,
    20
  )
})

test("financial and statistical tooltips retain each original value and its meaning", () => {
  const candle = specOf({
    ...base,
    type: "candlestick",
    data: [{ name: "Jan", value: [10, 15, 5, 20] }],
  })
  const payload = tooltipPayload(candle, { seriesName: base.id, name: "Jan" })
  assert.deepEqual(
    payload.items.map(({ label, value }) => [label, value]),
    [
      ["Open", 10],
      ["Close", 15],
      ["Low", 5],
      ["High", 20],
    ]
  )
  const box = specOf({
    ...base,
    type: "boxplot",
    data: [{ name: "A", value: [1, 2, 3, 4, 5] }],
  })
  assert.deepEqual(
    tooltipPayload(box, { seriesName: base.id, name: "A" }).items.map(
      ({ value }) => value
    ),
    [1, 2, 3, 4, 5]
  )
})

test("hierarchies hide whole branches and relationships remove their incident links", () => {
  const tree = seriesOf(
    specOf({ ...base, type: "treemap", data: hierarchy }, ["A"])
  )
  assert.equal(JSON.stringify(tree.data).includes("A1"), false)
  const graph = seriesOf(
    specOf({ ...base, type: "graph", data: named, links }, ["A"])
  )
  assert.equal(graph.type, "graph")
  if (graph.type === "graph") {
    assert.deepEqual(graph.links, [])
  }
})

test("an arrowhead's rounded tip, as wide as its line, centers on the line's end", () => {
  const near = (actual: number, expected: number, message: string) =>
    assert.ok(Math.abs(actual - expected) < 0.01, `${message}: ${actual}`)
  const head = arrowHead({ width: 8.8, length: 8 }, 2)
  const pairs = (pattern: RegExp) =>
    [...head.symbol.matchAll(pattern)].map((match) =>
      match.slice(1).map(Number)
    )
  const center = head.size / 2
  // Lone moves span a square box, which ECharts draws at the given size, so
  // the head keeps its own scale with the line's end at the box's center.
  assert.match(
    head.symbol,
    new RegExp(`^path://M0 0 M${head.size} ${head.size} `)
  )
  const [arc] = pairs(/M([\d.]+) ([\d.]+) A1 1 0 0 1 ([\d.]+) ([\d.]+)/g)
  assert.ok(arc)
  const [ax = 0, ay = 0, bx = 0, by = 0] = arc
  near(Math.hypot(ax - center, ay - center), 1, "tip start radius")
  near(Math.hypot(bx - center, by - center), 1, "tip end radius")
  near(ax + bx, 2 * center, "tip symmetry")
  assert.ok(ay < center, "the tip is ahead of the line's end")
  // Its rounded base corners are as wide as asked, and its sides, through
  // the tip, meet as long as asked ahead of them.
  const corners = pairs(/Q([\d.]+) ([\d.]+)/g)
  assert.equal(corners.length, 2)
  const [[rx = 0, ry = 0] = [], [lx = 0, ly = 0] = []] = corners
  near(rx - lx, 8.8, "width")
  near(ry, ly, "level base")
  const apexY = ry - ((ry - by) * (rx - center)) / (rx - bx)
  near(ry - apexY, 8, "length")
})

test("graph links are opaque in their source node's color and end 2px short of each node", () => {
  const graph = seriesOf(specOf({ ...base, type: "graph", data: named, links }))
  assert.equal(graph.type, "graph")
  if (graph.type !== "graph") return
  // The circle stays 28px; only the box that ends links grows.
  assert.deepEqual(paddedCircle(28, 2), {
    symbol: "path://M0 0 M32 32 M2 16 A14 14 0 1 1 30 16 A14 14 0 1 1 2 16 Z",
    size: 32,
  })
  assert.equal(graph.symbol, paddedCircle(28, 2).symbol)
  assert.equal(graph.symbolSize, 32)
  assert.equal(graph.label?.distance, 3)
  const head = arrowHead({ width: 8.8, length: 8 }, 2)
  // An empty tail symbol makes ECharts end tails at the node's box too.
  assert.deepEqual(graph.edgeSymbol, ["circle", head.symbol])
  assert.deepEqual(graph.edgeSymbolSize, [0, head.size])
  assert.deepEqual(graph.lineStyle, {
    width: 2,
    curveness: 0.2,
    opacity: 1,
    cap: "round",
  })
  const source = theme.palette[0]!
  // Links rest in their source node's whole color and keep a twentieth of it
  // while faded, as one opaque shape.
  assert.deepEqual(graph.emphasis, {
    focus: "adjacency",
    itemStyle: { color: "inherit" },
  })
  assert.deepEqual(graph.links, [
    {
      ...links[0],
      lineStyle: { color: source },
      blur: {
        lineStyle: {
          color: color.lerp(0.95, [source, theme.card]),
          opacity: 1,
        },
      },
    },
  ])
})

test("routes rest in their whole color and fade as one opaque shape when another is hovered", () => {
  const input = inputs.find(({ type }) => type === "lines")
  assert.ok(input)
  const routes = seriesOf(specOf(input))
  assert.equal(routes.type, "lines")
  if (routes.type !== "lines") return
  const head = arrowHead({ width: 8.8, length: 8 }, 2)
  assert.deepEqual(routes.symbol, ["none", head.symbol])
  assert.equal(routes.symbolSize, head.size)
  assert.deepEqual(routes.emphasis, { focus: "self" })
  assert.deepEqual(routes.lineStyle, {
    color: theme.palette[0],
    width: 2,
    opacity: 1,
    curveness: 0.2,
    cap: "round",
  })
  const [route] = JSON.parse(JSON.stringify(routes.data))
  assert.deepEqual(route.lineStyle, { color: theme.palette[0] })
  assert.equal(route.emphasis, undefined)
  assert.deepEqual(route.blur, {
    lineStyle: {
      color: color.lerp(0.95, [theme.palette[0]!, theme.card]),
      opacity: 1,
    },
  })
})

type ColoredNode = {
  name: string
  itemStyle: { color: string }
  children?: readonly ColoredNode[]
}
const nodeColors = (
  nodes: readonly ColoredNode[] = []
): readonly (readonly [string, string])[] =>
  nodes.flatMap((node) => [
    [node.name, node.itemStyle.color] as const,
    ...nodeColors(node.children),
  ])
const branches = [
  {
    name: "A",
    children: [
      { name: "A1", value: 1 },
      { name: "A2", children: [{ name: "A2a", value: 2 }] },
    ],
  },
  { name: "B", children: [{ name: "B1", value: 3 }] },
  { name: "C", value: 4 },
]
const [first, second, third] = theme.palette

for (const type of ["treemap", "sunburst"] as const) {
  test(`${type} descendants take their legend item's color, which hiding keeps stable`, () => {
    const colors = (hidden?: readonly string[]) =>
      nodeColors(
        seriesOf(specOf({ ...base, type, data: branches }, hidden))
          .data as readonly ColoredNode[]
      )
    assert.deepEqual(colors(), [
      ["A", first],
      ["A1", first],
      ["A2", first],
      ["A2a", first],
      ["B", second],
      ["B1", second],
      ["C", third],
    ])
    assert.deepEqual(colors(["B"]), [
      ["A", first],
      ["A1", first],
      ["A2", first],
      ["A2a", first],
      ["C", third],
    ])
  })
}

test("a tree's single root keeps the first color without passing it to its legend items", () => {
  const tree = seriesOf(
    specOf({
      ...base,
      type: "tree",
      data: [{ name: "Root", children: branches }],
    })
  )
  assert.deepEqual(nodeColors(tree.data as readonly ColoredNode[]), [
    ["Root", first],
    ["A", first],
    ["A1", first],
    ["A2", first],
    ["A2a", first],
    ["B", second],
    ["B1", second],
    ["C", third],
  ])
})

test("sankey filtering omits disconnected nodes and zero-flow links without changing legend identity", () => {
  const spec = specOf({
    ...base,
    type: "sankey",
    data: [{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }],
    links: [
      { source: "A", target: "B", value: 5 },
      { source: "B", target: "C", value: 4 },
      { source: "D", target: "C", value: 3 },
      { source: "A", target: "D", value: 0 },
    ],
  })
  const identities = chartItems(spec).map(({ id, color }) => ({ id, color }))
  const filtered = { ...spec, hidden: ["B"] }
  assert.deepEqual(
    (seriesOf(filtered).data as readonly { name: string }[]).map(
      ({ name }) => name
    ),
    ["C", "D"]
  )
  assert.deepEqual(
    chartItems(filtered).map(({ id, color }) => ({ id, color })),
    identities
  )
  const option = chartOption(
    { ...spec, hidden: ["B", "C"] },
    theme,
    { width: 400, height: 300 },
    () => ""
  )
  assert.deepEqual(option.series, [])
  assert.deepEqual(
    (
      seriesOf({ ...filtered, hidden: [] }).data as readonly { name: string }[]
    ).map(({ name }) => name),
    ["A", "B", "C", "D"]
  )
})

test("boxplot and candlestick keep peer blur and 2px borders without hover shadows", () => {
  for (const input of [
    {
      ...base,
      type: "boxplot" as const,
      data: [{ name: "A", value: [1, 2, 3, 4, 5] as const }],
    },
    {
      ...base,
      type: "candlestick" as const,
      data: [{ name: "Jan", value: [10, 15, 5, 20] as const }],
    },
  ]) {
    const mark = seriesOf(specOf(input))
    assert.ok(mark)
    assert.ok(mark.type === "boxplot" || mark.type === "candlestick")
    assert.equal(mark.emphasis?.focus, "self")
    if (mark.type === "candlestick") {
      assert.equal(mark.emphasis?.itemStyle?.color, mark.itemStyle?.color)
      assert.equal(mark.emphasis?.itemStyle?.color0, mark.itemStyle?.color0)
    } else {
      assert.equal(mark.emphasis?.itemStyle?.color, "inherit")
    }
    assert.equal(mark.emphasis?.itemStyle?.shadowBlur, 0)
    assert.equal(mark.blur?.itemStyle?.opacity, 0.2)
    assert.match(JSON.stringify(mark), /"borderWidth":2/)
    assert.match(JSON.stringify(mark), /"borderRadius":/)
  }
})

test("boxplot and candlestick use shared entry and legend update timing", () => {
  for (const input of [
    {
      ...base,
      type: "boxplot" as const,
      data: [{ name: "A", value: [1, 2, 3, 4, 5] as const }],
    },
    {
      ...base,
      type: "candlestick" as const,
      data: [{ name: "Jan", value: [10, 15, 5, 20] as const }],
    },
  ]) {
    const spec = specOf(input)
    const option = chartOption(
      spec,
      theme,
      { width: 400, height: 300 },
      () => "tooltip"
    )
    assert.equal(option.animationDuration, chartMotion.init.duration)
    assert.equal(option.animationEasing, chartMotion.init.easing)
    assert.equal(option.animationDurationUpdate, chartMotion.legend.duration)
    assert.equal(option.animationEasingUpdate, chartMotion.legend.easing)
  }
})

test("invalid family data fails explicitly instead of drawing fallback zeros", () => {
  const invalid: readonly FamilySeriesInput[] = [
    {
      ...base,
      type: "scatter",
      data: [{ name: "Jan", value: [Number.NaN, 10] }],
    },
    { ...base, type: "boxplot", data: [{ name: "A", value: [5, 4, 3, 2, 1] }] },
    {
      ...base,
      type: "candlestick",
      data: [{ name: "A", value: [10, 15, 12, 14] }],
    },
    {
      ...base,
      type: "parallel",
      data: [{ name: "A", value: [10] }],
      dimensions: ["January", "February"],
    },
    { ...base, type: "gauge", data: named, max: 0 },
    {
      ...base,
      type: "graph",
      data: named,
      links: [{ source: "A", target: "Missing", value: 1 }],
    },
    {
      ...base,
      type: "sankey",
      data: named,
      links: [...links, { source: "B", target: "A", value: 5 }],
    },
    { ...base, type: "custom", data: [{ name: "A", value: [2, 1] }] },
    {
      ...base,
      type: "heatmap",
      data: [{ name: "A", value: [3, 0, 10] }],
      xLabels: ["Jan"],
      yLabels: ["A"],
    },
    {
      ...base,
      type: "lines",
      data: [{ name: "A", value: 5, coords: [[0, 0]] }],
    },
    {
      ...base,
      type: "themeRiver",
      data: [{ name: "A", value: 10, time: Number.NaN }],
    },
  ]
  invalid.forEach((input) =>
    assert.throws(
      () => specOf(input),
      /Otlyn Charts: Chart.Series \(input.id="visitors"\):/
    )
  )
})

// A gauge's track as the tests draw it: 100px out, 12px wide, over the
// default 240° from the lower left, centered on the origin.
const testRing = (extra: Partial<Ring> = {}): Ring => ({
  cx: 0,
  cy: 0,
  r: 100,
  r0: 88,
  start: -120,
  span: 240,
  ...extra,
})

test("a gauge's track takes its radius and angle, centered on what it draws", () => {
  const size = { width: 400, height: 300 }
  const near = (actual: number, expected: number, message: string) =>
    assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual}`)
  // By default, 85% out and 12px wide, open at the bottom: the box around
  // it reaches half its radius below its center, so the center moves down a
  // quarter of its radius.
  const standard = gaugeRing({}, size)
  near(standard.r, 127.5, "r")
  near(standard.r0, 115.5, "r0")
  assert.deepEqual([standard.start, standard.span], [-120, 240])
  near(standard.cx, 200, "cx")
  near(standard.cy, 150 + 127.5 / 4, "cy")
  // [inner, outer] sets both edges; one value only the outer edge.
  const thick = gaugeRing({ radius: ["60%", "85%"] }, size)
  near(thick.r0, 90, "thick r0")
  near(gaugeRing({ radius: "50%" }, size).r0, 75 - 12, "outer only")
  // A full ring sits in the middle.
  const full = gaugeRing({ angle: [0, 360] }, size)
  near(full.cx, 200, "full cx")
  near(full.cy, 150, "full cy")
  // A half ring over the top moves down by half its height.
  const half = gaugeRing({ angle: [-90, 90] }, size)
  near(half.cy, 150 + 127.5 / 2, "half cy")
})

test("a gauge's angle and radius are validated", () => {
  const gauge = (extra: object) =>
    specOf({ ...base, type: "gauge", data: named, ...extra } as never)
  assert.throws(() => gauge({ angle: [90, 0] }), /gauge angle must go forward/)
  assert.throws(() => gauge({ angle: [0, 400] }), /gauge angle must go forward/)
  assert.throws(
    () => gauge({ radius: ["85%", "60%"] }),
    /gauge radius must have its inner edge inside its outer edge/
  )
  assert.doesNotThrow(() => gauge({ angle: [0, 360], radius: ["70%", "85%"] }))
})

test("gauge items stack along one track with fixed gaps, under one rounded outline to the last segment's end", () => {
  const ring = testRing()
  const range = { min: 0, max: 2000 }
  // Along the middle of the 12px track, in pixels, and back to an angle,
  // as zrender measures sectors. The scale reaches half a gap, 1px, past the
  // track.
  const length = ((4 * Math.PI) / 3) * 94
  const scale = length + 1
  const angle = (distance: number) =>
    (5 * Math.PI) / 6 + (distance / length) * ((4 * Math.PI) / 3)
  const near = (actual: number, expected: number, message: string) =>
    assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual}`)
  const check = (
    values: readonly number[],
    shown: readonly boolean[],
    expected: {
      end: number
      segments: readonly (readonly [from: number, to: number])[]
    },
    limits = range
  ) => {
    const stack = gaugeSegments(values, shown, limits, ring)
    near(stack.length, expected.end, "outline length")
    expected.segments.forEach(([from, to], index) => {
      const segment = stack.segments[index]!
      near(segment.startAngle, angle(from), `start ${index}`)
      near(segment.endAngle, angle(to), `end ${index}`)
      assert.equal(segment.drawn, to > from, `drawn ${index}`)
    })
  }
  const all = [true, true, true]
  // One item is a lone arc, as the gauge always was.
  check([500], [true], {
    end: 0.25 * scale - 1,
    segments: [[0, 0.25 * scale - 1]],
  })
  // Several stack in order, 2px apart; the outline ends where the last does.
  check([500, 300, 200], all, {
    end: 0.5 * scale - 1,
    segments: [
      [0, 0.25 * scale - 1],
      [0.25 * scale + 1, 0.4 * scale - 1],
      [0.4 * scale + 1, 0.5 * scale - 1],
    ],
  })
  // A full stack ends at the track's end.
  check([1000, 1000], [true, true], {
    end: length,
    segments: [
      [0, 0.5 * scale - 1],
      [0.5 * scale + 1, length],
    ],
  })
  // A hidden middle item collapses between the gaps around it, which meet
  // as one; the others keep their insets.
  check([500, 300, 200], [true, false, true], {
    end: 0.35 * scale - 1,
    segments: [
      [0, 0.25 * scale - 1],
      [0.25 * scale + 1, 0.25 * scale + 1],
      [0.25 * scale + 1, 0.35 * scale - 1],
    ],
  })
  // A hidden first item collapses into the track's start, and the next
  // reaches it.
  check([500, 300, 200], [false, true, true], {
    end: 0.25 * scale - 1,
    segments: [
      [0, 0],
      [0, 0.15 * scale - 1],
      [0.15 * scale + 1, 0.25 * scale - 1],
    ],
  })
  // A hidden last item collapses past the outline's end, while the one
  // before keeps its inset: the gap between them never narrows.
  check([500, 300, 200], [true, true, false], {
    end: 0.4 * scale - 1,
    segments: [
      [0, 0.25 * scale - 1],
      [0.25 * scale + 1, 0.4 * scale - 1],
      [0.4 * scale + 1, 0.4 * scale + 1],
    ],
  })
  // Past the max, segments are cut off at the end of the track.
  check([1500, 1000, 400], all, {
    end: length,
    segments: [
      [0, 0.75 * scale - 1],
      [0.75 * scale + 1, length],
      [scale + 1, scale + 1],
    ],
  })
  // A min moves where the track starts.
  check(
    [1500],
    [true],
    { end: 0.5 * scale - 1, segments: [[0, 0.5 * scale - 1]] },
    { min: 1000, max: 2000 }
  )
  // A wider track on a full ring: its middle line sets the scale, which
  // ends at the track's end, and every segment starts half a gap in.
  const wide = gaugeSegments(
    [1000],
    [true],
    range,
    testRing({ r0: 60, start: 0, span: 360 })
  )
  near(wide.length, 0.5 * (2 * Math.PI * 80) - 1, "wide length")
  near(wide.segments[0]!.startAngle, (3 * Math.PI) / 2 + 1 / 80, "wide start")
})

test("a gauge's clips round the stack's start and end, reaching back behind its start", () => {
  const ring = testRing()
  const start = (5 * Math.PI) / 6
  for (const length of [200, 12, 3, 0, -1]) {
    const { area, end } = gaugeClips(length, ring)
    // An open track's area is the track itself.
    assert.deepEqual(area, {
      r: 100,
      r0: 88,
      startAngle: start,
      endAngle: start + (4 * Math.PI) / 3,
      cornerRadius: 6,
    })
    const reached = Math.max(0, length)
    assert.deepEqual(end, {
      r: 100,
      r0: 88,
      startAngle: start - Math.min(Math.PI / 2, Math.PI - reached / 94 / 2),
      endAngle: start + reached / 94,
      cornerRadius: [0, 6, 0, 6],
    })
  }
})

test("a full ring's stack meets itself a gap apart, its ends rounding as the track empties", () => {
  const ring = testRing({ start: 0, span: 360 })
  assert.equal(gaugeClosed(testRing()), false)
  assert.equal(gaugeClosed(ring), true)
  const length = 2 * Math.PI * 94
  const near = (actual: number, expected: number, message: string) =>
    assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual}`)
  // Every value shown fills the ring, its ends a 2px gap apart at the top.
  const full = gaugeSegments([50, 50], [true, true], { min: 0, max: 100 }, ring)
  const top = (3 * Math.PI) / 2
  near(full.segments[0]!.startAngle, top + 1 / 94, "first start")
  near(full.segments[1]!.endAngle, top + (length - 1) / 94, "last end")
  near(full.length, length - 1, "stack length")
  // Where the ends meet, the area and end are square; as the stack shrinks
  // they round, fully once a track's width is free.
  const corners = (reached: number) => {
    const { area, end } = gaugeClips(reached, ring)
    return [area.cornerRadius, end.cornerRadius]
  }
  assert.deepEqual(corners(length - 1), [0, [0, 0, 0, 0]])
  assert.deepEqual(corners(length - 7), [3, [0, 3, 0, 3]])
  assert.deepEqual(corners(length - 13), [6, [0, 6, 0, 6]])
  assert.deepEqual(corners(100), [6, [0, 6, 0, 6]])
  // The area leaves the gap at the top; the end reaches back behind it,
  // never wrapping onto the stack.
  const { area, end } = gaugeClips(100, ring)
  near(area.startAngle, top + 1 / 94, "area start")
  near(area.endAngle, top + (length - 1) / 94, "area end")
  near(end.endAngle, top + 100 / 94, "end end")
  near(end.startAngle, top - Math.PI / 2, "end start")
  near(
    gaugeClips(length - 1, ring).end.startAngle,
    top - (2 * Math.PI - (length - 1) / 94) / 2,
    "end start when full"
  )
})

test("a closed gauge animates hiding and showing items without breaking", () => {
  const input = {
    ...base,
    type: "gauge",
    data: [
      { name: "A", value: 74 },
      { name: "B", value: 52 },
      { name: "C", value: 38 },
    ],
    max: 256,
    radius: ["72%", "88%"],
    angle: [0, 360],
  } as const
  const size = { width: 400, height: 300 }
  const chart = echarts.init(null, undefined, {
    renderer: "svg",
    ssr: true,
    ...size,
  })
  try {
    // Animated, as in the browser: each update transitions the outline.
    for (const hidden of [[], ["B"], ["A", "B", "C"], []]) {
      chart.setOption(
        chartOption(specOf(input, hidden), theme, size, () => ""),
        { notMerge: true }
      )
    }
    assert.match(chart.renderToSVGString(), /<path/)
  } finally {
    chart.dispose()
  }
})

test("a gauge draws its track, then each item's square segment, clipped by the stack's rounded shapes", () => {
  const data = [
    { name: "A", value: 500 },
    { name: "B", value: 300 },
    { name: "C", value: 200 },
  ]
  const size = { width: 400, height: 300 }
  type Drawn = {
    type: string
    shape: Record<string, number | readonly number[]>
    style: { fill?: string }
    parent?: { getClipPath(): Drawn | undefined }
    getClipPath(): Drawn | undefined
  }
  // Each drawn shape's fill, center, radii, angles, corners and clips, in
  // ECharts' SSR output.
  const drawn = (input: FamilySeriesInput, hidden: readonly string[]) => {
    const chart = echarts.init(null, undefined, {
      renderer: "svg",
      ssr: true,
      ...size,
    })
    try {
      chart.setOption({
        ...chartOption(specOf(input, hidden), theme, size, () => ""),
        animation: false,
      })
      const zr = (
        chart as unknown as {
          getZr(): {
            storage: { getDisplayList(update: boolean): readonly Drawn[] }
          }
        }
      ).getZr()
      const arcOf = ({ shape }: Drawn) => ({
        cx: shape.cx,
        cy: shape.cy,
        r: shape.r,
        r0: shape.r0,
        startAngle: shape.startAngle,
        endAngle: shape.endAngle,
        cornerRadius: shape.cornerRadius ?? 0,
      })
      return zr.storage.getDisplayList(true).map((element) => {
        const clip = element.getClipPath()
        const group = element.parent?.getClipPath()
        return {
          type: element.type,
          fill: element.style.fill,
          ...arcOf(element),
          clip: clip ? arcOf(clip) : null,
          group: group ? arcOf(group) : null,
        }
      })
    } finally {
      chart.dispose()
    }
  }
  for (const extra of [
    {},
    { angle: [0, 360], radius: ["70%", "85%"] },
  ] as const) {
    const input = {
      ...base,
      type: "gauge",
      data,
      max: 2000,
      ...extra,
    } as FamilySeriesInput
    const ring = gaugeRing(extra, size)
    const middle = (ring.r + ring.r0) / 2
    const start = ((((ring.start - 90) % 360) + 360) % 360) * (Math.PI / 180)
    const track = {
      cx: ring.cx,
      cy: ring.cy,
      r: ring.r,
      r0: ring.r0,
      startAngle: start,
      endAngle: start + (ring.span * Math.PI) / 180,
      cornerRadius: (ring.r - ring.r0) / 2,
    }
    // With every item hidden, the track stays and the segments, and their
    // outline, collapse into its start.
    for (const hidden of [[], ["A"], ["B"], ["C"], ["A", "B", "C"]]) {
      const stack = gaugeSegments(
        data.map(({ value }) => value),
        data.map(({ name }) => !hidden.includes(name as never)),
        { min: 0, max: 2000 },
        ring
      )
      // The track is drawn unclipped; each segment sits in a group clipped
      // by the stack's area, and is clipped itself by the stack's end.
      const clips = gaugeClips(stack.length, ring)
      const at = { cx: ring.cx, cy: ring.cy }
      assert.deepEqual(drawn(input, hidden), [
        {
          type: "sector",
          fill: theme.grid,
          ...track,
          clip: null,
          group: null,
        },
        ...stack.segments.map(({ startAngle, endAngle }, index) => ({
          type: "sector",
          fill: theme.palette[index],
          cx: ring.cx,
          cy: ring.cy,
          r: ring.r,
          r0: ring.r0,
          startAngle,
          endAngle,
          cornerRadius: 0,
          clip: { ...at, ...clips.end },
          group: { ...at, ...clips.area },
        })),
      ])
      assert.ok(middle > 0)
    }
  }
  const input = { ...base, type: "gauge", data, max: 2000 } as const
  // Legend emphasis targets the item's segment, hidden ones included.
  assert.deepEqual(legendEmphasis(specOf(input, ["B"]), "C"), {
    kind: "native",
    seriesIndex: 0,
    dataIndex: 2,
  })
  assert.equal(
    hoveredItem(specOf(input), {
      seriesName: base.id,
      name: "C",
      dataIndex: 2,
    }),
    "C"
  )
})

test("a treemap moves its tiles on the shared update timing, as its labels do", () => {
  const series = seriesOf(specOf({ ...base, type: "treemap", data: hierarchy }))
  assert.equal(series.animationDurationUpdate, 500)
  assert.equal(series.animationEasingUpdate, "exponentialOut")
  // ECharts' treemap view reads its update easing from animationEasing.
  assert.equal(series.animationEasing, "exponentialOut")
})

test("treemap tiles sit a segment gap apart with rounded corners, other nodes keep their card border, and flow nodes meet their links", () => {
  const styleOf = (input: FamilySeriesInput) => {
    const series = seriesOf(specOf(input))
    return "itemStyle" in series ? series.itemStyle : undefined
  }
  const treemap = { ...base, type: "treemap", data: hierarchy } as const
  assert.deepEqual(styleOf(treemap), {
    borderColor: theme.card,
    borderWidth: 0,
    gapWidth: 2,
    borderRadius: 4,
  })
  // A tile's own border would be drawn inside it and widen the gap.
  assert.deepEqual(
    nodeColors(seriesOf(specOf(treemap)).data as readonly ColoredNode[]),
    [
      ["A", theme.palette[0]],
      ["A1", theme.palette[0]],
      ["B", theme.palette[1]],
    ]
  )
  assert.equal(
    JSON.stringify(seriesOf(specOf(treemap)).data).includes("borderWidth"),
    false
  )
  // <Chart.SeriesLabel> labels treemap tiles; tree labels sit beside nodes
  // on the card.
  const labelOf = (input: FamilySeriesInput) => {
    const series = seriesOf(specOf(input))
    return "label" in series ? series.label : undefined
  }
  assert.deepEqual(labelOf(treemap), { show: false })
  assert.deepEqual(labelOf({ ...base, type: "tree", data: hierarchy }), {
    color: theme.foreground,
    fontSize: 12,
    position: "left",
  })
  for (const input of [
    { ...base, type: "tree", data: hierarchy },
    { ...base, type: "sunburst", data: hierarchy },
    { ...base, type: "graph", data: named, links },
  ] as const) {
    assert.deepEqual(
      styleOf(input),
      { color: theme.palette[0], borderColor: theme.card, borderWidth: 2 },
      input.type
    )
  }
  // A border would draw a seam between a node and its links.
  for (const type of ["sankey", "chord"] as const) {
    assert.deepEqual(
      styleOf({ ...base, type, data: named, links }),
      { color: theme.palette[0] },
      type
    )
  }
})

test("hovering a flow node or link strengthens its connected links, keeps its nodes' color, and fades the rest", () => {
  const emphasisOf = (type: "sankey" | "chord") => {
    const series = seriesOf(specOf({ ...base, type, data: named, links }))
    return "emphasis" in series ? series.emphasis : undefined
  }
  assert.deepEqual(emphasisOf("sankey"), {
    focus: "adjacency",
    itemStyle: { color: "inherit" },
    lineStyle: { opacity: FLOW_EMPHASIS_OPACITY, color: "inherit" },
  })
  // A ribbon's fill is kept at runtime; see fadeChordRibbons.
  assert.deepEqual(emphasisOf("chord"), {
    focus: "adjacency",
    itemStyle: { color: "inherit" },
    lineStyle: { opacity: FLOW_EMPHASIS_OPACITY },
  })
})

test("a flow node's group is its links and the nodes at their ends; a link's is its two nodes", () => {
  const series = {
    data: [{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }],
    links: [
      { source: "A", target: "B" },
      { source: "B", target: "C" },
      { source: "C", target: "D" },
    ],
  }
  assert.deepEqual(flowGroup(series, "node", 1), {
    node: [0, 1, 2],
    edge: [0, 1],
  })
  assert.deepEqual(flowGroup(series, "edge", 2), { node: [2, 3], edge: [2] })
  // A node without links is its own group.
  assert.deepEqual(flowGroup({ data: [{ name: "A" }], links: [] }, "node", 0), {
    node: [0],
    edge: [],
  })
  assert.deepEqual(flowGroup(series, "edge", 9), { node: [], edge: [] })
})

test("hierarchy legends target the node ECharts drew for them, after its virtual root and without hidden branches", () => {
  const branches = [
    {
      name: "A",
      children: [
        { name: "A1", value: 1 },
        { name: "A2", value: 2 },
      ],
    },
    { name: "B", children: [{ name: "B1", value: 3 }] },
    { name: "C", value: 4 },
  ]
  // The names ECharts holds for a chart's first series, by data index.
  const drawnNames = (spec: ChartSpec) => {
    const chart = echarts.init(null, undefined, {
      renderer: "svg",
      ssr: true,
      width: 400,
      height: 300,
    })
    try {
      chart.setOption({
        ...chartOption(spec, theme, { width: 400, height: 300 }, () => ""),
        animation: false,
      })
      const data = (
        chart as unknown as {
          getModel(): {
            getSeriesByIndex(index: number): {
              getData(): { count(): number; getName(index: number): string }
            }
          }
        }
      )
        .getModel()
        .getSeriesByIndex(0)
        .getData()
      return Array.from({ length: data.count() }, (_, index) =>
        data.getName(index)
      )
    } finally {
      chart.dispose()
    }
  }
  for (const input of [
    { ...base, type: "sunburst", data: branches },
    { ...base, type: "treemap", data: branches },
    { ...base, type: "tree", data: [{ name: "Root", children: branches }] },
  ] as const) {
    for (const hidden of [[], ["A"]]) {
      const spec = specOf(input, hidden)
      const names = drawnNames(spec)
      for (const id of ["A", "B", "C"].filter((id) => !hidden.includes(id))) {
        const emphasis = legendEmphasis(spec, id)
        assert.ok(emphasis?.kind === "native", `${input.type} ${id}`)
        assert.equal(
          names[emphasis.dataIndex as number],
          id,
          `${input.type} with [${hidden.join()}] hidden targets ${id}`
        )
      }
    }
  }
})

test("funnel stages keep their value order, and a hidden stage collapses into the next shown width", () => {
  const input: FamilySeriesInput = {
    ...base,
    type: "funnel",
    // Out of order on purpose: ECharts draws widest first.
    data: [
      { name: "Cart", value: 50 },
      { name: "Visit", value: 100 },
      { name: "View", value: 80 },
      { name: "Buy", value: 20 },
    ],
  }
  const stages = (hidden: readonly string[]) => {
    const series = seriesOf(specOf(input, hidden))
    assert.ok(series.type === "funnel")
    assert.equal(series.sort, "none")
    return (
      series.data as readonly {
        name: string
        value: number
        itemStyle: { color: string; height: string | number }
      }[]
    ).map(({ name, value, itemStyle }) => [
      name,
      value,
      itemStyle.height,
      itemStyle.color,
    ])
  }
  assert.deepEqual(stages([]), [
    ["Visit", 100, "25%", theme.palette[1]],
    ["View", 80, "25%", theme.palette[2]],
    ["Cart", 50, "25%", theme.palette[0]],
    ["Buy", 20, "25%", theme.palette[3]],
  ])
  // View takes Cart's width; Buy, with nothing shown after it, takes none.
  assert.deepEqual(stages(["View", "Buy"]), [
    ["Visit", 100, "50%", theme.palette[1]],
    ["View", 50, 0, theme.palette[2]],
    ["Cart", 50, "50%", theme.palette[0]],
    ["Buy", 0, 0, theme.palette[3]],
  ])
  for (const [id, dataIndex] of [
    ["Visit", 0],
    ["View", 1],
    ["Cart", 2],
  ] as const) {
    assert.deepEqual(legendEmphasis(specOf(input, ["Buy"]), id), {
      kind: "native",
      seriesIndex: 0,
      dataIndex,
    })
  }
  assert.equal(
    hoveredItem(specOf(input), { seriesName: base.id, name: "Cart" }),
    "Cart"
  )
})

for (const type of ["funnel", "pile"] as const) {
  test(`${type} stages draw no labels, at rest or on hover`, () => {
    const chart = echarts.init(null, undefined, {
      renderer: "svg",
      ssr: true,
      width: 400,
      height: 300,
    })
    try {
      chart.setOption(
        chartOption(
          specOf({ ...base, type, data: named }),
          theme,
          { width: 400, height: 300 },
          () => ""
        )
      )
      // ECharts' funnel shows labels on emphasis by default.
      const series = (
        chart as unknown as {
          getModel(): {
            getSeriesByIndex(index: number): {
              get(path: readonly string[]): unknown
            }
          }
        }
      )
        .getModel()
        .getSeriesByIndex(0)
      for (const state of [[], ["emphasis"]]) {
        assert.equal(series.get([...state, "label", "show"]), false)
        assert.equal(series.get([...state, "labelLine", "show"]), false)
      }
    } finally {
      chart.dispose()
    }
  })
}

test("treemap tiles draw no native labels, at rest or on hover, so <Chart.SeriesLabel> can label them", () => {
  const chart = echarts.init(null, undefined, {
    renderer: "svg",
    ssr: true,
    width: 400,
    height: 300,
  })
  try {
    chart.setOption({
      ...chartOption(
        specOf({ ...base, type: "treemap", data: hierarchy }),
        theme,
        { width: 400, height: 300 },
        () => ""
      ),
      animation: false,
    })
    assert.match(chart.renderToSVGString(), /<path/)
    assert.doesNotMatch(chart.renderToSVGString(), /<text/)
    chart.dispatchAction({ type: "highlight", seriesIndex: 0, dataIndex: 1 })
    assert.doesNotMatch(chart.renderToSVGString(), /<text/)
  } finally {
    chart.dispose()
  }
})

test("a pile is the funnel mirrored: widest at the bottom, rising to a point, with hidden stages collapsed in place", () => {
  const data = [
    { name: "Cart", value: 50 },
    { name: "Visit", value: 100 },
    { name: "View", value: 80 },
    { name: "Buy", value: 20 },
  ]
  // Each drawn stage's name with its bottom and top edge widths and its
  // height, from the bottom of the pile up, as ECharts lays them out.
  const layout = (hidden: readonly string[]) => {
    const chart = echarts.init(null, undefined, {
      renderer: "svg",
      ssr: true,
      width: 400,
      height: 300,
    })
    try {
      chart.setOption({
        ...chartOption(
          specOf({ ...base, type: "pile", data }, hidden),
          theme,
          { width: 400, height: 300 },
          () => ""
        ),
        animation: false,
      })
      const seriesData = (
        chart as unknown as {
          getModel(): {
            getSeriesByIndex(index: number): {
              getData(): {
                count(): number
                getName(index: number): string
                getItemLayout(index: number): {
                  points: readonly (readonly [number, number])[]
                }
              }
            }
          }
        }
      )
        .getModel()
        .getSeriesByIndex(0)
        .getData()
      return (
        Array.from({ length: seriesData.count() }, (_, index) => {
          const [a, b, c, d] = seriesData.getItemLayout(index).points
          const edges = [
            { y: a![1], width: Math.abs(b![0] - a![0]) },
            { y: d![1], width: Math.abs(c![0] - d![0]) },
          ].sort((x, y) => y.y - x.y)
          return {
            name: seriesData.getName(index),
            bottom: Math.round(edges[0]!.width),
            top: Math.round(edges[1]!.width),
            base: Math.round(edges[0]!.y),
            height: Math.round(edges[0]!.y - edges[1]!.y),
          }
        })
          // A collapsed stage shares its base with the stage above it.
          .sort((x, y) => y.base - x.base || x.height - y.height)
      )
    } finally {
      chart.dispose()
    }
  }
  const all = layout([])
  assert.deepEqual(
    all.map(({ name }) => name),
    ["Visit", "View", "Cart", "Buy"]
  )
  // Each stage sits on the wider one below it and rises to a point.
  all.forEach((stage, position) => {
    assert.equal(stage.bottom, all[position - 1]?.top ?? stage.bottom)
    assert.ok(stage.height > 0)
  })
  assert.ok(all[0]!.bottom > all[1]!.bottom)
  assert.equal(all.at(-1)!.top, 0)
  // A hidden stage stays in its place with no height, and the outline stays
  // continuous across it.
  const hidden = layout(["View"])
  assert.deepEqual(
    hidden.map(({ name, height }) => [name, height > 0]),
    [
      ["Visit", true],
      ["View", false],
      ["Cart", true],
      ["Buy", true],
    ]
  )
  hidden.forEach((stage, position) =>
    assert.equal(stage.bottom, hidden[position - 1]?.top ?? stage.bottom)
  )
  for (const id of ["Visit", "Cart", "Buy"]) {
    const emphasis = legendEmphasis(
      specOf({ ...base, type: "pile", data }, ["View"]),
      id
    )
    assert.ok(emphasis?.kind === "native")
    assert.equal(
      (
        seriesOf(specOf({ ...base, type: "pile", data }, ["View"]))
          .data as readonly { name: string }[]
      )[emphasis.dataIndex as number]?.name,
      id
    )
  }
})
