import type { RefObject } from "react"
import { useIsoLayoutEffect } from "@base-ui/utils/useIsoLayoutEffect"
import { placeLineLabels } from "../utils/chart-line-label-layout.js"

const PLOT = '[data-slot="chart-plot"][data-layout="cartesian"]'
const BAR_LABEL_ATTRIBUTE = "data-chart-bar-label"
const LABEL = `[${BAR_LABEL_ATTRIBUTE}]`
const LINE_LABEL_ATTRIBUTE = "data-chart-line-label"
const LINE_LABEL = `[${LINE_LABEL_ATTRIBUTE}]`
const MANAGED_LABEL = `${LABEL},${LINE_LABEL}`
const EMPTY = '[data-slot="chart-empty"][data-empty]'
const EDGES = ["left", "right", "top", "bottom"] as const
const propertyFor = (edge: (typeof EDGES)[number]) =>
  `--chart-label-clearance-${edge}` as const
const OMITTED = "data-chart-label-omitted"
const CLIP = "--chart-bar-label-clip"

export const barLabelClearanceDefaults = {
  "--chart-label-clearance-left": "0px",
  "--chart-label-clearance-right": "0px",
  "--chart-label-clearance-top": "0px",
  "--chart-label-clearance-bottom": "0px",
} as React.CSSProperties

export const barLabelPlotMargin = {
  marginTop: "var(--chart-label-clearance-top, 0px)",
  marginRight: "var(--chart-label-clearance-right, 0px)",
  marginBottom: "var(--chart-label-clearance-bottom, 0px)",
  marginLeft: "var(--chart-label-clearance-left, 0px)",
}

function omitLabel(label: HTMLElement, omitted: boolean) {
  if (label.hasAttribute(OMITTED) === omitted) return
  label.toggleAttribute(OMITTED, omitted)
  if (omitted) label.style.setProperty(CLIP, "inset(50%)")
  else label.style.removeProperty(CLIP)
}

function applyLinePlacement(
  label: HTMLElement,
  direction: -1 | 1 | null | undefined
) {
  const omitted = direction === null
  label.toggleAttribute("data-chart-line-label-omitted", omitted)
  const properties = {
    "--chart-line-label-direction": direction == null ? "" : String(direction),
    "--chart-line-label-clip": omitted ? "inset(50%)" : "",
  }
  for (const [property, value] of Object.entries(properties)) {
    if (label.style.getPropertyValue(property) === value) continue
    if (value) label.style.setProperty(property, value)
    else label.style.removeProperty(property)
  }
}

function updateLineLabels(
  plot: HTMLElement,
  active: readonly HTMLElement[],
  horizontal: boolean
) {
  const { width, height } = plot.getBoundingClientRect()
  const labels = active.filter((label) => label.matches(LINE_LABEL))
  const directions = placeLineLabels(
    labels.map((label) => {
      const { width: labelWidth, height: labelHeight } =
        label.getBoundingClientRect()
      const alignment = label.dataset.chartLineLabel
      return {
        x: width * Number(label.style.getPropertyValue("--chart-x")),
        y: height * Number(label.style.getPropertyValue("--chart-y")),
        width: labelWidth,
        height: labelHeight,
        alignment:
          alignment === "start" || alignment === "end" ? alignment : "middle",
      }
    }),
    width,
    height,
    horizontal
  )
  return new Map(labels.map((label, index) => [label, directions[index]]))
}

type Span = { position: number; start: number; end: number }
type Measurement = { element: HTMLElement; x: Span; y: Span }

function getSpan(
  position: number,
  direction: number,
  size: number,
  gap: number
): Span {
  const start = direction * gap + ((direction - 1) * size) / 2
  return {
    position: Math.max(0, Math.min(1, position)),
    start,
    end: start + size,
  }
}

function measure(element: HTMLElement, horizontal: boolean): Measurement {
  const end = Number(element.dataset.chartBarLabel)
  const gap = Number(element.dataset.chartBarGap)
  const { width, height } = element.getBoundingClientRect()
  const number = (name: string) =>
    Number(element.style.getPropertyValue(`--chart-${name}`))
  return {
    element,
    x: getSpan(
      horizontal ? end : number("x"),
      number("dx"),
      width,
      horizontal ? gap : 0
    ),
    y: getSpan(
      horizontal ? number("y") : end,
      number("dy"),
      height,
      horizontal ? 0 : gap
    ),
  }
}

function clearance(spans: readonly Span[], size: number) {
  return spans.reduce(
    ([start, end], span) =>
      [
        Math.max(start, -span.position * size - span.start),
        Math.max(end, span.end - (1 - span.position) * size),
      ] as const,
    [0, 0] as readonly [number, number]
  )
}

function fits(
  [start, end]: readonly [number, number],
  plot: number,
  total: number
) {
  return start + end <= total - plot
}

function fitAxis(spans: readonly Span[], total: number, minimum: number) {
  const at = (plot: number) => clearance(spans, plot)
  const full = at(total)
  if (fits(full, total, total)) return full

  // With normalized anchors, plot size plus its required clearance is monotonic.
  // Find the largest fitting plot from the original cell, not the previous inset.
  let low = minimum
  let high = total
  while (high - low > 1 / 64) {
    const middle = (low + high) / 2
    if (fits(at(middle), middle, total)) low = middle
    else high = middle
  }
  return at(low)
}

function layout(labels: readonly Measurement[], width: number, height: number) {
  const minWidth = Math.min(width, 1)
  const minHeight = Math.min(height, 1)
  const allX = labels.map(({ x }) => x)
  const allY = labels.map(({ y }) => y)
  const allFit =
    fits(clearance(allX, minWidth), minWidth, width) &&
    fits(clearance(allY, minHeight), minHeight, height)
  const visible = allFit
    ? labels
    : labels.reduce<Measurement[]>((selected, label) => {
        const next = [...selected, label]
        return fits(
          clearance(
            next.map(({ x }) => x),
            minWidth
          ),
          minWidth,
          width
        ) &&
          fits(
            clearance(
              next.map(({ y }) => y),
              minHeight
            ),
            minHeight,
            height
          )
          ? next
          : selected
      }, [])
  const [left, right] = fitAxis(
    visible.map(({ x }) => x),
    width,
    minWidth
  )
  const [top, bottom] = fitAxis(
    visible.map(({ y }) => y),
    height,
    minHeight
  )
  return { margins: [left, right, top, bottom], visible: new Set(visible) }
}

function cellSize(root: HTMLElement) {
  const { gridTemplateAreas, gridTemplateColumns, gridTemplateRows } =
    getComputedStyle(root)
  const areas = Array.from(gridTemplateAreas.matchAll(/"([^"]+)"/g), (match) =>
    (match[1] ?? "").trim().split(/\s+/)
  )
  const row = areas.findIndex((cells) => cells.includes("plot"))
  const column = areas[row]?.indexOf("plot") ?? -1
  if (row < 0 || column < 0) return null
  const trackSize = (tracks: string, index: number) =>
    Number.parseFloat(
      tracks
        .replace(/\[[^\]]*\]/g, "")
        .trim()
        .split(/\s+/)[index] ?? ""
    ) || 0
  return {
    width: trackSize(gridTemplateColumns, column),
    height: trackSize(gridTemplateRows, row),
  }
}

export function useBarLabelClearance(rootRef: RefObject<Element | null>) {
  useIsoLayoutEffect(() => {
    const root = rootRef.current
    if (!(root instanceof HTMLElement)) return

    let frame = 0
    let plot: HTMLElement | null = null
    let observed = new Set<HTMLElement>()
    const update = () => {
      const nextPlot = root.querySelector<HTMLElement>(`:scope > ${PLOT}`)
      if (plot !== nextPlot) {
        if (plot) resize.unobserve(plot)
        if (nextPlot) resize.observe(nextPlot)
        plot = nextPlot
      }
      const labels = Array.from(
        plot?.querySelectorAll<HTMLElement>(MANAGED_LABEL) ?? []
      ).filter((label) => label.closest('[data-slot="chart"]') === root)
      const nextObserved = new Set(labels)
      observed.forEach((label) => {
        if (!nextObserved.has(label)) {
          resize.unobserve(label)
          omitLabel(label, false)
          applyLinePlacement(label, undefined)
        }
      })
      labels.forEach((label) => {
        if (!observed.has(label)) resize.observe(label)
      })
      observed = nextObserved

      if (plot?.querySelector(EMPTY)) return
      const active = labels.filter(
        (label) =>
          !label.matches("[data-hidden],[data-loading]") &&
          label.getClientRects().length > 0
      )
      const horizontal = root.dataset.orientation === "horizontal"
      const measurements = active
        .filter((label) => label.matches(LABEL))
        .map((label) => measure(label, horizontal))
      const size = measurements.length ? cellSize(root) : null
      const { margins, visible } = size
        ? layout(measurements, size.width, size.height)
        : { margins: [0, 0, 0, 0], visible: new Set(measurements) }
      const omitted = new Set(
        measurements
          .filter((label) => !visible.has(label))
          .map(({ element }) => element)
      )

      EDGES.forEach((edge, index) => {
        const property = propertyFor(edge)
        const value = `${Math.round((margins[index] ?? 0) * 64) / 64}px`
        if (root.style.getPropertyValue(property) !== value) {
          root.style.setProperty(property, value)
        }
      })
      labels.forEach((label) => omitLabel(label, omitted.has(label)))
      if (plot && labels.some((label) => label.matches(LINE_LABEL))) {
        const placements = updateLineLabels(plot, active, horizontal)
        labels
          .filter((label) => label.matches(LINE_LABEL))
          .forEach((label) => applyLinePlacement(label, placements.get(label)))
      }
    }
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }
    const resize = new ResizeObserver(schedule)
    const mutations = new MutationObserver((records) => {
      if (
        records.some(
          ({ target, type, attributeName, addedNodes, removedNodes }) =>
            target instanceof Element &&
            (attributeName === BAR_LABEL_ATTRIBUTE ||
              attributeName === LINE_LABEL_ATTRIBUTE ||
              target.matches(`${MANAGED_LABEL},[data-slot="chart-empty"]`) ||
              (type === "childList" &&
                (target === root ||
                  target === plot ||
                  (plot?.contains(target) &&
                    !target.closest("[data-slot=chart-canvas]") &&
                    [...addedNodes, ...removedNodes].some(
                      (node) =>
                        node instanceof Element &&
                        (node.matches(MANAGED_LABEL) ||
                          node.querySelector(MANAGED_LABEL))
                    )))))
        )
      )
        schedule()
    })
    resize.observe(root)
    mutations.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        "style",
        BAR_LABEL_ATTRIBUTE,
        LINE_LABEL_ATTRIBUTE,
        "data-chart-bar-gap",
        "data-hidden",
        "data-loading",
        "data-empty",
      ],
    })
    update()
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      mutations.disconnect()
    }
  }, [rootRef])
}
