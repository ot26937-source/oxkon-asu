import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { Injectable } from '@nestjs/common'

export interface Prompt {
  name: string
  version: string
  /** Текст системного промпта — целиком содержимое prompts/{name}/{version}.md */
  text: string
}

/** Промпты лежат в корне репозитория; ищем каталог вверх от текущего файла (src и dist на разной глубине). */
function resolvePromptsRoot(): string {
  let dir = __dirname

  for (let depth = 0; depth < 8; depth += 1) {
    const candidate = join(dir, 'prompts')

    if (existsSync(candidate)) {
      return candidate
    }

    const parent = dirname(dir)

    if (parent === dir) {
      break
    }

    dir = parent
  }

  throw new Error(`Prompts directory not found upwards from ${__dirname}`)
}

@Injectable()
export class PromptRegistry {
  private readonly cache = new Map<string, Prompt>()

  load(name: string, version: string): Prompt {
    const key = `${name}@${version}`
    const cached = this.cache.get(key)

    if (cached) {
      return cached
    }

    const filePath = join(resolvePromptsRoot(), name, `${version}.md`)

    if (!existsSync(filePath)) {
      throw new Error(`Prompt ${key} not found at ${filePath}`)
    }

    const prompt: Prompt = { name, version, text: readFileSync(filePath, 'utf8') }

    this.cache.set(key, prompt)

    return prompt
  }
}
