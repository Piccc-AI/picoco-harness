/** Stage local-branded DSH packages and @picoco/* bundles for unsigned Desktop builds without a publication record. */

import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import {
  readClientBuildRecord,
  repositoryClientBuildEnvironment,
  resolveClientBuildEnvironment,
} from '../../../scripts/client-build-environment.ts'
import { releaseFamily } from '../../../scripts/release/families.ts'
import { packFamilyMembers, parsePackConcurrency } from '../../../scripts/release/pack.ts'

async function packPicocoPackages(root: string, destination: string): Promise<string[]> {
  const picocoRoot = join(root, 'packages', 'picoco')
  const entries = readdirSync(picocoRoot, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => join('packages', 'picoco', entry.name))
    .sort()
  const pnpmEntry = process.env.npm_execpath
  const packed: string[] = []
  for (const relativeDir of entries) {
    const command = pnpmEntry ? process.execPath : 'pnpm'
    const args = pnpmEntry
      ? [pnpmEntry, '--dir', relativeDir, 'pack', '--pack-destination', destination]
      : ['--dir', relativeDir, 'pack', '--pack-destination', destination]
    await new Promise<void>((resolvePromise, reject) => {
      const child = spawn(command, args, { cwd: root, stdio: 'inherit', shell: !pnpmEntry && process.platform === 'win32' })
      child.once('error', reject)
      child.once('close', (code, signal) => {
        if (code === 0) resolvePromise()
        else reject(new Error(`desktop local pack: packing ${relativeDir} exited with ${String(code ?? signal)}`))
      })
    })
    packed.push(relativeDir)
  }
  return packed
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { out: { type: 'string' }, concurrency: { type: 'string' } },
    allowPositionals: false,
  })
  if (values.out === undefined) throw new Error('desktop local pack: --out must name the package staging directory')
  const concurrency = parsePackConcurrency(values.concurrency)
  const root = process.cwd()
  const environment = resolveClientBuildEnvironment(repositoryClientBuildEnvironment(root), 'local')
  readClientBuildRecord(root, environment)
  const destination = resolve(root, values.out)
  const packed = await packFamilyMembers(root, releaseFamily('dsh'), destination, concurrency)
  const picocoPacked = await packPicocoPackages(root, destination)
  console.log(`desktop local pack: ${String(packed.length)} dsh tarball(s) + ${String(picocoPacked.length)} picoco tarball(s) in ${destination}`)
}

await main()
