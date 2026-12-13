/**
 * dsh-gate 门引擎：规则全部来自 gates.json，代码不写死判据。
 * 只做确定性检查；不发网络请求。
 */
import { existsSync, readFileSync } from 'node:fs';

export function loadGates(file) {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  if (!raw || typeof raw.gates !== 'object') throw new Error(`gates 配置缺少 gates 段：${file}`);
  return raw;
}

export function getPath(obj, path) {
  let cur = obj;
  for (const key of String(path).split('.')) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[key];
  }
  return cur;
}

export function hasValue(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}

/** Run one rule.check against its extracted value. */
export function runCheck(check, value, rule = {}, payload = {}) {
  // D-058 exception: a non-owner may act only with temporaryTakeover + handoff.
  if (check === 'ownerOrTakeover') {
    const takeover = payload?.temporaryTakeover === true || payload?.temporaryTakeover === 'true';
    return value === true || (takeover && hasValue(payload?.handoff));
  }
  if (check === 'nonEmpty') return hasValue(value);
  if (check === 'equals') return String(value) === String(rule.value);
  if (check === 'notEquals') return String(value) !== String(rule.value);
  if (check === 'askedOrConfirmed') {
    const asked = Number(value?.asked);
    const confirmed = value?.confirmed === true;
    return (Number.isFinite(asked) && asked > 0) || confirmed;
  }
  if (check === 'notMatches') {
    const pattern = String(rule.value ?? '');
    const flags = String(rule.flags ?? 'i');
    return !new RegExp(pattern, flags).test(String(value ?? ''));
  }
  throw new Error(`未知 check：${check}`);
}

/** Unwrap the common {gate, payload} wrapper; returns the payload and whether it unwrapped. */
export function unwrapPayload(input) {
  if (input && typeof input === 'object' && input.payload !== undefined && input.gate !== undefined) {
    return { payload: input.payload, unwrapped: true };
  }
  return { payload: input, unwrapped: false };
}

/** Run one gate. Returns { gate, result: 'PASS'|'FAIL', checks, failed, payloadTopKeys }. */
export function checkGate(gateName, rawPayload, config) {
  const gate = config.gates?.[gateName];
  if (!gate) throw new Error(`未知门：${gateName}`);
  const { payload } = unwrapPayload(rawPayload);
  const checks = [];
  for (const rule of gate.rules ?? []) {
    const value = getPath(payload, rule.path);
    const ok = runCheck(rule.check, value, rule, payload);
    checks.push({ code: rule.code, ok, path: rule.path, message: rule.message, value });
  }
  const failed = checks.filter((c) => !c.ok);
  return {
    gate: gateName,
    result: failed.length === 0 ? 'PASS' : 'FAIL',
    checks,
    failed,
    payloadTopKeys: payload && typeof payload === 'object' ? Object.keys(payload) : [],
  };
}
