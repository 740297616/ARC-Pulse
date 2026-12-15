// Arrow navigation supplements Tab; never take over native selects or inputs.
export function moveFocus(event: KeyboardEvent) {
  if (!(event.currentTarget instanceof HTMLElement) || !(event.target instanceof HTMLButtonElement)) return
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-roam]:not(:disabled)')]
  const index = buttons.indexOf(event.target)
  if (index < 0) return
  const delta = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[event.key]
  if (!delta) return
  event.preventDefault()
  buttons[(index + delta + buttons.length) % buttons.length]?.focus()
}
