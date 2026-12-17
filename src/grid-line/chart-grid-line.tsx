"use client"
import * as React from "react"
import {
  GridContext,
  GridOrientation,
  useTick,
} from "../utils/chart-axis-shared.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartGridLineState = { orientation: GridOrientation; zero: boolean }

export type ChartGridLineProps = PartProps<"div", ChartGridLineState>

/**
 * One gridline, repeated for every value tick.
 * Renders a `<div>` element.
 */
export function ChartGridLine(props: ChartGridLineProps) {
  const { style, value } = useTick("ChartGridLine")
  const zero = value === 0
  const orientation = React.useContext(GridContext)

  return usePartRender({
    tag: "div",
    slot: "chart-grid-line",
    state: React.useMemo(() => ({ orientation, zero }), [orientation, zero]),
    props,
    defaultStyle: style,
  })
}

export declare namespace ChartGridLine {
  type Props = ChartGridLineProps
  type State = ChartGridLineState
  type CssVariables = "--chart-tick"
}
