import { ownerDocument, ownerWindow } from "@base-ui/utils/owner"
import type { ECharts } from "echarts/core"
import { AREA_FILL_SELECTOR } from "./chart-area-clip.js"
import { LEGEND_MOTION, type ChartMotion } from "./chart-motion.js"
import {
  chartLayout,
  PLOT_BLEED,
  plotFillItems,
  plotLineItems,
  type ChartOption,
  type ChartSpec,
  type SeriesSpec,
} from "./chart-options.js"
import { OVERLAY_STYLE } from "./chart-overlay.js"
import { LINE_PATH_SELECTOR } from "./chart-runtime.js"
import {
  animateOnChartClock,
  LINE_TRACE,
  radarStrokesById,
  traceLineStroke,
} from "./chart-line-motion.js"

const outroSelector = "[data-chart-outro]"
const svgNamespace = "http://www.w3.org/2000/svg"
const paintProperties = [
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-opacity",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "opacity",
  "clip-path",
  "mask-image",
  "mask-composite",
  "mask-origin",
  "mask-size",
] as const

const outroDisposers = new WeakMap<HTMLElement, () => void>()

const cancelOutro = (layer: HTMLElement) => {
  layer.getAnimations().forEach((animation) => animation.cancel())
  layer.shadowRoot
    ?.querySelector("svg")
    ?.getAnimations({ subtree: true })
    .forEach((animation) => animation.cancel())
  outroDisposers.get(layer)?.()
  layer.remove()
}

export const clearSeriesOutros = (container: HTMLElement) =>
  container.querySelectorAll<HTMLElement>(outroSelector).forEach(cancelOutro)

const copyPaint = (path: SVGPathElement) => {
  const computed = ownerWindow(path).getComputedStyle(path)
  if (!path.hasAttribute("stroke") && Number(computed.fillOpacity) === 0) {
    return null
  }
  const copy = path.ownerDocument.createElementNS(svgNamespace, "path")
  for (const property of ["d", "transform"]) {
    const value = path.getAttribute(property)
    if (value !== null) copy.setAttribute(property, value)
  }
  for (const property of paintProperties) {
    copy.style.setProperty(property, computed.getPropertyValue(property))
  }
  return copy
}

type NativePath = ReturnType<
  ReturnType<ECharts["getZr"]>["storage"]["getDisplayList"]
>[number]

type ShapeAnimator = ReturnType<NativePath["animate"]>
type NativeLine = NativePath & {
  shape: { points: ArrayLike<number>; stackedOnPoints?: unknown }
  animate(key: "shape"): ShapeAnimator
}

const pointArray = (value: unknown): value is ArrayLike<number> =>
  value instanceof Float32Array ||
  (Array.isArray(value) && value.every((point) => typeof point === "number"))

const isNativeLine = (element: NativePath): element is NativeLine => {
  const shape = "shape" in element ? element.shape : null
  return (
    (element.type === "ec-polyline" || element.type === "ec-polygon") &&
    !!shape &&
    typeof shape === "object" &&
    "points" in shape &&
    pointArray(shape.points)
  )
}

const stackSeam = (series: SeriesSpec, next: ChartSpec, fill: boolean) => {
  const index = next.series.findIndex(({ id }) => id === series.id)
  const below = next.series
    .slice(0, index)
    .filter(
      (item) =>
        item.type === "line" &&
        item.stack === series.stack &&
        (!fill || item.areaStyle) &&
        !next.hidden.includes(item.id)
    )
    .reverse()
  return series.values.map(
    (outgoing, category) =>
      below.reduce((total, { values }) => {
        const value = values[category] ?? 0
        return (total >= 0 && value > 0) || (total <= 0 && value < 0)
          ? total + value
          : total
      }, outgoing) - outgoing
  )
}

const stepIndices = (count: number, step: SeriesSpec["step"]) =>
  Array.from({ length: count }, (_, index) => {
    if (!step || index === count - 1) return [index]
    if (step === "middle") return [index, index, index + 1]
    return [index, step === "start" ? index + 1 : index]
  }).flat()

const stackPositions = (
  chart: ECharts,
  series: SeriesSpec,
  spec: ChartSpec,
  fill: boolean
) => {
  const vertical = spec.orientation === "vertical"
  const axis = fill ? 1 : 0
  const finder = vertical ? { yAxisIndex: axis } : { xAxisIndex: axis }
  const positions = stackSeam(series, spec, fill).map((value) =>
    chart.convertToPixel(finder, value)
  )
  if (!positions.every((value): value is number => Number.isFinite(value))) {
    return
  }
  return stepIndices(series.values.length, series.step).map(
    (category) => positions[category]!
  )
}

const collapsePoints = (
  points: number[],
  positions: number[],
  vertical: boolean
) =>
  positions.length * 2 === points.length
    ? points.map((point, index) =>
        index % 2 === (vertical ? 1 : 0)
          ? positions[Math.floor(index / 2)]!
          : point
      )
    : undefined

const nativeAreaPaths = (chart: ECharts) => {
  const paths = chart.getZr().storage.getDisplayList(true)
  return {
    fills: paths.filter(({ type }) => type === "ec-polygon"),
    lines: paths.filter(
      ({ type, style }) => type === "ec-polyline" && style.lineWidth === 2
    ),
  }
}

const startShape = (animator: ShapeAnimator, motion: ChartMotion) => {
  // ZRender accepts cubic-bezier strings as well as the declared easings.
  animator.start(motion.easing as Parameters<ShapeAnimator["start"]>[0])
}

export const prepareLineAreaRestores = (
  container: HTMLElement,
  previous: ChartSpec,
  next: ChartSpec,
  motion: ChartMotion
) => {
  if (
    ownerWindow(container).matchMedia("(prefers-reduced-motion: reduce)")
      .matches
  ) {
    return
  }
  const incoming = new Set(
    previous.hidden.filter((id) => !next.hidden.includes(id))
  )
  if (incoming.size === 0) {
    return
  }

  const withRestoreTiming = (option: ChartOption): ChartOption => ({
    ...option,
    series: Array.isArray(option.series)
      ? option.series.map((series) =>
          series.type === "line" &&
          typeof series.name === "string" &&
          incoming.has(series.name)
            ? {
                ...series,
                animationDuration: motion.duration,
                animationDurationUpdate: motion.duration,
                animationEasing: motion.easing as Parameters<
                  ShapeAnimator["start"]
                >[0],
                animationEasingUpdate: motion.easing as Parameters<
                  ShapeAnimator["start"]
                >[0],
              }
            : series
        )
      : option.series,
  })

  const start = () => {
    const svg = container.querySelector("svg")
    if (!svg) return
    const lineItems = plotLineItems(next)
    const fillItems = plotFillItems(next)

    const fade = (element: SVGPathElement) => {
      element.getAnimations().forEach((animation) => animation.cancel())
      const target = ownerWindow(element).getComputedStyle(element).opacity
      element.animate([{ opacity: 0 }, { opacity: target }], {
        duration: motion.duration,
        easing: motion.css,
        fill: "none",
      })
    }

    lineItems.forEach((item, index) => {
      if (item.step || !incoming.has(item.id)) return
      const elements = svg.querySelectorAll<SVGPathElement>(LINE_PATH_SELECTOR)
      const element = elements[index]
      if (element) fade(element)
    })
    fillItems.forEach((item, index) => {
      if (!incoming.has(item.id)) return
      const elements = svg.querySelectorAll<SVGPathElement>(AREA_FILL_SELECTOR)
      const element = elements[index]
      if (element) fade(element)
    })
  }

  return { withRestoreTiming, start }
}

export const prepareLineAreaPeerFade = (
  container: HTMLElement,
  previous: ChartSpec,
  next: ChartSpec,
  motion: ChartMotion
) => {
  if (
    ownerWindow(container).matchMedia("(prefers-reduced-motion: reduce)")
      .matches
  ) {
    return
  }
  const outgoing = new Set(
    next.hidden.filter((id) => !previous.hidden.includes(id))
  )
  if (outgoing.size === 0) return

  const svg = container.querySelector("svg")
  if (!svg) return

  const lines = svg.querySelectorAll<SVGPathElement>(LINE_PATH_SELECTOR)
  const fills = svg.querySelectorAll<SVGPathElement>(AREA_FILL_SELECTOR)
  const previousLines = plotLineItems(previous)
  const previousFills = plotFillItems(previous)
  const lineFrom = new Map<string, number>(
    previousLines.flatMap<[string, number]>((item, index) => {
      const element = lines[index]
      return element
        ? [
            [
              item.id,
              Number(ownerWindow(element).getComputedStyle(element).opacity),
            ],
          ]
        : []
    })
  )
  const fillFrom = new Map<string, number>(
    previousFills.flatMap<[string, number]>((item, index) => {
      const element = fills[index]
      return element
        ? [
            [
              item.id,
              Number(ownerWindow(element).getComputedStyle(element).opacity),
            ],
          ]
        : []
    })
  )

  return () => {
    const current = container.querySelector("svg")
    if (!current) return
    const fade = (element: SVGPathElement, from: number) => {
      element.getAnimations().forEach((animation) => {
        if (animation.id !== LINE_TRACE) animation.cancel()
      })
      const target = Number(
        ownerWindow(element).getComputedStyle(element).opacity
      )
      if (!Number.isFinite(from) || Math.abs(from - target) < 0.001) return
      element.animate([{ opacity: from }, { opacity: target }], {
        duration: motion.duration,
        easing: motion.css,
        fill: "none",
      })
    }

    const nextLines = plotLineItems(next)
    const nextLineElements =
      current.querySelectorAll<SVGPathElement>(LINE_PATH_SELECTOR)
    nextLines.forEach((item, index) => {
      const element = nextLineElements[index]
      if (element) fade(element, lineFrom.get(item.id) ?? 1)
    })

    const nextFills = plotFillItems(next)
    const nextFillElements =
      current.querySelectorAll<SVGPathElement>(AREA_FILL_SELECTOR)
    nextFills.forEach((item, index) => {
      const element = nextFillElements[index]
      if (element) fade(element, fillFrom.get(item.id) ?? 1)
    })
  }
}

export const prepareStackedAreaIntros = (
  chart: ECharts,
  container: HTMLElement,
  previous: ChartSpec,
  next: ChartSpec,
  motion: ChartMotion
) => {
  if (
    ownerWindow(container).matchMedia("(prefers-reduced-motion: reduce)")
      .matches
  ) {
    return
  }
  const lines = plotLineItems(next)
  const fills = plotFillItems(next)
  const incoming = fills.filter(
    (item) => item.stack !== undefined && previous.hidden.includes(item.id)
  )
  if (incoming.length === 0) return

  const parts = incoming.flatMap((item) => [
    { item, fill: false, index: lines.indexOf(item) },
    { item, fill: true, index: fills.indexOf(item) },
  ])
  const origins = parts.map(({ item, fill }) =>
    stackPositions(chart, item, previous, fill)
  )
  const ids = new Set(incoming.map(({ id }) => id))
  const withWipeTiming = (option: ChartOption): ChartOption => ({
    ...option,
    series: Array.isArray(option.series)
      ? option.series.map((series) =>
          series.type === "line" &&
          typeof series.name === "string" &&
          ids.has(series.name)
            ? {
                ...series,
                animationDuration: motion.duration,
                animationEasing: motion.easing as Parameters<
                  ShapeAnimator["start"]
                >[0],
              }
            : series
        )
      : option.series,
  })
  const start = () => {
    const paths = nativeAreaPaths(chart)
    parts.forEach(({ fill, index }, part) => {
      const element = (fill ? paths.fills : paths.lines)[index]
      const origin = origins[part]
      if (!element || !isNativeLine(element) || !origin) return
      const { shape } = element
      const points = Array.from(shape.points)
      const collapsed = collapsePoints(
        points,
        origin,
        next.orientation === "vertical"
      )
      if (!collapsed) return
      const lower = pointArray(shape.stackedOnPoints)
        ? Array.from(shape.stackedOnPoints)
        : null
      Object.assign(shape, {
        points: collapsed,
        ...(lower && { stackedOnPoints: [...collapsed] }),
      })
      startShape(
        element.animate("shape").when(motion.duration, {
          points,
          ...(lower && { stackedOnPoints: lower }),
        }),
        motion
      )
    })
    // Apply the collapsed geometry before the stroke trace starts.
    chart.getZr().refreshImmediately()
  }
  return { withWipeTiming, start }
}

const followStack = (
  chart: ECharts,
  element: NativePath,
  copy: SVGPathElement,
  series: SeriesSpec,
  next: ChartSpec,
  fill: boolean,
  motion: ChartMotion
) => {
  const { painter, animation } = chart.getZr()
  if (
    !isNativeLine(element) ||
    !("renderOneToVNode" in painter) ||
    typeof painter.renderOneToVNode !== "function"
  ) {
    return null
  }
  const { shape } = element
  const render = painter.renderOneToVNode.bind(painter)
  const points = Array.from(shape.points)
  const lower =
    "stackedOnPoints" in shape && pointArray(shape.stackedOnPoints)
      ? Array.from(shape.stackedOnPoints)
      : null
  return () => {
    const positions = stackPositions(chart, series, next, fill)
    const collapsed =
      positions &&
      collapsePoints(points, positions, next.orientation === "vertical")
    if (!collapsed) return
    // The paths have left the live scene. Give their geometry the same
    // ZRender clock as the surviving stack without readding their hit targets.
    element.stopAnimation()
    Object.assign(shape, {
      points,
      ...(lower && { stackedOnPoints: lower }),
    })
    const animator = element
      .animate("shape")
      .when(motion.duration, {
        points: collapsed,
        ...(lower && { stackedOnPoints: collapsed }),
      })
      .during(() => {
        const path = render(element)?.attrs?.d
        if (typeof path === "string") copy.setAttribute("d", path)
      })
    animation.addAnimator(animator)
    startShape(animator, motion)
    return () => {
      animator.stop()
      animation.removeAnimator(animator)
    }
  }
}

export const syncSeriesOutros = (
  chart: ECharts,
  container: HTMLElement,
  previous: ChartSpec | undefined,
  next: ChartSpec,
  timing: ChartMotion
) => {
  const motion = ownerWindow(container).matchMedia(
    "(prefers-reduced-motion: reduce)"
  )
  const enabled = !motion.matches
  container.querySelectorAll<HTMLElement>(outroSelector).forEach((layer) => {
    if (
      !enabled ||
      !next.hidden.includes(layer.dataset.chartOutro ?? "") ||
      layer.hasAttribute("data-stack-outro")
    ) {
      cancelOutro(layer)
    }
  })
  if (!enabled || !previous) return

  const outgoing = new Set(
    next.hidden.filter((id) => !previous.hidden.includes(id))
  )
  if (outgoing.size === 0) return
  const svg = container.querySelector("svg")
  if (!svg) return
  const { clientWidth: width, clientHeight: height } = container
  const inset = PLOT_BLEED
  const clip = `inset(${inset}px)`
  const end =
    previous.orientation === "horizontal"
      ? `inset(${inset}px ${inset}px ${height - inset}px ${inset}px)`
      : `inset(${inset}px ${width - inset}px ${inset}px ${inset}px)`
  const strokes = svg.querySelectorAll<SVGPathElement>(LINE_PATH_SELECTOR)
  const fills = svg.querySelectorAll<SVGPathElement>(AREA_FILL_SELECTOR)
  const radar = chartLayout(previous) === "radar"
  const radarStrokes = radar ? radarStrokesById(strokes) : null
  const areaItems = radar ? [] : plotFillItems(previous)
  const document = ownerDocument(container)
  const items = radar ? plotFillItems(previous) : plotLineItems(previous)
  const stacked = items.some(
    (item) =>
      outgoing.has(item.id) && item.stack !== undefined && item.areaStyle
  )
  const paths = stacked ? nativeAreaPaths(chart) : undefined
  const startStackOutros: (() => void)[] = []

  items.forEach((item, index) => {
    const { id } = item
    if (!outgoing.has(id)) return
    const areaIndex = areaItems.findIndex((item) => item.id === id)
    const stroke = radarStrokes ? radarStrokes.get(id) : strokes[index]
    const shapes = [fills[areaIndex], stroke].flatMap((path, part) => {
      const copy = path ? copyPaint(path) : null
      if (!copy) return []
      const fill = part === 0
      const native = fill ? paths?.fills[areaIndex] : paths?.lines[index]
      const start =
        native && item.areaStyle && item.stack !== undefined
          ? followStack(chart, native, copy, item, next, fill, timing)
          : null
      const trace = !fill
      const offset =
        trace && path?.getAnimations().some(({ id }) => id === LINE_TRACE)
          ? Number.parseFloat(
              ownerWindow(path).getComputedStyle(path).strokeDashoffset
            )
          : 0
      return [{ copy, start, trace, offset }]
    })
    if (shapes.length === 0) return

    const layer = document.createElement("div")
    layer.dataset.chartOutro = id
    layer.setAttribute("aria-hidden", "true")
    Object.assign(layer.style, OVERLAY_STYLE)
    const copy = document.createElementNS(svgNamespace, "svg")
    copy.setAttribute("viewBox", `0 0 ${width} ${height}`)
    Object.assign(copy.style, OVERLAY_STYLE)
    const trace = shapes.find((shape) => shape.trace)
    const fillGroup = trace ? document.createElementNS(svgNamespace, "g") : null
    if (fillGroup) {
      fillGroup.append(
        ...shapes.filter((shape) => !shape.trace).map((shape) => shape.copy)
      )
      copy.append(fillGroup)
    }
    copy.append(
      ...shapes
        .filter((shape) => !fillGroup || shape.trace)
        .map((shape) => shape.copy)
    )
    // Keep the outgoing paint out of the live SVG selectors and hit tests.
    layer.attachShadow({ mode: "open" }).append(copy)
    container.append(layer)
    let stopGeometry: (() => void)[] = []
    if (shapes.some(({ start }) => start)) {
      layer.setAttribute("data-stack-outro", "")
      startStackOutros.push(() => {
        stopGeometry = shapes.flatMap(({ start }) => {
          const stop = start?.()
          return stop ? [stop] : []
        })
      })
    }
    const wipe = layer.hasAttribute("data-stack-outro") ? timing : LEGEND_MOTION
    const wipeFrames = [{ clipPath: clip }, { clipPath: end }]
    const traceAnimation =
      trace && traceLineStroke(chart, trace.copy, wipe, trace.offset, 1)
    if (traceAnimation && fillGroup?.childElementCount) {
      animateOnChartClock(
        chart,
        fillGroup,
        [{ clipPath: `${clip} view-box` }, { clipPath: `${end} view-box` }],
        wipe
      )
    }
    const animation =
      traceAnimation || animateOnChartClock(chart, layer, wipeFrames, wipe)
    const onMotionChange = () => {
      if (motion.matches) cancelOutro(layer)
    }
    const cleanup = () => {
      motion.removeEventListener("change", onMotionChange)
      stopGeometry.forEach((stop) => stop())
      outroDisposers.delete(layer)
      layer.remove()
    }
    outroDisposers.set(layer, cleanup)
    motion.addEventListener("change", onMotionChange)
    animation.onfinish = cleanup
    animation.oncancel = cleanup
  })
  if (startStackOutros.length === 0) return
  return () => {
    startStackOutros.forEach((start) => start())
    // setOption flushes the surviving paths synchronously. Start the detached
    // paths in the same draw rather than a frame later.
    chart.getZr().animation.update(true)
  }
}
