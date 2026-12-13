import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { checkGate, hasValue, loadGates, runCheck, unwrapPayload } from '../lib/gate-check.mjs';
import { PACKAGED_SKILLS, loadPackagedSkills } from '../lib/skill-defs.mjs';

const gatesFile = new URL('../gates.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const cfg = loadGates(gatesFile);
const alignBase = {
  owner: '停云', deadline: '2026-12-04 12:00', criteria: '成片核过',
  scope: { exclude: '不教操作步骤' }, align: { asked: 2, confirmed: true },
};

test('align passes on complete payload', () => {
  assert.equal(checkGate('align', alignBase, cfg).result, 'PASS');
});

test('align fails E_ASKED_0 when asked=0 and not confirmed', () => {
  const r = checkGate('align', { ...alignBase, align: { asked: 0, confirmed: false } }, cfg);
  assert.equal(r.result, 'FAIL');
  assert.ok(r.failed.some((f) => f.code === 'E_ASKED_0'));
});

test('align fails each missing field with its code', () => {
  for (const [override, code] of [
    [{ owner: ' ' }, 'E_NO_OWNER'],
    [{ deadline: '' }, 'E_NO_DEADLINE'],
    [{ criteria: '' }, 'E_NO_CRITERIA'],
    [{ scope: {} }, 'E_NO_SCOPE'],
  ]) {
    const r = checkGate('align', { ...alignBase, ...override }, cfg);
    assert.ok(r.failed.some((f) => f.code === code), code);
  }
});

test('video_publish passes on default tid 21, fails E_NOT_LIFE_DAILY + E_NO_VIDEOS otherwise', () => {
  const ok = checkGate('video_publish', { tid: 21, videos: [{ filename: 'x' }] }, cfg);
  assert.equal(ok.result, 'PASS');
  const bad = checkGate('video_publish', { tid: 188, videos: [] }, cfg);
  assert.ok(bad.failed.some((f) => f.code === 'E_NOT_LIFE_DAILY'));
  assert.ok(bad.failed.some((f) => f.code === 'E_NO_VIDEOS'));
});

test('equals compares as strings (21 vs "21")', () => {
  const r = checkGate('video_publish', { tid: '21', videos: [{ filename: 'x' }] }, cfg);
  assert.equal(r.result, 'PASS');
});

test('unwrapPayload accepts {gate, payload} wrapper', () => {
  const { payload, unwrapped } = unwrapPayload({ gate: 'align', payload: alignBase });
  assert.equal(unwrapped, true);
  assert.equal(checkGate('align', payload, cfg).result, 'PASS');
});

test('runCheck rejects unknown checks and hasValue handles types', () => {
  assert.equal(hasValue([]), false);
  assert.equal(hasValue('  '), false);
  assert.equal(hasValue({ a: 1 }), true);
  assert.throws(() => runCheck('nope', 1));
});

test('role_boundary: owner passes without handoff; non-owner needs temporaryTakeover + handoff', () => {
  const base = { actor: '听澜', product: 'platform-handover' };
  assert.equal(checkGate('role_boundary', { ...base, owner: '阿衡', isOwner: true }, cfg).result, 'PASS');
  assert.equal(checkGate('role_boundary', { ...base, owner: '阿衡', isOwner: false, temporaryTakeover: true, handoff: '阿衡' }, cfg).result, 'PASS');
  const noTakeover = checkGate('role_boundary', { ...base, owner: '阿衡', isOwner: false }, cfg);
  assert.equal(noTakeover.result, 'FAIL');
  assert.ok(noTakeover.failed.some((f) => f.code === 'E_NOT_OWNER'));
  const noHandoff = checkGate('role_boundary', { ...base, owner: '阿衡', isOwner: false, temporaryTakeover: true, handoff: ' ' }, cfg);
  assert.equal(noHandoff.result, 'FAIL');
  assert.ok(noHandoff.failed.some((f) => f.code === 'E_NOT_OWNER'));
});

test('desc_risk passes clean description, fails risk words / empty', () => {  const ok = checkGate('desc_risk', { description: '14 个技能，装完先跑 3 步' }, cfg);
  assert.equal(ok.result, 'PASS');
  const bad = checkGate('desc_risk', { description: '入口就两个：npm 搜索、GitHub 主页回链' }, cfg);
  assert.equal(bad.result, 'FAIL');
  assert.ok(bad.failed.some((f) => f.code === 'E_DESC_RISK'));
  const empty = checkGate('desc_risk', { description: ' ' }, cfg);
  assert.ok(empty.failed.some((f) => f.code === 'E_NO_DESC'));
});

test('notMatches is case-insensitive by default', () => {
  assert.equal(runCheck('notMatches', 'hello', { value: 'HELLO' }), false);
  assert.equal(runCheck('notMatches', 'hello', { value: 'world' }), true);
});

test('both packaged skills load with frontmatter', () => {
  const skills = loadPackagedSkills();
  assert.deepEqual(skills.map((s) => s.name), PACKAGED_SKILLS);
  for (const skill of skills) {
    assert.ok(skill.description.length > 0);
    assert.ok(skill.content.length > 0);
  }
});

test('packaged gates.json ships the same gates as the workspace template', () => {
  for (const gate of ['align', 'video_publish', 'role_boundary', 'desc_risk']) {
    assert.ok(cfg.gates[gate], gate);
  }
});

test('CLI resolveGatesFile honours --gates, DSH_GATES_FILE, then workspace/cwd', async () => {
  const { resolveGatesFile } = await import('../bin/gate-check.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'dsh-gate-'));
  const file = join(dir, 'g.json');
  writeFileSync(file, JSON.stringify({ gates: {} }), 'utf8');
  assert.equal(resolveGatesFile({ gates: file }), file);
  const before = process.env.DSH_GATES_FILE;
  process.env.DSH_GATES_FILE = file;
  try {
    assert.equal(resolveGatesFile(), file);
  } finally {
    if (before === undefined) delete process.env.DSH_GATES_FILE;
    else process.env.DSH_GATES_FILE = before;
  }
});
