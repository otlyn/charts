export type ChartMotion = {
  duration: number
  easing: string
  css: string
}

type Easing = "exponentialInOut" | "exponentialOut"

export type MotionTiming = Readonly<{ duration: number; easing: Easing }>

export const chartMotion = {
  init: { duration: 1000, easing: "exponentialInOut" },
  legend: { duration: 500, easing: "exponentialOut" },
  hover: { duration: 150, easing: "exponentialInOut" },
  tooltip: { duration: 1500, easing: "exponentialOut" },
} as const satisfies Record<
  "init" | "legend" | "hover" | "tooltip",
  MotionTiming
>

const exponentialIn = (t: number) => (t === 0 ? 0 : 2 ** (10 * (t - 1)))
const exponentialOut = (t: number) => 1 - exponentialIn(1 - t)
const exponentialInOut = (t: number) =>
  t < 0.5 ? exponentialIn(2 * t) / 2 : (1 + exponentialOut(2 * t - 1)) / 2

// Sample the engine's easing so CSS transitions stay in sync with SVG marks.
const sampleEasing = (progress: (t: number) => number) =>
  `linear(${Array.from({ length: 201 }, (_, step) =>
    Number(progress(step / 200).toFixed(5))
  ).join(", ")})`

const cssEasing = {
  exponentialInOut: sampleEasing(exponentialInOut),
  exponentialOut: sampleEasing(exponentialOut),
}

export const chartMotionCss = {
  "--chart-init-duration": `${chartMotion.init.duration}ms`,
  "--chart-init-easing": cssEasing[chartMotion.init.easing],
  "--chart-legend-duration": `${chartMotion.legend.duration}ms`,
  "--chart-legend-easing": cssEasing[chartMotion.legend.easing],
  "--chart-hover-duration": `${chartMotion.hover.duration}ms`,
  "--chart-hover-easing": cssEasing[chartMotion.hover.easing],
}

export const IMMEDIATE: ChartMotion = {
  duration: 0,
  easing: "linear",
  css: "linear",
}

export const LEGEND_MOTION: ChartMotion = {
  ...chartMotion.legend,
  css: cssEasing[chartMotion.legend.easing],
}

export const INIT_MOTION: ChartMotion = {
  ...chartMotion.init,
  css: cssEasing[chartMotion.init.easing],
}

export const updateAnimation = {
  animationDurationUpdate: chartMotion.legend.duration,
  animationEasingUpdate: chartMotion.legend.easing,
}

const tooltipFadeDuration = 500
const tooltipMoveDuration = chartMotion.tooltip.duration
const tooltipMoveEasing = cssEasing[chartMotion.tooltip.easing]

export const tooltipFrameMotion = {
  className: "otlyn-chart-tooltip-positioner",
  // ECharts takes seconds and uses half its duration for opacity and visibility.
  transitionDuration: (2 * tooltipFadeDuration) / 1000,
}

const tooltipSelector = `.${tooltipFrameMotion.className}`
const transitioningTooltip = `${tooltipSelector}[style*="transition:"]`

// Leave the transition property list to ECharts: first show has none, and
// reopening after a long hide only fades. Position follows opacity and visibility.
export const tooltipMotionCss = `
${transitioningTooltip} {
  --chart-tooltip-fade-easing: ${cssEasing.exponentialInOut};
  transition-duration: ${tooltipFadeDuration}ms, ${tooltipFadeDuration}ms, ${tooltipMoveDuration}ms, ${tooltipMoveDuration}ms !important;
  transition-timing-function: var(--chart-tooltip-fade-easing), var(--chart-tooltip-fade-easing), ${tooltipMoveEasing}, ${tooltipMoveEasing} !important;
}
${transitioningTooltip}[style*="visibility: hidden"] {
  --chart-tooltip-fade-easing: ${cssEasing.exponentialOut};
}
@media (prefers-reduced-motion: reduce) {
  ${tooltipSelector} { transition-property: none !important; }
}
`
