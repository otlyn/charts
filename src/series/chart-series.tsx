"use client"
import * as React from "react"
import { seriesInputId, type SeriesInput } from "../utils/chart-options.js"
import {
  SeriesItemClickEventDetails,
  WithoutClickable,
} from "../utils/chart-runtime.js"
import {
  ChartSeriesContext,
  useChartContext,
  useChartPart,
  type ItemClickEventDetails,
} from "../root/chart-root-context.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

/** The point a click landed on. */
export type ChartSeriesItem = {
  /** The legend id: the series' value field, or a pie slice's name. */
  id: string
  label: string
  /** The point's name, such as its month. */
  name: string
  value: number
  /** The point's row index. */
  index: number
  /** Original coordinates, statistics, or dimension values for tuple-based series. */
  values?: readonly number[]
}

export type ChartSeriesState = { type: SeriesInput["type"] }

export type ChartSeriesProps = PartProps<"span", ChartSeriesState> & {
  /** The family-specific data and options to plot. */
  input: WithoutClickable<SeriesInput>
  /** Called when a point of this series is clicked. */
  onItemClick?: (
    item: ChartSeriesItem,
    eventDetails: ItemClickEventDetails
  ) => void
  /** Parts of this series, such as `<Chart.SeriesLabel>`. */
  children?: React.ReactNode
}

/**
 * One plotted field. Renders a hidden `<span>` that keeps the series in its
 * JSX order, followed by its parts.
 */
export function ChartSeries({
  input,
  onItemClick,
  children,
  ...props
}: ChartSeriesProps) {
  const markerRef = React.useRef<HTMLSpanElement>(null)
  const { data } = useChartContext()

  useChartPart(
    {
      kind: "series",
      input: { ...input, clickable: onItemClick !== undefined },
      // Register rows with their field mappings so a type/data switch never
      // pairs the old series with the next chart's unrelated rows.
      data,
    },
    {
      onItemClick:
        onItemClick &&
        (({ id, label, name, value, index, values }, event) =>
          onItemClick(
            { id, label, name, value, index, ...(values ? { values } : {}) },
            {
              reason: "series-item-press",
              event,
            }
          )),
    },
    markerRef
  )

  const marker = usePartRender({
    tag: "span",
    slot: "chart-series",
    state: React.useMemo(() => ({ type: input.type }), [input.type]),
    ref: markerRef,
    props,
    defaultProps: { hidden: true, "aria-hidden": true },
  })

  return (
    <>
      {marker}
      {children !== undefined && (
        <ChartSeriesContext.Provider value={seriesInputId(input)}>
          {children}
        </ChartSeriesContext.Provider>
      )}
    </>
  )
}

export declare namespace ChartSeries {
  type Props = ChartSeriesProps
  type State = ChartSeriesState
  type Item = ChartSeriesItem
  type ItemClickEventDetails = SeriesItemClickEventDetails
}
