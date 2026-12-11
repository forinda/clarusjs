// The stores guide's lens() demo: one cart, two islands. The stepper writes one item's quantity through a lens.
import { state } from 'clarusjs/runtime'

export type Line = { name: string; qty: number }
export const lensCart = state<{ lines: Line[] }>({ lines: [{ name: 'Tea', qty: 1 }, { name: 'Milk', qty: 2 }] })
