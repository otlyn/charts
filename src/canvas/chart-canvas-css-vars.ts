/** The left inset of streamgraph bands, in pixels. */
export const chartBandStart = "--chart-band-start"

/** The horizontal scale applied to streamgraph bands. */
export const chartBandStretch = "--chart-band-stretch"

/**
 * How far the canvas extends past each edge of the plot, in pixels: 8px for
 * Cartesian charts, whose lines and points draw to the plot's edges, and 0px
 * otherwise. Use it to align styles with the plot, such as an inset focus
 * ring: `outline-offset: calc(-2px - var(--chart-bleed))`.
 */
export const chartBleed = "--chart-bleed"

/**
 * Cartesian bars are square by default. Set a CSS length or use `adaptive`
 * for a 4px radius on bars at least 24px thick, 2px from 16px, and none below.
 */
export const chartBarRadius = "--chart-bar-radius"
