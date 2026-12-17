"use client"
import { ChartLegendPartState } from "../legend/chart-legend.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartLegendValueProps = PartProps<"span", ChartLegendPartState>

/**
 * The value of an item, such as a slice's total.
 * Renders a `<span>` element.
 */
export function ChartLegendValue(props: ChartLegendValueProps) {
  return usePartRender({
    tag: "span",
    slot: "chart-legend-value",
    state: {},
    props,
  })
}

export declare namespace ChartLegendValue {
  type State = ChartLegendPartState

  type Props = ChartLegendValueProps
}
