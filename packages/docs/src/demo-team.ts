// The page data demo's team (guide/stores, #836 P2, #837 P1, #838 P4): the same data from load() and the endpoint.
export type Member = { id: number; name: string; role: string }
export type Team = { id: number; name: string; members: Member[] }
const ROLES = ['Design', 'Engineering', 'Support', 'Research']
export const teamOf = (id: number): Team => ({
  id,
  name: `Team ${id}`,
  members: Array.from({ length: 40 }, (_, i) => ({ id: i + 1, name: `Member ${i + 1}`, role: ROLES[i % ROLES.length]! })),
})
