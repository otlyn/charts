"use client"
import * as React from "react"
import {
  emptyPlaceholder,
  chartLayout,
  PLOT_BLEED,
  type ChartOrientation,
  type EmptyPlaceholderVariant,
} from "../utils/chart-options.js"
import { ChartEmptyContext } from "../empty/chart-empty.js"
import { useChartContext } from "../root/chart-root-context.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartEmptyPlaceholderState = {
  /** The shape drawn. */
  variant: EmptyPlaceholderVariant
  /** The direction placeholder bars run in. */
  orientation: ChartOrientation
}

export type ChartEmptyPlaceholderProps = PartProps<
  "svg",
  ChartEmptyPlaceholderState
> & {
  /** The shape to draw. Defaults to one that looks like the chart. */
  variant?: EmptyPlaceholderVariant
}

/**
 * A faint shape of the chart behind the empty state's text. Lines are
 * stroked; every other shape is filled.
 * Place it in `<Chart.Empty>`. Renders an `<svg>` element.
 */
export function ChartEmptyPlaceholder({
  variant: variantProp,
  ...props
}: ChartEmptyPlaceholderProps) {
  const { spec, size } = useChartContext()
  const viewport = React.useContext(ChartEmptyContext)
  const bleed = chartLayout(spec) === "cartesian" ? 2 * PLOT_BLEED : 0
  const placeholderSize = viewport
    ? { width: viewport.width + bleed, height: viewport.height + bleed }
    : size
  const orientation = spec.orientation
  const { variant, width, height, paths } = emptyPlaceholder(
    spec,
    placeholderSize,
    variantProp
  )

  return usePartRender({
    tag: "svg",
    slot: "chart-empty-placeholder",
    state: { variant, orientation },
    props: {
      ...props,
      children: paths.map((path) => <path key={path} d={path} />),
    },
    defaultProps: {
      "aria-hidden": true,
      viewBox: `0 0 ${width} ${height}`,
      fillRule: "evenodd",
      strokeLinecap: "round",
      strokeLinejoin: "round",
    },
  })
}

export declare namespace ChartEmptyPlaceholder {
  type Props = ChartEmptyPlaceholderProps
  type State = ChartEmptyPlaceholderState
  type Variant = EmptyPlaceholderVariant
}
