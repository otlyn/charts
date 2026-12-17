"use client"

import {
  BarChart,
  BoxplotChart,
  CandlestickChart,
  ChordChart,
  CustomChart,
  EffectScatterChart,
  FunnelChart,
  GaugeChart,
  GraphChart,
  HeatmapChart,
  LineChart,
  LinesChart,
  MapChart,
  ParallelChart,
  PictorialBarChart,
  PieChart,
  RadarChart,
  SankeyChart,
  ScatterChart,
  SunburstChart,
  ThemeRiverChart,
  TreeChart,
  TreemapChart,
} from "echarts/charts"
import {
  GeoComponent,
  GridComponent,
  LegendComponent,
  ParallelComponent,
  RadarComponent,
  SingleAxisComponent,
  TooltipComponent,
  VisualMapComponent,
} from "echarts/components"
import * as echarts from "echarts/core"
import { SVGRenderer } from "echarts/renderers"

import {
  chartColorVar,
  type ChartTheme,
  type SeriesSpec,
} from "./chart-options.js"
import { chartBarRadius } from "../canvas/chart-canvas-css-vars.js"

echarts.use([
  BarChart,
  BoxplotChart,
  CandlestickChart,
  ChordChart,
  CustomChart,
  EffectScatterChart,
  FunnelChart,
  GaugeChart,
  GraphChart,
  HeatmapChart,
  LineChart,
  LinesChart,
  MapChart,
  ParallelChart,
  PictorialBarChart,
  PieChart,
  RadarChart,
  SankeyChart,
  ScatterChart,
  SunburstChart,
  ThemeRiverChart,
  TreeChart,
  TreemapChart,
  GeoComponent,
  GridComponent,
  LegendComponent,
  ParallelComponent,
  RadarComponent,
  SingleAxisComponent,
  TooltipComponent,
  VisualMapComponent,
  SVGRenderer,
])

export { echarts }

const GRID_COLOR = "color-mix(in oklab, var(--foreground) 10%, transparent)"

const THEME_TOKENS = {
  foreground: "var(--foreground)",
  mutedForeground: "var(--muted-foreground)",
  grid: GRID_COLOR,
  barHoverFill: `var(--chart-bar-hover-fill, ${GRID_COLOR})`,
  card: "var(--card)",
  background: "var(--background)",
}

// Canvas normalizes any CSS color (oklch, color-mix, ...) to sRGB, which
// ECharts can parse for its own blending and emphasis colors. The probe sits
// inside the chart so class-scoped themes apply.
export function readChartTheme(
  container: HTMLElement,
  series: readonly SeriesSpec[]
): ChartTheme {
  const probe = document.createElement("span")
  const context = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true })!

  container.append(probe)

  const resolve = (color: string) => {
    probe.style.color = color
    context.clearRect(0, 0, 1, 1)
    context.fillStyle = getComputedStyle(probe).color
    context.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data

    return `rgba(${r}, ${g}, ${b}, ${((a ?? 255) / 255).toFixed(3)})`
  }

  const size = series[0]?.paletteSize ?? 0
  // Resolve sparse selections directly, without allocating the intervening slots.
  const extra = new Set(
    series.map(({ color }) => color).filter((index) => index >= size)
  )
  const resolveColor = (index: number) => resolve(chartColorVar(index))
  const theme = {
    palette: Array.from({ length: size }, (_, index) => resolveColor(index)),
    extraColors: Object.fromEntries(
      Array.from(extra, (index) => [index, resolveColor(index)])
    ),
    foreground: resolve(THEME_TOKENS.foreground),
    mutedForeground: resolve(THEME_TOKENS.mutedForeground),
    grid: resolve(THEME_TOKENS.grid),
    barHoverFill: resolve(THEME_TOKENS.barHoverFill),
    card: resolve(THEME_TOKENS.card),
    background: resolve(THEME_TOKENS.background),
    fontFamily: getComputedStyle(container).fontFamily,
    ...readBarRadius(probe),
  }

  probe.remove()

  return theme
}

// Any length resolves to pixels through a radius property; percentages, which
// would depend on the probe's size, and unset values leave the default.
const readBarRadius = (probe: HTMLElement) => {
  const value = getComputedStyle(probe).getPropertyValue(chartBarRadius).trim()
  if (value === "adaptive") return { barRadius: value } as const
  if (!value) return {}
  probe.style.borderTopLeftRadius = `var(${chartBarRadius})`
  const radius = getComputedStyle(probe).borderTopLeftRadius

  return radius.endsWith("px")
    ? { barRadius: Math.max(0, Number.parseFloat(radius)) }
    : {}
}

// Inline token overrides, such as style.setProperty("--chart-1", …), are part
// of the key. Other inline styles, such as a scroll lock's overflow, are not.
const inlineTokens = (style: CSSStyleDeclaration) =>
  Array.from(style)
    .filter((name) => name.startsWith("--"))
    .map((name) => `${name}:${style.getPropertyValue(name)}`)
    .join(";")

export const getThemeKey = (element: Element = document.documentElement) =>
  [
    element.getAttribute("class"),
    element instanceof HTMLElement ? inlineTokens(element.style) : "",
  ].join("|")

export function subscribeToTheme(
  root: Element,
  onChange: (theme: { key: string; size: number }) => void
) {
  const ancestors: Element[] = []
  let previousKey: string | undefined
  const refresh = () => {
    const key = JSON.stringify(ancestors.map(getThemeKey))
    if (key === previousKey) return
    previousKey = key
    const style = getComputedStyle(root)
    let size = 0
    while (style.getPropertyValue(`--chart-${size + 1}`).trim()) size++
    onChange({ key, size })
  }
  const observer = new MutationObserver(refresh)
  for (let node: Element | null = root; node; node = node.parentElement) {
    ancestors.push(node)
    observer.observe(node, { attributeFilter: ["class", "style"] })
  }
  refresh()
  return () => observer.disconnect()
}
