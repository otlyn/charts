import type { EChartsOption } from "echarts"
import type { registerMap } from "echarts/core"
import { color } from "echarts/core"
import { chartMotion, updateAnimation } from "./chart-motion.js"
import {
  chartColorVar,
  cursorLineStyle,
  fitRing,
  isShown,
  isValidAngle,
  isAllHidden,
  paletteColor,
  PLOT_BLEED,
  radiusForThickness,
  radiusFractions,
  SEGMENT_GAP,
  segmentGap,
  seriesColor,
  sweepOf,
  type ChartColor,
  type ChartItem,
  type ChartSpec,
  type ChartSize,
  type ChartTheme,
  type EventParams,
  type Ring,
  type SeriesAngle,
  type SeriesRadius,
  type SeriesSpec,
  type TooltipPayload,
  type TooltipRenderer,
} from "./chart-options.js"
import { sum } from "./chart-math.js"

export type ChartDatum = { name: string; value: number }
export type ChartPoint = {
  name: string
  value: readonly [x: number, y: number]
}
export type ChartNode = {
  name: string
  value?: number
  children?: readonly ChartNode[]
}
export type ChartLink = { source: string; target: string; value: number }
export type ChartRoute = ChartDatum & {
  coords: readonly (readonly [x: number, y: number])[]
}
export type ChartMap = {
  name: string
  geoJSON: Parameters<typeof registerMap>[1]
}

type FamilyInput =
  | { type: "scatter" | "effectScatter"; data: readonly ChartPoint[] }
  | {
      type: "boxplot"
      data: readonly {
        name: string
        value: readonly [
          min: number,
          q1: number,
          median: number,
          q3: number,
          max: number,
        ]
      }[]
    }
  | {
      type: "candlestick"
      data: readonly {
        name: string
        value: readonly [open: number, close: number, low: number, high: number]
      }[]
    }
  | {
      type: "heatmap"
      data: readonly {
        name: string
        value: readonly [x: number, y: number, value: number]
      }[]
      xLabels: readonly string[]
      yLabels: readonly string[]
    }
  | { type: "tree" | "treemap" | "sunburst"; data: readonly ChartNode[] }
  | {
      type: "graph" | "sankey" | "chord"
      data: readonly ChartNode[]
      links: readonly ChartLink[]
    }
  | { type: "funnel" | "pictorialBar"; data: readonly ChartDatum[] }
  | {
      /** A funnel drawn bottom-up: widest stage at the bottom, narrowest on top. */
      type: "pile"
      data: readonly ChartDatum[]
    }
  | {
      type: "gauge"
      data: readonly ChartDatum[]
      min?: number
      max?: number
      /**
       * The track's outer edge, or `[inner, outer]`, as shares of half the
       * plot's shorter side. With only an outer edge, the track is 12px wide.
       * @default "85%"
       */
      radius?: SeriesRadius
      /**
       * Where the track starts and ends, in degrees clockwise from 12
       * o'clock; `[0, 360]` closes it into a full ring. The track is centered
       * on what it draws.
       * @default [-120, 120]
       */
      angle?: SeriesAngle
    }
  | { type: "map"; data: readonly ChartDatum[]; map: ChartMap }
  | { type: "lines"; data: readonly ChartRoute[] }
  | {
      type: "parallel"
      data: readonly { name: string; value: readonly number[] }[]
      dimensions: readonly string[]
    }
  | {
      type: "themeRiver"
      data: readonly (ChartDatum & {
        /** Unix timestamp in milliseconds, displayed on a UTC time axis. */
        time: number
      })[]
    }
  | {
      /** Horizontal intervals drawn with ECharts' custom renderer. */
      type: "custom"
      data: readonly {
        name: string
        value: readonly [start: number, end: number]
      }[]
    }

export type FamilySeriesInput = FamilyInput & {
  /** Stable series id, independent of its translated label. */
  id: string
  label: string
  color?: ChartColor
  clickable?: boolean
}

export type FamilySeriesType = FamilySeriesInput["type"]

export const nodeValue = (node: ChartNode): number =>
  node.value ?? sum((node.children ?? []).map(nodeValue))

export const flattenNodes = (
  nodes: readonly ChartNode[]
): readonly ChartNode[] =>
  nodes.flatMap((node) => [node, ...flattenNodes(node.children ?? [])])

export const familyUsesSeriesLegend = (input: FamilySeriesInput) =>
  input.type === "scatter" ||
  input.type === "effectScatter" ||
  input.type === "parallel" ||
  input.type === "candlestick"

const legendNodes = (input: { type: string; data: readonly ChartNode[] }) =>
  input.type === "tree" && input.data.length === 1
    ? (input.data[0]?.children ?? input.data)
    : input.data

// ECharts numbers a hierarchy's drawn nodes depth-first after a virtual root
// at index 0; hidden branches aren't drawn, so they take no number.
export const hierarchyDataIndex = (
  data: readonly ChartNode[],
  spec: ChartSpec,
  name: string
) => {
  const drawn = (nodes: readonly ChartNode[]): readonly ChartNode[] =>
    nodes
      .filter((node) => shown(spec, node.name))
      .flatMap((node) => [node, ...drawn(node.children ?? [])])
  const index = drawn(data).findIndex((node) => node.name === name)
  return index === -1 ? -1 : index + 1
}

// A funnel's stages from widest to narrowest, as ECharts' descending sort
// orders them, keeping the order of equal values; index is the input index.
export const funnelStages = (data: readonly ChartDatum[]) =>
  data
    .map(({ name, value }, index) => ({ name, value: Number(value), index }))
    .sort((a, b) => b.value - a.value)

// The stages in the order the drawn series lists them. A pile lists them
// narrowest first: ECharts sorts them ascending, stably, then lays them out
// from the bottom in reverse, so a hidden stage, which shares the width of
// the next narrower one, still sits just below it.
export const funnelDataOrder = (input: {
  type: string
  data: readonly ChartDatum[]
}) =>
  input.type === "pile"
    ? [...funnelStages(input.data)].reverse()
    : funnelStages(input.data)

export const familyEntries = (
  input: FamilySeriesInput
): readonly ChartDatum[] => {
  switch (input.type) {
    case "tree":
    case "treemap":
    case "sunburst":
      return flattenNodes(input.data).map((node) => ({
        name: node.name,
        value: nodeValue(node),
      }))
    case "graph":
    case "sankey":
    case "chord":
      return input.data.map((node) => ({
        name: node.name,
        value:
          node.value ??
          Math.max(
            sum(
              input.links
                .filter(({ source }) => source === node.name)
                .map(({ value }) => value)
            ),
            sum(
              input.links
                .filter(({ target }) => target === node.name)
                .map(({ value }) => value)
            )
          ),
      }))
    case "boxplot":
      return input.data.map(({ name, value }) => ({ name, value: value[2] }))
    case "candlestick":
      return input.data.map(({ name, value }) => ({ name, value: value[1] }))
    case "scatter":
    case "effectScatter":
      return input.data.map(({ name, value }) => ({ name, value: value[1] }))
    case "heatmap":
      return input.data.map(({ name, value }) => ({ name, value: value[2] }))
    case "parallel":
      return input.data.map(({ name, value }) => ({ name, value: sum(value) }))
    case "custom":
      return input.data.map(({ name, value }) => ({
        name,
        value: value[1] - value[0],
      }))
    default:
      return input.data.map(({ name, value }) => ({ name, value }))
  }
}

export const familyItems = (series: SeriesSpec): readonly ChartItem[] => {
  const input = series.family
  if (!input) {
    return []
  }
  if (familyUsesSeriesLegend(input)) {
    return [
      {
        id: series.id,
        label: series.label,
        color: series.color,
        value: sum(series.values),
      },
    ]
  }
  if (input.type === "heatmap") {
    return input.yLabels.map((name, row) => ({
      id: name,
      label: name,
      color: seriesColor(series, row),
      value: sum(
        input.data
          .filter(({ value }) => value[1] === row)
          .map(({ value }) => value[2])
      ),
    }))
  }
  const entries =
    input.type === "tree" ||
    input.type === "treemap" ||
    input.type === "sunburst"
      ? legendNodes(input).map((node) => ({
          name: node.name,
          value: nodeValue(node),
        }))
      : familyEntries(input)
  const names = [...new Set(entries.map(({ name }) => name))]

  return names.map((name, index) => ({
    id: name,
    label: name,
    color: seriesColor(series, index),
    value: sum(
      entries.filter((entry) => entry.name === name).map(({ value }) => value)
    ),
  }))
}

const shown = (spec: ChartSpec, id: string) => isShown(spec.hidden)(id)

const percent = (fraction: number) => `${fraction * 100}%`

// Where a funnel sits in its plot: inset by a share of the width on each
// side, and by pixels at its top and bottom.
export const FUNNEL_INSET = { side: 0.1, end: 12 }

// A funnel's stages from widest to narrowest, as drawn. Hidden stages stay,
// collapsed to no height, so hiding and showing a stage are updates ECharts
// animates, as with bars. A hidden stage is drawn with the value of the next
// shown one, which keeps the outline continuous. Height is the stage's share
// of the funnel's height.
export const funnelLayout = (data: readonly ChartDatum[], spec: ChartSpec) => {
  const stages = funnelStages(data)
  const visible = stages.filter(({ name }) => shown(spec, name))

  return stages.map((stage, position) => ({
    ...stage,
    shown: shown(spec, stage.name),
    drawn:
      stages.slice(position).find(({ name }) => shown(spec, name))?.value ?? 0,
    height: shown(spec, stage.name) ? 1 / Math.max(1, visible.length) : 0,
  }))
}

// Where a streamgraph's time axis sits in its plot, in pixels; the bottom
// leaves room for the axis labels.
export const STREAMGRAPH_INSET = { left: 16, right: 16, top: 16, bottom: 32 }

// ECharts draws each 1px gridline on the pixel after its position, so the first
// lies over the bands' first pixel and the last just past their end. Widened
// by this factor from their start, the bands reach over the last gridline too.
export const streamgraphStretch = (width: number) => {
  const span = width - STREAMGRAPH_INSET.left - STREAMGRAPH_INSET.right
  return span > 0 ? (span + 1) / span : 1
}

export const streamgraphTimes = (
  data: readonly (ChartDatum & { time: number })[],
  spec: ChartSpec
) =>
  [
    ...new Set(
      data.filter(({ name }) => shown(spec, name)).map(({ time }) => time)
    ),
  ].sort((a, b) => a - b)

export type StreamgraphCursorPoint = {
  name: string
  time: number
  x: number
  y0: number
  height: number
}

// ECharts' half-pixel alignment of a 1px line, such as an axis pointer, so its
// stroke covers one whole pixel.
export const crispLinePosition = (position: number) => {
  const doubled = Math.round(position * 2)
  return (doubled + (doubled % 2 === 0 ? 1 : 0)) / 2
}

export const streamgraphCursorDots = (
  items: readonly ChartItem[],
  points: readonly StreamgraphCursorPoint[],
  time: number
) =>
  items.flatMap(({ id, color }) => {
    const point = points.find(
      (point) => point.name === id && point.time === time && point.height > 0
    )
    if (!point) {
      return []
    }
    return [
      {
        id,
        color,
        x: crispLinePosition(point.x),
        y: point.y0 + point.height / 2,
      },
    ]
  })

const visibleData = (series: SeriesSpec, spec: ChartSpec) =>
  series.family && familyUsesSeriesLegend(series.family)
    ? shown(spec, series.id)
    : true

export const familyPoint = (
  series: SeriesSpec,
  params: EventParams,
  pointerTime?: number
) => {
  const input = series.family
  if (!input) {
    return undefined
  }
  const entries = familyEntries(input)
  const indexed = entries[params.dataIndex ?? 0]
  const rawValue = params.value
  const nearest =
    input.type === "themeRiver" && pointerTime !== undefined
      ? input.data
          .filter(({ name }) => name === params.name)
          .sort(
            (a, b) =>
              Math.abs(a.time - pointerTime) - Math.abs(b.time - pointerTime) ||
              a.time - b.time
          )[0]
      : undefined
  const riverPoint =
    nearest && input.type === "themeRiver"
      ? input.data.indexOf(nearest)
      : input.type === "themeRiver" && Array.isArray(rawValue)
        ? input.data.findIndex(
            ({ name, time }) =>
              name === params.name && String(time) === String(rawValue[0])
          )
        : -1
  const entry =
    riverPoint >= 0
      ? entries[riverPoint]
      : !params.name || indexed?.name === params.name
        ? indexed
        : entries.find(({ name }) => name === params.name)
  if (!entry) {
    return undefined
  }
  const index = entries.indexOf(entry)
  const datum = input.data.find(({ name }) => name === entry.name)
  const id = familyUsesSeriesLegend(input)
    ? series.id
    : input.type === "heatmap" && datum && Array.isArray(datum.value)
      ? (input.yLabels[datum.value[1]!] ?? entry.name)
      : entry.name

  return {
    ...entry,
    id,
    index,
    ...(Array.isArray(datum?.value) ? { values: [...datum.value] } : {}),
  }
}

export const familyTooltip = (
  spec: ChartSpec,
  params: EventParams,
  pointerTime?: number
): TooltipPayload => {
  const series = spec.series.find(({ id }) => id === params.seriesName)
  const input = series?.family
  if (!series || !input) {
    return { items: [] }
  }
  if (input.type === "themeRiver") {
    const items = familyItems(series).filter(({ id }) => shown(spec, id))
    const rawTime = Array.isArray(params.value) ? params.value[0] : undefined
    const pointer =
      pointerTime ??
      rawTime ??
      input.data[familyPoint(series, params)?.index ?? -1]?.time
    const time =
      typeof pointer === "number"
        ? streamgraphTimes(input.data, spec).sort(
            (a, b) => Math.abs(a - pointer) - Math.abs(b - pointer) || a - b
          )[0]
        : undefined
    if (time === undefined) {
      return { items: [] }
    }
    return {
      title: new Date(time).toLocaleDateString(undefined, {
        month: "short",
        timeZone: "UTC",
      }),
      items: items.flatMap(({ id, label, color }) => {
        const point = input.data.find(
          (point) => point.name === id && point.time === time
        )
        return point
          ? [{ id, label, value: point.value, color: chartColorVar(color) }]
          : []
      }),
    }
  }
  if (params.dataType === "edge" && "links" in input) {
    const link =
      input.links.find(
        ({ source, target }) => params.name === `${source} > ${target}`
      ) ?? input.links[params.dataIndex ?? 0]
    return {
      title: link ? `${link.source} - ${link.target}` : series.label,
      items: link
        ? [
            {
              id: series.id,
              label: "Flow",
              value: link.value,
              color: chartColorVar(series.color),
            },
          ]
        : [],
    }
  }
  const point = familyPoint(series, params, pointerTime)
  if (!point || !shown(spec, point.id)) {
    return { items: [] }
  }
  const item = familyItems(series).find(({ id }) => id === point.id)
  const color = chartColorVar(item?.color ?? series.color)
  const tuple = input.data.find(({ name }) => name === point.name)?.value
  const labels =
    input.type === "boxplot"
      ? ["Minimum", "Q1", "Median", "Q3", "Maximum"]
      : input.type === "candlestick"
        ? ["Open", "Close", "Low", "High"]
        : input.type === "scatter" || input.type === "effectScatter"
          ? ["X", "Y"]
          : input.type === "custom"
            ? ["Start", "End"]
            : input.type === "parallel"
              ? input.dimensions
              : null
  return {
    title: point.name,
    items:
      labels && Array.isArray(tuple)
        ? labels.map((label, index) => ({
            id: `${series.id}:${index}`,
            label,
            value: tuple[index]!,
            color,
          }))
        : [{ id: point.id, label: series.label, value: point.value, color }],
  }
}

export const validateFamilyInput = (input: FamilySeriesInput) => {
  const fail = (message: string): never => {
    throw new Error(
      `Otlyn Charts: Chart.Series (input.id="${input.id}"): ${message}`
    )
  }
  if (!input.id || !input.label) {
    fail("id and label must be nonempty.")
  }
  const entries = familyEntries(input)
  if (entries.some(({ name, value }) => !name || !Number.isFinite(value))) {
    fail("every datum needs a name and a finite value.")
  }
  if (
    input.data.some(
      (datum) =>
        Array.isArray(datum.value) && !datum.value.every(Number.isFinite)
    )
  ) {
    fail("coordinates and dimensions must be finite numbers.")
  }
  if (
    input.type === "heatmap" &&
    input.data.some(
      ({ value: [x, y] }) =>
        !Number.isInteger(x) ||
        !Number.isInteger(y) ||
        x < 0 ||
        y < 0 ||
        x >= input.xLabels.length ||
        y >= input.yLabels.length
    )
  ) {
    fail("heatmap coordinates must index the supplied axis labels.")
  }
  if (
    input.type === "lines" &&
    input.data.some(
      ({ coords }) =>
        coords.length < 2 ||
        coords.some(
          (point) => point.length !== 2 || !point.every(Number.isFinite)
        )
    )
  ) {
    fail("each route needs at least two finite x/y coordinates.")
  }
  if (
    input.type === "custom" &&
    input.data.some(({ value: [start, end] }) => end < start)
  ) {
    fail("interval end must not be smaller than start.")
  }
  if (
    input.type === "themeRiver" &&
    input.data.some(({ time }) => !Number.isFinite(time))
  ) {
    fail("streamgraph times must be finite Unix timestamps in milliseconds.")
  }
  if (
    input.type === "parallel" &&
    (input.dimensions.length < 2 ||
      input.data.some(({ value }) => value.length !== input.dimensions.length))
  ) {
    fail("parallel data must match at least two named dimensions.")
  }
  if (
    input.type === "boxplot" &&
    input.data.some(({ value }) =>
      value.some((entry, index) => index > 0 && entry < value[index - 1]!)
    )
  ) {
    fail("boxplot values must be ordered min, Q1, median, Q3, max.")
  }
  if (
    input.type === "candlestick" &&
    input.data.some(
      ({ value: [open, close, low, high] }) =>
        low > Math.min(open, close) || high < Math.max(open, close)
    )
  ) {
    fail("candlestick low/high must contain open and close.")
  }
  if (input.type === "gauge" && (input.max ?? 100) <= (input.min ?? 0)) {
    fail("gauge max must be greater than min.")
  }
  if (input.type === "gauge" && !isValidAngle(input.angle)) {
    fail(
      "gauge angle must go forward from its start to its end, at most 360 degrees."
    )
  }
  if (input.type === "gauge" && input.radius !== undefined) {
    const [inner, outer] = radiusFractions(input.radius)
    if (
      !(outer > 0) ||
      (typeof input.radius !== "string" && !(inner < outer))
    ) {
      fail("gauge radius must have its inner edge inside its outer edge.")
    }
  }
  if ("links" in input) {
    const names = input.data.map(({ name }) => name)
    if (
      new Set(names).size !== names.length ||
      input.links.some(
        ({ source, target, value }) =>
          !names.includes(source) ||
          !names.includes(target) ||
          !Number.isFinite(value) ||
          value < 0
      )
    ) {
      fail(
        "links must reference unique existing nodes and have finite nonnegative values."
      )
    }
    if (input.type === "sankey") {
      const visited = new Set<string>()
      const ancestors = new Set<string>()
      const visit = (name: string): void => {
        if (ancestors.has(name)) {
          fail("sankey links must not contain cycles.")
        }
        if (visited.has(name)) {
          return
        }
        ancestors.add(name)
        input.links
          .filter(({ source }) => source === name)
          .forEach(({ target }) => visit(target))
        ancestors.delete(name)
        visited.add(name)
      }
      names.forEach(visit)
    }
  }
}

// How strong a sankey link or chord ribbon becomes while its group is
// emphasized; at rest it is 0.25.
export const FLOW_EMPHASIS_OPACITY = 0.5

export type FlowSeriesOption = {
  data?: readonly { name?: string }[]
  links?: readonly { source?: string; target?: string }[]
}

export type FlowGroup = {
  node: readonly number[]
  edge: readonly number[]
}

// The drawn nodes and links connected to a hovered sankey or chord node or
// link, by their ECharts data indexes: a node with its links and the nodes
// at their other ends, or a link with its two nodes. ECharts' adjacency focus
// spares the same group from fading.
export const flowGroup = (
  { data = [], links = [] }: FlowSeriesOption,
  dataType: "node" | "edge",
  dataIndex: number
): FlowGroup => {
  const name = data[dataIndex]?.name
  const edge =
    dataType === "edge"
      ? links[dataIndex]
        ? [dataIndex]
        : []
      : links.flatMap(({ source, target }, index) =>
          source === name || target === name ? [index] : []
        )
  const ends = new Set([
    ...(dataType === "node" && name !== undefined ? [name] : []),
    ...edge.flatMap((index) => [links[index]?.source, links[index]?.target]),
  ])
  return {
    node: data.flatMap((node, index) => (ends.has(node.name) ? [index] : [])),
    edge,
  }
}

export const isCartesianFamily = (input?: FamilySeriesInput) =>
  input !== undefined &&
  [
    "scatter",
    "effectScatter",
    "boxplot",
    "candlestick",
    "heatmap",
    "pictorialBar",
    "lines",
    "custom",
  ].includes(input.type)

const axisStyle = (theme: ChartTheme, spec: ChartSpec) => ({
  axisLine: { show: false },
  axisTick: { show: false },
  axisLabel: {
    show: false,
    color: theme.mutedForeground,
    fontSize: 12,
    hideOverlap: true,
  },
  splitLine: {
    show:
      spec.grid &&
      !isAllHidden(spec) &&
      spec.series[0]?.family?.type !== "lines",
    lineStyle: { color: theme.grid, type: "dashed" as const },
  },
})

const cartesian = (theme: ChartTheme, spec: ChartSpec): EChartsOption => ({
  grid: {
    left: PLOT_BLEED,
    right: PLOT_BLEED,
    top: PLOT_BLEED,
    bottom: PLOT_BLEED,
    outerBoundsMode: "none",
  },
  xAxis: { ...axisStyle(theme, spec), type: "value" },
  yAxis: { ...axisStyle(theme, spec), type: "value" },
})

const categoryAxis = (
  theme: ChartTheme,
  spec: ChartSpec,
  names: readonly string[]
) => ({
  ...axisStyle(theme, spec),
  type: "category" as const,
  data: [...names],
  splitLine: { show: false },
})

// A graph link's or route's line, and its arrowhead in pixels: as slim as
// ECharts' 'arrow' at size 8, which spans 10.7.
const LINK_WIDTH = 2
const ARROW_HEAD = { width: 8.8, length: 8 }
// Graph nodes, and how far short of them their links stop.
const NODE_SIZE = 28
const NODE_GAP = 2

// Links and routes are opaque, so a faded one keeps a twentieth of its color
// over the card as one shape: ECharts would lower its line's and arrowhead's
// opacity apart, showing the line through the head.
const linkBlur = (fill: string, theme: ChartTheme) => ({
  lineStyle: { color: color.lerp(0.95, [fill, theme.card]), opacity: 1 },
})

const pathNumber = (value: number) => Number(value.toFixed(3))

// An arrowhead as ECharts draws a line's end symbol: centered on the line's
// end, pointing up until turned along it. Its tip is an arc as wide as the
// line, centered on that end, so a round-capped line ends hidden in the tip,
// which shows as far past the end as a round-capped tail does. Lone moves
// pad its box to a square centered on the end, drawn at its own scale by the
// single size returned.
export const arrowHead = (
  { width, length }: { width: number; length: number },
  lineWidth: number
) => {
  const radius = lineWidth / 2
  const half = Math.atan(width / 2 / length)
  const apex = radius / Math.sin(half)
  const base = length - apex
  const size = Math.max(width, 2 * Math.max(apex, base))
  const tangent = radius / Math.tan(half)
  const tipX = tangent * Math.sin(half)
  const tipY = tangent * Math.cos(half) - apex
  const at = (x: number, y: number) =>
    `${pathNumber(x + size / 2)} ${pathNumber(y + size / 2)}`
  // A base corner, rounded by the tip's radius between its two sides.
  const corner = (
    [x, y]: readonly [number, number],
    sides: readonly (readonly [number, number])[]
  ) => {
    const [from, to] = sides.map(([sx, sy]) => {
      const distance = Math.hypot(sx - x, sy - y)
      return at(
        x + ((sx - x) * radius) / distance,
        y + ((sy - y) * radius) / distance
      )
    })
    return `L${from} Q${at(x, y)} ${to}`
  }
  const tip = [0, -apex] as const
  const right = [width / 2, base] as const
  const left = [-width / 2, base] as const
  return {
    symbol: [
      `path://M${at(-size / 2, -size / 2)} M${at(size / 2, size / 2)}`,
      `M${at(-tipX, tipY)} A${radius} ${radius} 0 0 1 ${at(tipX, tipY)}`,
      corner(right, [tip, left]),
      corner(left, [right, tip]),
      "Z",
    ].join(" "),
    size: pathNumber(size),
  }
}

// A circle in a box `gap` wider on every side. ECharts ends a graph's links
// at its nodes' boxes, so they stop `gap` short of the circle.
export const paddedCircle = (size: number, gap: number) => {
  const box = size + 2 * gap
  const r = size / 2
  return {
    symbol: [
      `path://M0 0 M${box} ${box}`,
      `M${gap} ${box / 2} A${r} ${r} 0 1 1 ${box - gap} ${box / 2}`,
      `A${r} ${r} 0 1 1 ${gap} ${box / 2} Z`,
    ].join(" "),
    size: box,
  }
}

const routeRange = (values: readonly number[]) => {
  if (values.length === 0) return { min: 0, max: 1 }
  const min = Math.min(...values)
  const max = Math.max(...values)
  // Curved links and arrowheads need room beyond their endpoint coordinates.
  const padding = (max - min || 1) * 0.2
  return { min: min - padding, max: max + padding }
}

// Nodes carry only their color; each series sets the border it draws.
type ColoredNode = ChartDatum & {
  itemStyle: { color: string }
  children?: ColoredNode[]
}

const sunburstFill = (
  node: ColoredNode
): ColoredNode & {
  blur: { itemStyle: { color: string; opacity: number } }
} => ({
  ...node,
  blur: {
    itemStyle: {
      color: color.modifyAlpha(node.itemStyle.color, 0.2),
      opacity: 1,
    },
  },
  children: node.children?.map(sunburstFill),
})

const coloredNode = (
  node: ChartNode,
  color: string,
  children: ColoredNode[] | undefined
): ColoredNode => ({
  ...node,
  value: nodeValue(node),
  itemStyle: { color },
  children,
})

// A node and its descendants, all in the node's legend color.
const coloredBranch = (
  node: ChartNode,
  color: string,
  spec?: ChartSpec
): ColoredNode =>
  coloredNode(
    node,
    color,
    node.children
      ?.filter((child) => !spec || shown(spec, child.name))
      .map((child) => coloredBranch(child, color, spec))
  )

// Each legend item takes the next palette color; its descendants share it.
const coloredNodes = (
  nodes: readonly ChartNode[],
  theme: ChartTheme,
  spec: ChartSpec,
  series: SeriesSpec,
  rootsOnly = false
): ColoredNode[] =>
  nodes.flatMap((node, index) =>
    shown(spec, node.name)
      ? [
          coloredBranch(
            node,
            paletteColor(theme, seriesColor(series, index)),
            rootsOnly ? undefined : spec
          ),
        ]
      : []
  )

// A tree's single root sits above the legend items, so it keeps the first
// color without passing it down.
const hierarchyNodes = (
  input: { type: string; data: readonly ChartNode[] },
  theme: ChartTheme,
  spec: ChartSpec,
  series: SeriesSpec
): ColoredNode[] => {
  const legend = legendNodes(input)
  return legend === input.data
    ? coloredNodes(input.data, theme, spec, series, input.type === "treemap")
    : input.data.map((root) =>
        coloredNode(
          root,
          paletteColor(theme, series.color),
          coloredNodes(legend, theme, spec, series)
        )
      )
}

export const sunburstDepth = (nodes: readonly ChartNode[]): number =>
  nodes.reduce(
    (depth, node) => Math.max(depth, 1 + sunburstDepth(node.children ?? [])),
    0
  )

export const sunburstRadius = (ring: number, depth: number) =>
  15 + (75 * ring) / depth

const sunburstRadii = (nodes: readonly ChartNode[]) => {
  const depth = sunburstDepth(nodes)
  const radiusAt = (ring: number) => `${sunburstRadius(ring, depth)}%`
  // Level zero is ECharts' virtual root. Use the full tree so hiding its
  // deepest branch does not resize every other ring.
  return [
    {},
    ...Array.from({ length: depth }, (_, ring) => ({
      r0: radiusAt(ring),
      r: radiusAt(ring + 1),
    })),
  ]
}

// A heatmap cell's share of its row's color over the card: faint in the
// row's quietest cell, solid in its busiest, so every row shows its own
// pattern whatever its size. A row without variation is solid.
const HEAT_FLOOR = 0.25

const HEAT_GAP = 2

// A treemap tile's corner radius: the largest the stacked bars use.
const TILE_CORNER = 4

// A gauge's track by default: open at the bottom, sweeping 240° clockwise
// from the lower left.
const GAUGE_SWEEP: SeriesAngle = [-120, 120]

// The track's outer radius by default, as a share of half the plot's shorter
// side, and its width in pixels when only its outer edge is given.
const GAUGE_RADIUS = "85%"
const GAUGE_WIDTH = 12

// The gauge's track in its plot, centered on what it draws.
export const gaugeRing = (
  input: { radius?: SeriesRadius; angle?: SeriesAngle },
  size: ChartSize
): Ring => {
  const half = Math.min(size.width, size.height) / 2
  const radius = input.radius ?? GAUGE_RADIUS
  const [inner, outer] = radiusFractions(radius)
  const r = outer * half

  return fitRing(size, {
    r,
    r0:
      typeof radius === "string"
        ? Math.max(0, r - GAUGE_WIDTH)
        : Math.min(r, inner * half),
    ...sweepOf(input.angle, GAUGE_SWEEP),
  })
}

// An angle on a gauge's track, in degrees clockwise from 12 o'clock, as
// zrender measures sectors: radians clockwise from 3 o'clock, within a turn.
export const sectorAngle = (degrees: number) =>
  (((((degrees - 90) % 360) + 360) % 360) * Math.PI) / 180

// Where a gauge's track starts and ends, as zrender measures sectors, and the
// length of its middle line in pixels.
const trackOf = ({ r, r0, start, span }: Ring) => {
  const middle = (r + r0) / 2

  return {
    middle,
    start: sectorAngle(start),
    span: (span * Math.PI) / 180,
    length: ((span * Math.PI) / 180) * middle,
    corner: (r - r0) / 2,
  }
}

export const gaugeClosed = (ring: Ring) => ring.span >= 360

// The items' segments along one gauge track, stacked in data order from the
// track's start, as a donut stacks its slices: each spans its value's share
// of the gauge's range, so the stack ends at the shown items' total. Past the
// max, segments are cut off at the end of the track. A hidden item keeps its
// place at no size, so its hiding and return are updates ECharts animates.
// As a donut's borders do, each segment gives up half a segment gap at both
// of its ends, so a gap keeps its width while a segment beside it shrinks,
// and two meet as one when a segment between them is hidden. On an open
// track, the stack's start isn't inset, and the scale reaches half a gap past
// the track, so a full stack fills it end to end. On a full ring, a full
// stack's ends meet a gap apart, as every other join does. Segments are
// square; rounded shapes clip them; see gaugeClips. Angles are as zrender
// measures sectors.
export const gaugeSegments = (
  values: readonly number[],
  shown: readonly boolean[],
  { min, max }: { min: number; max: number },
  ring: Ring
) => {
  const half = SEGMENT_GAP / 2
  const track = trackOf(ring)
  const closed = gaugeClosed(ring)
  const scale = closed ? track.length : track.length + half
  const along = (value: number) =>
    Math.min(1, Math.max(0, (value - min) / (max - min))) * scale
  const sizes = values.map((value, index) =>
    shown[index] ? Math.max(0, value) : 0
  )
  const reach = (count: number) => along(sum(sizes.slice(0, count)))
  const total = reach(sizes.length)
  const angle = (distance: number) =>
    track.start + (distance / track.length) * track.span

  return {
    /** How far along the track the stack's last segment reaches. */
    length: Math.max(closed ? half : 0, total - half),
    segments: values.map((_, index) => {
      const start = reach(index)
      const end = reach(index + 1)
      const from = start + (closed ? half : Math.min(half, start))
      const to = Math.max(from, end - half)

      return {
        startAngle: angle(from),
        endAngle: angle(to),
        drawn: to > from,
      }
    }),
  }
}

// The shapes that clip a gauge's segments, for a stack reaching a length, in
// pixels, along the middle of the track from its start. The area bounds the
// stack and rounds its start: an open track's own shape, or a full ring less
// a segment gap where its ends meet. The end rounds the stack's end: only its
// end is rounded, and it reaches back behind the track's start, so the
// stack's end slides into the area's rounded start as the stack empties, and
// its arc is never short enough for zrender to flatten its corners. It
// reaches a quarter turn back, or half the arc behind the start that the
// stack leaves free, so it never wraps onto the stack. A full ring's stack
// ends are square, as its joins are, while they meet a gap apart, and round
// as the track empties between them, fully once a track's width is free.
export const gaugeClips = (length: number, ring: Ring) => {
  const half = SEGMENT_GAP / 2
  const track = trackOf(ring)
  const reached = Math.max(0, length)
  const angle = (distance: number) => track.start + distance / track.middle
  const closed = gaugeClosed(ring)
  const corner = closed
    ? Math.min(track.corner, Math.max(0, track.length - half - reached) / 2)
    : track.corner
  const back = Math.min(Math.PI / 2, (2 * Math.PI - reached / track.middle) / 2)
  const ringShape = { r: ring.r, r0: ring.r0 }

  return {
    area: closed
      ? {
          ...ringShape,
          startAngle: angle(half),
          endAngle: angle(track.length - half),
          cornerRadius: corner,
        }
      : {
          ...ringShape,
          startAngle: track.start,
          endAngle: track.start + track.span,
          cornerRadius: track.corner,
        },
    end: {
      ...ringShape,
      startAngle: track.start - back,
      endAngle: angle(reached),
      // zrender lists a sector's corners as [innerStart, innerEnd,
      // outerStart, outerEnd].
      cornerRadius: [0, corner, 0, corner],
    },
  }
}

// What a gauge clip's animation exposes to its `during` callback.
type ClipTransition = {
  getExtra(key: string): unknown
  setShape(
    key: "startAngle" | "endAngle" | "cornerRadius",
    value: number | readonly number[]
  ): unknown
}

// Positions in a drawn heatmap cell's value: its column, its slot among the
// shown rows, its value, and 1 when its row is shown.
const HEAT_CELL = { column: 0, slot: 1, value: 2, shown: 3 }

const heatShare = (value: number, row: readonly number[]) => {
  const min = Math.min(...row)
  const range = Math.max(...row) - min
  return range > 0 ? HEAT_FLOOR + (1 - HEAT_FLOOR) * ((value - min) / range) : 1
}

// Approximate the occupied part of a category band, excluding the mark gaps.
const MARK_BAND_FRACTION = 0.6

const markRadius = (
  radius: ChartTheme["barRadius"],
  data: readonly { name: string }[],
  orientation: ChartSpec["orientation"],
  size?: ChartSize
) => {
  if (typeof radius === "number") return radius
  if (radius !== "adaptive" || !size) return 0
  const length = orientation === "horizontal" ? size.height : size.width
  const categories = new Set(data.map(({ name }) => name)).size
  const band = (length - 2 * PLOT_BLEED) / Math.max(1, categories)
  const thickness = band * MARK_BAND_FRACTION
  return thickness >= 16 ? radiusForThickness(thickness) : 0
}

const familySeriesOption = (
  series: SeriesSpec,
  theme: ChartTheme,
  spec: ChartSpec,
  size?: ChartSize
): EChartsOption => {
  const input = series.family
  if (!input) {
    throw new Error("Missing chart family input.")
  }
  const fill = paletteColor(theme, series.color)
  const common = {
    name: series.id,
    cursor: series.clickable ? "pointer" : "default",
    itemStyle: { color: fill },
    emphasis: {
      focus: "self" as const,
      itemStyle: { color: "inherit" },
    },
    blur: { itemStyle: { opacity: 0.2 } },
  }
  const data = input.data.flatMap((datum, index) =>
    visibleData(series, spec) &&
    (familyUsesSeriesLegend(input) || shown(spec, datum.name))
      ? [
          {
            ...datum,
            value: Array.isArray(datum.value) ? [...datum.value] : datum.value,
            itemStyle: {
              color: paletteColor(theme, seriesColor(series, index)),
            },
          },
        ]
      : []
  )

  switch (input.type) {
    case "scatter":
    case "effectScatter":
      return {
        ...cartesian(theme, spec),
        series: [
          {
            ...common,
            type: input.type,
            symbolSize: 10,
            showEffectOn: "emphasis",
            data: input.data
              .filter(() => visibleData(series, spec))
              .map(({ name, value }) => ({ name, value: [...value] })),
          },
        ],
      }
    case "boxplot":
    case "candlestick": {
      const adaptiveMarkRadius = markRadius(
        theme.barRadius,
        input.data,
        spec.orientation,
        size
      )
      const candleColors = {
        color: fill,
        borderColor: fill,
        color0: paletteColor(theme, seriesColor(series, 1)),
        borderColor0: paletteColor(theme, seriesColor(series, 1)),
      }
      const emphasis = {
        ...common.emphasis,
        scale: false,
        itemStyle: {
          ...(input.type === "candlestick"
            ? candleColors
            : common.emphasis.itemStyle),
          shadowBlur: 0,
          shadowOffsetX: 0,
          shadowOffsetY: 0,
          shadowColor: "transparent",
        },
      }
      return {
        ...cartesian(theme, spec),
        xAxis: categoryAxis(
          theme,
          spec,
          data.map(({ name }) => name)
        ),
        series:
          input.type === "boxplot"
            ? [
                {
                  ...common,
                  type: "boxplot",
                  emphasis,
                  data: input.data.flatMap((datum, index) =>
                    shown(spec, datum.name)
                      ? [
                          {
                            name: datum.name,
                            value: [...datum.value],
                            itemStyle: {
                              color: paletteColor(
                                theme,
                                seriesColor(series, index)
                              ),
                              borderColor: paletteColor(
                                theme,
                                seriesColor(series, index)
                              ),
                              borderWidth: 2,
                              borderRadius: adaptiveMarkRadius,
                            },
                          },
                        ]
                      : []
                  ),
                },
              ]
            : [
                {
                  ...common,
                  type: "candlestick",
                  emphasis,
                  itemStyle: {
                    ...candleColors,
                    borderWidth: 2,
                    borderRadius: adaptiveMarkRadius,
                  },
                  data: input.data
                    .filter(() => visibleData(series, spec))
                    .map(({ name, value }) => ({ name, value: [...value] })),
                },
              ],
      }
    }
    case "heatmap": {
      // Only shown rows take a place on the axis, so the others grow into a
      // hidden row's space. A hidden row keeps its cells, collapsed on the
      // edge of the rows before it, as stacked bars keep hidden segments: its
      // hiding and return are then updates that ECharts animates.
      const rows = input.yLabels.filter((name) => shown(spec, name))
      const slot = (row: number) =>
        input.yLabels.slice(0, row).filter((name) => shown(spec, name)).length
      const rowValues = (row: number) =>
        input.data
          .filter(({ value }) => value[1] === row)
          .map(({ value }) => value[2])
      return {
        ...cartesian(theme, spec),
        xAxis: {
          ...categoryAxis(theme, spec, input.xLabels),
          splitArea: { show: false },
        },
        yAxis: {
          ...categoryAxis(theme, spec, rows),
          inverse: true,
          splitArea: { show: false },
          axisLabel: { show: false },
        },
        series: [
          {
            ...common,
            type: "custom",
            encode: { x: HEAT_CELL.column },
            data: input.data.map(({ name, value: [column, row, value] }) => ({
              name,
              value: [
                column,
                slot(row),
                value,
                shown(spec, input.yLabels[row]!) ? 1 : 0,
              ],
              itemStyle: {
                color: color.lerp(heatShare(value, rowValues(row)), [
                  theme.card,
                  paletteColor(theme, seriesColor(series, row)),
                ]),
              },
            })),
            renderItem: (_params, api) => {
              const read = (key: keyof typeof HEAT_CELL) =>
                Number(api.value(HEAT_CELL[key]))
              const visible = read("shown") === 1
              const size = api.size?.([1, 1])
              const [width = 0, height = 0] = Array.isArray(size) ? size : []
              const [x = 0] = api.coord([read("column"), 0])
              // A slot's center; the slot after the last row is its bottom edge.
              const last = rows.length - 1
              const centerOf = (slot: number) =>
                (api.coord([0, Math.min(slot, last)])[1] ?? 0) +
                (slot > last ? height / 2 : 0)
              const center = centerOf(read("slot"))
              const y = visible
                ? center
                : read("slot") > last
                  ? center
                  : center - height / 2
              const fill = String(api.visual("color"))
              const cell = {
                type: "rect" as const,
                silent: !visible,
                shape: {
                  x: x - width / 2 + HEAT_GAP / 2,
                  y: visible ? y - height / 2 + HEAT_GAP / 2 : y,
                  width: width - HEAT_GAP,
                  height: visible ? height - HEAT_GAP : 0,
                  r: 4,
                },
                style: { fill },
                emphasis: { style: { fill: "inherit" } },
                blur: { style: { opacity: 0.2 } },
                transition: ["shape" as const],
                enterFrom: { shape: { y, height: 0 } },
              }
              return cell
            },
          },
        ],
      }
    }
    case "funnel":
    case "pile": {
      const stages = funnelLayout(input.data, spec)
      return {
        series: [
          {
            ...common,
            type: "funnel",
            left: percent(FUNNEL_INSET.side),
            right: percent(FUNNEL_INSET.side),
            top: FUNNEL_INSET.end,
            bottom: FUNNEL_INSET.end,
            // ECharts' ascending sort lays a pile out from the bottom up, the
            // funnel mirrored; see funnelDataOrder.
            sort: input.type === "pile" ? "ascending" : "none",
            label: { show: false },
            // ECharts' funnel shows labels on hover by default; the legend
            // and tooltip already name each stage.
            emphasis: { ...common.emphasis, label: { show: false } },
            itemStyle: { borderColor: theme.card, borderWidth: 2 },
            data: (input.type === "pile" ? [...stages].reverse() : stages).map(
              ({ name, index, drawn, height }) => ({
                name,
                value: drawn,
                itemStyle: {
                  color: paletteColor(theme, seriesColor(series, index)),
                  height: height > 0 ? percent(height) : 0,
                },
              })
            ),
          },
        ],
      }
    }
    case "pictorialBar": {
      const visible = input.data.filter(({ name }) => shown(spec, name))
      return {
        ...cartesian(theme, spec),
        xAxis: categoryAxis(
          theme,
          spec,
          visible.map(({ name }) => name)
        ),
        series: [
          {
            ...common,
            type: "custom",
            encode: { x: 0, y: 1 },
            data: input.data.map(({ name, value }, index) => ({
              name,
              value: [
                Math.min(
                  input.data
                    .slice(0, index)
                    .filter(({ name }) => shown(spec, name)).length,
                  Math.max(0, visible.length - 1)
                ),
                shown(spec, name) ? value : 0,
              ],
              itemStyle: {
                color: paletteColor(theme, seriesColor(series, index)),
              },
            })),
            renderItem: (_params, api) => {
              const baseline = api.coord([api.value(0), 0])
              const top = api.coord([api.value(0), api.value(1)])
              const distance = top[1]! - baseline[1]!
              const height = Math.abs(distance)
              const fill = String(api.visual("color"))
              return {
                type: "group",
                x: baseline[0]! - 9,
                y: baseline[1],
                transition: ["x", "y"],
                clipPath: {
                  type: "rect",
                  shape: { x: 0, y: Math.min(0, distance), width: 18, height },
                  transition: ["shape"],
                  enterFrom: { shape: { y: 0, height: 0 } },
                },
                children: Array.from(
                  { length: Math.ceil(api.getHeight() / 8) },
                  (_, index) => ({
                    type: "rect" as const,
                    name: `segment-${index}`,
                    shape: {
                      x: 0,
                      y: distance > 0 ? index * 8 + 2 : -(index + 1) * 8,
                      width: 18,
                      height: 6,
                      r: 3,
                    },
                    style: { fill },
                    emphasis: { style: { fill: "inherit" } },
                    blur: { style: { opacity: 0.2 } },
                  })
                ),
              }
            },
          },
        ],
      }
    }
    case "gauge": {
      const values = input.data.map(({ value }) => Number(value))
      const visible = input.data.map(({ name }) => shown(spec, name))
      const range = { min: input.min ?? 0, max: input.max ?? 100 }
      return {
        series: [
          {
            ...common,
            type: "custom",
            coordinateSystem: "none",
            data: input.data.map(({ name }, index) => ({
              name,
              value: values[index],
              itemStyle: {
                color: paletteColor(theme, seriesColor(series, index)),
              },
            })),
            renderItem: (params, api) => {
              const ring = gaugeRing(input, {
                width: api.getWidth(),
                height: api.getHeight(),
                center: size?.center,
              })
              const track = trackOf(ring)
              const center = { cx: ring.cx, cy: ring.cy, clockwise: true }
              const stack = gaugeSegments(values, visible, range, ring)
              const segment = stack.segments[params.dataIndex]!
              const fill = String(api.visual("color"))
              const transition = ["shape" as const]
              const trackShape = {
                ...center,
                r: ring.r,
                r0: ring.r0,
                startAngle: track.start,
                endAngle: track.start + track.span,
                cornerRadius: track.corner,
              }
              // A clip that follows the stack; see gaugeClips. Its stack's
              // length is animated and its shape redrawn from it each frame,
              // so every segment's clips move on the same curve as the
              // segments, and its corners round as the track empties.
              const clip = (part: "area" | "end") => ({
                type: "sector" as const,
                shape: { ...center, ...gaugeClips(stack.length, ring)[part] },
                // Not "length": ECharts sets extras on the element itself,
                // where that name breaks it.
                extra: {
                  reach: stack.length,
                  transition: ["reach"],
                  enterFrom: { reach: 0 },
                },
                during: (frame: ClipTransition) => {
                  const shape = gaugeClips(
                    Number(frame.getExtra("reach")),
                    ring
                  )[part]
                  frame.setShape("startAngle", shape.startAngle)
                  frame.setShape("endAngle", shape.endAngle)
                  frame.setShape("cornerRadius", shape.cornerRadius)
                },
              })
              const arc = {
                type: "sector" as const,
                silent: !segment.drawn,
                shape: {
                  ...center,
                  r: ring.r,
                  r0: ring.r0,
                  startAngle: segment.startAngle,
                  endAngle: segment.endAngle,
                },
                style: { fill },
                emphasis: { style: { fill: "inherit" } },
                blur: { style: { opacity: 0.2 } },
                transition,
                enterFrom: {
                  shape: { startAngle: track.start, endAngle: track.start },
                },
                clipPath: clip("end"),
              }
              const trackArc = {
                type: "sector" as const,
                silent: true,
                z2: -1,
                shape: trackShape,
                style: { fill: theme.grid },
                transition,
              }
              const segments = {
                type: "group" as const,
                clipPath: clip("area"),
                children: [arc],
              }
              return {
                type: "group" as const,
                children:
                  params.dataIndex === 0 ? [trackArc, segments] : [segments],
              }
            },
          },
        ],
      }
    }
    case "tree":
    case "treemap":
    case "sunburst": {
      const nodes = hierarchyNodes(input, theme, spec, series)
      const label = { color: theme.foreground, fontSize: 12 }
      if (input.type === "tree") {
        if (nodes.length === 0) {
          return { series: [] }
        }
        return {
          series: [
            {
              ...common,
              type: "tree",
              left: 64,
              right: 72,
              top: 20,
              bottom: 20,
              initialTreeDepth: 1,
              symbolSize: 8,
              itemStyle: { ...common.itemStyle, ...segmentGap(theme) },
              lineStyle: { color: theme.grid, width: 2 },
              label: { ...label, position: "left" },
              leaves: { label: { ...label, position: "right" } },
              data: nodes,
            },
          ],
        }
      }
      if (input.type === "treemap") {
        return {
          series: [
            {
              ...common,
              type: "treemap",
              // ECharts' treemap moves its tiles for 900ms on a quintic curve,
              // reading its easing from animationEasing; it takes the shared
              // update timing, so its labels follow it.
              ...updateAnimation,
              animationEasing: updateAnimation.animationEasingUpdate,
              left: 0,
              right: 0,
              top: 0,
              bottom: 0,
              roam: false,
              nodeClick: false,
              breadcrumb: { show: false },
              // <Chart.SeriesLabel> labels the tiles.
              label: { show: false },
              emphasis: {
                ...common.emphasis,
                disabled: true,
                label: { show: false },
                upperLabel: { show: false },
              },
              // Tiles sit SEGMENT_GAP apart, as bar and pie segments do, with
              // the stacked bars' corners. Treemap borders are drawn inside
              // each tile and would widen the gap, so the root's card-colored
              // border only fills the gaps.
              itemStyle: {
                borderColor: theme.card,
                borderWidth: 0,
                gapWidth: SEGMENT_GAP,
                borderRadius: TILE_CORNER,
              },
              data: nodes,
            },
          ],
        }
      }
      return {
        series: [
          {
            ...common,
            type: "sunburst",
            radius: ["15%", "90%"],
            levels: sunburstRadii(input.data),
            nodeClick: false,
            label: { show: false },
            itemStyle: { ...common.itemStyle, ...segmentGap(theme) },
            data: nodes.map((node) => ({
              ...sunburstFill(node),
              emphasis: { focus: "descendant" as const },
            })),
          },
        ],
      }
    }
    case "graph":
    case "sankey":
    case "chord": {
      const nodes = coloredNodes(input.data, theme, spec, series)
      const links = input.links
        .filter(
          ({ source, target }) => shown(spec, source) && shown(spec, target)
        )
        .map((link) => ({ ...link }))
      const label = { color: theme.foreground, fontSize: 12 }
      // Hovering a node or link fades everything not connected to it. The
      // connected group is emphasized as one, see flowGroup: its links
      // strengthen and keep their fill, and its nodes keep their color
      // rather than ECharts lifting it.
      const flowOpacity = 0.25
      const flowEmphasis = {
        focus: "adjacency",
        itemStyle: { color: "inherit" },
        lineStyle: { opacity: FLOW_EMPHASIS_OPACITY },
      } as const
      if (input.type === "graph") {
        const node = paddedCircle(NODE_SIZE, NODE_GAP)
        const head = arrowHead(ARROW_HEAD, LINK_WIDTH)
        // ECharts' "source" link color reads the series color, not each
        // node's, so links take their source node's color here.
        const sourceColor = (name: string) =>
          nodes.find((item) => item.name === name)?.itemStyle.color ?? fill
        return {
          series: [
            {
              ...common,
              type: "graph",
              layout: "circular",
              left: "20%",
              right: "20%",
              top: "15%",
              bottom: "15%",
              symbol: node.symbol,
              symbolSize: node.size,
              itemStyle: { ...common.itemStyle, ...segmentGap(theme) },
              // Keeps ECharts' default 5px label distance from the circle,
              // not its padded box.
              label: {
                ...label,
                show: true,
                position: "right",
                distance: 5 - NODE_GAP,
              },
              // ECharts ends a link at a node only where it has a symbol, so
              // an empty one keeps tails out from under nodes faded by hover.
              edgeSymbol: ["circle", head.symbol],
              edgeSymbolSize: [0, head.size],
              lineStyle: {
                width: LINK_WIDTH,
                curveness: 0.2,
                opacity: 1,
                cap: "round",
              },
              emphasis: {
                focus: "adjacency",
                itemStyle: { color: "inherit" },
              },
              data: nodes,
              links: links.map((link) => {
                const source = sourceColor(link.source)
                return {
                  ...link,
                  lineStyle: { color: source },
                  blur: linkBlur(source, theme),
                }
              }),
            },
          ],
        }
      }
      if (input.type === "chord") {
        return {
          series: [
            {
              ...common,
              type: "chord",
              radius: ["65%", "75%"],
              padAngle: 4,
              label,
              lineStyle: { color: "source", opacity: flowOpacity },
              // A ribbon's emphasis keeps its fill; see fadeChordRibbons.
              emphasis: flowEmphasis,
              data: nodes,
              links,
            },
          ],
        }
      }
      const flowLinks = links.filter(({ value }) => value > 0)
      const flowNodes = nodes.filter(({ name }) =>
        flowLinks.some(
          ({ source, target }) => source === name || target === name
        )
      )
      if (flowLinks.length === 0) return { series: [] }
      return {
        series: [
          {
            ...common,
            type: "sankey",
            left: 12,
            right: 80,
            top: 12,
            bottom: 12,
            nodeWidth: 12,
            nodeGap: 16,
            draggable: false,
            label,
            // No border, so links meet their nodes without a seam.
            itemStyle: common.itemStyle,
            lineStyle: {
              color: "source",
              opacity: flowOpacity,
              curveness: 0.5,
            },
            // Sankey links take their emphasis fill from lineStyle's color.
            emphasis: {
              ...flowEmphasis,
              lineStyle: { ...flowEmphasis.lineStyle, color: "inherit" },
            },
            data: flowNodes,
            links: flowLinks,
          },
        ],
      }
    }
    case "parallel":
      return {
        parallel: { left: 32, right: 32, top: 32, bottom: 12 },
        parallelAxis: input.dimensions.map((_name, dim) => ({
          id: String(dim),
          dim,
          areaSelectStyle: { width: 20, borderWidth: 0, opacity: 1 },
          name: "",
          type: "value",
          splitNumber: 4,
          axisLine: { lineStyle: { color: theme.grid } },
          axisTick: { show: false },
          axisLabel: {
            show: false,
            // Parallel's layout overrides `show`; DOM parts own its text.
            formatter: () => "",
            color: theme.mutedForeground,
            fontSize: 10,
          },
          nameTextStyle: { color: theme.mutedForeground },
        })),
        series: [
          {
            name: series.id,
            type: "parallel",
            id: series.id,
            smooth: true,
            lineStyle: { color: fill, width: 2, opacity: 1 },
            emphasis: { disabled: true },
            data: input.data
              .filter(() => visibleData(series, spec))
              .map(({ value }) => [...value]),
          },
        ],
      }
    case "map":
      return {
        visualMap: {
          show: false,
          min: 0,
          max: Math.max(1, ...series.values),
          inRange: { color: [theme.grid, fill] },
        },
        series: [
          {
            ...common,
            type: "map",
            map: input.map.name,
            top: 20,
            bottom: 20,
            left: "10%",
            right: "10%",
            roam: false,
            label: { show: true, color: theme.foreground, fontSize: 11 },
            itemStyle: { borderColor: theme.card, borderWidth: 2 },
            data: input.data.map(({ name, value }) => ({
              name,
              value: shown(spec, name) ? value : Number.NaN,
            })),
          },
        ],
      }
    case "lines": {
      const coordinates = input.data
        .filter(({ name }) => shown(spec, name))
        .flatMap(({ coords }) => coords)
      const xValues = coordinates.map(([x]) => x)
      const yValues = coordinates.map(([, y]) => y)
      const head = arrowHead(ARROW_HEAD, LINK_WIDTH)
      return {
        ...cartesian(theme, spec),
        xAxis: {
          ...axisStyle(theme, spec),
          type: "value",
          ...routeRange(xValues),
        },
        yAxis: {
          ...axisStyle(theme, spec),
          type: "value",
          ...routeRange(yValues),
        },
        series: [
          {
            name: series.id,
            type: "lines",
            coordinateSystem: "cartesian2d",
            symbol: ["none", head.symbol],
            symbolSize: head.size,
            lineStyle: {
              color: fill,
              width: LINK_WIDTH,
              opacity: 1,
              curveness: 0.2,
              cap: "round",
            },
            // A hovered route stays whole, line and arrowhead, and the others
            // fade.
            emphasis: { focus: "self" },
            data: input.data
              .map((datum, index) => {
                const routeColor = paletteColor(
                  theme,
                  seriesColor(series, index)
                )
                return {
                  ...datum,
                  coords: datum.coords.map((point) => [...point]),
                  lineStyle: { color: routeColor },
                  blur: linkBlur(routeColor, theme),
                }
              })
              .filter(({ name }) => shown(spec, name)),
          },
        ],
      }
    }
    case "themeRiver": {
      const layers = familyItems(series)
        .filter(({ id }) => shown(spec, id))
        .map(({ id }) => input.data.filter(({ name }) => name === id))
      return {
        singleAxis: {
          ...axisStyle(theme, spec),
          type: "time",
          z: 3,
          ...STREAMGRAPH_INSET,
          splitLine: {
            show: spec.grid,
            // The theme token already supplies grid opacity.
            lineStyle: { color: theme.grid, type: "dashed", opacity: 1 },
          },
          axisPointer: {
            show: spec.tooltip,
            type: "line",
            triggerTooltip: true,
            triggerEmphasis: false,
            snap: true,
            // Slides between months, as line chart cursors do.
            animation: true,
            label: { show: false },
            z: 4,
            lineStyle: cursorLineStyle(theme),
          },
        },
        series: [
          {
            ...common,
            type: "themeRiver",
            // A series-wide color would override the per-band palette below.
            // The border is painted under the fill (see ChartPlot), so half
            // of it shows: a 2px gap between bands, like pie segments', while
            // each band still reaches the first and last gridlines.
            itemStyle: { borderColor: theme.card, borderWidth: 4 },
            label: { show: false },
            // The plot's CSS brightens hovered bands; native emphasis would
            // lift them to the front, where their under-painted borders
            // would cover their neighbors' edges. It also keeps band names off.
            emphasis: { disabled: true },
            boundaryGap: ["5%", "5%"],
            // ECharts binds band n to row n for tooltip, hover and click events.
            data: [
              ...layers.flatMap((points) => points.slice(0, 1)),
              ...layers.flatMap((points) => points.slice(1)),
            ].map(({ time, value, name }) => [time, value, name]),
            color: familyItems(series)
              .filter(({ id }) => shown(spec, id))
              .map(({ color }) => paletteColor(theme, color)),
          },
        ],
      }
    }
    case "custom": {
      const ranges = input.data.filter(({ name }) => shown(spec, name))
      return {
        ...cartesian(theme, spec),
        yAxis: categoryAxis(
          theme,
          spec,
          ranges.map(({ name }) => name)
        ),
        series: [
          {
            ...common,
            type: "custom",
            // A hidden range keeps its element, collapsed into its start on
            // the line between its shown neighbors, as heatmap rows do: its
            // hiding and return are then updates that ECharts animates.
            renderItem: (params, api) => {
              const visible = api.value(5) === 1
              const slot = Number(api.value(0))
              const last = ranges.length - 1
              const row = Math.min(slot, last)
              const [x = 0, y = 0] = api.coord([api.value(3), row])
              const [end = 0] = api.coord([api.value(4), row])
              const size = api.size?.([0, 1])
              const step = Math.abs(Array.isArray(size) ? (size[1] ?? 12) : 12)
              // Rows run bottom-up: a hidden range sits below the next shown
              // row, or above the last one when none follows it.
              const center = visible
                ? y
                : y + (slot > last ? -step / 2 : step / 2)
              const height = visible ? step * 0.6 : 0
              const fill = paletteColor(
                theme,
                seriesColor(series, params.dataIndex)
              )
              return {
                type: "rect",
                silent: !visible,
                shape: {
                  x,
                  y: center - height / 2,
                  width: visible ? end - x : 0,
                  height,
                  r: 4,
                },
                style: { fill },
                emphasis: { style: { fill: "inherit" } },
                blur: { style: { opacity: 0.2 } },
                transition: ["shape"],
                enterFrom: {
                  shape: { y: center, width: 0, height: 0 },
                },
              }
            },
            encode: { x: [1, 2], y: 0 },
            data: input.data.map(({ name, value }, index) => ({
              name,
              value: [
                input.data
                  .slice(0, index)
                  .filter(({ name }) => shown(spec, name)).length,
                // Hidden endpoints do not participate in the value scale.
                ...(shown(spec, name) ? value : [NaN, NaN]),
                ...value,
                shown(spec, name) ? 1 : 0,
              ],
            })),
          },
        ],
      }
    }
  }
}

export const familyOption = (
  spec: ChartSpec,
  theme: ChartTheme,
  formatter: TooltipRenderer,
  size?: ChartSize
): EChartsOption => {
  const options = spec.series.map((series) =>
    familySeriesOption(series, theme, spec, size)
  )
  const [first] = options
  const streamgraph = spec.series.some(
    ({ family }) => family?.type === "themeRiver"
  )
  const items = spec.series.flatMap(familyItems)
  const allHidden =
    items.length > 0 && items.every(({ id }) => !shown(spec, id))
  return {
    ...first,
    ...(streamgraph && { useUTC: true }),
    animationDuration: chartMotion.init.duration,
    animationEasing: chartMotion.init.easing,
    color: [...theme.palette],
    textStyle: { fontFamily: theme.fontFamily, color: theme.foreground },
    tooltip: {
      show: spec.tooltip,
      trigger: streamgraph ? "axis" : "item",
      padding: 0,
      borderWidth: 0,
      backgroundColor: "transparent",
      extraCssText: "box-shadow: none;",
      confine: true,
      formatter,
    },
    // With every item hidden, nothing is drawn but a gauge's track, which
    // shows the range left empty; its segments collapse into its start.
    series: options
      .filter(
        (_, index) => !allHidden || spec.series[index]?.family?.type === "gauge"
      )
      .flatMap(({ series }) =>
        series ? (Array.isArray(series) ? series : [series]) : []
      ),
  }
}
