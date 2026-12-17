"use client"
import { ChartTooltipState } from "../tooltip/chart-tooltip.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartTooltipLabelProps = PartProps<"span", ChartTooltipState>

/**
 * The name of a row, such as a series' label.
 * Renders a `<span>` element.
 */
export function ChartTooltipLabel(props: ChartTooltipLabelProps) {
  return usePartRender({
    tag: "span",
    slot: "chart-tooltip-label",
    state: {},
    props,
  })
}

export declare namespace ChartTooltipLabel {
  type State = ChartTooltipState

  type Props = ChartTooltipLabelProps
}
