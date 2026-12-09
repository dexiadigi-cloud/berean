import type { ArtIndex } from '../types'

const BASE = `${import.meta.env.BASE_URL}art/`

export async function loadArtIndex(): Promise<ArtIndex> {
  const res = await fetch(`${BASE}index.json`)
  if (!res.ok) return {}
  return res.json()
}

export function artUrl(credit: { file: string }): string {
  return `${import.meta.env.BASE_URL}${credit.file}`
}
