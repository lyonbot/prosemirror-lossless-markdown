import { createMarkdown, gfm } from '../src/index.ts'

/** The GFM configuration the GFM property runs and unit tests use. */
export const gfmMarkdown = createMarkdown({ extensions: [gfm()] })
