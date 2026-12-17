"use client"
import * as React from "react"
import { useIsoLayoutEffect } from "@base-ui/utils/useIsoLayoutEffect"
import { axisTicks, type AxisSide } from "../utils/chart-options.js"
import {
  axisLabelTarget,
  type AxisLabelInteraction,
} from "../utils/chart-axis-hover.js"
import {
  AxisContext,
  AxisLayout,
  cssVariables,
  useTick,
} from "../utils/chart-axis-shared.js"
import { useChartContext } from "../root/chart-root-context.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartAxisLabelState = {
  side?: AxisSide
  layout: AxisLayout
  highlighted: boolean
}

export type ChartAxisLabelProps = Omit<
  PartProps<"span", ChartAxisLabelState>,
  "children"
> & {
  /** Replaces the label, or formats it when given a function. */
  children?: React.ReactNode | ((value: string | number) => React.ReactNode)
}

const horizontalOffset = (
  position: number,
  index: number,
  count: number,
  lineOnly: boolean
) => {
  if (position <= 0 || (lineOnly && index === 0 && count > 1)) return 1
  if (position >= 1 || (lineOnly && index === count - 1 && count > 1)) return -1
  return 0
}

const releaseHover =
  (id: string) =>
  (current: AxisLabelInteraction): AxisLabelInteraction =>
    current.hover?.id === id ? { ...current, hover: null } : current

/**
 * One label on an axis, repeated for every tick. Hovering a category label
 * shows its tooltip; `<Chart.Canvas>` owns keyboard access to the same points.
 * Renders a `<span>` or a `<button>` to clear a parallel axis brush.
 */
export function ChartAxisLabel({ children, ...props }: ChartAxisLabelProps) {
  const {
    value,
    formattedValue,
    style,
    index,
    hidden,
    dimension,
    brushed,
    clearBrush,
    parallelAxis,
  } = useTick("ChartAxisLabel")
  const {
    formatValue,
    axisHighlights,
    allHidden,
    hasStackLabels,
    spec,
    size,
    loadingStatus,
    axisLabelInteraction,
    setAxisLabelInteraction,
  } = useChartContext()
  const { side, layout } = React.useContext(AxisContext)
  const focus = axisLabelInteraction.focus?.target
  const id = React.useId()
  const target =
    !hidden && !allHidden && loadingStatus === "loaded"
      ? axisLabelTarget(spec, side, value, index, hasStackLabels)
      : null
  const axisFocused =
    (focus?.kind === "parallel" && focus.index === parallelAxis?.index) ||
    (focus?.kind === "axis" &&
      target?.kind === "axis" &&
      focus.axisDim === target.axisDim &&
      focus.value === target.value) ||
    (focus?.kind === "item" &&
      target?.kind === "item" &&
      focus.seriesIndex === target.seriesIndex &&
      focus.dataIndex === target.dataIndex)
  const showHover = () => {
    if (target) {
      setAxisLabelInteraction((current) => ({
        ...current,
        hover: { id, target },
      }))
    }
  }
  const interactive = target !== null
  useIsoLayoutEffect(() => {
    if (!interactive) {
      setAxisLabelInteraction(releaseHover(id))
    }
    return () => setAxisLabelInteraction(releaseHover(id))
  }, [interactive, id, setAxisLabelInteraction])
  const highlighted =
    !hidden &&
    !allHidden &&
    (brushed ||
      (!spec.tooltip && axisLabelInteraction.hover?.id === id) ||
      axisHighlights.some(
        (target) =>
          target.side === side &&
          target.dimension === dimension &&
          (target.index === undefined || target.index === index) &&
          target.value === value
      ))
  const position: unknown = Reflect.get(style, "--chart-tick")
  const horizontal = side === "top" || side === "bottom"
  const tickCount =
    layout === "cartesian" && horizontal
      ? axisTicks(spec, side, size).length
      : 0
  const alignment =
    layout === "cartesian" && horizontal && typeof position === "number"
      ? cssVariables({
          "--chart-dx": horizontalOffset(
            position,
            index ?? -1,
            tickCount,
            spec.series.every(({ type }) => type === "line")
          ),
        })
      : undefined

  const label =
    typeof children === "function"
      ? children(value)
      : (children ??
        formattedValue ??
        (typeof value === "number" ? formatValue(value) : value))
  const actionable = !hidden && !allHidden && clearBrush
  return usePartRender({
    tag: actionable ? "button" : "span",
    slot: "chart-axis-label",
    state: React.useMemo(
      () => ({ side, layout, highlighted }),
      [side, layout, highlighted]
    ),
    stateAttributesMapping: {
      highlighted: (value) => (value ? { "data-highlighted": "" } : null),
    },
    props: {
      ...props,
      children: label,
    },
    defaultStyle: {
      ...style,
      ...alignment,
      ...((interactive || actionable) && { pointerEvents: "auto" }),
      ...(hidden && { visibility: "hidden" }),
    },
    defaultProps: {
      ...(actionable && {
        type: "button",
        "data-clear-brush": "",
        "aria-label": `Clear ${dimension} brush`,
        tabIndex: -1,
        onClick: clearBrush,
      }),
      "data-chart-tick": index,
      "data-axis-focused": axisFocused ? "" : undefined,
      "aria-hidden": hidden || undefined,
      onPointerEnter: showHover,
      onPointerLeave: () => setAxisLabelInteraction(releaseHover(id)),
    },
  })
}

export declare namespace ChartAxisLabel {
  type Props = ChartAxisLabelProps
  type State = ChartAxisLabelState
  type CssVariables =
    "--chart-tick" | "--chart-x" | "--chart-y" | "--chart-dx" | "--chart-dy"
}
