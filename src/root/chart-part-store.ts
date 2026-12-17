import {
  readSeriesRows,
  type AxisSide,
  type ClickedItem,
  type SeriesInput,
  type TooltipPayload,
} from "../utils/chart-options.js"

// What each mounted part contributes to the chart. The serializable part is
// compared to decide when the chart redraws; handlers are kept beside it so a
// new inline callback never triggers a redraw.
export type PartEntry =
  | { kind: "series"; input: SeriesInput; data: readonly object[] }
  | { kind: "stack-label"; stack: string }
  | { kind: "grid" }
  | { kind: "axis"; side?: AxisSide }
  | { kind: "tooltip" }

export type PartHandlers = {
  onItemClick?: (item: ClickedItem, event: Event) => void
  showTooltip?: (payload: TooltipPayload) => HTMLElement | string
}

type Part = { id: string; entry: PartEntry; key: string }

export type PartStore = {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => readonly Part[]
  set: (
    id: string,
    entry: PartEntry,
    handlers?: PartHandlers,
    node?: Element | null
  ) => void
  remove: (id: string) => void
  handlers: (id: string) => PartHandlers | undefined
}

const EMPTY_PARTS: readonly Part[] = []

const sameOrder = (a: readonly Part[], b: readonly Part[]) =>
  a.length === b.length && a.every((part, index) => part === b[index])

// Only the fields a series reads decide a redraw, so rows may carry anything
// else, such as BigInt IDs or circular metadata. Family series hold their own
// data and ignore the rows.
const partKey = (entry: PartEntry) => {
  if (entry.kind !== "series") {
    return JSON.stringify(entry)
  }
  if ("id" in entry.input) {
    return JSON.stringify({ kind: entry.kind, input: entry.input })
  }

  return JSON.stringify({
    kind: entry.kind,
    input: entry.input,
    rows: readSeriesRows(entry.data, entry.input),
  })
}

// A small external store, read with useSyncExternalStore. Parts register from
// layout effects, so the chart knows them before it first draws, and parts can
// be wrapped or rendered conditionally anywhere inside <Chart.Root>. Parts with an
// element are kept in document order, so a series that mounts later still
// takes its place in the JSX, as Base UI's composite lists do.
export const createPartStore = (): PartStore => {
  let parts = EMPTY_PARTS
  const handlerMap = new Map<string, PartHandlers>()
  const nodeMap = new Map<string, Element>()
  const listeners = new Set<() => void>()
  const emit = () => listeners.forEach((listener) => listener())

  const byPosition = (a: Part, b: Part) => {
    const first = nodeMap.get(a.id)
    const second = nodeMap.get(b.id)

    if (!first && !second) {
      return 0
    }
    if (!first) return 1
    if (!second) return -1
    if (first === second) return 0

    return first.compareDocumentPosition(second) &
      Node.DOCUMENT_POSITION_FOLLOWING
      ? -1
      : 1
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener)

      return () => listeners.delete(listener)
    },
    getSnapshot: () => parts,
    set: (id, entry, handlers = {}, node) => {
      handlerMap.set(id, handlers)

      if (node) {
        nodeMap.set(id, node)
      }

      const key = partKey(entry)
      const current = parts.find((part) => part.id === id)
      const updated =
        current?.key === key
          ? parts
          : current
            ? parts.map((part) => (part.id === id ? { id, entry, key } : part))
            : [...parts, { id, entry, key }]
      const sorted = [...updated].sort(byPosition)

      if (!sameOrder(sorted, parts)) {
        parts = sorted
        emit()
      }
    },
    remove: (id) => {
      handlerMap.delete(id)
      nodeMap.delete(id)
      parts = parts.filter((part) => part.id !== id)
      emit()
    },
    handlers: (id) => handlerMap.get(id),
  }
}
