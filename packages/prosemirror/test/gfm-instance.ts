import { createMarkdown } from '../src/index.ts'
import { gfm } from '../src/entries/gfm.ts'

/** The GFM configuration the GFM property runs and unit tests use. */
export const gfmMarkdown = createMarkdown({ extensions: [gfm()] })
