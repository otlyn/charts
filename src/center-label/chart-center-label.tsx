"use client"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartCenterLabelState = Record<string, never>

export type ChartCenterLabelProps = PartProps<"span", ChartCenterLabelState>

/**
 * The caption under the center value.
 * Renders a `<span>` element.
 */
export function ChartCenterLabel(props: ChartCenterLabelProps) {
  return usePartRender({
    tag: "span",
    slot: "chart-center-label",
    state: {},
    props,
  })
}

export declare namespace ChartCenterLabel {
  type State = ChartCenterLabelState

  type Props = ChartCenterLabelProps
}
