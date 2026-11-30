// Developer tool only (not part of the app or its build).
// Keeps the Graphify code graph and the Obsidian vault in knowledge/ up to date.
// Usage: node scripts/knowledge.mjs <generate|update|sync|status>
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN_VERSION = '0.9.123'; // oldest version this script was tested with
const GRAPH = 'graphify-out/graph.json';
const FILE_GRAPH = 'graphify-out/obsidian-graph.json';
const LABELS = 'graphify-out/obsidian-labels.json';
const NOTES = 'knowledge/generated';
const VAULT_GRAPH = 'knowledge/.obsidian/graph.json';

// Colours follow the folder layout, so they stay stable between updates. The first match wins.
// Group overview notes link to every member, so they are hidden to keep real dependencies visible.
const GRAPH_VIEW = {
  search: '-file:_COMMUNITY',
  showArrow: true,
  colorGroups: [
    ['path:notes OR file:Home', 0xe8590c],
    ['file:"app · api"', 0xc92a2a],
    ['file:"server ·"', 0x862e9c],
    ['file:"features ·"', 0x1971c2],
    ['file:"app ·"', 0x0c8599],
    ['file:"components ·"', 0x2f9e44],
    ['file:"tests ·"', 0x868e96],
    ['file:"docs ·" OR file:README', 0xf08c00],
  ].map(([query, rgb]) => ({ query, color: { a: 1, rgb } })),
};

process.chdir(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));

// No AI backend: every step here runs on this machine.
const env = { ...process.env, GRAPHIFY_BACKEND: 'none', GRAPHIFY_NO_TIPS: '1' };

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const writeJson = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2));

function fail(message) {
  console.error(message);
  process.exit(1);
}

function version() {
  const result = spawnSync('graphify', ['--version'], { encoding: 'utf8', env });
  return result.stdout?.match(/\d+\.\d+\.\d+/)?.[0] ?? null;
}

function requireGraphify() {
  const found = version();
  if (!found) fail('Graphify was not found. Install it with: uv tool install graphifyy');
  const older = found.localeCompare(MIN_VERSION, undefined, { numeric: true }) < 0;
  if (older) fail(`Graphify ${found} is too old (need ${MIN_VERSION}+). Run: uv tool upgrade graphifyy`);
}

function graphify(...args) {
  const result = spawnSync('graphify', args, { stdio: 'inherit', env });
  if (result.status !== 0) fail(`"graphify ${args.join(' ')}" failed.`);
}

// The full graph has one node per function and type, too many for readable notes.
// This folds it into one node per file; Graphify's own exporter then writes the notes.
function buildFileGraph() {
  if (!existsSync(GRAPH)) fail('No graph yet. Run: node scripts/knowledge.mjs generate');
  const graph = readJson(GRAPH);
  const fileOf = new Map();
  const files = new Map();
  for (const node of graph.nodes) {
    // Skip external packages: linking every file to package.json hides real relationships.
    if (!node.source_file || node.file_type === 'concept') continue;
    fileOf.set(node.id, node.source_file);
    if (!files.has(node.source_file)) files.set(node.source_file, []);
    files.get(node.source_file).push(node);
  }

  const labels = {};
  const nodes = [...files].sort(([a], [b]) => a.localeCompare(b)).map(([file, members]) => {
    const own = members.find((n) => file === n.label || file.endsWith(`/${n.label}`)) ?? members[0];
    const counts = new Map();
    for (const n of members) counts.set(n.community, (counts.get(n.community) ?? 0) + 1);
    const community = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    const name = members.find((n) => n.community === community)?.community_name;
    if (community !== undefined && name) labels[community] = name.split('/').join(' · ');
    return {
      id: file,
      label: file.replace(/^src\//, '').split('/').join(' · '),
      file_type: own.file_type,
      source_file: file,
      community,
      community_name: name,
    };
  });

  const edges = new Map();
  for (const link of graph.links ?? graph.edges) {
    const source = fileOf.get(link.source);
    const target = fileOf.get(link.target);
    if (!source || !target || source === target || link.relation === 'contains') continue;
    const key = `${source}\n${target}`;
    if (!edges.has(key)) edges.set(key, { source, target, relations: new Set(), extracted: false });
    const edge = edges.get(key);
    edge.relations.add(link.relation === 'imports_from' ? 'imports' : link.relation);
    edge.extracted ||= link.confidence === 'EXTRACTED';
  }
  const links = [...edges.keys()].sort().map((key) => {
    const { source, target, relations, extracted } = edges.get(key);
    return {
      source,
      target,
      relation: [...relations].sort().join(', '),
      confidence: extracted ? 'EXTRACTED' : 'INFERRED',
    };
  });

  writeJson(FILE_GRAPH, { directed: true, multigraph: false, graph: {}, nodes, links });
  writeJson(LABELS, labels);
}

function sync() {
  buildFileGraph();
  graphify('export', 'obsidian', '--graph', FILE_GRAPH, '--labels', LABELS, '--dir', NOTES);

  // Canvas card paths are relative to the vault root (knowledge/), not to generated/.
  const canvasFile = `${NOTES}/graph.canvas`;
  const canvas = readJson(canvasFile);
  for (const node of canvas.nodes) {
    if (node.file && !node.file.startsWith('generated/')) node.file = `generated/${node.file}`;
  }
  writeJson(canvasFile, canvas);

  // Graph View settings: created once, then left to you.
  if (!existsSync(VAULT_GRAPH)) {
    mkdirSync(path.dirname(VAULT_GRAPH), { recursive: true });
    writeJson(VAULT_GRAPH, GRAPH_VIEW);
  }
  console.log('In Obsidian, open the knowledge/ folder as the vault (not knowledge/generated/).');
}

function status() {
  console.log(`Graphify: ${version() ?? 'not found'} (need ${MIN_VERSION}+)`);
  if (!existsSync(GRAPH)) return console.log('Graph: not generated yet');
  const graph = readJson(GRAPH);
  console.log(`Graph: ${graph.nodes.length} nodes, ${(graph.links ?? graph.edges).length} links, ` +
    `written ${statSync(GRAPH).mtime.toLocaleString()}`);
  const manifestFile = `${NOTES}/.graphify_obsidian_manifest.json`;
  const notes = existsSync(manifestFile)
    ? readJson(manifestFile).files.filter((f) => f.endsWith('.md')).length
    : 0;
  console.log(`Obsidian: ${notes} generated notes in ${NOTES}/`);

  const indexed = readJson('graphify-out/manifest.json');
  const changed = Object.entries(indexed)
    .filter(([file, info]) => !existsSync(file) || statSync(file).mtimeMs / 1000 > info.mtime + 0.01)
    .map(([file]) => file);
  // New files are found through Git; without it only changed and removed files are reported.
  const listed = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z', 'src', 'tests', 'docs'], { encoding: 'utf8' });
  const added = (listed.stdout ?? '')
    .split('\0')
    .filter((f) => /\.(ts|tsx|mjs|js|md)$/.test(f) && existsSync(f) && !(f in indexed));
  const stale = [...changed, ...added];
  if (!stale.length) return console.log('Up to date.');
  console.log(`${stale.length} file(s) changed since the last update:`);
  for (const file of stale.slice(0, 15)) console.log(`  ${file}`);
  console.log('Run: node scripts/knowledge.mjs update');
}

const command = process.argv[2];
if (command === 'status') status();
else if (command === 'sync') {
  requireGraphify();
  sync();
} else if (command === 'update' || command === 'generate') {
  requireGraphify();
  graphify('update', '.', ...(command === 'generate' ? ['--force'] : []));
  sync();
} else {
  fail('Usage: node scripts/knowledge.mjs <generate|update|sync|status>');
}
