import { describe, expect, it } from 'vitest'
import { readSse } from './sse'

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
}

async function collect(stream: ReadableStream<Uint8Array>): Promise<string[]> {
  const out: string[] = []
  for await (const data of readSse(stream)) out.push(data)
  return out
}

describe('readSse', () => {
  it('yields data payloads split across chunk boundaries', async () => {
    const events = await collect(
      streamOf(['data: {"a":1}\n\ndata: {"b"', ':2}\n\ndata: [DONE]\n\n']),
    )
    expect(events).toEqual(['{"a":1}', '{"b":2}'])
  })

  it('stops at [DONE]', async () => {
    const events = await collect(streamOf(['data: one\n\ndata: [DONE]\n\ndata: never\n\n']))
    expect(events).toEqual(['one'])
  })

  it('ignores comments and non-data lines', async () => {
    const events = await collect(streamOf([': keep-alive\n\nevent: message\ndata: two\n\n']))
    expect(events).toEqual(['two'])
  })

  it('flushes a final line without a trailing newline', async () => {
    const events = await collect(streamOf(['data: last']))
    expect(events).toEqual(['last'])
  })
})
