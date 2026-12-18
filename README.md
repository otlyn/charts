# @otlyn/charts

Headless React charts powered by Apache ECharts. You control the layout,
colors, and which parts to show.

## Installation

```sh
npm install @otlyn/charts
```

Requires React and React DOM 19.2 or later within React 19.

## Usage

### Draw a bar chart

Pass your rows to `Chart.Root`. In `Chart.Series`, set `name` to the field
that identifies each category and `value` to the field that holds its number.

```tsx
import { Chart } from "@otlyn/charts";

const revenue = [
  { month: "Jan", amount: 100 },
  { month: "Feb", amount: 140 },
  { month: "Mar", amount: 120 },
];

export function RevenueChart() {
  return (
    <Chart.Root data={revenue} className="revenue">
      <Chart.Plot>
        <Chart.Canvas
          role="img"
          aria-label="Revenue: January 100, February 140, March 120"
        />
        <Chart.Series
          input={{
            type: "bar",
            name: "month",
            value: "amount",
            label: "Revenue",
          }}
        />
      </Chart.Plot>
    </Chart.Root>
  );
}
```

Give the plot a height and position the canvas inside it. Set `--chart-1`
to choose the color of the first series.

```css
.revenue {
  --chart-1: #3266ac;
  --foreground: #141414;
}

.revenue [data-slot="chart-plot"] {
  position: relative;
  height: 240px;
}

.revenue [data-slot="chart-canvas"] {
  position: absolute;
}
```

### Set the palette

Define `--chart-1`, `--chart-2`, and as many consecutive colors as you need
on the chart or an ancestor. When the next number is missing, automatic
colors start over at `--chart-1`. If the theme supplies more colors, set
the first unwanted token to `initial` to stop the inherited palette.

```css
.revenue {
  --chart-1: #3266ac;
  --chart-2: #278577;
  --chart-3: initial;
  --chart-12: #ca522b;
}
```

Here, the third series uses `--chart-1`. To use `--chart-12` instead, set
`color: "chart-12"` in its `input`.

### Round bar corners

Bars are square by default. Set `--chart-bar-radius` on `Chart.Canvas` to
a CSS length or `adaptive`. Adaptive rounding uses 4px for bars at least
24px thick and 2px for thinner bars. The radius shrinks if needed to fit.

### Switch to a line chart

Change `type` from `"bar"` to `"line"` in the series input. The same rows
and styles work for both. Set `areaStyle: true` to fill the area below the line.

## License

[Apache-2.0](./LICENSE)
