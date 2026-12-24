// Asks before the window or browser tab closes on unsaved work.
import { isTauri } from '@tauri-apps/api/core'

export function warnBeforeClosing(hasUnsavedWork: () => boolean) {
  // Browsers show their own wording here and do not allow ours.
  window.addEventListener('beforeunload', (event) => {
    if (hasUnsavedWork()) event.preventDefault()
  })
  if (isTauri()) void warnOnDesktop(hasUnsavedWork)
}

async function warnOnDesktop(hasUnsavedWork: () => boolean) {
  const { getCurrentWindow } = await import('@tauri-apps/api/window')
  const { confirm } = await import('@tauri-apps/plugin-dialog')
  let isAsking = false

  await getCurrentWindow().onCloseRequested(async (event) => {
    if (!hasUnsavedWork()) return
    // A second click on close must not open a second question.
    if (isAsking) return event.preventDefault()
    isAsking = true
    const mayClose = await confirm('Your latest changes are not saved. If you close now, you will lose them.', {
      title: 'Unsaved work',
      kind: 'warning',
      okLabel: 'Close without saving',
      cancelLabel: 'Keep working',
    })
    isAsking = false
    if (!mayClose) event.preventDefault()
  })
}
