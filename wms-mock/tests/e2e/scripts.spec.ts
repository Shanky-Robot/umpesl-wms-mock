// Runs each check script in tests/scripts (one browser per script, mock data reset at start) and fails on any FAIL line.
import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
const SCRIPTS = ['crawl', 'step2', 'step3', 'step4', 'step5', 'step6', 'decisions', 'step7', 'step7b', 'step7c', 'step8', 'ba']
for (const s of SCRIPTS) {
  test(`check script ${s}`, async () => {
    let out = ''
    try { out = execFileSync('node', [`tests/scripts/${s}.cjs`, 'http://localhost:5199'], { encoding: 'utf8', timeout: 14 * 60_000, stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e: any) { out = String(e.stdout || '') + String(e.stderr || ''); throw new Error(out.slice(-2000)) }
    const fails = out.split('\n').filter(l => l.startsWith('FAIL') || (s === 'crawl' && /bad [1-9]|hscroll [1-9]/.test(l)))
    expect(fails, out.slice(-1500)).toEqual([])
  })
}
