"use client"

import { useIsoLayoutEffect } from "@base-ui/utils/useIsoLayoutEffect"
import {
  type PartEntry,
  type PartHandlers,
  type PartStore,
} from "./chart-part-store.js"
export { createPartStore } from "./chart-part-store.js"
export type { PartStore } from "./chart-part-store.js"

import type {
  BaseUIChangeEventDetails,
  BaseUIGenericEventDetails,
} from "@base-ui/react/types"
import * as React from "react"

import type {
  ChartItem,
  ChartLayout,
  ChartSize,
  ChartSpec,
} from "../utils/chart-options.js"
import type { AxisGeometry } from "../utils/chart-axis-geometry.js"
import type {
  AxisHighlight,
  AxisLabelInteraction,
} from "../utils/chart-axis-hover.js"

export function useChartPart(
  entry: PartEntry,
  handlers?: PartHandlers,
  nodeRef?: React.RefObject<Element | null>
) {
  const { store } = useChartContext()
  const id = React.useId()

  useIsoLayoutEffect(() => () => store.remove(id), [store, id])
  useIsoLayoutEffect(() => {
    store.set(id, entry, handlers, nodeRef?.current)
  })

  return id
}

export type ChangeEventReason = "legend-item-press" | "imperative-action"

export type HiddenChangeEventDetails =
  BaseUIChangeEventDetails<ChangeEventReason>

export type ItemClickEventDetails =
  BaseUIGenericEventDetails<"series-item-press">

// The same shape as the details Base UI passes to its change handlers:
// calling cancel() keeps the component's internal state unchanged.

// Like Base UI's ImageLoadingStatus: the chart is loading until its parts
// have registered and ECharts has drawn them for the first time.
export type ChartLoadingStatus = "loading" | "loaded"

export const loadingAttributes = {
  loadingStatus: (value: ChartLoadingStatus) =>
    value === "loading" ? { "data-loading": "" } : null,
}

export type ChartContextValue = {
  data: readonly object[]
  rootRef: React.RefObject<Element | null>
  themeKey: string
  themeColors: Readonly<Record<string, string>>
  setCanvas: (element: Element | null) => void
  centerRefs: React.RefObject<Set<Element>>
  spec: ChartSpec
  layout: ChartLayout
  items: readonly ChartItem[]
  allHidden: boolean
  hasStackLabels: boolean
  disableAnimation: boolean
  store: PartStore
  size: ChartSize
  setSize: React.Dispatch<React.SetStateAction<ChartSize>>
  axisGeometry: AxisGeometry | null
  setAxisGeometry: React.Dispatch<React.SetStateAction<AxisGeometry | null>>
  loadingStatus: ChartLoadingStatus
  setLoadingStatus: (status: ChartLoadingStatus) => void
  legendItem: string | null
  setLegendHover: React.Dispatch<React.SetStateAction<string | null>>
  setLegendFocus: React.Dispatch<React.SetStateAction<string | null>>
  plotItem: string | null
  setPlotItem: (id: string | null) => void
  axisHighlights: readonly AxisHighlight[]
  setAxisHighlights: React.Dispatch<
    React.SetStateAction<readonly AxisHighlight[]>
  >
  axisLabelInteraction: AxisLabelInteraction
  setAxisLabelInteraction: React.Dispatch<
    React.SetStateAction<AxisLabelInteraction>
  >
  /** Formats a number with the chart's format and locale. */
  formatValue: (value: number) => string
  /** When ECharts starts each update animation; see createDrawClock. */
  drawClock: DrawClock
  setHidden: (
    hidden: readonly string[],
    reason: ChangeEventReason,
    event?: Event,
    trigger?: Element
  ) => void
}

export const measureChartCenters = (elements: ReadonlySet<Element>) => {
  const bounds = [...elements].map((element) => element.getBoundingClientRect())
  return bounds.length
    ? {
        width: Math.max(...bounds.map(({ width }) => width)),
        height: Math.max(...bounds.map(({ height }) => height)),
      }
    : undefined
}

// When ECharts starts each update animation. Its clock starts when the plot
// sets the new option, between frames, while a CSS transition starts at the
// next frame; DOM parts that move with the shapes, such as
// <Chart.SeriesLabel>, align their transitions to this time.
export type DrawTick = {
  /** When the update animation started, by performance.now(). */
  time: number
  duration: number
  /** Its curve, as a CSS easing. */
  easing: string
  followStackLabel?: (
    series: string,
    index: number,
    element: HTMLElement
  ) => (() => void) | undefined
  followTreemapLabel?: (
    series: string,
    index: number,
    element: HTMLElement
  ) => (() => void) | undefined
}

export type DrawClock = {
  subscribe: (listener: (tick: DrawTick) => void) => () => void
  tick: (tick: DrawTick) => void
}

export const createDrawClock = (): DrawClock => {
  const listeners = new Set<(tick: DrawTick) => void>()

  return {
    subscribe: (listener) => {
      listeners.add(listener)

      return () => listeners.delete(listener)
    },
    tick: (tick) => listeners.forEach((listener) => listener(tick)),
  }
}

export const ChartContext = React.createContext<ChartContextValue | null>(null)

export function useChartContext() {
  const context = React.useContext(ChartContext)

  if (!context) {
    throw new Error(
      "Otlyn Charts: Chart context is missing. Place chart parts within <Chart.Root>."
    )
  }

  return context
}

export const ChartSeriesContext = React.createContext<string | null>(null)

export function useChartSeriesContext(part: string) {
  const id = React.useContext(ChartSeriesContext)

  if (id === null) {
    throw new Error(
      `Otlyn Charts: ${part} requires a series context. Place it within <Chart.Series>.`
    )
  }

  return id
}

const subscribeToNothing = () => () => {}

// Like Base UI's number formatting: without a locale, en-US is used on the
// server and until hydration, so the server's text matches the first client
// render, then the user's runtime locale.
export function useNumberFormatter(
  locale: Intl.LocalesArgument | undefined,
  format: Intl.NumberFormatOptions | undefined
) {
  const hydrated = React.useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false
  )
  const formatter = new Intl.NumberFormat(
    locale ?? (hydrated ? undefined : "en-US"),
    format
  )

  return (value: number) => formatter.format(value)
}

export const chartColorStyle = (color: string | undefined) =>
  color ? ({ "--chart-color": color } as React.CSSProperties) : undefined
