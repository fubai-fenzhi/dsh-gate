import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const SKILLS_ROOT = join(HERE, '..', 'skills');
export const PACKAGED_SKILLS = ['grill-me', 'gate'];

export function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { fields: {}, body: raw.trim(), hasFrontmatter: false };
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (kv) fields[kv[1]] = kv[2].trim();
  }
  return { fields, body: raw.slice(match[0].length).trim(), hasFrontmatter: true };
}

export function loadPackagedSkill(name, root = SKILLS_ROOT) {
  const file = join(root, name, 'SKILL.md');
  const { fields, body, hasFrontmatter } = parseFrontmatter(readFileSync(file, 'utf8'));
  if (!hasFrontmatter) throw new Error(`${name}: SKILL.md 缺少 frontmatter`);
  for (const key of ['name', 'description']) {
    if (!fields[key]) throw new Error(`${name}: SKILL.md frontmatter 缺少 ${key}`);
  }
  return {
    name: fields.name,
    description: fields.description,
    whenToUse: fields.whenToUse || fields.description,
    source: 'custom',
    content: body,
  };
}

export function loadPackagedSkills(root = SKILLS_ROOT) {
  return PACKAGED_SKILLS.map((name) => loadPackagedSkill(name, root));
}
