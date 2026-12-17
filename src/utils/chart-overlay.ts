import type * as React from "react"

// SVG layers drawn over the canvas; they cover it and never take the pointer.
export const OVERLAY_STYLE: React.CSSProperties = {
  pointerEvents: "none",
  position: "absolute",
  inset: 0,
  width: "100%",
  height: "100%",
}
