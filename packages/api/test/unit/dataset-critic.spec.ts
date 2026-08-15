import { NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import { FindOperator } from 'typeorm'

import { PromptRegistry } from '../../src/common/llm/prompt.registry'
import type { ObjectDatasetEntity } from '../../src/modules/dataset/entities/object-dataset.entity'
import { CRITIC_SOURCE, CriticService } from '../../src/modules/ingest/critic.service'
import type { ExtractionResultEntity } from '../../src/modules/ingest/entities/extraction-result.entity'

const buildingId = '0195f995-1e26-7ab8-b4d5-7f50df4af201'

const findings = [
  {
    path: 'constructions[0].category',
    issue: 'Категория «работоспособное» противоречит описанным дефектам несущей стены.',
    severity: 'error',
    suggestion: 'Пересмотреть категорию с учётом раскрытия трещин.'
  },
  {
    path: 'object.address',
    issue: 'Адрес объекта и адрес собственника расходятся в номере дома.',
    severity: 'warn',
    suggestion: 'Сверить со страницей паспорта.'
  },
  {
    path: 'overall.conclusion',
    issue: 'Общий вывод не сформулирован.',
    severity: 'error',
    suggestion: 'Заполнить вывод раздела 7.'
  }
]

function dataset(): ObjectDatasetEntity {
  return {
    id: 'ds-1',
    buildingId,
    version: 3,
    status: 'draft',
    data: { object: { address: 'г. Лисичанск, ул. Героев Сталинграда, д. 10' } },
    provenance: {
      'object.address': { method: 'llm', assetId: 'a1', extractionId: 'e-passport', confidence: 0.95 },
      'constructions[0].key': { method: 'llm', assetId: 'a2', extractionId: 'e-defect' },
      'constructions[0].defects[0]': { method: 'llm', assetId: 'a2', extractionId: 'e-defect' },
      // Ручное значение адресата не даёт: правку человека критик не оспаривает записью.
      'overall.conclusion': { method: 'manual', reviewedBy: 'u1' }
    }
  } as unknown as ObjectDatasetEntity
}

function extractionRows(): ExtractionResultEntity[] {
  return [
    {
      id: 'e-passport',
      assetId: 'a1',
      buildingId,
      type: 'passport_extraction',
      // Замечание стадии паспорта: критик его не трогает.
      findings: [{ path: 'object.address', issue: 'Другой адрес на странице', severity: 'error' }]
    },
    {
      id: 'e-defect',
      assetId: 'a2',
      buildingId,
      type: 'defect_extraction',
      findings: [{ path: 'constructions[0].category', issue: 'Замечание прошлого прогона', severity: 'info', source: CRITIC_SOURCE }]
    }
  ] as unknown as ExtractionResultEntity[]
}

function serviceOf(rows: ExtractionResultEntity[], datasets: ObjectDatasetEntity[], ...contents: string[]) {
  const chat = jest.fn(async () => ({
    content: contents.length > 1 ? (contents.shift() as string) : contents[0],
    logS3Key: 'llm-logs/2026-08-14/critic/log.json'
  }))

  const extractions = {
    find: jest.fn(async ({ where }: { where: { id: FindOperator<string[]> } }) =>
      rows.filter(row => where.id.value.includes(row.id))
    ),
    save: jest.fn(async (saved: ExtractionResultEntity[]) => saved)
  }

  const service = new CriticService(
    {
      findOne: jest.fn(async ({ where }: { where: { version?: number } }) =>
        datasets.find(item => where.version === undefined || item.version === where.version) ?? null
      )
    } as never,
    extractions as never,
    { chat } as never,
    new PromptRegistry()
  )

  return { service, chat, extractions }
}

describe('Dataset critic', () => {
  test('returns findings and attaches them to the extractions the values came from', async () => {
    const rows = extractionRows()
    const { service, chat, extractions } = serviceOf(rows, [dataset()], JSON.stringify({ findings }))

    const report = await service.run(buildingId)

    expect(report).toMatchObject({ version: 3, promptVersion: '1.0.0', attached: 2 })
    expect(report.findings).toEqual(findings)

    const [messages] = chat.mock.calls[0] as unknown as [Array<{ role: string; content: string }>]

    expect(messages[0].content).toContain('dataset-critic 1.0.0')
    expect(messages[1].content).toContain('г. Лисичанск, ул. Героев Сталинграда, д. 10')

    // Замечание к constructions[0].category доезжает до извлечения дефектов той же конструкции.
    expect(rows[1].findings).toEqual([{ ...findings[0], source: CRITIC_SOURCE }])

    // Замечание стадии паспорта осталось, к нему добавилось замечание критика.
    expect(rows[0].findings).toEqual([
      { path: 'object.address', issue: 'Другой адрес на странице', severity: 'error' },
      { ...findings[1], source: CRITIC_SOURCE }
    ])

    // Замечание к ручному значению адресата не нашло — оно только в отчёте.
    expect(JSON.stringify(rows)).not.toContain('Общий вывод не сформулирован')
    expect(extractions.save).toHaveBeenCalledTimes(1)
  })

  test('checks the requested version and reports an unknown one', async () => {
    const { service } = serviceOf(extractionRows(), [dataset()], JSON.stringify({ findings: [] }))

    const report = await service.run(buildingId, 3)

    expect(report).toEqual({ version: 3, promptVersion: '1.0.0', findings: [], attached: 0 })

    const empty = serviceOf([], [], JSON.stringify({ findings: [] }))

    await expect(empty.service.run(buildingId)).rejects.toBeInstanceOf(NotFoundException)
  })

  test('an answer that is not a findings report is retried once and then refused', async () => {
    const broken = JSON.stringify({ findings: [{ path: 'object.address', issue: 'нет severity' }] })
    const { service, chat } = serviceOf(extractionRows(), [dataset()], broken, broken)

    await expect(service.run(buildingId)).rejects.toBeInstanceOf(ServiceUnavailableException)
    expect(chat).toHaveBeenCalledTimes(2)
  })
})
