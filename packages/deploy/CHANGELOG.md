# @clarusjs/deploy

## 0.1.0

### Minor Changes

- [#1691](https://github.com/forinda/clarusjs/pull/1691) [`e10af24`](https://github.com/forinda/clarusjs/commit/e10af2424110b0f30c113665735cbc8b60064cb7) Thanks [@forinda](https://github.com/forinda)! - New package: the Netlify, Vercel and Cloudflare adapters, moved out of `clarusjs`, one subpath each: `@clarusjs/deploy/netlify`, `@clarusjs/deploy/vercel`, `@clarusjs/deploy/cloudflare`. Each is a Vite plugin (`plugins: [clarusjs(), netlify()]`) and writes what it did before as `adapter: 'netlify'`. Build-time only, with no dependencies.

### Patch Changes

- Updated dependencies [[`0458ab3`](https://github.com/forinda/clarusjs/commit/0458ab39ec7c3d9084717826c0be113908c4a762), [`81c4613`](https://github.com/forinda/clarusjs/commit/81c461322a7c9ee2a8d091cdc8326fedacc3d97f), [`bbf1bbd`](https://github.com/forinda/clarusjs/commit/bbf1bbd01a4e1090ed00b0217d53e8ef24885383), [`77ffdd2`](https://github.com/forinda/clarusjs/commit/77ffdd25472516bc27c8716f7cd83b54bf36ff2d), [`1860ac7`](https://github.com/forinda/clarusjs/commit/1860ac7ca8a6794ec6806388b9f4a52290ddf8ff), [`12429dd`](https://github.com/forinda/clarusjs/commit/12429ddea83c4e54bb47f3e1bcd0d22c41363560), [`e10af24`](https://github.com/forinda/clarusjs/commit/e10af2424110b0f30c113665735cbc8b60064cb7)]:
  - clarusjs@0.34.0
