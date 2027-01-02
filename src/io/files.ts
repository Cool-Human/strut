// Choosing, reading and writing files: with system dialogs in the desktop app,
// and with uploads and downloads in a browser.
import { isTauri } from '@tauri-apps/api/core'
import { FILE_EXTENSION } from './project'

export interface TextFile {
  name: string
  contents: string
}

const FILTERS = [{ name: 'S.T.R.U.T. file', extensions: [FILE_EXTENSION] }]
const OPENED = [{ name: 'S.T.R.U.T. or .std file', extensions: [FILE_EXTENSION, 'std'] }]

/** Asks for a file and reads it. Resolves to null if the person cancels. */
export const openTextFile = (): Promise<TextFile | null> => (isTauri() ? openOnDesktop() : openInBrowser())

/** Saves a file. Resolves to its name, or null if the person cancels. */
export const saveTextFile = (file: TextFile): Promise<string | null> =>
  isTauri() ? saveOnDesktop(file) : saveInBrowser(file)

const baseName = (path: string) => path.split(/[\\/]/).at(-1)!

async function openOnDesktop(): Promise<TextFile | null> {
  const { open } = await import('@tauri-apps/plugin-dialog')
  const { readTextFile } = await import('@tauri-apps/plugin-fs')
  const path = await open({ filters: OPENED })
  return path === null ? null : { name: baseName(path), contents: await readTextFile(path) }
}

async function saveOnDesktop({ name, contents }: TextFile): Promise<string | null> {
  const { save } = await import('@tauri-apps/plugin-dialog')
  const { writeTextFile } = await import('@tauri-apps/plugin-fs')
  const path = await save({ defaultPath: name, filters: FILTERS })
  if (path === null) return null
  await writeTextFile(path, contents)
  return baseName(path)
}

function openInBrowser(): Promise<TextFile | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = OPENED[0]!.extensions.map((extension) => `.${extension}`).join()
    input.oncancel = () => resolve(null)
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) return resolve(null)
      file.text().then((contents) => resolve({ name: file.name, contents }), reject)
    }
    input.click()
  })
}

async function saveInBrowser({ name, contents }: TextFile): Promise<string | null> {
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
  return name
}
