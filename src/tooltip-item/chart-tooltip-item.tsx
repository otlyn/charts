"use client"
import { ChartTooltipState } from "../tooltip/chart-tooltip.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartTooltipItemProps = PartProps<"div", ChartTooltipState>

/**
 * One row of the tooltip.
 * Renders a `<div>` element.
 */
export function ChartTooltipItem(props: ChartTooltipItemProps) {
  return usePartRender({
    tag: "div",
    slot: "chart-tooltip-item",
    state: {},
    props,
  })
}

export declare namespace ChartTooltipItem {
  type State = ChartTooltipState

  type Props = ChartTooltipItemProps
}
