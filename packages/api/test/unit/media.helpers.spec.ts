import {
  detectKind,
  previewKey,
  rawKey,
  splitRelativePath,
  workKey, decodeMultipartName } from '../../src/modules/media/media.helpers'

const buildingId = '0195f995-1e26-7ab8-b4d5-7f50df4af001'
const sha256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

describe('media key layout', () => {
  test('raw key keeps the original extension in lower case', () => {
    expect(rawKey(buildingId, sha256, 'IMG_0042.JPG')).toBe(`raw/${buildingId}/${sha256}.jpg`)
    expect(rawKey(buildingId, sha256, 'noext')).toBe(`raw/${buildingId}/${sha256}`)
  })

  test('preview and work keys are fixed-format derivatives', () => {
    expect(previewKey(buildingId, sha256)).toBe(`preview/${buildingId}/${sha256}.webp`)
    expect(workKey(buildingId, sha256)).toBe(`work/${buildingId}/${sha256}.jpg`)
  })
})

describe('splitRelativePath', () => {
  test('splits a nested path into folder hint and file name', () => {
    expect(splitRelativePath('Объект/Фото/Фасад/IMG_1.jpg')).toEqual({
      folderPath: 'Объект/Фото/Фасад',
      originalName: 'IMG_1.jpg'
    })
  })

  test('returns null folder for a bare file name', () => {
    expect(splitRelativePath('IMG_1.jpg')).toEqual({ folderPath: null, originalName: 'IMG_1.jpg' })
  })

  test('normalizes windows separators and drops traversal segments', () => {
    expect(splitRelativePath('..\\Фото\\.\\IMG_1.jpg')).toEqual({ folderPath: 'Фото', originalName: 'IMG_1.jpg' })
  })
})

describe('detectKind', () => {
  test('detects kind by mime', () => {
    expect(detectKind('image/jpeg', 'a.bin')).toBe('photo')
    expect(detectKind('video/mp4', 'a.bin')).toBe('video')
    expect(detectKind('application/pdf', 'a.bin')).toBe('document')
  })

  test('falls back to the extension when mime is generic', () => {
    expect(detectKind('application/octet-stream', 'a.HEIC')).toBe('photo')
    expect(detectKind('application/octet-stream', 'a.mov')).toBe('video')
    expect(detectKind('application/octet-stream', 'a.docx')).toBe('document')
    expect(detectKind('application/octet-stream', 'a.bin')).toBe('unknown')
  })
})

describe('decodeMultipartName', () => {
  test('recovers cyrillic names mangled by busboy latin1 decoding', () => {
    const mangled = Buffer.from('Фасад дома трещина.jpg', 'utf8').toString('latin1')

    expect(decodeMultipartName(mangled)).toBe('Фасад дома трещина.jpg')
  })

  test('leaves ascii and non-utf8 names as they are', () => {
    expect(decodeMultipartName('IMG_0001.JPG')).toBe('IMG_0001.JPG')
    expect(decodeMultipartName('Ôàñàä.jpg')).toBe('Ôàñàä.jpg')
  })

  test('does not touch a name that already arrived correct', () => {
    expect(decodeMultipartName('Объект 17/Фото/Фасад.jpg')).toBe('Объект 17/Фото/Фасад.jpg')
  })
})
