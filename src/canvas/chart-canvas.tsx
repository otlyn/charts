"use client"
import { ownerDocument, ownerWindow } from "@base-ui/utils/owner"
import { useMergedRefs } from "@base-ui/utils/useMergedRefs"
import { useIsoLayoutEffect } from "@base-ui/utils/useIsoLayoutEffect"
import { visuallyHidden } from "@base-ui/utils/visuallyHidden"
import { graphic, type ECharts } from "echarts/core"
import * as React from "react"
import { flushSync } from "react-dom"
import {
  axisPointerHighlights,
  engineModel,
  finishParallelBrush,
  type ParallelBrush,
  readAxisGeometry,
  setParallelBrush,
  stepParallelBrush,
} from "../utils/chart-axis-geometry.js"
import {
  axisHighlightsAtPoint,
  keyboardAction,
  keyboardTargets,
  type AxisHighlight,
  type AxisLabelInteraction,
} from "../utils/chart-axis-hover.js"
import {
  AREA_FILL_SELECTOR,
  areaPathAtPoint,
  useAreaClipping,
} from "../utils/chart-area-clip.js"
import {
  clearSeriesOutros,
  prepareLineAreaPeerFade,
  prepareLineAreaRestores,
  prepareStackedAreaIntros,
  syncSeriesOutros,
} from "../utils/chart-series-outro.js"
import {
  prepareLineStrokes,
  withoutLineStrokeWipe,
} from "../utils/chart-line-motion.js"
import {
  crispLinePosition,
  flowGroup,
  isCartesianFamily,
  type FlowSeriesOption,
  STREAMGRAPH_INSET,
  streamgraphCursorDots,
  streamgraphStretch,
  streamgraphTimes,
} from "../utils/chart-families.js"
import {
  anyClickable,
  barLayout,
  chartOption,
  chartScene,
  clickedItem,
  hoveredItem,
  isStackedBar,
  legendEmphasis,
  namesSide,
  paletteColor,
  PLOT_BLEED,
  plotFill,
  plotFillItems,
  plotLineItems,
  seriesInputId,
  sizeKey,
  tooltipPayload,
  visibleItems,
  withAnimationPolicy,
  type ChartBarLayout,
  type ChartLayout,
  type ChartOption,
  type ChartOrientation,
  type ChartSpec,
  type EventParams,
} from "../utils/chart-options.js"
import {
  chartMotion,
  IMMEDIATE,
  INIT_MOTION,
  LEGEND_MOTION,
} from "../utils/chart-motion.js"
import {
  emphasizeTreemap,
  startTreemapEntry,
  treemapBranch,
  treemapLabelFollower,
} from "../utils/chart-treemap.js"
import {
  clearSunburstExits,
  drawnSunburst,
  moveSunburstBranches,
  type SunburstExits,
} from "../utils/chart-sunburst.js"
import { echarts, readChartTheme } from "../utils/chart-theme.js"
import {
  areaClickParams,
  axisPointerValues,
  clearClosingSlices,
  ClickParams,
  type ClosingSlices,
  continueSliceEdges,
  DrawnSlice,
  drawnSlices,
  fadeChordRibbons,
  flowHighlights,
  type FlowHover,
  itemAtPath,
  layerCursor,
  LINE_PATH_SELECTOR,
  linePathAtPoint,
  moveSliceEdges,
  NO_SLICE_MOVES,
  pointIndex,
  restoreSliceHoverTiming,
  sameColor,
  stackLabelFollower,
  streamgraphBands,
  syncLineCursorDots,
  syncRadarPaths,
  syncBoxplotMedians,
  syncBoxplotMedianMotion,
  syncBoxplotAndCandlestickPaint,
  type BoxplotMedianLink,
} from "../utils/chart-runtime.js"
import {
  loadingAttributes,
  measureChartCenters,
  useChartContext,
  type ChartLoadingStatus,
} from "../root/chart-root-context.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"
import { chartBleed } from "./chart-canvas-css-vars.js"

// A lone sankey's links, faded as area and radar fills are.
const flowFill = ({ series }: ChartSpec) =>
  series.length === 1 && series[0]?.family?.type === "sankey" ? "sankey" : null

const releaseFocus =
  (id: string) =>
  (current: AxisLabelInteraction): AxisLabelInteraction =>
    current.focus?.id === id ? { ...current, focus: null } : current

// Base UI lowercases unmapped state keys, so multi-word keys are mapped.
const canvasAttributes = {
  ...loadingAttributes,
  allHidden: (value: boolean) => (value ? { "data-all-hidden": "" } : null),
  barLayout: (value: ChartBarLayout | null) =>
    value ? { "data-bar-layout": value } : null,
}
export type ChartCanvasState = {
  layout: ChartLayout
  loadingStatus: ChartLoadingStatus
  allHidden: boolean
  clickable: boolean
  fill:
    | "area"
    | "outlined-area"
    | "overlapping-area"
    | "radar"
    | "line"
    | "sankey"
    | null
  axis: boolean
  clipped: boolean
  streamgraph: boolean
  /** The direction the chart's bars run in. */
  orientation: ChartOrientation
  /** How a cartesian chart's bars are arranged; `null` without bars. */
  barLayout: ChartBarLayout | null
}

export type ChartCanvasProps = PartProps<"div", ChartCanvasState> & {
  /**
   * Clips area gradients and hover emphasis to legend-ordered bands, with
   * earlier series taking priority where areas overlap.
   */
  clipAreaOverlaps?: boolean
  outlineAreaOverlaps?: boolean
  /** Called when the chart starts loading and once its series are drawn. */
  onLoadingStatusChange?: (status: ChartLoadingStatus) => void
}
export /**
 * The drawing surface and its engine lifecycle. Place it in `<Chart.Plot>`.
 * With a tooltip and category labels, it is a tab stop: arrow keys, Home and
 * End move between categories in drawn order and show their tooltip; Escape
 * hides it.
 * Renders a `<div>` element.
 */
function ChartCanvas({
  children,
  clipAreaOverlaps = false,
  outlineAreaOverlaps = false,
  onLoadingStatusChange,
  ...props
}: ChartCanvasProps) {
  const {
    spec,
    themeKey,
    setCanvas,
    layout,
    allHidden,
    hasStackLabels,
    disableAnimation,
    store,
    size,
    setSize,
    centerRefs,
    axisGeometry,
    formatValue,
    setAxisGeometry,
    loadingStatus,
    setLoadingStatus,
    legendItem,
    plotItem,
    setPlotItem,
    setAxisHighlights,
    axisLabelInteraction,
    setAxisLabelInteraction,
    drawClock,
  } = useChartContext()
  const axisGeometryKeyRef = React.useRef("")
  const publishAxisHighlights = React.useEffectEvent(
    (next: readonly AxisHighlight[]) => {
      setAxisHighlights((previous) =>
        previous.length === next.length &&
        previous.every(
          (target, index) =>
            target.side === next[index]?.side &&
            target.value === next[index]?.value &&
            target.index === next[index]?.index &&
            target.dimension === next[index]?.dimension
        )
          ? previous
          : next
      )
    }
  )
  const publishAxisGeometry = React.useEffectEvent(
    (chart: ECharts, synchronous = false) => {
      // Keep label space reserved so restoring the axes doesn't resize and stop entry.
      if (allHidden) return
      const geometry =
        layout === "specialized" ? readAxisGeometry(chart, spec) : null
      const key = JSON.stringify(geometry)
      if (axisGeometryKeyRef.current === key) return
      axisGeometryKeyRef.current = key
      if (synchronous) flushSync(() => setAxisGeometry(geometry))
      else setAxisGeometry(geometry)
    }
  )
  const handleAxesFrame = React.useEffectEvent((chart: ECharts) => {
    syncBoxplotMedianMotion(medianLinksRef.current)
    const family = spec.series[0]?.family
    if (family?.type === "heatmap" || family?.type === "custom") {
      publishAxisGeometry(chart, true)
    }
    if (spec.series.some((series) => series.family?.type === "chord")) {
      fadeChordRibbons(chart)
    }
  })
  const containerRef = React.useRef<HTMLDivElement>(null)
  const mergedContainerRef = useMergedRefs<HTMLDivElement>(
    containerRef,
    setCanvas
  )
  const chartRef = React.useRef<ECharts | null>(null)
  const lineHitContextRef = React.useRef<CanvasRenderingContext2D | null>(null)
  const pointerRef = React.useRef<{ x: number; y: number } | null>(null)
  const labelPointerRef = React.useRef<{ x: number; y: number } | null>(null)
  const cursorDotsRef = React.useRef<InstanceType<typeof graphic.Group> | null>(
    null
  )
  const cursorDotKeyRef = React.useRef<string | null>(null)
  const cursorTargetRef = React.useRef<number | null>(null)
  const medianLinesRef = React.useRef<InstanceType<
    typeof graphic.Group
  > | null>(null)
  const medianBackgroundRef = React.useRef<string | null>(null)
  const medianLinksRef = React.useRef<ReadonlyMap<number, BoxplotMedianLink>>(
    new Map()
  )
  const streamgraphIndex = spec.series.findIndex(
    ({ family }) => family?.type === "themeRiver"
  )
  const streamgraph = streamgraphIndex !== -1
  const familyType = spec.series[0]?.family?.type
  const parallel = familyType === "parallel"
  const [brushing, setBrushing] = React.useState(false)
  const fixedSeparators = spec.series.some(
    ({ family }) =>
      family?.type === "map" ||
      family?.type === "pile" ||
      family?.type === "funnel"
  )
  const cartesianCanvas =
    layout === "cartesian" || isCartesianFamily(spec.series[0]?.family)
  // Cartesian lines and points draw to the plot's edges, so the canvas
  // extends past them; see chartBleed.
  const bleed = cartesianCanvas ? PLOT_BLEED : 0
  const area = plotFill(spec) === "area"
  const radar = layout === "radar"
  const clippedArea = clipAreaOverlaps && area
  const outlinedArea = outlineAreaOverlaps && area && !clippedArea
  const areaMode = clippedArea
    ? "overlapping-area"
    : outlinedArea
      ? "outlined-area"
      : null
  const lineHover =
    radar ||
    (layout === "cartesian" &&
      (outlinedArea || !plotFill(spec)) &&
      plotLineItems(spec).length > 0)
  const areaClipping = useAreaClipping(containerRef, clippedArea)
  const sliceLayout = layout === "pie"
  const treemap = spec.series[0]?.family?.type === "treemap"
  const treemapLegend = treemap ? treemapBranch(spec, legendItem) : null
  const treemapActive =
    treemapLegend ?? (treemap ? treemapBranch(spec, plotItem) : null)
  const treemapSourceRef = React.useRef(false)
  const sliceMovesRef = React.useRef(NO_SLICE_MOVES)
  const closingSlicesRef = React.useRef<ClosingSlices>(new Map())
  const sunburstExitsRef = React.useRef<SunburstExits>(new Map())
  const restoreLegendMotionRef = React.useRef<(() => void) | null>(null)
  const resumingSlicesRef = React.useRef(false)
  const appliedRef = React.useRef<{
    chart: ECharts
    scene: string
    inputs: string
    allHidden: boolean
    animationDisabled: boolean
    spec: ChartSpec
  } | null>(null)
  const revision = JSON.stringify(spec)
  const scene = chartScene(spec)
  const resized = sizeKey(spec, size)
  const clickable = anyClickable(spec)

  const partHandlers = (kind: "series" | "tooltip") =>
    store
      .getSnapshot()
      .filter(({ entry }) => entry.kind === kind)
      .map((part) => ({ part, handlers: store.handlers(part.id) }))

  const pointerTime = React.useEffectEvent(() => {
    const chart = chartRef.current
    const pointer = labelPointerRef.current ?? pointerRef.current
    if (!streamgraph || !chart || !pointer) {
      return undefined
    }
    const position: unknown = chart.convertFromPixel(
      { seriesIndex: streamgraphIndex },
      [pointer.x, pointer.y]
    )
    const time: unknown = Array.isArray(position) ? position[0] : position
    if (typeof time !== "number" || !Number.isFinite(time)) {
      throw new Error("Cannot resolve the Streamgraph pointer time")
    }
    return time
  })

  const showTooltip = React.useEffectEvent((params: unknown) => {
    const show = partHandlers("tooltip")
      .map(({ handlers }) => handlers?.showTooltip)
      .find(Boolean)

    return show ? show(tooltipPayload(spec, params, pointerTime())) : ""
  })

  const hitStroke = (container: HTMLDivElement, x: number, y: number) => {
    const context =
      lineHitContextRef.current ??
      ownerDocument(container).createElement("canvas").getContext("2d")
    if (!context) throw new Error("Cannot create the line hit-test context")
    lineHitContextRef.current = context
    return linePathAtPoint(container, context, x, y)
  }

  const handleClick = React.useEffectEvent((params: ClickParams) => {
    const chart = chartRef.current
    const click =
      clippedArea || outlinedArea
        ? areaClickParams(
            spec,
            containerRef.current,
            params,
            outlinedArea ? hitStroke : undefined
          )
        : params
    if (!click) {
      return
    }
    const clicked =
      chart &&
      clickedItem(
        spec,
        {
          ...click,
          dataIndex: pointIndex(chart, spec, click),
        },
        pointerTime()
      )
    const handler = partHandlers("series").find(
      ({ part }) =>
        part.entry.kind === "series" &&
        seriesInputId(part.entry.input) === clicked?.series.id
    )?.handlers?.onItemClick

    if (clicked && handler) {
      handler(
        clicked,
        click.event?.event ??
          new (ownerWindow(containerRef.current).Event)("click")
      )
    }
  })

  // Centers interior cartesian cursors on the data and keeps their whole 1px
  // stroke inside the plot at either edge. The offset is derived from the
  // target point rather than the drawn position, so it holds steady while
  // ECharts slides the cursor between points.
  const alignCursor = React.useEffectEvent(() => {
    const chart = chartRef.current
    const container = containerRef.current
    const target = cursorTargetRef.current
    if (!chart || !container || layout !== "cartesian" || target === null) {
      return
    }
    const horizontal = spec.orientation === "horizontal"
    const pixel = chart.convertToPixel(
      horizontal ? { yAxisIndex: 0 } : { xAxisIndex: 0 },
      target
    )
    if (typeof pixel !== "number" || !Number.isFinite(pixel)) {
      throw new Error("Cannot resolve the chart cursor position")
    }
    const bounds = container.getBoundingClientRect()
    const extent = horizontal ? bounds.height : bounds.width
    const center = Math.max(
      PLOT_BLEED + 0.5,
      Math.min(extent - PLOT_BLEED - 0.5, pixel)
    )
    const offset = center - crispLinePosition(pixel)
    container
      .querySelectorAll<SVGPathElement>("path[stroke-dasharray]")
      .forEach((path) => {
        path.style.translate = horizontal ? `0 ${offset}px` : `${offset}px 0`
      })
  })

  const showStreamgraphDots = React.useEffectEvent((time?: number) => {
    const chart = chartRef.current
    const container = containerRef.current
    const group = cursorDotsRef.current
    if (!streamgraph || !spec.tooltip || !chart || !container || !group) {
      return
    }
    if (time === undefined) {
      group.removeAll()
      cursorDotKeyRef.current = null
      return
    }
    const key = JSON.stringify([time, plotItem, revision, themeKey, resized])
    if (cursorDotKeyRef.current === key) {
      return
    }
    const input = spec.series[streamgraphIndex]?.family
    if (input?.type !== "themeRiver") {
      throw new Error("Cannot resolve the Streamgraph cursor series")
    }
    const items = visibleItems(spec)
    const times = streamgraphTimes(input.data, spec)
    const monthIndex = times.indexOf(time)
    if (monthIndex < 0) {
      throw new Error("Cannot resolve the snapped Streamgraph month")
    }
    const bands = streamgraphBands(
      chart.getZr().storage.getDisplayList(true),
      times
    )
    if (bands.length !== items.length) {
      throw new Error(
        "Cannot associate the native Streamgraph bands with their legend"
      )
    }
    const points = bands.map((band, layer) => ({
      ...band[monthIndex]!,
      name: items[layer]!.id,
    }))
    const dots = streamgraphCursorDots(
      plotItem === null ? items : items.filter(({ id }) => id === plotItem),
      points,
      time
    )
    const theme = readChartTheme(container, spec.series)
    group.removeAll()
    dots.forEach(({ x, y, color }) =>
      group.add(
        new graphic.Circle({
          silent: true,
          // Above the bands, gridlines and cursor (z 4), as line dots are.
          z: 5,
          // ECharts' native line hover symbol: an emptyCircle of size 6,
          // scaled 1.1 on emphasis.
          shape: { cx: x, cy: y, r: 3.3 },
          style: {
            fill: "#fff",
            stroke: paletteColor(theme, color),
            lineWidth: 2,
          },
        })
      )
    )
    cursorDotKeyRef.current = key
  })

  const handleAxisPointer = React.useEffectEvent((event: unknown) => {
    const axes = axisPointerValues(event)
    const chart = chartRef.current
    if (chart) {
      layerCursor(chart)
      publishAxisHighlights(allHidden ? [] : axisPointerHighlights(chart, axes))
    }
    if (layout === "cartesian") {
      const dimension = spec.orientation === "horizontal" ? "y" : "x"
      cursorTargetRef.current =
        axes.find(({ axisDim }) => axisDim === dimension)?.value ?? null
      alignCursor()
      return
    }
    if (streamgraph) {
      const time = axes.find(({ axisDim }) => axisDim === "single")?.value
      cursorTargetRef.current = time ?? null
      showStreamgraphDots(time)
    }
  })

  const handleRendered = React.useEffectEvent(() => {
    const chart = chartRef.current
    if (
      !chart ||
      chart.getWidth() <= 0 ||
      chart.getHeight() <= 0 ||
      spec.series.length === 0
    ) {
      return
    }
    areaClipping.sync()
    const container = containerRef.current
    const items = plotLineItems(spec)
    container
      ?.querySelectorAll(LINE_PATH_SELECTOR)
      .forEach((path, index) =>
        path.toggleAttribute("data-chart-line", radar || Boolean(items[index]))
      )
    alignCursor()
    // A cursor ECharts has just created first appears here.
    if (chartRef.current) {
      layerCursor(chartRef.current)
      if (radar && container) {
        syncRadarPaths(chartRef.current, container)
      }
      const family = spec.series[0]?.family?.type
      if (parallel && container) {
        const brushes = container.querySelectorAll<SVGPathElement>(
          'path[transform][stroke]:not([fill="none"])'
        )
        brushes.forEach((path) => path.setAttribute("data-parallel-brush", ""))
        const brushPositions = Array.from(
          brushes,
          (path) => path.transform.baseVal.getItem(0).matrix.e
        )
        container
          .querySelectorAll<SVGPathElement>(
            'path[stroke-linecap="round"][fill="none"]:not([stroke-width])'
          )
          .forEach((path) => {
            const x = path.getBBox().x
            path.toggleAttribute(
              "data-axis-brushed",
              brushPositions.some((position) => Math.abs(position - x) <= 1)
            )
          })
        if (brushes.length && !brushing) {
          publishAxisHighlights([])
          setPlotItem(null)
        }
        setBrushing(brushes.length > 0)
        const trips = spec.series.flatMap(({ id, family }) =>
          family?.type === "parallel" && !spec.hidden.includes(id)
            ? family.data.map(() => id)
            : []
        )
        container
          .querySelectorAll('path[fill="none"][stroke-width="2"]')
          .forEach((path, index) => {
            const id = trips[index]
            if (id === undefined)
              throw new Error("Cannot associate parallel path with its series")
            path.setAttribute("data-chart-item", id)
            path.toggleAttribute("data-chart-line", true)
          })
      }
      if (container && (family === "boxplot" || family === "candlestick")) {
        syncBoxplotAndCandlestickPaint(container)
      }
      if (medianBackgroundRef.current !== null && medianLinesRef.current) {
        medianLinksRef.current = syncBoxplotMedians(
          chartRef.current,
          medianBackgroundRef.current,
          medianLinesRef.current,
          family === "boxplot",
          spec.hidden,
          medianLinksRef.current
        )
      }
    }
    setLoadingStatus("loaded")
  })
  const handlePlotHover = React.useEffectEvent((params: EventParams) => {
    if (parallel && brushing) return
    if ((!spec.tooltip || layout !== "cartesian") && !streamgraph) {
      publishAxisHighlights(axisHighlightsAtPoint(spec, params))
    }
    if (!area && !lineHover) {
      setPlotItem(hoveredItem(spec, params))
    }
  })
  const handlePlotLeave = React.useEffectEvent(() => {
    if ((!spec.tooltip || layout !== "cartesian") && !streamgraph) {
      publishAxisHighlights([])
    }
    if (!area && !lineHover) {
      setPlotItem(null)
    }
  })
  // The sankey or chord group last emphasized; see flowHighlights.
  const flowHoverRef = React.useRef<FlowHover | null>(null)
  const flowLeaveRef = React.useRef(false)
  const emphasizeFlow = (chart: ECharts, next: FlowHover | null) => {
    const previous = flowHoverRef.current
    flowHoverRef.current = next
    flowHighlights(previous, next).forEach((action) =>
      chart.dispatchAction(action)
    )
  }
  const handleFlowOver = React.useEffectEvent(
    (params: EventParams & { seriesIndex?: number }) => {
      const chart = chartRef.current
      const { seriesIndex, dataType, dataIndex } = params
      const series =
        chart && seriesIndex !== undefined
          ? (chart.getOption().series as readonly FlowSeriesOption[])[
              seriesIndex
            ]
          : undefined
      if (
        !chart ||
        !series ||
        seriesIndex === undefined ||
        dataIndex === undefined ||
        (dataType !== "node" && dataType !== "edge") ||
        !["sankey", "chord"].includes((series as { type?: string }).type ?? "")
      ) {
        return
      }
      flowLeaveRef.current = false
      emphasizeFlow(chart, {
        seriesIndex,
        dataType,
        dataIndex,
        group: flowGroup(series, dataType, dataIndex),
      })
    }
  )
  // Moving from one part to the next, ECharts reports leaving the first
  // before entering the second, sometimes a frame later across the gap or a
  // label between them; waiting a frame keeps their shared parts emphasized
  // throughout. The next frame's pointer events come before its callbacks.
  const handleFlowOut = React.useEffectEvent(() => {
    flowLeaveRef.current = true
    ownerWindow(containerRef.current).requestAnimationFrame(() => {
      const chart = chartRef.current
      if (flowLeaveRef.current && chart && !chart.isDisposed()) {
        flowLeaveRef.current = false
        emphasizeFlow(chart, null)
      }
    })
  })

  const reportLoadingStatus = React.useEffectEvent(
    (status: ChartLoadingStatus) => onLoadingStatusChange?.(status)
  )

  const draw = React.useEffectEvent(() => {
    const container = containerRef.current
    const chart = chartRef.current

    // Parts register in layout effects; until the series have, there is
    // nothing to draw, and drawing nothing first would skip the entry
    // animation.
    if (!container || !chart || spec.series.length === 0) {
      return
    }

    // The axes and legend render with the series, after ECharts measured the
    // container; resizing later would cut the entry animation short.
    if (
      container.clientWidth !== chart.getWidth() ||
      container.clientHeight !== chart.getHeight()
    ) {
      chart.resize()
    }

    const theme = readChartTheme(container, spec.series)
    medianBackgroundRef.current = theme.background
    spec.series.forEach(({ family }) => {
      if (family?.type === "map") {
        echarts.registerMap(family.map.name, family.map.geoJSON)
      }
    })
    const center = measureChartCenters(centerRefs.current)
    const drawnSize = {
      width: chart.getWidth(),
      height: chart.getHeight(),
      ...(center && { center: { width: center.width, height: center.height } }),
    }
    if (drawnSize.width <= 0 || drawnSize.height <= 0) return
    if (
      size.width !== drawnSize.width ||
      size.height !== drawnSize.height ||
      size.center?.width !== drawnSize.center?.width ||
      size.center?.height !== drawnSize.center?.height
    ) {
      setSize(drawnSize)
    }
    const inputs = JSON.stringify([
      revision,
      theme,
      sizeKey(spec, drawnSize, theme.barRadius),
    ])
    const previous =
      appliedRef.current?.chart === chart ? appliedRef.current : undefined

    // Hydration and theme-class changes rerun this without changing anything
    // drawn; setting the same option again would replace the entry animation
    // with ECharts' shorter update animation.
    const disabling = disableAnimation && !previous?.animationDisabled
    const resuming = previous?.animationDisabled === true && !disableAnimation
    const unchanged = previous?.scene === scene && previous.inputs === inputs
    if (unchanged && !disabling && !resuming) return
    publishAxisHighlights([])
    setAxisLabelInteraction((current) =>
      current.hover || current.focus ? { hover: null, focus: null } : current
    )

    // Replace a changed scene atomically, dropping incompatible coordinates
    // and removed series without drawing an intermediate empty scene.
    const restoringItems = previous?.spec.hidden.some(
      (id) => !spec.hidden.includes(id)
    )
    const resumeWithoutReplay = resuming && unchanged
    const restoringFromEmpty = Boolean(
      previous?.allHidden && !allHidden && !parallel
    )
    const immediate = disableAnimation || resumeWithoutReplay
    const visibilityChanged =
      restoringItems ||
      spec.hidden.some((id) => !previous?.spec.hidden.includes(id))
    const motion = immediate ? IMMEDIATE : LEGEND_MOTION
    const reset = previous?.scene !== scene || restoringFromEmpty
    const entryTiming =
      !reset && visibilityChanged && layout === "specialized"
        ? chartMotion.legend
        : chartMotion.init
    const sunburstToggle =
      spec.series[0]?.family?.type === "sunburst" &&
      !reset &&
      Boolean(visibilityChanged) &&
      !allHidden
    const sunburstBefore =
      sunburstToggle && !immediate
        ? drawnSunburst(chart, sunburstExitsRef.current)
        : undefined
    cursorDotsRef.current?.removeAll()
    cursorDotKeyRef.current = null
    if (streamgraph) cursorTargetRef.current = null
    const slicesBefore: ReadonlyMap<string, DrawnSlice> =
      previous && !reset && !immediate ? drawnSlices(chart) : new Map()
    const startOutros =
      !reset && !immediate && (layout === "cartesian" || radar)
        ? syncSeriesOutros(chart, container, previous?.spec, spec, motion)
        : undefined
    const lineAreaPeerFade =
      !immediate && layout === "cartesian" && previous?.scene === scene
        ? prepareLineAreaPeerFade(container, previous.spec, spec, motion)
        : undefined
    const stackIntros =
      !immediate &&
      !reset &&
      layout === "cartesian" &&
      previous?.scene === scene &&
      restoringItems
        ? prepareStackedAreaIntros(
            chart,
            container,
            previous.spec,
            spec,
            motion
          )
        : undefined
    const lineAreaRestores =
      !immediate &&
      !reset &&
      layout === "cartesian" &&
      previous?.scene === scene &&
      restoringItems
        ? prepareLineAreaRestores(container, previous.spec, spec, motion)
        : undefined
    if (reset || immediate) {
      clearClosingSlices(closingSlicesRef.current)
      clearSeriesOutros(container)
    }
    if (!sunburstBefore) clearSunburstExits(chart, sunburstExitsRef.current)
    // notMerge replaces options but can reuse series views and their update animations.
    if ((disabling && previous) || restoringFromEmpty) chart.clear()
    const baseOption = chartOption(
      spec,
      theme,
      drawnSize,
      (params) => showTooltip(params),
      motion,
      entryTiming
    )
    const stackedOption = stackIntros?.withWipeTiming(baseOption) ?? baseOption
    const seriesOption = withoutLineStrokeWipe(
      lineAreaRestores?.withRestoreTiming(stackedOption) ?? stackedOption
    )
    const toggleSliceEmphasis =
      sliceLayout &&
      previous &&
      !reset &&
      !immediate &&
      legendItem !== null &&
      previous.spec.hidden.includes(legendItem) !==
        spec.hidden.includes(legendItem)
    // ECharts reapplies the active slice's emphasis when motion resumes.
    resumingSlicesRef.current = sliceLayout && resumeWithoutReplay
    const syncSliceEmphasis = toggleSliceEmphasis || resumingSlicesRef.current
    const reducedMotion = syncSliceEmphasis
      ? ownerWindow(container).matchMedia("(prefers-reduced-motion: reduce)")
          .matches
      : false
    const option = sliceLayout
      ? {
          ...seriesOption,
          stateAnimation: syncSliceEmphasis
            ? {
                duration: reducedMotion ? 0 : motion.duration,
                easing: motion.easing as NonNullable<
                  ChartOption["stateAnimation"]
                >["easing"],
              }
            : chartMotion.hover,
        }
      : seriesOption
    const startLineStrokes =
      !immediate && (layout === "cartesian" || radar)
        ? prepareLineStrokes(
            chart,
            container,
            spec,
            reset ? undefined : previous?.spec
          )
        : undefined
    chart.setOption(
      disableAnimation || previous?.animationDisabled
        ? withAnimationPolicy(
            option,
            disableAnimation,
            resumeWithoutReplay && layout === "specialized"
          )
        : option,
      {
        notMerge:
          reset ||
          disabling ||
          (layout === "specialized" && !parallel && (!treemap || allHidden)),
        ...(parallel && { replaceMerge: ["series", "parallelAxis"] }),
      }
    )
    if (familyType === "sankey" && !allHidden && !immediate) {
      chart.getZr().storage.traverse((mark) => {
        if (!(mark instanceof graphic.Rect) || !mark.parent?.getClipPath())
          return
        const label = mark.getTextContent()
        if (!label) return
        // ECharts wipes the entire flow group, including its attached node labels.
        label.ignoreClip = true
        label.setStyle({ opacity: 1 })
        label.animateFrom({ style: { opacity: 0 } }, entryTiming)
      })
    }
    if (treemap && reset && !allHidden && !immediate) {
      startTreemapEntry(chart, spec, chartMotion.init)
    }
    lineAreaPeerFade?.()
    startOutros?.()
    stackIntros?.start()
    lineAreaRestores?.start()
    startLineStrokes?.()
    if (sunburstBefore) {
      moveSunburstBranches(
        chart,
        sunburstBefore,
        sunburstExitsRef.current,
        chartMotion.legend
      )
    }
    sliceMovesRef.current = moveSliceEdges(
      chart,
      slicesBefore,
      motion,
      closingSlicesRef.current
    )
    if (syncSliceEmphasis) restoreSliceHoverTiming(chart)
    publishAxisGeometry(chart)

    // Hiding the last item leaves nothing under the pointer to describe, but
    // ECharts keeps the tooltip, axis pointer and hover highlight until the
    // pointer moves.
    if (previous && !previous.allHidden && allHidden) {
      chart.setOption({ tooltip: { hideDelay: 0 } })
      chart.dispatchAction({ type: "hideTip" })
      chart.dispatchAction({ type: "downplay" })
    }

    appliedRef.current = {
      chart,
      scene,
      inputs,
      allHidden,
      animationDisabled: disableAnimation,
      spec,
    }
    // ECharts started its update animation's clock while setting the option.
    const labelMotion = treemap && reset && !immediate ? INIT_MOTION : motion
    drawClock.tick({
      time: performance.now(),
      duration: labelMotion.duration,
      easing: labelMotion.css,
      ...(!reset &&
        !immediate &&
        !allHidden &&
        spec.series.some(isStackedBar) && {
          followStackLabel: stackLabelFollower(chart, spec),
        }),
      ...(treemap &&
        !allHidden &&
        !immediate && {
          followTreemapLabel: treemapLabelFollower(chart, spec),
        }),
    })
  })

  const handleHoverState = React.useEffectEvent(() => {
    const chart = chartRef.current
    if (chart && sliceLayout) {
      continueSliceEdges(chart, sliceMovesRef.current)
    }
  })

  const labelInteraction =
    axisLabelInteraction.hover ?? axisLabelInteraction.focus
  const syncAxisLabelInteraction = React.useEffectEvent(() => {
    const chart = chartRef.current
    const target = labelInteraction?.target
    if (
      !chart ||
      !target ||
      target.kind === "parallel" ||
      allHidden ||
      !spec.tooltip
    )
      return
    if (target.kind === "axis") {
      const pixel: unknown = chart.convertToPixel(
        target.axisDim === "single"
          ? { seriesIndex: 0 }
          : target.axisDim === "x"
            ? { xAxisIndex: 0 }
            : { yAxisIndex: 0 },
        target.value
      )
      const x = Array.isArray(pixel)
        ? pixel[0]
        : target.axisDim === "x"
          ? pixel
          : chart.getWidth() / 2
      const y = Array.isArray(pixel)
        ? pixel[1]
        : target.axisDim === "y"
          ? pixel
          : chart.getHeight() / 2
      if (
        typeof x !== "number" ||
        typeof y !== "number" ||
        !Number.isFinite(x) ||
        !Number.isFinite(y)
      ) {
        throw new Error("Otlyn Charts: Cannot resolve the hovered axis label.")
      }
      labelPointerRef.current = { x, y }
      chart.dispatchAction({ type: "updateAxisPointer", x, y })
    } else {
      chart.dispatchAction({
        type: "showTip",
        seriesIndex: target.seriesIndex,
        dataIndex: target.dataIndex,
      })
      chart.dispatchAction({
        type: "highlight",
        seriesIndex: target.seriesIndex,
        dataIndex: target.dataIndex,
        highlightKey: "axis-label",
      })
      publishAxisHighlights(axisHighlightsAtPoint(spec, target))
    }
    return () => {
      labelPointerRef.current = null
      if (chart.isDisposed()) return
      if (target.kind === "item") {
        chart.dispatchAction({
          type: "downplay",
          seriesIndex: target.seriesIndex,
          dataIndex: target.dataIndex,
          highlightKey: "axis-label",
        })
      }
      const pointer = pointerRef.current
      if (pointer) {
        if (target.kind === "axis") {
          chart.dispatchAction({ type: "updateAxisPointer", ...pointer })
        }
      } else {
        chart.dispatchAction({ type: "hideTip" })
        chart.dispatchAction({
          type: "updateAxisPointer",
          currTrigger: "leave",
        })
        publishAxisHighlights([])
        showStreamgraphDots()
      }
    }
  })

  React.useEffect(() => {
    const container = containerRef.current

    if (!container) {
      return undefined
    }

    const chart = echarts.init(container, null, { renderer: "svg" })
    const cursorDots = new graphic.Group({ silent: true })
    chart.getZr().add(cursorDots)
    cursorDotsRef.current = cursorDots
    const medianLines = new graphic.Group({ silent: true })
    chart.getZr().add(medianLines)
    medianLinesRef.current = medianLines
    // ResizeObserver also fires once on observe; resizing then would cut the
    // entry animation short, so ECharts only resizes on an actual change.
    const resizeObserver = new ResizeObserver(() => {
      const width = container.clientWidth
      const height = container.clientHeight

      setSize((current) =>
        current.width === width && current.height === height
          ? current
          : { ...current, width, height }
      )

      if (width !== chart.getWidth() || height !== chart.getHeight()) {
        chart.resize()
        publishAxisGeometry(chart)
        draw()
        // The viewport resizes immediately; paint its new paths in the same frame.
        chart.getZr().flush()
      }
    })

    chart.on("click", (params) => handleClick(params as ClickParams))
    chart.on("mousemove", (params) => handlePlotHover(params as EventParams))
    chart.on("mouseover", (params) => handleFlowOver(params as EventParams))
    chart.on("mouseout", () => {
      handlePlotLeave()
      handleFlowOut()
    })
    chart.on("globalout", () => {
      handlePlotLeave()
      handleFlowOut()
    })
    chart.on("updateAxisPointer", (event: unknown) => handleAxisPointer(event))
    let draggedAxis: number | undefined
    chart.on("axisAreaSelected", (event: unknown) => {
      if (
        event &&
        typeof event === "object" &&
        "parallelAxisId" in event &&
        typeof event.parallelAxisId === "string"
      ) {
        draggedAxis = Number(event.parallelAxisId)
      }
      publishAxisGeometry(chart)
    })
    chart.getZr().on("mouseup", () => {
      if (draggedAxis === undefined) return
      const index = draggedAxis
      draggedAxis = undefined
      queueMicrotask(() => {
        if (!chart.isDisposed()) finishParallelBrush(chart, index)
      })
    })
    // ECharts renders only once there are series to draw.
    chart.on("rendered", () => handleRendered())
    // ECharts applies a hover state it is asked for at the start of the next
    // frame, before drawing it; slices pick their update up again in that
    // frame, after it and before the drawing. See continueSliceEdges.
    const hoverStates = { changed: false }
    chart.on("highlight", () => {
      hoverStates.changed = true
    })
    chart.on("downplay", () => {
      hoverStates.changed = true
    })
    chart.getZr().animation.on("frame", () => {
      resumingSlicesRef.current = false
      restoreLegendMotionRef.current?.()
      restoreLegendMotionRef.current = null
      handleAxesFrame(chart)
      if (hoverStates.changed) {
        hoverStates.changed = false
        handleHoverState()
      }
    })
    resizeObserver.observe(container)
    chartRef.current = chart
    const closingSlices = closingSlicesRef.current
    const sunburstExits = sunburstExitsRef.current

    return () => {
      resizeObserver.disconnect()
      restoreLegendMotionRef.current?.()
      restoreLegendMotionRef.current = null
      clearClosingSlices(closingSlices)
      clearSunburstExits(chart, sunburstExits)
      clearSeriesOutros(container)
      chart.dispose()
      chartRef.current = null
      cursorDotsRef.current = null
      medianLinesRef.current = null
      medianLinksRef.current = new Map()
      cursorDotKeyRef.current = null
      cursorTargetRef.current = null
      setPlotItem(null)
      setAxisHighlights([])
      setAxisGeometry(null)
      axisGeometryKeyRef.current = ""
    }
  }, [setSize, setPlotItem, setAxisGeometry, setAxisHighlights])

  React.useEffect(() => {
    draw()
  }, [revision, scene, themeKey, allHidden, resized, disableAnimation])

  React.useEffect(() => {
    const window = ownerWindow(containerRef.current)
    let cleanup: (() => void) | undefined
    const frame = window.requestAnimationFrame(() => {
      cleanup = syncAxisLabelInteraction()
    })
    return () => {
      window.cancelAnimationFrame(frame)
      cleanup?.()
    }
  }, [labelInteraction, revision, resized, themeKey])

  const syncLegendEmphasis = React.useEffectEvent(() => {
    const chart = chartRef.current
    const container = containerRef.current

    if (!chart || !container || (parallel && brushing)) {
      return undefined
    }

    if (treemap) {
      if (!allHidden) {
        const timing = (
          treemapActive ? treemapLegend !== null : treemapSourceRef.current
        )
          ? chartMotion.legend
          : chartMotion.hover
        emphasizeTreemap(
          chart,
          spec,
          treemapActive,
          disableAnimation ? { ...timing, duration: 0 } : timing
        )
        treemapSourceRef.current = treemapLegend !== null
      }
      return undefined
    }

    const activeItem =
      legendItem ??
      (area || lineHover || streamgraph || parallel ? plotItem : null)
    const emphasis = legendEmphasis(spec, activeItem)

    if (emphasis?.kind === "native" && !parallel) {
      const { seriesIndex, dataIndex } = emphasis
      const target = { seriesIndex, dataIndex, highlightKey: "legend" }
      const applyLegendMotion = () => {
        if (
          legendItem === null ||
          disableAnimation ||
          resumingSlicesRef.current ||
          chart.isDisposed()
        )
          return

        const timing = ownerWindow(container).matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches
          ? { ...chartMotion.legend, duration: 0 }
          : chartMotion.legend
        restoreLegendMotionRef.current?.()
        const restores: (() => void)[] = []
        chart.getZr().storage.traverse((mark) => {
          if (!mark.states.emphasis && !mark.states.blur) return

          for (const element of [
            mark,
            mark.getTextContent(),
            mark.getTextGuideLine(),
          ]) {
            if (!element) continue
            const previous = element.stateTransition
            element.stateTransition = timing
            restores.push(() => {
              if (element.stateTransition === timing) {
                element.stateTransition = previous
              }
            })
          }
        })
        // The engine applies highlight/downplay on the next frame, before our
        // frame listener restores plot timing. Running animators keep their timing.
        restoreLegendMotionRef.current = () =>
          restores.forEach((restore) => restore())
      }

      applyLegendMotion()
      chart.dispatchAction({ type: "highlight", ...target })

      return () => {
        if (!chart.isDisposed()) {
          applyLegendMotion()
          chart.dispatchAction({ type: "downplay", ...target })
        }
      }
    }

    const bandFill =
      emphasis?.kind === "band"
        ? paletteColor(readChartTheme(container, spec.series), emphasis.color)
        : null
    const target =
      emphasis?.kind === "polygon" || (parallel && emphasis)
        ? {
            selector: "path[data-chart-item]",
            matches: (path: Element) =>
              path.getAttribute("data-chart-item") === activeItem,
          }
        : bandFill !== null
          ? {
              selector: "path[transform]",
              matches: (path: Element) =>
                sameColor(path.getAttribute("fill"), bandFill),
            }
          : (emphasis?.kind === "fill" || emphasis?.kind === "line") &&
              layout === "cartesian"
            ? {
                selector:
                  emphasis.kind === "line"
                    ? LINE_PATH_SELECTOR
                    : AREA_FILL_SELECTOR,
                matches: (_path: Element, index: number) =>
                  index ===
                  (emphasis.kind === "line"
                    ? emphasis.lineIndex
                    : emphasis.fillIndex),
              }
            : null

    if (!target) {
      return undefined
    }

    // Keep the source on leave so the fade back uses the same timing.
    container.toggleAttribute("data-legend-motion", legendItem !== null)
    const highlight = () => {
      const paths = [...container.querySelectorAll(target.selector)]
      paths.forEach((path, index) =>
        path.toggleAttribute(
          "data-legend-highlight",
          target.matches(path, index)
        )
      )
      if (emphasis?.kind === "fill") {
        const lineIndex = plotLineItems(spec).findIndex(
          ({ id }) => id === activeItem
        )
        container
          .querySelectorAll(LINE_PATH_SELECTOR)
          .forEach((path, index) =>
            path.toggleAttribute("data-legend-highlight", index === lineIndex)
          )
      }
    }

    highlight()
    chart.on("rendered", highlight)

    return () => {
      chart.off("rendered", highlight)
      container
        .querySelectorAll("[data-legend-highlight]")
        .forEach((path) => path.removeAttribute("data-legend-highlight"))
    }
  })

  React.useEffect(
    () => syncLegendEmphasis(),
    [
      brushing,
      revision,
      legendItem,
      plotItem,
      layout,
      themeKey,
      resized,
      area,
      lineHover,
      disableAnimation,
      treemap,
      treemapLegend,
      treemapActive,
    ]
  )

  const syncCursorEmphasis = React.useEffectEvent(() => {
    if (streamgraph) {
      showStreamgraphDots(cursorTargetRef.current ?? undefined)
      return
    }
    const chart = chartRef.current
    if (layout !== "cartesian" || !chart || plotLineItems(spec).length === 0) {
      return
    }
    const activeItem = legendItem ?? (area || lineHover ? plotItem : null)
    const motion = ownerWindow(containerRef.current).matchMedia(
      "(prefers-reduced-motion: reduce)"
    )
    const timing = containerRef.current?.hasAttribute("data-legend-motion")
      ? chartMotion.legend
      : chartMotion.hover
    const update = () =>
      syncLineCursorDots(
        engineModel(chart),
        activeItem,
        disableAnimation || motion.matches ? undefined : timing
      )
    update()
    chart.on("highlight", update)
    motion.addEventListener("change", update)
    return () => {
      motion.removeEventListener("change", update)
      if (!chart.isDisposed()) chart.off("highlight", update)
    }
  })

  React.useEffect(
    () => syncCursorEmphasis(),
    [
      revision,
      legendItem,
      plotItem,
      layout,
      area,
      lineHover,
      streamgraph,
      disableAnimation,
    ]
  )

  React.useEffect(() => {
    reportLoadingStatus(loadingStatus)
  }, [loadingStatus])

  // Records the pointer before ECharts handles it, so a streamgraph's tooltip
  // and clicks can read the time under it.
  const trackPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    pointerRef.current = {
      x: event.clientX - bounds.x,
      y: event.clientY - bounds.y,
    }
  }

  // Line hit targets extend beyond the painted strokes.
  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const container = event.currentTarget
    if (lineHover) {
      const path = hitStroke(container, event.clientX, event.clientY)
      if (radar) {
        setPlotItem(path?.getAttribute("data-chart-item") ?? null)
        return
      }
      setPlotItem(
        itemAtPath(container, LINE_PATH_SELECTOR, plotLineItems(spec), path)
      )
      return
    }
    if (
      event.target instanceof Element &&
      event.target.matches(`${LINE_PATH_SELECTOR}[data-chart-line]`)
    ) {
      setPlotItem(
        itemAtPath(
          container,
          LINE_PATH_SELECTOR,
          plotLineItems(spec),
          event.target
        )
      )
      return
    }
    if (!plotFill(spec)) {
      if (
        layout === "cartesian" &&
        container.querySelector(LINE_PATH_SELECTOR)
      ) {
        setPlotItem(null)
      }
      return
    }
    setPlotItem(
      itemAtPath(
        container,
        AREA_FILL_SELECTOR,
        plotFillItems(spec),
        clippedArea
          ? areaPathAtPoint(container, event.clientX, event.clientY)
          : event.target
      )
    )
  }

  const handlePointerLeave = () => {
    publishAxisHighlights([])
    pointerRef.current = null
    cursorDotsRef.current?.removeAll()
    cursorDotKeyRef.current = null
    if (streamgraph) cursorTargetRef.current = null
    setPlotItem(null)
  }

  // Keyboard navigation shows one category at a time through the same focus
  // interaction as axis labels, so it gets their tooltip, cursor and emphasis.
  const keyboardId = React.useId()
  const keyboardPoints = React.useMemo(
    () => keyboardTargets(spec, hasStackLabels),
    [spec, hasStackLabels]
  )
  const navigable =
    loadingStatus === "loaded" && !allHidden && keyboardPoints.length > 0
  // Keep the index on Escape so the next arrow key resumes navigation.
  const keyboardIndexRef = React.useRef<number | null>(null)
  const brushEdges = React.useRef(new Map<number, ParallelBrush>())
  const focusedAxis = axisLabelInteraction.focus?.target
  const parallelAxes = parallel ? axisGeometry?.ticks.bottom : undefined
  const selectedAxis =
    focusedAxis?.kind === "parallel"
      ? parallelAxes?.find(
          (tick) => tick.parallelAxis?.index === focusedAxis.index
        )
      : undefined
  const range = selectedAxis?.parallelAxis?.range
  // New categories, like the end of navigation, clear the shown category,
  // whose index may no longer exist. Other updates, such as an axis, keep it.
  const keyboardKey = JSON.stringify(keyboardPoints)
  useIsoLayoutEffect(
    () => () => {
      keyboardIndexRef.current = null
      setAxisLabelInteraction(releaseFocus(keyboardId))
    },
    [navigable, keyboardKey, keyboardId, setAxisLabelInteraction]
  )

  const showKeyboardPoint = (index: number) => {
    const point = keyboardPoints.find((candidate) => candidate.index === index)
    if (!point) return
    keyboardIndexRef.current = index
    setAxisLabelInteraction((current) => ({
      ...current,
      focus: { id: keyboardId, target: point.target },
    }))
  }

  // A pointer focuses the canvas too, but only keyboard focus shows a point.
  const handleFocus = (event: React.FocusEvent<HTMLDivElement>) => {
    const [first] = keyboardPoints
    if (
      navigable &&
      first &&
      event.target === event.currentTarget &&
      event.currentTarget.matches(":focus-visible")
    ) {
      showKeyboardPoint(first.index)
    }
  }

  const handleBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return
    keyboardIndexRef.current = null
    setAxisLabelInteraction(releaseFocus(keyboardId))
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!navigable || event.target !== event.currentTarget) return
    if (
      selectedAxis?.clearBrush &&
      (event.key === "Enter" || event.key === " ")
    ) {
      event.preventDefault()
      selectedAxis.clearBrush()
      return
    }
    if (parallel && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      const index = keyboardIndexRef.current ?? 0
      const axis = parallelAxes?.find(
        (tick) => tick.parallelAxis?.index === index
      )?.parallelAxis
      const chart = chartRef.current
      if (!chart || !axis) return
      event.preventDefault()
      showKeyboardPoint(index)
      if (event.shiftKey && !axis.range) return
      const next = stepParallelBrush(
        axis.ticks,
        axis.range,
        brushEdges.current.get(index),
        event.key,
        event.shiftKey
      )
      if (next) brushEdges.current.set(index, next)
      else brushEdges.current.delete(index)
      setParallelBrush(chart, index, next?.range)
      return
    }
    const action = keyboardAction(
      keyboardPoints.map(({ index }) => index),
      keyboardIndexRef.current,
      event.key,
      namesSide(spec)
    )
    if (!action) return
    if (action.kind === "dismiss") {
      setAxisLabelInteraction(releaseFocus(keyboardId))
      return
    }
    event.preventDefault()
    showKeyboardPoint(action.index)
  }

  const state = React.useMemo<ChartCanvasState>(
    () => ({
      layout,
      loadingStatus,
      allHidden,
      clickable,
      fill:
        areaMode ??
        plotFill(spec) ??
        flowFill(spec) ??
        (spec.series.every(({ type }) => type === "line") ? "line" : null),
      axis: spec.axis,
      clipped: spec.series.every(({ type }) => type === "line"),
      streamgraph,
      orientation: spec.orientation,
      barLayout: barLayout(spec),
    }),
    [layout, loadingStatus, allHidden, clickable, areaMode, spec, streamgraph]
  )
  const canvas = usePartRender({
    tag: "div",
    slot: "chart-canvas",
    state,
    stateAttributesMapping: canvasAttributes,
    ref: mergedContainerRef,
    props,
    defaultProps: {
      ...((familyType === "boxplot" || familyType === "candlestick") && {
        "data-mark-radius": "",
      }),
      ...(parallel && {
        "data-parallel": "",
        "aria-keyshortcuts": navigable
          ? "ArrowLeft ArrowRight Home End ArrowUp ArrowDown Shift+ArrowUp Shift+ArrowDown Enter Space"
          : undefined,
      }),
      ...(fixedSeparators && { "data-fixed-separators": "" }),
      onPointerMoveCapture: trackPointer,
      onPointerMove: handlePointerMove,
      onPointerLeave: handlePointerLeave,
      onFocus: handleFocus,
      onBlur: handleBlur,
      onKeyDown: handleKeyDown,
      // Application mode lets screen readers pass arrow keys to the chart.
      ...(navigable && { role: "application", tabIndex: 0 }),
    },
    defaultStyle: {
      inset: -bleed,
      // Focus scrolls the plot, not the bleed, into view, so a container
      // that clips a full-width plot isn't scrolled by the overhang.
      scrollMargin: -bleed,
      ...{ [chartBleed]: `${bleed}px` },
      ...(streamgraph && {
        "--chart-band-start": `${STREAMGRAPH_INSET.left}px`,
        "--chart-band-stretch": streamgraphStretch(size.width),
      }),
    },
  })
  return (
    <>
      {fixedSeparators && (
        <style href="otlyn-chart-fixed-separators" precedence="default">
          {`[data-slot="chart-canvas"][data-fixed-separators] svg path[stroke-width="2"] { stroke-opacity: 1; }`}
        </style>
      )}
      {canvas}
      {parallel && (
        <span style={visuallyHidden} role="status" aria-atomic="true">
          {selectedAxis &&
            `${selectedAxis.value}: ${range ? range.map(formatValue).join(" to ") : "No selection"}`}
        </span>
      )}
      {areaClipping.definitions}
      {children}
    </>
  )
}

export declare namespace ChartCanvas {
  type Props = ChartCanvasProps
  type State = ChartCanvasState
  type CssVariables =
    | "--chart-band-start"
    | "--chart-band-stretch"
    | "--chart-bar-radius"
    | "--chart-bleed"
}
