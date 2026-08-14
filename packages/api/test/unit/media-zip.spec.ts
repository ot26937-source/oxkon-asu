import { createWriteStream, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32 } from 'node:zlib'

import { ZipFile } from 'yazl'

import { splitRelativePath } from '../../src/modules/media/media.helpers'
import { extractZip } from '../../src/modules/media/zip'

async function writeZip(zipPath: string, entries: Array<[string, string]>) {
  const zipFile = new ZipFile()

  for (const [name, content] of entries) {
    zipFile.addBuffer(Buffer.from(content, 'utf8'), name)
  }

  await new Promise<void>((resolve, reject) => {
    const output = createWriteStream(zipPath)

    zipFile.outputStream.pipe(output).on('close', resolve).on('error', reject)
    zipFile.end()
  })
}

function encodeCp866(text: string): Buffer {
  const decoder = new TextDecoder('ibm866')
  const table = new Map<string, number>()

  for (let byte = 0; byte < 256; byte++) {
    table.set(decoder.decode(Uint8Array.of(byte)), byte)
  }

  return Buffer.from([...text].map(char => table.get(char) ?? 0x3f))
}

/**
 * Архив без сжатия со снятым UTF-8-флагом: так пишут Info-ZIP (zip в macOS/Linux,
 * сырой UTF-8) и Проводник Windows (CP866). yazl такой архив собрать не умеет —
 * он всегда ставит флаг, поэтому запись собирается вручную.
 */
function writeLegacyZip(zipPath: string, entries: Array<[Buffer, string]>) {
  const locals: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0

  for (const [nameBytes, content] of entries) {
    const data = Buffer.from(content, 'utf8')
    const sum = crc32(data)

    const local = Buffer.alloc(30)

    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt32LE(sum, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBytes.length, 26)

    const entry = Buffer.concat([local, nameBytes, data])

    const header = Buffer.alloc(46)

    header.writeUInt32LE(0x02014b50, 0)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(20, 6)
    header.writeUInt32LE(sum, 16)
    header.writeUInt32LE(data.length, 20)
    header.writeUInt32LE(data.length, 24)
    header.writeUInt16LE(nameBytes.length, 28)
    header.writeUInt32LE(offset, 42)

    locals.push(entry)
    central.push(Buffer.concat([header, nameBytes]))
    offset += entry.length
  }

  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)

  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)

  writeFileSync(zipPath, Buffer.concat([...locals, directory, end]))
}

describe('extractZip', () => {
  let workDir: string

  beforeEach(async () => {
    workDir = await mkdtemp(join(tmpdir(), 'media-zip-test-'))
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  test('extracts nested entries with relative paths and skips archive junk', async () => {
    const zipPath = join(workDir, 'folder.zip')

    await writeZip(zipPath, [
      ['Объект/Фото/Фасад/IMG_1.jpg', 'first'],
      ['Объект/Фото/Кровля/IMG_2.jpg', 'second'],
      ['Объект/описание.txt', 'third'],
      ['__MACOSX/Объект/._IMG_1.jpg', 'junk'],
      ['Объект/Фото/.DS_Store', 'junk']
    ])

    const entries = await extractZip(zipPath, join(workDir, 'out'))

    expect(entries.map(entry => entry.relativePath)).toEqual([
      'Объект/Фото/Фасад/IMG_1.jpg',
      'Объект/Фото/Кровля/IMG_2.jpg',
      'Объект/описание.txt'
    ])

    expect(entries.map(entry => splitRelativePath(entry.relativePath))).toEqual([
      { folderPath: 'Объект/Фото/Фасад', originalName: 'IMG_1.jpg' },
      { folderPath: 'Объект/Фото/Кровля', originalName: 'IMG_2.jpg' },
      { folderPath: 'Объект', originalName: 'описание.txt' }
    ])

    expect(readFileSync(entries[0].filePath, 'utf8')).toBe('first')
    expect(readFileSync(entries[2].filePath, 'utf8')).toBe('third')
    expect(entries[0].bytes).toBe(5)
  })

  test('decodes cyrillic names in archives without the utf-8 flag', async () => {
    const zipPath = join(workDir, 'legacy.zip')

    writeLegacyZip(zipPath, [
      [Buffer.from('Объект 17/Паспорт/скан.jpg', 'utf8'), 'info-zip'],
      [encodeCp866('Объект 17/Фото/фасад.jpg'), 'windows']
    ])

    const entries = await extractZip(zipPath, join(workDir, 'out'))

    expect(entries.map(entry => entry.relativePath)).toEqual([
      'Объект 17/Паспорт/скан.jpg',
      'Объект 17/Фото/фасад.jpg'
    ])

    expect(entries.map(entry => splitRelativePath(entry.relativePath))).toEqual([
      { folderPath: 'Объект 17/Паспорт', originalName: 'скан.jpg' },
      { folderPath: 'Объект 17/Фото', originalName: 'фасад.jpg' }
    ])
  })
})
