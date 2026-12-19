import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'

export type Running = { url: string; close(): Promise<void> }

export async function listening(server: Server): Promise<Running> {
  if (!server.listening) await new Promise((done) => server.once('listening', done))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise((done) => server.close(() => done())) }
}
