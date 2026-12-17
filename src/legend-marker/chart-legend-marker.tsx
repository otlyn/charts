"use client"
import { ChartLegendPartState } from "../legend/chart-legend.js"
import { chartColorStyle } from "../root/chart-root-context.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartLegendMarkerProps = PartProps<"span", ChartLegendPartState> & {
  /** Any CSS color. Defaults to the item's color. */
  color?: string
}

/**
 * The color swatch of an item.
 * Renders a `<span>` element.
 */
export function ChartLegendMarker({ color, ...props }: ChartLegendMarkerProps) {
  return usePartRender({
    tag: "span",
    slot: "chart-legend-marker",
    state: {},
    props,
    defaultStyle: chartColorStyle(color),
  })
}

export declare namespace ChartLegendMarker {
  type State = ChartLegendPartState

  type Props = ChartLegendMarkerProps
  type CssVariables = "--chart-color"
}
