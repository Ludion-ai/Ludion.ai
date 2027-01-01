// 本番に出すときに、承認を待つかを決める（.github/workflows/deploy.yml の「決める」）。
// 前に本番へ出したコミットから、出すコミットまでに migrations/ の変更が「ない」なら production-auto（承認なし）。
// 「ある」か、前のコミットが読めない（記録がない、履歴にない、祖先でない）なら production（承認を待つ）。--mode が auto でなければ、いつも production。
//
// 手で試す（何も出さない）：node scripts/deploy-gate.mjs --mode auto --base <今の本番のコミット> --head <出すコミット>
// --base を書かないと、GitHub の deploy の記録を読む（GITHUB_REPOSITORY と GITHUB_TOKEN が要る）。
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const ENVIRONMENTS = ['production', 'production-auto'];
const { values } = parseArgs({ options: { mode: { type: 'string', default: '' }, base: { type: 'string' }, head: { type: 'string', default: 'HEAD' } } });

/** git の答え。失敗したら null。 */
function git(...args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return null;
  }
}

/** GitHub の deploy の記録のうち、いちばん新しい成功したもののコミット。読めなければ null。 */
async function lastDeployed() {
  const { GITHUB_REPOSITORY: repo, GITHUB_TOKEN: token } = process.env;
  if (!repo || !token) return null;
  const api = async (path) => {
    const response = await fetch(`https://api.github.com/repos/${repo}${path}`, { headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' } });
    if (!response.ok) throw new Error(`${path} が ${response.status}`);
    return response.json();
  };
  try {
    const lists = await Promise.all(ENVIRONMENTS.map((environment) => api(`/deployments?environment=${environment}&per_page=50`)));
    for (const deployment of lists.flat().toSorted((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))) {
      // 後から成功した版が出ると、前の版は inactive になる。一度でも success になったものを数える
      const statuses = await api(`/deployments/${deployment.id}/statuses?per_page=100`);
      if (statuses.some((status) => status.state === 'success')) return deployment.sha;
    }
  } catch (error) {
    console.error(`deploy の記録が読めない（${error.message}）`);
  }
  return null;
}

const head = git('rev-parse', '--verify', `${values.head}^{commit}`);
if (!head) {
  console.error(`出すコミット（${values.head}）が読めない`);
  process.exit(1);
}
const found = values.base ?? (await lastDeployed());
const base = found && git('rev-parse', '--verify', `${found}^{commit}`);
const known = base && git('merge-base', '--is-ancestor', base, head) !== null;
const migrations = known ? git('diff', '--name-only', '--no-renames', base, head, '--', 'migrations/').split('\n').filter(Boolean) : [];

const environment = values.mode === 'auto' && known && migrations.length === 0 ? 'production-auto' : 'production';
const reason =
  values.mode !== 'auto' ? 'いつも承認を待つ設定' : !known ? '前に出したコミットが読めない' : migrations.length > 0 ? `D1 の migration が ${migrations.length} 件ある` : 'D1 の migration がない';
const text = [`## ${environment === 'production' ? '承認を待つ' : '承認なしで出す'}（${environment}）`, '', `- 理由：${reason}`, `- 前に出したコミット：${known ? base.slice(0, 7) : '読めない'}`, `- 出すコミット：${head.slice(0, 7)}`, ...migrations.map((path) => `- 当たる migration：\`${path}\``), ''].join('\n');
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `environment=${environment}\n`);
