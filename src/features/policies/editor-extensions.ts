import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import Image from '@tiptap/extension-image'
import { TableKit } from '@tiptap/extension-table'
import TextAlign from '@tiptap/extension-text-align'
import StarterKit from '@tiptap/starter-kit'
import type { PolicyText } from './api'

/** Loads a picture by its file id, with whatever access the reader has. */
export type LoadPicture = (fileId: string) => Promise<Blob>

const PICTURE = /^\/api\/policies\/files\/([0-9a-f-]{36})$/i
export const pictureSrc = (fileId: string) => `/api/policies/files/${fileId}`

/** Each block finds its own direction unless the author set one. */
const BlockDirection = Extension.create({
  name: 'policyDirection',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          dir: {
            default: null,
            parseHTML: (element: HTMLElement) => element.getAttribute('dir'),
            renderHTML: ({ dir }: Record<string, unknown>) => ({ dir: dir === 'rtl' || dir === 'ltr' ? dir : 'auto' }),
          },
        },
      },
    ]
  },
})

/** Resolve markers from each item's first paragraph, independently of the page language.
 * Explicit DOM attributes survive print cloning and CSS production transforms.
 */
const ListDirection = Extension.create({
  name: 'policyListDirection',
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        decorations(state) {
          const decorations: Decoration[] = []
          state.doc.descendants((node, position) => {
            if (node.type.name !== 'listItem') return
            const paragraph = node.firstChild
            const explicit = paragraph?.attrs.dir ?? node.attrs.dir
            const letter = paragraph?.textContent.match(/\p{Letter}/u)?.[0]
            const direction = explicit === 'ltr' || explicit === 'rtl' ? explicit
              : letter && /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(letter) ? 'rtl' : 'ltr'
            decorations.push(Decoration.node(position, position + node.nodeSize, { dir: direction }))
          })
          return DecorationSet.create(state.doc, decorations)
        },
      },
    })]
  },
})

/** A picture address cannot carry a sign-in, so the file is fetched and shown from memory. */
function pictures(load: LoadPicture) {
  // The editor redraws pictures several times while it starts; each file is fetched once.
  const files = new Map<string, Promise<Blob>>()
  const fetchOnce = (fileId: string) => {
    let file = files.get(fileId)
    if (!file) {
      file = load(fileId)
      file.catch(() => files.delete(fileId))
      files.set(fileId, file)
    }
    return file
  }
  return Image.extend({
    // `data-src` in the HTML: a plain `src` would make the browser ask for the file without a sign-in.
    addAttributes() {
      return {
        ...this.parent?.(),
        src: {
          default: null,
          parseHTML: (element: HTMLElement) => element.getAttribute('data-src'),
          renderHTML: ({ src }: Record<string, unknown>) => ({ 'data-src': src }),
        },
      }
    },
    parseHTML: () => [{ tag: 'img[data-src]' }],
    addNodeView() {
      return ({ node }) => {
        const dom = document.createElement('img')
        dom.alt = String(node.attrs.alt ?? '')
        const fileId = PICTURE.exec(String(node.attrs.src ?? ''))?.[1]
        let url: string | undefined
        let removed = false
        if (fileId) {
          fetchOnce(fileId)
            .then((blob) => {
              if (removed) return
              url = URL.createObjectURL(blob)
              dom.src = url
            })
            .catch(() => {
              dom.alt = 'تعذّر تحميل الصورة'
            })
        }
        return {
          dom,
          destroy() {
            removed = true
            if (url) URL.revokeObjectURL(url)
          },
        }
      }
    },
  })
}

export const policyExtensions = (load: LoadPicture) => [
  StarterKit.configure({ link: { openOnClick: false, protocols: ['https'], defaultProtocol: 'https' } }),
  BlockDirection,
  ListDirection,
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  TableKit,
  pictures(load).configure({ allowBase64: false }),
]

/** Pictures copied from other pages cannot be saved, so they are dropped while pasting. */
export function withoutOutsidePictures(html: string): string {
  const page = new DOMParser().parseFromString(html, 'text/html')
  page.querySelectorAll('img').forEach((img) => {
    if (!PICTURE.test(img.getAttribute('data-src') ?? '')) img.remove()
  })
  return page.body.innerHTML
}

export const EMPTY_TEXT: PolicyText = { type: 'doc', content: [{ type: 'paragraph' }] }

/** Plain text from before the editor, one paragraph per line. */
export const textFromPlain = (plain: string): PolicyText => ({
  type: 'doc',
  content: plain.split('\n').map((line) => (line ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' })),
})

export function hasText(value: PolicyText | null | undefined): boolean {
  if (!value) return false
  if (value.type === 'image' || (typeof value.text === 'string' && value.text.trim())) return true
  return Array.isArray(value.content) && value.content.some((child) => hasText(child as PolicyText))
}
