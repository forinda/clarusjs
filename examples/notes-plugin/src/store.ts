// The notes store app.notes holds: in memory, newest last, at most `limit` notes (NOTES_LIMIT).
export type Note = { id: number; text: string; by: string }

export function store(limit: number) {
  const notes: Note[] = []
  let next = 1
  return {
    list: (): Note[] => [...notes],
    add(text: string, by: string): Note {
      const note = { id: next++, text, by }
      notes.push(note)
      if (notes.length > limit) notes.shift()
      return note
    },
  }
}
export type Store = ReturnType<typeof store>
