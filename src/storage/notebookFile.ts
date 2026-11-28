import type { ImageBlock, Notebook, NoteBlock, TreeNode } from '../domain/model'
import { isValidNotebook } from './indexedDb'

const FILE_FORMAT = 'gm-notebook'
const FILE_VERSION = 2
const MAX_IMAGE_BYTES = 20 * 1024 * 1024

type SerializedImageBlock = Omit<ImageBlock, 'blob'> & {
  blob: { type: string; data: string }
}

type SerializedTreeNode = Omit<TreeNode, 'note' | 'children'> & {
  note: Omit<TreeNode['note'], 'blocks'> & { blocks: (NoteBlock | SerializedImageBlock)[] }
  children: SerializedTreeNode[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Nie udalo sie odczytac obrazu.'))
        return
      }
      resolve(reader.result.slice(reader.result.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error ?? new Error('Nie udalo sie odczytac obrazu.'))
    reader.readAsDataURL(blob)
  })
}

async function serializeBlock(block: NoteBlock): Promise<NoteBlock | SerializedImageBlock> {
  if (block.type === 'text') return block
  return {
    ...block,
    blob: { type: block.blob.type, data: await blobToBase64(block.blob) },
  }
}

async function serializeNode(node: TreeNode): Promise<SerializedTreeNode> {
  const blocks = await Promise.all(node.note.blocks.map(serializeBlock))
  const children = await Promise.all(node.children.map(serializeNode))
  return { ...node, note: { ...node.note, blocks }, children }
}

function decodeBase64(value: string): ArrayBuffer {
  if (value.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error('Plik zawiera nieprawidlowe lub zbyt duze dane obrazu.')
  }
  const binary = atob(value)
  if (binary.length > MAX_IMAGE_BYTES) throw new Error('Obraz w pliku przekracza limit 20 MB.')
  const buffer = new ArrayBuffer(binary.length)
  const bytes = new Uint8Array(buffer)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return buffer
}

function deserializeImages(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(deserializeImages)
  if (!isRecord(value)) return value
  const result = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, deserializeImages(item)]))
  if (result.type === 'image' && isRecord(result.blob)) {
    const blobData = result.blob
    if (typeof blobData.type !== 'string' || !blobData.type.startsWith('image/') || typeof blobData.data !== 'string') {
      throw new Error('Plik zawiera nieprawidlowy obraz.')
    }
    result.blob = new Blob([decodeBase64(blobData.data)], { type: blobData.type })
  }
  return result
}

export async function exportNotebookFile(notebook: Notebook): Promise<string> {
  if (!isValidNotebook(notebook)) throw new Error('Dane notesu sa nieprawidlowe.')
  const serialized = await serializeNode(notebook.root)
  return JSON.stringify({
    format: FILE_FORMAT,
    version: FILE_VERSION,
    notebook: { id: notebook.id, root: serialized, counters: notebook.counters ?? [] },
  }, null, 2)
}

export function importNotebookFile(contents: string): Notebook {
  let value: unknown
  try {
    value = JSON.parse(contents)
  } catch {
    throw new Error('Wybrany plik nie zawiera poprawnego JSON.')
  }
  if (!isRecord(value) || value.format !== FILE_FORMAT || (value.version !== 1 && value.version !== FILE_VERSION)) {
    throw new Error('Nieobslugiwany format pliku notesu.')
  }
  const notebook = deserializeImages(value.notebook)
  if (!isValidNotebook(notebook)) throw new Error('Plik zawiera nieprawidlowe dane notesu.')
  return { ...notebook, counters: notebook.counters ?? [] }
}
