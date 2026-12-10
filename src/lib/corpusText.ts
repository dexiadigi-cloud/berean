import type { Book } from '../types'

export function renderBook(book: Book): string {
  return (
    `# ${book.name}\n` +
    book.chapters
      .map((chapter) => chapter.verses.map((verse) => `${chapter.chapter}:${verse.verse} ${verse.text}`).join('\n'))
      .join('\n')
  )
}

export function renderCorpus(books: Book[]): string {
  return books.map(renderBook).join('\n\n')
}
