#!/usr/bin/env node
/**
 * dsh-gate CLI：读 gates.json 跑门。
 *   node bin/gate-check.mjs --gate align --payload '<json>'
 *   node bin/gate-check.mjs --gate video_publish --payload-file p.json
 *   node bin/gate-check.mjs --self-test
 * 退出码：0 PASS；2 FAIL；1 用法/配置错误。
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkGate, loadGates, unwrapPayload } from '../lib/gate-check.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = join(HERE, '..');
const WORKSPACE = process.env.DSH_GATE_WORKSPACE || process.cwd();

export function resolveGatesFile() {
  if (process.env.GATES_FILE) return process.env.GATES_FILE;
  const workspaceFile = join(WORKSPACE, 'coordination', 'gates.json');
  return existsSync(workspaceFile) ? workspaceFile : join(PACKAGE_ROOT, 'gates.json');
}

export function resolveAuditFile() {
  if (process.env.GATE_AUDIT_FILE) return process.env.GATE_AUDIT_FILE;
  return join(WORKSPACE, 'coordination', 'gate-audit.jsonl');
}

function audit(result, file) {
  try {
    appendFileSync(file, JSON.stringify({
      at: new Date().toISOString(),
      gate: result.gate,
      result: result.result,
      failed: result.failed.map((f) => f.code),
    }) + '\n', 'utf8');
  } catch {
    /* 审计写不进去不阻断判定 */
  }
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else { out[key] = next; i++; }
  }
  return out;
}

/** 列出 gates.json 里的门与规则数（给 --list-gates / 排查用）。 */
export function listGates(config) {
  return Object.entries(config.gates ?? {}).map(([name, gate]) => ({
    name,
    rules: (gate.rules ?? []).length,
    codes: (gate.rules ?? []).map((rule) => rule.code),
    description: gate.description ?? '',
  }));
}

export function selfTest() {
  const cfg = loadGates(resolveGatesFile());
  const base = {
    owner: '停云', deadline: '2026-12-04 12:00', criteria: '成片核过',
    scope: { exclude: '不教操作步骤' }, align: { asked: 2, confirmed: true },
  };
  const pass = checkGate('align', base, cfg);
  const asked0 = checkGate('align', { ...base, align: { asked: 0, confirmed: false } }, cfg);
  const noScope = checkGate('align', { ...base, scope: {} }, cfg);
  const video = checkGate('video_publish', { human_type2: { id: 1011 }, videos: [{ filename: 'x' }] }, cfg);
  const videoBad = checkGate('video_publish', { human_type2: { id: 21 }, videos: [] }, cfg);
  const ok = pass.result === 'PASS'
    && asked0.failed.some((f) => f.code === 'E_ASKED_0')
    && noScope.failed.some((f) => f.code === 'E_NO_SCOPE')
    && video.result === 'PASS'
    && videoBad.failed.some((f) => f.code === 'E_NOT_AI')
    && videoBad.failed.some((f) => f.code === 'E_NO_VIDEOS');
  if (!ok) throw new Error('self-test 失败');
  return {
    selfTest: 'ok',
    pass: pass.result,
    asked0: asked0.failed.map((f) => f.code),
    noScope: noScope.failed.map((f) => f.code),
    video: video.result,
    videoBad: videoBad.failed.map((f) => f.code),
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args['self-test']) {
    console.log(JSON.stringify(selfTest(), null, 1));
    return;
  }
  if (args['list-gates']) {
    const cfg = loadGates(resolveGatesFile());
    console.log(`gates.json: ${resolveGatesFile()}`);
    for (const gate of listGates(cfg)) {
      console.log(`- ${gate.name}（${gate.rules} 条规则）${gate.codes.join(',')}`);
    }
    return;
  }
  if (!args.gate) {
    console.error('用法：--gate <name> --payload <json> | --payload-file <path> | --self-test');
    process.exit(1);
  }
  const cfg = loadGates(resolveGatesFile());
  let input;
  if (args['payload-file']) input = JSON.parse(readFileSync(String(args['payload-file']), 'utf8'));
  else if (typeof args.payload === 'string') input = JSON.parse(args.payload);
  else { console.error('缺 --payload 或 --payload-file'); process.exit(1); }
  const { unwrapped } = unwrapPayload(input);
  if (unwrapped) console.log(`NOTE: 检测到 {gate, payload} 包裹，已自动解包（gate=${args.gate}）`);
  const result = checkGate(String(args.gate), input, cfg);
  if (result.result === 'FAIL') {
    console.log(`提示：payload 顶层键 = ${JSON.stringify(result.payloadTopKeys)}（如果你包成了 {gate, payload:{...}}，就是取错层了）`);
  }
  console.log(JSON.stringify(result, null, 1));
  audit(result, resolveAuditFile());
  process.exit(result.result === 'PASS' ? 0 : 2);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { main(); } catch (error) { console.error(`STOP: ${error.message}`); process.exit(1); }
}
