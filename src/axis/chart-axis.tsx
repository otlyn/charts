"use client"
import * as React from "react"
import {
  axisTicks,
  namesSide,
  radarTicks,
  sizingTicks,
  type AxisSide,
  type ChartLayout,
  type ChartSize,
  type ChartSpec,
} from "../utils/chart-options.js"
import { useAxisLabelDensity } from "../utils/chart-axis-density.js"
import type { AxisGeometry } from "../utils/chart-axis-geometry.js"
import {
  AxisContext,
  AxisLayout,
  Tick,
  cssVariables,
  positionTicks,
  repeat,
} from "../utils/chart-axis-shared.js"
import {
  loadingAttributes,
  useChartContext,
  useChartPart,
  type ChartLoadingStatus,
} from "../root/chart-root-context.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"
import { barLabelPlotMargin } from "../root/use-bar-label-clearance.js"

// Reserves the widest labels' space in the labels' own grid cell, unseen.
const SIZER_STYLE: React.CSSProperties = {
  visibility: "hidden",
  display: "grid",
  gridArea: "1 / 1",
}

export type ChartAxisState = {
  /** The plot edge. Absent for radar and parallel layouts. */
  side?: AxisSide
  /** Radial around radar spokes; parallel across dimension axes. */
  layout: AxisLayout
  loadingStatus: ChartLoadingStatus
}

export type ChartAxisProps = PartProps<"div", ChartAxisState> & {
  /** Defaults to the side the names run along. */
  side?: AxisSide
}

const isHorizontal = (side: AxisSide) => side === "top" || side === "bottom"

const categoryLabels = (spec: ChartSpec, side: AxisSide) => {
  const family = spec.series[0]?.family

  if (family?.type === "heatmap") {
    return isHorizontal(side) ? family.xLabels : family.yLabels
  }
  if (family?.type === "custom" && !isHorizontal(side)) {
    return spec.series[0]?.names
  }
  if (
    (family?.type === "boxplot" || family?.type === "candlestick") &&
    isHorizontal(side)
  ) {
    return family.data.map(({ name }) => name)
  }
  return undefined
}

const startTicks = (values: readonly (string | number)[]): Tick[] =>
  values.map((value) => ({
    value,
    style: cssVariables({ "--chart-tick": 0 }),
  }))

const layoutTicks = ({
  spec,
  layout,
  side,
  size,
  geometry,
  labels,
}: {
  spec: ChartSpec
  layout: ChartLayout
  side: AxisSide
  size: ChartSize
  geometry: AxisGeometry | null
  labels: readonly (string | number)[] | undefined
}): readonly Tick[] => {
  if (layout === "radar") {
    return radarTicks(spec, size).map(({ value, x, y, dx, dy }) => ({
      value,
      style: cssVariables({
        "--chart-x": x,
        "--chart-y": y,
        "--chart-dx": dx,
        "--chart-dy": dy,
      }),
    }))
  }
  if (layout === "cartesian") {
    return positionTicks(axisTicks(spec, side, size))
  }
  if (layout !== "specialized") {
    return []
  }
  if (geometry) {
    return geometry.ticks[side] ?? []
  }
  // Loading hides these anchors, but they reserve label space before drawing.
  const names = spec.series[0]?.names ?? []

  return startTicks(
    labels ?? (side === namesSide(spec) && names.length ? names : [0])
  )
}

/**
 * Labels along a plot edge, radar spokes, or parallel dimensions.
 * Specialized Cartesian families use their engine's computed ticks.
 * Renders a `<div>` element.
 */
export function ChartAxis({
  side: sideProp,
  children,
  ...props
}: ChartAxisProps) {
  const { spec, layout, size, loadingStatus, axisGeometry } = useChartContext()
  const radial = layout === "radar"
  const side = sideProp ?? namesSide(spec)

  useChartPart({ kind: "axis", side: sideProp })

  const parallel =
    layout === "specialized" && spec.series[0]?.family?.type === "parallel"
  // Retain sizing anchors only while their coordinate layout remains compatible.
  const geometry =
    axisGeometry?.layout === (parallel ? "parallel" : "cartesian")
      ? axisGeometry
      : null
  const labels = categoryLabels(spec, side)
  const ticks = layoutTicks({ spec, layout, side, size, geometry, labels })
  const sizers: readonly Tick[] =
    layout === "cartesian"
      ? positionTicks(sizingTicks(spec, side, size))
      : startTicks(
          (labels ?? []).filter(
            (value) => !ticks.some((tick) => tick.value === value)
          )
        )
  const axisSide = radial || parallel ? undefined : side
  const axisLayout: AxisLayout = radial
    ? "radial"
    : parallel
      ? "parallel"
      : "cartesian"
  const density = useAxisLabelDensity(
    axisLayout === "cartesian",
    isHorizontal(side)
  )
  const visible = new Set(density.visible)
  const labelTicks = ticks.map((tick, index) => ({
    ...tick,
    hidden: density.visible !== null && !visible.has(index),
  }))
  const template = children

  const element = usePartRender({
    tag: "div",
    slot: "chart-axis",
    state: React.useMemo(
      () => ({ side: axisSide, layout: axisLayout, loadingStatus }),
      [axisSide, axisLayout, loadingStatus]
    ),
    stateAttributesMapping: loadingAttributes,
    defaultStyle:
      axisLayout !== "cartesian"
        ? undefined
        : isHorizontal(side)
          ? {
              marginLeft: barLabelPlotMargin.marginLeft,
              marginRight: barLabelPlotMargin.marginRight,
            }
          : {
              marginTop: barLabelPlotMargin.marginTop,
              marginBottom: barLabelPlotMargin.marginBottom,
            },
    ref: density.ref,
    props: {
      ...props,
      children: (
        <>
          {template != null && repeat(labelTicks, template)}
          {template != null && sizers.length > 0 && (
            // Reserve the full selection's label space, using the same template.
            <span
              aria-hidden="true"
              data-slot="chart-axis-sizer"
              style={SIZER_STYLE}
            >
              {repeat(
                sizers.map((tick) => ({ ...tick, hidden: true })),
                template
              )}
            </span>
          )}
        </>
      ),
    },
  })

  return (
    <AxisContext.Provider value={{ side: axisSide, layout: axisLayout }}>
      {element}
    </AxisContext.Provider>
  )
}

export declare namespace ChartAxis {
  type Props = ChartAxisProps
  type State = ChartAxisState
}
