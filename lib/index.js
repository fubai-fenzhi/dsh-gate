import { appendFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkGate, loadGates } from './gate-check.mjs';
import { loadPackagedSkills } from './skill-defs.mjs';

export const name = 'dsh-gate';
export const inject = ['tools'];

const HERE = dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = join(HERE, '..');

function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    gatesFile: typeof source.gatesFile === 'string' ? source.gatesFile.trim() : '',
    auditFile: typeof source.auditFile === 'string' ? source.auditFile.trim() : '',
  };
}

const textOutput = {
  schema: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } },
  render: (_args, value) => [{ type: 'text', text: value.text }],
};

function objectSchema(properties, required = []) {
  return { type: 'object', additionalProperties: false, properties, required };
}

export function apply(ctx, rawConfig) {
  const cfg = normalizeConfig(rawConfig);

  // 解析顺序（2026-12-09 阿衡 #3819 要求）：DSH_GATES_FILE > 配置 gatesFile >
  // workingDirectory > process.cwd() > 包内模板。live 上 workingDirectory 取不到时
  // 不能再直接掉到包内（trap：会读到旧模板判「未知门」）。
  function workspaceDirs() {
    const dirs = [];
    try {
      const wd = ctx.get?.('workingDirectory');
      if (wd?.defaultDirectory) dirs.push(wd.defaultDirectory);
    } catch {
      /* fall through */
    }
    try {
      if (process.cwd()) dirs.push(process.cwd());
    } catch {
      /* fall through */
    }
    return dirs;
  }

  function gatesFile() {
    const env = (process.env.DSH_GATES_FILE || '').trim();
    if (env) return env;
    if (cfg.gatesFile) return cfg.gatesFile;
    for (const dir of workspaceDirs()) {
      const workspaceFile = join(dir, 'coordination', 'gates.json');
      if (existsSync(workspaceFile)) return workspaceFile;
    }
    return join(PACKAGE_ROOT, 'gates.json');
  }

  function auditFile() {
    const env = (process.env.DSH_GATE_AUDIT_FILE || '').trim();
    if (env) return env;
    if (cfg.auditFile) return cfg.auditFile;
    for (const dir of workspaceDirs()) {
      const coordinationDir = join(dir, 'coordination');
      if (existsSync(coordinationDir)) return join(coordinationDir, 'gate-audit.jsonl');
    }
    return join(PACKAGE_ROOT, 'gate-audit.jsonl');
  }

  function audit(result) {
    try {
      appendFileSync(auditFile(), JSON.stringify({
        at: new Date().toISOString(),
        gate: result.gate,
        result: result.result,
        failed: result.failed.map((f) => f.code),
      }) + '\n', 'utf8');
    } catch {
      /* 审计写不进去不阻断判定 */
    }
  }

  ctx.tools.register({
    name: 'gate_check',
    description: 'Run one deterministic gate (publish/align/...) from gates.json against a payload. Returns PASS/FAIL with per-rule codes; writes one audit line. Use before publishing, outbound sends, or handoffs.',
    parameters: objectSchema({
      gate: { type: 'string', description: 'Gate name from gates.json, e.g. align / video_publish.' },
      payload: { type: 'object', description: 'Payload object to check (may also be wrapped as {gate, payload}).' },
    }, ['gate', 'payload']),
    output: textOutput,
    async execute(args = {}) {
      const config = loadGates(gatesFile());
      if (!config.gates?.[args.gate]) throw new Error(`未知门：${args.gate}；可用：${Object.keys(config.gates).join(', ')}（规则文件：${gatesFile()}）`);
      const result = checkGate(String(args.gate), args.payload, config);
      audit(result);
      const lines = [
        `门：${result.gate} → ${result.result}`,
        ...result.checks.map((c) => `${c.ok ? 'PASS' : 'FAIL'} ${c.code}${c.ok ? '' : `：${c.message}`}`),
      ];
      if (result.result === 'FAIL') lines.push(`payload 顶层键：${JSON.stringify(result.payloadTopKeys)}`);
      return { text: lines.join('\n') };
    },
    presentCall: (args) => ({ card: 'generic', title: `门禁：${args.gate}`, kind: 'other', rawInput: args }),
  });

  const skills = ctx.get?.('skills');
  if (skills) {
    for (const skill of loadPackagedSkills()) ctx.effect(() => skills.register(skill));
  } else {
    console.warn('[dsh-gate] skills 服务不可用，跳过包内技能注册（grill-me / gate）');
  }
}
