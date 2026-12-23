// The Forms without JavaScript guide's sign-up (#1754): one Standard Schema, written by hand (the site keeps no schema
// library), checked by the forms engine in the browser and by the page's POST on the server.
import type { StandardSchemaV1 } from 'clarusjs/server'

export type Signup = { email: string; address: { city: string } }

export const signupSchema: StandardSchemaV1<Signup> = {
  '~standard': {
    version: 1,
    vendor: 'clarusjs-docs',
    validate(value) {
      const v = value as Partial<Signup> | undefined
      const email = typeof v?.email === 'string' ? v.email.trim().slice(0, 80) : ''
      const city = typeof v?.address?.city === 'string' ? v.address.city.trim().slice(0, 40) : ''
      const issues: { message: string; path: string[] }[] = []
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) issues.push({ message: 'Enter an email like ada@example.com.', path: ['email'] })
      if (!city) issues.push({ message: 'Enter a city.', path: ['address', 'city'] })
      return issues.length ? { issues } : { value: { email, address: { city } } }
    },
  },
}
