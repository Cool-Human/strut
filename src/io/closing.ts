// Asks before the window or browser tab closes on unsaved work.
import { isTauri } from '@tauri-apps/api/core'

/** `unsavedWork` says what closing would lose, or null if there is nothing. */
export function warnBeforeClosing(unsavedWork: () => string | null) {
  // Browsers show their own wording here and do not allow ours.
  window.addEventListener('beforeunload', (event) => {
    if (unsavedWork() !== null) event.preventDefault()
  })
  if (isTauri()) void warnOnDesktop(unsavedWork)
}

async function warnOnDesktop(unsavedWork: () => string | null) {
  const { getCurrentWindow } = await import('@tauri-apps/api/window')
  const { confirm } = await import('@tauri-apps/plugin-dialog')
  let isAsking = false

  await getCurrentWindow().onCloseRequested(async (event) => {
    const unsaved = unsavedWork()
    if (unsaved === null) return
    // A second click on close must not open a second question.
    if (isAsking) return event.preventDefault()
    isAsking = true
    const mayClose = await confirm(`${unsaved} If you close now, you will lose them.`, {
      title: 'Unsaved work',
      kind: 'warning',
      okLabel: 'Close without saving',
      cancelLabel: 'Keep working',
    })
    isAsking = false
    if (!mayClose) event.preventDefault()
  })
}
