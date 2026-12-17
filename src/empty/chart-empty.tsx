"use client"
import * as React from "react"
import { useIsoLayoutEffect } from "@base-ui/utils/useIsoLayoutEffect"
import type { ChartSize } from "../utils/chart-options.js"
import { useChartContext } from "../root/chart-root-context.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartEmptyState = {
  /** Whether the children are shown. */
  empty: boolean
}

export type ChartEmptyProps = PartProps<"div", ChartEmptyState> & {
  /**
   * Shows the children regardless of the chart, such as when there is no
   * data. By default they show while every item is hidden.
   */
  show?: boolean
}

export const ChartEmptyContext = React.createContext<ChartSize | null>(null)

/**
 * Renders its children only while the chart is empty, such as a placeholder,
 * a title, a description and actions. The element stays mounted so screen
 * readers announce the change.
 * Place it in `<Chart.Plot>`. Renders a `<div>` element.
 */
export function ChartEmpty({ show, children, ...props }: ChartEmptyProps) {
  const { allHidden, rootRef } = useChartContext()
  const empty = show ?? allHidden
  const elementRef = React.useRef<HTMLDivElement>(null)
  const [bounds, setBounds] = React.useState<
    (ChartSize & { left: number; top: number }) | null
  >(null)

  useIsoLayoutEffect(() => {
    const element = elementRef.current
    const root = rootRef.current
    const container = element?.offsetParent
    if (!empty || !element || !root || !container) return
    const plot = element.closest("[data-slot=chart-plot]") ?? container
    const measure = () => {
      const rootBox = root.getBoundingClientRect()
      const containerBox = container.getBoundingClientRect()
      const plotBox = plot.getBoundingClientRect()
      const axes = Array.from(
        root.querySelectorAll(
          "[data-slot=chart-axis][data-side=top], [data-slot=chart-axis][data-side=bottom]"
        )
      )
        .filter((axis) => axis.closest("[data-slot=chart]") === root)
        .map((axis) => axis.getBoundingClientRect())
      const top = Math.min(plotBox.top, ...axes.map((axis) => axis.top))
      const bottom = Math.max(
        plotBox.bottom,
        ...axes.map((axis) => axis.bottom)
      )
      const next = {
        left: rootBox.left - containerBox.left - container.clientLeft,
        top: top - containerBox.top - container.clientTop,
        width: rootBox.width,
        height: bottom - top,
      }
      setBounds((previous) =>
        previous?.left === next.left &&
        previous.top === next.top &&
        previous.width === next.width &&
        previous.height === next.height
          ? previous
          : next
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    observer.observe(container)
    if (plot !== container) observer.observe(plot)
    return () => observer.disconnect()
  }, [empty, rootRef])

  const element = usePartRender({
    tag: "div",
    slot: "chart-empty",
    state: React.useMemo(() => ({ empty }), [empty]),
    props: { ...props, children: empty ? children : null },
    ref: elementRef,
    defaultStyle:
      empty && bounds
        ? {
            left: bounds.left,
            right: "auto",
            top: bounds.top,
            bottom: "auto",
            width: bounds.width,
            height: bounds.height,
          }
        : undefined,
    defaultProps: {
      role: "status",
      "aria-live": "polite",
      "aria-atomic": true,
    },
  })
  return (
    <ChartEmptyContext.Provider value={bounds}>
      {element}
    </ChartEmptyContext.Provider>
  )
}

export type ChartEmptyPartState = Record<string, never>

export declare namespace ChartEmpty {
  type Props = ChartEmptyProps
  type State = ChartEmptyState
}
