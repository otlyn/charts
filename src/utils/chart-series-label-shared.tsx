"use client"
import * as React from "react"
import {
  barLabelGap,
  type ChartSeriesLabelSide,
  type SeriesLabelAnchor,
} from "./chart-labels.js"
import { LEGEND_MOTION } from "./chart-motion.js"
import {
  LINE_LABEL_GAP,
  type LineLabelAlignment,
} from "./chart-line-label-layout.js"
import { namesSide } from "./chart-options.js"
import { treemapBranch } from "./chart-treemap.js"
import {
  loadingAttributes,
  useChartContext,
  type DrawTick,
} from "../root/chart-root-context.js"
import {
  ChartSeriesLabelProps,
  ChartSeriesLabelTransitionStatus,
} from "../series-label/chart-series-label.js"
import { usePartRender } from "./use-part-render.js"

// Registered, the position variables interpolate as numbers and angles, so a
// label moves with its shape, and around the ring with its slice, instead of
// jumping to where it ends up.
const POSITION_PROPERTIES = [
  { name: "--chart-x", syntax: "<number>", initialValue: "0" },
  { name: "--chart-y", syntax: "<number>", initialValue: "0" },
  { name: "--chart-dx", syntax: "<number>", initialValue: "0" },
  { name: "--chart-dy", syntax: "<number>", initialValue: "0" },
  { name: "--chart-radius", syntax: "<number>", initialValue: "0" },
  { name: "--chart-width", syntax: "<number>", initialValue: "0" },
  { name: "--chart-height", syntax: "<number>", initialValue: "0" },
  { name: "--chart-angle", syntax: "<angle>", initialValue: "0deg" },
]

export const registerPositionProperties = () =>
  POSITION_PROPERTIES.forEach((property) => {
    try {
      CSS.registerProperty({ ...property, inherits: false })
    } catch {
      // Already registered, by another chart or an earlier render.
    }
  })

const positionStyle = ({
  x,
  y,
  angle,
  radius,
  dx,
  dy,
  width,
  height,
}: SeriesLabelAnchor) =>
  ({
    "--chart-x": x,
    "--chart-y": y,
    "--chart-angle": `${angle}deg`,
    "--chart-radius": radius,
    "--chart-dx": dx,
    "--chart-dy": dy,
    "--chart-width": width,
    "--chart-height": height,
    "--chart-ease": LEGEND_MOTION.css,
  }) as React.CSSProperties

function barPositionStyle(side: ChartSeriesLabelSide): React.CSSProperties {
  return {
    position: "absolute",
    whiteSpace: "nowrap",
    left: "calc(var(--chart-x) * 100%)",
    top: "calc(var(--chart-y) * 100%)",
    translate:
      "calc((var(--chart-dx) - 1) * 50%) calc((var(--chart-dy) - 1) * 50%)",
    ...(side === "outside"
      ? {
          width: "max-content",
          clipPath: "var(--chart-bar-label-clip, none)",
        }
      : {}),
  }
}

function pointPositionStyle(
  horizontal: boolean,
  alignment: LineLabelAlignment
): React.CSSProperties {
  const inward =
    alignment === "start" ? "0%" : alignment === "end" ? "-100%" : "-50%"
  const direction = `var(--chart-line-label-direction, ${horizontal ? 1 : -1})`
  const offset = `calc((${direction} - 1) * 50% + ${direction} * ${LINE_LABEL_GAP}px)`
  return {
    position: "absolute",
    whiteSpace: "nowrap",
    width: "max-content",
    left: "calc(var(--chart-x) * 100%)",
    top: "calc(var(--chart-y) * 100%)",
    translate: horizontal ? `${offset} ${inward}` : `${inward} ${offset}`,
    textAlign:
      alignment === "start" ? "left" : alignment === "end" ? "right" : "center",
    clipPath: "var(--chart-line-label-clip, none)",
  }
}

const transitionAttributes = {
  ...loadingAttributes,
  transitionStatus: (
    value: ChartSeriesLabelTransitionStatus
  ): Record<string, string> | null =>
    value === "starting"
      ? { "data-starting-style": "" }
      : value === "ending"
        ? { "data-ending-style": "" }
        : null,
}

// Like Base UI's transition status: set when the item is shown or hidden,
// and cleared once its shape's animation and the label's own transitions
// have finished, so a label can wait for its shape.
function useTransitionStatus(
  hidden: boolean,
  allHidden: boolean,
  elementRef: React.RefObject<Element | null>,
  disableAnimation: boolean
) {
  const [previous, setPrevious] = React.useState({ hidden, allHidden })
  const [status, setStatus] =
    React.useState<ChartSeriesLabelTransitionStatus>(undefined)

  if (previous.hidden !== hidden || previous.allHidden !== allHidden) {
    setPrevious({ hidden, allHidden })
    setStatus(
      disableAnimation || allHidden || previous.allHidden
        ? undefined
        : hidden
          ? "ending"
          : "starting"
    )
  } else if (disableAnimation && status !== undefined) {
    setStatus(undefined)
  }

  React.useEffect(() => {
    if (status === undefined) {
      return undefined
    }
    const state = { cancelled: false }
    const timer = setTimeout(() => {
      const animations = elementRef.current?.getAnimations() ?? []
      void Promise.allSettled(animations.map(({ finished }) => finished)).then(
        () => {
          if (!state.cancelled) {
            setStatus(undefined)
          }
        }
      )
    }, LEGEND_MOTION.duration)

    return () => {
      state.cancelled = true
      clearTimeout(timer)
    }
  }, [status, elementRef])

  return status
}

const POSITION_NAMES = new Set(POSITION_PROPERTIES.map(({ name }) => name))

// CSS frame timestamps can lag ECharts' clock, leaving labels behind their shapes.
const alignTransitions = (
  element: Element,
  { time, duration, easing }: DrawTick,
  fadeWithTile: boolean
) => {
  // Flush pending styles so getAnimations includes the new transitions.
  getComputedStyle(element).getPropertyValue("--chart-x")
  const transitions = element
    .getAnimations()
    .filter(
      (animation): animation is CSSTransition =>
        animation instanceof CSSTransition &&
        (POSITION_NAMES.has(animation.transitionProperty) ||
          (fadeWithTile && animation.transitionProperty === "opacity"))
    )
  transitions.forEach((transition) => {
    transition.effect?.updateTiming({
      duration:
        transition.transitionProperty === "opacity"
          ? Math.min(duration, 150)
          : duration,
      easing,
    })
    transition.startTime = time
  })
  const follow = { frame: 0 }
  const step = () => {
    const elapsed = Math.min(performance.now() - time, duration)
    transitions
      .filter(({ playState }) => playState === "running")
      .forEach((transition) => {
        transition.currentTime = elapsed
      })
    if (elapsed < duration) {
      follow.frame = requestAnimationFrame(step)
    }
  }
  if (transitions.length > 0) {
    follow.frame = requestAnimationFrame(step)
  }

  return () => cancelAnimationFrame(follow.frame)
}

export function SeriesLabel({
  anchor,
  side,
  treemap,
  series,
  bar = false,
  pointAlignment,
  props: { children, ...props },
}: {
  anchor: SeriesLabelAnchor
  side: ChartSeriesLabelSide
  treemap: boolean
  series: string
  bar?: boolean
  pointAlignment?: LineLabelAlignment
  props: Omit<ChartSeriesLabelProps, "side">
}) {
  const {
    legendItem,
    plotItem,
    axisHighlights,
    axisLabelInteraction,
    allHidden,
    spec,
    loadingStatus,
    formatValue,
    drawClock,
    disableAnimation,
  } = useChartContext()
  const { id, name, index, value, share, hidden } = anchor
  const outsideBar = bar && side === "outside"
  const usesCategoryEmphasis = outsideBar || pointAlignment !== undefined
  const axisTarget = (
    axisLabelInteraction.hover ??
    (!plotItem && !legendItem ? axisLabelInteraction.focus : null)
  )?.target
  const categoryHighlighted =
    (bar || usesCategoryEmphasis) &&
    (axisTarget?.kind === "axis"
      ? axisTarget.value === index
      : (usesCategoryEmphasis || !plotItem || plotItem === id) &&
        axisHighlights.some(
          (tick) => tick.side === namesSide(spec) && tick.index === index
        ))
  const treemapLegend = treemap ? treemapBranch(spec, legendItem) : null
  const treemapActive =
    treemapLegend ?? (treemap ? treemapBranch(spec, plotItem) : null)
  const [legendMotion, setLegendMotion] = React.useState(false)
  const useLegendMotion = treemapActive ? treemapLegend !== null : legendMotion
  if (useLegendMotion !== legendMotion) {
    setLegendMotion(useLegendMotion)
  }
  const elementRef = React.useRef<Element>(null)

  React.useEffect(() => {
    const following = { stop: () => {} }
    const unsubscribe = drawClock.subscribe((tick) => {
      const element = elementRef.current
      following.stop()
      if (element) {
        const hidden = element.hasAttribute("data-hidden")
        const follow = () => {
          if (hidden || !(element instanceof HTMLElement)) return
          if (treemap) return tick.followTreemapLabel?.(series, index, element)
          if (bar && side === "inside") {
            return tick.followStackLabel?.(series, index, element)
          }
        }
        const stopFollowing = follow()
        const stopTransitions = alignTransitions(
          element,
          tick,
          treemap && hidden
        )
        following.stop = () => {
          stopFollowing?.()
          stopTransitions()
        }
      }
    })

    return () => {
      unsubscribe()
      following.stop()
    }
  }, [drawClock, treemap, series, bar, side, index])
  const transitionStatus = useTransitionStatus(
    hidden,
    allHidden,
    elementRef,
    disableAnimation
  )
  const item = {
    id,
    name,
    index,
    value,
    formattedValue: formatValue(value),
    share,
  }

  return usePartRender({
    tag: "span",
    slot: "chart-series-label",
    state: React.useMemo(
      () => ({
        side,
        hidden,
        highlighted:
          !hidden &&
          (usesCategoryEmphasis
            ? categoryHighlighted
            : treemap
              ? treemapActive === id
              : legendItem === id || plotItem === id),
        transitionStatus,
        loadingStatus,
      }),
      [
        side,
        hidden,
        legendItem,
        id,
        usesCategoryEmphasis,
        categoryHighlighted,
        plotItem,
        transitionStatus,
        loadingStatus,
        treemap,
        treemapActive,
      ]
    ),
    stateAttributesMapping: transitionAttributes,
    ref: elementRef,
    props: {
      ...props,
      children:
        typeof children === "function"
          ? children(item)
          : (children ?? item.formattedValue),
    },
    // The legend and tooltip already name each item for screen readers.
    defaultProps: {
      "aria-hidden": true,
      "data-chart-bar": bar ? "" : undefined,
      "data-chart-line-label": pointAlignment,
      ...(outsideBar &&
        anchor.barEnd !== undefined && {
          "data-chart-bar-label": anchor.barEnd,
          "data-chart-bar-gap": barLabelGap(spec.orientation),
        }),
      "data-category-highlighted":
        bar && side === "inside" && !hidden && categoryHighlighted
          ? ""
          : undefined,
      ...(treemap && {
        "data-treemap-label": "",
        "data-treemap-dimmed":
          treemapActive !== null && treemapActive !== id ? "" : undefined,
        "data-treemap-legend-motion": useLegendMotion ? "" : undefined,
      }),
    },
    defaultStyle: {
      ...positionStyle(anchor),
      ...(bar && barPositionStyle(side)),
      ...(pointAlignment &&
        pointPositionStyle(spec.orientation === "horizontal", pointAlignment)),
    },
  })
}
