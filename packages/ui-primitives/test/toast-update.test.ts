// #2046: updateToast() keeps a duration the toast was given; one it wasn't given follows the update (a loading toast,
// never closing, becomes a success that closes after 5 s).
import { expect, test } from 'vitest'
import { clearToasts, toast, toasts, updateToast } from '../src/index.ts'

test('#2046 updateToast keeps a toast\'s own duration, and recomputes the default one', () => {
  clearToasts()
  const own = toast('Uploading', { duration: 10000 })
  updateToast(own, { message: 'Uploaded' })
  expect(toasts().find((t) => t.id === own)!.duration).toBe(10000)
  updateToast(own, { duration: 2000 })
  expect(toasts().find((t) => t.id === own)!.duration).toBe(2000) // a new one given replaces it
  const loading = toast('Saving', { type: 'loading' })
  expect(toasts().find((t) => t.id === loading)!.duration).toBe(Infinity)
  updateToast(loading, { message: 'Saved', type: 'success' })
  expect(toasts().find((t) => t.id === loading)!.duration).toBe(5000)
  clearToasts()
})

test('#2046 review: a duration given equal to the default (Infinity on a loading toast) is kept as given', () => {
  clearToasts()
  const id = toast('Working', { type: 'loading', duration: Infinity })
  updateToast(id, { type: 'success' })
  expect(toasts().find((t) => t.id === id)!.duration).toBe(Infinity)
  const later = toast('Saving', { type: 'loading' })
  updateToast(later, { duration: Infinity }) // given by an update: kept by the next one too
  updateToast(later, { type: 'success' })
  expect(toasts().find((t) => t.id === later)!.duration).toBe(Infinity)
  clearToasts()
})
