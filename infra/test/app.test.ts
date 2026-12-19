import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// bin/ssos.ts 를 실제 CDK 앱처럼 합성해 클라우드 어셈블리의 대상 환경을 본다.
function synthEnvironment(env: NodeJS.ProcessEnv): string {
  const outdir = mkdtempSync(join(tmpdir(), 'ssos-cdk-'))
  try {
    execFileSync(
      process.execPath,
      ['--require', 'ts-node/register', join(__dirname, '..', 'bin', 'ssos.ts')],
      { cwd: join(__dirname, '..'), env: { ...process.env, ...env, CDK_OUTDIR: outdir } },
    )
    const manifest = JSON.parse(readFileSync(join(outdir, 'manifest.json'), 'utf8'))
    return manifest.artifacts.SsosProtoSiteStack.environment
  } finally {
    rmSync(outdir, { recursive: true, force: true })
  }
}

test('셸의 자격 증명이 다른 계정이어도 배포 대상 계정은 186681393503 이다', () => {
  assert.equal(
    synthEnvironment({ CDK_DEFAULT_ACCOUNT: '111111111111', CDK_DEFAULT_REGION: 'ap-northeast-2' }),
    'aws://186681393503/us-east-1',
  )
})
