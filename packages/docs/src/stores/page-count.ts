// The perPage() demo's stores (guide/stores, #836 P5): one kept for the document, one that starts again on each page.
import { state } from 'clarusjs/runtime'
import { perPage } from 'clarusjs/navigation'

export const keptCount = state(0)
export const pageCount = perPage(state(0))
