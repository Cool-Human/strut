// Calls the Rust engine in crates/engine, which does all the solving
// arithmetic. The buffer layouts are described at the top of its lib.rs.

interface Exports {
  memory: WebAssembly.Memory
  strut_alloc(length: number): number
  strut_solve(at: number, length: number): number
  strut_free(at: number, length: number): void
}

let compiled: WebAssembly.Module | null = null
let engine: Exports | null = null

export function startEngine(module: WebAssembly.Module) {
  compiled = module
  engine = null
}

export function runEngine(input: Float64Array): Float64Array<ArrayBuffer> {
  if (!compiled) throw new Error('The engine has not been started.')
  engine ??= new WebAssembly.Instance(compiled).exports as unknown as Exports
  const { memory, strut_alloc, strut_solve, strut_free } = engine
  try {
    const at = strut_alloc(input.length) >>> 0
    new Float64Array(memory.buffer, at, input.length).set(input)
    const made = strut_solve(at, input.length) >>> 0
    // The memory may have grown, which leaves old views behind.
    const length = new Float64Array(memory.buffer, made, 1)[0]!
    const output = new Float64Array(memory.buffer, made, length).slice()
    strut_free(made, length)
    strut_free(at, input.length)
    return output
  } catch (error) {
    // A panic is a trap, after which the instance cannot be trusted.
    engine = null
    throw error
  }
}
