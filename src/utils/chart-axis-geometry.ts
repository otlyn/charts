import type { ECharts } from "echarts/core"
import { PLOT_BLEED, type AxisSide, type ChartSpec } from "./chart-options.js"
import { isCartesianFamily } from "./chart-families.js"
import { cssVariables, type Tick } from "./chart-axis-shared.js"
import type { AxisHighlight } from "./chart-axis-hover.js"

type ScaleTick = { value: number }
type Range = readonly [number, number]
export type ParallelBrush = {
  range: Range
  edge?: "low" | "high"
}

export function stepParallelBrush(
  ticks: readonly number[],
  range: Range | undefined,
  previous: ParallelBrush | undefined,
  key: "ArrowUp" | "ArrowDown",
  move: boolean
): ParallelBrush | undefined {
  const min = ticks[0]
  const max = ticks.at(-1)
  if (min === undefined || max === undefined || min >= max) {
    throw new Error("Otlyn Charts: Cannot resolve the parallel axis interval.")
  }
  const up = key === "ArrowUp"
  const round = (value: number) => Number(value.toPrecision(12))
  const step = round((max - min) / (ticks.length - 1))
  const delta = up ? step : -step
  const start = up ? min : max
  const [low, high] = range ?? [start, start]
  const edge =
    previous?.range[0] === low && previous.range[1] === high
      ? previous.edge
      : undefined
  if (move) {
    if (!range) return undefined
    const shift = Math.max(min - low, Math.min(max - high, delta))
    return { range: [round(low + shift), round(high + shift)], edge }
  }
  const moving = edge ?? (up ? "high" : "low")
  const nextLow = moving === "low" ? Math.max(min, round(low + delta)) : low
  const nextHigh = moving === "high" ? Math.min(max, round(high + delta)) : high
  return nextLow < nextHigh
    ? { range: [nextLow, nextHigh], edge: moving }
    : undefined
}

export function setParallelBrush(chart: ECharts, index: number, range?: Range) {
  chart.dispatchAction({
    type: "axisAreaSelect",
    parallelAxisIndex: index,
    intervals: range ? [range] : [],
  })
  chart.resize({ silent: true })
}
type EngineAxis = {
  type: string
  scale: {
    isBlank: () => boolean
    getTicks: () => readonly ScaleTick[]
    getLabel: (tick: ScaleTick) => string
  }
  dataToCoord: (value: number) => number
}

export type AxisGeometry = {
  revision: string
  layout: "cartesian" | "parallel"
  ticks: Partial<Record<AxisSide, readonly Tick[]>>
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

const isAxis = (value: unknown): value is EngineAxis =>
  isRecord(value) &&
  typeof value.type === "string" &&
  typeof value.dataToCoord === "function" &&
  isRecord(value.scale) &&
  typeof value.scale.isBlank === "function" &&
  typeof value.scale.getTicks === "function" &&
  typeof value.scale.getLabel === "function"

const horizontal = (side: AxisSide) => side === "bottom" || side === "top"

export const engineModel = (chart: ECharts) => {
  // ECharts exposes computed scales and native item graphics through its private model.
  const getModel: unknown = Reflect.get(chart, "getModel")
  if (typeof getModel !== "function") {
    throw new Error("Otlyn Charts: Cannot read the chart model.")
  }
  const model: unknown = getModel.call(chart)
  if (!isRecord(model) || typeof model.getComponent !== "function") {
    throw new Error("Otlyn Charts: Invalid chart model.")
  }
  return model
}

export const seriesGraphic = (chart: ECharts, index: number) => {
  const model = engineModel(chart)
  if (typeof model.getSeriesByIndex !== "function") {
    throw new Error("Otlyn Charts: Cannot resolve the chart series.")
  }
  const series: unknown = model.getSeriesByIndex(index)
  if (!isRecord(series) || typeof series.getData !== "function") {
    throw new Error("Otlyn Charts: Cannot resolve the chart series data.")
  }
  const data: unknown = series.getData()
  if (!isRecord(data) || typeof data.getItemGraphicEl !== "function") {
    throw new Error("Otlyn Charts: Cannot resolve the chart series shapes.")
  }
  const getShape = data.getItemGraphicEl
  return (item: number): unknown => getShape.call(data, item)
}

const readAxis = (model: Record<string, unknown>, name: string, index = 0) => {
  const getComponent = model.getComponent
  if (typeof getComponent !== "function") {
    throw new Error("Otlyn Charts: Cannot resolve a chart axis component.")
  }
  const component: unknown = getComponent.call(model, name, index)
  if (!isRecord(component) || !isAxis(component.axis)) {
    throw new Error(`Otlyn Charts: Cannot resolve ${name} ${index}.`)
  }
  return component.axis
}

const tickValue = (axis: EngineAxis, tick: ScaleTick) =>
  axis.type === "category" ? axis.scale.getLabel(tick) : tick.value

export const axisPointerHighlights = (
  chart: ECharts,
  axes: readonly { axisDim: string; value: number }[]
): readonly AxisHighlight[] => {
  const model = engineModel(chart)
  return axes.flatMap(({ axisDim, value }) => {
    const component =
      axisDim === "x" ? "xAxis" : axisDim === "y" ? "yAxis" : "singleAxis"
    if (axisDim !== "x" && axisDim !== "y" && axisDim !== "single") return []
    const axis = readAxis(model, component)
    const label = tickValue(axis, { value })
    const sides: readonly AxisSide[] =
      axisDim === "y" ? ["left", "right"] : ["top", "bottom"]
    return sides.map((side) => ({
      side,
      value: label,
      ...(axis.type === "category" && { index: value }),
    }))
  })
}

const animatedRowTicks = (
  chart: ECharts,
  spec: ChartSpec,
  ticks: readonly Tick[],
  height: number
) => {
  const family = spec.series[0]?.family
  if (
    (family?.type !== "heatmap" && family?.type !== "custom") ||
    ticks.length === 0
  )
    return ticks
  const getShape = seriesGraphic(chart, 0)
  return ticks.map((tick): Tick => {
    const index =
      family.type === "heatmap"
        ? family.data.findIndex(
            ({ value }) =>
              value[1] === family.yLabels.indexOf(String(tick.value))
          )
        : family.data.findIndex(({ name }) => name === tick.value)
    // A category with no observations still has its scale's category label.
    if (index === -1) return tick
    const element = getShape(index)
    if (
      !isRecord(element) ||
      !isRecord(element.shape) ||
      typeof element.shape.y !== "number" ||
      typeof element.shape.height !== "number"
    ) {
      throw new Error("Otlyn Charts: Invalid animated row axis shape.")
    }
    return {
      ...tick,
      style: cssVariables({
        "--chart-tick":
          (element.shape.y + element.shape.height / 2 - PLOT_BLEED) / height,
      }),
    }
  })
}

const parallelRange = (axis: EngineAxis): Range | undefined => {
  const model: unknown = Reflect.get(axis, "model")
  if (!isRecord(model) || !Array.isArray(model.activeIntervals)) {
    throw new Error("Otlyn Charts: Cannot resolve a parallel axis selection.")
  }
  const interval: unknown = model.activeIntervals[0]
  if (
    interval !== undefined &&
    (!Array.isArray(interval) ||
      interval.length !== 2 ||
      !interval.every(Number.isFinite))
  ) {
    throw new Error("Otlyn Charts: Invalid parallel axis selection.")
  }
  return interval && [interval[0], interval[1]]
}

export function finishParallelBrush(chart: ECharts, index: number) {
  const axis = readAxis(engineModel(chart), "parallelAxis", index)
  const range = parallelRange(axis)
  if (!range) return
  const height = Math.abs(
    axis.dataToCoord(range[1]) - axis.dataToCoord(range[0])
  )
  if (Math.round(height) <= 10) setParallelBrush(chart, index)
}

const pointTicks = (
  axis: EngineAxis,
  width: number,
  height: number,
  dimension: string
) => {
  const coordinateSystem: unknown = Reflect.get(axis, "coordinateSystem")
  if (
    !isRecord(coordinateSystem) ||
    typeof coordinateSystem.axisCoordToPoint !== "function"
  ) {
    throw new Error("Otlyn Charts: Cannot resolve a parallel axis position.")
  }
  const axisCoordToPoint = coordinateSystem.axisCoordToPoint
  const range = parallelRange(axis)
  const points = (axis.scale.isBlank() ? [] : axis.scale.getTicks()).map(
    (tick) => {
      const point: unknown = axisCoordToPoint.call(
        coordinateSystem,
        axis.dataToCoord(tick.value),
        dimension
      )
      if (
        !Array.isArray(point) ||
        typeof point[0] !== "number" ||
        typeof point[1] !== "number"
      ) {
        throw new Error("Otlyn Charts: Invalid parallel axis position.")
      }
      return {
        value: tick.value,
        brushed:
          range !== undefined &&
          range[0] <= tick.value &&
          tick.value <= range[1],
        x: point[0] / width,
        y: point[1] / height,
      }
    }
  )
  return { points, range }
}

/** Reads the engine's actual scales, including nice ticks and category centers. */
export function readAxisGeometry(
  chart: ECharts,
  spec: ChartSpec
): AxisGeometry {
  const revision = JSON.stringify(spec)
  const family = spec.series[0]?.family
  const width = chart.getWidth()
  const height = chart.getHeight()
  if (width <= 0 || height <= 0 || !family) {
    return { revision, layout: "cartesian", ticks: {} }
  }
  const model = engineModel(chart)
  if (family.type === "parallel") {
    const labels = family.dimensions.flatMap((name, index) => {
      const axis = readAxis(model, "parallelAxis", index)
      const { points, range } = pointTicks(axis, width, height, `dim${index}`)
      const top = points.reduce<(typeof points)[number] | undefined>(
        (top, point) => (!top || point.y < top.y ? point : top),
        undefined
      )
      const direction = index === family.dimensions.length - 1 ? 1 : -1
      const values = points.map(({ value, x, y, brushed }): Tick => ({
        value,
        brushed,
        dimension: name,
        style: cssVariables({
          "--chart-x": x + (direction * 8) / width,
          "--chart-y": y,
          "--chart-dx": direction,
          "--chart-dy": 0,
        }),
      }))
      return top
        ? [
            {
              value: name,
              dimension: name,
              parallelAxis: {
                index,
                range,
                ticks: points.map(({ value }) => value),
              },
              brushed: range !== undefined,
              clearBrush: range
                ? () => setParallelBrush(chart, index)
                : undefined,
              style: cssVariables({
                "--chart-x": top.x,
                "--chart-y": top.y - 14 / height,
                "--chart-dx": 0,
                "--chart-dy": -1,
              }),
            },
            ...values,
          ]
        : values
    })
    return {
      revision,
      layout: "parallel",
      ticks: { bottom: labels, top: labels },
    }
  }
  const cartesian = isCartesianFamily(family)
  if (!cartesian && family.type !== "themeRiver") {
    return { revision, layout: "cartesian", ticks: {} }
  }
  const bleed = cartesian ? PLOT_BLEED : 0
  const plotWidth = width - 2 * bleed
  const plotHeight = height - 2 * bleed
  if (plotWidth <= 0 || plotHeight <= 0) {
    return { revision, layout: "cartesian", ticks: {} }
  }
  const sideTicks = (side: AxisSide): Tick[] => {
    const axis = readAxis(
      model,
      family.type === "themeRiver"
        ? "singleAxis"
        : horizontal(side)
          ? "xAxis"
          : "yAxis"
    )
    const toGlobalCoord: unknown = Reflect.get(axis, "toGlobalCoord")
    if (typeof toGlobalCoord !== "function") {
      throw new Error("Otlyn Charts: Cannot resolve a chart axis position.")
    }
    return (axis.scale.isBlank() ? [] : axis.scale.getTicks()).map(
      (tick): Tick => {
        const pixel: unknown = toGlobalCoord.call(
          axis,
          axis.dataToCoord(tick.value)
        )
        if (typeof pixel !== "number" || !Number.isFinite(pixel)) {
          throw new Error("Otlyn Charts: Invalid chart axis position.")
        }
        return {
          value: tickValue(axis, tick),
          ...(axis.type === "time" && {
            formattedValue: axis.scale.getLabel(tick),
          }),
          style: cssVariables({
            "--chart-tick":
              (pixel - bleed) / (horizontal(side) ? plotWidth : plotHeight),
          }),
        }
      }
    )
  }
  const ticks: AxisGeometry["ticks"] = Object.fromEntries(
    (["bottom", "top", "left", "right"] as const)
      .filter((side) => family.type !== "themeRiver" || horizontal(side))
      .map((side) => [side, sideTicks(side)])
  )
  if (family.type !== "heatmap" && family.type !== "custom") {
    return { revision, layout: "cartesian", ticks }
  }
  const rows = animatedRowTicks(chart, spec, ticks.left ?? [], plotHeight)
  return {
    revision,
    layout: "cartesian",
    ticks: { ...ticks, left: rows, right: rows },
  }
}
