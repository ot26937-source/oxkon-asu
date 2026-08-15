import sharp from 'sharp'

import {
  FRAME_DHASH_THRESHOLD,
  dHash,
  hammingDistance,
  selectDistinctFrames
} from '../../src/modules/ingest/video-frames'

const WIDTH = 160
const HEIGHT = 120

/** Период волны по горизонтали: половина периода — уже другой сюжет, пара пикселей — дрожание. */
const PERIOD = 80

/**
 * Кадр с волнообразным узором: shift сдвигает картинку, brightness меняет общую яркость.
 * Монотонный градиент для этого не годится — dHash сравнивает соседей по строке, и у
 * сдвинутого градиента все сравнения те же самые.
 */
async function frame(shift = 0, brightness = 0): Promise<Buffer> {
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 3)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      // Амплитуда с запасом до границ байта: иначе прибавка яркости упирается в 255,
      // узор срезается, и тест мерил бы не яркость, а обрезание.
      const wave =
        128 + 80 * Math.sin((2 * Math.PI * (x + shift)) / PERIOD) + 20 * Math.sin((2 * Math.PI * y) / 60) + brightness
      const value = Math.min(255, Math.max(0, wave))
      const offset = (y * WIDTH + x) * 3

      pixels[offset] = value
      pixels[offset + 1] = value
      pixels[offset + 2] = value
    }
  }

  return sharp(pixels, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } })
    .jpeg()
    .toBuffer()
}

describe('Video frame deduplication', () => {
  test('the same frame hashes identically, a shifted one does not', async () => {
    const still = await dHash(await frame())

    expect(hammingDistance(still, await dHash(await frame()))).toBe(0)
    expect(hammingDistance(still, await dHash(await frame(PERIOD / 2)))).toBeGreaterThan(FRAME_DHASH_THRESHOLD)
  })

  test('overall brightness change alone does not count as a new frame', async () => {
    // dHash сравнивает соседние пиксели, а не абсолютную яркость: смена экспозиции
    // при том же сюжете новым кадром быть не должна.
    const distance = hammingDistance(await dHash(await frame()), await dHash(await frame(0, 25)))

    expect(distance).toBeLessThanOrEqual(FRAME_DHASH_THRESHOLD)
  })

  test('close frames collapse and different ones survive', async () => {
    const hashes = await Promise.all(
      [await frame(), await frame(1), await frame(2), await frame(PERIOD / 2), await frame(PERIOD / 2 + 1)].map(dHash)
    )

    // Три почти одинаковых кадра схлопываются в один, смена сюжета оставляет новый.
    expect(selectDistinctFrames(hashes)).toEqual([0, 3])
  })

  test('a slow pan is not thrown away: distance accumulates against the last kept frame', () => {
    // Каждый следующий кадр отличается от соседа на 1 бит — пососедное сравнение
    // выбросило бы всю панораму, сравнение с последним оставленным её сохраняет.
    const hashes = [0n, 1n, 3n, 7n, 15n, 31n, 63n, 127n, 255n, 511n, 1023n]

    expect(selectDistinctFrames(hashes, 3)).toEqual([0, 4, 8])
  })

  test('an empty video yields nothing to keep', () => {
    expect(selectDistinctFrames([])).toEqual([])
  })

  test('hamming distance counts differing bits', () => {
    expect(hammingDistance(0b1011n, 0b1011n)).toBe(0)
    expect(hammingDistance(0b1011n, 0b0010n)).toBe(2)
  })
})
