import { spawn } from 'node:child_process'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'

import sharp from 'sharp'

/** Шаг нарезки: 1 кадр в 2 секунды — обход помещения этим темпом покрывается без пропусков. */
export const FRAME_INTERVAL_SEC = 2

/**
 * Порог различия соседних кадров по dHash (расстояние Хэмминга, 0..64).
 * Измерено на видео, собранном из настоящих фотографий обследования (10 сюжетов, дрожание
 * камеры и зерно, 41 с → 21 кадр): удержание одного сюжета даёт расстояние 2–6, смена
 * сюжета — 17–37. Между этими группами широкий разрыв, пороги 6, 8 и 10 дают один и тот же
 * результат (11 кадров из 21), поэтому взята середина разрыва.
 */
export const FRAME_DHASH_THRESHOLD = 8

/** Ширина на пиксель больше высоты: dHash сравнивает соседей по строке, столбцов нужно 9. */
const DHASH_WIDTH = 9
const DHASH_HEIGHT = 8

/**
 * ffmpeg берётся из PATH (или FFMPEG_PATH). Пакет ffmpeg-static не годится: pnpm в этом
 * репозитории не выполняет install-скрипты (ffmpeg-static попадает в "Ignored build scripts"),
 * поэтому бинарь просто не скачивается, а разрешить сборку можно только в корневом
 * package.json. В образе API ffmpeg ставится пакетом дистрибутива.
 */
export function ffmpegPath(): string {
  return process.env.FFMPEG_PATH ?? 'ffmpeg'
}

export class FfmpegMissingError extends Error {
  constructor(binary: string) {
    super(
      `ffmpeg not found (${binary}): install it in the image (apt-get install -y ffmpeg / brew install ffmpeg) or set FFMPEG_PATH`
    )
  }
}

export interface VideoFrame {
  filePath: string
  timecodeMs: number
}

/**
 * Нарезка видео в jpeg с шагом FRAME_INTERVAL_SEC. Кадры пишутся на диск, а не в память:
 * часовое видео иначе не разобрать. Таймкод считается по номеру кадра — фильтр fps
 * выдаёт их равномерно от начала записи.
 */
export async function extractFrames(videoPath: string, outputDir: string): Promise<VideoFrame[]> {
  await runFfmpeg([
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    videoPath,
    '-vf',
    `fps=1/${FRAME_INTERVAL_SEC}`,
    '-q:v',
    '3',
    join(outputDir, 'frame-%05d.jpg')
  ])

  const files = (await readdir(outputDir)).filter(name => name.endsWith('.jpg')).sort()

  return files.map((name, index) => ({
    filePath: join(outputDir, name),
    timecodeMs: index * FRAME_INTERVAL_SEC * 1000
  }))
}

function runFfmpeg(args: string[]): Promise<void> {
  const binary = ffmpegPath()

  return new Promise((resolve, reject) => {
    const child = spawn(binary, args)
    let stderr = ''

    child.stderr.on('data', chunk => {
      stderr += String(chunk)
    })

    child.on('error', error => {
      reject((error as NodeJS.ErrnoException).code === 'ENOENT' ? new FfmpegMissingError(binary) : error)
    })

    child.on('close', code => {
      if (code === 0) {
        resolve()
      } else {
        reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(0, 500)}`))
      }
    })
  })
}

/**
 * Перцептивный хэш кадра: 9x8 в градациях серого, бит на каждую пару соседей по строке.
 * Отдельной библиотеки не нужно — sharp уже в зависимостях ради превью.
 */
export async function dHash(image: Buffer | string): Promise<bigint> {
  const pixels = await sharp(image)
    .greyscale()
    .resize({ width: DHASH_WIDTH, height: DHASH_HEIGHT, fit: 'fill' })
    .raw()
    .toBuffer()

  let hash = 0n

  for (let row = 0; row < DHASH_HEIGHT; row += 1) {
    for (let column = 0; column < DHASH_WIDTH - 1; column += 1) {
      const offset = row * DHASH_WIDTH + column
      const bit = pixels[offset] > pixels[offset + 1] ? 1n : 0n

      hash = (hash << 1n) | bit
    }
  }

  return hash
}

export function hammingDistance(left: bigint, right: bigint): number {
  let diff = left ^ right
  let distance = 0

  while (diff > 0n) {
    distance += Number(diff & 1n)
    diff >>= 1n
  }

  return distance
}

/**
 * Индексы кадров, которые стоит оставить. Сравнение идёт с последним оставленным кадром,
 * а не с непосредственно предыдущим: при медленной панораме каждый следующий кадр почти
 * не отличается от соседа, и пососедное сравнение выбросило бы всю панораму целиком.
 */
export function selectDistinctFrames(hashes: bigint[], threshold = FRAME_DHASH_THRESHOLD): number[] {
  const kept: number[] = []
  let reference: bigint | null = null

  hashes.forEach((hash, index) => {
    if (reference === null || hammingDistance(reference, hash) > threshold) {
      kept.push(index)
      reference = hash
    }
  })

  return kept
}
