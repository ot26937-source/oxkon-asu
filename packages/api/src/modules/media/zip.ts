import { createWriteStream } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'

import { open } from 'yauzl'
import type { Entry, ZipFile } from 'yauzl'

export interface ZipEntry {
  /** Путь файла внутри архива, как он там записан. */
  relativePath: string
  /** Путь распакованного файла на диске. */
  filePath: string
  bytes: number
}

/** Бит 11 general purpose flags: имена записаны в UTF-8. */
const UTF8_FLAG = 0x800

const utf8Strict = new TextDecoder('utf-8', { fatal: true })

/**
 * Имена в архиве. Info-ZIP (zip в macOS/Linux) пишет UTF-8, но флаг не ставит,
 * а Проводник Windows и 7-Zip — кириллицу в CP866. Поэтому декодируем по факту,
 * а не по флагу: сначала UTF-8, при неудаче — CP866.
 */
function decodeFileName(raw: Buffer, flags: number): string {
  if ((flags & UTF8_FLAG) !== 0) {
    return raw.toString('utf8')
  }

  try {
    return utf8Strict.decode(raw)
  } catch {
    return new TextDecoder('ibm866').decode(raw)
  }
}

function isSkipped(fileName: string): boolean {
  return (
    fileName.endsWith('/') ||
    fileName.startsWith('__MACOSX/') ||
    fileName.includes('/__MACOSX/') ||
    fileName.split('/').pop() === '.DS_Store'
  )
}

/**
 * Распаковывает архив в destDir потоково, по одной записи.
 * Имена файлов на диске генерируются по порядковому номеру, оригинальный путь возвращается отдельно.
 */
export async function extractZip(zipPath: string, destDir: string): Promise<ZipEntry[]> {
  await mkdir(destDir, { recursive: true })

  const zipFile = await new Promise<ZipFile>((resolve, reject) => {
    open(zipPath, { lazyEntries: true, decodeStrings: false }, (error, opened) =>
      error ? reject(error) : resolve(opened)
    )
  })

  return new Promise<ZipEntry[]>((resolve, reject) => {
    const entries: ZipEntry[] = []

    const fail = (error: Error) => {
      zipFile.close()
      reject(error)
    }

    zipFile.on('entry', (entry: Entry) => {
      // decodeStrings: false — yauzl отдаёт имя буфером и не проверяет его сам.
      const fileName = decodeFileName(entry.fileName as unknown as Buffer, entry.generalPurposeBitFlag)

      if (isSkipped(fileName)) {
        zipFile.readEntry()

        return
      }

      const filePath = join(destDir, String(entries.length))

      new Promise<void>((resolveEntry, rejectEntry) => {
        zipFile.openReadStream(entry, (error, readStream) => {
          if (error) {
            rejectEntry(error)

            return
          }

          pipeline(readStream, createWriteStream(filePath)).then(resolveEntry, rejectEntry)
        })
      })
        .then(() => {
          entries.push({ relativePath: fileName, filePath, bytes: entry.uncompressedSize })
          zipFile.readEntry()
        })
        .catch(fail)
    })

    zipFile.on('end', () => resolve(entries))
    zipFile.on('error', fail)
    zipFile.readEntry()
  })
}
