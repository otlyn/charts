"use client"
import { useTimeout } from "@base-ui/utils/useTimeout"
import * as React from "react"
import {
  loadingAttributes,
  useChartContext,
  type ChartLoadingStatus,
} from "../root/chart-root-context.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartFallbackState = { loadingStatus: ChartLoadingStatus }

export type ChartFallbackProps = PartProps<"div", ChartFallbackState> & {
  /** How long to wait before showing the fallback, in milliseconds. */
  delay?: number
}

/**
 * Rendered while the chart is loading, such as before hydration.
 * Place it directly in `<Chart.Root>` for full-chart coverage, or in
 * `<Chart.Plot>` for plot-only coverage. Renders a `<div>` element.
 */
export function ChartFallback({ delay = 0, ...props }: ChartFallbackProps) {
  const { loadingStatus } = useChartContext()
  // Whether the current delay has passed. A new delay waits again, so the
  // state resets during render when the prop changes.
  const [elapsed, setElapsed] = React.useState({ delay, passed: delay === 0 })
  if (elapsed.delay !== delay) {
    setElapsed({ delay, passed: delay === 0 })
  }
  const timeout = useTimeout()

  React.useEffect(() => {
    if (delay === 0) {
      return undefined
    }

    timeout.start(delay, () =>
      setElapsed((current) =>
        current.delay === delay ? { delay, passed: true } : current
      )
    )

    return () => timeout.clear()
  }, [delay, timeout])

  const element = usePartRender({
    tag: "div",
    slot: "chart-fallback",
    state: React.useMemo(() => ({ loadingStatus }), [loadingStatus]),
    props,
    stateAttributesMapping: loadingAttributes,
  })

  return loadingStatus === "loading" &&
    elapsed.delay === delay &&
    elapsed.passed
    ? element
    : null
}

export declare namespace ChartFallback {
  type Props = ChartFallbackProps
  type State = ChartFallbackState
}
