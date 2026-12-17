"use client"
import { ChartEmptyPartState } from "../empty/chart-empty.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartEmptyTitleProps = PartProps<"div", ChartEmptyPartState>

/**
 * The heading of the empty state.
 * Renders a `<div>` element.
 */
export function ChartEmptyTitle(props: ChartEmptyTitleProps) {
  return usePartRender({
    tag: "div",
    slot: "chart-empty-title",
    state: {},
    props,
  })
}

export declare namespace ChartEmptyTitle {
  type State = ChartEmptyPartState

  type Props = ChartEmptyTitleProps
}
