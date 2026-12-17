"use client"

import * as React from "react"
import { areaBands, areaOwner } from "./chart-area-bands.js"
import { PLOT_BLEED } from "./chart-options.js"
import { OVERLAY_STYLE } from "./chart-overlay.js"

export const AREA_FILL_SELECTOR = "path[fill-opacity]:not([stroke])"

// The pointer in the native SVG's coordinates, or null outside the plot; the
// SVG bleeds PLOT_BLEED past it on every side.
export function plotPointAt(
  container: HTMLDivElement,
  clientX: number,
  clientY: number
) {
  const svg = container.querySelector("svg")
  const matrix = svg?.getScreenCTM()
  if (!svg || !matrix) {
    return null
  }
  const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse())
  return point.x < PLOT_BLEED ||
    point.y < PLOT_BLEED ||
    point.x > svg.width.baseVal.value - PLOT_BLEED ||
    point.y > svg.height.baseVal.value - PLOT_BLEED
    ? null
    : { svg, point }
}

export function areaPathAtPoint(
  container: HTMLDivElement,
  clientX: number,
  clientY: number
) {
  const hit = plotPointAt(container, clientX, clientY)
  if (!hit) {
    return null
  }
  const paths = [
    ...hit.svg.querySelectorAll<SVGPathElement>(AREA_FILL_SELECTOR),
  ]
  const owner = areaOwner(
    areaBands(paths.map((path) => path.getAttribute("d") ?? "")),
    paths.map((path) => path.isPointInFill(hit.point))
  )
  return owner === undefined ? null : (paths[owner] ?? null)
}

type AreaGeometry = {
  width: number
  height: number
  paths: readonly string[]
}

// Shows a whole canvas-sized region except the black shapes inside it.
function AreaMask({
  width,
  height,
  children,
  ...props
}: React.ComponentProps<"mask"> & { width: number; height: number }) {
  return (
    <mask
      x={0}
      y={0}
      width={width}
      height={height}
      maskUnits="userSpaceOnUse"
      maskContentUnits="userSpaceOnUse"
      style={{ maskType: "luminance" }}
      {...props}
    >
      <rect width={width} height={height} fill="white" />
      {children}
    </mask>
  )
}

export function useAreaClipping(
  containerRef: React.RefObject<HTMLDivElement | null>,
  enabled: boolean
) {
  const id = React.useId()
  const [geometry, setGeometry] = React.useState<AreaGeometry | null>(null)

  const sync = React.useCallback(() => {
    const paths = Array.from(
      containerRef.current?.querySelectorAll<SVGPathElement>(
        AREA_FILL_SELECTOR
      ) ?? []
    )
    paths.forEach((path, index) => {
      if (enabled) {
        path.style.setProperty("--chart-area-clip", `url("#${id}-${index}")`)
      } else {
        path.style.removeProperty("--chart-area-clip")
      }
    })
    const svg = paths[0]?.ownerSVGElement
    const next =
      enabled && svg
        ? {
            width: svg.width.baseVal.value,
            height: svg.height.baseVal.value,
            paths: paths.map((path) => path.getAttribute("d") ?? ""),
          }
        : null
    setGeometry((previous) =>
      previous?.width === next?.width &&
      previous?.height === next?.height &&
      previous?.paths.length === next?.paths.length &&
      previous?.paths.every((path, index) => path === next?.paths[index])
        ? previous
        : next
    )
  }, [containerRef, enabled, id])

  React.useEffect(() => {
    sync()
  }, [sync])
  const bands = geometry ? areaBands(geometry.paths) : []

  return {
    sync,
    definitions:
      enabled && geometry ? (
        <svg
          aria-hidden="true"
          focusable="false"
          data-slot="chart-area-clips"
          style={OVERLAY_STYLE}
        >
          <defs>
            {bands.map(({ index, lower }) => (
              <AreaMask
                key={`band-${index}`}
                id={`${id}-band-${index}`}
                width={geometry.width}
                height={geometry.height}
              >
                {lower !== undefined && (
                  <path d={geometry.paths[lower]} fill="black" />
                )}
              </AreaMask>
            ))}
            {bands.map(({ index, lower, occluders }) => (
              <AreaMask
                key={index}
                id={`${id}-${index}`}
                data-slot="chart-area-mask"
                width={geometry.width}
                height={geometry.height}
              >
                {lower !== undefined && (
                  <path d={geometry.paths[lower]} fill="black" />
                )}
                {occluders.map((previous) => (
                  <path
                    key={previous}
                    d={geometry.paths[previous]}
                    fill="black"
                    mask={`url("#${id}-band-${previous}")`}
                  />
                ))}
              </AreaMask>
            ))}
          </defs>
        </svg>
      ) : null,
  }
}
