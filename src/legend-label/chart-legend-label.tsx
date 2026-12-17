"use client"
import { ChartLegendPartState } from "../legend/chart-legend.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartLegendLabelProps = PartProps<"span", ChartLegendPartState>

/**
 * The name of an item.
 * Renders a `<span>` element.
 */
export function ChartLegendLabel(props: ChartLegendLabelProps) {
  return usePartRender({
    tag: "span",
    slot: "chart-legend-label",
    state: {},
    props,
  })
}

export declare namespace ChartLegendLabel {
  type State = ChartLegendPartState

  type Props = ChartLegendLabelProps
}
