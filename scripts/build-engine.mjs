// Builds the Rust engine to WebAssembly and puts it where the app imports it.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const TARGET = 'wasm32-unknown-unknown'
const crate = fileURLToPath(new URL('../crates/engine/', import.meta.url))
const built = `${crate}target/${TARGET}/release/strut_engine.wasm`
const wanted = fileURLToPath(new URL('../src/solver/engine.wasm', import.meta.url))

const library = spawnSync('rustc', ['--print', 'target-libdir', '--target', TARGET], { encoding: 'utf8' })
if (library.status !== 0 || !existsSync(library.stdout.trim()) || spawnSync('cargo', ['--version']).status !== 0) {
  console.error('The solver is written in Rust. Install Rust from https://rustup.rs,')
  console.error(`then run: rustup target add ${TARGET}`)
  process.exit(1)
}

const cargo = spawnSync('cargo', ['build', '--release', '--quiet', '--target', TARGET], { cwd: crate, stdio: 'inherit' })
if (cargo.status !== 0) process.exit(1)

const bytes = readFileSync(built)
if (!existsSync(wanted) || !bytes.equals(readFileSync(wanted))) writeFileSync(wanted, bytes)
