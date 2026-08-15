import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { extname } from 'node:path'
import { pipeline } from 'node:stream/promises'

import type { MediaKind } from './entities/media-asset.entity'

const MIME_BY_EXTENSION: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.m4v': 'video/x-m4v',
  '.avi': 'video/x-msvideo',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.mts': 'video/mp2t',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.rtf': 'application/rtf',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.zip': 'application/zip'
}

const DOCUMENT_MIME_PREFIXES = ['application/pdf', 'application/msword', 'application/rtf', 'application/vnd.', 'text/']

const utf8Strict = new TextDecoder('utf-8', { fatal: true })

/**
 * busboy разбирает имена в multipart как latin1, поэтому «Фасад.jpg» приезжает мусором.
 * Возвращаем исходные байты и читаем их как UTF-8. Строка из побайтового разбора состоит
 * только из кодовых точек до 0xFF — если есть символы выше, имя уже корректное и его
 * нельзя трогать: повторный разбор превратил бы кириллицу в мусор.
 */
export function decodeMultipartName(value: string): string {
  if ([...value].some(char => char.codePointAt(0)! > 0xff)) {
    return value
  }

  try {
    return utf8Strict.decode(Buffer.from(value, 'latin1'))
  } catch {
    return value
  }
}

export function rawKey(buildingId: string, sha256: string, originalName: string): string {
  return `raw/${buildingId}/${sha256}${extname(originalName).toLowerCase()}`
}

export function previewKey(buildingId: string, sha256: string): string {
  return `preview/${buildingId}/${sha256}.webp`
}

export function workKey(buildingId: string, sha256: string): string {
  return `work/${buildingId}/${sha256}.jpg`
}

/** Разбирает относительный путь файла на папку-подсказку и имя файла. */
export function splitRelativePath(relativePath: string): { folderPath: string | null; originalName: string } {
  const segments = relativePath
    .replace(/\\/g, '/')
    .split('/')
    .filter(segment => segment !== '' && segment !== '.' && segment !== '..')

  const originalName = segments.pop() ?? relativePath
  const folderPath = segments.join('/')

  return { folderPath: folderPath === '' ? null : folderPath, originalName }
}

export function mimeFromFileName(fileName: string): string {
  return MIME_BY_EXTENSION[extname(fileName).toLowerCase()] ?? 'application/octet-stream'
}

export function isImage(mime: string, fileName: string): boolean {
  return mime.startsWith('image/') || mimeFromFileName(fileName).startsWith('image/')
}

export function isZip(mime: string, fileName: string): boolean {
  return (
    mime === 'application/zip' || mime === 'application/x-zip-compressed' || extname(fileName).toLowerCase() === '.zip'
  )
}

export function detectKind(mime: string, fileName: string): MediaKind {
  const candidates = [mime, mimeFromFileName(fileName)]

  if (candidates.some(candidate => candidate.startsWith('image/'))) {
    return 'photo'
  }

  if (candidates.some(candidate => candidate.startsWith('video/'))) {
    return 'video'
  }

  if (candidates.some(candidate => DOCUMENT_MIME_PREFIXES.some(prefix => candidate.startsWith(prefix)))) {
    return 'document'
  }

  return 'unknown'
}

export async function hashFile(filePath: string): Promise<string> {
  const hash = createHash('sha256')

  await pipeline(createReadStream(filePath), hash)

  return hash.digest('hex')
}
