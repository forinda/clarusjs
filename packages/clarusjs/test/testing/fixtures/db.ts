// The database a page's load() reads: mocked by the test that imports it (#2152).
export async function workspaceNav(_workspaceId: string): Promise<string[] | undefined> {
  throw new Error('no database in tests')
}
