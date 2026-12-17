"use client"
import * as React from "react"
import {
  labelSide,
  seriesLabelAnchors,
  stackLabelAnchors,
  type ChartSeriesLabelSide,
} from "../utils/chart-labels.js"
import {
  registerPositionProperties,
  SeriesLabel,
} from "../utils/chart-series-label-shared.js"
import {
  useChartContext,
  useChartPart,
  useChartSeriesContext,
  type ChartLoadingStatus,
} from "../root/chart-root-context.js"
import { type PartProps } from "../utils/use-part-render.js"
import type { SeriesSpec } from "../utils/chart-options.js"

/** The item a label shows. */
export type ChartSeriesLabelItem = {
  /** The legend id. For a stack total, the id of the series rendering the label. */
  id: string
  /** The point's name, such as its month. */
  name: string
  /** The point's index in the data. */
  index: number
  value: number
  /** The value, formatted with the chart's `format` and `locale`. */
  formattedValue: string
  /**
   * The value's share, from 0 to 1, of its category's shown total on bar and
   * line charts, of the shown slices on a pie, of the widest shown stage on
   * a funnel, of the shown tiles on a treemap, of the heatmap row's absolute
   * total, and of the shown top-level sunburst total.
   */
  share: number
}

export type ChartSeriesLabelState = {
  /** Where the label sits against its shape. */
  side: ChartSeriesLabelSide
  /** Whether the label's item is hidden. */
  hidden: boolean
  /** Whether the chart interaction emphasizes this label's item or category. */
  highlighted: boolean
  /**
   * `starting` while the item's shape grows back in after it is shown, and
   * `ending` while it shrinks out after it is hidden, as `data-starting-style`
   * and `data-ending-style`. Each lasts until the shape's animation and the
   * label's own transitions have finished.
   */
  transitionStatus: ChartSeriesLabelTransitionStatus
  loadingStatus: ChartLoadingStatus
}

export type ChartSeriesLabelTransitionStatus = "starting" | "ending" | undefined

export type ChartSeriesLabelProps = Omit<
  PartProps<"span", ChartSeriesLabelState>,
  "children"
> & {
  /**
   * Inside each shape, or past its end. Outside stacked bars show one net
   * total of visible segments per category, above vertical stacks or to the
   * right of horizontal stacks. An emphasized series uses the same position.
   * Defaults to outside bars and points, and inside slices and stages.
   * Treemap tiles and heatmap cells always use inside labels. Outside
   * sunburst labels show only leaf sectors, beyond the outer ring.
   */
  side?: ChartSeriesLabelSide
  /** Replaces the label, or renders it from its item when given a function. */
  children?: React.ReactNode | ((item: ChartSeriesLabelItem) => React.ReactNode)
}

const lineLabelAlignment = (index: number, count: number) => {
  if (count === 1) return "middle"
  if (index === 0) return "start"
  if (index === count - 1) return "end"
  return "middle"
}

/**
 * A label on each item of its series, such as a bar, a slice, a stage,
 * a treemap tile, a heatmap cell, or a sunburst sector.
 * Place it in `<Chart.Series>`. Series without labels yet, such as a radar,
 * render none. Renders a `<span>` element for each item.
 */
export function ChartSeriesLabel({
  side: sideProp,
  ...props
}: ChartSeriesLabelProps) {
  const id = useChartSeriesContext("ChartSeriesLabel")
  const { spec, size } = useChartContext()
  const side = labelSide(spec, id, sideProp)
  const series = spec.series.find((item) => item.id === id)
  const treemap = series?.family?.type === "treemap"

  React.useEffect(registerPositionProperties, [])

  if (
    side === "outside" &&
    series?.type === "bar" &&
    series.stack !== undefined
  ) {
    return <StackLabels series={series} stack={series.stack} props={props} />
  }

  return seriesLabelAnchors(spec, id, size, side).map((anchor) => (
    <SeriesLabel
      key={`${anchor.id}#${anchor.index}`}
      anchor={anchor}
      side={side}
      treemap={treemap}
      series={id}
      bar={series?.type === "bar"}
      pointAlignment={
        side === "outside" && series?.type === "line"
          ? lineLabelAlignment(anchor.index, series.values.length)
          : undefined
      }
      props={props}
    />
  ))
}

function StackLabels({
  series,
  stack,
  props,
}: {
  series: SeriesSpec
  stack: string
  props: Omit<ChartSeriesLabelProps, "side">
}) {
  const { spec, size, store, legendItem, plotItem, axisLabelInteraction } =
    useChartContext()
  const id = useChartPart({ kind: "stack-label", stack })
  const parts = React.useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot
  )
  const owner = parts.find(
    ({ entry }) => entry.kind === "stack-label" && entry.stack === stack
  )
  if (owner?.id !== id) return null

  const axisHover = axisLabelInteraction.hover?.target
  const axisTarget =
    axisHover ??
    (!plotItem && !legendItem ? axisLabelInteraction.focus?.target : null)
  const activeId = axisTarget ? null : (legendItem ?? plotItem)
  const emphasized = spec.series.find(
    (item) =>
      item.id === activeId &&
      item.type === "bar" &&
      item.stack === stack &&
      !spec.hidden.includes(item.id)
  )
  return stackLabelAnchors(spec, series, size, emphasized).map((anchor) => (
    <SeriesLabel
      key={anchor.index}
      anchor={anchor}
      side="outside"
      treemap={false}
      series={series.id}
      bar
      props={props}
    />
  ))
}

export declare namespace ChartSeriesLabel {
  type Props = ChartSeriesLabelProps
  type State = ChartSeriesLabelState
  type Item = ChartSeriesLabelItem
  type Side = ChartSeriesLabelSide
  type TransitionStatus = ChartSeriesLabelTransitionStatus
  type CssVariables =
    | "--chart-x"
    | "--chart-y"
    | "--chart-angle"
    | "--chart-radius"
    | "--chart-dx"
    | "--chart-dy"
    | "--chart-width"
    | "--chart-height"
    | "--chart-ease"
}
