import { familyPoint, streamgraphTimes } from "./chart-families.js"
import {
  chartLayout,
  nameTicks,
  namesSide,
  type AxisSide,
  type ChartSpec,
  type EventParams,
} from "./chart-options.js"

export type AxisHighlight = {
  side?: AxisSide
  value: string | number
  dimension?: string
  index?: number
}

export type AxisLabelTarget =
  | { kind: "parallel"; index: number; value: string }
  | { kind: "axis"; axisDim: "x" | "y" | "single"; value: number }
  | {
      kind: "item"
      seriesIndex: number
      dataIndex: number
      seriesName: string
      name: string
    }

// What shows a category's tooltip without the pointer on the plot: a hovered
// axis label, or the category the focused canvas shows from the keyboard.
export type AxisLabelInteraction = {
  hover: { id: string; target: AxisLabelTarget } | null
  focus: { id: string; target: AxisLabelTarget } | null
}

export const axisLabelTarget = (
  spec: ChartSpec,
  side: AxisSide | undefined,
  value: string | number,
  index: number | undefined,
  hasStackLabels = false
): AxisLabelTarget | null => {
  if (!side) return null
  const horizontal = side === "top" || side === "bottom"
  if (chartLayout(spec) === "cartesian") {
    if (
      (!spec.tooltip && !hasStackLabels) ||
      horizontal !== (namesSide(spec) === "bottom") ||
      index === undefined ||
      nameTicks(spec)[index]?.value !== value ||
      !spec.series.some(
        (series) =>
          !spec.hidden.includes(series.id) &&
          series.names[index] === value &&
          series.values[index] !== undefined
      )
    ) {
      return null
    }
    return {
      kind: "axis",
      axisDim: horizontal ? "x" : "y",
      value: index,
    }
  }
  if (!spec.tooltip) return null
  const series = spec.series[0]
  const input = series?.family
  if (!input || !series || spec.hidden.includes(series.id)) return null
  if (input.type === "themeRiver") {
    return horizontal &&
      typeof value === "number" &&
      streamgraphTimes(input.data, spec).includes(value)
      ? { kind: "axis", axisDim: "single", value }
      : null
  }
  if (
    !["boxplot", "candlestick", "pictorialBar", "custom"].includes(
      input.type
    ) ||
    horizontal !== (input.type !== "custom") ||
    typeof value !== "string"
  ) {
    return null
  }
  const visible = input.data.filter(
    (datum) => !spec.hidden.includes(datum.name)
  )
  const data = input.type === "boxplot" ? visible : input.data
  const dataIndex = data.findIndex((datum) => datum.name === value)
  return dataIndex < 0 || !visible.some((datum) => datum.name === value)
    ? null
    : {
        kind: "item",
        seriesIndex: 0,
        dataIndex,
        seriesName: series.id,
        name: value,
      }
}

// The categories keyboard navigation can show, in the order they're drawn:
// left to right, or top to bottom on a left category axis.
const keyboardValues = (spec: ChartSpec): readonly (string | number)[] => {
  if (chartLayout(spec) === "cartesian") {
    return nameTicks(spec).map(({ value }) => value)
  }
  const input = spec.series[0]?.family
  switch (input?.type) {
    case "themeRiver":
      return streamgraphTimes(input.data, spec)
    case "boxplot":
    case "candlestick":
    case "pictorialBar":
      return input.data.map(({ name }) => name)
    case "custom":
      // Interval ranges draw their rows bottom-up.
      return input.data.map(({ name }) => name).reverse()
    default:
      return []
  }
}

// Each value's target, as hovering its axis label would show it; values a
// label couldn't show, such as hidden items, are skipped.
export const keyboardTargets = (spec: ChartSpec, hasStackLabels = false) => {
  const family = spec.series[0]?.family
  if (family?.type === "parallel") {
    return family.dimensions.map((value, index) => ({
      index,
      target: { kind: "parallel" as const, index, value },
    }))
  }
  const side = namesSide(spec)

  return keyboardValues(spec).flatMap((value, index) => {
    const target = axisLabelTarget(spec, side, value, index, hasStackLabels)
    return target ? [{ index, target }] : []
  })
}

export type ChartKeyboardAction =
  { kind: "show"; index: number } | { kind: "dismiss" }

const STEPS: Record<"horizontal" | "vertical", Record<string, -1 | 1>> = {
  horizontal: { ArrowLeft: -1, ArrowRight: 1 },
  vertical: { ArrowUp: -1, ArrowDown: 1 },
}

/**
 * What a key does on a focused canvas, given the navigable category indices
 * and the one shown last. Arrows stop at the ends; an arrow with nothing shown
 * starts from the end it points away from. Unhandled keys return `null`.
 */
export const keyboardAction = (
  indices: readonly number[],
  current: number | null,
  key: string,
  side: AxisSide
): ChartKeyboardAction | null => {
  const first = indices[0]
  const last = indices[indices.length - 1]
  if (first === undefined || last === undefined) return null
  if (key === "Escape") return { kind: "dismiss" }
  if (key === "Home") return { kind: "show", index: first }
  if (key === "End") return { kind: "show", index: last }

  const step =
    STEPS[side === "top" || side === "bottom" ? "horizontal" : "vertical"][key]
  if (step === undefined) return null
  const position = current === null ? -1 : indices.indexOf(current)
  if (position < 0) return { kind: "show", index: step > 0 ? first : last }

  const next = Math.min(Math.max(position + step, 0), indices.length - 1)
  return { kind: "show", index: indices[next] ?? first }
}

export const axisHighlightsAtPoint = (
  spec: ChartSpec,
  params: EventParams
): readonly AxisHighlight[] => {
  const layout = chartLayout(spec)
  if (layout === "radar") {
    return hoveredSeries(spec, params.name)
      ? nameTicks(spec).map(({ value }) => ({ value }))
      : []
  }
  if (layout === "cartesian") {
    const series = hoveredSeries(spec, params.seriesName)
    const value = series?.names[params.dataIndex ?? -1]
    const side = namesSide(spec)
    return value === undefined
      ? []
      : [
          { side, value, index: params.dataIndex },
          {
            side: side === "bottom" ? "top" : "right",
            value,
            index: params.dataIndex,
          },
        ]
  }
  if (layout !== "specialized") return []
  const series = hoveredSeries(spec, params.seriesName)
  if (!series) return []
  const input = series.family
  const point = familyPoint(series, params)
  if (!input || !point || spec.hidden.includes(point.id)) return []
  const horizontal = (value: string | number): AxisHighlight[] => [
    { side: "bottom", value },
    { side: "top", value },
  ]
  const vertical = (value: string | number): AxisHighlight[] => [
    { side: "left", value },
    { side: "right", value },
  ]
  switch (input.type) {
    case "heatmap": {
      const [x, y] = point.values ?? []
      const column = x === undefined ? undefined : input.xLabels[x]
      const row = y === undefined ? undefined : input.yLabels[y]
      return [
        ...(column === undefined ? [] : horizontal(column)),
        ...(row === undefined ? [] : vertical(row)),
      ]
    }
    case "boxplot":
    case "candlestick":
    case "pictorialBar":
      return horizontal(point.name)
    case "custom":
      return vertical(point.name)
    case "scatter":
    case "effectScatter": {
      const [x, y] = point.values ?? []
      return [
        ...(x === undefined ? [] : horizontal(x)),
        ...(y === undefined ? [] : vertical(y)),
      ]
    }
    default:
      return []
  }
}

const hoveredSeries = (spec: ChartSpec, id: string | undefined) =>
  spec.series.find(
    (series) => series.id === id && !spec.hidden.includes(series.id)
  )
