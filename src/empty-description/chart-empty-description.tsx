"use client"
import { ChartEmptyPartState } from "../empty/chart-empty.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartEmptyDescriptionProps = PartProps<"div", ChartEmptyPartState>

/**
 * Text under the empty state's title, such as how to show an item.
 * Renders a `<div>` element.
 */
export function ChartEmptyDescription(props: ChartEmptyDescriptionProps) {
  return usePartRender({
    tag: "div",
    slot: "chart-empty-description",
    state: {},
    props,
  })
}

export declare namespace ChartEmptyDescription {
  type State = ChartEmptyPartState

  type Props = ChartEmptyDescriptionProps
}
