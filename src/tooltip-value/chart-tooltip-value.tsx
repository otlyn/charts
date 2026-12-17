"use client"
import { ChartTooltipState } from "../tooltip/chart-tooltip.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartTooltipValueProps = PartProps<"span", ChartTooltipState>

/**
 * The value of a row.
 * Renders a `<span>` element.
 */
export function ChartTooltipValue(props: ChartTooltipValueProps) {
  return usePartRender({
    tag: "span",
    slot: "chart-tooltip-value",
    state: {},
    props,
  })
}

export declare namespace ChartTooltipValue {
  type State = ChartTooltipState

  type Props = ChartTooltipValueProps
}
