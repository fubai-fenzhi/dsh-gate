import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { checkGate, hasValue, loadGates, runCheck, unwrapPayload } from '../lib/gate-check.mjs';
import { listGates } from '../bin/gate-check.mjs';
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

test('video_publish passes on AI partition, fails E_NOT_AI + E_NO_VIDEOS otherwise', () => {
  const ok = checkGate('video_publish', { human_type2: { id: 1011 }, videos: [{ filename: 'x' }] }, cfg);
  assert.equal(ok.result, 'PASS');
  const bad = checkGate('video_publish', { human_type2: { id: 21 }, videos: [] }, cfg);
  assert.ok(bad.failed.some((f) => f.code === 'E_NOT_AI'));
  assert.ok(bad.failed.some((f) => f.code === 'E_NO_VIDEOS'));
});

test('equals compares as strings (1011 vs "1011")', () => {
  const r = checkGate('video_publish', { human_type2: { id: '1011' }, videos: [{ filename: 'x' }] }, cfg);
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

test('listGates summarizes gates and rule codes', () => {
  const gates = listGates(cfg);
  const align = gates.find((g) => g.name === 'align');
  assert.ok(align);
  assert.equal(align.rules, 5);
  assert.ok(align.codes.includes('E_ASKED_0'));
  assert.ok(gates.find((g) => g.name === 'video_publish').codes.includes('E_NOT_AI'));
});

test('both packaged skills load with frontmatter', () => {
  const skills = loadPackagedSkills();
  assert.deepEqual(skills.map((s) => s.name), PACKAGED_SKILLS);
  for (const skill of skills) {
    assert.ok(skill.description.length > 0);
    assert.ok(skill.content.length > 0);
  }
});
