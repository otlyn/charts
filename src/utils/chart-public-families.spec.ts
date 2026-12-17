import assert from "node:assert/strict"
import test from "node:test"
import * as chartModules from "echarts/charts"
import {
  chartItems,
  chartOption,
  toSeriesSpec,
  type ChartSpec,
  type ChartTheme,
} from "./chart-options"
import {
  nativeFamily,
  nativeVariants,
  standaloneConversion,
  type NativeSurface,
} from "../../test/chart-native-families"

const theme: ChartTheme = {
  palette: ["#123456", "#654321", "#345678", "#876543", "#456789", "#987654"],
  foreground: "#111111",
  mutedForeground: "#555555",
  grid: "#eeeeee",
  card: "#ffffff",
  background: "#fafafa",
  fontFamily: "sans-serif",
}
const specFor = (
  variant: (typeof nativeVariants)[number],
  surface: NativeSurface = "switcher"
): ChartSpec => {
  const input = nativeFamily(variant, surface)
  return {
    series: input.inputs.map((series, index) =>
      toSeriesSpec(input.data ?? [], series, index)
    ),
    hidden: [],
    orientation: input.horizontal ? "horizontal" : "vertical",
    tooltip: true,
    axis: Boolean(input.axis),
    grid: Boolean(input.axis),
  }
}

test("the public compound Chart inputs cover every installed built-in family", () => {
  const types = [
    ...new Set(
      nativeVariants.flatMap((variant) =>
        nativeFamily(variant).inputs.map(({ type }) => type)
      )
    ),
  ].sort()
  assert.deepEqual(
    types,
    [
      ...Object.keys(chartModules).map(
        (name) => name[0]!.toLowerCase() + name.slice(1, -5)
      ),
      "pile",
    ].sort()
  )
  assert.equal(nativeVariants.length, 35)
  assert.equal(new Set(nativeVariants).size, nativeVariants.length)
  for (const variant of nativeVariants) {
    const spec = specFor(variant)
    const option = chartOption(
      spec,
      theme,
      { width: 400, height: 320 },
      () => ""
    )
    assert.ok(Array.isArray(option.series))
    assert.ok(option.series.length > 0, variant)
    assert.ok(chartItems(spec).length > 0, variant)
  }
})

test("public inputs preserve chart-appropriate standalone conversion and progress data", () => {
  const funnel = nativeFamily("funnel", "standalone").inputs[0]
  assert.deepEqual(funnel, {
    type: "funnel",
    id: "conversion",
    label: "Visitors",
    data: standaloneConversion,
  })
  assert.deepEqual(
    standaloneConversion.map(({ value }) => value),
    [1200, 960, 540, 360, 240]
  )
  assert.deepEqual(nativeFamily("gauge", "standalone").inputs, [
    {
      type: "gauge",
      id: "completion",
      label: "Completion (%)",
      min: 0,
      max: 100,
      data: [{ name: "Target completion", value: 72 }],
    },
  ])
  const funnelSpec = specFor("funnel", "standalone")
  assert.deepEqual(
    chartItems(funnelSpec).map(({ id, value }) => ({ id, value })),
    standaloneConversion.map(({ name, value }) => ({ id: name, value }))
  )
  const funnelOption = chartOption(
    funnelSpec,
    theme,
    { width: 400, height: 320 },
    () => ""
  )
  assert.ok(Array.isArray(funnelOption.series))
  assert.equal(funnelOption.series.length, 1)
  const funnelSeries = funnelOption.series[0]
  assert.ok(funnelSeries)
  assert.equal(funnelSeries.type, "funnel")
  assert.deepEqual(
    funnelSeries.data,
    standaloneConversion.map(({ name, value }, index) => ({
      name,
      value,
      itemStyle: { color: theme.palette[index], height: "20%" },
    }))
  )
  const progressSpec = specFor("gauge", "standalone")
  const progressInput = progressSpec.series[0]?.family
  assert.ok(progressInput?.type === "gauge")
  assert.equal(progressInput.min, 0)
  assert.equal(progressInput.max, 100)
  assert.deepEqual(
    chartItems(progressSpec).map(({ id, value }) => ({ id, value })),
    [{ id: "Target completion", value: 72 }]
  )
  const progressOption = chartOption(
    progressSpec,
    theme,
    { width: 400, height: 320 },
    () => ""
  )
  assert.ok(Array.isArray(progressOption.series))
  assert.equal(progressOption.series.length, 1)
  const progressSeries = progressOption.series[0]
  assert.ok(progressSeries)
  assert.equal(progressSeries.type, "custom")
  assert.deepEqual(progressSeries.data, [
    {
      name: "Target completion",
      value: 72,
      itemStyle: { color: theme.palette[0] },
    },
  ])
  for (const variant of nativeVariants.filter(
    (variant) => variant !== "funnel" && variant !== "gauge"
  )) {
    assert.deepEqual(
      nativeFamily(variant, "standalone"),
      nativeFamily(variant, "switcher")
    )
  }
  const spec = specFor("area")
  assert.ok(
    spec.series.every((series) => !("stack" in series) || !series.stack)
  )
})

test("compound Chart builds native options without mutating its public input boundary", () => {
  for (const variant of nativeVariants) {
    const family = nativeFamily(variant)
    const before = JSON.stringify(family)
    const spec = specFor(variant)
    const option = chartOption(
      spec,
      theme,
      { width: 640, height: 360 },
      () => "shared tooltip"
    )
    assert.equal(JSON.stringify(family), before, variant)
    assert.equal(option.textStyle?.fontFamily, theme.fontFamily)
    assert.ok(chartItems(spec).length > 0)
    assert.ok(spec.series.length > 0)
  }
})
