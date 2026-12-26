// The page data demo (guide/stores): what the server knows reaches the browser once, in the page's data block.
import { seed } from 'clarusjs/fetch/cache'
import { team } from '../../queries/team.ts'
import { signedIn } from '../../stores/signed-in.ts'
import { teamOf } from '../../demo-team.ts'

export async function load() {
  const t = teamOf(1)
  signedIn.set('Ada') // a sent store: this request's value, rendered and sent
  seed(team, 1, t) // the query's answer: the browser's resource starts from it, with no request
  return { members: t.members } // given to two islands: one copy in the page
}
