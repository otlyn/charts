"use client"
import { ChartEmptyPartState } from "../empty/chart-empty.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartEmptyActionProps = PartProps<"div", ChartEmptyPartState>

/**
 * Lays out the empty state's buttons, such as one that shows every item
 * through the chart's `actionsRef`.
 * Renders a `<div>` element.
 */
export function ChartEmptyAction(props: ChartEmptyActionProps) {
  return usePartRender({
    tag: "div",
    slot: "chart-empty-action",
    state: {},
    props,
  })
}

export declare namespace ChartEmptyAction {
  type State = ChartEmptyPartState

  type Props = ChartEmptyActionProps
}
