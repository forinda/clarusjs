// The forms-without-JavaScript guide's example (#1754, #1777 review): a form whose bound fields are named by their
// paths posts here before its island attaches, or without JavaScript; the body arrives nested and is answered as it came.
import { defineHandler, type StandardSchemaV1 } from 'clarusjs/server'

type Order = { customer: { name: string }; rows: { qty: string }[] }
// By hand, as the site uses no schema library: the nested shape the island's values have
const body: StandardSchemaV1<Order> = {
  '~standard': {
    version: 1,
    vendor: 'clarusjs-docs',
    validate(value) {
      const v = value as Partial<Order> | undefined
      if (typeof v?.customer?.name !== 'string' || !Array.isArray(v.rows)) return { issues: [{ message: 'Send a customer and rows.', path: [] }] }
      return { value: { customer: { name: v.customer.name.slice(0, 40) }, rows: v.rows.slice(0, 10).map((r) => ({ qty: String(r?.qty ?? '').slice(0, 4) })) } }
    },
  },
}

export const POST = defineHandler({ body }, ({ body }) => ({ received: body }))
