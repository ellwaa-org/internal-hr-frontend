/** Upload rules for policy files; the server enforces the same limits. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024
export const FILE_ACCEPT = '.pdf,.docx,.xlsx,.md,.markdown,.jpg,.jpeg,.png,.webp'
const FILE_EXTENSION = /\.(pdf|docx|xlsx|md|markdown|jpe?g|png|webp)$/i
/** Files a browser can show in a tab; the rest are downloaded. */
export const VIEWABLE_FILE = /\.(pdf|md|markdown|jpe?g|png|webp)$/i
export const IMAGE_FILE = /\.(jpe?g|png|webp)$/i
const IMAGE_TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
const MAX_IMAGE_SIDE = 2400

/**
 * Phone photos are often larger than the limit and carry the place they were taken.
 * Redrawing them as JPEG fixes both; smaller PNG and WebP images are kept as they are.
 */
export async function prepareImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file
  if ((file.type === 'image/png' || file.type === 'image/webp') && file.size <= MAX_FILE_BYTES) return file
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is unavailable')
    // JPEG has no transparency, so transparent areas would otherwise turn black.
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob) throw new Error('Image could not be converted')
    return new File([blob], `${file.name.replace(/\.[^.]*$/, '') || 'photo'}.jpg`, { type: 'image/jpeg' })
  } finally {
    bitmap.close()
  }
}

/** The chosen file ready to upload, or the reason it cannot be. */
export async function pickFile(files: FileList): Promise<{ file: File } | { problem: string }> {
  if (files.length !== 1) return { problem: 'اختر ملفًا واحدًا.' }
  let file: File
  try {
    file = await prepareImage(files[0])
  } catch {
    return { problem: 'تعذّر قراءة الصورة. جرّب صورة أخرى بصيغة JPG أو PNG.' }
  }
  if (!file.size) return { problem: 'هذا الملف فارغ. اختر ملفًا آخر.' }
  if (file.size > MAX_FILE_BYTES) return { problem: 'حجم الملف أكبر من 5 م.ب.' }
  if (!FILE_EXTENSION.test(file.name)) {
    return { problem: 'اختر صورة (JPG أو PNG أو WebP) أو ملف PDF أو DOCX أو XLSX أو Markdown.' }
  }
  return { file }
}

/** Gives PDFs, images and Markdown a type the browser shows in a tab instead of downloading. */
async function viewableBlob(blob: Blob, fileName: string): Promise<Blob> {
  const extension = fileName.toLowerCase().split('.').pop() ?? ''
  if (extension === 'pdf') return new Blob([blob], { type: 'application/pdf' })
  if (IMAGE_TYPES[extension]) return new Blob([blob], { type: IMAGE_TYPES[extension] })
  const source = (await blob.text()).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return new Blob(
    [
      `<!doctype html><html dir="auto"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Markdown</title><style>body{margin:2rem}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:1rem/1.7 system-ui;text-align:start}</style><pre dir="auto">${source}</pre></html>`,
    ],
    { type: 'text/html;charset=utf-8' },
  )
}

export async function saveFile(load: () => Promise<Blob>, fileName: string) {
  const url = URL.createObjectURL(await load())
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Opens a file in a new tab, or downloads it when the browser cannot show it. */
export async function openFile(load: () => Promise<Blob>, fileName: string) {
  if (!VIEWABLE_FILE.test(fileName)) return saveFile(load, fileName)
  // Opened before the download so the browser does not treat it as a pop-up.
  const tab = window.open('', '_blank')
  try {
    const url = URL.createObjectURL(await viewableBlob(await load(), fileName))
    if (tab) tab.location.href = url
    else window.location.href = url
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (error) {
    tab?.close()
    throw error
  }
}
