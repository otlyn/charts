"use client"
import { ownerWindow } from "@base-ui/utils/owner"
import { useMergedRefs } from "@base-ui/utils/useMergedRefs"
import { useControlled } from "@base-ui/utils/useControlled"
import { useIsoLayoutEffect } from "@base-ui/utils/useIsoLayoutEffect"
import { useStableCallback } from "@base-ui/utils/useStableCallback"
import * as React from "react"
import type { AxisGeometry } from "../utils/chart-axis-geometry.js"
import type {
  AxisHighlight,
  AxisLabelInteraction,
} from "../utils/chart-axis-hover.js"
import {
  chartItems,
  chartLayout,
  chartWarnings,
  isAllHidden,
  isolatedHidden,
  toggledHidden,
  type ChartLayout,
  type ChartOrientation,
  type ChartSize,
} from "../utils/chart-options.js"
import {
  ChartContext,
  createDrawClock,
  createPartStore,
  loadingAttributes,
  useNumberFormatter,
  type ChangeEventReason,
  type ChartLoadingStatus,
  type HiddenChangeEventDetails,
} from "./chart-root-context.js"
import { NO_DATA, NO_HIDDEN, toSpec } from "./chart-root-spec.js"
import { subscribeToTheme, type ThemeSnapshot } from "../utils/chart-theme.js"
import { createChangeEventDetails } from "../utils/change-event-details.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"
import {
  barLabelClearanceDefaults,
  useBarLabelClearance,
} from "./use-bar-label-clearance.js"
export type {
  ChartDatum,
  ChartLink,
  ChartMap,
  ChartNode,
  ChartPoint,
  ChartRoute,
  FamilySeriesInput,
} from "../utils/chart-families.js"
export type {
  ChartColor,
  SeriesRadius,
  SeriesType,
} from "../utils/chart-options.js"
export type { ChartLoadingStatus, ChartOrientation }

export type ChartRootChangeEventReason = ChangeEventReason

export type ChartRootState = {
  orientation: ChartOrientation
  layout: ChartLayout
  allHidden: boolean
  animationDisabled: boolean
  /** Loaded once the series have been drawn for the first time. */
  loadingStatus: ChartLoadingStatus
}

export type ChartRootActions = {
  /** Shows every item. */
  showAll: () => void
  /** Hides a shown item, or shows a hidden one. */
  toggle: (id: string) => void
  /** Shows only this item; shows every item if it already was the only one. */
  isolate: (id: string) => void
}

// `hidden` lists hidden items here, replacing the HTML attribute.
export type ChartRootProps = Omit<
  PartProps<"div", ChartRootState>,
  "hidden"
> & {
  /** Default rows for field-based series. Other families supply typed series data. */
  data?: readonly object[]
  /** The direction bars and lines run in. */
  orientation?: ChartOrientation
  /** Draws changes immediately without chart animation. @default false */
  disableAnimation?: boolean
  /** The ids of the hidden items. To render an uncontrolled chart, use `defaultHidden`. */
  hidden?: readonly string[]
  /** The ids of the initially hidden items. */
  defaultHidden?: readonly string[]
  /** Called when items are shown or hidden. */
  onHiddenChange?: (
    hidden: string[],
    eventDetails: HiddenChangeEventDetails
  ) => void
  /** A ref to imperative actions. */
  actionsRef?: React.RefObject<ChartRootActions | null>
  /** Options to format the values series labels show. */
  format?: Intl.NumberFormatOptions
  /**
   * The locale used by `Intl.NumberFormat` when formatting values. Defaults
   * to the user's runtime locale. When server rendering, `en-US` is used
   * until hydration.
   */
  locale?: Intl.LocalesArgument
}

/**
 * Holds the chart's data and state, and lays out its parts.
 * Renders a `<div>` element.
 */
export function ChartRoot({
  data = NO_DATA,
  orientation = "vertical",
  disableAnimation = false,
  hidden: hiddenProp,
  defaultHidden = NO_HIDDEN,
  onHiddenChange,
  actionsRef,
  format,
  locale,
  ...props
}: ChartRootProps) {
  const rootRef = React.useRef<Element>(null)
  useBarLabelClearance(rootRef)
  const [theme, setTheme] = React.useState<ThemeSnapshot>({
    key: "",
    size: 0,
    colors: {},
  })
  const canvasRef = React.useRef<Element>(null)
  const unsubscribe = React.useRef<(() => void) | undefined>(undefined)
  const bindTheme = React.useCallback((scope: Element | null) => {
    unsubscribe.current?.()
    unsubscribe.current = scope ? subscribeToTheme(scope, setTheme) : undefined
  }, [])
  const setRoot = React.useCallback(
    (element: Element | null) => {
      if (!canvasRef.current) bindTheme(element)
    },
    [bindTheme]
  )
  const mergedRootRef = useMergedRefs(rootRef, setRoot)
  const setCanvas = React.useCallback(
    (element: Element | null) => {
      canvasRef.current = element
      bindTheme(element ?? rootRef.current)
    },
    [bindTheme]
  )
  const subscribeToMotion = React.useCallback((notify: () => void) => {
    const query = ownerWindow(rootRef.current).matchMedia(
      "(prefers-reduced-motion: reduce)"
    )
    query.addEventListener("change", notify)
    return () => query.removeEventListener("change", notify)
  }, [])
  const prefersReducedMotion = React.useSyncExternalStore(
    subscribeToMotion,
    () =>
      ownerWindow(rootRef.current).matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches,
    () => false
  )
  const animationDisabled = disableAnimation || prefersReducedMotion
  const centerRefs = React.useRef(new Set<Element>())
  const [store] = React.useState(createPartStore)
  const parts = React.useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot
  )
  const [hidden, setHiddenState] = useControlled({
    controlled: hiddenProp,
    default: defaultHidden,
    name: "Chart.Root",
    state: "hidden",
  })
  const [size, setSize] = React.useState<ChartSize>({ width: 0, height: 0 })
  const [axisGeometry, setAxisGeometry] = React.useState<AxisGeometry | null>(
    null
  )
  const [loadingStatus, setLoadingStatus] =
    React.useState<ChartLoadingStatus>("loading")
  const [legendHover, setLegendHover] = React.useState<string | null>(null)
  const [legendFocus, setLegendFocus] = React.useState<string | null>(null)
  const [plotItem, setPlotItem] = React.useState<string | null>(null)
  const [axisHighlights, setAxisHighlights] = React.useState<
    readonly AxisHighlight[]
  >([])
  const [drawClock] = React.useState(createDrawClock)
  const [axisLabelInteraction, setAxisLabelInteraction] =
    React.useState<AxisLabelInteraction>({ hover: null, focus: null })
  const spec = toSpec(parts, orientation, hidden, theme.size)
  const items = chartItems(spec)
  const layout = chartLayout(spec)
  const allHidden = isAllHidden(spec)
  const warnings = chartWarnings(spec).join("\n")
  const formatValue = useNumberFormatter(locale, format)

  // The latest hidden items, so several changes in one event build on each
  // other instead of on the last render.
  const latestHiddenRef = React.useRef(hidden)

  useIsoLayoutEffect(() => {
    latestHiddenRef.current = hidden
  })

  const setHidden = useStableCallback(
    (
      next: readonly string[],
      reason: ChangeEventReason,
      event: Event = new (ownerWindow(rootRef.current).Event)("chart"),
      trigger?: Element
    ) => {
      const details = createChangeEventDetails(reason, event, trigger)

      onHiddenChange?.([...next], details)

      if (!details.isCanceled) {
        latestHiddenRef.current = next
        setHiddenState(next)
      }
    }
  )

  React.useImperativeHandle(actionsRef, () => ({
    showAll: () => setHidden([], "imperative-action"),
    toggle: (id) =>
      setHidden(
        toggledHidden(latestHiddenRef.current, id),
        "imperative-action"
      ),
    isolate: (id) =>
      setHidden(
        isolatedHidden(items, latestHiddenRef.current, id),
        "imperative-action"
      ),
  }))

  React.useEffect(() => {
    if (warnings) {
      warnings.split("\n").forEach((warning) => console.warn(warning))
    }
  }, [warnings])

  const element = usePartRender({
    tag: "div",
    slot: "chart",
    state: React.useMemo(
      () => ({
        orientation,
        layout,
        allHidden,
        loadingStatus,
        animationDisabled,
      }),
      [orientation, layout, allHidden, loadingStatus, animationDisabled]
    ),
    props,
    ref: mergedRootRef,
    defaultStyle: barLabelClearanceDefaults,
    stateAttributesMapping: {
      allHidden: (value) => (value ? { "data-all-hidden": "" } : null),
      animationDisabled: (value) =>
        value ? { "data-animation-disabled": "" } : null,
      ...loadingAttributes,
    },
  })

  return (
    <ChartContext.Provider
      value={{
        data,
        rootRef,
        themeKey: theme.key,
        themeColors: theme.colors,
        setCanvas,
        centerRefs,
        spec,
        layout,
        items,
        allHidden,
        hasStackLabels: parts.some(({ entry }) => entry.kind === "stack-label"),
        disableAnimation: animationDisabled,
        store,
        size,
        setSize,
        axisGeometry,
        setAxisGeometry,
        loadingStatus,
        setLoadingStatus,
        legendItem: legendHover ?? legendFocus,
        setLegendHover,
        setLegendFocus,
        plotItem,
        setPlotItem,
        axisHighlights,
        setAxisHighlights,
        axisLabelInteraction,
        setAxisLabelInteraction,
        formatValue,
        drawClock,
        setHidden,
      }}
    >
      {element}
    </ChartContext.Provider>
  )
}

export declare namespace ChartRoot {
  type Props = ChartRootProps
  type State = ChartRootState
  type Actions = ChartRootActions
  type ChangeEventReason = ChartRootChangeEventReason
  type ChangeEventDetails = HiddenChangeEventDetails
}
