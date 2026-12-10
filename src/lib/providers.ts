// Provider layer. SubQ Savant is the primary/default target; every other
// provider is reached through the same OpenAI-compatible Chat Completions shape.

import { readSse } from './sse'

export interface ProviderPreset {
  id: string
  label: string
  baseUrl: string
  model: string
  requiresKey: boolean
  note?: string
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'subq',
    label: 'SubQ Savant (primary)',
    baseUrl: 'https://api.subq.ai/v1',
    model: 'subq-savant-1.4',
    requiresKey: true,
    note: 'The whole-corpus default. Up to 4M tokens of context.',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: '',
    requiresKey: true,
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    model: '',
    requiresKey: true,
    note: 'Uses the OpenAI-compatible endpoint.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: '',
    requiresKey: true,
    note: 'Uses the OpenAI-compatible endpoint.',
  },
  {
    id: 'ollama',
    label: 'Ollama (local)',
    baseUrl: 'http://localhost:11434/v1',
    model: '',
    requiresKey: false,
  },
  {
    id: 'custom',
    label: 'Custom (OpenAI-compatible)',
    baseUrl: '',
    model: '',
    requiresKey: false,
  },
]

export const DEFAULT_PROXY_URL = 'https://berean-proxy.dexiadigi.workers.dev'

export interface ProviderConfig {
  presetId: string
  label: string
  baseUrl: string
  model: string
  apiKey: string
  proxyUrl?: string
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

const STORAGE_KEY = 'berean.provider'

export function loadProvider(): ProviderConfig | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as ProviderConfig) : null
  } catch {
    return null
  }
}

export function saveProvider(config: ProviderConfig | null): void {
  if (config) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(config))
  else sessionStorage.removeItem(STORAGE_KEY)
}

interface ChatCompletionResponse {
  choices?: { message?: { content?: string } }[]
}

function normalizeNetworkError(err: unknown): Error {
  if (err instanceof TypeError) {
    return new Error(
      'The browser could not reach the provider - usually a CORS block. Run `node scripts/proxy.mjs` from the repo and set the Proxy URL in Connect model. ' +
        err.message,
    )
  }
  return err instanceof Error ? err : new Error(String(err))
}

export async function chatComplete(opts: {
  config: ProviderConfig
  messages: ChatMessage[]
  jsonSchema?: Record<string, unknown>
  signal?: AbortSignal
  onToken?: (delta: string) => void
}): Promise<string> {
  const { config, messages, jsonSchema, signal, onToken } = opts
  // A proxy (see scripts/proxy.mjs) forwards to the provider from a server,
  // which avoids browser CORS restrictions.
  const base = (config.proxyUrl?.trim() || config.baseUrl).replace(/\/+$/, '')

  async function send(responseFormat?: unknown): Promise<ChatCompletionResponse> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`

    const body: Record<string, unknown> = { model: config.model, messages }
    if (onToken) body.stream = true
    if (responseFormat) body.response_format = responseFormat

    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    })

    if (!res.ok) {
      const text = await res.text().catch(() => '')
      throw new Error(`${res.status} ${res.statusText}${text ? ` - ${text.slice(0, 400)}` : ''}`)
    }

    if (onToken && res.headers.get('content-type')?.includes('text/event-stream') && res.body) {
      let full = ''
      for await (const payload of readSse(res.body)) {
        try {
          const chunk = JSON.parse(payload) as { choices?: { delta?: { content?: string } }[] }
          const delta = chunk.choices?.[0]?.delta?.content
          if (delta) {
            full += delta
            onToken(delta)
          }
        } catch {
          // keep-alive or non-JSON event
        }
      }
      return { choices: [{ message: { content: full } }] }
    }

    return (await res.json()) as ChatCompletionResponse
  }

  let data: ChatCompletionResponse
  try {
    data = await send(
      jsonSchema
        ? { type: 'json_schema', json_schema: { name: 'berean_pass', schema: jsonSchema, strict: false } }
        : undefined,
    )
  } catch (err) {
    // Only fall back when the provider rejects the response_format itself; an
    // auth or network error must surface, not be retried three times.
    if (!jsonSchema) throw normalizeNetworkError(err)
    const message = err instanceof Error ? err.message : String(err)
    if (!/response_format|json_schema|json_object|unsupported|not supported/i.test(message)) {
      throw normalizeNetworkError(err)
    }
    try {
      data = await send({ type: 'json_object' })
    } catch {
      try {
        data = await send()
      } catch (fallbackErr) {
        throw normalizeNetworkError(fallbackErr)
      }
    }
  }

  const content = data.choices?.[0]?.message?.content
  if (typeof content !== 'string' || content.length === 0) {
    throw new Error('The provider returned no message content.')
  }
  return content
}
