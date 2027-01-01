import { error, fail, type LoadContext } from '../../../src/server/handler.ts'
import { workspaceNav } from './db.ts'

export async function load({ params, posted }: LoadContext<{ workspaceId: string }>) {
  const nav = await workspaceNav(params.workspaceId)
  if (!nav) return error(404)
  return { nav, errors: posted?.errors }
}

export async function POST() {
  return fail(400, { errors: { name: 'Required' } })
}
