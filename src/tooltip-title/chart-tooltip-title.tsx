"use client"
import { ChartTooltipState } from "../tooltip/chart-tooltip.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartTooltipTitleProps = PartProps<"div", ChartTooltipState>

/**
 * The tooltip's heading, such as the hovered month.
 * Renders a `<div>` element.
 */
export function ChartTooltipTitle(props: ChartTooltipTitleProps) {
  return usePartRender({
    tag: "div",
    slot: "chart-tooltip-title",
    state: {},
    props,
  })
}

export declare namespace ChartTooltipTitle {
  type State = ChartTooltipState

  type Props = ChartTooltipTitleProps
}
