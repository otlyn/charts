"use client"
import * as React from "react"
import { type AxisSide, type AxisTick } from "./chart-options.js"

export type Tick = {
  value: string | number
  formattedValue?: string
  style: React.CSSProperties
  index?: number
  hidden?: boolean
  dimension?: string
  brushed?: boolean
  parallelAxis?: {
    index: number
    range?: readonly [number, number]
    ticks: readonly number[]
  }
  clearBrush?: () => void
}

const TickContext = React.createContext<Tick | null>(null)

export function useTick(part: string) {
  const tick = React.useContext(TickContext)

  if (!tick) {
    throw new Error(`<${part}> must be placed within its parent part.`)
  }

  return tick
}

export const cssVariables = (variables: Record<string, number>) =>
  variables as React.CSSProperties

export const positionTicks = (ticks: readonly AxisTick[]): Tick[] =>
  ticks.map(({ value, position }) => ({
    value,
    style: cssVariables({ "--chart-tick": position }),
  }))

// Labels can repeat across years, so the value alone is not a unique React key.
export const tickKeys = (ticks: readonly Pick<Tick, "value">[]) => {
  const counts = new Map<string | number, number>()

  return ticks.map(({ value }) => {
    const repeats = counts.get(value) ?? 0
    counts.set(value, repeats + 1)
    return `${value}#${repeats}`
  })
}

export const repeat = (
  ticks: readonly Tick[],
  template: React.ReactNode,
  keys: readonly React.Key[] = tickKeys(ticks)
) => {
  return ticks.map((tick, index) => (
    <TickContext.Provider key={keys[index]} value={{ ...tick, index }}>
      {template}
    </TickContext.Provider>
  ))
}

export type AxisLayout = "cartesian" | "radial" | "parallel"

type AxisContextValue = { side?: AxisSide; layout: AxisLayout }

export const AxisContext = React.createContext<AxisContextValue>({
  layout: "cartesian",
})

export const formatTick = (value: string | number) =>
  typeof value === "number" ? value.toLocaleString() : value

export type GridOrientation = "horizontal" | "vertical"

export const GridContext = React.createContext<GridOrientation>("horizontal")
