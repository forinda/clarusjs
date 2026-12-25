// A stand-in for your database, in memory: claim() takes a job only if nobody holds it, in one step, as the guide's
// UPDATE … WHERE does.
import type { Job, JobStore, Tasks } from './jobs.ts'

const jobs = new Map<string, Job & { heldUntil?: Date }>()
let last: Date | undefined

export const store: JobStore = {
  async due() {
    return [...jobs.values()].map(({ id, name }) => ({ id, name }))
  },
  async claim(id, now, until) {
    const job = jobs.get(id)
    if (!job || (job.heldUntil && job.heldUntil > now)) return false
    job.heldUntil = until
    return true
  },
  async done(id) {
    jobs.delete(id)
  },
  async ran(at) {
    last = at
  },
  async lastRun() {
    return last
  },
}

export const runs: string[] = []
export const tasks: Tasks = {
  async reminder(job) {
    await new Promise((r) => setTimeout(r, 20)) // slow enough for a second call to arrive meanwhile
    runs.push(job.id)
  },
  async broken() {
    throw new Error('mail server down')
  },
}

export function add(job: Job) {
  jobs.set(job.id, job)
}

// Two jobs to run: one that works, one that fails
add({ id: 'r1', name: 'reminder' })
add({ id: 'b1', name: 'broken' })
