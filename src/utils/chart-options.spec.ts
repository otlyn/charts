import assert from "node:assert/strict"
import test from "node:test"
import { graphic } from "echarts/core"
import { chartMotionCss } from "./chart-motion"

import {
  barLayout,
  BAR_GAP,
  BAR_WIDTH,
  axisTicks,
  chartItems,
  chartLayout,
  chartOption,
  chartRing,
  chartScene,
  chartWarnings,
  clickedItem,
  emptyPlaceholder,
  emptyPlaceholderVariant,
  fitRing,
  hasArea,
  hoveredItem,
  isAllHidden,
  isolatedHidden,
  isValidAngle,
  legendEmphasis,
  nameTicks,
  pieRing,
  PLOT_BLEED,
  plotFill,
  plotFillItems,
  radarTicks,
  ringCenter,
  sizeKey,
  sizingTicks,
  sliceEdges,
  stackBounds,
  stackPieces,
  stackSegmentExtent,
  sweepCovers,
  toggledHidden,
  tooltipPayload,
  toSeriesSpec,
  valueScale,
  visibleTotal,
  type ChartSpec,
  type ChartTheme,
  type ScalarSeriesInput,
  type SeriesInput,
} from "./chart-options"
import { echarts } from "./chart-theme"

const months = [
  { month: "January", desktop: 186, mobile: 80 },
  { month: "February", desktop: 305, mobile: 200 },
  { month: "March", desktop: 237, mobile: 120 },
  { month: "April", desktop: 73, mobile: 190 },
]

const browsers = [
  { browser: "Chrome", visitors: 275 },
  { browser: "Safari", visitors: 200 },
  { browser: "Firefox", visitors: 0 },
]

const theme: ChartTheme = {
  palette: ["c1", "c2", "c3", "c4", "c5", "c6"],
  foreground: "fg",
  mutedForeground: "muted",
  grid: "grid",
  card: "card",
  background: "background",
  fontFamily: "sans",
}

const size = { width: 400, height: 200 }
const noTooltip = () => ""

test("legacy polar bars never silently render as Cartesian bars", () => {
  const bar = {
    type: "bar",
    name: "browser",
    value: "visitors",
    label: "Visitors",
  } as const
  const polar = { ...bar, coordinateSystem: "polar" }
  assert.throws(
    () => toSeriesSpec(browsers, polar, 0),
    /Polar bars are no longer supported/
  )
  assert.equal(toSeriesSpec(browsers, bar, 0).type, "bar")
})

test("bar geometry leaves wider category and series gaps", () => {
  assert.equal(BAR_WIDTH, 0.5)
  assert.equal(BAR_GAP, 0.25)
})

const specOf = (
  rows: readonly object[],
  inputs: readonly SeriesInput[],
  overrides: Partial<ChartSpec> = {}
): ChartSpec => ({
  series: inputs.map((input, index) => toSeriesSpec(rows, input, index)),
  orientation: "vertical",
  hidden: [],
  grid: true,
  axis: true,
  tooltip: true,
  ...overrides,
})

const bar = (
  value: string,
  extra: Partial<ScalarSeriesInput> = {}
): ScalarSeriesInput => ({
  type: "bar",
  name: "month",
  value,
  label: value,
  ...extra,
})

test("reads names and values from the rows by field", () => {
  const [series] = specOf(months, [bar("desktop", { color: "chart-3" })]).series

  assert.deepEqual(series?.names, ["January", "February", "March", "April"])
  assert.deepEqual(series?.values, [186, 305, 237, 73])
  assert.equal(series?.id, "desktop")
  assert.equal(series?.color, 2)
})

test("pie legend and tooltip colors wrap together after the last token", () => {
  const rows = Array.from({ length: 14 }, (_, i) => ({
    month: `M${i}`,
    total: 1,
  }))
  const input = bar("total", { type: "pie" })
  const spec = specOf(rows, [], { series: [toSeriesSpec(rows, input, 0, 13)] })
  assert.deepEqual(
    chartItems(spec)
      .slice(-2)
      .map((item) => item.color),
    [12, 0]
  )
  assert.equal(
    tooltipPayload(spec, { dataIndex: 12 }).items[0]?.color,
    "var(--chart-13)"
  )
  assert.equal(
    tooltipPayload(spec, { dataIndex: 13 }).items[0]?.color,
    "var(--chart-1)"
  )
})

test("color tokens require a positive integer", () => {
  for (const color of ["chart-0", "chart--1", "chart-1.5"] as const) {
    assert.throws(
      () => toSeriesSpec(months, bar("desktop", { color }), 0),
      /Invalid color/
    )
  }
})

test("derives the layout from the series", () => {
  const pie = {
    type: "pie",
    name: "browser",
    value: "visitors",
    label: "V",
  } as const

  assert.equal(chartLayout(specOf(months, [bar("desktop")])), "cartesian")
  assert.equal(chartLayout(specOf(browsers, [pie])), "pie")
  assert.equal(
    chartLayout(specOf(months, [{ ...bar("desktop"), type: "radar" }])),
    "radar"
  )
})

test("rounds the value scale to nice ticks over visible series", () => {
  const spec = specOf(months, [bar("desktop"), bar("mobile")])

  assert.deepEqual(valueScale(spec), {
    min: 0,
    max: 400,
    interval: 100,
    ticks: [0, 100, 200, 300, 400],
  })
  assert.equal(valueScale({ ...spec, hidden: ["desktop"] }).max, 200)
})

test("adds stacked series up per point", () => {
  const spec = specOf(months, [
    bar("desktop", { stack: "total" }),
    bar("mobile", { stack: "total" }),
  ])

  assert.equal(valueScale(spec).max, 600)
})

test("fills areas in their series color without filling plain lines", () => {
  const areaTheme = {
    ...theme,
    palette: ["#4680c3", "#4fa193", "rgba(196, 94, 72, 1)"],
  }
  const colors = ["rgba(196, 94, 72, 1)", "#4fa193", "rgba(196, 94, 72, 1)"]
  const inputs = [
    bar("desktop", { type: "line", areaStyle: true, color: "chart-3" }),
    bar("mobile", { type: "line", areaStyle: true }),
    bar("plain", { type: "line" }),
  ]

  for (const stack of [undefined, "total"]) {
    const spec = specOf(
      months,
      inputs.map((input) => ({ ...input, stack }))
    )
    const option = chartOption(spec, areaTheme, size, noTooltip)
    const series = option.series

    assert.ok(hasArea(spec))
    assert.ok(Array.isArray(series))
    // The palette is assigned by position, so the series it colors come first.
    assert.deepEqual(option.color, colors)
    assert.deepEqual(
      series.map(({ name }) => name),
      ["desktop", "mobile", "plain", "desktop", "mobile"]
    )

    series.slice(0, 3).forEach((line) => {
      assert.ok(line.type === "line")
      assert.equal(line.areaStyle, undefined)
      assert.deepEqual(line.lineStyle, {
        width: 2,
        cap: "round",
        join: "round",
      })
      assert.equal(line.stack, stack)
    })
    series.slice(3).forEach((fill, index) => {
      assert.ok(fill.type === "line")
      assert.deepEqual(fill.areaStyle, { opacity: 0.2 })
      assert.equal(fill.color, colors[index])
      assert.deepEqual(fill.lineStyle, { width: 0 })
      // Native emphasis must not reorder fills at their line boundaries.
      assert.deepEqual(fill.emphasis, { disabled: true })
      // Listed, highlighted and tracked once, through its line.
      assert.deepEqual(fill.tooltip, { show: false })
      // Its own stack, so a fill doesn't stack on its line.
      assert.equal(fill.stack, stack && `${stack}:fill`)
    })
  }

  assert.equal(hasArea(specOf(months, [bar("desktop")])), false)
})

test("keeps plain bars at their normal color and blurs other series on emphasis", () => {
  const option = chartOption(
    specOf(months, [bar("desktop"), bar("mobile")]),
    theme,
    size,
    noTooltip
  )

  assert.ok(Array.isArray(option.series))
  option.series.forEach((series) => {
    assert.equal(series.type, "bar")
    assert.deepEqual(series.emphasis, {
      focus: "series",
      itemStyle: { color: "inherit" },
    })
    assert.deepEqual(series.blur, { itemStyle: { opacity: 0.2 } })
  })
})

test("pie, donut and rose emphasis fade the fill without fading the separator", () => {
  const ringTheme = { ...theme, palette: ["#123456", "#abcdef", "#765432"] }
  for (const input of [
    { type: "pie", name: "browser", value: "visitors", label: "Visitors" },
    {
      type: "pie",
      name: "browser",
      value: "visitors",
      label: "Visitors",
      radius: ["40%", "80%"],
    },
    {
      type: "pie",
      name: "browser",
      value: "visitors",
      label: "Visitors",
      roseType: "area",
    },
  ] as const) {
    const option = chartOption(
      specOf(browsers, [input]),
      ringTheme,
      size,
      noTooltip
    )
    assert.ok(Array.isArray(option.series))
    const [series] = option.series
    assert.ok(series && series.type === "pie")
    assert.deepEqual(series.itemStyle, {
      borderColor: theme.card,
      borderWidth: 2,
    })
    assert.equal(series.padAngle ?? 0, 0)
    assert.deepEqual(series.emphasis, {
      focus: "self",
      scale: false,
      itemStyle: { color: "inherit" },
    })
    assert.ok(series.data?.length)
    for (const item of series.data) {
      assert.ok(item && typeof item === "object" && !Array.isArray(item))
      assert.equal(item.blur?.itemStyle?.opacity, 1)
      assert.match(String(item.blur?.itemStyle?.color), /^rgba\(.*,\s*0\.2\)$/)
    }
  }
})

test("disables native line emphasis so CSS preserves stroke order on hover", () => {
  const spec = specOf(months, [
    bar("desktop", { type: "line", color: "chart-3" }),
    bar("mobile", { type: "line", areaStyle: true }),
  ])
  const option = chartOption(
    spec,
    { ...theme, palette: ["#4680c3", "#4fa193", "#c45e48"] },
    size,
    noTooltip
  )

  assert.ok(Array.isArray(option.series))
  assert.deepEqual(
    option.series.slice(0, 2).map((series) => {
      assert.equal(series.type, "line")
      return series.emphasis
    }),
    [{ disabled: true }, { disabled: true }]
  )
})

test("draws smooth, linear and stepped lines and area edges alike", () => {
  for (const [extra, smooth, step] of [
    [{}, true, undefined],
    [{ smooth: false }, false, undefined],
    [{ smooth: false, step: "end" }, false, "end"],
    [{ smooth: false, step: "middle", areaStyle: true }, false, "middle"],
  ] as const) {
    const option = chartOption(
      specOf(months, [bar("desktop", { type: "line", ...extra })]),
      theme,
      size,
      noTooltip
    )
    assert.ok(Array.isArray(option.series))
    // The visible stroke and, for areas, its fill take the same path.
    for (const series of option.series) {
      assert.equal(series.type, "line")
      assert.deepEqual([series.smooth, series.step], [smooth, step])
    }
  }
})

test("replays the entry animation when a line's curve or steps change", () => {
  const scene = (extra: Partial<ScalarSeriesInput>, hidden: string[] = []) =>
    chartScene(
      specOf(months, [bar("desktop", { type: "line", ...extra })], { hidden })
    )
  const ids = (extra: Partial<ScalarSeriesInput>) => {
    const { series } = chartOption(
      specOf(months, [
        bar("desktop", { type: "line", areaStyle: true, ...extra }),
      ]),
      theme,
      size,
      noTooltip
    )
    assert.ok(Array.isArray(series))
    return series.map(({ id }) => id)
  }
  const styles: readonly Partial<ScalarSeriesInput>[] = [
    {},
    { smooth: false },
    { smooth: false, step: "end" },
    { smooth: false, step: "middle" },
  ]
  // Each style is a new scene, and new series, which ECharts draws afresh.
  assert.equal(new Set(styles.map((style) => scene(style))).size, styles.length)
  const seriesIds = styles.flatMap(ids)
  assert.equal(new Set(seriesIds).size, seriesIds.length)
  // Hiding a line still morphs, and a bar ignores its curve setting.
  assert.equal(scene({}, ["desktop"]), scene({}))
  assert.equal(
    chartScene(specOf(months, [bar("desktop", { smooth: false })])),
    chartScene(specOf(months, [bar("desktop")]))
  )
})

test("names the filled shapes the plot fades and highlights", () => {
  const line = bar("desktop", { type: "line" })
  const pie = {
    type: "pie",
    name: "browser",
    value: "visitors",
    label: "V",
  } as const

  assert.equal(plotFill(specOf(months, [{ ...line, areaStyle: true }])), "area")
  assert.equal(
    plotFill(specOf(months, [{ ...bar("desktop"), type: "radar" }])),
    "radar"
  )
  assert.equal(plotFill(specOf(months, [line])), null)
  assert.equal(plotFill(specOf(months, [bar("desktop")])), null)
  assert.equal(plotFill(specOf(browsers, [pie])), null)
})

test("targets the corresponding bar or line series for legend emphasis", () => {
  for (const extra of [{}, { stack: "total" }, { type: "line" as const }]) {
    const spec = specOf(months, [bar("desktop", extra), bar("mobile", extra)])

    assert.deepEqual(
      legendEmphasis(spec, "mobile"),
      extra.type === "line"
        ? { kind: "line", lineIndex: 1 }
        : { kind: "native", seriesIndex: 1 }
    )
    assert.equal(
      hoveredItem(spec, { seriesName: "mobile", name: "January" }),
      "mobile"
    )
    assert.equal(
      legendEmphasis({ ...spec, hidden: ["mobile"] }, "mobile"),
      null
    )
    assert.equal(
      hoveredItem({ ...spec, hidden: ["mobile"] }, { seriesName: "mobile" }),
      null
    )
    assert.equal(legendEmphasis(spec, "missing"), null)
    assert.equal(legendEmphasis(spec, null), null)
    assert.equal(hoveredItem(spec, {}), null)
    assert.deepEqual(spec.hidden, [])
  }
})

test("reports line hover independently of clickability", () => {
  for (const clickable of [false, true]) {
    const spec = specOf(months, [bar("desktop", { type: "line", clickable })])
    const option = chartOption(spec, theme, size, noTooltip)
    assert.ok(Array.isArray(option.series))
    const line = option.series[0]
    assert.ok(line?.type === "line")
    assert.equal(line.triggerEvent, true)
    assert.equal(line.cursor, clickable ? "pointer" : "default")
    assert.equal(spec.series[0]?.clickable, clickable)
  }
})

test("does not emphasize absent or fully hidden chart items", () => {
  const specs = [
    specOf(months, []),
    specOf(months, [bar("desktop")], { hidden: ["desktop"] }),
    specOf(months, [bar("desktop", { type: "line", areaStyle: true })], {
      hidden: ["desktop"],
    }),
    specOf(months, [bar("desktop", { type: "radar" })], {
      hidden: ["desktop"],
    }),
    specOf(
      browsers,
      [{ type: "pie", name: "browser", value: "visitors", label: "Visitors" }],
      { hidden: ["Chrome", "Safari", "Firefox"] }
    ),
  ]

  for (const spec of specs) {
    const snapshot = JSON.stringify(spec)
    for (const id of [null, "", "missing", "desktop", "Chrome"]) {
      assert.equal(legendEmphasis(spec, id), null)
    }
    for (const params of [
      {},
      { seriesName: "desktop" },
      { name: "Chrome" },
      { seriesName: "missing", name: "missing" },
    ]) {
      assert.equal(hoveredItem(spec, params), null)
    }
    assert.deepEqual(plotFillItems(spec), [])
    assert.equal(JSON.stringify(spec), snapshot)
  }
})

test("targets native bars and visible line indexes across hidden items and orientations", () => {
  for (const orientation of ["horizontal", "vertical"] as const) {
    for (const type of ["bar", "line"] as const) {
      const spec = specOf(
        months,
        [bar("desktop", { type }), bar("mobile", { type })],
        { hidden: ["desktop"], orientation }
      )

      assert.deepEqual(
        legendEmphasis(spec, "mobile"),
        type === "line"
          ? { kind: "line", lineIndex: 0 }
          : { kind: "native", seriesIndex: 1 }
      )
      assert.equal(
        hoveredItem(spec, { seriesName: "mobile", name: "desktop" }),
        "mobile"
      )
      assert.equal(hoveredItem(spec, { name: "mobile" }), null)
    }
  }
})

test("resolves current ids rather than labels or stale series positions", () => {
  const spec = specOf(months, [
    bar("desktop", { type: "line", areaStyle: true, label: "Same label" }),
    bar("mobile", { type: "line", areaStyle: true, label: "Same label" }),
  ])
  const reordered = { ...spec, series: [...spec.series].reverse() }

  assert.deepEqual(legendEmphasis(spec, "mobile"), {
    kind: "fill",
    fillIndex: 1,
  })
  assert.deepEqual(legendEmphasis(reordered, "mobile"), {
    kind: "fill",
    fillIndex: 0,
  })
  assert.equal(legendEmphasis(spec, "Same label"), null)
  assert.equal(hoveredItem(spec, { seriesName: "Same label" }), null)
  assert.equal(hoveredItem(spec, { seriesName: "mobile" }), "mobile")
  assert.deepEqual(
    spec.series.map(({ id }) => id),
    ["desktop", "mobile"]
  )
})

test("keeps unstacked area opacity fixed when filled series are hidden", () => {
  const spec = specOf(months, [
    bar("plain", { type: "line" }),
    bar("desktop", { type: "line", areaStyle: true }),
    bar("mobile", { type: "line", areaStyle: true }),
  ])

  for (const hidden of [[], ["desktop"], ["desktop", "mobile"]]) {
    const { series } = chartOption({ ...spec, hidden }, theme, size, noTooltip)
    assert.ok(Array.isArray(series))
    assert.deepEqual(
      series.flatMap((item) =>
        item.type === "line" && item.areaStyle ? [item.areaStyle.opacity] : []
      ),
      [0.2, 0.2]
    )
  }
})

test("keeps stacked area opacity fixed when a series is hidden", () => {
  const spec = specOf(months, [
    bar("desktop", { type: "line", areaStyle: true, stack: "total" }),
    bar("mobile", { type: "line", areaStyle: true, stack: "total" }),
  ])

  for (const hidden of [[], ["desktop"]]) {
    const { series } = chartOption({ ...spec, hidden }, theme, size, noTooltip)
    assert.ok(Array.isArray(series))
    assert.deepEqual(
      series.flatMap((item) =>
        item.type === "line" && item.areaStyle ? [item.areaStyle.opacity] : []
      ),
      [0.2, 0.2]
    )
  }
})

test("targets visible area fills in paint order, independently of color", () => {
  const spec = specOf(months, [
    bar("plain", { type: "line" }),
    bar("desktop", { type: "line", areaStyle: true, color: "chart-1" }),
    bar("mobile", { type: "line", areaStyle: true, color: "chart-1" }),
  ])

  assert.deepEqual(legendEmphasis(spec, "mobile"), {
    kind: "fill",
    fillIndex: 1,
  })
  const hidden = { ...spec, hidden: ["desktop"] }
  assert.deepEqual(legendEmphasis(hidden, "mobile"), {
    kind: "fill",
    fillIndex: 0,
  })
  assert.deepEqual(
    plotFillItems(hidden).map(({ id }) => id),
    ["mobile"]
  )
  assert.deepEqual(legendEmphasis(hidden, "plain"), {
    kind: "line",
    lineIndex: 0,
  })
  assert.equal(legendEmphasis(hidden, "desktop"), null)
})

test("targets visible radar polygons without native emphasis", () => {
  const spec = specOf(months, [
    bar("desktop", { type: "radar" }),
    bar("mobile", { type: "radar" }),
  ])
  const mobile = { kind: "polygon" }

  assert.deepEqual(legendEmphasis(spec, "mobile"), mobile)
  // ECharts appends a restored polygon after the others, so position can't
  // identify it.
  assert.deepEqual(
    legendEmphasis({ ...spec, hidden: ["desktop"] }, "mobile"),
    mobile
  )
  assert.equal(
    hoveredItem(spec, { seriesName: "radar", name: "mobile" }),
    "mobile"
  )
  assert.deepEqual(
    plotFillItems({ ...spec, hidden: ["desktop", "mobile"] }),
    []
  )
})

test("targets individual pie slices by raw data index", () => {
  const pie = specOf(
    browsers,
    [{ type: "pie", name: "browser", value: "visitors", label: "Visitors" }],
    { hidden: ["Chrome"] }
  )
  assert.deepEqual(legendEmphasis(pie, "Safari"), {
    kind: "native",
    seriesIndex: 0,
    dataIndex: 1,
  })
  assert.equal(hoveredItem(pie, { name: "Safari" }), "Safari")
  assert.equal(hoveredItem(pie, { name: "Chrome" }), null)
  assert.equal(legendEmphasis(pie, "Chrome"), null)
})

test("keeps radar styling and series colors consistent as series are added", () => {
  const inputs = [
    bar("desktop", { type: "radar", color: "chart-3" }),
    bar("mobile", { type: "radar" }),
    ...Array.from({ length: 98 }, (_, index) =>
      bar(`series-${index + 2}`, { type: "radar" })
    ),
  ]

  for (const count of [1, 2, 6, 100]) {
    const spec = specOf(months, inputs.slice(0, count))
    const option = chartOption(spec, theme, size, noTooltip)

    assert.ok(Array.isArray(option.color))
    assert.deepEqual(option.color.slice(0, 2), ["c3", "c2"].slice(0, count))
    assert.ok(Array.isArray(option.series))
    const radar = option.series[0]
    assert.ok(radar?.type === "radar")
    assert.deepEqual(radar.areaStyle, { opacity: 0.2 })
    assert.deepEqual(radar.lineStyle, {
      width: 2,
      cap: "round",
      join: "round",
    })
    assert.deepEqual(radar.emphasis, { disabled: true })
    assert.equal(radar.data?.length, count)
  }
})

test("keeps bar shadows behind bars and dashed cursors in the line series' layer", () => {
  for (const input of [
    bar("desktop"),
    bar("desktop", { stack: "total" }),
    bar("desktop", { type: "line" }),
    bar("desktop", { type: "line", areaStyle: true }),
  ]) {
    const { tooltip, series } = chartOption(
      specOf(months, [input]),
      theme,
      size,
      noTooltip
    )

    assert.ok(tooltip && !Array.isArray(tooltip))
    assert.ok(Array.isArray(series))
    // A cursor shares the layer of the lines, between their strokes and dots.
    assert.equal(tooltip.axisPointer?.z, input.type === "line" ? 4 : 3)
    assert.deepEqual(
      series.map(({ z }) => z),
      input.areaStyle ? [4, 2] : [4]
    )
  }
})

test("uses the bar hover fill with the grid color as a fallback", () => {
  for (const barHoverFill of ["rgba(20, 20, 20, 0.05)", undefined]) {
    const { tooltip } = chartOption(
      specOf(months, [bar("desktop")]),
      { ...theme, barHoverFill },
      size,
      noTooltip
    )

    assert.ok(tooltip && !Array.isArray(tooltip))
    assert.deepEqual(tooltip.axisPointer?.shadowStyle, {
      color: barHoverFill ?? theme.grid,
    })
  }
})

test("line axis pointers retain temporary dots without enabling native stroke emphasis", () => {
  for (const orientation of ["vertical", "horizontal"] as const) {
    for (const extra of [{}, { stack: "total" }, { areaStyle: true }]) {
      const option = chartOption(
        specOf(months, [bar("desktop", { type: "line", ...extra })], {
          orientation,
        }),
        theme,
        size,
        noTooltip
      )
      const axisOption =
        orientation === "vertical" ? option.xAxis : option.yAxis
      assert.ok(axisOption)
      const axis = Array.isArray(axisOption) ? axisOption[0] : axisOption
      assert.ok(axis)
      assert.equal(axis.axisPointer?.triggerEmphasis, true)
      assert.ok(Array.isArray(option.series))
      const line = option.series[0]
      assert.ok(line?.type === "line")
      assert.equal(line.showSymbol, false)
      assert.deepEqual(line.emphasis, { disabled: true })
    }
  }
})

test("spans a whole range for all-zero data", () => {
  const spec = specOf(
    months.map(({ month }) => ({ month, desktop: 0 })),
    [bar("desktop")]
  )

  assert.deepEqual(valueScale(spec), {
    min: 0,
    max: 5,
    interval: 1,
    ticks: [0, 1, 2, 3, 4, 5],
  })
})

test("keeps a usable scale when everything is hidden", () => {
  const spec = specOf(months, [bar("desktop")], { hidden: ["desktop"] })
  const scale = valueScale(spec)

  assert.equal(scale.min, 0)
  assert.equal(scale.max, 5)
  assert.equal(scale.interval, 1)
  assert.deepEqual(scale.ticks, [0, 1, 2, 3, 4, 5])
})

test("empty data uses integer ticks shared by the axis, grid and engine", () => {
  const spec = specOf([], [bar("desktop")])
  assert.deepEqual(valueScale(spec).ticks, [0, 1, 2, 3, 4, 5])
  assert.deepEqual(valueScale(spec, 3).ticks, [0, 1, 2, 3])
  assert.deepEqual(
    axisTicks(spec, "left").map(({ value }) => value),
    [0, 1, 2, 3, 4, 5]
  )
  const option = chartOption(spec, theme, size, noTooltip)
  const axis = option.yAxis
  assert.ok(axis && !Array.isArray(axis) && axis.type === "value")
  assert.equal(axis.min, 0)
  assert.equal(axis.max, 5)
  assert.equal(axis.interval, 1)
})

test("non-zero fractional data retains its fractional scale", () => {
  const spec = specOf([{ month: "January", desktop: 0.8 }], [bar("desktop")])
  assert.deepEqual(valueScale(spec), {
    min: 0,
    max: 0.8,
    interval: 0.2,
    ticks: [0, 0.2, 0.4, 0.6, 0.8],
  })
})

test("places bar names mid-band and line names edge to edge", () => {
  const bars = specOf(months, [bar("desktop")])
  const lines = specOf(months, [{ ...bar("desktop"), type: "line" }])

  assert.deepEqual(
    nameTicks(bars).map(({ position }) => position),
    [0.125, 0.375, 0.625, 0.875]
  )
  assert.deepEqual(
    nameTicks(lines).map(({ position }) => position),
    [0, 1 / 3, 2 / 3, 1]
  )
})

test("an axis keeps room for the values it shows with every series shown", () => {
  const rows = [
    { month: "January", revenue: 186, expenses: -150 },
    { month: "February", revenue: 305, expenses: -260 },
  ]
  const spec = specOf(rows, [
    bar("revenue", { stack: "total" }),
    bar("expenses", { stack: "total" }),
  ])
  const values = (ticks: readonly { value: string | number }[]) =>
    ticks.map(({ value }) => value)

  // Every series shown: nothing extra to make room for.
  assert.deepEqual(sizingTicks(spec, "left"), [])
  // Without expenses, the scale starts at zero; its negative values are kept.
  const hidden = { ...spec, hidden: ["expenses"] }
  assert.ok(
    values(axisTicks(hidden, "left")).every((value) => Number(value) >= 0)
  )
  assert.deepEqual(
    values(sizingTicks(hidden, "left")),
    values(axisTicks(spec, "left")).filter(
      (value) => !values(axisTicks(hidden, "left")).includes(value)
    )
  )
  assert.ok(
    values(sizingTicks(hidden, "left")).some((value) => Number(value) < 0)
  )
  // The names don't change as series are hidden.
  assert.deepEqual(sizingTicks(hidden, "bottom"), [])
})

test("puts names and values on the sides the orientation implies", () => {
  const vertical = specOf(months, [bar("desktop")])
  const horizontal = { ...vertical, orientation: "horizontal" as const }

  assert.equal(axisTicks(vertical, "bottom")[0]?.value, "January")
  assert.equal(axisTicks(vertical, "left")[0]?.value, 0)
  // Vertical value ticks run from the top, so zero sits at the bottom.
  assert.equal(axisTicks(vertical, "left")[0]?.position, 1)
  assert.equal(axisTicks(horizontal, "left")[0]?.value, "January")
  assert.equal(axisTicks(horizontal, "bottom")[0]?.position, 0)
})

test("gives ECharts the same scale as the DOM ticks", () => {
  const spec = specOf(months, [bar("desktop")])
  const option = chartOption(spec, theme, size, noTooltip)
  const { min, max, interval } = valueScale(spec)

  assert.deepEqual(option.yAxis, {
    type: "value",
    min,
    max,
    interval,
    show: false,
  })

  // The canvas bleeds past the plot by as much as the grid is inset.
  assert.deepEqual(option.grid, {
    left: PLOT_BLEED,
    right: PLOT_BLEED,
    top: PLOT_BLEED,
    bottom: PLOT_BLEED,
    outerBoundsMode: "none",
  })
})

test("line grids reach category edges and inset value-axis boundaries", () => {
  const rows = [
    { month: "January", floor: 0, cap: 100 },
    { month: "February", floor: 0, cap: 100 },
  ]
  for (const orientation of ["vertical", "horizontal"] as const) {
    for (const areaStyle of [false, true]) {
      const spec = specOf(
        rows,
        ["floor", "cap"].map((value) => ({
          ...bar(value),
          type: "line",
          ...(areaStyle && { areaStyle: true, stack: "total" }),
        })),
        { orientation }
      )
      const snapshot = JSON.stringify(spec)
      const option = chartOption(spec, theme, size, noTooltip)
      const lineGrid = {
        left: PLOT_BLEED + (orientation === "horizontal" ? 1 : 0),
        right: PLOT_BLEED + (orientation === "horizontal" ? 1 : 0),
        top: PLOT_BLEED + (orientation === "vertical" ? 1 : 0),
        bottom: PLOT_BLEED + (orientation === "vertical" ? 1 : 0),
        outerBoundsMode: "none",
      }
      const fillGrid = {
        left: PLOT_BLEED,
        right: PLOT_BLEED,
        top: PLOT_BLEED,
        bottom: PLOT_BLEED,
        outerBoundsMode: "none",
      }
      assert.deepEqual(option.grid, areaStyle ? [lineGrid, fillGrid] : lineGrid)
      if (areaStyle && Array.isArray(option.series)) {
        const fill = option.series.at(-1)
        assert.equal(fill?.type, "line")
        if (fill?.type !== "line") return
        assert.equal(fill.xAxisIndex, 1)
        assert.equal(fill.yAxisIndex, 1)
      }
      const length =
        (orientation === "vertical" ? size.height : size.width) - 2 * PLOT_BLEED
      const ticks = axisTicks(
        spec,
        orientation === "vertical" ? "left" : "bottom",
        size
      )
      assert.equal(ticks[0]?.value, 0)
      assert.equal(ticks.at(-1)?.value, 100)
      assert.ok(
        Math.abs(
          ticks[0]!.position -
            (orientation === "vertical" ? 1 - 1 / length : 1 / length)
        ) < 1e-12
      )
      assert.ok(
        Math.abs(
          ticks.at(-1)!.position -
            (orientation === "vertical" ? 1 / length : 1 - 1 / length)
        ) < 1e-12
      )
      assert.equal(JSON.stringify(spec), snapshot)
    }
  }
})

test("step turns reserve a pixel only at the matching category boundary", () => {
  for (const orientation of ["vertical", "horizontal"] as const) {
    const [start, end] =
      orientation === "vertical"
        ? (["left", "right"] as const)
        : (["top", "bottom"] as const)
    const length =
      (orientation === "vertical" ? size.width : size.height) - 2 * PLOT_BLEED
    for (const step of ["start", "middle", "end"] as const) {
      const spec = specOf(months, [bar("desktop", { type: "line", step })], {
        orientation,
      })
      const { grid } = chartOption(spec, theme, size, noTooltip)
      assert.ok(grid && !Array.isArray(grid))
      assert.equal(grid[start], PLOT_BLEED + Number(step === "start"))
      assert.equal(grid[end], PLOT_BLEED + Number(step === "end"))
      const ticks = nameTicks(spec, size)
      assert.equal(ticks[0]?.position, Number(step === "start") / length)
      assert.equal(ticks.at(-1)?.position, 1 - Number(step === "end") / length)
    }
  }
})

test("area curves keep the value range while reserving edge stroke space", () => {
  for (const mobile of [0, 7]) {
    const spec = specOf(
      [
        { month: "Jan", desktop: 11, mobile },
        { month: "Feb", desktop: 11, mobile },
      ],
      ["desktop", "mobile"].map((value) => ({
        ...bar(value),
        type: "line",
        areaStyle: true,
        stack: "total",
      }))
    )
    assert.deepEqual(chartOption(spec, theme, size, noTooltip).grid, [
      {
        left: PLOT_BLEED,
        right: PLOT_BLEED,
        top: PLOT_BLEED + 1,
        bottom: PLOT_BLEED + 1,
        outerBoundsMode: "none",
      },
      {
        left: PLOT_BLEED,
        right: PLOT_BLEED,
        top: PLOT_BLEED,
        bottom: PLOT_BLEED,
        outerBoundsMode: "none",
      },
    ])
    assert.equal(
      Number(axisTicks(spec, "left", size)[0]?.position.toFixed(12)),
      Number((1 - 1 / (size.height - 2 * PLOT_BLEED)).toFixed(12))
    )
  }
})

test("swaps the axes for horizontal charts", () => {
  const spec = specOf(months, [bar("desktop")], { orientation: "horizontal" })
  const option = chartOption(spec, theme, size, noTooltip) as {
    xAxis: { type: string }
    yAxis: { type: string; inverse: boolean }
  }

  assert.equal(option.xAxis.type, "value")
  assert.equal(option.yAxis.type, "category")
  assert.equal(option.yAxis.inverse, true)
})

test("keeps a hidden stacked segment in place at zero size", () => {
  const spec = specOf(
    months,
    [bar("desktop", { stack: "total" }), bar("mobile", { stack: "total" })],
    { hidden: ["mobile"] }
  )
  const option = chartOption(spec, theme, size, noTooltip) as {
    series: { data: number[][] }[]
  }
  const [desktop, mobile] = option.series

  // [category, start, end, low, high]
  assert.deepEqual(desktop?.data[0], [0, 0, 186, 0, 186])
  assert.deepEqual(mobile?.data[0], [0, 186, 186, 0, 186])
})

test("stacks negative values down from zero and positive ones up, in series order", () => {
  const values = [100, -40, 50, -20, 0]
  const shown = values.map((value) => value !== 0)
  assert.deepEqual(stackPieces(values, shown), [
    { start: 0, end: 100 },
    { start: 0, end: -40 },
    { start: 100, end: 150 },
    { start: -40, end: -60 },
    { start: 150, end: 150 },
  ])
  assert.deepEqual(stackBounds(stackPieces(values, shown)), {
    low: -60,
    high: 150,
  })
  // A hidden negative keeps its place below zero, at zero size.
  const hidden = stackPieces(values, [true, false, true, true, false])
  assert.deepEqual(hidden[1], { start: 0, end: 0 })
  assert.deepEqual(hidden[3], { start: 0, end: -20 })
  assert.deepEqual(stackBounds(hidden), { low: -20, high: 150 })
})

test("opposite stacks leave 1px on each side of zero with rounded tips", () => {
  const rows = [{ month: "January", income: 100, costs: -40 }]
  for (const orientation of ["vertical", "horizontal"] as const) {
    const option = chartOption(
      specOf(
        rows,
        [bar("income", { stack: "total" }), bar("costs", { stack: "total" })],
        { orientation }
      ),
      { ...theme, barRadius: 4 },
      size,
      noTooltip
    ) as {
      series: {
        data: number[][]
        renderItem: (
          params: unknown,
          api: unknown
        ) => {
          shape: { x: number; y: number; width: number; height: number }
          clipPath: {
            shape: {
              x: number
              y: number
              width: number
              height: number
              r: number[]
            }
          }
        }
      }[]
    }
    // A plot where one value is one pixel, and the zero line sits at 200.
    const coord = ([name, amount]: number[]) =>
      orientation === "vertical"
        ? [name! * 10, 200 - amount!]
        : [200 + amount!, name! * 10]
    const drawn = option.series.map(({ data, renderItem }) =>
      renderItem(
        {},
        {
          value: (index: number) => data[0]![index],
          visual: () => "rgb(70, 128, 195)",
          coord: (point: number[]) =>
            coord(orientation === "vertical" ? point : [point[1]!, point[0]!]),
          size: () => [10, 10],
        }
      )
    )
    // Distances from zero, outward above or right of it.
    const span = ({ x, y, width, height }: (typeof drawn)[number]["shape"]) =>
      orientation === "vertical"
        ? { from: 200 - (y + height), to: 200 - y }
        : { from: x - 200, to: x + width - 200 }
    const [income, costs] = drawn.map(({ shape }) => span(shape))
    assert.deepEqual(income, { from: 1, to: 100 })
    assert.deepEqual(costs, { from: -40, to: -1 })
    assert.deepEqual(
      drawn.map(({ clipPath }) => clipPath.shape.r),
      orientation === "vertical"
        ? [
            [4, 4, 0, 0],
            [0, 0, 4, 4],
          ]
        : [
            [0, 4, 4, 0],
            [4, 0, 0, 4],
          ]
    )
  }
})

test("keeps both gaps around a hiding segment until it is gone, then merges them", () => {
  // Three segments of 40px; the middle one hides as its size falls to zero,
  // and the one above moves down with it.
  const middle = (size: number) => stackSegmentExtent(40, 40 + size, 80 + size)
  const above = (size: number) =>
    stackSegmentExtent(40 + size, 80 + size, 80 + size)
  const below = stackSegmentExtent(0, 40, 80)

  // The stack's ends get no gap; joins get half of it on each side.
  assert.deepEqual(below, { from: 0, to: 39 })
  assert.deepEqual(above(40).to, 120)
  for (const size of [40, 20, 5, 2]) {
    assert.equal(middle(size).from - below.to, 2)
    assert.equal(above(size).from - middle(size).to, 2)
    assert.equal(middle(size).to - middle(size).from, size - 2)
  }
  // Below 2px the segment is gone, and the two gaps close up into one.
  for (const size of [1.5, 1, 0.5, 0]) {
    assert.equal(middle(size).to - middle(size).from, 0)
    assert.equal(above(size).from - below.to, size + 2)
  }
})

test("closes an end segment's gap into the end of its bar as it hides", () => {
  const below = (size: number) => stackSegmentExtent(0, 40, 40 + size)
  const top = (size: number) => stackSegmentExtent(40, 40 + size, 40 + size)

  for (const size of [40, 10, 1]) {
    assert.equal(top(size).from - below(size).to, 2)
    assert.equal(top(size).to, 40 + size)
  }
  for (const size of [0.75, 0.25, 0]) {
    assert.equal(top(size).to - top(size).from, 0)
    // Only the vanishing segment's own extent is left blank above the bar.
    assert.equal(40 - below(size).to, size)
  }
})

test("keeps stacked bars at their normal color and blurs other series on emphasis", () => {
  for (const orientation of ["vertical", "horizontal"] as const) {
    const spec = specOf(months, [bar("desktop", { stack: "total" })], {
      orientation,
    })
    const option = chartOption(spec, theme, size, noTooltip) as {
      series: {
        data: number[][]
        renderItem: (
          params: unknown,
          api: unknown
        ) => {
          style: { fill: string }
          focus: string
          emphasis: { style: { fill: string } }
          blur: { style: { opacity: number } }
        }
      }[]
    }
    const [series] = option.series
    const row = series?.data[0] ?? []
    const segment = series?.renderItem(
      {},
      {
        value: (index: number) => row[index],
        visual: () => "rgb(70, 128, 195)",
        coord: ([x, y]: number[]) => [x, y],
        size: () => [10, 10],
      }
    )

    assert.equal(segment?.style.fill, "rgb(70, 128, 195)")
    assert.equal(segment?.focus, "series")
    assert.equal(segment?.emphasis.style.fill, "inherit")
    assert.equal(segment?.blur.style.opacity, 0.2)
  }
})

test("shrinks hidden stacked bars instead of removing them", () => {
  const spec = specOf(
    months,
    [bar("desktop", { stack: "total" }), bar("mobile", { stack: "total" })],
    { hidden: ["mobile"] }
  )
  const option = chartOption(spec, theme, size, noTooltip) as {
    legend: { selected: Record<string, boolean> }
  }

  // Still drawn, at zero size, so it can animate out and back in.
  assert.deepEqual(option.legend.selected, { desktop: true, mobile: true })
  assert.deepEqual(
    tooltipPayload(spec, [
      { seriesName: "desktop", dataIndex: 0 },
      { seriesName: "mobile", dataIndex: 0 },
    ]).items.map(({ id }) => id),
    ["desktop"]
  )
})

test("lists pie slices as items and hides them through the legend", () => {
  const spec = specOf(
    browsers,
    [
      {
        type: "pie",
        name: "browser",
        value: "visitors",
        label: "Visitors",
        radius: ["58%", "85%"],
      },
    ],
    { hidden: ["Safari"] }
  )
  const option = chartOption(spec, theme, size, noTooltip) as {
    legend: { selected: Record<string, boolean> }
    series: { radius: string[] }[]
  }

  assert.deepEqual(
    chartItems(spec).map(({ id }) => id),
    ["Chrome", "Safari", "Firefox"]
  )
  assert.deepEqual(option.legend.selected, {
    Chrome: true,
    Safari: false,
    Firefox: true,
  })
  assert.deepEqual(option.series[0]?.radius, ["58%", "85%"])
  assert.equal(visibleTotal(spec), 275)
})

test("reports when every item is hidden", () => {
  const spec = specOf(months, [bar("desktop"), bar("mobile")])

  assert.equal(isAllHidden(spec), false)
  assert.equal(isAllHidden({ ...spec, hidden: ["desktop", "mobile"] }), true)
})

test("toggles and isolates items without changing the input", () => {
  const items = chartItems(specOf(months, [bar("desktop"), bar("mobile")]))
  const hidden = Object.freeze(["mobile"])

  assert.deepEqual(toggledHidden(hidden, "mobile"), [])
  assert.deepEqual(toggledHidden(hidden, "desktop"), ["mobile", "desktop"])
  assert.deepEqual(isolatedHidden(items, [], "desktop"), ["mobile"])
  // Isolating the only visible item shows everything again.
  assert.deepEqual(isolatedHidden(items, hidden, "desktop"), [])
})

test("builds the tooltip payload from the spec", () => {
  const spec = specOf(months, [bar("desktop", { label: "Desktop" })])

  assert.deepEqual(
    tooltipPayload(spec, [{ seriesName: "desktop", dataIndex: 1 }]),
    {
      title: "February",
      items: [
        {
          id: "desktop",
          label: "Desktop",
          value: 305,
          color: "var(--chart-1)",
        },
      ],
    }
  )
})

test("maps a click to the item it landed on", () => {
  const spec = specOf(months, [bar("desktop", { label: "Desktop" })])
  const clicked = clickedItem(spec, { seriesName: "desktop", dataIndex: 2 })

  assert.equal(clicked?.id, "desktop")
  assert.equal(clicked?.name, "March")
  assert.equal(clicked?.value, 237)
  assert.equal(clickedItem(spec, { seriesName: "" }), undefined)
})

test("places radar labels outside each spoke, starting at the top", () => {
  const spec = specOf(months, [{ ...bar("desktop"), type: "radar" }])
  const [top, right] = radarTicks(spec, { width: 200, height: 200 })

  assert.equal(top?.x, 0.5)
  assert.ok((top?.y ?? 1) < 0.5 - 0.75 / 2)
  assert.deepEqual([right?.dx, right?.dy], [1, 0])
})

test("redraws on resize only when what is drawn changes", () => {
  const bars = specOf(months, [bar("desktop")])
  const pie = (minSize?: number) =>
    specOf(browsers, [
      { type: "pie", name: "browser", value: "visitors", label: "V", minSize },
    ])

  // The renderer fits the corners without rebuilding the options.
  assert.equal(
    sizeKey(bars, { width: 400, height: 200 }),
    sizeKey(bars, { width: 40, height: 200 })
  )
  // The minimum size covers a different value on a taller plot.
  assert.notEqual(
    sizeKey(bars, { width: 400, height: 200 }),
    sizeKey(bars, { width: 400, height: 400 })
  )
  // A slice's minimum angle depends on the ring's size; without a minimum,
  // nothing does.
  assert.notEqual(
    sizeKey(pie(), { width: 40, height: 40 }),
    sizeKey(pie(), { width: 400, height: 400 })
  )
  assert.equal(sizeKey(pie(0), { width: 40, height: 40 }), "")
})

test("--chart-bar-radius sets the corner radius of cartesian bars, square when unset", () => {
  const bars = specOf(months, [bar("desktop")])
  const singleRadius = (barRadius?: number) =>
    (
      chartOption(bars, { ...theme, barRadius }, size, noTooltip) as {
        series: { itemStyle?: { borderRadius?: number | number[] } }[]
      }
    ).series[0]?.itemStyle?.borderRadius
  assert.equal(singleRadius(), 0)
  assert.equal(singleRadius(0), 0)
  assert.deepEqual(singleRadius(3), [3, 3, 0, 0])
  assert.deepEqual(singleRadius(100), [100, 100, 0, 0])
})

test("plain bars round the far end for each sign in a series", () => {
  const rows = [
    { month: "January", amount: 100 },
    { month: "February", amount: -40 },
  ]
  for (const orientation of ["vertical", "horizontal"] as const) {
    const option = chartOption(
      specOf(rows, [bar("amount")], { orientation }),
      { ...theme, barRadius: 4 },
      size,
      noTooltip
    ) as {
      series: {
        itemStyle: { borderRadius: number[] }
        data: [number, { value: number; itemStyle: { borderRadius: number[] } }]
      }[]
    }
    const { itemStyle, data } = option.series[0]!
    assert.deepEqual(
      itemStyle.borderRadius,
      orientation === "vertical" ? [4, 4, 0, 0] : [0, 4, 4, 0]
    )
    assert.deepEqual(
      data[1].itemStyle.borderRadius,
      orientation === "vertical" ? [0, 0, 4, 4] : [4, 0, 0, 4]
    )
  }
})

test("distinguishes single, grouped, and stacked bars from other charts", () => {
  assert.equal(barLayout(specOf(months, [bar("desktop")])), "single")
  assert.equal(
    barLayout(specOf(months, [bar("desktop"), bar("mobile")])),
    "grouped"
  )
  assert.equal(
    barLayout(
      specOf(months, [
        bar("desktop", { stack: "total" }),
        bar("mobile", { stack: "total" }),
      ])
    ),
    "stacked"
  )
  assert.equal(
    barLayout(specOf(months, [bar("desktop", { type: "line" })])),
    null
  )
  assert.equal(
    barLayout(
      specOf(browsers, [
        { type: "pie", name: "browser", value: "visitors", label: "V" },
      ])
    ),
    null
  )
})

const tiny = [
  { month: "Jan", big: 1000, small: 1 },
  { month: "Feb", big: 1000, small: 0 },
]

const barData = (option: unknown, index = 0) =>
  (option as { series: { data: unknown[] }[] }).series[index]?.data

test("raises tiny bars to the 4px minimum", () => {
  const spec = specOf(tiny, [bar("big"), bar("small")])
  // On a 0..1000 axis over 184px of plot (200px minus the bleed), 4px covers
  // 1000 * 4 / 184.
  const [raised = 0, zero] = barData(
    chartOption(spec, theme, size, noTooltip),
    1
  ) as number[]

  assert.equal(raised.toFixed(1), ((1000 * 4) / 184).toFixed(1))
  assert.equal(zero, 0)
})

test("lets minSize override or turn off the minimum", () => {
  const overridden = barData(
    chartOption(
      specOf(tiny, [bar("small", { minSize: 0 })]),
      theme,
      size,
      noTooltip
    )
  )

  assert.deepEqual(overridden, [1, 0])
})

test("raises tiny stacked segments and keeps zeros empty", () => {
  const spec = specOf(tiny, [
    bar("big", { stack: "total" }),
    bar("small", { stack: "total" }),
  ])
  const [jan, feb] = barData(
    chartOption(spec, theme, size, noTooltip),
    1
  ) as number[][]

  // [category, start, end, ...]: Jan's 1 grows to a visible segment; Feb's 0
  // stays empty.
  assert.ok((jan?.[2] ?? 0) - (jan?.[1] ?? 0) > 1)
  assert.equal((feb?.[2] ?? 0) - (feb?.[1] ?? 0), 0)
})

test("gives pie slices a minimum angle and leaves zeros out", () => {
  const series = (
    chartOption(
      specOf(browsers, [
        { type: "pie", name: "browser", value: "visitors", label: "V" },
      ]),
      theme,
      size,
      noTooltip
    ) as { series: { minAngle: number; data: { value: unknown }[] }[] }
  ).series[0]

  // 4px along a ring of 85% of 100px.
  assert.equal(
    series?.minAngle.toFixed(2),
    ((4 / 85) * (180 / Math.PI)).toFixed(2)
  )
  assert.deepEqual(
    series?.data.map(({ value }) => value),
    [275, 200, "-"]
  )
})

test("gives half-donut slices a minimum angle and leaves zeros out", () => {
  const spec = specOf(
    [
      { name: "Big", value: 1000 },
      { name: "Small", value: 1 },
      { name: "None", value: 0 },
    ],
    [
      {
        type: "pie",
        name: "name",
        value: "value",
        label: "Total",
        radius: ["58%", "90%"],
        angle: [-90, 90],
      },
    ]
  )
  const series = (
    chartOption(spec, theme, size, noTooltip) as {
      series: { minAngle: number; data: { value: unknown }[] }[]
    }
  ).series[0]

  assert.ok((series?.minAngle ?? 0) > 0)
  assert.deepEqual(
    series?.data.map(({ value }) => value),
    [1000, 1, "-"]
  )
})

test("picks the empty placeholder from the chart's type", () => {
  const pie = {
    type: "pie",
    name: "browser",
    value: "visitors",
    label: "V",
  } as const
  const line = { ...bar("desktop"), type: "line" } as const

  assert.equal(emptyPlaceholderVariant(specOf(months, [bar("desktop")])), "bar")
  assert.equal(emptyPlaceholderVariant(specOf(months, [line])), "line")
  assert.equal(
    emptyPlaceholderVariant(
      specOf(months, [line, { ...line, value: "mobile", areaStyle: true }])
    ),
    "area"
  )
  assert.equal(
    emptyPlaceholderVariant(
      specOf(months, [{ ...bar("desktop"), type: "radar" }])
    ),
    "radar"
  )
  assert.equal(emptyPlaceholderVariant(specOf(browsers, [pie])), "pie")
})

test("draws one placeholder bar per name inside the bleed", () => {
  const vertical = emptyPlaceholder(specOf(months, [bar("desktop")]), size)
  const horizontal = emptyPlaceholder(
    specOf(months, [bar("desktop")], { orientation: "horizontal" }),
    size
  )

  assert.equal(vertical.width, size.width - 2 * PLOT_BLEED)
  assert.equal(vertical.height, size.height - 2 * PLOT_BLEED)
  assert.equal(vertical.paths.length, months.length)
  const verticalBounds = vertical.paths.map((path) => {
    const Shape = graphic.extendPath(path, {})
    return new Shape().getBoundingRect()
  })
  const horizontalBounds = horizontal.paths.map((path) => {
    const Shape = graphic.extendPath(path, {})
    return new Shape().getBoundingRect()
  })
  assert.equal(horizontalBounds.length, months.length)
  for (const bounds of verticalBounds) {
    assert.equal(bounds.y + bounds.height, vertical.height)
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= vertical.width)
    assert.ok(bounds.y >= 0 && bounds.height > 0)
  }
  for (const bounds of horizontalBounds) {
    assert.equal(bounds.x, 0)
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= horizontal.height)
    assert.ok(bounds.width > 0 && bounds.width <= horizontal.width)
  }
})

test("draws the other placeholders over the whole plot", () => {
  const pie = {
    type: "pie",
    name: "browser",
    value: "visitors",
    label: "V",
  } as const
  const square = { width: 200, height: 200 }
  const radar = emptyPlaceholder(
    specOf(months, [{ ...bar("desktop"), type: "radar" }]),
    square
  )
  const disc = emptyPlaceholder(specOf(browsers, [pie]), square)
  const donut = emptyPlaceholder(
    specOf(browsers, [{ ...pie, radius: ["50%", "80%"] }]),
    square
  )

  assert.equal(radar.width, 200)
  // One corner per name, starting at the top: 75% of the 100px half side.
  assert.equal(radar.paths[0]?.split("L").length, months.length)
  assert.match(radar.paths[0]!, /^M100 25 /)
  // A disc is one circle; a donut adds its hole.
  assert.match(disc.paths[0]!, /^M15 100 /)
  assert.equal(disc.paths[0]?.match(/M/g)?.length, 1)
  assert.equal(donut.paths[0]?.match(/M/g)?.length, 2)
  const halfDonut = emptyPlaceholder(
    specOf(browsers, [{ ...pie, radius: ["50%", "80%"], angle: [-90, 90] }]),
    square
  )
  assert.equal(halfDonut.paths[0]?.match(/A4 4 /g)?.length, 4)
  assert.match(halfDonut.paths[0]!, / 140 Z$/)
  assert.equal(
    emptyPlaceholder(specOf(months, [bar("desktop")]), square, "line").paths
      .length,
    3
  )
  assert.deepEqual(
    emptyPlaceholder(specOf(months, [bar("desktop")]), { width: 0, height: 0 })
      .paths,
    []
  )
})

test("a ring is centered on what it draws", () => {
  const size = { width: 400, height: 200 }
  const ring = (start: number, span: number, r0 = 50) =>
    fitRing(size, { r: 80, r0, start, span })
  const center = (start: number, span: number, r0?: number) => {
    const { cx, cy } = ring(start, span, r0)
    return [cx, cy]
  }
  // A full ring sits in the middle.
  assert.deepEqual(center(0, 360), [200, 100])
  // A half ring over the top moves down by half its height.
  assert.deepEqual(center(-90, 180), [200, 140])
  // One under the bottom moves up.
  assert.deepEqual(center(90, 180), [200, 60])
  // A quarter at the top right moves down and to the left.
  assert.deepEqual(center(0, 90), [160, 140])
  // A gauge's 240° reaches half its radius below its center.
  assert.deepEqual(center(-120, 240), [200, 120])
  // A pie's wedge includes its point at the center; its top is where its
  // start meets the outer edge.
  const [wedgeX, wedgeY] = center(10, 20, 0)
  assert.ok(Math.abs(wedgeX! - (200 - 20)) < 1e-6)
  assert.ok(
    Math.abs(wedgeY! - (100 + (80 * Math.cos((10 * Math.PI) / 180)) / 2)) < 1e-6
  )
  // The sweep and radii pass through.
  assert.deepEqual(
    { ...ring(-90, 180), cx: 0, cy: 0 },
    { cx: 0, cy: 0, r: 80, r0: 50, start: -90, span: 180 }
  )
})

test("a sweep covers the angles between its start and end, whole turns apart", () => {
  const over = { start: -90, span: 180 }
  assert.equal(sweepCovers(over, 0), true)
  assert.equal(sweepCovers(over, 180), false)
  assert.equal(sweepCovers(over, 360), true)
  assert.equal(sweepCovers({ start: 90, span: 180 }, 180), true)
  assert.equal(sweepCovers({ start: 90, span: 180 }, 0), false)
  assert.equal(sweepCovers({ start: 0, span: 360 }, 180), true)
})

test("ring fitting centers the visible arc and measured center content together", () => {
  const size = { width: 400, height: 200, center: { width: 80, height: 40 } }
  for (const { start, span, cx, cy } of [
    { start: -90, span: 180, cx: 200, cy: 130 },
    { start: 90, span: 180, cx: 200, cy: 70 },
    { start: 0, span: 90, cx: 180, cy: 130 },
    { start: 0, span: 360, cx: 200, cy: 100 },
  ]) {
    const fitted = fitRing(size, { start, span, r: 80, r0: 60 })
    assert.equal(fitted.cx, cx)
    assert.equal(fitted.cy, cy)
  }
  assert.equal(
    fitRing(
      { ...size, center: { width: 80, height: 80 } },
      { start: -90, span: 180, r: 80, r0: 60 }
    ).cy,
    120
  )
  const wedge = { start: 10, span: 20, r: 80, r0: 60 }
  assert.deepEqual(
    fitRing({ ...size, center: { width: 0, height: 0 } }, wedge),
    fitRing({ width: size.width, height: size.height }, wedge)
  )
})

test("partial-ring redraw keys track measured center content without rounding away pixel changes", () => {
  const partial = specOf(browsers, [
    {
      type: "pie",
      name: "browser",
      value: "visitors",
      label: "Visitors",
      radius: ["50%", "80%"],
      angle: [-90, 90],
    },
  ])
  const size = { width: 1200, height: 1000, center: { width: 80, height: 40 } }
  assert.notEqual(
    sizeKey(partial, size),
    sizeKey(partial, { ...size, center: { width: 80, height: 41 } })
  )
})

test("a ring's center follows its sweep while text stays centered on the circle", () => {
  const size = { width: 400, height: 200 }
  const pie = (extra: Partial<ScalarSeriesInput> = {}): ScalarSeriesInput => ({
    type: "pie",
    name: "browser",
    value: "visitors",
    label: "Visitors",
    radius: ["50%", "80%"],
    ...extra,
  })
  assert.deepEqual(ringCenter(specOf(browsers, [pie()]), size), {
    x: 0.5,
    y: 0.5,
    position: "center",
  })
  // A half donut's circle center moves with its fitted sweep.
  assert.deepEqual(
    ringCenter(specOf(browsers, [pie({ angle: [-90, 90] })]), size),
    { x: 0.5, y: 0.7, position: "center" }
  )
  // The lower half keeps the same text alignment.
  assert.deepEqual(
    ringCenter(specOf(browsers, [pie({ angle: [90, 270] })]), size),
    { x: 0.5, y: 0.3, position: "center" }
  )
  // A gauge's track.
  const gauge = specOf(
    [],
    [
      {
        type: "gauge",
        id: "g",
        label: "G",
        data: [{ name: "A", value: 50 }],
        angle: [0, 360],
      },
    ]
  )
  assert.deepEqual(ringCenter(gauge, size), {
    x: 0.5,
    y: 0.5,
    position: "center",
  })
  assert.notEqual(chartRing(gauge, size), null)
  // Charts without a ring, or without a size yet, keep the middle.
  assert.equal(chartRing(specOf(months, [bar("desktop")]), size), null)
  assert.deepEqual(
    ringCenter(specOf(browsers, [pie({ angle: [-90, 90] })]), {
      width: 0,
      height: 0,
    }),
    { x: 0.5, y: 0.5, position: "center" }
  )
})

test("pie charts sweep their angle, centered where ECharts draws them", () => {
  const size = { width: 400, height: 200 }
  const pie = (extra: Partial<ScalarSeriesInput> = {}): ScalarSeriesInput => ({
    type: "pie",
    name: "browser",
    value: "visitors",
    label: "Visitors",
    radius: ["50%", "80%"],
    ...extra,
  })
  const geometry = (spec: ChartSpec) => {
    const [series] = chartOption(spec, theme, size, noTooltip)
      .series as readonly Record<string, unknown>[]
    return {
      center: series?.center,
      startAngle: series?.startAngle,
      endAngle: series?.endAngle,
    }
  }
  // A pie by default: a full turn from 12 o'clock, in the middle.
  assert.deepEqual(geometry(specOf(browsers, [pie()])), {
    center: ["50%", "50%"],
    startAngle: 90,
    endAngle: -270,
  })
  // ECharts measures counterclockwise from 3 o'clock.
  assert.deepEqual(geometry(specOf(browsers, [pie({ angle: [-90, 90] })])), {
    center: ["50%", "70%"],
    startAngle: 180,
    endAngle: 0,
  })
  // ECharts lays the slices out on that center, across the sweep.
  for (const spec of [
    specOf(browsers, [pie({ angle: [-90, 90] })]),
    specOf(browsers, [pie({ angle: [30, 300], radius: "70%" })]),
  ]) {
    const ring = pieRing(spec, size)
    const chart = echarts.init(null, undefined, { ssr: true, ...size })
    try {
      chart.setOption({
        ...chartOption(spec, theme, size, noTooltip),
        animation: false,
      })
      const data = (
        chart as unknown as {
          getModel(): {
            getSeriesByIndex(index: number): {
              getData(): {
                count(): number
                getItemLayout(index: number): Record<string, number>
              }
            }
          }
        }
      )
        .getModel()
        .getSeriesByIndex(0)
        .getData()
      const slices = Array.from({ length: data.count() }, (_, index) =>
        data.getItemLayout(index)
      ).filter(({ startAngle }) => Number.isFinite(startAngle))
      const turn = (radians: number) =>
        ((((radians * 180) / Math.PI) % 360) + 360) % 360
      for (const slice of slices) {
        assert.ok(Math.abs(slice.cx! - ring.cx) < 1e-6, "cx")
        assert.ok(Math.abs(slice.cy! - ring.cy) < 1e-6, "cy")
      }
      // ECharts' angles are clockwise from 3 o'clock, a quarter turn on.
      assert.ok(
        Math.abs(turn(slices[0]!.startAngle!) - ((ring.start + 270) % 360)) <
          1e-6,
        "start"
      )
      assert.ok(
        Math.abs(
          turn(slices.at(-1)!.endAngle!) -
            ((ring.start + ring.span + 270) % 360)
        ) < 1e-6,
        "end"
      )
    } finally {
      chart.dispose()
    }
  }
})

test("an angle sweeps forward at most a full turn, or the chart warns", () => {
  assert.equal(isValidAngle(undefined), true)
  assert.equal(isValidAngle([0, 360]), true)
  assert.equal(isValidAngle([-90, 90]), true)
  assert.equal(isValidAngle([90, 0]), false)
  assert.equal(isValidAngle([0, 0]), false)
  assert.equal(isValidAngle([0, 361]), false)
  assert.equal(isValidAngle([0, Number.NaN]), false)
  const warning =
    "<Chart.Series>: angle must go forward from its start to its end, at most 360 degrees."
  const pie = {
    type: "pie",
    name: "browser",
    value: "visitors",
    label: "V",
  } as const
  assert.deepEqual(
    chartWarnings(specOf(browsers, [{ ...pie, angle: [90, 0] }])),
    [warning]
  )
  assert.deepEqual(
    chartWarnings(specOf(browsers, [{ ...pie, angle: [0, 400] }])),
    [warning]
  )
  assert.deepEqual(
    chartWarnings(specOf(browsers, [{ ...pie, angle: [0, 180] }])),
    []
  )
})

test("a partial ring redraws when a resize moves its center", () => {
  const pie = (angle?: readonly [number, number]) =>
    specOf(browsers, [
      {
        type: "pie",
        name: "browser",
        value: "visitors",
        label: "V",
        minSize: 0,
        ...(angle && { angle }),
      },
    ])
  // A full ring always sits in the middle.
  assert.equal(
    sizeKey(pie(), { width: 400, height: 200 }),
    sizeKey(pie(), { width: 200, height: 400 })
  )
  // A quarter's center, as a share of the plot, moves as it narrows.
  assert.notEqual(
    sizeKey(pie([0, 90]), { width: 400, height: 200 }),
    sizeKey(pie([0, 90]), { width: 200, height: 400 })
  )
})

test("a partial pie rounds only its visible ends; a full one rounds none", () => {
  const size = { width: 400, height: 200 }
  const pie = (extra: Partial<ScalarSeriesInput> = {}): ScalarSeriesInput => ({
    type: "pie",
    name: "browser",
    value: "visitors",
    label: "Visitors",
    radius: ["50%", "80%"],
    minSize: 0,
    ...extra,
  })
  const styles = (spec: ChartSpec) => {
    const [series] = chartOption(spec, theme, size, noTooltip)
      .series as readonly { data: readonly { itemStyle?: unknown }[] }[]
    return series!.data.map(({ itemStyle }) => itemStyle)
  }
  // Chrome 275, Safari 200, Firefox 0: the zero item can't hold an end.
  assert.deepEqual(styles(specOf(browsers, [pie({ angle: [-90, 90] })])), [
    { borderRadius: [4, 0, 4, 0] },
    { borderRadius: [0, 4, 0, 4] },
    { borderWidth: 0 },
  ])
  // Hiding the first moves its rounded start to the next.
  assert.deepEqual(
    styles(
      specOf(browsers, [pie({ angle: [-90, 90] })], { hidden: ["Chrome"] })
    ),
    [{ borderWidth: 0 }, { borderRadius: [4, 4, 4, 4] }, { borderWidth: 0 }]
  )
  // A full ring has no ends.
  assert.deepEqual(styles(specOf(browsers, [pie()])), [
    undefined,
    undefined,
    undefined,
  ])
})

test("labels move on ECharts' own update curve, so they stay on their shapes", () => {
  const exponentialOut = (t: number) => (t === 1 ? 1 : 1 - 2 ** (-10 * t))
  const points = chartMotionCss["--chart-legend-easing"]
    .slice("linear(".length, -1)
    .split(", ")
    .map(Number)
  const intervals = points.length - 1
  assert.equal(points[0], 0)
  assert.equal(points.at(-1), 1)
  for (let step = 0; step <= 400; step += 1) {
    const t = step / 400
    const at = t * intervals
    const index = Math.min(intervals - 1, Math.floor(at))
    const between =
      points[index]! + (points[index + 1]! - points[index]!) * (at - index)
    assert.ok(Math.abs(between - exponentialOut(t)) < 1e-3, `${t}`)
  }
})

test("a slice opens from, or closes to, the edge between its drawn neighbors", () => {
  const before = new Map([
    ["a", { startAngle: 0, endAngle: 1 }],
    ["c", { startAngle: 1, endAngle: 3 }],
    ["e", { startAngle: 3, endAngle: 6 }],
  ])

  assert.deepEqual(
    sliceEdges(["a", "b", "c", "d", "e"], before),
    new Map([
      ["b", 1],
      ["d", 3],
    ])
  )
  // First in the ring, it opens from the start of the slice after it, so it
  // doesn't sweep around from the end.
  assert.deepEqual(sliceEdges(["z", "a", "c"], before), new Map([["z", 0]]))
  // Side by side, both open from the same edge.
  assert.deepEqual(
    sliceEdges(["a", "x", "y", "c"], before),
    new Map([
      ["x", 1],
      ["y", 1],
    ])
  )
  // With nothing drawn before, the chart plays its entry animation instead.
  assert.deepEqual(sliceEdges(["a", "b"], new Map()), new Map())
  // Hidden, b and d close to where their neighbors now meet.
  const after = new Map([
    ["a", { startAngle: 0, endAngle: 2 }],
    ["c", { startAngle: 2, endAngle: 4 }],
    ["e", { startAngle: 4, endAngle: 6 }],
  ])
  assert.deepEqual(
    sliceEdges(["a", "b", "c", "d", "e"], after),
    new Map([
      ["b", 2],
      ["d", 4],
    ])
  )
})

test("chart and series share init, legend, and hover timings", () => {
  const spec = specOf(months, [bar("desktop"), bar("mobile")])
  const option = chartOption(spec, theme, size, noTooltip)
  assert.deepEqual(option.stateAnimation, {
    duration: 150,
    easing: "exponentialInOut",
  })
  assert.deepEqual(option.axisPointer, {
    animationDurationUpdate: 150,
    animationEasingUpdate: "exponentialInOut",
  })
  assert.ok(Array.isArray(option.series))
  for (const timing of [option, ...option.series]) {
    assert.equal(timing.animationDuration, 1000)
    assert.equal(timing.animationEasing, "exponentialInOut")
    assert.equal(timing.animationDurationUpdate, 500)
    assert.equal(timing.animationEasingUpdate, "exponentialOut")
  }
})
