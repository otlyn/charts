import type { CustomSeriesRenderItem, EChartsOption } from "echarts"
import { color } from "echarts/core"
import {
  familyEntries,
  familyItems,
  familyOption,
  familyPoint,
  familyTooltip,
  familyUsesSeriesLegend,
  funnelDataOrder,
  gaugeRing,
  hierarchyDataIndex,
  validateFamilyInput,
  type FamilySeriesInput,
  type FamilySeriesType,
} from "./chart-families.js"
import { sum } from "./chart-math.js"
import {
  chartMotion,
  LEGEND_MOTION,
  tooltipFrameMotion,
  updateAnimation,
  type ChartMotion,
  type MotionTiming,
} from "./chart-motion.js"

export type ChartOption = EChartsOption

// Design tokens resolved to concrete colors, since ECharts can't read CSS.
export type ChartTheme = {
  palette: readonly string[]
  extraColors?: Readonly<Record<number, string>>
  foreground: string
  mutedForeground: string
  grid: string
  barHoverFill?: string
  card: string
  background: string
  fontFamily: string
  /** `--chart-bar-radius` in pixels or adaptive to bar thickness. */
  barRadius?: number | "adaptive"
}

// The ECharts canvas' size in pixels, for proportions ECharts can't express.
export type ChartSize = {
  width: number
  height: number
  center?: { width: number; height: number }
}

export type ChartOrientation = "vertical" | "horizontal"

export type ScalarSeriesType = "bar" | "line" | "pie" | "radar"
export type SeriesType = ScalarSeriesType | FamilySeriesType

/** A numbered CSS color token, such as `chart-1` for `--chart-1`. */
export type ChartColor = `chart-${number}`

const AREA_OPACITY = 0.2

export type SeriesRadius = string | readonly [string, string]

/**
 * Where a ring starts and ends: degrees clockwise from 12 o'clock, from
 * start to end, as CSS conic gradients measure. It sweeps forward, at most a
 * full turn.
 */
export type SeriesAngle = readonly [start: number, end: number]

export type ScalarSeriesInput = {
  type: ScalarSeriesType
  // The row field holding each point's name, such as a month.
  name: string
  // The row field holding each point's number.
  value: string
  label: string
  color?: ChartColor
  stack?: string
  /** Fill beneath the line with a subtle fade of its series color. */
  areaStyle?: boolean
  smooth?: boolean
  step?: "start" | "middle" | "end"
  roseType?: "radius" | "area"
  radius?: SeriesRadius
  /**
   * Where a pie's ring starts and ends; see SeriesAngle.
   * The ring is centered on what it draws.
   * @default [0, 360]
   */
  angle?: SeriesAngle
  /**
   * The smallest size, in pixels, a non-zero bar, segment or slice is drawn
   * at, so tiny values stay visible next to large ones. Zero draws nothing.
   * @default 4
   */
  minSize?: number
  clickable?: boolean
}
export type SeriesInput = ScalarSeriesInput | FamilySeriesInput
export const seriesInputId = (input: SeriesInput) =>
  "id" in input ? input.id : input.value

// A series with its data read from the rows. It is identified by its value
// field, which is unique per chart and doesn't change with translation.
export type SeriesSpec = {
  id: string
  type: SeriesType
  label: string
  color: number
  paletteSize?: number
  names: readonly string[]
  values: readonly number[]
  stack?: string
  areaStyle: boolean
  smooth: boolean
  step?: "start" | "middle" | "end"
  roseType?: "radius" | "area"
  radius?: SeriesRadius
  angle?: SeriesAngle
  minSize: number
  clickable: boolean
  family?: FamilySeriesInput
}

export type ChartSpec = {
  series: readonly SeriesSpec[]
  orientation: ChartOrientation
  hidden: readonly string[]
  grid: boolean
  axis: boolean
  /** The sides explicitly composed through Chart.Axis. */
  axisSides?: readonly AxisSide[]
  tooltip: boolean
}

export type ChartLayout = "cartesian" | "pie" | "radar" | "specialized"

export type ChartItem = {
  id: string
  label: string
  color: number
  value: number
}

// The smallest size, in pixels, a non-zero bar, segment or slice is drawn at
// unless a series sets its own.
const MIN_SIZE = 4

const fieldOf = (row: object, key: string) =>
  (row as Record<string, unknown>)[key]

/** The names and numbers a scalar series reads from the chart's rows. */
export const readSeriesRows = (
  rows: readonly object[],
  input: ScalarSeriesInput
) => ({
  names: rows.map((row) => String(fieldOf(row, input.name) ?? "")),
  values: rows.map((row) => Number(fieldOf(row, input.value) ?? 0)),
})

const paletteIndex = (color: ChartColor) => {
  const number = Number(color.slice("chart-".length))
  if (
    !Number.isSafeInteger(number) ||
    number < 1 ||
    color !== `chart-${number}`
  ) {
    throw new Error(
      `Otlyn Charts: Invalid color "${color}". Use chart-1, chart-2, etc.`
    )
  }
  return number - 1
}

const cycle = (index: number, size?: number) =>
  size === undefined ? index : index % Math.max(1, size)

// An explicit starting color can be outside the automatic palette.
export const seriesColor = (series: SeriesSpec, offset: number) =>
  offset === 0 ? series.color : cycle(series.color + offset, series.paletteSize)

export const toSeriesSpec = (
  rows: readonly object[],
  input: SeriesInput,
  index: number,
  paletteSize?: number
): SeriesSpec => {
  if (
    input.type === "bar" &&
    "coordinateSystem" in input &&
    input.coordinateSystem === "polar"
  ) {
    throw new Error(
      "Otlyn Charts: Polar bars are no longer supported. Remove coordinateSystem to use Cartesian bars."
    )
  }
  const color =
    input.color === undefined
      ? cycle(index, paletteSize)
      : paletteIndex(input.color)
  if ("id" in input) {
    validateFamilyInput(input)
    const entries = familyEntries(input)
    return {
      id: input.id,
      type: input.type,
      label: input.label,
      color,
      paletteSize,
      names: entries.map(({ name }) => name),
      values: entries.map(({ value }) => value),
      areaStyle: false,
      smooth: false,
      minSize: 0,
      clickable: input.clickable ?? false,
      family: input,
    }
  }
  return {
    id: input.value,
    type: input.type,
    label: input.label,
    color,
    paletteSize,
    ...readSeriesRows(rows, input),
    stack: input.stack,
    areaStyle: input.areaStyle ?? false,
    // The design's lines are smooth unless a series opts out.
    smooth: input.smooth ?? true,
    step: input.step,
    roseType: input.roseType,
    radius: input.radius,
    angle: input.angle,
    minSize: input.minSize ?? MIN_SIZE,
    clickable: input.clickable ?? false,
  }
}

export const chartColorVar = (color: number) => `var(--chart-${color + 1})`

export const chartLayout = ({ series }: ChartSpec): ChartLayout => {
  const [first] = series
  if (first?.family) {
    return "specialized"
  }

  if (first?.type === "pie") {
    return "pie"
  }

  if (first?.type === "radar") {
    return "radar"
  }

  return "cartesian"
}

const chartNames = ({ series }: ChartSpec) => series[0]?.names ?? []

export const isShown = (hidden: readonly string[]) => (id: string) =>
  !hidden.includes(id)

export const chartItems = (spec: ChartSpec): readonly ChartItem[] => {
  const [first] = spec.series
  if (first?.family) {
    return spec.series.flatMap(familyItems)
  }

  return chartLayout(spec) === "pie" && first
    ? first.names.map((name, index) => ({
        id: name,
        label: name,
        color: seriesColor(first, index),
        value: first.values[index] ?? 0,
      }))
    : spec.series.map(({ id, label, color, values }) => ({
        id,
        label,
        color,
        value: sum(values),
      }))
}

export const visibleItems = (spec: ChartSpec) =>
  chartItems(spec).filter(({ id }) => isShown(spec.hidden)(id))

export const hasArea = ({ series }: ChartSpec) =>
  series.some(({ areaStyle }) => areaStyle)

// The filled shapes a chart draws, which the plot fades and highlights.
export type PlotFill = "area" | "radar" | null

export const plotFill = (spec: ChartSpec): PlotFill => {
  const layout = chartLayout(spec)

  if (layout === "radar") {
    return "radar"
  }

  return layout === "cartesian" && hasArea(spec) ? "area" : null
}

type LegendEmphasis =
  | { kind: "native"; seriesIndex: number; dataIndex?: number | number[] }
  | { kind: "fill"; fillIndex: number }
  | { kind: "line"; lineIndex: number }
  // A streamgraph band, found by its palette color: the native paths keep
  // no stable order across legend changes.
  | { kind: "band"; color: number }
  | { kind: "polygon" }

export const plotLineItems = (spec: ChartSpec) =>
  spec.series.filter(
    (item) => isShown(spec.hidden)(item.id) && item.type === "line"
  )

export const plotFillItems = (spec: ChartSpec) =>
  spec.series.filter(
    (item) =>
      isShown(spec.hidden)(item.id) &&
      (chartLayout(spec) === "radar" ||
        (item.type === "line" && item.areaStyle))
  )

export const legendEmphasis = (
  spec: ChartSpec,
  id: string | null
): LegendEmphasis | null => {
  if (id === null || !visibleItems(spec).some((item) => item.id === id)) {
    return null
  }

  const layout = chartLayout(spec)
  if (layout === "specialized") {
    const seriesIndex = spec.series.findIndex((series) =>
      familyItems(series).some((item) => item.id === id)
    )
    const series = spec.series[seriesIndex]
    const input = series?.family
    if (!series || !input) {
      return null
    }
    if (input.type === "themeRiver") {
      const item = familyItems(series).find((item) => item.id === id)
      return item ? { kind: "band", color: item.color } : null
    }
    if (input.type === "heatmap") {
      // Hidden rows keep their collapsed cells, so indices span every cell.
      return {
        kind: "native",
        seriesIndex,
        dataIndex: input.data.flatMap(({ value }, index) =>
          input.yLabels[value[1]] === id ? [index] : []
        ),
      }
    }
    if (input.type === "funnel" || input.type === "pile") {
      // Hidden stages stay in the funnel, in drawing order.
      return {
        kind: "native",
        seriesIndex,
        dataIndex: funnelDataOrder(input).findIndex(({ name }) => name === id),
      }
    }
    if (input.type === "gauge") {
      // Hidden segments stay, collapsed, in data order.
      return {
        kind: "native",
        seriesIndex,
        dataIndex: input.data.findIndex(({ name }) => name === id),
      }
    }
    if (
      input.type === "tree" ||
      input.type === "treemap" ||
      input.type === "sunburst"
    ) {
      return {
        kind: "native",
        seriesIndex,
        dataIndex: hierarchyDataIndex(input.data, spec, id),
      }
    }
    const visible = familyEntries(input).filter((entry) =>
      isShown(spec.hidden)(entry.name)
    )
    return {
      kind: "native",
      seriesIndex,
      ...(familyUsesSeriesLegend(input)
        ? {}
        : {
            dataIndex: visible.findIndex((entry) => entry.name === id),
          }),
    }
  }

  if (layout === "pie") {
    return {
      kind: "native",
      seriesIndex: 0,
      dataIndex: chartItems(spec).findIndex((item) => item.id === id),
    }
  }

  const seriesIndex = spec.series.findIndex((series) => series.id === id)
  const series = spec.series[seriesIndex]

  if (layout === "radar") {
    return series ? { kind: "polygon" } : null
  }

  if (series?.type === "line" && series.areaStyle) {
    // SVG fills retain series order, excluding items hidden by the legend.
    const fills = plotFillItems(spec)

    return {
      kind: "fill",
      fillIndex: fills.findIndex((item) => item.id === id),
    }
  }

  return series?.type === "line"
    ? {
        kind: "line",
        lineIndex: plotLineItems(spec).findIndex((item) => item.id === id),
      }
    : { kind: "native", seriesIndex }
}

export const isAllHidden = (spec: ChartSpec) =>
  chartItems(spec).length > 0 && visibleItems(spec).length === 0

export const visibleTotal = (spec: ChartSpec) =>
  sum(visibleItems(spec).map(({ value }) => value))

export const toggledHidden = (hidden: readonly string[], id: string) =>
  hidden.includes(id) ? hidden.filter((item) => item !== id) : [...hidden, id]

export const isolatedHidden = (
  items: readonly ChartItem[],
  hidden: readonly string[],
  id: string
) => {
  const others = items.filter((item) => item.id !== id).map((item) => item.id)
  const isolated =
    !hidden.includes(id) && others.every((other) => hidden.includes(other))

  return isolated ? [] : others
}

// The value axis. Its ticks are computed here, and ECharts is given the same
// min, max and interval, so the DOM gridlines and labels match the series.
export type ValueScale = {
  min: number
  max: number
  interval: number
  ticks: readonly number[]
}

const NICE_STEPS = [1, 2, 2.5, 5, 10]

const niceStep = (span: number, count: number) => {
  const raw = span / count
  const power = 10 ** Math.floor(Math.log10(raw))

  return (NICE_STEPS.find((step) => step * power >= raw) ?? 10) * power
}

// Drops floating point noise such as 0.30000000000000004 or -0.
const tidy = (value: number) => Number(value.toPrecision(12)) || 0

export const isCartesian = (series: SeriesSpec) =>
  series.type === "bar" || series.type === "line"

export const isStackedBar = ({ type, stack }: SeriesSpec) =>
  type === "bar" && stack !== undefined

// Stacked series add up per point; the rest stand alone.
const stackKey = ({ id, stack }: SeriesSpec) => stack ?? `#${id}`

const pointExtents = (series: readonly SeriesSpec[], index: number) => {
  const keys = [...new Set(series.map(stackKey))]

  return keys.flatMap((key) => {
    const values = series
      .filter((item) => stackKey(item) === key)
      .map(({ values }) => values[index] ?? 0)

    return [
      sum(values.filter((value) => value > 0)),
      sum(values.filter((value) => value < 0)),
    ]
  })
}

export const valueScale = (spec: ChartSpec, count = 5): ValueScale => {
  const visible = spec.series.filter(
    (series) => isCartesian(series) && isShown(spec.hidden)(series.id)
  )
  const extents = chartNames(spec).flatMap((_, index) =>
    pointExtents(visible, index)
  )
  const high = Math.max(0, ...extents)
  const low = Math.min(0, ...extents)
  const span = high - low || count
  const interval = niceStep(span, count)
  const min = tidy(Math.floor(low / interval) * interval)
  // Without any extent, such as all-zero or empty data, the axis still spans
  // an integer range, so the grid keeps its usual density without rounding
  // fractional fallback ticks into duplicate labels.
  const max = tidy(Math.max(Math.ceil(high / interval) * interval, min + span))

  return {
    min,
    max,
    interval,
    ticks: Array.from(
      { length: Math.round((max - min) / interval) + 1 },
      (_, i) => tidy(min + i * interval)
    ),
  }
}

// A label or gridline position: a fraction of the plot from its top or left
// edge, depending on the axis' direction.
export type AxisTick = { value: string | number; position: number }

export type AxisSide = "top" | "right" | "bottom" | "left"

const hasBar = (spec: ChartSpec) =>
  spec.series.some((series) => series.type === "bar")

// Bars sit in the middle of their band; line points run edge to edge.
const lineStrokeInset = (spec: ChartSpec) =>
  chartLayout(spec) === "cartesian" &&
  spec.series.length > 0 &&
  spec.series.every(({ type }) => type === "line")
    ? 1
    : 0

const insetPosition = (position: number, inset: number) =>
  inset + position * (1 - 2 * inset)

const stepEdgeInset = (spec: ChartSpec, edge: "start" | "end") =>
  spec.series.some(({ step }) => step === edge) ? lineStrokeInset(spec) : 0

export const nameTicks = (
  spec: ChartSpec,
  size?: ChartSize
): readonly AxisTick[] => {
  const names = chartNames(spec)
  const count = names.length
  const length = size
    ? (spec.orientation === "vertical" ? size.width : size.height) -
      2 * PLOT_BLEED
    : 0
  const start =
    length > 0 ? Math.min(0.5, stepEdgeInset(spec, "start") / length) : 0
  const end =
    length > 0 ? Math.min(0.5, stepEdgeInset(spec, "end") / length) : 0

  return names.map((value, index) => ({
    value,
    position: hasBar(spec)
      ? (index + 0.5) / count
      : count === 1
        ? (start + 1 - end) / 2
        : start + ((1 - start - end) * index) / (count - 1),
  }))
}

// A value's position as a fraction of the plot, from its top or left edge
// along the value axis. Line charts reserve one pixel for the full stroke.
export const valuePosition = (spec: ChartSpec, size?: ChartSize) => {
  const { min, max } = valueScale(spec)
  const length = size
    ? (spec.orientation === "vertical" ? size.height : size.width) -
      2 * PLOT_BLEED
    : 0
  const inset = length > 0 ? Math.min(0.5, lineStrokeInset(spec) / length) : 0

  return (value: number) => {
    const fraction = (value - min) / (max - min)
    const position = insetPosition(fraction, inset)

    return spec.orientation === "vertical" ? 1 - position : position
  }
}

export const valueTicks = (
  spec: ChartSpec,
  size?: ChartSize
): readonly AxisTick[] => {
  const position = valuePosition(spec, size)

  return valueScale(spec).ticks.map((value) => ({
    value,
    position: position(value),
  }))
}

// The side the names run along: below vertical bars, beside horizontal ones.
export const namesSide = ({ orientation, series }: ChartSpec): AxisSide => {
  const family = series[0]?.family
  if (family) {
    return family.type === "custom" ? "left" : "bottom"
  }
  return orientation === "vertical" ? "bottom" : "left"
}

const isHorizontalSide = (side: AxisSide) => side === "top" || side === "bottom"

export const axisTicks = (spec: ChartSpec, side: AxisSide, size?: ChartSize) =>
  isHorizontalSide(side) === isHorizontalSide(namesSide(spec))
    ? nameTicks(spec, size)
    : valueTicks(spec, size)

// The ticks an axis would show with every series shown, but doesn't now. An
// axis keeps room for them, so hiding a series, such as the only negative
// one, doesn't narrow it and shift the plot.
export const sizingTicks = (
  spec: ChartSpec,
  side: AxisSide,
  size?: ChartSize
) => {
  const shown = new Set(axisTicks(spec, side, size).map(({ value }) => value))

  return axisTicks({ ...spec, hidden: [] }, side, size).filter(
    ({ value }) => !shown.has(value)
  )
}

// The gridlines run across the value axis.
export const gridLineOrientation = ({ orientation }: ChartSpec) =>
  orientation === "vertical" ? "horizontal" : "vertical"

// Radar labels sit just outside the end of each spoke, as fractions of the
// plot. dx and dy point away from the center, so a label can be pushed off its
// spoke by its own size.
export type RadarTick = {
  value: string
  x: number
  y: number
  dx: number
  dy: number
}

const RADAR_LABEL_GAP = 12

// The web's radius as a share of half the plot's shorter side. The plot's
// radar fade ends at the same radius, 75% or 90%.
const radarRadius = (spec: ChartSpec) => (spec.axis ? 0.75 : 0.9)

export const radarTicks = (
  spec: ChartSpec,
  { width, height }: ChartSize
): readonly RadarTick[] => {
  const names = chartNames(spec)
  const radius = (radarRadius(spec) * Math.min(width, height)) / 2

  return names.map((value, index) => {
    const angle = (index / names.length) * 2 * Math.PI
    const dx = Math.sin(angle)
    const dy = -Math.cos(angle)
    const distance = radius + RADAR_LABEL_GAP

    return {
      value,
      x: width ? 0.5 + (distance * dx) / width : 0.5,
      y: height ? 0.5 + (distance * dy) / height : 0.5,
      dx: Math.round(dx * 1e9) / 1e9 || 0,
      dy: Math.round(dy * 1e9) / 1e9 || 0,
    }
  })
}

const initAnimation = (entry: MotionTiming) => ({
  animationDuration: entry.duration,
  animationEasing: entry.easing,
})

// An option's update animation set to a motion, on every series: ECharts
// gives each series the default when it is created, and a series' own
// setting wins.
// The treemap reads its update easing from animationEasing.
const withMotion = <Option extends { series?: unknown }>(
  option: Option,
  { duration, easing }: ChartMotion
): Option => {
  const timing = {
    animationDurationUpdate: duration,
    animationEasingUpdate: easing,
  }
  const series = option.series

  return {
    ...option,
    ...timing,
    ...(Array.isArray(series) && {
      series: series.map((item: { type?: string }) => ({
        ...item,
        ...timing,
        ...(item.type === "treemap" && { animationEasing: easing }),
      })),
    }),
  }
}

type StackEnds = { first: boolean; last: boolean }

// The visible ends of a stack: a ring rounds them.
const stackEnds = (shown: readonly boolean[]): readonly StackEnds[] =>
  shown.map((_, index) => ({
    first: index === shown.indexOf(true),
    last: index === shown.lastIndexOf(true),
  }))

type StackPiece = { start: number; end: number }

// Lays out one bar's stack. Positive values stack up from zero and negative
// ones down from it, each side in series order. Hidden pieces keep their place
// on their value's side at zero size, so the visible ones close up around
// them.
export const stackPieces = (
  values: readonly number[],
  shown: readonly boolean[]
): readonly StackPiece[] => {
  const sizes = values.map((value, index) => (shown[index] ? value : 0))
  const below = (value: number) => value < 0

  return values.map((value, index) => {
    const start = sum(
      sizes.filter(
        (_, other) => other < index && below(values[other]!) === below(value)
      )
    )

    return { start, end: start + sizes[index]! }
  })
}

// How far a stack reaches below and above zero.
export const stackBounds = (pieces: readonly StackPiece[]) => ({
  low: Math.min(0, ...pieces.map(({ end }) => end)),
  high: Math.max(0, ...pieces.map(({ end }) => end)),
})

const cursor = (clickable: boolean) => (clickable ? "pointer" : "default")

export const anyClickable = ({ series }: ChartSpec) =>
  series.some(({ clickable }) => clickable)

export const paletteColor = (theme: ChartTheme, index: number) =>
  theme.extraColors?.[index] ??
  theme.palette[cycle(index, theme.palette.length)] ??
  theme.foreground

const base = (theme: ChartTheme, colors: readonly number[]) => ({
  ...initAnimation(chartMotion.init),
  ...updateAnimation,
  color: colors.map((color) => paletteColor(theme, color)),
  textStyle: { fontFamily: theme.fontFamily },
})

// <Chart.Root> owns what is hidden; this invisible ECharts legend applies it, so
// series drop out and pie slices shrink to nothing. Stacked bars stay
// selected and shrink their own segments instead, so they animate out and back
// in like pie slices rather than being removed.
const hiddenLegend = (spec: ChartSpec) => ({
  legend: {
    show: false,
    selected: Object.fromEntries(
      chartItems(spec).map(({ id }) => [
        id,
        isShown(spec.hidden)(id) ||
          spec.series.some(
            (series) => series.id === id && isStackedBar(series)
          ),
      ])
    ),
  },
})

// A card-colored border on every segment leaves a constant-width gap between
// neighbors, unlike padAngle, which narrows toward the center.
export const SEGMENT_GAP = 2

export const segmentGap = (theme: ChartTheme) => ({
  borderColor: theme.card,
  borderWidth: SEGMENT_GAP,
})

// Share of each band taken by its bars; the rest is the gap between them.
export const BAR_WIDTH = 0.5
const barCategoryGap = `${(1 - BAR_WIDTH) * 100}%`

// The gap between side-by-side bars, as a share of a bar's width.
export const BAR_GAP = 0.25

// Only a ring's visible ends are rounded; every join between segments stays
// square. Polar sectors list corners as [innerStart, innerEnd, outerStart,
// outerEnd].
const sectorEndCorners = ({ first, last }: StackEnds, radius: number) =>
  [first, last, first, last].map((rounded) => (rounded ? radius : 0))

export type TooltipRenderer = (params: unknown) => HTMLElement | string

// The tooltip content is the HTML element the formatter returns, so ECharts'
// own frame is cleared.
const tooltipFrame = (formatter: TooltipRenderer) => ({
  ...tooltipFrameMotion,
  padding: 0,
  borderWidth: 0,
  backgroundColor: "transparent",
  extraCssText: "box-shadow: none;",
  formatter,
})

const itemTooltip = (spec: ChartSpec, formatter: TooltipRenderer) =>
  spec.tooltip
    ? { tooltip: { ...tooltipFrame(formatter), trigger: "item" as const } }
    : { tooltip: { show: false } }

// Bar shadows stay behind bars so they do not tint emphasis. Dashed cursors
// share the series' layer and are ordered within it by ChartPlot: above line
// strokes, including opaque hovered areas, and below the dots on them.
const LAYERS = { fill: 2, shadow: 3, series: 4 }

// The dashed hover cursor of line, area and streamgraph charts.
export const cursorLineStyle = (theme: ChartTheme) => ({
  color: theme.foreground,
  opacity: 0.5,
  type: [4, 4],
  width: 1,
})

// Bars highlight the whole hovered band; lines get a dashed cursor.
const cartesianTooltip = (
  spec: ChartSpec,
  theme: ChartTheme,
  formatter: TooltipRenderer
) =>
  spec.tooltip
    ? {
        tooltip: {
          ...tooltipFrame(formatter),
          trigger: "axis" as const,
          axisPointer: hasBar(spec)
            ? {
                type: "shadow" as const,
                z: LAYERS.shadow,
                shadowStyle: { color: theme.barHoverFill ?? theme.grid },
              }
            : {
                type: "line" as const,
                z: LAYERS.series,
                lineStyle: cursorLineStyle(theme),
              },
        },
      }
    : { tooltip: { show: false } }

// Positions in a custom stacked bar item's value. Low and high are how far the
// bar's stack reaches below and above zero.
const STACK_ITEM = {
  category: 0,
  start: 1,
  end: 2,
  low: 3,
  high: 4,
}

// Where a stacked segment is drawn along its bar, as distances in pixels from
// the bar's far end below. A join is inset by half the gap while something is
// drawn beyond it, and by no more than that, so a hiding segment shrinks to
// nothing between two whole gaps before they meet as one, and a hiding end
// segment's gap closes into the end of the bar as it goes.
export const stackSegmentExtent = (
  start: number,
  end: number,
  total: number
) => {
  const from = start + Math.min(SEGMENT_GAP / 2, Math.max(0, start))
  const to = end - Math.min(SEGMENT_GAP / 2, Math.max(0, total - end))

  return { from, to: Math.max(from, to) }
}

// A segment's edges and its bar's ends, as signed distances in pixels from
// zero along the bar, and where the bar is drawn. Zero moves when the axis
// rescales, as when hiding the only negative series, so it moves with them.
type StackDistances = {
  start: number
  end: number
  low: number
  high: number
  // How far the bar has grown out from zero each way; its ends once it has
  // entered.
  revealLow: number
  revealHigh: number
  // Zero's position along the value axis, the bar's near side across it, and
  // its thickness, in pixels.
  base: number
  side: number
  thickness: number
}

const STACK_DISTANCES = [
  "start",
  "end",
  "low",
  "high",
  "revealLow",
  "revealHigh",
  "base",
  "side",
  "thickness",
] as const satisfies readonly (keyof StackDistances)[]

type StackRect = { x: number; y: number; width: number; height: number }

// What a custom series element's animation exposes to its `during` callback.
type StackTransition = {
  getExtra(key: string): unknown
  setShape(key: keyof StackRect, value: number): unknown
}

// The drawn ends of a bar, as it grows out from zero.
const barEnds = ({ low, high, revealLow, revealHigh }: StackDistances) => ({
  low: Math.max(low, revealLow),
  high: Math.min(high, revealHigh),
})

const segmentSpan = (distances: StackDistances) => {
  const { low, high } = barEnds(distances)
  const within = (distance: number) => Math.min(high, Math.max(low, distance))
  const { from, to } = stackSegmentExtent(
    within(Math.min(distances.start, distances.end)) - low,
    within(Math.max(distances.start, distances.end)) - low,
    high - low
  )

  return { from: low + from, to: low + to }
}

const barCorners = (radius: number, horizontal: boolean, negative: boolean) => {
  if (!radius) return 0
  if (horizontal)
    return negative ? [radius, 0, 0, radius] : [0, radius, radius, 0]
  return negative ? [0, 0, radius, radius] : [radius, radius, 0, 0]
}

// The segments are square and clipped by one rounded outline per side of
// zero, so the corners stay put as segments grow, shrink and change
// places, rather than passing from one segment to the next. Each segment's
// edges, not its rectangle, are animated, and its gaps follow them every frame.
const renderStackSegment =
  (
    values: SeriesSpec["values"],
    radius: ChartTheme["barRadius"],
    horizontal: boolean,
    entry?: MotionTiming
  ): CustomSeriesRenderItem =>
  (_params, api) => {
    const value = (key: keyof typeof STACK_ITEM) =>
      Number(api.value(STACK_ITEM[key]))
    const category = value("category")
    const point = (amount: number) =>
      api.coord(horizontal ? [amount, category] : [category, amount])
    const [baseX = 0, baseY = 0] = point(0)
    const along = (amount: number) => {
      const [x = 0, y = 0] = point(amount)
      return horizontal ? x - baseX : baseY - y
    }
    const [bandX = 0, bandY = 0] = api.size?.(
      horizontal ? [0, 1] : [1, 0]
    ) as number[]
    const thickness = (horizontal ? bandY : bandX) * BAR_WIDTH
    const rounding =
      radius === "adaptive" ? radiusForThickness(thickness) : (radius ?? 0)
    // The bar's near side across its axis; the baseline point lies on the
    // bar's center line.
    const barSide = (horizontal ? baseY : baseX) - thickness / 2
    const fill = api.visual("color") as string
    const distances: StackDistances = {
      start: along(value("start")),
      end: along(value("end")),
      low: along(value("low")),
      high: along(value("high")),
      revealLow: along(value("low")),
      revealHigh: along(value("high")),
      base: horizontal ? baseX : baseY,
      side: barSide,
      thickness,
    }
    // A span from one signed distance to a larger one, as a rectangle.
    const rectFor = (
      { base, side, thickness }: StackDistances,
      from: number,
      to: number
    ): StackRect =>
      horizontal
        ? { x: base + from, y: side, width: to - from, height: thickness }
        : { x: side, y: base - to, width: thickness, height: to - from }
    const segmentAt = (distances: StackDistances) => {
      const { from, to } = segmentSpan(distances)
      return rectFor(distances, from, to)
    }
    // A hiding segment's target end can be zero before it finishes shrinking.
    const negative = (values[category] ?? 0) < 0
    const outlineAt = (distances: StackDistances) => {
      const { low, high } = barEnds(distances)
      return negative ? rectFor(distances, low, 0) : rectFor(distances, 0, high)
    }
    const extra = {
      ...distances,
      transition: [...STACK_DISTANCES],
      enterFrom: { revealLow: 0, revealHigh: 0 },
    }
    const stackAnimation = entry ?? chartMotion.init
    const animated = (
      transition: StackTransition,
      rectAt: (distances: StackDistances) => StackRect
    ) => {
      const read = (key: keyof StackDistances) =>
        Number(transition.getExtra(key))
      const { x, y, width, height } = rectAt(
        Object.fromEntries(
          STACK_DISTANCES.map((key) => [key, read(key)])
        ) as StackDistances
      )
      transition.setShape("x", x)
      transition.setShape("y", y)
      transition.setShape("width", width)
      transition.setShape("height", height)
    }

    return {
      type: "rect",
      shape: segmentAt(distances),
      style: { fill },
      focus: "series",
      emphasis: { style: { fill: "inherit" } },
      blur: { style: { opacity: 0.2 } },
      extra,
      enterAnimation: stackAnimation,
      during: (transition) => animated(transition, segmentAt),
      clipPath: {
        type: "rect" as const,
        shape: {
          ...outlineAt(distances),
          r: barCorners(rounding, horizontal, negative),
        },
        extra,
        enterAnimation: stackAnimation,
        during: (transition) => animated(transition, outlineAt),
      },
    }
  }

export const stackedBarPieces = (
  spec: ChartSpec,
  series: SeriesSpec,
  size: ChartSize
) => {
  const group = spec.series.filter(
    (item) => item.type === "bar" && item.stack === series.stack
  )
  const minValue = minValueOf(spec, size)
  const minimums = group.map(({ minSize }) => minValue(minSize))

  return {
    position: group.indexOf(series),
    at: (category: number) => {
      const values = group.map(({ values }) => values[category] ?? 0)

      return stackPieces(
        values.map((value, index) => atLeast(value, minimums[index] ?? 0)),
        group.map(
          ({ id }, index) =>
            isShown(spec.hidden)(id) && (values[index] ?? 0) !== 0
        )
      )
    },
  }
}

// Only shown series take part in a stack, so hiding one closes the gap. A
// hidden or zero segment keeps its place at zero size; see stackSegmentExtent.
const stackedBarSeries = (
  spec: ChartSpec,
  series: SeriesSpec,
  radius: ChartTheme["barRadius"],
  size: ChartSize,
  entry?: MotionTiming
) => {
  const horizontal = spec.orientation === "horizontal"
  const { position, at } = stackedBarPieces(spec, series, size)

  return {
    name: series.id,
    type: "custom" as const,
    z: LAYERS.series,
    cursor: cursor(series.clickable),
    encode: horizontal
      ? { y: STACK_ITEM.category, x: [STACK_ITEM.start, STACK_ITEM.end] }
      : { x: STACK_ITEM.category, y: [STACK_ITEM.start, STACK_ITEM.end] },
    data: series.values.map((_, category) => {
      const pieces = at(category)
      const { start, end } = pieces[position]!
      const { low, high } = stackBounds(pieces)

      return [category, start, end, low, high]
    }),
    renderItem: renderStackSegment(series.values, radius, horizontal, entry),
  }
}

// The ECharts canvas extends this far past the plot on every side, and the
// grid is inset by as much, so the plot still matches the DOM parts while
// pointers and strokes on its edges aren't cut off.
export const PLOT_BLEED = 8

export const radiusForThickness = (thickness: number) =>
  thickness >= 24 ? 4 : thickness >= 16 ? 2 : 0

const plainBarRadius = (
  spec: ChartSpec,
  size: ChartSize,
  radius: ChartTheme["barRadius"] = 0
) => {
  if (radius !== "adaptive") return radius

  const shown = isShown(spec.hidden)
  const visiblePlainBars = spec.series.filter(
    (series) =>
      series.type === "bar" && !isStackedBar(series) && shown(series.id)
  ).length
  if (!visiblePlainBars) return 0

  // Match ECharts: the visible native bars share the category band left
  // after barCategoryGap, with BAR_GAP measured in units of one bar.
  const length = spec.orientation === "horizontal" ? size.height : size.width
  const band = (length - 2 * PLOT_BLEED) / Math.max(1, chartNames(spec).length)
  return radiusForThickness(
    (band * BAR_WIDTH) / (visiblePlainBars + BAR_GAP * (visiblePlainBars - 1))
  )
}

export type ChartBarLayout = "single" | "grouped" | "stacked"

// How a cartesian chart's bars are arranged.
export const barLayout = (spec: ChartSpec): ChartBarLayout | null => {
  const bars = spec.series.filter(({ type }) => type === "bar")
  if (chartLayout(spec) !== "cartesian" || bars.length === 0) return null
  if (bars.some(isStackedBar)) return "stacked"
  return new Set(bars.map(stackKey)).size > 1 ? "grouped" : "single"
}

// Converts a minimum size in pixels to the value it covers on the value
// axis. The axis isn't stretched for it, so a raised value is slightly
// overstated.
const minValueOf = (spec: ChartSpec, size: ChartSize) => {
  const { min, max } = valueScale(spec)
  const length =
    (spec.orientation === "vertical" ? size.height : size.width) -
    2 * PLOT_BLEED

  return (minSize: number) =>
    minSize > 0 && length > 0 ? (minSize * (max - min)) / length : 0
}

// Raises a non-zero value to at least the minimum, away from zero.
const atLeast = (value: number, minimum: number) =>
  value === 0 || Math.abs(value) >= minimum ? value : Math.sign(value) * minimum

export const drawnBarValue = (spec: ChartSpec, size: ChartSize) => {
  const minValue = minValueOf(spec, size)

  return (series: SeriesSpec, value: number) =>
    atLeast(value, minValue(series.minSize))
}

const percent = (fraction: number) => `${fraction * 100}%`

export const PIE_RADIUS = percent(0.85)
const RING_CORNER = 4

const PIE_SWEEP: SeriesAngle = [0, 360]

// A ring's sweep, in degrees clockwise from 12 o'clock: where it starts, and
// how far it goes.
export type Sweep = { start: number; span: number }

export const isValidAngle = (angle: SeriesAngle | undefined) =>
  angle === undefined ||
  (Number.isFinite(angle[0]) &&
    Number.isFinite(angle[1]) &&
    angle[1] > angle[0] &&
    angle[1] - angle[0] <= 360)

// An angle read as a sweep, going forward at most a full turn.
export const sweepOf = (
  angle: SeriesAngle | undefined,
  fallback: SeriesAngle
): Sweep => {
  const [start, end] = angle ?? fallback

  return { start, span: Math.min(360, Math.max(0, end - start)) }
}

export const sweepCovers = ({ start, span }: Sweep, angle: number) =>
  span >= 360 || (((angle - start) % 360) + 360) % 360 <= span

// A ring in its plot, in pixels: its center, its outer and inner radius, and
// its sweep.
export type Ring = Sweep & { cx: number; cy: number; r: number; r0: number }

const radians = (degrees: number) => (degrees * Math.PI) / 180

// Drops floating point noise, such as the sine of a half turn.
const exact = (value: number) => Math.round(value * 1e9) / 1e9 || 0

const onCircle = (radius: number, angle: number) =>
  [
    exact(radius * Math.sin(radians(angle))),
    exact(-radius * Math.cos(radians(angle))),
  ] as const

// Centers the visible sweep and any content at the circle's origin together.
export const fitRing = (
  { width, height, center }: ChartSize,
  ring: Omit<Ring, "cx" | "cy">
): Ring => {
  const { start, span, r, r0 } = ring
  const first = Math.ceil(start / 90)
  const quarters = Array.from(
    { length: Math.max(0, Math.floor((start + span) / 90) - first + 1) },
    (_, index) => (first + index) * 90
  )
  const points = [
    ...[start, start + span, ...quarters].flatMap((angle) => [
      onCircle(r, angle),
      onCircle(r0, angle),
    ]),
    ...(center && center.width > 0 && center.height > 0
      ? [
          [-center.width / 2, -center.height / 2],
          [center.width / 2, center.height / 2],
        ]
      : []),
  ]
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)

  return {
    ...ring,
    cx: width / 2 - (Math.min(...xs) + Math.max(...xs)) / 2,
    cy: height / 2 - (Math.min(...ys) + Math.max(...ys)) / 2,
  }
}

const radiusFraction = (radius: string) => Number.parseFloat(radius) / 100

// [inner, outer], as fractions of half the plot's shorter side.
export const radiusFractions = (radius: SeriesRadius) =>
  typeof radius === "string"
    ? ([0, radiusFraction(radius)] as const)
    : ([radiusFraction(radius[0]), radiusFraction(radius[1])] as const)

export const pieRing = (spec: ChartSpec, size: ChartSize): Ring => {
  const [series] = spec.series
  const [inner, outer] = radiusFractions(series?.radius ?? PIE_RADIUS)
  const half = Math.min(size.width, size.height) / 2

  return fitRing(size, {
    r: outer * half,
    r0: inner * half,
    ...sweepOf(series?.angle, PIE_SWEEP),
  })
}

// Pies and gauges share the same positioning for center content.
export const chartRing = (spec: ChartSpec, size: ChartSize): Ring | null => {
  const layout = chartLayout(spec)
  const family = spec.series[0]?.family

  return layout === "pie"
    ? pieRing(spec, size)
    : family?.type === "gauge"
      ? gaugeRing(family, size)
      : null
}

// The circle's center, as fractions of the plot. Content stays centered on
// this origin even when only part of the ring is drawn.
export const ringCenter = (spec: ChartSpec, size: ChartSize) => {
  const ring = chartRing(spec, size)
  if (!ring || size.width <= 0 || size.height <= 0) {
    return { x: 0.5, y: 0.5, position: "center" as const }
  }
  return {
    x: ring.cx / size.width,
    y: ring.cy / size.height,
    position: "center" as const,
  }
}

// What ECharts' pie is given to draw a ring: its center, as shares of the
// plot, and its sweep, counterclockwise from 3 o'clock.
const pieGeometry = (ring: Ring, size: ChartSize) => ({
  center:
    size.width > 0 && size.height > 0
      ? [percent(ring.cx / size.width), percent(ring.cy / size.height)]
      : ["50%", "50%"],
  startAngle: 90 - ring.start,
  endAngle: 90 - (ring.start + ring.span),
})

// The angle a minimum size in pixels spans along a ring's outer edge, as
// ECharts' minAngle. Radii are fractions of half the plot's shorter side.
const minAngle = (
  minSize: number,
  radius: SeriesRadius,
  { width, height }: ChartSize
) => {
  const outer = Number.parseFloat(
    typeof radius === "string" ? radius : radius[1]
  )
  const pixels = ((outer / 100) * Math.min(width, height)) / 2

  return minSize > 0 && pixels > 0 ? (minSize / pixels) * (180 / Math.PI) : 0
}

export const ringMinAngle = (spec: ChartSpec, size: ChartSize) => {
  const radius = spec.series[0]?.radius ?? PIE_RADIUS

  return minAngle(
    Math.max(0, ...spec.series.map(({ minSize }) => minSize)),
    radius,
    size
  )
}

// Changes when a resize changes what is drawn, so the chart redraws then and
// only then.
export const sizeKey = (
  spec: ChartSpec,
  size: ChartSize,
  barRadius?: ChartTheme["barRadius"]
) => {
  const layout = chartLayout(spec)
  const family = spec.series[0]?.family?.type
  if (
    barRadius === "adaptive" &&
    (family === "boxplot" || family === "candlestick")
  ) {
    return String(spec.orientation === "horizontal" ? size.height : size.width)
  }

  if (layout === "pie") {
    const angle = ringMinAngle(spec, size)
    const ring = pieRing(spec, size)
    const minimum = angle > 0 ? angle.toFixed(1) : ""

    // A partial ring's center, as a share of the plot, can change with its
    // proportions.
    return ring.span < 360
      ? `${minimum}@${pieGeometry(ring, size)
          .center.map((value) => Number.parseFloat(value).toFixed(4))
          .join(",")}`
      : minimum
  }

  if (spec.series[0]?.family?.type === "gauge") {
    const ring = chartRing(spec, size)
    return ring && ring.span < 360
      ? pieGeometry(ring, size).center.join(",")
      : ""
  }

  return layout === "cartesian" && hasBar(spec)
    ? JSON.stringify([
        barRadius === "adaptive" ? plainBarRadius(spec, size, barRadius) : null,
        ...spec.series.map(({ minSize }) =>
          Number(minValueOf(spec, size)(minSize).toPrecision(2))
        ),
      ])
    : ""
}

// ECharts snaps between curves on a reused series; a new ID replays entry.
const lineSeriesId = (series: SeriesSpec, part: "line" | "fill") =>
  [part, series.id, series.smooth, series.step ?? ""].join(":")

// A separate fill can sit behind the hover cursor without stacking on its line.
// Both series share a name so the legend still hides them together.
const areaFillSeries = (theme: ChartTheme, series: SeriesSpec) => {
  const color = paletteColor(theme, series.color)

  return {
    id: lineSeriesId(series, "fill"),
    name: series.id,
    type: "line" as const,
    xAxisIndex: 1,
    yAxisIndex: 1,
    ...initAnimation(chartMotion.init),
    z: LAYERS.fill,
    color,
    smooth: series.smooth,
    step: series.step,
    showSymbol: false,
    lineStyle: { width: 0 },
    clip: false,
    tooltip: { show: false },
    triggerEvent: series.clickable,
    cursor: cursor(series.clickable),
    areaStyle: { opacity: AREA_OPACITY },
    // Native emphasis reorders SVG fills and interrupts their CSS transitions.
    emphasis: { disabled: true },
    ...(series.stack !== undefined && { stack: `${series.stack}:fill` }),
    data: [...series.values],
  }
}

const cartesianSeries = (
  spec: ChartSpec,
  theme: ChartTheme,
  size: ChartSize,
  entry?: MotionTiming
): ChartOption["series"] => {
  const radius = plainBarRadius(spec, size, theme.barRadius)
  const horizontal = spec.orientation === "horizontal"
  const drawn = drawnBarValue(spec, size)

  const front = spec.series.map((series) => {
    if (isStackedBar(series)) {
      return stackedBarSeries(spec, series, theme.barRadius, size, entry)
    }

    if (series.type === "bar") {
      return {
        name: series.id,
        type: "bar" as const,
        z: LAYERS.series,
        cursor: cursor(series.clickable),
        barCategoryGap,
        barGap: percent(BAR_GAP),
        itemStyle: { borderRadius: barCorners(radius, horizontal, false) },
        emphasis: {
          focus: "series" as const,
          itemStyle: { color: "inherit" },
        },
        blur: { itemStyle: { opacity: 0.2 } },
        data: series.values.map((value) => {
          const amount = drawn(series, value)
          if (!radius || amount >= 0) return amount
          return {
            value: amount,
            itemStyle: { borderRadius: barCorners(radius, horizontal, true) },
          }
        }),
      }
    }

    return {
      id: lineSeriesId(series, "line"),
      name: series.id,
      type: "line" as const,
      ...initAnimation(chartMotion.init),
      z: LAYERS.series,
      smooth: series.smooth,
      step: series.step,
      showSymbol: false,
      lineStyle: { width: 2, cap: "round" as const, join: "round" as const },
      // Like area fills, strokes keep their SVG order and let CSS own hover.
      emphasis: { disabled: true },
      // Strokes on the plot's edge would otherwise be cut in half.
      clip: false,
      // Hover must identify a line even when it has no click handler.
      triggerEvent: true,
      cursor: cursor(series.clickable),
      ...(series.stack !== undefined && { stack: series.stack }),
      data: [...series.values],
    }
  })

  // After the series they belong to, so the palette, which ECharts assigns by
  // position, still lines up with them.
  const fills = spec.series
    .filter((series) => series.type === "line" && series.areaStyle)
    .map((series) => areaFillSeries(theme, series))

  return [...front, ...fills]
}

const cartesianOption = (
  spec: ChartSpec,
  theme: ChartTheme,
  size: ChartSize,
  formatter: TooltipRenderer,
  entry: MotionTiming
): ChartOption => {
  const { min, max, interval } = valueScale(spec)
  const nameAxis = {
    type: "category" as const,
    data: [...chartNames(spec)],
    show: false,
    boundaryGap: hasBar(spec),
    inverse: spec.orientation === "horizontal",
    // Axis highlights create temporary line dots; disabled series emphasis
    // keeps stroke styling under the plot's CSS control.
    axisPointer: { triggerEmphasis: true },
  }
  const valueAxis = { type: "value" as const, min, max, interval, show: false }
  const inset = lineStrokeInset(spec)
  const vertical = spec.orientation === "vertical"
  // Start/end steps can run along a category edge rather than across it.
  const start = stepEdgeInset(spec, "start")
  const end = stepEdgeInset(spec, "end")
  const lineGrid = {
    left: PLOT_BLEED + (vertical ? start : inset),
    right: PLOT_BLEED + (vertical ? end : inset),
    top: PLOT_BLEED + (vertical ? inset : start),
    bottom: PLOT_BLEED + (vertical ? inset : end),
    outerBoundsMode: "none" as const,
  }
  const fillGrid = {
    left: PLOT_BLEED,
    right: PLOT_BLEED,
    top: PLOT_BLEED,
    bottom: PLOT_BLEED,
    outerBoundsMode: "none" as const,
  }
  const xAxis = vertical ? nameAxis : valueAxis
  const yAxis = vertical ? valueAxis : nameAxis
  const fillNameAxis = {
    ...nameAxis,
    gridIndex: 1,
    axisPointer: { show: false },
  }
  const fillValueAxis = { ...valueAxis, gridIndex: 1 }

  return {
    ...base(
      theme,
      spec.series.map(({ color }) => color)
    ),
    ...hiddenLegend(spec),
    ...cartesianTooltip(spec, theme, formatter),
    // The DOM parts draw the axes and gridlines.
    grid: hasArea(spec) ? [lineGrid, fillGrid] : lineGrid,
    xAxis: hasArea(spec)
      ? [xAxis, vertical ? fillNameAxis : fillValueAxis]
      : xAxis,
    yAxis: hasArea(spec)
      ? [yAxis, vertical ? fillValueAxis : fillNameAxis]
      : yAxis,
    series: cartesianSeries(spec, theme, size, entry),
  }
}

// A drawn slice's edges, as ECharts' sector angles in radians.
export type SliceAngles = { startAngle: number; endAngle: number }

// The edge each slice in names but not in others opens from or closes to:
// the end of the nearest slice before it in others, or, if there is none, the
// start of the nearest one after it. Given the slices drawn before an update,
// that is where a slice that appears opens from; given those drawn after it,
// where one that is hidden closes to. Moving between there and its own edges
// on the update curve, its edges move with its neighbors' every frame, so it
// pushes them apart, or they close over it, without either covering the
// other; the gaps between them stay whole. Side by side, several slices share
// one edge.
export const sliceEdges = (
  names: readonly string[],
  others: ReadonlyMap<string, SliceAngles>
): ReadonlyMap<string, number> => {
  const drawn = (name: string) => others.has(name)
  const origin = (index: number) => {
    const previous = names.slice(0, index).reverse().find(drawn)
    const next = names.slice(index + 1).find(drawn)

    return previous !== undefined
      ? others.get(previous)!.endAngle
      : next !== undefined
        ? others.get(next)!.startAngle
        : undefined
  }

  return new Map(
    names.flatMap((name, index) => {
      const angle = drawn(name) ? undefined : origin(index)
      return angle === undefined ? [] : [[name, angle] as const]
    })
  )
}

// ECharts' pie takes one radius as a string; an array is [inner, outer].
const pieRadius = (radius: SeriesRadius = PIE_RADIUS) =>
  typeof radius === "string" ? radius : [...radius]

// With a minimum angle, ECharts would also raise zero slices, so they are
// marked as missing ("-") instead.
const sliceValue = (value: number, angle: number) =>
  value === 0 && angle > 0 ? ("-" as const) : value

const ringSliceData = (spec: ChartSpec, theme: ChartTheme, size: ChartSize) => {
  const angle = ringMinAngle(spec, size)
  const styles = ringSliceStyles(spec, size)
  return chartItems(spec).map((item, index) => ({
    name: item.id,
    value: sliceValue(item.value, angle),
    ...(styles[index] && { itemStyle: styles[index] }),
    blur: {
      // Fading the whole path also fades its card-colored separator, revealing
      // the fill underneath the stroke and making the dimmed slice look larger.
      itemStyle: {
        color: color.modifyAlpha(paletteColor(theme, item.color), 0.2),
        opacity: 1,
      },
    },
  }))
}

const pieOption = (
  spec: ChartSpec,
  theme: ChartTheme,
  size: ChartSize,
  formatter: TooltipRenderer
): ChartOption => {
  const [series] = spec.series
  const items = chartItems(spec)

  return {
    ...base(
      theme,
      items.map(({ color }) => color)
    ),
    ...hiddenLegend(spec),
    ...itemTooltip(spec, formatter),
    series: [
      {
        type: "pie" as const,
        name: series?.id,
        ...pieGeometry(pieRing(spec, size), size),
        radius: pieRadius(series?.radius),
        roseType: series?.roseType,
        cursor: cursor(series?.clickable ?? false),
        itemStyle: segmentGap(theme),
        emphasis: {
          focus: "self" as const,
          scale: false,
          itemStyle: { color: "inherit" },
        },
        showEmptyCircle: false,
        label: { show: false },
        minAngle: ringMinAngle(spec, size),
        data: ringSliceData(spec, theme, size),
      },
    ],
  }
}

// A partial ring's slices: only its visible ends are rounded, so they move
// to the visible first and last slices as others hide; every join stays
// square. A hidden slice draws nothing, not even its gap border. A full ring
// has no ends, so its slices keep their plain style.
const ringSliceStyles = (spec: ChartSpec, size: ChartSize) => {
  const items = chartItems(spec)
  if (pieRing(spec, size).span >= 360) {
    return items.map(() => undefined)
  }
  // A zero item draws nothing, so it can't hold the rounded ends either.
  const shown = items.map(
    ({ id, value }) => isShown(spec.hidden)(id) && value > 0
  )
  const ends = stackEnds(shown)

  return items.map((_, index) =>
    shown[index]
      ? { borderRadius: sectorEndCorners(ends[index]!, RING_CORNER) }
      : { borderWidth: 0 }
  )
}

const radarOption = (
  spec: ChartSpec,
  theme: ChartTheme,
  _size: ChartSize,
  formatter: TooltipRenderer
): ChartOption => ({
  ...base(
    theme,
    spec.series.map(({ color }) => color)
  ),
  ...hiddenLegend(spec),
  ...itemTooltip(spec, formatter),
  radar: {
    radius: percent(radarRadius(spec)),
    clockwise: true,
    indicator: chartNames(spec).map((name) => ({ name })),
    // The labels are DOM parts, placed by radarTicks.
    axisName: { show: false },
    axisLine: {
      show: spec.grid && !isAllHidden(spec),
      lineStyle: { color: theme.grid },
    },
    splitLine: {
      show: spec.grid && !isAllHidden(spec),
      lineStyle: { color: theme.grid },
    },
    splitArea: { show: false },
  },
  series: [
    {
      type: "radar",
      symbol: "none",
      lineStyle: { width: 2, cap: "round", join: "round" },
      cursor: cursor(anyClickable(spec)),
      areaStyle: {
        opacity: AREA_OPACITY,
      },
      // The plot owns hover; native emphasis would reorder overlapping fills.
      emphasis: { disabled: true },
      data: spec.series.map(({ id, values }) => ({
        name: id,
        value: [...values],
      })),
    },
  ],
})

const BUILDERS: Record<
  Exclude<ChartLayout, "specialized">,
  (
    spec: ChartSpec,
    theme: ChartTheme,
    size: ChartSize,
    formatter: TooltipRenderer,
    entry: MotionTiming
  ) => ChartOption
> = {
  cartesian: cartesianOption,
  pie: pieOption,
  radar: radarOption,
}

export const chartOption = (
  spec: ChartSpec,
  theme: ChartTheme,
  size: ChartSize,
  formatter: TooltipRenderer,
  motion: ChartMotion = LEGEND_MOTION,
  entry: MotionTiming = chartMotion.init
): ChartOption => {
  const layout = chartLayout(spec)
  if (
    spec.series.some(({ family }) => family) &&
    spec.series.some(
      (series) => !series.family || series.type !== spec.series[0]?.type
    )
  ) {
    throw new Error(
      "<Chart.Series>: this chart family cannot be mixed with other series types."
    )
  }
  const option =
    layout === "specialized"
      ? familyOption(spec, theme, formatter, size)
      : BUILDERS[layout](spec, theme, size, formatter, entry)

  const entryTiming = initAnimation(entry)
  return withMotion(
    {
      ...option,
      ...entryTiming,
      ...(Array.isArray(option.series) && {
        series: option.series.map((series) => ({ ...series, ...entryTiming })),
      }),
      stateAnimation: chartMotion.hover,
      axisPointer: {
        ...option.axisPointer,
        animationDurationUpdate: chartMotion.hover.duration,
        animationEasingUpdate: chartMotion.hover.easing,
      },
    },
    motion
  )
}

export const withAnimationPolicy = (
  option: ChartOption,
  disabled: boolean,
  skipEntry: boolean
): ChartOption => ({
  ...option,
  // Specialized layouts replace their series on each draw, even when resuming.
  ...(skipEntry && {
    animationDuration: 0,
    series: Array.isArray(option.series)
      ? option.series.map((series) => ({ ...series, animationDuration: 0 }))
      : { ...option.series, animationDuration: 0 },
  }),
  animation: disabled ? false : (option.animation ?? true),
  stateAnimation: {
    ...chartMotion.hover,
    ...option.stateAnimation,
    ...(disabled && { duration: 0 }),
  },
  axisPointer: { ...option.axisPointer, animation: disabled ? false : "auto" },
  ...(disabled &&
    option.tooltip &&
    !Array.isArray(option.tooltip) && {
      tooltip: { ...option.tooltip, transitionDuration: 0 },
    }),
  ...(option.singleAxis &&
    !Array.isArray(option.singleAxis) && {
      singleAxis: {
        ...option.singleAxis,
        axisPointer: {
          ...option.singleAxis.axisPointer,
          animation: disabled
            ? false
            : (option.singleAxis.axisPointer?.animation ?? "auto"),
        },
      },
    }),
})

// What ECharts reports for a hovered or clicked piece.
export type EventParams = {
  treeAncestors?: readonly { name: string }[]
  seriesName?: string
  name?: string
  dataIndex?: number
  dataType?: string
  value?: unknown
}

export const hoveredItem = (spec: ChartSpec, params: EventParams) => {
  const layout = chartLayout(spec)
  if (layout === "specialized") {
    const series = spec.series.find(({ id }) => id === params.seriesName)
    if (series?.family?.type === "treemap" && params.treeAncestors) {
      return params.treeAncestors[1]?.name ?? null
    }
    return series ? (familyPoint(series, params)?.id ?? null) : null
  }
  const id = layout === "cartesian" ? params.seriesName : params.name

  return visibleItems(spec).find((item) => item.id === id)?.id ?? null
}

const seriesById = (spec: ChartSpec, id: string | undefined) =>
  spec.series.find((series) => series.id === id)

export type TooltipItem = {
  id: string
  label: string
  value: number
  color: string
}

export type TooltipPayload = {
  title?: string
  items: readonly TooltipItem[]
}

const tooltipItem = (
  id: string,
  label: string,
  value: number,
  color: number
): TooltipItem => ({ id, label, value, color: chartColorVar(color) })

// The hovered names and values, read from the spec rather than from ECharts,
// so stacked and custom series report their own values.
export const tooltipPayload = (
  spec: ChartSpec,
  input: unknown,
  pointerTime?: number
): TooltipPayload => {
  const params = (Array.isArray(input) ? input : [input]) as EventParams[]
  const [first] = params
  const index = first?.dataIndex ?? 0
  if (chartLayout(spec) === "specialized") {
    return first ? familyTooltip(spec, first, pointerTime) : { items: [] }
  }

  switch (chartLayout(spec)) {
    case "pie": {
      const [series] = spec.series

      return {
        title: series?.label,
        items: series
          ? [
              tooltipItem(
                first?.name ?? "",
                first?.name ?? "",
                series.values[index] ?? 0,
                seriesColor(series, index)
              ),
            ]
          : [],
      }
    }

    case "radar": {
      const series = seriesById(spec, first?.name)

      return {
        title: series?.label,
        items: series
          ? chartNames(spec).map((name, point) =>
              tooltipItem(name, name, series.values[point] ?? 0, series.color)
            )
          : [],
      }
    }

    default:
      return {
        title: chartNames(spec)[index],
        items: params.flatMap(({ seriesName, dataIndex = 0 }) => {
          const series = seriesById(spec, seriesName)

          // Hidden stacked segments are still drawn, at zero size.
          return series && isShown(spec.hidden)(series.id)
            ? [
                tooltipItem(
                  series.id,
                  series.label,
                  series.values[dataIndex] ?? 0,
                  series.color
                ),
              ]
            : []
        }),
      }
  }
}

// The point a click landed on, and the series that drew it.
export type ClickedItem = {
  series: SeriesSpec
  id: string
  label: string
  name: string
  value: number
  index: number
  values?: readonly number[]
}

export const clickedItem = (
  spec: ChartSpec,
  params: EventParams,
  pointerTime?: number
): ClickedItem | undefined => {
  const { seriesName, name = "", dataIndex = 0 } = params
  const layout = chartLayout(spec)
  if (layout === "specialized") {
    const series = seriesById(spec, seriesName)
    const point = series ? familyPoint(series, params, pointerTime) : undefined
    return series && point && isShown(spec.hidden)(point.id)
      ? { series, ...point, label: series.label }
      : undefined
  }
  const series =
    layout === "pie"
      ? spec.series[0]
      : seriesById(spec, layout === "cartesian" ? seriesName : name)

  if (!series) {
    return undefined
  }

  if (layout === "pie") {
    return {
      series,
      id: name,
      label: name,
      name,
      value: series.values[dataIndex] ?? 0,
      index: dataIndex,
    }
  }

  return {
    series,
    id: series.id,
    label: series.label,
    name: layout === "cartesian" ? (series.names[dataIndex] ?? "") : "",
    value:
      layout === "cartesian"
        ? (series.values[dataIndex] ?? 0)
        : sum(series.values),
    index: layout === "cartesian" ? dataIndex : 0,
  }
}

// Changes when the chart becomes a different chart, such as another type,
// which replays the entry animation instead of morphing. A line's curve and
// steps count too; see lineSeriesId.
export const chartScene = (spec: ChartSpec) =>
  [
    chartLayout(spec),
    spec.orientation,
    ...spec.series.map(({ type, stack, smooth, step }) =>
      [
        type,
        stack ?? "",
        ...(type === "line" ? [smooth, step ?? ""] : []),
      ].join(":")
    ),
  ].join("|")

export const chartWarnings = (spec: ChartSpec): readonly string[] => {
  const layout = chartLayout(spec)
  const mixed =
    layout !== "cartesian" &&
    spec.series.some((series) => series.type !== spec.series[0]?.type)

  return [
    ...(mixed
      ? [
          `<Chart.Series>: a ${layout} chart can't be combined with other series types.`,
        ]
      : []),
    ...(layout === "pie" && spec.series.length > 1
      ? ["<Chart.Series>: a pie chart draws only its first series."]
      : []),
    ...(layout === "pie" && !isValidAngle(spec.series[0]?.angle)
      ? [
          "<Chart.Series>: angle must go forward from its start to its end, at most 360 degrees.",
        ]
      : []),
  ]
}

export type EmptyPlaceholderVariant =
  "bar" | "line" | "area" | "radar" | "pie" | FamilySeriesType

// The placeholder that looks like the chart: a cartesian chart follows its
// first series, and becomes an area if any line fills.
export const emptyPlaceholderVariant = (
  spec: ChartSpec
): EmptyPlaceholderVariant => {
  const layout = chartLayout(spec)

  if (layout === "specialized") {
    return spec.series[0]?.family?.type ?? "bar"
  }
  if (layout !== "cartesian") {
    return layout
  }

  if (spec.series[0]?.type !== "line") {
    return "bar"
  }

  return hasArea(spec) ? "area" : "line"
}

export type EmptyPlaceholder = {
  variant: EmptyPlaceholderVariant
  width: number
  height: number
  // SVG paths in the plot's pixels: lines are stroked, everything else filled.
  paths: readonly string[]
}

// Fixed heights, so the placeholder bars read as bars without suggesting data.
const PLACEHOLDER_BARS = [0.45, 0.7, 0.55, 0.85, 0.6, 0.75]

// Soft waves in a 100 × 100 box, scaled to the plot.
const PLACEHOLDER_WAVES = [
  "M0 55 C20 55 25 25 45 28 S70 50 80 48 S95 22 100 15",
  "M0 72 C15 72 25 55 45 60 S70 68 80 66 S95 58 100 56",
  "M0 88 C20 88 30 78 50 82 S75 74 85 72 S95 76 100 74",
]
const PLACEHOLDER_LINES = [
  "M0 75 L33 55 L66 65 L100 20",
  "M0 90 L33 75 L66 45 L100 65",
]
const PLACEHOLDER_STEPS = [
  "M0 75 L25 75 L25 50 L50 50 L50 60 L75 60 L75 25 L100 25",
  "M0 90 L25 90 L25 70 L50 70 L50 40 L75 40 L75 55 L100 55",
]
const PLACEHOLDER_AREA =
  "M0 70 C20 70 25 40 45 40 S70 62 80 62 S95 40 100 30 L100 100 L0 100 Z"

const round = (value: number) => Math.round(value * 100) / 100

// Every path above uses absolute x,y pairs only, so numbers alternate between
// the axes.
const scalePath = (path: string, width: number, height: number) => {
  const scales = [width / 100, height / 100]
  let index = 0

  return path.replace(/\d+(\.\d+)?/g, (number) =>
    String(round(Number(number) * scales[index++ % 2]!))
  )
}

const placeholderBars = (
  spec: ChartSpec,
  width: number,
  height: number
): readonly string[] => {
  const count = chartNames(spec).length || PLACEHOLDER_BARS.length
  const vertical = spec.orientation === "vertical"
  const band = (vertical ? width : height) / count
  const thickness = band * BAR_WIDTH

  const maximum = spec.series.some(({ type, stack }) => type === "bar" && stack)
    ? 4
    : vertical
      ? 8
      : 5
  const radius = Math.min(maximum, Math.max(1, Math.floor(thickness / 4)))
  const tiles = Array.from({ length: count }, (_, index): PlaceholderTile => {
    const offset = index * band + (band - thickness) / 2
    const fraction = PLACEHOLDER_BARS[index % PLACEHOLDER_BARS.length]!
    return vertical
      ? [offset / width, 1 - fraction, thickness / width, fraction]
      : [0, offset / height, fraction, thickness / height]
  })
  return placeholderTiles(tiles, width, height, radius)
}

const circlePath = (x: number, y: number, r: number) =>
  `M${round(x - r)} ${round(y)} A${round(r)} ${round(r)} 0 1 0 ${round(x + r)} ${round(y)} A${round(r)} ${round(r)} 0 1 0 ${round(x - r)} ${round(y)} Z`

// A ring's outline: a full ring as two circles, filled even-odd so its hole
// stays empty, a pie's wedge, or a sweep with its corners rounded. Each
// corner turns from the ring's flat end onto its edge.
export const ringPath = ({ cx, cy, r, r0, start, span }: Ring, corner = 0) => {
  if (span >= 360) {
    const ring = circlePath(round(cx), round(cy), round(r))
    return r0 > 0
      ? `${ring} ${circlePath(round(cx), round(cy), round(r0))}`
      : ring
  }
  const end = start + span
  const at = (radius: number, angle: number) => {
    const [x, y] = onCircle(radius, angle)
    return `${round(cx + x)} ${round(cy + y)}`
  }
  const large = (sweep: number) => (sweep > 180 ? 1 : 0)
  if (r0 <= 0) {
    return `M${round(cx)} ${round(cy)} L${at(r, start)} A${round(r)} ${round(r)} 0 ${large(span)} 1 ${at(r, end)} Z`
  }
  const c = Math.max(0, Math.min(corner, (r - r0) / 2))
  // A corner's circle touches the flat end and the edge: how far along the
  // edge it turns, as an angle, and how far out along the end.
  const turn = (radius: number) =>
    c > 0 ? (Math.asin(c / radius) * 180) / Math.PI : 0
  const outerTurn = turn(r - c)
  const innerTurn = turn(r0 + c)
  const outerReach = Math.sqrt((r - c) ** 2 - c ** 2)
  const innerReach = Math.sqrt((r0 + c) ** 2 - c ** 2)
  const cornerTo = (point: string) =>
    c > 0 ? [`A${round(c)} ${round(c)} 0 0 1 ${point}`] : []

  return [
    `M${at(outerReach, start)}`,
    ...cornerTo(at(r, start + outerTurn)),
    `A${round(r)} ${round(r)} 0 ${large(span - 2 * outerTurn)} 1 ${at(r, end - outerTurn)}`,
    ...cornerTo(at(outerReach, end)),
    `L${at(innerReach, end)}`,
    ...cornerTo(at(r0, end - innerTurn)),
    `A${round(r0)} ${round(r0)} 0 ${large(span - 2 * innerTurn)} 0 ${at(r0, start + innerTurn)}`,
    ...cornerTo(at(innerReach, start)),
    "Z",
  ].join(" ")
}

// Match the rounded ends of a partial pie ring.
const placeholderRing = (spec: ChartSpec, width: number, height: number) => [
  ringPath(pieRing(spec, { width, height }), RING_CORNER),
]

const placeholderWeb = (spec: ChartSpec, width: number, height: number) => {
  const sides = Math.max(3, chartNames(spec).length)
  const radius = (radarRadius(spec) * Math.min(width, height)) / 2
  const corners = Array.from({ length: sides }, (_, index) => {
    const angle = (index / sides) * 2 * Math.PI

    return `${round(width / 2 + radius * Math.sin(angle))} ${round(height / 2 - radius * Math.cos(angle))}`
  })

  return [`M${corners.join(" L")} Z`]
}

type PlaceholderPoint = readonly [x: number, y: number]
type PlaceholderTile = readonly [
  x: number,
  y: number,
  width: number,
  height: number,
]

const placeholderPolygon = (
  points: readonly PlaceholderPoint[],
  width: number,
  height: number
) =>
  `M${points.map(([x, y]) => `${round(x * width)} ${round(y * height)}`).join(" L")} Z`

const placeholderTiles = (
  tiles: readonly PlaceholderTile[],
  width: number,
  height: number,
  corner = 0,
  gap = 0
) =>
  tiles.map(([x, y, w, h]) => {
    const left = x * width + gap / 2
    const top = y * height + gap / 2
    const right = Math.max(left, (x + w) * width - gap / 2)
    const bottom = Math.max(top, (y + h) * height - gap / 2)
    const r = Math.min(corner, (right - left) / 2, (bottom - top) / 2)
    if (r === 0) {
      return `M${round(left)} ${round(top)} H${round(right)} V${round(bottom)} H${round(left)} Z`
    }
    return `M${round(left + r)} ${round(top)} H${round(right - r)} Q${round(right)} ${round(top)} ${round(right)} ${round(top + r)} V${round(bottom - r)} Q${round(right)} ${round(bottom)} ${round(right - r)} ${round(bottom)} H${round(left + r)} Q${round(left)} ${round(bottom)} ${round(left)} ${round(bottom - r)} V${round(top + r)} Q${round(left)} ${round(top)} ${round(left + r)} ${round(top)} Z`
  })

const placeholderStroke = (
  points: readonly PlaceholderPoint[],
  width: number,
  height: number,
  thickness = 3
) =>
  points.slice(1).map(([x2, y2], index) => {
    const [x1, y1] = points[index]!
    const dx = (x2 - x1) * width
    const dy = (y2 - y1) * height
    const length = Math.hypot(dx, dy)
    const ox = ((-dy / length) * thickness) / 2
    const oy = ((dx / length) * thickness) / 2
    return `M${round(x1 * width + ox)} ${round(y1 * height + oy)} L${round(x2 * width + ox)} ${round(y2 * height + oy)} L${round(x2 * width - ox)} ${round(y2 * height - oy)} L${round(x1 * width - ox)} ${round(y1 * height - oy)} Z`
  })

const PLACEHOLDER_DOTS: readonly PlaceholderPoint[] = [
  [0.15, 0.7],
  [0.3, 0.48],
  [0.42, 0.62],
  [0.58, 0.28],
  [0.72, 0.42],
  [0.86, 0.18],
]

const placeholderScatter = (_spec: ChartSpec, width: number, height: number) =>
  PLACEHOLDER_DOTS.map(([x, y], index) =>
    circlePath(
      x * width,
      y * height,
      Math.min(width, height) * (0.025 + (index % 3) * 0.008)
    )
  )

const placeholderArrow = (
  from: PlaceholderPoint,
  to: PlaceholderPoint,
  width: number,
  height: number
) => {
  const x = from[0] * width
  const y = from[1] * height
  const tx = to[0] * width
  const ty = to[1] * height
  const length = Math.hypot(tx - x, ty - y)
  const ux = (tx - x) / length
  const uy = (ty - y) / length
  const shaft = Math.min(2, length * 0.04)
  const head = Math.min(6, length * 0.12)
  const reach = Math.min(14, length * 0.2)
  const bx = tx - ux * reach
  const by = ty - uy * reach
  return `M${[
    [x - uy * shaft, y + ux * shaft],
    [bx - uy * shaft, by + ux * shaft],
    [bx - uy * head, by + ux * head],
    [tx, ty],
    [bx + uy * head, by - ux * head],
    [bx + uy * shaft, by - ux * shaft],
    [x + uy * shaft, y - ux * shaft],
  ]
    .map(([px, py]) => `${round(px!)} ${round(py!)}`)
    .join(" L")} Z`
}

const placeholderGraph = (_spec: ChartSpec, width: number, height: number) => {
  const nodes: readonly PlaceholderPoint[] = [
    [0.2, 0.25],
    [0.5, 0.48],
    [0.8, 0.18],
    [0.72, 0.78],
    [0.22, 0.8],
  ]
  return [
    ...nodes
      .filter((_, index) => index !== 1)
      .flatMap((point) => placeholderStroke([point, nodes[1]!], width, height)),
    ...nodes.map(([x, y]) =>
      circlePath(x * width, y * height, Math.min(width, height) * 0.06)
    ),
  ]
}

const PLACEHOLDER_PATHS: Record<
  EmptyPlaceholderVariant,
  (spec: ChartSpec, width: number, height: number) => readonly string[]
> = {
  bar: placeholderBars,
  line: (spec, width, height) => {
    const series = spec.series[0]
    const paths = series?.step
      ? PLACEHOLDER_STEPS
      : series?.smooth
        ? PLACEHOLDER_WAVES
        : PLACEHOLDER_LINES
    return paths.map((path) => scalePath(path, width, height))
  },
  area: (_, width, height) => [scalePath(PLACEHOLDER_AREA, width, height)],
  radar: placeholderWeb,
  pie: placeholderRing,
  scatter: placeholderScatter,
  effectScatter: placeholderScatter,
  boxplot: (_, width, height) =>
    [0.2, 0.5, 0.8].flatMap((x, index) => {
      const offset = (index % 2) * 0.12
      return [
        ...placeholderStroke(
          [
            [x, 0.12 + offset],
            [x, 0.82],
          ],
          width,
          height
        ),
        ...placeholderStroke(
          [
            [x - 0.05, 0.12 + offset],
            [x + 0.05, 0.12 + offset],
          ],
          width,
          height
        ),
        ...placeholderStroke(
          [
            [x - 0.05, 0.82],
            [x + 0.05, 0.82],
          ],
          width,
          height
        ),
        ...placeholderTiles(
          [[x - 0.075, 0.28 + offset, 0.15, 0.26]],
          width,
          height
        ),
      ]
    }),
  candlestick: (_, width, height) =>
    [0.15, 0.38, 0.62, 0.85].flatMap((x, index) => {
      const top = 0.1 + (index % 3) * 0.14
      return [
        ...placeholderStroke(
          [
            [x, top],
            [x, top + 0.55],
          ],
          width,
          height
        ),
        ...placeholderTiles(
          [[x - 0.06, top + 0.12, 0.12, 0.25 + (index % 2) * 0.1]],
          width,
          height
        ),
      ]
    }),
  heatmap: (_, width, height) =>
    placeholderTiles(
      Array.from(
        { length: 12 },
        (_, index) =>
          [(index % 4) / 4, Math.floor(index / 4) / 3, 1 / 4, 1 / 3] as const
      ),
      width,
      height,
      4,
      SEGMENT_GAP
    ),
  tree: (_, width, height) => [
    ...placeholderStroke(
      [
        [0.15, 0.5],
        [0.5, 0.25],
        [0.85, 0.12],
      ],
      width,
      height
    ),
    ...placeholderStroke(
      [
        [0.5, 0.25],
        [0.85, 0.38],
      ],
      width,
      height
    ),
    ...placeholderStroke(
      [
        [0.15, 0.5],
        [0.5, 0.75],
        [0.85, 0.62],
      ],
      width,
      height
    ),
    ...placeholderStroke(
      [
        [0.5, 0.75],
        [0.85, 0.88],
      ],
      width,
      height
    ),
    ...[
      [0.15, 0.5],
      [0.5, 0.25],
      [0.5, 0.75],
      [0.85, 0.12],
      [0.85, 0.38],
      [0.85, 0.62],
      [0.85, 0.88],
    ].map(([x, y]) =>
      circlePath(x! * width, y! * height, Math.min(width, height) * 0.035)
    ),
  ],
  treemap: (_, width, height) =>
    placeholderTiles(
      [
        [0, 0, 0.58, 0.6],
        [0, 0.6, 0.29, 0.4],
        [0.29, 0.6, 0.29, 0.4],
        [0.58, 0, 0.42, 0.37],
        [0.58, 0.37, 0.42, 0.31],
        [0.58, 0.68, 0.42, 0.32],
      ],
      width,
      height,
      4,
      SEGMENT_GAP
    ),
  sunburst: (_, width, height) => [
    circlePath(width / 2, height / 2, Math.min(width, height) * 0.45),
  ],
  graph: placeholderGraph,
  sankey: (_, width, height) => [
    ...[
      "M8 12 C38 12 35 30 48 30 L48 48 C35 48 38 40 8 40 Z",
      "M8 62 C32 62 35 48 48 48 L48 70 C35 70 32 86 8 86 Z",
      "M52 30 C75 30 70 12 92 12 L92 32 C70 32 75 48 52 48 Z",
      "M52 48 C75 48 70 65 92 65 L92 85 C70 85 75 70 52 70 Z",
    ].map((path) => scalePath(path, width, height)),
    ...placeholderTiles(
      [
        [0.02, 0.12, 0.06, 0.28],
        [0.02, 0.62, 0.06, 0.24],
        [0.48, 0.3, 0.04, 0.4],
        [0.92, 0.12, 0.06, 0.2],
        [0.92, 0.65, 0.06, 0.2],
      ],
      width,
      height
    ),
  ],
  chord: (_, width, height) => [
    circlePath(width / 2, height / 2, Math.min(width, height) * 0.45),
  ],
  funnel: (_, width, height) => [
    placeholderPolygon(
      [
        [0.05, 0.05],
        [0.95, 0.05],
        [0.5, 0.95],
      ],
      width,
      height
    ),
  ],
  pile: (_, width, height) => [
    placeholderPolygon(
      [
        [0.5, 0.05],
        [0.95, 0.95],
        [0.05, 0.95],
      ],
      width,
      height
    ),
  ],
  pictorialBar: (_, width, height) =>
    placeholderTiles(
      [3, 5, 4].flatMap((count, index) =>
        Array.from(
          { length: count },
          (_, segment) =>
            [
              index / 3 + 0.1,
              1 - (segment + 1) * 0.14,
              0.13,
              Math.max(0, 0.14 - SEGMENT_GAP / height),
            ] as const
        )
      ),
      width,
      height,
      3
    ),
  gauge: (spec, width, height) => {
    const input = spec.series.find(
      ({ family }) => family?.type === "gauge"
    )?.family
    const ring = gaugeRing(input?.type === "gauge" ? input : {}, {
      width,
      height,
    })
    return [ringPath(ring, RING_CORNER)]
  },
  map: (_, width, height) => [
    placeholderPolygon(
      [
        [0.12, 0.12],
        [0.48, 0.08],
        [0.83, 0.2],
        [0.92, 0.46],
        [0.76, 0.84],
        [0.49, 0.88],
        [0.19, 0.8],
        [0.08, 0.48],
      ],
      width,
      height
    ),
  ],
  lines: (_, width, height) => [
    placeholderArrow([0.1, 0.75], [0.85, 0.2], width, height),
    placeholderArrow([0.2, 0.2], [0.9, 0.7], width, height),
  ],
  parallel: (_, width, height) =>
    ["M0 75 L33 25 L66 60 L100 30", "M0 30 L33 65 L66 20 L100 70"].map((path) =>
      scalePath(path, width, height)
    ),
  themeRiver: (_, width, height) => {
    const middle = height / 2
    const gap = Math.min(SEGMENT_GAP / 2, height * 0.01)
    return [
      `M0 ${round(height * 0.44)} C${round(width * 0.25)} ${round(height * 0.44)} ${round(width * 0.25)} ${round(height * 0.2)} ${round(width * 0.5)} ${round(height * 0.2)} C${round(width * 0.75)} ${round(height * 0.2)} ${round(width * 0.75)} ${round(height * 0.4)} ${width} ${round(height * 0.4)} L${width} ${round(middle - gap)} L0 ${round(middle - gap)} Z`,
      `M0 ${round(middle + gap)} L${width} ${round(middle + gap)} L${width} ${round(height * 0.56)} C${round(width * 0.75)} ${round(height * 0.56)} ${round(width * 0.75)} ${round(height * 0.8)} ${round(width * 0.5)} ${round(height * 0.8)} C${round(width * 0.25)} ${round(height * 0.8)} ${round(width * 0.25)} ${round(height * 0.6)} 0 ${round(height * 0.6)} Z`,
    ]
  },
  custom: (_, width, height) =>
    placeholderTiles(
      [
        [0.05, 0.3, 0.7, 0.18],
        [0.25, 0.6, 0.7, 0.18],
      ],
      width,
      height,
      8
    ),
}

// The shape behind an empty chart's message, drawn over the plot. Bar and
// line charts draw it inside their bleed, where their series are drawn.
export const emptyPlaceholder = (
  spec: ChartSpec,
  size: ChartSize,
  variant = emptyPlaceholderVariant(spec)
): EmptyPlaceholder => {
  const bleed = chartLayout(spec) === "cartesian" ? 2 * PLOT_BLEED : 0
  const width = Math.max(0, size.width - bleed)
  const height = Math.max(0, size.height - bleed)
  const paths =
    width === 0 || height === 0
      ? []
      : PLACEHOLDER_PATHS[variant](spec, width, height)

  return { variant, width, height, paths }
}
