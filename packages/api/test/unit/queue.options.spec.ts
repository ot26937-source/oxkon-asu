import { buildJobId } from '../../src/modules/ingest/ingest.constants'
import { JOB_ATTEMPTS, backoffWithJitter, jobOptions } from '../../src/modules/ingest/queue.options'

const assetId = '0195f995-1e26-7ab8-b4d5-7f50df4af001'

describe('Queue options', () => {
  test('jobId pins the asset, the stage and both versions', () => {
    expect(buildJobId(assetId, 'classify', '1.0.0')).toBe(`${assetId}|classify|1.0.0|1.0.0`)
    expect(jobOptions(assetId, 'preprocess').jobId).toBe(`${assetId}|preprocess|1.0.0|none`)
    expect(jobOptions(assetId, 'extract').jobId).toBe(jobOptions(assetId, 'extract').jobId)
    expect(jobOptions(assetId, 'extract').jobId).not.toBe(jobOptions(assetId, 'classify').jobId)
  })

  test('retries three times with a custom backoff', () => {
    expect(jobOptions(assetId, 'classify')).toMatchObject({ attempts: JOB_ATTEMPTS, backoff: { type: 'custom' } })
    expect(JOB_ATTEMPTS).toBe(3)
  })

  test('backoff grows exponentially and stays within the jitter window', () => {
    for (const [attempt, min, max] of [
      [1, 1000, 2000],
      [2, 2000, 4000],
      [3, 4000, 8000]
    ]) {
      const delays = Array.from({ length: 50 }, () => backoffWithJitter(attempt))

      expect(Math.min(...delays)).toBeGreaterThanOrEqual(min)
      expect(Math.max(...delays)).toBeLessThanOrEqual(max)
      expect(new Set(delays).size).toBeGreaterThan(1)
    }
  })
})
