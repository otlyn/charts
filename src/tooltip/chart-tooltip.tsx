"use client"
import { ownerDocument } from "@base-ui/utils/owner"
import * as React from "react"
import { createPortal, flushSync } from "react-dom"
import { tooltipMotionCss } from "../utils/chart-motion.js"
import type { TooltipPayload } from "../utils/chart-options.js"
import { subscribeToNothing } from "../utils/chart-tooltip-shared.js"
import { useChartContext, useChartPart } from "../root/chart-root-context.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartTooltipState = Record<string, never>

export type ChartTooltipProps = Omit<
  PartProps<"div", ChartTooltipState>,
  "children"
> & {
  /** The content, or a function of the hovered `payload` that returns it. */
  children?:
    React.ReactNode | ((state: { payload: TooltipPayload }) => React.ReactNode)
}

/**
 * The tooltip shown while hovering the plot or moving through it with the
 * keyboard. It is a live region, so screen readers announce its content.
 * Renders a `<div>` element inside ECharts' tooltip.
 */
export function ChartTooltip({ children, ...props }: ChartTooltipProps) {
  // ECharts places the element its formatter returns; React renders into it.
  const { rootRef } = useChartContext()
  const [container, setContainer] = React.useState<HTMLDivElement | null>(null)
  React.useEffect(() => {
    const root = rootRef.current
    if (!root) {
      throw new Error(
        "Otlyn Charts: Chart.Root has no element. Forward the ref in its render component."
      )
    }
    setContainer(ownerDocument(root).createElement("div"))
  }, [rootRef])
  // The server renders no portal, so hydration doesn't either.
  const hydrated = React.useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false
  )
  const [payload, setPayload] = React.useState<TooltipPayload | null>(null)

  useChartPart(
    { kind: "tooltip" },
    {
      // ECharts measures the content right after the formatter returns, so
      // it is rendered synchronously.
      showTooltip: (next) => {
        flushSync(() => setPayload(next))

        return container ?? ""
      },
    }
  )

  const content =
    payload === null
      ? null
      : typeof children === "function"
        ? children({ payload })
        : children

  const element = usePartRender({
    tag: "div",
    slot: "chart-tooltip",
    state: {},
    props: { ...props, children: content },
    // Announce each point as the user navigates with the keyboard.
    defaultProps: { role: "status", "aria-live": "assertive" },
  })

  return (
    <>
      <style href="otlyn-chart-tooltip-motion" precedence="default">
        {tooltipMotionCss}
      </style>
      {container && hydrated ? createPortal(element, container) : null}
    </>
  )
}

export declare namespace ChartTooltip {
  type Props = ChartTooltipProps
  type State = ChartTooltipState
  type Payload = TooltipPayload
}
