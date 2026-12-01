import { expect, test } from 'vitest'
import { value } from '../src/graph/index.js'

test('imports the shared module graph', () => {
  expect(value).toBe(200)
})

test.runIf(__VARIANT__ !== 'none')('MSW is mocking', async () => {
  const response = await fetch('/api/hello')
  expect(await response.json()).toEqual({ hello: 'msw' })
})
