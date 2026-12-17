import type { BaseUIChangeEventDetails } from "@base-ui/react/types"

/**
 * Change event details with Base UI's shape, so `cancel()` and
 * `allowPropagation()` work as on Base UI's own parts.
 */
export function createChangeEventDetails<Reason extends string>(
  reason: Reason,
  event: Event,
  trigger?: Element
) {
  let canceled = false
  let propagationAllowed = false
  return {
    reason,
    event,
    trigger,
    cancel() {
      canceled = true
    },
    allowPropagation() {
      propagationAllowed = true
    },
    get isCanceled() {
      return canceled
    },
    get isPropagationAllowed() {
      return propagationAllowed
    },
  } as BaseUIChangeEventDetails<Reason>
}
