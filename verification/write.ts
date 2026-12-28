import '../tests/setup'
import { writeFileSync } from 'node:fs'
import { verificationDocument } from './document'

writeFileSync(new URL('../VERIFICATION.md', import.meta.url), verificationDocument())
