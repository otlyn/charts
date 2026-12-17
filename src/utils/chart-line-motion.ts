import { ownerWindow } from "@base-ui/utils/owner"
import type { ECharts } from "echarts/core"
import { INIT_MOTION, LEGEND_MOTION, type ChartMotion } from "./chart-motion.js"
import {
  chartLayout,
  plotLineItems,
  visibleItems,
  type ChartOption,
  type ChartSpec,
} from "./chart-options.js"
import { LINE_PATH_SELECTOR } from "./chart-runtime.js"

export const LINE_TRACE = "otlyn-line-trace"

export const radarStrokesById = (paths: Iterable<SVGPathElement>) =>
  new Map(
    Array.from(paths, (path) => [path.getAttribute("data-chart-item"), path])
  )

const startChartClock = (chart: ECharts, duration: number) => {
  const zr = chart.getZr()
  const playhead = { time: 0 }
  const effects = new Map<Animation, { element: Element; duration: number }>()
  const seek = (animation: Animation, element: Element, end: number) => {
    if (!element.isConnected || animation.playState === "idle") {
      animation.cancel()
      effects.delete(animation)
    } else if (playhead.time >= end) {
      animation.finish()
      effects.delete(animation)
    } else {
      animation.currentTime = playhead.time
    }
  }
  zr.animation
    .animate(playhead, {})
    .when(duration, { time: duration })
    .during(({ time }) => {
      effects.forEach(({ element, duration }, animation) =>
        seek(animation, element, duration)
      )
      // Seeking a DOM effect does not mark the ZRender scene as dirty.
      if (effects.size > 0 && time < duration) zr.wakeUp()
    })
    .start()
  zr.wakeUp()
  return (element: Element, frames: Keyframe[], motion: ChartMotion) => {
    const animation = element.animate(frames, {
      duration: motion.duration,
      easing: motion.css,
      fill: "both",
    })
    animation.pause()
    effects.set(animation, { element, duration: motion.duration })
    const remove = () => effects.delete(animation)
    animation.addEventListener("cancel", remove, { once: true })
    animation.addEventListener("finish", remove, { once: true })
    seek(animation, element, motion.duration)
    return animation
  }
}

export const animateOnChartClock = (
  chart: ECharts,
  element: Element,
  frames: Keyframe[],
  motion: ChartMotion
) => startChartClock(chart, motion.duration)(element, frames, motion)

export const traceLineStroke = (
  chart: ECharts,
  path: SVGPathElement,
  motion: ChartMotion,
  from: number,
  to: number,
  animate = startChartClock(chart, motion.duration)
) => {
  if (motion.duration === 0 || path.getTotalLength() === 0) return

  // Normalize the dash so it follows the path even as a stack changes shape.
  path.setAttribute("pathLength", "1")
  const animation = animate(
    path,
    [
      { strokeDasharray: "1 1", strokeDashoffset: String(from) },
      { strokeDasharray: "1 1", strokeDashoffset: String(to) },
    ],
    motion
  )
  animation.id = LINE_TRACE
  const preference = ownerWindow(path).matchMedia(
    "(prefers-reduced-motion: reduce)"
  )
  const stop = () => {
    if (preference.matches) animation.cancel()
  }
  const cleanup = () => {
    preference.removeEventListener("change", stop)
    if (!path.getAnimations().some(({ id }) => id === LINE_TRACE)) {
      path.removeAttribute("pathLength")
    }
  }
  preference.addEventListener("change", stop)
  animation.addEventListener("finish", () => animation.cancel(), { once: true })
  animation.addEventListener("cancel", cleanup, { once: true })
  return animation
}

export const withoutLineStrokeWipe = (option: ChartOption): ChartOption => ({
  ...option,
  series: Array.isArray(option.series)
    ? option.series.map((series) =>
        series.type === "radar" ||
        (series.type === "line" &&
          typeof series.id === "string" &&
          series.id.startsWith("line:"))
          ? { ...series, animationDuration: 0 }
          : series
      )
    : option.series,
})

export const prepareLineStrokes = (
  chart: ECharts,
  container: HTMLElement,
  spec: ChartSpec,
  previous: ChartSpec | undefined
) => {
  if (
    ownerWindow(container).matchMedia("(prefers-reduced-motion: reduce)")
      .matches
  )
    return

  const previousIds = new Set(previous?.series.map(({ id }) => id))
  const radar = chartLayout(spec) === "radar"
  const items = radar ? visibleItems(spec) : plotLineItems(spec)
  const incoming = items.flatMap(({ id }, index) => {
    if (!previousIds.has(id)) return [{ id, index, motion: INIT_MOTION }]
    return previous?.hidden.includes(id)
      ? [{ id, index, motion: LEGEND_MOTION }]
      : []
  })
  if (incoming.length === 0) return

  // Register before setOption, which can run the fill's first ZRender frame
  // synchronously. Attach the stroke effects once their SVG paths exist.
  const animate = startChartClock(
    chart,
    Math.max(...incoming.map(({ motion }) => motion.duration))
  )
  return () => {
    const paths = container.querySelectorAll<SVGPathElement>(
      `svg ${LINE_PATH_SELECTOR}`
    )
    const radarStrokes = radar ? radarStrokesById(paths) : null
    incoming.forEach(({ id, index, motion }) => {
      const path = radarStrokes ? radarStrokes.get(id) : paths[index]
      if (path) traceLineStroke(chart, path, motion, 1, 0, animate)
    })
  }
}
