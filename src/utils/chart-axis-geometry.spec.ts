import assert from "node:assert/strict"
import test from "node:test"
import type { ECharts } from "echarts/core"
import {
  chartOption,
  chartItems,
  namesSide,
  PLOT_BLEED,
  type ChartSpec,
  type ChartTheme,
  type SeriesInput,
} from "./chart-options"
import { echarts } from "./chart-theme"
import { readAxisGeometry, stepParallelBrush } from "./chart-axis-geometry"
import { createPartStore } from "../root/chart-part-store"
import { toSpec } from "../root/chart-root-spec"

const theme: ChartTheme = {
  palette: ["#123456", "#654321", "#345678", "#876543", "#456789", "#987654"],
  foreground: "#111111",
  mutedForeground: "#555555",
  grid: "#eeeeee",
  card: "#ffffff",
  background: "#fafafa",
  fontFamily: "sans-serif",
}

const boxplot: SeriesInput = {
  type: "boxplot",
  id: "depots",
  label: "Depots",
  data: [
    { name: "North", value: [25, 35, 45, 60, 85] },
    { name: "South", value: [20, 30, 40, 50, 70] },
    { name: "West", value: [30, 40, 55, 70, 100] },
  ],
}

const specOf = (input: SeriesInput): ChartSpec => {
  const store = createPartStore()
  store.set("series", { kind: "series", input, data: [] })
  store.set("axis", { kind: "axis" })
  return toSpec(store.getSnapshot(), "vertical", [])
}

const withChart = (spec: ChartSpec, check: (chart: ECharts) => void) => {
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
    check(chart)
  } finally {
    chart.dispose()
  }
}

test("parallel keyboard brushes stop at full height and shrink on reversal", () => {
  const ticks = [-10, 0, 10]
  const first = stepParallelBrush(ticks, undefined, undefined, "ArrowUp", false)
  assert.deepEqual(first?.range, [-10, 0])
  const full = stepParallelBrush(ticks, first?.range, first, "ArrowUp", false)
  assert.deepEqual(full?.range, [-10, 10])
  assert.deepEqual(
    stepParallelBrush(ticks, full?.range, full, "ArrowUp", false),
    full
  )
  assert.deepEqual(
    stepParallelBrush(ticks, full?.range, full, "ArrowDown", false),
    first
  )
  assert.equal(
    stepParallelBrush(ticks, first?.range, first, "ArrowDown", false),
    undefined
  )
})

test("mouse ranges extend in the first arrow direction and shift without clipping", () => {
  const ticks = [0, 10, 20, 30]
  const up = stepParallelBrush(ticks, [4, 18], undefined, "ArrowUp", false)
  assert.deepEqual(up?.range, [4, 28])
  assert.deepEqual(
    stepParallelBrush(ticks, up?.range, up, "ArrowUp", true)?.range,
    [6, 30]
  )
  assert.deepEqual(
    stepParallelBrush(ticks, [4, 18], undefined, "ArrowDown", true)?.range,
    [0, 14]
  )
  assert.deepEqual(
    stepParallelBrush(ticks, [4, 18], undefined, "ArrowDown", false)?.range,
    [0, 18]
  )
})

test("directional lines fit visible route coordinates, including negatives, and use a stable empty domain", () => {
  const input: SeriesInput = {
    type: "lines",
    id: "routes",
    label: "Loads",
    data: [
      {
        name: "Port → North",
        value: 120,
        coords: [
          [0, 0],
          [4, 8],
        ],
      },
      {
        name: "South → West",
        value: 45,
        coords: [
          [8, -2],
          [10, 9],
        ],
      },
    ],
  }
  const spec = specOf(input)
  for (const hidden of [
    [],
    ["Port → North"],
    input.data.map(({ name }) => name),
  ]) {
    withChart({ ...spec, hidden }, (chart) => {
      for (const datum of input.data.filter(
        ({ name }) => !hidden.includes(name)
      )) {
        for (const point of datum.coords) {
          const x = chart.convertToPixel({ xAxisIndex: 0 }, point[0])
          const y = chart.convertToPixel({ yAxisIndex: 0 }, point[1])
          assert.ok(
            Number.isFinite(x) && x >= PLOT_BLEED && x <= 400 - PLOT_BLEED,
            `x=${x}`
          )
          assert.ok(
            Number.isFinite(y) && y >= PLOT_BLEED && y <= 300 - PLOT_BLEED,
            `y=${y}`
          )
        }
      }
      if (hidden.length === input.data.length) {
        assert.equal(chart.convertToPixel({ xAxisIndex: 0 }, 0), PLOT_BLEED)
        assert.equal(
          chart.convertToPixel({ xAxisIndex: 0 }, 1),
          400 - PLOT_BLEED
        )
        assert.equal(
          chart.convertToPixel({ yAxisIndex: 0 }, 0),
          300 - PLOT_BLEED
        )
        assert.equal(chart.convertToPixel({ yAxisIndex: 0 }, 1), PLOT_BLEED)
      } else if (hidden.includes("Port → North")) {
        assert.ok(chart.convertToPixel({ xAxisIndex: 0 }, 0) < PLOT_BLEED)
      }
    })
  }
})

test("directional lines retain each route's legend color after filtering", () => {
  const spec = specOf({
    type: "lines",
    id: "routes",
    label: "Loads",
    data: [
      {
        name: "North",
        value: 120,
        coords: [
          [0, 0],
          [4, 8],
        ],
      },
      {
        name: "South",
        value: 45,
        coords: [
          [8, 2],
          [10, 9],
        ],
      },
    ],
  })
  for (const hidden of [[], ["North"]]) {
    withChart({ ...spec, hidden }, (chart) => {
      const svg = chart.renderToSVGString()
      for (const item of chartItems(spec).filter(
        ({ id }) => !hidden.includes(id)
      )) {
        assert.ok(svg.includes(`stroke="${theme.palette[item.color]}"`))
      }
    })
  }
})

test("axis registration preserves side updates and independent unmounts without changing grid composition", () => {
  const store = createPartStore()
  store.set("series", { kind: "series", input: boxplot, data: [] })
  store.set("grid", { kind: "grid" })
  store.set("names", { kind: "axis" })
  store.set("values", { kind: "axis", side: "left" })
  const spec = () => toSpec(store.getSnapshot(), "horizontal", [])
  assert.deepEqual(spec().axisSides, ["bottom", "left"])
  store.set("names", { kind: "axis", side: "top" })
  assert.deepEqual(spec().axisSides, ["top", "left"])
  store.remove("values")
  assert.deepEqual(spec().axisSides, ["top"])
  store.remove("names")
  assert.deepEqual(spec().axisSides, [])
  assert.equal(spec().axis, false)
  assert.equal(spec().grid, true)
  const custom: SeriesInput = {
    type: "custom",
    id: "ranges",
    label: "Ranges",
    data: [{ name: "North", value: [1, 10] }],
  }
  assert.equal(namesSide(specOf(custom)), "left")
})

test("boxplot DOM tick centers match public engine coordinates and native labels stay absent", () => {
  const spec = specOf(boxplot)
  withChart(spec, (chart) => {
    const geometry = readAxisGeometry(chart, spec)
    assert.deepEqual(
      geometry.ticks.bottom?.map(({ value }) => value),
      ["North", "South", "West"]
    )
    assert.deepEqual(geometry.ticks.top, geometry.ticks.bottom)
    assert.deepEqual(geometry.ticks.right, geometry.ticks.left)
    for (const [side, ticks] of Object.entries(geometry.ticks)) {
      for (const tick of ticks) {
        const horizontal = side === "top" || side === "bottom"
        const expected = chart.convertToPixel(
          horizontal ? { xAxisIndex: 0 } : { yAxisIndex: 0 },
          tick.value
        )
        const fraction = Number(
          Object.entries(tick.style).find(
            ([name]) => name === "--chart-tick"
          )?.[1]
        )
        assert.ok(
          Math.abs(
            fraction * ((horizontal ? 400 : 300) - 2 * PLOT_BLEED) +
              PLOT_BLEED -
              Number(expected)
          ) < 0.000001
        )
      }
    }
    assert.ok((geometry.ticks.left?.length ?? 0) > 2)
    assert.doesNotMatch(chart.renderToSVGString(), /<text/)
  })
})

test("an empty boxplot scale has no coordinates instead of invalid numeric positions", () => {
  const spec = { ...specOf(boxplot), hidden: ["North", "South", "West"] }
  withChart(spec, (chart) => {
    const geometry = readAxisGeometry(chart, spec)
    assert.deepEqual(geometry.ticks.bottom, [])
    assert.deepEqual(geometry.ticks.left, [])
  })
})

for (const input of [
  {
    type: "scatter",
    id: "points",
    label: "Points",
    data: [
      { name: "North", value: [2, 1200] },
      { name: "South", value: [4, 1800] },
    ],
  },
  {
    type: "custom",
    id: "ranges",
    label: "Ranges",
    data: [{ name: "North", value: [1, 10] }],
  },
  {
    type: "heatmap",
    id: "heatmap",
    label: "Heatmap",
    xLabels: ["Jan", "Feb"],
    yLabels: ["North", "South"],
    data: [
      { name: "North-Jan", value: [0, 0, 10] },
      { name: "South-Feb", value: [1, 1, 20] },
    ],
  },
  {
    type: "themeRiver",
    id: "river",
    label: "River",
    data: [
      { name: "North", time: Date.UTC(2026, 0, 1), value: 10 },
      { name: "North", time: Date.UTC(2026, 1, 1), value: 20 },
    ],
  },
  {
    type: "parallel",
    id: "dimensions",
    label: "Dimensions",
    dimensions: ["Distance", "Duration"],
    data: [
      { name: "North", value: [2, 1200] },
      { name: "South", value: [4, 1800] },
    ],
  },
] satisfies readonly SeriesInput[]) {
  test(`${input.type} publishes computed ticks without duplicate native axis labels`, () => {
    const spec = specOf(input)
    withChart(spec, (chart) => {
      const geometry = readAxisGeometry(chart, spec)
      assert.equal(geometry.revision, JSON.stringify(spec))
      assert.ok((geometry.ticks.bottom?.length ?? 0) > 1)
      if (input.type === "parallel") {
        assert.equal(geometry.layout, "parallel")
        for (const name of input.dimensions)
          assert.ok(geometry.ticks.bottom?.some(({ value }) => value === name))
      }
      if (input.type === "custom")
        assert.deepEqual(
          geometry.ticks.left?.map(({ value }) => value),
          ["North"]
        )
      if (input.type === "themeRiver") {
        assert.equal(geometry.ticks.left, undefined)
        assert.ok(
          geometry.ticks.bottom?.every(
            ({ formattedValue }) => typeof formattedValue === "string"
          )
        )
      }
      assert.doesNotMatch(chart.renderToSVGString(), /<text/)
    })
    const hidden = { ...spec, hidden: chartItems(spec).map(({ id }) => id) }
    withChart(hidden, (chart) => {
      const geometry = readAxisGeometry(chart, hidden)
      assert.ok(
        Object.values(geometry.ticks).every((ticks) =>
          ticks.every(({ style }) =>
            Object.values(style).every((value) => Number.isFinite(value))
          )
        )
      )
    })
  })
}
