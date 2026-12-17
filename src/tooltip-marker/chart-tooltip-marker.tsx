"use client"
import * as React from "react"
import { MarkerVariant } from "../utils/chart-tooltip-shared.js"
import { chartColorStyle } from "../root/chart-root-context.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartTooltipMarkerState = { variant: MarkerVariant }

export type ChartTooltipMarkerProps = PartProps<
  "span",
  ChartTooltipMarkerState
> & {
  variant?: MarkerVariant
  /** Any CSS color, such as an item's `color`. */
  color?: string
}

/**
 * The color swatch of a row.
 * Renders a `<span>` element.
 */
export function ChartTooltipMarker({
  variant = "dot",
  color,
  ...props
}: ChartTooltipMarkerProps) {
  return usePartRender({
    tag: "span",
    slot: "chart-tooltip-marker",
    state: React.useMemo(() => ({ variant }), [variant]),
    props,
    defaultStyle: chartColorStyle(color),
  })
}

export declare namespace ChartTooltipMarker {
  type Props = ChartTooltipMarkerProps
  type State = ChartTooltipMarkerState
  type CssVariables = "--chart-color"
}
