import { schema } from 'clarusjs/seo'

// The playground as a web app in search results, built with schema() (#2166): a type with no helper of its own
export const playgroundApp = schema('WebApplication')
  .set('name', 'clarusjs playground')
  .url('url', 'https://clarusjs.com/repl')
  .set('applicationCategory', 'DeveloperApplication')
  .set('operatingSystem', 'Any (in the browser)')
  .set('isAccessibleForFree', true)
  .set('offers', schema('Offer').set('price', 0).set('priceCurrency', 'USD'))
