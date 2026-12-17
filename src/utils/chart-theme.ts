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

import { PALETTE_SIZE, type ChartTheme } from "./chart-options.js"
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
  palette: Array.from(
    { length: PALETTE_SIZE },
    (_, index) => `var(--chart-${index + 1})`
  ),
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
export function readChartTheme(container: HTMLElement): ChartTheme {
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

  const theme = {
    palette: THEME_TOKENS.palette.map(resolve),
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

// next-themes switches light/dark through the root element's class.
export const subscribeToTheme = (onChange: () => void) => {
  const observer = new MutationObserver(onChange)

  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "style"],
  })

  return () => observer.disconnect()
}

// Inline token overrides, such as style.setProperty("--chart-1", …), are part
// of the key. Other inline styles, such as a scroll lock's overflow, are not.
const inlineTokens = (style: CSSStyleDeclaration) =>
  Array.from(style)
    .filter((name) => name.startsWith("--"))
    .map((name) => `${name}:${style.getPropertyValue(name)}`)
    .join(";")

export const getThemeKey = () =>
  `${document.documentElement.className}|${inlineTokens(document.documentElement.style)}`
export const getServerThemeKey = () => ""
