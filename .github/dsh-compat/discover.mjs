import { appendFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const env = process.env
const response = await fetch('https://registry.npmjs.org/@deepseek-ai%2Fdsh', { signal: AbortSignal.timeout(60000) })
assert(response.ok, 'npm registry returned ' + response.status)
const registry = await response.json()
const valid = v => /^\d+\.\d+\.\d+(?:-(?:rc|alpha|beta|next|preview|canary)[.\w-]*)?$/.test(v)
const latest = registry['dist-tags'].latest
let versions = [env.REQUESTED || latest]
if (env.GITHUB_EVENT_NAME === 'schedule') {
  // Use the start of the last green schedule, never a manual run. Allow for npm propagation.
  const endpoint = 'repos/' + env.GITHUB_REPOSITORY + '/actions/workflows/dsh-compat.yml/runs?event=schedule&status=success&per_page=1'
  const previous = JSON.parse(execFileSync('gh', ['api', endpoint], {encoding:'utf8'})).workflow_runs[0]
  const delay = 30 * 60 * 1000
  const baseline = Date.parse(registry.time['0.4.0-rc.1'])
  assert(Number.isFinite(baseline), 'Missing npm history for DSH baseline')
  const from = previous ? Date.parse(previous.created_at) - delay : baseline
  versions = Object.keys(registry.versions).filter(v => {
    const published = Date.parse(registry.time[v])
    return valid(v) && published >= from && published <= Date.now() - delay
  })
}
// Keep stable and prerelease regression cases on PRs, pushes and default manual checks.
if (!env.REQUESTED && env.GITHUB_EVENT_NAME !== 'schedule') {
  versions = [...new Set([...versions, '0.4.0-rc.2', '0.4.1-alpha.1', '0.4.1-alpha.2'])]
}
for (const version of versions) {
  assert(valid(version) && Object.hasOwn(registry.versions, version), 'Expected a published DSH version')
}
const message = versions.length ? 'DSH versions to check: ' + versions.join(', ') : 'No new DSH releases'
console.log(message)
appendFileSync(env.GITHUB_STEP_SUMMARY, message + '\n')
appendFileSync(env.GITHUB_OUTPUT, 'versions=' + JSON.stringify(versions) + '\n')
