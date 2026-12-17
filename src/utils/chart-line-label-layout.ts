export const LINE_LABEL_GAP = 6

export type LineLabelAlignment = "start" | "middle" | "end"
type Direction = -1 | 1
type Box = { left: number; top: number; right: number; bottom: number }
type PointLabel = {
  x: number
  y: number
  width: number
  height: number
  alignment: LineLabelAlignment
}

const separation = 26
const directions = (horizontal: boolean): readonly Direction[] =>
  horizontal ? [1, -1] : [-1, 1]

const inwardOffset = (size: number, alignment: LineLabelAlignment) =>
  alignment === "start" ? 0 : alignment === "end" ? -size : -size / 2

function bounds(
  label: PointLabel,
  direction: Direction,
  horizontal: boolean
): Box {
  const { x, y, width, height, alignment } = label
  const offset = (size: number) =>
    direction === 1 ? LINE_LABEL_GAP : -LINE_LABEL_GAP - size
  const left = x + (horizontal ? offset(width) : inwardOffset(width, alignment))
  const top =
    y + (horizontal ? inwardOffset(height, alignment) : offset(height))
  return { left, top, right: left + width, bottom: top + height }
}

function overlaps(a: Box, b: Box) {
  return (
    a.left < b.right + separation &&
    a.right + separation > b.left &&
    a.top < b.bottom + separation &&
    a.bottom + separation > b.top
  )
}

export function placeLineLabels(
  labels: readonly PointLabel[],
  width: number,
  height: number,
  horizontal: boolean
): (Direction | null)[] {
  const placed: Box[] = []
  const result: (Direction | null)[] = labels.map(() => null)
  const candidates = labels
    .map((label, index) => ({ label, index }))
    .sort(
      (a, b) =>
        Number(a.label.alignment === "middle") -
        Number(b.label.alignment === "middle")
    )

  for (const { label, index } of candidates) {
    for (const direction of directions(horizontal)) {
      const box = bounds(label, direction, horizontal)
      if (
        box.left < 0 ||
        box.right > width ||
        box.top < 0 ||
        box.bottom > height ||
        placed.some((other) => overlaps(box, other))
      )
        continue
      placed.push(box)
      result[index] = direction
      break
    }
  }
  return result
}
