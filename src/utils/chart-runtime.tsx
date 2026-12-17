"use client"
import { color, graphic, type ECharts } from "echarts/core"
import {
  AREA_FILL_SELECTOR,
  areaPathAtPoint,
  plotPointAt,
} from "./chart-area-clip.js"
import { type FlowGroup } from "./chart-families.js"
import { engineModel, seriesGraphic } from "./chart-axis-geometry.js"
import {
  chartMotion,
  LEGEND_MOTION,
  type ChartMotion,
  type MotionTiming,
} from "./chart-motion.js"
import {
  isStackedBar,
  PLOT_BLEED,
  plotFillItems,
  plotLineItems,
  sliceEdges,
  type ChartSpec,
  type EventParams,
  type SliceAngles,
} from "./chart-options.js"
import { type ItemClickEventDetails } from "../root/chart-root-context.js"

export type SeriesItemClickEventDetails = ItemClickEventDetails

// ECharts wraps the native event in its own.
export type ClickParams = EventParams & {
  seriesIndex?: number
  event?: { event?: Event; offsetX?: number; offsetY?: number }
}

// The legend id of a native path, by its position among the matching paths.
export const itemAtPath = (
  container: HTMLDivElement,
  selector: string,
  items: readonly { id: string }[],
  path: EventTarget | null
) =>
  items[
    [...container.querySelectorAll(selector)].findIndex(
      (element) => element === path
    )
  ]?.id ?? null

export const areaClickParams = (
  spec: ChartSpec,
  container: HTMLDivElement | null,
  params: ClickParams,
  outline?: (
    container: HTMLDivElement,
    x: number,
    y: number
  ) => SVGPathElement | null
): ClickParams | undefined => {
  const event = params.event?.event
  if (!container || !(event instanceof MouseEvent)) {
    return params
  }
  const id = itemAtPath(
    container,
    outline ? LINE_PATH_SELECTOR : AREA_FILL_SELECTOR,
    outline ? plotLineItems(spec) : plotFillItems(spec),
    (outline ?? areaPathAtPoint)(container, event.clientX, event.clientY)
  )
  return id
    ? {
        ...params,
        seriesName: id,
        seriesIndex: spec.series.findIndex((series) => series.id === id),
      }
    : undefined
}

// A click on a line or area reports its series but no point, so the nearest
// point is read from where the pointer is along the names axis.
export const pointIndex = (
  chart: ECharts,
  spec: ChartSpec,
  { dataIndex, seriesIndex, event }: ClickParams
) => {
  if (dataIndex !== undefined || seriesIndex === undefined || !event) {
    return dataIndex
  }

  const [x = 0, y = 0] = chart.convertFromPixel({ seriesIndex }, [
    event.offsetX ?? 0,
    event.offsetY ?? 0,
  ]) as number[]
  const last = Math.max(0, (spec.series[0]?.names.length ?? 1) - 1)

  return Math.min(
    last,
    Math.max(0, Math.round(spec.orientation === "vertical" ? x : y))
  )
}

export const axisPointerValues = (event: unknown) => {
  if (
    !event ||
    typeof event !== "object" ||
    !("axesInfo" in event) ||
    !Array.isArray(event.axesInfo)
  ) {
    throw new Error("Cannot resolve the chart axis-pointer event")
  }
  return event.axesInfo.map((axis: unknown) => {
    if (
      !axis ||
      typeof axis !== "object" ||
      !("axisDim" in axis) ||
      typeof axis.axisDim !== "string" ||
      !("value" in axis) ||
      typeof axis.value !== "number" ||
      !Number.isFinite(axis.value)
    ) {
      throw new Error("Cannot resolve the chart axis-pointer value")
    }
    return { axisDim: axis.axisDim, value: axis.value }
  })
}

// ECharts sets an axis pointer's z but not its z2. In the series' layer, this
// orders the dashed cursor above line strokes (z2 10) and below the dots ECharts
// draws on them while hovering (z2 100). A hidden cursor keeps its z2.
const CURSOR_Z2 = 50

export const layerCursor = (chart: ECharts) =>
  chart
    .getZr()
    .storage.getDisplayList(true)
    .filter(
      (element) => element instanceof graphic.Line && element.z2 !== CURSOR_Z2
    )
    .forEach((element) => {
      element.z2 = CURSOR_Z2
      element.markRedraw()
    })

// ECharts' pie data, read through its model: each slice's name, layout and
// drawn sector.
type PieData = {
  count(): number
  getName(index: number): string
  getItemLayout(index: number): SliceAngles | undefined
  getItemGraphicEl(index: number): InstanceType<typeof graphic.Sector> | null
}

type PieSeries = { type: string; getData(): PieData }

const pieSeries = (chart: ECharts) => {
  const series = (
    chart as unknown as {
      getModel(): { getSeriesByIndex(index: number): PieSeries | undefined }
    }
  )
    .getModel()
    .getSeriesByIndex(0)

  return series?.type === "series.pie" ? series : undefined
}

const pieSlices = (data: PieData) =>
  Array.from({ length: data.count() }, (_, index) => ({
    index,
    name: data.getName(index),
    sector: data.getItemGraphicEl(index),
    layout: data.getItemLayout(index),
  }))

type Sector = InstanceType<typeof graphic.Sector>

export type DrawnSlice = SliceAngles & {
  sector: Sector
  opacity: number
  states: readonly string[]
}

// ZRender's types list only its named easings; it reads cubic-bezier() too.
type Easing = NonNullable<Parameters<Sector["animateTo"]>[1]>["easing"]

// Each drawn slice, with its edges as they are now, mid-animation or not.
export const drawnSlices = (chart: ECharts): ReadonlyMap<string, DrawnSlice> =>
  new Map(
    pieSlices(pieSeries(chart)?.getData() ?? EMPTY_PIE).flatMap(
      ({ name, sector }) =>
        sector && Number.isFinite(sector.shape.startAngle)
          ? [
              [
                name,
                {
                  startAngle: sector.shape.startAngle,
                  endAngle: sector.shape.endAngle,
                  opacity: sector.style.opacity ?? 1,
                  states: [...(sector.currentStates ?? [])],
                  sector,
                },
              ] as const,
            ]
          : []
    )
  )

const EMPTY_PIE: PieData = {
  count: () => 0,
  getName: () => "",
  getItemLayout: () => undefined,
  getItemGraphicEl: () => null,
}

export const restoreSliceHoverTiming = (chart: ECharts) => {
  const series = pieSeries(chart)
  if (!series) return

  const slices = pieSlices(series.getData()).flatMap(({ sector }) =>
    sector ? [{ sector, transition: sector.stateTransition }] : []
  )

  // ECharts applies pending hover states before ZRender's frame listeners.
  // The following hover can then use the regular state transition again.
  const animation = chart.getZr().animation
  const restore = () => {
    animation.off("frame", restore)
    slices.forEach(({ sector, transition }) => {
      if (sector.stateTransition === transition) {
        sector.stateTransition = chartMotion.hover
      }
    })
  }
  animation.on("frame", restore)
}

// ECharts' default entry and exit can overlap neighboring slices.
// Animate from or to their shared edge so the slices never cover each other.
type SliceMoves = {
  at: number
  motion: ChartMotion
  edges: ReadonlyMap<string, { from: SliceAngles; to: SliceAngles }>
}

export const NO_SLICE_MOVES: SliceMoves = {
  at: -Infinity,
  motion: LEGEND_MOTION,
  edges: new Map(),
}

export type ClosingSlices = Map<string, Sector>

const retireClosingSlice = (sector: Sector) => {
  sector.stopAnimation("leave")
  sector.parent?.remove(sector)
}

export const clearClosingSlices = (closing: ClosingSlices) => {
  closing.forEach(retireClosingSlice)
  closing.clear()
}

export const moveSliceEdges = (
  chart: ECharts,
  before: ReadonlyMap<string, DrawnSlice>,
  motion: ChartMotion,
  closing: ClosingSlices
): SliceMoves => {
  const series = pieSeries(chart)
  if (!series || (before.size === 0 && closing.size === 0)) {
    return NO_SLICE_MOVES
  }
  // Every edge moves on one clock, from now: ECharts started its own part
  // way through setting the option.
  const at = Date.now()
  const timing = {
    duration: motion.duration,
    easing: motion.easing as Easing,
  }
  const slices = pieSlices(series.getData()).filter(({ layout }) =>
    Number.isFinite(layout?.startAngle)
  )
  const after = new Map(
    slices.flatMap(({ name, layout }) => (layout ? [[name, layout]] : []))
  )

  // A sector can still be closing on screen after it has left the pie data.
  // Capture its live edges before retiring it so only the restored sector paints.
  const restored = new Map(
    slices.flatMap(({ name, sector }) => {
      const outgoing = closing.get(name)
      if (!outgoing || !sector) return []
      const { startAngle, endAngle } = outgoing.shape
      closing.delete(name)
      retireClosingSlice(outgoing)
      return [[name, { startAngle, endAngle }] as const]
    })
  )

  // ECharts fades a removed sector out, in its "leave" scope, and removes it
  // once faded. It closes instead, in the same scope, so ECharts still
  // treats it as removed, and is removed once closed.
  sliceEdges([...before.keys()], after).forEach((angle, name) => {
    const slice = before.get(name)
    if (!slice) {
      return
    }
    const { sector, opacity, states } = slice
    sector.stopAnimation("leave")
    // ECharts restores hover state only for slices that remain. Reapply it
    // before paint so the closing slice starts from its last visible state.
    const normal = { r: sector.shape.r, fill: sector.style.fill }
    sector.useStates([...states], true)
    sector.setStyle({ opacity })
    closing.set(name, sector)
    sector.animateTo(
      {
        shape: { startAngle: angle, endAngle: angle, r: normal.r },
        style: { fill: normal.fill },
      },
      {
        ...timing,
        scope: "leave",
        done: () => {
          if (closing.get(name) !== sector) return
          closing.delete(name)
          sector.parent?.remove(sector)
        },
      }
    )
  })

  const origins = sliceEdges(
    slices.map(({ name }) => name),
    before
  )
  const moves: SliceMoves = {
    at,
    motion,
    edges: new Map(
      slices.flatMap(({ name, layout }) => {
        const drawn = restored.get(name) ?? before.get(name)
        const origin = origins.get(name)
        const from = drawn ?? { startAngle: origin, endAngle: origin }
        return layout &&
          from.startAngle !== undefined &&
          from.endAngle !== undefined
          ? [
              [
                name,
                {
                  from: {
                    startAngle: from.startAngle,
                    endAngle: from.endAngle,
                  },
                  to: {
                    startAngle: layout.startAngle,
                    endAngle: layout.endAngle,
                  },
                },
              ] as const,
            ]
          : []
      })
    ),
  }
  continueSliceEdges(chart, moves)

  return moves
}

// ECharts hover can replace the active slice shape and animate its edges on
// a separate clock. Resync the live edges so the slice still opens with its neighbors.
export const continueSliceEdges = (chart: ECharts, moves: SliceMoves) => {
  const elapsed = Date.now() - moves.at
  const series = pieSeries(chart)
  if (!series || elapsed >= moves.motion.duration) {
    return
  }
  pieSlices(series.getData()).forEach(({ name, sector }) => {
    const edges = moves.edges.get(name)
    if (!sector || !edges) {
      return
    }
    // Stopping a track first puts back where it started, so the edges are
    // stopped before they are set.
    sector.animators
      .filter(({ targetName }) => targetName === "shape")
      .forEach((animator) => animator.stopTracks(["startAngle", "endAngle"]))
    sector.setShape(edges.from)
    sector.animateTo(
      { shape: edges.to },
      {
        duration: moves.motion.duration,
        easing: moves.motion.easing as Easing,
        delay: -elapsed,
      }
    )
  })
  chart.getZr().refreshImmediately()
}

type DrawnElement = ReturnType<
  ReturnType<ECharts["getZr"]>["storage"]["getDisplayList"]
>[number]

// ZRender hit-tests an unfilled stroke at least 5px wide, so a radar outline
// would take hover from the fill it borders. Like their DOM paths, outlines
// ignore the pointer and ECharts resolves hover from fills alone.
export const syncRadarPaths = (chart: ECharts, container: HTMLDivElement) => {
  const paths = container.querySelectorAll(
    `${LINE_PATH_SELECTOR}, ${AREA_FILL_SELECTOR}`
  )
  const model = engineModel(chart)
  if (typeof model.getSeriesByIndex !== "function") {
    throw new Error("Cannot resolve the radar series")
  }
  const series: unknown = model.getSeriesByIndex(0)
  // Switching to reduced motion clears the scene before repainting it.
  if (series == null && paths.length === 0) return
  if (
    !series ||
    typeof series !== "object" ||
    !("getData" in series) ||
    typeof series.getData !== "function"
  ) {
    throw new Error("Cannot resolve radar series data")
  }
  const data: unknown = series.getData()
  if (
    !data ||
    typeof data !== "object" ||
    !("getName" in data) ||
    typeof data.getName !== "function" ||
    !("eachItemGraphicEl" in data) ||
    typeof data.eachItemGraphicEl !== "function"
  ) {
    throw new Error("Cannot resolve radar polygons")
  }
  const name = data.getName.bind(data)
  const names = new Map<DrawnElement, string>()
  data.eachItemGraphicEl((group: unknown, index: number) => {
    if (!(group instanceof graphic.Group)) {
      throw new Error("Cannot resolve a radar polygon")
    }
    const outline = group.childAt(0)
    const fill = group.childAt(1)
    const id: unknown = name(index)
    if (
      !(outline instanceof graphic.Polyline) ||
      !(fill instanceof graphic.Polygon) ||
      typeof id !== "string"
    ) {
      throw new Error("Cannot associate a radar polygon with its series")
    }
    outline.silent = true
    names.set(outline, id)
    names.set(fill, id)
  })
  // Restored polygons join the end of the paint order, not the legend order.
  const marks = chart
    .getZr()
    .storage.getDisplayList()
    .filter((mark) => names.has(mark))
  if (paths.length !== marks.length) {
    throw new Error("Cannot associate radar paths with their series")
  }
  paths.forEach((path, index) => {
    path.setAttribute("data-chart-item", names.get(marks[index]!)!)
  })
}

const isFiniteNumbers = (value: unknown): value is number[] =>
  Array.isArray(value) &&
  value.every((entry) => typeof entry === "number" && Number.isFinite(entry))

// How strong a chord ribbon stays where it meets its target, as sankey links.
const RIBBON_FADE = 0.4

const midpoint = (a: readonly number[], b: readonly number[]) =>
  [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2] as const

// A ribbon's ends: the arcs it spans on its source and target nodes.
const ribbonEnds = (shape: unknown) => {
  const { s1, s2, t1, t2 } = (shape ?? {}) as Record<string, unknown>
  return [s1, s2, t1, t2].every(isFiniteNumbers)
    ? ([
        midpoint(s1 as number[], s2 as number[]),
        midpoint(t1 as number[], t2 as number[]),
      ] as const)
    : null
}

// Chord ribbons fade from their source toward their target, as sankey links
// do. A gradient between the middles of their two arcs follows the curve
// evenly: ECharts pulls both of its control points toward the center, which
// is as far from either end. ECharts resets a ribbon's fill to its source
// color on each update; this runs every frame before drawing, so the
// gradient keeps up with the ribbon as it moves.
//
// A hovered ribbon keeps its fill, as its nodes do: ECharts takes a ribbon's
// emphasis from lineStyle, which has no fill, so it would lift the color.
export const fadeChordRibbons = (chart: ECharts) =>
  chart
    .getZr()
    .storage.getDisplayList(true)
    .forEach((element) => {
      const ends = ribbonEnds("shape" in element ? element.shape : null)
      if (!ends) return
      const emphasis = element.states.emphasis
      if (emphasis?.style && emphasis.style.fill !== "inherit") {
        emphasis.style = { ...emphasis.style, fill: "inherit" }
      }
      const fill = element.style.fill
      const gradient = fill instanceof graphic.LinearGradient ? fill : null
      const source = gradient ? gradient.colorStops[0]?.color : fill
      if (typeof source !== "string") return
      const [[x, y], [x2, y2]] = ends
      if (
        gradient &&
        [gradient.x, gradient.y, gradient.x2, gradient.y2].every(
          (value, index) => value === [x, y, x2, y2][index]
        )
      ) {
        return
      }
      element.setStyle({
        fill: new graphic.LinearGradient(
          x,
          y,
          x2,
          y2,
          [
            { offset: 0, color: source },
            { offset: 1, color: color.modifyAlpha(source, RIBBON_FADE)! },
          ],
          true
        ),
      })
    })

// A hovered sankey or chord node or link, and its connected group.
export type FlowHover = {
  seriesIndex: number
  dataType: "node" | "edge"
  dataIndex: number
  group: FlowGroup
}

type FlowTarget = {
  seriesIndex: number
  dataType: "node" | "edge"
  dataIndex: number | number[]
  highlightKey: "flow"
  notBlur?: true
}

type FlowAction = {
  type: "highlight" | "downplay"
  batch: FlowTarget[]
}

const flowTargets = (
  hover: FlowHover,
  except: FlowHover | null
): FlowTarget[] =>
  (["node", "edge"] as const).flatMap((dataType) => {
    const kept =
      except?.seriesIndex === hover.seriesIndex ? except.group[dataType] : []
    const dataIndex = hover.group[dataType].filter(
      (index) => !kept.includes(index)
    )
    return dataIndex.length > 0
      ? [
          {
            seriesIndex: hover.seriesIndex,
            dataType,
            dataIndex,
            highlightKey: "flow",
            notBlur: true,
          } as const,
        ]
      : []
  })

// What moves a sankey or chord's emphasis from one hovered group to the
// next. ECharts emphasizes only the hovered node or link; these put the rest
// of its group into the same state in the same frame, under their own key.
// Every highlight or downplay first clears the fading ECharts applies on
// hover, so the highlight leads with the hovered part itself, which fades
// everything outside its group again, as hovering it does. That fading also
// resets the group's emphasis, so the whole group follows, every time; ECharts
// applies the states in the next frame, so the parts both groups share never
// change.
export const flowHighlights = (
  previous: FlowHover | null,
  next: FlowHover | null
): FlowAction[] => {
  const downplay = previous ? flowTargets(previous, next) : []
  const hovered: FlowTarget[] = next
    ? [
        {
          seriesIndex: next.seriesIndex,
          dataType: next.dataType,
          dataIndex: next.dataIndex,
          highlightKey: "flow",
        },
      ]
    : []
  return [
    ...(downplay.length > 0
      ? [{ type: "downplay" as const, batch: downplay }]
      : []),
    ...(next
      ? [
          {
            type: "highlight" as const,
            batch: [...hovered, ...flowTargets(next, null)],
          },
        ]
      : []),
  ]
}

// The drawn streamgraph bands, top to bottom, each with its top and height at
// every month in the chart's pixels. ECharts draws a band as one polygon whose
// shape holds its upper and lower boundary points.
export const streamgraphBands = (
  elements: readonly DrawnElement[],
  times: readonly number[]
) =>
  elements
    .flatMap((element) => {
      const shape: unknown = "shape" in element ? element.shape : undefined
      if (
        !shape ||
        typeof shape !== "object" ||
        !("points" in shape) ||
        !("stackedOnPoints" in shape)
      ) {
        return []
      }
      const upper = shape.points
      const lower = shape.stackedOnPoints
      if (
        !isFiniteNumbers(upper) ||
        !isFiniteNumbers(lower) ||
        upper.length !== times.length * 2 ||
        lower.length !== upper.length
      ) {
        throw new Error("Cannot resolve the native Streamgraph band boundaries")
      }
      return [
        times.map((time, index) => {
          const [x = 0, y0 = 0] = element.transformCoordToGlobal(
            upper[index * 2]!,
            upper[index * 2 + 1]!
          )
          const [, bottom = 0] = element.transformCoordToGlobal(
            lower[index * 2]!,
            lower[index * 2 + 1]!
          )
          return { time, x, y0, height: bottom - y0 }
        }),
      ]
    })
    .sort(
      (a, b) =>
        a
          .flatMap((point, index) => [
            point.y0 - b[index]!.y0,
            point.y0 + point.height - b[index]!.y0 - b[index]!.height,
          ])
          .find((difference) => difference !== 0) ?? 0
    )

export const LINE_PATH_SELECTOR =
  'path[fill="none"][stroke-width="2"][stroke-linejoin="round"]'

export const syncBoxplotAndCandlestickPaint = (container: HTMLDivElement) => {
  container
    .querySelectorAll<SVGPathElement>(
      'svg:not([data-slot]) path[fill]:not([fill="none"])'
    )
    .forEach((path) => {
      path.setAttribute("stroke-linecap", "round")
      path.setAttribute("stroke-linejoin", "round")
      path.style.strokeLinecap = "round"
      path.style.strokeLinejoin = "round"
      // Composite the overlapping fill and stroke once, including during blur transitions.
      path.style.opacity = path.getAttribute("fill-opacity") ?? "1"
      path.style.fillOpacity = "1"
      path.style.strokeOpacity = "1"
    })
}

export const stackLabelFollower = (chart: ECharts, spec: ChartSpec) => {
  const shapes = new Map(
    spec.series.flatMap((series, index) =>
      isStackedBar(series)
        ? [[series.id, seriesGraphic(chart, index)] as const]
        : []
    )
  )
  return (series: string, index: number, element: HTMLElement) => {
    const segment = shapes.get(series)?.(index)
    if (!(segment instanceof graphic.Rect)) return
    const { left, top } = element.style
    const position = () => {
      const { x, y, width, height } = segment.shape
      element.style.left = `${x + width / 2 - PLOT_BLEED}px`
      element.style.top = `${y + height / 2 - PLOT_BLEED}px`
    }
    position()
    chart.on("rendered", position)
    return () => {
      chart.off("rendered", position)
      element.style.left = left
      element.style.top = top
    }
  }
}

export type BoxplotMedianLink = {
  source: unknown
  line: InstanceType<typeof graphic.Polyline>
}

const boxplotSourcePoints = (source: unknown) => {
  if (
    !source ||
    typeof source !== "object" ||
    !("shape" in source) ||
    !source.shape ||
    typeof source.shape !== "object" ||
    !("points" in source.shape) ||
    !Array.isArray(source.shape.points)
  ) {
    return null
  }
  const points = source.shape.points.slice(-2)
  return points.length === 2 &&
    points.every(
      (point) =>
        Array.isArray(point) &&
        point.length >= 2 &&
        point.every((value) => typeof value === "number")
    )
    ? (points as number[][]).map((point) => [...point])
    : null
}

const updateMedian = (line: BoxplotMedianLink["line"], points: number[][]) => {
  if (
    points.some(([x, y], index) => {
      const current = line.shape.points[index]
      return current?.[0] !== x || current?.[1] !== y
    })
  ) {
    line.setShape({ points })
  }
}

export const syncBoxplotMedianMotion = (
  links: ReadonlyMap<number, BoxplotMedianLink>
) =>
  links.forEach(({ source, line }) => {
    const points = boxplotSourcePoints(source)
    if (points) updateMedian(line, points)
  })

export const syncBoxplotMedians = (
  chart: ECharts,
  background: string,
  group: InstanceType<typeof graphic.Group>,
  enabled: boolean,
  hidden: readonly string[],
  previous: ReadonlyMap<number, BoxplotMedianLink>
): ReadonlyMap<number, BoxplotMedianLink> => {
  if (!enabled) {
    previous.forEach(({ line }) => group.remove(line))
    return new Map()
  }
  const model = engineModel(chart)
  const getSeries = model.getSeriesByIndex
  if (typeof getSeries !== "function") {
    throw new Error("Cannot resolve the boxplot series")
  }
  const series: unknown = getSeries.call(model, 0)
  if (
    !series ||
    typeof series !== "object" ||
    !("getData" in series) ||
    typeof series.getData !== "function"
  ) {
    previous.forEach(({ line }) => group.remove(line))
    return new Map()
  }
  const data: unknown = series.getData()
  if (
    !data ||
    typeof data !== "object" ||
    !("count" in data) ||
    typeof data.count !== "function" ||
    !("getName" in data) ||
    typeof data.getName !== "function" ||
    !("getItemGraphicEl" in data) ||
    typeof data.getItemGraphicEl !== "function"
  ) {
    throw new Error("Cannot resolve boxplot native layout")
  }
  const getName = data.getName.bind(data)
  const getGraphic = data.getItemGraphicEl.bind(data)
  const next = new Map<number, BoxplotMedianLink>()

  Array.from({ length: data.count() }, (_, index) => index).forEach((index) => {
    const name = getName(index)
    const source = getGraphic(index)
    if (
      typeof name !== "string" ||
      hidden.includes(name) ||
      !source ||
      typeof source !== "object"
    ) {
      return
    }
    const points = boxplotSourcePoints(source)
    if (!points) return
    const existing = previous.get(index)
    if (existing) {
      const { line } = existing
      if (line.style.stroke !== background)
        line.setStyle({ stroke: background })
      updateMedian(line, points)
      next.set(index, { source, line })
      return
    }
    const link: BoxplotMedianLink = {
      source,
      line: new graphic.Polyline({
        silent: true,
        z: 101,
        shape: { points },
        style: {
          fill: "none",
          stroke: background,
          strokeOpacity: 1,
          lineWidth: 2,
          lineCap: "square",
          lineJoin: "round",
        },
      }),
    }
    group.add(link.line)
    next.set(index, link)
  })

  previous.forEach((link, index) => {
    if (!next.has(index)) group.remove(link.line)
  })
  return next
}

type CursorSymbol = Pick<
  InstanceType<typeof graphic.Circle>,
  "style" | "stopAnimation" | "animateTo"
> & { setStyle(style: { opacity: number }): void }
const isCursorSymbol = (symbol: unknown): symbol is CursorSymbol =>
  typeof symbol === "object" &&
  symbol !== null &&
  "style" in symbol &&
  typeof symbol.style === "object" &&
  symbol.style !== null &&
  "setStyle" in symbol &&
  typeof symbol.setStyle === "function" &&
  "stopAnimation" in symbol &&
  typeof symbol.stopAnimation === "function" &&
  "animateTo" in symbol &&
  typeof symbol.animateTo === "function"

const dotFadeScope = "line-cursor-emphasis"
const dotFadeTarget = new WeakMap<CursorSymbol, number>()

// The hover dots ECharts draws on each line at the cursor's category.
export const syncLineCursorDots = (
  model: Record<string, unknown>,
  activeItem: string | null,
  timing?: MotionTiming
) => {
  // ECharts stores its temporary axis-pointer symbols on the owning series.
  if (typeof model.eachSeries !== "function") {
    throw new Error("Cannot resolve the chart model for line cursor dots")
  }
  model.eachSeries(
    (series: { type: string; name: string; getData(): unknown }) => {
      if (series.type !== "series.line") return
      const data = series.getData()
      if (
        typeof data !== "object" ||
        data === null ||
        !("eachItemGraphicEl" in data) ||
        typeof data.eachItemGraphicEl !== "function"
      ) {
        throw new Error("Cannot resolve the line series cursor dots")
      }
      const hide = activeItem !== null && series.name !== activeItem
      data.eachItemGraphicEl((dot: unknown) => {
        if (!(dot instanceof graphic.Group)) {
          throw new Error("Cannot resolve the line cursor symbol")
        }
        const symbol = dot.childAt(0)
        if (!isCursorSymbol(symbol)) {
          throw new Error("Cannot resolve the line cursor symbol path")
        }
        const opacity = hide ? 0 : 1
        const previous = dotFadeTarget.get(symbol)
        if (
          previous === opacity &&
          (timing ||
            (symbol.style.opacity === opacity && Boolean(dot.ignore) === hide))
        ) {
          return
        }
        dotFadeTarget.set(symbol, opacity)
        symbol.stopAnimation(dotFadeScope)
        const finish = () => {
          symbol.setStyle({ opacity })
          if (Boolean(dot.ignore) !== hide) dot.attr("ignore", hide)
        }
        if (
          !timing ||
          previous === undefined ||
          symbol.style.opacity === opacity
        ) {
          finish()
          return
        }
        if (dot.ignore) dot.show()
        symbol.animateTo(
          { style: { opacity } },
          { ...timing, scope: dotFadeScope, done: finish }
        )
      })
    }
  )
}

// Whether a native path's fill is this opaque color, however it is written.
export const sameColor = (fill: string | null, expected: string) => {
  const actual = color.parse(fill ?? "")
  const target = color.parse(expected)
  return Boolean(
    actual &&
    target &&
    actual.slice(0, 3).every((channel, index) => channel === target[index])
  )
}

// Hit-test the native curves without adding painted paths or changing their stroke.
export const linePathAtPoint = (
  container: HTMLDivElement,
  context: CanvasRenderingContext2D,
  clientX: number,
  clientY: number
) => {
  if (!plotPointAt(container, clientX, clientY)) {
    return null
  }
  context.lineCap = "round"
  context.lineJoin = "round"
  const hitWidth = (shape: Path2D, min: number, max: number): number => {
    if (max - min < 0.05) {
      return max
    }
    const width = (min + max) / 2
    context.lineWidth = width
    return context.isPointInStroke(shape, clientX, clientY)
      ? hitWidth(shape, min, width)
      : hitWidth(shape, width, max)
  }
  return (
    [...container.querySelectorAll<SVGPathElement>("[data-chart-line]")]
      .flatMap((path) => {
        const transform = path.getScreenCTM()
        if (!transform) {
          return []
        }
        const shape = new Path2D()
        shape.addPath(new Path2D(path.getAttribute("d") ?? ""), transform)
        context.lineWidth = 12
        return context.isPointInStroke(shape, clientX, clientY)
          ? [{ path, width: hitWidth(shape, 0, 12) }]
          : []
      })
      .sort((a, b) => a.width - b.width)[0]?.path ?? null
  )
}

export type WithoutClickable<T> = T extends unknown
  ? Omit<T, "clickable">
  : never
