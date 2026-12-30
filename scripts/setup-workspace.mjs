#!/usr/bin/env node
/**
 * Give an installed Cassiopeia the files behind /assess.
 *
 * The installer doesn't include the agent prompts, skills, workflows and
 * assessment config: some are commercially licensed and may not be
 * redistributed. Without them Claude starts in a folder with no project files
 * and /assess doesn't exist. This copies them from your checkout into a folder
 * of their own and tells the app to use it, wherever the app is started from.
 *
 *   node scripts/setup-workspace.mjs [folder]     default: ~/Documents/cassiopeia-workspace
 *
 * A separate folder, because the app shares its whole project folder with the
 * toolkit container (read-only), and a checkout can hold unrelated files.
 *
 * Run it again after updating the checkout. Reports and *.local.yml files are
 * never touched. Other config files you changed are kept as *.previous.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = os.homedir();
const dest = path.resolve(process.argv[2] ?? path.join(home, 'Documents', 'cassiopeia-workspace'));
const marker = path.join(dest, '.cassiopeia-workspace');

const fail = (msg) => {
  console.error(`setup-workspace: ${msg}`);
  process.exit(1);
};

// The container only ever sees folders under the home directory.
const rel = path.relative(home, dest);
if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) fail(`${dest} must be a folder inside ${home}`);
// Folders below are replaced wholesale, so never adopt one we didn't create.
if (fs.existsSync(dest) && fs.readdirSync(dest).length > 0 && !fs.existsSync(marker)) {
  fail(`${dest} already has other files in it; choose an empty folder`);
}

// Developer commands (/build, /add-page, …) need the source tree, so only the
// assessment ones are copied.
const folders = ['.claude/agents', '.claude/workflows', 'skills'];
const files = [
  '.claude/commands/assess.md',
  '.claude/commands/assess-ai.md',
  '.mcp.json', // marks the folder as a project for the app
  'CLAUDE.md',
  'LICENSE',
  'LICENSE-COMMERCIAL',
  'COMMERCIAL-COMPONENTS',
];
const configs = fs
  .readdirSync(path.join(repo, 'config'))
  .filter((f) => f.endsWith('.yml') && !f.endsWith('.local.yml'))
  .map((f) => `config/${f}`);

const missing = [...folders, ...files].filter((f) => !fs.existsSync(path.join(repo, f)));
if (missing.length) fail(`this checkout is missing: ${missing.join(', ')}`);

fs.mkdirSync(dest, { recursive: true });
fs.writeFileSync(marker, 'Created by scripts/setup-workspace.mjs. Safe to refresh by running it again.\n');
for (const f of folders) {
  fs.rmSync(path.join(dest, f), { recursive: true, force: true });
  fs.cpSync(path.join(repo, f), path.join(dest, f), { recursive: true });
}
for (const f of [...files, ...configs]) {
  const to = path.join(dest, f);
  const next = fs.readFileSync(path.join(repo, f));
  fs.mkdirSync(path.dirname(to), { recursive: true });
  if (f.startsWith('config/') && fs.existsSync(to) && !fs.readFileSync(to).equals(next)) {
    fs.copyFileSync(to, `${to}.previous`);
    console.log(`kept your old ${f} as ${f}.previous`);
  }
  fs.writeFileSync(to, next);
}
for (const f of ['reports', 'logs', 'data']) fs.mkdirSync(path.join(dest, f), { recursive: true });

const setting = path.join(home, '.kali-mcp-pentest', 'project-root');
fs.mkdirSync(path.dirname(setting), { recursive: true });
fs.writeFileSync(setting, `${dest}\n`);

console.log(`Assessment files are in ${dest}`);
console.log('Restart Cassiopeia to use them.');
