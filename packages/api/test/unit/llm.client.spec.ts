import { LlmClient, LlmJsonError } from '../../src/common/llm/llm.client'
import type { LlmCallMeta } from '../../src/common/llm/llm.client'

const config = { baseUrl: 'http://llm.local/v1', apiKey: 'secret-key', model: 'test-model', timeoutMs: 5000 }

const meta: LlmCallMeta = {
  promptName: 'media-classifier',
  promptVersion: '1.0.0',
  stage: 'classify',
  assetId: '0195f995-1e26-7ab8-b4d5-7f50df4af001'
}

const IMAGE_BASE64 = 'QkFTRTY0LUlNQUdF'

function jsonResponse(content: string) {
  return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) }
}

function createClient() {
  const storage = { put: jest.fn(async () => undefined) }

  return { storage, client: new LlmClient(config as never, storage as never) }
}

describe('LlmClient', () => {
  let fetchMock: jest.Mock

  beforeEach(() => {
    fetchMock = jest.fn()
    global.fetch = fetchMock as unknown as typeof fetch
  })

  test('builds a multimodal OpenAI-compatible request and returns parsed JSON', async () => {
    const { client } = createClient()

    fetchMock.mockResolvedValue(jsonResponse('{"type":"defect_photo"}'))

    const result = await client.completeVision({
      system: 'system prompt',
      user: 'user prompt',
      images: [{ base64: IMAGE_BASE64, mime: 'image/jpeg' }],
      meta
    })

    expect(result.data).toEqual({ type: 'defect_photo' })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const [url, init] = fetchMock.mock.calls[0]
    const body = JSON.parse(init.body)

    expect(url).toBe('http://llm.local/v1/chat/completions')
    expect(init.headers.authorization).toBe('Bearer secret-key')
    expect(body.model).toBe('test-model')
    expect(body.temperature).toBe(0)
    expect(body.response_format).toEqual({ type: 'json_object' })
    expect(body.messages[0]).toEqual({ role: 'system', content: 'system prompt' })
    expect(body.messages[1]).toEqual({
      role: 'user',
      content: [
        { type: 'text', text: 'user prompt' },
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${IMAGE_BASE64}` } }
      ]
    })
  })

  test('stores request and response under llm-logs/ with the prompt version, without image bytes', async () => {
    const { client, storage } = createClient()

    fetchMock.mockResolvedValue(jsonResponse('{"type":"general_view"}'))

    const result = await client.completeVision({
      system: 'system prompt',
      user: 'user prompt',
      images: [{ base64: IMAGE_BASE64, mime: 'image/jpeg' }],
      meta
    })

    expect(storage.put).toHaveBeenCalledTimes(1)

    const [key, payload, contentType] = (storage.put as jest.Mock).mock.calls[0]

    expect(key).toMatch(/^llm-logs\/\d{4}-\d{2}-\d{2}\/classify\/.+\.json$/)
    expect(key).toBe(result.logS3Key)
    expect(contentType).toBe('application/json')

    const logged = JSON.parse((payload as Buffer).toString('utf8'))

    expect(logged.meta).toEqual(meta)
    expect(logged.model).toBe('test-model')
    expect(logged.error).toBeNull()
    expect(logged.response.choices[0].message.content).toBe('{"type":"general_view"}')
    expect(JSON.stringify(logged.request)).not.toContain(IMAGE_BASE64)
  })

  test('sends a plain text message when there are no images', async () => {
    const { client } = createClient()

    fetchMock.mockResolvedValue(jsonResponse('{"ok":true}'))

    await client.completeText({ system: 'system prompt', user: 'user prompt', meta })

    const body = JSON.parse(fetchMock.mock.calls[0][1].body)

    expect(body.messages).toEqual([
      { role: 'system', content: 'system prompt' },
      { role: 'user', content: 'user prompt' }
    ])
  })

  test('retries network failures and gives up after three attempts', async () => {
    const { client, storage } = createClient()

    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'))

    await expect(client.chat([{ role: 'user', content: 'ping' }], meta)).rejects.toThrow('ECONNREFUSED')

    expect(fetchMock).toHaveBeenCalledTimes(3)

    const logged = JSON.parse(((storage.put as jest.Mock).mock.calls[0][1] as Buffer).toString('utf8'))

    expect(logged.error).toBe('ECONNREFUSED')
  }, 15000)

  test('does not retry a 4xx rejection', async () => {
    const { client } = createClient()

    fetchMock.mockResolvedValue({ ok: false, status: 400, text: async () => 'bad request' })

    await expect(client.chat([{ role: 'user', content: 'ping' }], meta)).rejects.toThrow('LLM request rejected 400')

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  test('unwraps a markdown-fenced answer', async () => {
    const { client } = createClient()

    // Живая Qwen отдаёт JSON в блоке ```json даже при response_format: json_object.
    fetchMock.mockResolvedValue(jsonResponse('```json\n{"type": "defect_photo", "quality": "ok"}\n```'))

    const result = await client.completeText({ system: 'system prompt', user: 'user prompt', meta })

    expect(result.data).toEqual({ type: 'defect_photo', quality: 'ok' })
  })

  test('reports a non-JSON answer as LlmJsonError', async () => {
    const { client } = createClient()

    fetchMock.mockResolvedValue(jsonResponse('вот ответ: {'))

    await expect(client.completeText({ system: 'system prompt', user: 'user prompt', meta })).rejects.toBeInstanceOf(
      LlmJsonError
    )
  })
})
