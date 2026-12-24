// Choosing, reading and writing files in the browser.
import { FILE_EXTENSION } from './project'

export interface TextFile {
  name: string
  contents: string
}

/** Asks for a file and reads it. Resolves to null if the person cancels. */
export function openTextFile(): Promise<TextFile | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = `.${FILE_EXTENSION}`
    input.oncancel = () => resolve(null)
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) return resolve(null)
      file.text().then((contents) => resolve({ name: file.name, contents }), reject)
    }
    input.click()
  })
}

/** Saves a file. Resolves to its name, or null if the person cancels. */
export async function saveTextFile({ name, contents }: TextFile): Promise<string | null> {
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
  return name
}
