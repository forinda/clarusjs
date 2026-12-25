// src/server/jobs.ts
export type Job = { id: string; name: string }

export interface JobStore {
  /** The jobs due at `now` that no call holds. */
  due(now: Date): Promise<Job[]>
  /** Hold a job until `until`; false when another call holds it. */
  claim(id: string, now: Date, until: Date): Promise<boolean>
  /** The job ran: remove it, or move it to its next run. */
  done(id: string): Promise<void>
  /** A run finished, for the health check. */
  ran(at: Date): Promise<void>
  lastRun(): Promise<Date | undefined>
}

export type Tasks = Record<string, (job: Job) => Promise<void>>

/** Whether the request carries the key, as `Authorization: Bearer <key>`, compared in constant time. */
export async function hasKey(request: Request, key = process.env.JOBS_KEY): Promise<boolean> {
  const sent = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
  if (!key || !sent) return false
  // Equal-length hashes, compared to the end: how long it takes says nothing about how much of the key matched
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  const [a, b] = await Promise.all([hash(key), hash(sent)])
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!
  return diff === 0
}

/** Run the jobs that are due, each by one call only. A job that fails keeps its hold until it runs out, then runs again. */
export async function runDueJobs(store: JobStore, tasks: Tasks, now = new Date()) {
  const ran: string[] = []
  const failed: string[] = []
  const until = new Date(now.getTime() + 10 * 60_000) // longer than a job takes
  for (const job of await store.due(now)) {
    if (!(await store.claim(job.id, now, until))) continue // another call has it
    try {
      await tasks[job.name]!(job)
      await store.done(job.id)
      ran.push(job.id)
    } catch (e) {
      console.error(`job ${job.id} (${job.name}) failed`, e)
      failed.push(job.id)
    }
  }
  await store.ran(now)
  return { ran, failed }
}
