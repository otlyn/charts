"use client"
import * as React from "react"
import { gridLineOrientation, valueTicks } from "../utils/chart-options.js"
import {
  GridContext,
  GridOrientation,
  positionTicks,
  repeat,
  type Tick,
} from "../utils/chart-axis-shared.js"
import {
  loadingAttributes,
  useChartContext,
  useChartPart,
  type ChartLoadingStatus,
} from "../root/chart-root-context.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartGridState = {
  /** The direction the gridlines run in. */
  orientation: GridOrientation
  loadingStatus: ChartLoadingStatus
}

export type ChartGridProps = PartProps<"div", ChartGridState>

// Numeric domains change tick values; gridlines keep their positional identity.
const stableGridKeys = (ticks: readonly Tick[]) =>
  ticks.map((_, index) => index)

/**
 * Gridlines across the value axis. On a radar chart, turns on its web; on pie
 * charts, it is ignored, so a chart can switch type without
 * changing its parts. Directional lines use DOM gridlines at engine ticks;
 * other specialized families use it to enable native gridlines.
 * Renders a `<div>` element on bar and line charts.
 */
export function ChartGrid({ children, ...props }: ChartGridProps) {
  const { spec, layout, size, loadingStatus, axisGeometry } = useChartContext()
  const lines =
    layout === "specialized" && spec.series[0]?.family?.type === "lines"
  const orientation = lines ? "horizontal" : gridLineOrientation(spec)

  useChartPart({ kind: "grid" })

  const ticks = lines
    ? (axisGeometry?.ticks.left ?? [])
    : positionTicks(valueTicks(spec, size))
  const bottom = axisGeometry?.ticks.bottom ?? []

  const element = usePartRender({
    tag: "div",
    slot: "chart-grid",
    state: React.useMemo<ChartGridState>(
      () => ({ orientation, loadingStatus }),
      [orientation, loadingStatus]
    ),
    props: {
      ...props,
      children: (
        <>
          {repeat(ticks, children, lines ? stableGridKeys(ticks) : undefined)}
          {lines && (
            <GridContext.Provider value="vertical">
              {repeat(bottom, children, stableGridKeys(bottom))}
            </GridContext.Provider>
          )}
        </>
      ),
    },
    stateAttributesMapping: loadingAttributes,
  })

  return layout === "cartesian" || lines ? (
    <GridContext.Provider value={orientation}>{element}</GridContext.Provider>
  ) : null
}

export declare namespace ChartGrid {
  type Props = ChartGridProps
  type State = ChartGridState
}
