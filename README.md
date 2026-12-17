# @otlyn/charts

Compose headless React charts with Apache ECharts and Base UI. The chart
renders SVG marks and handles interaction. You choose the layout, colors,
labels, and controls.

## Installation

```sh
npm install @otlyn/charts
```

Requires React and React DOM `^19.2.0`. The package ships ES modules and
TypeScript declarations. No framework or global stylesheet is required.

## Draw a bar chart

Give the plot a nonzero height and position the canvas inside it. Define the
palette and theme variables on the chart or an ancestor.

```tsx
import { Chart } from "@otlyn/charts"

const rows = [
  { month: "Jan", revenue: 100 },
  { month: "Feb", revenue: 140 },
]

export function RevenueChart() {
  return (
    <Chart.Root data={rows} className="revenue">
      <style>{`
        .revenue {
          --background: white;
          --card: white;
          --foreground: #141414;
          --muted-foreground: #646464;
          --chart-1: #3266ac;
          --chart-2: #278577;
          --chart-3: #8252c7;
          --chart-4: #ca522b;
          --chart-5: #167da0;
          --chart-6: #b53d7c;
        }
      `}</style>
      <Chart.Plot style={{ position: "relative", height: 240 }}>
        <Chart.Canvas
          style={{ position: "absolute" }}
          role="img"
          aria-label="Revenue: January 100, February 140"
        />
        <Chart.Series
          input={{ type: "bar", name: "month", value: "revenue", label: "Revenue" }}
        />
      </Chart.Plot>
    </Chart.Root>
  )
}
```

In a React Server Components app, put the example in a client component.

## Anatomy

`Root` owns data, visibility, registration, and formatting. `Plot` groups the
drawing surface and overlays. **Include `Canvas` explicitly**: it owns the ECharts
instance, resizing, drawing, and pointer interaction. A root supports one canvas.
Keep the canvas inside the plot, before its overlays.

Place `Fallback` directly in `Root` for a full-width loading surface, including
the axis and legend space. A fallback inside `Plot` covers only the plotting
area.

`Series` accepts a family-specific `input` and renders a hidden ordering marker.
Its children receive the series context. Conditional series retain their JSX
order, including when they mount after other series.

## Parts

| Purpose          | Parts                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------- |
| Data and drawing | `Root`, `Plot`, `Canvas`, `Series`, `SeriesLabel`                                         |
| Axes and grid    | `Axis`, `AxisLabel`, `Grid`, `GridLine`                                                   |
| Legend           | `Legend`, `LegendItem`, `LegendMarker`, `LegendLabel`, `LegendValue`                      |
| Tooltip          | `Tooltip`, `TooltipTitle`, `TooltipItem`, `TooltipMarker`, `TooltipLabel`, `TooltipValue` |
| Center overlay   | `Center`, `CenterValue`, `CenterLabel`                                                    |
| Empty state      | `Empty`, `EmptyPlaceholder`, `EmptyTitle`, `EmptyDescription`, `EmptyAction`              |
| Loading          | `Fallback`                                                                                |

Parts forward element props and refs. `render` accepts an element or a function
receiving merged props and state. Custom render components must forward the ref
and spread those props. `className` and `style` accept either values or state
callbacks. The headless `Chart` namespace provides types such as
`Chart.Root.Props`, `Chart.Series.Props`, and `Chart.Canvas.State` for each part.

Charts draw without animation when the system requests reduced motion or when
you set `disableAnimation` on `Chart.Root`. Data, size, and interaction updates
still work. Use `data-animation-disabled` to disable your CSS transitions.
When neither setting applies, future updates
animate again without replaying the entrance or hiding visible series labels.

Charts share four default motion timings:

| Timing    | Applies to                                                       | Duration | Easing             |
| --------- | ---------------------------------------------------------------- | -------: | ------------------ |
| `init`    | Chart entrance                                                   | 1,000 ms | Exponential In-Out |
| `legend`  | Series visibility and legend emphasis on hover or keyboard focus |   500 ms | Exponential Out    |
| `hover`   | Plot hover                                                       |   150 ms | Exponential In-Out |
| `tooltip` | Tooltip movement on pointer and keyboard navigation              | 1,500 ms | Exponential Out    |

Tooltip movement is independent of plot hover and visibility. The tooltip fades
in over 500 ms with Exponential In-Out and fades out over 500 ms with Exponential
Out. It respects the system reduced-motion preference.

When a parent resizes live, the canvas redraws its SVG marks in the same frame
as the viewport changes. This does not depend on `disableAnimation`.

Headless parts render only the content you compose. `Axis` repeats an
`AxisLabel` child for each tick, and `Grid` repeats a `GridLine` child. `Legend`
accepts a function of each item that returns its `LegendItem`, and `Tooltip` a
function of the hovered `payload`. `SeriesLabel`, `AxisLabel`, and `GridLine`
repeat a template for each matching item or tick.

### Series labels

`SeriesLabel` defaults to `side="outside"` for bars and points. On stacked
bars, an outside label shows one net total of visible segments per category.
It sits above a vertical stack or to the right of a horizontal stack, even
when the total is negative. If all visible segments are negative, the label
is placed just past zero in the positive direction. Mount
`SeriesLabel` in any series in the stack; if several have outside labels, only
the first registered part supplies the template and styling. Emphasizing a
series replaces its stack's totals with that series' values at the same
positions. Hovering a category axis label or navigating categories with the keyboard
keeps the totals and highlights the active category. Hovering a segment shows
its series' values and highlights only the active category. Legend hover or
focus alone does not highlight the text. The callback receives the emphasized
series' `id` and value, or the rendering series' `id` and net total. `share`
divides the absolute label value by the sum of absolute visible Cartesian
values at that category.
Use `side="inside"` to show each value at the center of its bar or stack
segment.
Outside bar labels sit 4 px above the top edge of vertical bars and 6 px
past the right edge of horizontal bars, regardless of sign. For an unstacked
negative bar, that edge is at zero. On both stacked and unstacked bars, the outside
value highlights with its category axis label.
The chart package measures outside bar labels and reserves only the
plot-edge space they need, without changing the chart's outer size or value
scale. It recalculates when the chart or labels resize or the visible series
change, and releases the reserved space when labels move inside. When an
outside label cannot fit without collapsing the plot, the chart
hides that label; the value is still available through the tooltip when present.
For a headless composition, place `Plot` directly in a root grid's named `plot`
area. Make the plot a positioned, sized container (`position: relative` and
`container-type: size`).

Outside labels on plain lines, step lines, and areas show point values 6 px
away. On stacked areas, each label follows the top of its band and shows
the series value, not the running total. The first and last labels align
inward along the category axis; other labels
are centered on their point along that axis. Labels try the opposite side
if they cannot stay inside the plot with 26 px of separation from neighboring
labels. If neither side fits, the value remains available in the chart
tooltip. Hovering the plot or a category tick, or navigating by keyboard,
highlights the visible labels at the active category. Legend hover or focus
alone does not highlight them. This placement and emphasis do not apply to
`side="inside"`.

Heatmap labels show each cell's value and stay centered in their cells for
either side, as treemap labels do in their tiles. Sunburst labels default to
the center of each sector. With `side="outside"`, only visible leaf sectors
get labels, placed beyond the outer ring.

### Legend

Place the legend inside `Chart.Root`, alongside `Chart.Plot`:

```tsx
<Chart.Legend>
  {(item) => (
    <Chart.LegendItem value={item.id}>
      <Chart.LegendMarker />
      <Chart.LegendLabel>{item.label}</Chart.LegendLabel>
    </Chart.LegendItem>
  )}
</Chart.Legend>
```

The headless parts supply no classes. Give the root and plot dimensions and
position the canvas and overlays in your CSS. Internal layers, such as area
clips, position themselves with inline styles.

## Center content

Place `Center` inside `Plot`, with `CenterValue` and `CenterLabel` as needed.
`CenterValue` shows the total of the shown items, formatted with the root's
`format` and `locale`.
Content is centered on the full circle's origin, including half donuts and
gauges. For an upper half ring, this is the midpoint of its bottom
edge, not the midpoint of the plot. The ring's visible bounds and the rendered
center content are fitted together, so the combined group is centered in the
plot. The content does not shift above or below the circle's origin. Fitting
updates when the plot or center content changes size.

Use `type: "pie"` with one row per slice and `name` and `value` pointing to its
category and numeric fields. For a donut, set `radius` to an inner and outer
radius, such as `["58%", "90%"]`. Add `angle: [-90, 90]` for a half donut.

Pie, donut, and rose slices use card-colored separators to keep the gaps
straight and even. Emphasis fades only the slice fill, leaving the gaps and
outlines unchanged. When you hide a pie, donut, or rose slice from its
hovered or keyboard-focused legend item, the other fills return to full opacity
on the same 500 ms Exponential Out curve as the closing slice. Showing it dims
the other fills on that same curve as the slice opens. Reduced motion applies
these opacity changes immediately. If you show a slice before it finishes
closing, it opens from its current angle without leaving a second outline.

Hovering or focusing a Sunburst legend item emphasizes the entire branch,
from the inner segment through its descendants in the outer rings. Like Pie,
Sunburst fades only the other fills, leaving the separators opaque. Hiding or
showing a branch moves those sectors together at the shared edge while the
neighboring branches make room. Reversing a toggle resumes from the branch's
current angles without drawing a second outline.

Streamgraph, Map, Pile, and Funnel also dim only their fills on emphasis. Their
separators keep the same color, width, and opacity.

The Streamgraph cursor shows one dot on the hovered band or one per visible
band when the pointer is between bands. The tooltip still compares all visible
bands at that time.

`Canvas` publishes measured dimensions before drawing. Charts in a zero-size
plot stay loading until the plot becomes measurable, so center content and
native geometry use the same dimensions from the first visible draw.

## Axis composition

Each `Axis` renders a DOM element and controls only its own side. Its default
side follows the category dimension: bottom for vertical bars and specialized
Cartesian charts, left for horizontal bars and interval ranges. Changing a
series family, orientation, or axis side updates the labels automatically.

```tsx
<>
  <Chart.Axis side="bottom">
    <Chart.AxisLabel />
  </Chart.Axis>
  <Chart.Axis side="left">
    <Chart.AxisLabel>{(value) => `${value} min`}</Chart.AxisLabel>
  </Chart.Axis>
</>
```

Omit an axis to omit its labels; mounting another axis does not enable it.
Cartesian axes draw no lines by default. `Grid` remains independent of axis composition.
Horizontal labels at the plot's boundaries align inward: the first starts at
its tick and the last ends at its tick. Interior labels remain centered.
Bar category labels remain centered within their bands.
Cartesian axes automatically thin overlapping labels using their rendered
dimensions, including custom formatting and `render` elements. They keep both
endpoint labels when those fit together. Skipped labels remain mounted and
invisible to preserve measurement and axis sizing, and are hidden from assistive
technology. Data points, tick positions, gridlines, and plot width do not change.
Label density updates when the axis or labels resize or their content changes.
Axis labels expose `highlighted` and `data-highlighted` when they correspond to
the hovered plot data.
Category cursors highlight their matching labels, heatmap cells highlight both
coordinates, and scatter points highlight numeric labels only at exact tick
values. Radar and parallel hover describe a whole series, so they emphasize its
dimension labels and, for parallel charts, matching dimension-value ticks.
Thinned labels remain hidden. Emphasis clears on pointer exit or data updates.
Hovering an unambiguous category label shows the corresponding chart tooltip.
Scalar Cartesian charts and observed streamgraph times also show their native
cursor. Boxplot, candlestick, pictorial-bar, and interval-range labels show
the corresponding item's tooltip and emphasis without inventing a new cursor.
Numeric ticks, radar spokes, parallel dimensions, and heatmap row/column labels
remain non-interactive because they do not identify a single observation.
Labels aren't tab stops: the canvas gives keyboard access to the same categories
and highlights their labels; see [Keyboard navigation](#keyboard-navigation).
Specialized Cartesian charts and streamgraphs use the engine's computed scales
and positions, but `AxisLabel` owns the text, refs, render overrides, and
formatting. Numeric default labels use the root's `format` and `locale`.
When a scalar chart has no non-zero visible extent (empty, all-hidden, or
all-zero data), its default value scale uses integer ticks from 0 to 5.
Non-zero fractional data retains its fractional scale.
Heatmap and interval-range axes reserve space for the full set of category labels, including
custom `AxisLabel` formatting. Hiding rows changes their positions without
narrowing the label column or moving the plot.
Directional lines fit their coordinate ranges to the visible routes and
retain each route's legend color when other routes are hidden. Their DOM
gridlines transition between the engine's tick positions.
Pictorial bars use fixed segments behind an animated clip: additional segments
appear above the existing stack rather than moving up from its baseline.
Interval ranges collapse vertically when removed and grow from their interval's
starting value when restored. Their labels follow the animated row centers.

Radar axes label the spokes and expose `data-layout="radial"` without a side.
Parallel charts expose `data-layout="parallel"`: a default, bottom, or top axis
labels all dimensions and their computed ticks rather than a Cartesian edge.
Their dimension lines remain part of the coordinate system.
Families without coordinate axes have no ticks.

### Keyboard navigation

A loaded chart with a `Tooltip` and
category labels makes its `Canvas` one tab stop with `role="application"` and
`tabIndex={0}`: scalar Cartesian charts, streamgraphs, and boxplot, candlestick,
pictorial-bar, and interval-range charts. Each chart has at most two tab stops,
the canvas and the legend; within each, the arrow keys move. Keyboard focus
shows the first category's tooltip, cursor, and label highlight. The arrow keys
along the category axis move between categories in drawn order: Left and Right
on a bottom axis, Up and Down on a left one, as for horizontal bars and interval
ranges. They stop at the ends and skip categories without visible data. New
categories clear the shown one. Home and End jump to the first and last
categories. Escape hides the tooltip without moving focus, and the next arrow
resumes from it. Blur hides it. Pointer focus doesn't show a point. Pass `role`
or `tabIndex` to the canvas to override them, and name the chart with
`aria-label` or `aria-labelledby`, since an `application` requires an
accessible name. Pie, radar, and other
specialized charts, whose labels identify no single observation, aren't
keyboard-navigable yet.

`Tooltip` renders `role="status"` and `aria-live="assertive"`, so screen readers
announce each category as it is shown. Keep tooltip content concise; it is read
in full on every move.

## Visibility and events

Sankey draws only positive flows between visible nodes. Chord draws nodes only
while at least one link between visible nodes remains, as ECharts lays out no
chord without links. When filtering leaves no connected flow, use
`<Chart.Empty show>` to offer a **Show all** action.

`EmptyPlaceholder` defaults to a simplified silhouette
of the chart family. Its `variant` prop and `data-variant` attribute support all
24 series families, plus `area`.
Placeholder color is composited once across the whole SVG, so overlapping
shapes remain flat. Tile dividers are straight; treemap gaps use the native
segment gap. Gauges use continuous rings, and both scatter families share
the same dot silhouette.
The empty overlay spans the drawing area and hidden left, right, top, and bottom
axis space, excluding the legend, without changing plot geometry. Placeholders
use that overlay's full width and height.
Line placeholders follow the series' linear, smooth, or step interpolation.
Sunburst, funnel, pile, and map placeholders use single silhouettes; interval
ranges use two rounded bars.

`Root.hidden` lists hidden legend IDs. For uncontrolled state, use
`defaultHidden`. For controlled state, pass `hidden` and update it in
`onHiddenChange(next, details)`. Call `details.cancel()` to reject a change.

Stacked and unstacked areas have a base fill opacity of 20%. Set
`clipAreaOverlaps` on `Canvas` to clip fills to legend-ordered bands. The
active band becomes opaque without covering adjacent bands. Clipping takes
precedence over `outlineAreaOverlaps`. The canvas exposes `data-fill="overlapping-area"`
for clipped bands and `data-fill="outlined-area"` for outlines. In outline
mode, clicks target the nearest stroke within the hover target.

Radar and outlined areas (`Canvas` with `outlineAreaOverlaps`) show
only outlines at rest. Hovering within the same 12px-wide hit target as a
line chart, or hovering or focusing a legend item, reveals the series' full
fill without clipping it against other series. Hovering the interior alone
does not reveal it.
Boxplot and candlestick outlines keep 2px borders at rest and on hover.
Hovering a mark preserves its color and fades each peer as a single shape,
so the border stays the same shade as the fill. This also works with a
single candlestick series.
Boxplot median segments use 2px square end caps in the theme background color.
Boxplot and candlestick outlines use rounded end and join caps, with the
adaptive bar-radius tiers.
Except for clipped bands, emphasis preserves the active area's gradient and
base opacity. Outlined areas reveal that gradient at 20% when emphasized.
Other series dim to 20%
of their normal opacity. In line and area charts, hovering a category label
or an empty part of the plot shows dots for all visible series at that
category, as does keyboard category navigation. When one series is
emphasized, only its dot remains. Comparison dots fade out and back in
when emphasis changes at the same category, unless motion is reduced.
Line and radar strokes draw along their path on entry and retract along it
when hidden. They use 1,000 ms Exponential In Out timing on first render and when
restoring from an empty plot, and the 500 ms Exponential Out timing for other
legend toggles. Line strokes and area fills share the ECharts animation clock.
Area fills still reveal and retract along the category axis.
A stacked band also narrows as neighboring bands close in, then grows from its
shared edge when restored. Legend toggles keep their existing opacity fades.
Hidden series stop participating in tooltips and hit testing immediately.
Plot hover and legend hover or focus change opacity without redrawing the
stroke. Reduced motion skips these custom transitions.

In a treemap, hovering a tile or hovering or focusing a legend item keeps its
entire branch at full strength and dims other tiles and their labels to 20%.
Treemap tiles and their labels fade in on entry and when restored from empty (1,000 ms,
Exponential In-Out). Legend toggles resize tiles and legend emphasis fades
them (500 ms, Exponential Out). Labels on a restored branch are visible as
they move with their tiles. Tile hover fades them without resizing
(150 ms, Exponential In-Out). Reduced motion skips these animations.

Upright area fills stop at the bottom gridline when a grid is present.
Without a grid, the fill reaches the bottom of the plot. Both layouts keep
the value-axis inset that makes boundary strokes visible. Line and area
strokes use round caps in every state. Ends that cross the first or last
category edge are clipped flat. A step that runs along a category edge
is inset by one pixel to keep the full stroke visible.

The details contain the native `event`, optional `trigger`, and `reason`:

| Event                               | Reason              | Trigger                 |
| ----------------------------------- | ------------------- | ----------------------- |
| Legend visibility change            | `legend-item-press` | The pressed legend item |
| Imperative visibility change        | `imperative-action` | None                    |
| Series `onItemClick(item, details)` | `series-item-press` | None                    |

An `actionsRef` exposes `showAll()`, `toggle(id)`, and `isolate(id)`. Repeated
imperative changes within an event compose against the latest requested state.
Legend items use Base UI's toggle group for pressed state, disabling, roving
focus, and keyboard navigation.

`Legend` defaults to `side="bottom"`. Set `side="top"` and use
`data-side` to position it above the plot. Place `Legend` before `Plot` in `Root` when
its focus order should follow the visual order.

## Styling hooks

Every part has a `data-slot`. Stateful parts expose attributes such as
`data-loading`, `data-layout`, `data-side`, `data-hidden`, and
`data-highlighted`. Boolean state attributes are present when true and absent
when false. Series labels expose `data-starting-style` and `data-ending-style`
during their visibility transitions.

The headless namespace exports attribute constants as `Chart.RootDataAttributes`,
`Chart.SeriesLabelDataAttributes`, and the corresponding exports for other
stateful parts. CSS-variable constants are exported as
`Chart.SeriesLabelCssVariables`, `Chart.AxisLabelCssVariables`,
`Chart.CanvasCssVariables`, and the corresponding exports for parts with
variables.

Labels use fractional `--chart-x` and `--chart-y` anchors, offsets
`--chart-dx` and `--chart-dy`, and shape dimensions `--chart-width` and
`--chart-height`. Ring labels also expose `--chart-angle` and `--chart-radius`.
`--chart-ease` controls their transition curve. Axis labels and grid lines use
`--chart-tick`; colored markers and legend items use `--chart-color`.
Streamgraphs expose `--chart-band-start` and `--chart-band-stretch` on the canvas.
The canvas exposes `--chart-bleed`, how far it extends past each edge of the
plot: 8px for Cartesian charts, whose lines and points draw to the plot's
edges, and 0px otherwise. For an inset focus ring, use
`outline-offset: calc(-2px - var(--chart-bleed))`.

`GridLine` exposes `data-zero` at numeric zero. Use it to distinguish the
baseline from other gridlines.

Set `--chart-bar-radius` on `Canvas` to round the ends of Cartesian bars and
stacks away from zero. The base stays square.
Set it to `adaptive` for a radius of 4px for bars at least 24px thick, 2px for
bars at least 16px thick, and square corners for thinner bars. Thickness means
width for vertical bars and height for horizontal bars. Headless bars are
square unless you set a radius. Override the default with a length or `0` on
`Canvas`. The renderer may reduce rounding further on very short bars.

Set `--chart-bar-hover-fill` in the chart's CSS scope to change the color of
the category band behind hovered Cartesian bars without affecting gridlines.
If the token is unset, the band uses the default grid color.

## Development

From the repository root:

```sh
npm ci
npx playwright install chromium
npm run lint
npm run typecheck
npm test
npm pack --dry-run
```

`npm test` runs the Node unit tests and the Vitest browser suite in headless
Chromium. Run `npm run test:unit` or `npm run test:browser` separately to
focus on one suite. Packing builds the JavaScript and declarations in `dist`.

## License

[Apache-2.0](./LICENSE)

