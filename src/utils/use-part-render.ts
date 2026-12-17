import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import type * as React from "react"

type Tag = keyof React.JSX.IntrinsicElements

/**
 * A part's props. As on Base UI's own parts, `className` and `style` may be
 * values or functions of the part's state; `useRender` alone takes values.
 */
export type PartProps<T extends Tag, State> = Omit<
  useRender.ComponentProps<T, State>,
  "className" | "style"
> & {
  className?: string | ((state: State) => string | undefined)
  style?:
    React.CSSProperties | ((state: State) => React.CSSProperties | undefined)
}

export function resolveStateValue<
  Value extends string | React.CSSProperties,
  State,
>(
  value: Value | ((state: State) => Value | undefined) | undefined,
  state: State
) {
  return typeof value === "function" ? value(state) : value
}

type StateAttributesMapping<State> = {
  [Key in keyof State]?: (value: State[Key]) => Record<string, string> | null
}

/**
 * Renders a part: resolves its `className` and `style` from its state, merges
 * its props and refs, and exposes its state as `data-*` attributes.
 */
export function usePartRender<
  T extends Tag,
  State extends Record<string, unknown>,
>({
  tag,
  slot,
  state,
  props: { className, style, render, ...props },
  ref,
  defaultStyle,
  defaultProps,
  stateAttributesMapping,
}: {
  tag: T
  slot: string
  state: State
  props: PartProps<T, State>
  /** The part's own ref, merged with any ref in its props. */
  ref?: React.Ref<Element>
  defaultStyle?: React.CSSProperties
  defaultProps?: Record<string, unknown>
  stateAttributesMapping?: StateAttributesMapping<State>
}) {
  return useRender({
    defaultTagName: tag,
    render,
    ref,
    state,
    stateAttributesMapping,
    props: mergeProps({ "data-slot": slot, ...defaultProps }, props, {
      className: resolveStateValue(className, state),
      style: { ...defaultStyle, ...resolveStateValue(style, state) },
    }),
  })
}
