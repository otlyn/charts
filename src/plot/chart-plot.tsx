"use client"

import * as React from "react"
import type { ChartLayout } from "../utils/chart-options.js"
import {
  loadingAttributes,
  useChartContext,
  type ChartLoadingStatus,
} from "../root/chart-root-context.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"
import { barLabelPlotMargin } from "../root/use-bar-label-clearance.js"

export type ChartPlotState = {
  layout: ChartLayout
  loadingStatus: ChartLoadingStatus
}

export type ChartPlotProps = PartProps<"div", ChartPlotState>

/**
 * Holds the canvas, gridlines, and overlays.
 * Renders a `<div>` element.
 */
export function ChartPlot(props: ChartPlotProps) {
  const { layout, loadingStatus } = useChartContext()
  return usePartRender({
    tag: "div",
    slot: "chart-plot",
    state: React.useMemo(
      () => ({ layout, loadingStatus }),
      [layout, loadingStatus]
    ),
    stateAttributesMapping: loadingAttributes,
    defaultStyle: layout === "cartesian" ? barLabelPlotMargin : undefined,
    props,
  })
}

export declare namespace ChartPlot {
  type Props = ChartPlotProps
  type State = ChartPlotState
}
