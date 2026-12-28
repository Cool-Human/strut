// Lets Node run the app's TypeScript, whose imports leave out ".ts".
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context)
    } catch (error) {
      if (!specifier.startsWith('.')) throw error
      for (const ending of ['.ts', '/index.ts']) {
        try {
          return next(specifier + ending, context)
        } catch {}
      }
      throw error
    }
  },
})
