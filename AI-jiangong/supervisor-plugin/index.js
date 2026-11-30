/**
 * Supervisor — Host half, M2 annotation pipeline.
 *
 * The projection is client-visible through a read-only wire view. The client
 * renders the real tree only; layout is frozen and persisted. M2 adds one
 * lightweight LLM annotation after turn/end: the rule values are written
 * immediately, then the model overlays semantic fields (type/steps/title/
 * confidence/reworkTo/remaining) without moving x/y. Any model failure keeps
 * the rule annotation, so the tree always grows.
 *
 * Log file: <workspace>/.dsh-supervisor/projection.log
 * Console:  every line is also printed as `[supervisor] ...`.
 */
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const inject = ['sessionProjections', 'llm', 'webServer'];

const KEY = 'supervisor';
const STEP_PX = 50;
const GAP = 10;
const TOP = 96;
const MIN_R = 8;
const MAX_R = 22;
const ANNOTATION_TIMEOUT_MS = 8000;
const ANNOTATION_MAX_TOKENS = 1200;

const ANNOTATION_TYPES = new Set([
  'explore', 'implement', 'verify', 'fix', 'refactor', 'document', 'meta', 'decide',
]);

const PLUGIN_DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(PLUGIN_DIR, '..', '.dsh-supervisor');
const LOG_FILE = path.join(DATA_DIR, 'projection.log');
const LAYOUT_FILE = path.join(DATA_DIR, 'layout.json');

const anySchema = {
  parse(value) { return value; },
};

const READ_TOOLS = new Set(['read', 'grep', 'glob', 'read_image', 'web_search', 'web_fetch', 'session_search', 'session_event_search', 'session_event_read']);
const EDIT_TOOLS = new Set(['edit', 'write', 'apply_patch', 'str_replace_editor']);
const DECIDE_TOOLS = new Set(['ask_user_question', 'update_goal', 'create_goal', 'get_goal', 'todo_write']);
const DOC_TOOLS = new Set(['present']);
const VERIFY_RE = /(^|[\s/])(test|tests|build|lint|tsc|vitest|jest|pytest|cargo\s+test|go\s+test|npm\s+run|pnpm|yarn|compile)\b/i;

const logQueue = [];
let flushing = false;

function log(message) {
  const line = new Date().toISOString() + ' ' + message;
  console.log('[supervisor] ' + message);
  logQueue.push(line);
  if (!flushing) void flushLog();
}

async function flushLog() {
  if (flushing) return;
  flushing = true;
  try {
    await mkdir(DATA_DIR, { recursive: true });
    while (logQueue.length > 0) {
      const line = logQueue.shift();
      await appendFile(LOG_FILE, line + '\n', 'utf8');
    }
  } catch (error) {
    console.error('[supervisor] log write failed', error);
  } finally {
    flushing = false;
    if (logQueue.length > 0) void flushLog();
  }
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const truncate = (text, max) => {
  const s = typeof text === 'string' ? text : '';
  return s.length > max ? s.slice(0, max) + '…' : s;
};

let layoutStore = { version: 1, sessions: {}, manual: { version: 1, sessions: {} } };
let layoutWriteQueue = Promise.resolve();
const annotations = new Map();
let annotationRuntime = null;
let annotationQueue = Promise.resolve();
let viewRevision = 0;

function manualSession(sessionId, create) {
  if (!layoutStore.manual || typeof layoutStore.manual !== 'object') {
    layoutStore.manual = { version: 1, sessions: {} };
  }
  if (!layoutStore.manual.sessions) layoutStore.manual.sessions = {};
  let session = layoutStore.manual.sessions[sessionId];
  if (!session && create) {
    session = { overrides: {}, nodes: [] };
    layoutStore.manual.sessions[sessionId] = session;
  }
  if (!session) return null;
  if (!session.overrides) session.overrides = {};
  if (!Array.isArray(session.nodes)) session.nodes = [];
  return session;
}

async function loadLayoutStore() {
  try {
    const text = await readFile(LAYOUT_FILE, 'utf8');
    const parsed = JSON.parse(text);
    if (parsed && parsed.sessions && typeof parsed.sessions === 'object') {
      layoutStore = {
        version: 1,
        sessions: parsed.sessions,
        manual: parsed.manual && typeof parsed.manual === 'object'
          ? parsed.manual
          : { version: 1, sessions: {} },
      };
      for (const session of Object.values(layoutStore.sessions)) {
        for (const node of session.nodes || []) {
          if (node && node.annotation) annotations.set(node.id, node.annotation);
        }
      }
      log('layout loaded sessions=' + Object.keys(layoutStore.sessions).length + ' annotations=' + annotations.size + ' file=' + LAYOUT_FILE);
    }
  } catch (error) {
    if (error && error.code !== 'ENOENT') {
      log('layout load FAILED: ' + (error.message || String(error)));
      console.error('[supervisor] layout load failed', error);
    }
  }
}

function mergeAnnotation(node) {
  const annotation = annotations.get(node.id);
  if (!annotation) return node;
  return {
    ...node,
    steps: Number.isFinite(annotation.steps) ? annotation.steps : node.steps,
    annotation,
  };
}

function mergeAnnotationLayout(layout, nodes) {
  const next = { ...layout };
  for (const node of nodes) {
    const annotation = annotations.get(node.id);
    const entry = next[node.id];
    if (!annotation || !entry) continue;
    next[node.id] = {
      ...entry,
      type: annotation.type || entry.type,
      steps: Number.isFinite(annotation.steps) ? annotation.steps : entry.steps,
    };
  }
  return next;
}

function writeLayoutStore(label) {
  const snapshot = JSON.stringify(layoutStore, null, 2);
  layoutWriteQueue = layoutWriteQueue
    .then(async () => {
      await mkdir(DATA_DIR, { recursive: true });
      const tmp = LAYOUT_FILE + '.tmp';
      await writeFile(tmp, snapshot, 'utf8');
      await rename(tmp, LAYOUT_FILE);
      log('layout persisted ' + (label || ''));
    })
    .catch((error) => {
      log('layout write FAILED: ' + (error.message || String(error)));
      console.error('[supervisor] layout write failed', error);
    });
}

function persistSession(state) {
  const nodes = state.nodes.map(mergeAnnotation);
  const layout = mergeAnnotationLayout(state.layout, nodes);
  layoutStore.sessions[state.sessionId] = {
    version: 1,
    updatedAt: Date.now(),
    nodes,
    layout,
  };
  writeLayoutStore('session=' + state.sessionId + ' nodes=' + nodes.length);
}

function textOf(message) {
  if (!message || !Array.isArray(message.content)) return '';
  let out = '';
  for (const block of message.content) {
    if (block && block.type === 'text' && typeof block.text === 'string') out += block.text;
  }
  return out;
}

function argSummary(args, max = 120) {
  const s = typeof args === 'string' ? args : '';
  return s.length > max ? s.slice(0, max) + '…' : s;
}

function parseArgs(args) {
  if (typeof args !== 'string') return null;
  try {
    const value = JSON.parse(args);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function filesFromTool(name, args) {
  const lower = name.toLowerCase();
  if (!EDIT_TOOLS.has(lower)) return [];
  const text = typeof args === 'string' ? args : '';
  const found = new Set();
  const parsed = parseArgs(text);
  if (parsed) {
    for (const key of ['path', 'file_path', 'filePath', 'target', 'file']) {
      if (typeof parsed[key] === 'string' && parsed[key].trim()) found.add(parsed[key].trim());
    }
  }
  const patterns = [
    /\*\*\* (?:Update|Add|Delete) File:\s*([^\n\r]+)/g,
    /\*\*\* Move to:\s*([^\n\r]+)/g,
  ];
  for (const re of patterns) {
    let match;
    while ((match = re.exec(text)) !== null) {
      const value = match[1].trim();
      if (value && !value.startsWith('***')) found.add(value);
    }
  }
  return [...found].slice(0, 8);
}

function summarizeTools(tools) {
  const counts = new Map();
  for (const tool of tools) {
    const name = String(tool.name || 'unknown');
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  const parts = [];
  for (const [name, count] of counts) {
    parts.push(count > 1 ? name + '×' + count : name);
    if (parts.length >= 4) break;
  }
  return parts.join(' · ');
}

function diameterFor(volume) {
  const normalized = clamp(Math.log1p(Math.max(0, volume)) / Math.log1p(24), 0, 1);
  return MIN_R + (MAX_R - MIN_R) * normalized;
}

function emptyActive(turn, time) {
  return {
    turn: turn || 0,
    startedAt: time || 0,
    userTexts: [],
    replyText: '',
    usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, totalTokens: 0 },
    tools: [],
    model: null,
  };
}

function baseName(file) {
  const parts = String(file || '').split(/[\\/]/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

function actionTitleFor(type, files, toolSummary, replyText, turn) {
  const file = files.length > 0 ? baseName(files[0]) : '';
  const tool = String(toolSummary || '').split(' · ')[0];
  const fallback = file || tool || ('第 ' + turn + ' 轮');
  switch (type) {
    case 'implement': return '实现 ' + fallback;
    case 'explore': return '探索 ' + fallback;
    case 'verify': return '验证 ' + fallback;
    case 'fix': return '修复 ' + fallback;
    case 'refactor': return '重构 ' + fallback;
    case 'document': return '整理 ' + fallback;
    case 'decide': return '决策 ' + fallback;
    default: return '元讨论 · ' + fallback;
  }
}

function actionTitleFromNode(node) {
  const type = node.type || 'meta';
  const files = Array.isArray(node.files) ? node.files : [];
  const tools = Array.isArray(node.toolNames) ? node.toolNames : [];
  return truncate(actionTitleFor(type, files, tools[0] || '', node.gist || '', node.turn), 32);
}

const REWORK_RE = /(回到|回退|重写|重做|返工|回滚|重新|退回|上一次|刚才|之前|第\s*\d+\s*轮)/;

function detectReworkTo(active, nodes) {
  if (!Array.isArray(nodes) || nodes.length === 0) return null;
  const text = (active.userTexts || []).join('\n') + '\n' + (active.replyText || '');
  if (!REWORK_RE.test(text)) return null;
  const explicit = text.match(/第\s*(\d+)\s*轮/);
  if (explicit) {
    const turn = Number(explicit[1]);
    if (nodes.some((node) => node.turn === turn)) return turn;
  }
  const currentFiles = new Set();
  for (const tool of active.tools || []) {
    for (const file of filesFromTool(tool.name, tool.argsRaw)) currentFiles.add(file);
  }
  if (currentFiles.size > 0) {
    for (let index = nodes.length - 1; index >= 0; index--) {
      const node = nodes[index];
      if ((node.files || []).some((file) => currentFiles.has(file))) return node.turn;
    }
  }
  return nodes[nodes.length - 1].turn;
}

function classifyTurn(active, reasonKind) {
  const tools = Array.isArray(active.tools) ? active.tools : [];
  const toolCount = tools.length;
  const failCount = tools.filter((tool) => !tool.ok).length;
  const allFailed = toolCount > 0 && failCount === toolCount;
  const names = tools.map((tool) => String(tool.name || '').toLowerCase());
  const hasEdit = names.some((name) => EDIT_TOOLS.has(name));
  const hasRead = names.some((name) => READ_TOOLS.has(name));
  const hasDecide = names.some((name) => DECIDE_TOOLS.has(name));
  const hasDoc = names.some((name) => DOC_TOOLS.has(name));
  const verifyLike = tools.some((tool) => {
    const name = String(tool.name || '').toLowerCase();
    return (name === 'pwsh' || name === 'bash') && VERIFY_RE.test(String(tool.args || ''));
  });

  const replyText = String(active.replyText || '');
  const userText = (active.userTexts || []).join('\n').trim();
  let type;
  let steps;
  let conf = 0.85;

  if (allFailed) {
    type = 'fix';
    steps = 0;
    conf = 0.7;
  } else if (hasEdit) {
    type = 'implement';
    steps = toolCount >= 6 ? 1.5 : 1;
  } else if (verifyLike) {
    type = failCount > 0 ? 'fix' : 'verify';
    steps = failCount > 0 ? 0.5 : 1;
  } else if (hasRead) {
    type = 'explore';
    steps = 0.5;
  } else if (hasDecide) {
    type = 'decide';
    steps = 0.5;
  } else if (hasDoc) {
    type = 'document';
    steps = 1;
  } else if (toolCount === 0 && replyText.trim().length >= 120) {
    type = 'document';
    steps = 1;
    conf = 0.65;
  } else {
    type = 'meta';
    steps = 0;
    conf = 0.6;
  }

  if (reasonKind && reasonKind !== 'completed' && type !== 'fix') {
    type = 'fix';
    steps = Math.min(steps, 0.5);
    conf = Math.min(conf, 0.7);
  }
  steps = clamp(Math.round(steps * 2) / 2, 0, 3);

  const files = [];
  for (const tool of tools) {
    for (const file of filesFromTool(tool.name, tool.argsRaw)) {
      if (!files.includes(file)) files.push(file);
    }
  }

  const tokens = (active.usage.inputTokens || 0) + (active.usage.outputTokens || 0);
  const volume = toolCount + Math.round(tokens / 4000);
  const r = diameterFor(volume);
  const toolSummary = summarizeTools(tools);
  const title = truncate(actionTitleFor(type, files, toolSummary, replyText, active.turn), 32);
  const gist = toolSummary || truncate(replyText.trim(), 60) || '本轮无工具调用';
  const conclusion = truncate(replyText.trim(), 100) || (reasonKind && reasonKind !== 'completed' ? '本轮结束：' + reasonKind : '');
  let risk = '';
  if (allFailed) risk = '本轮工具全部失败';
  else if (failCount > 0) risk = failCount + ' 个工具失败';
  else if (reasonKind && reasonKind !== 'completed') risk = '本轮结束：' + reasonKind;
  const toolDetails = tools.slice(0, 24).map((tool) => ({
    name: String(tool.name || 'unknown'),
    args: truncate(String(tool.args || ''), 120),
    ok: !!tool.ok,
    ms: Number(tool.ms) || 0,
    error: tool.error ? truncate(String(tool.error), 120) : null,
  }));

  return {
    type,
    steps,
    r,
    conf,
    toolCount,
    failCount,
    toolNames: [...new Set(tools.map((tool) => String(tool.name || 'unknown')))].slice(0, 8),
    toolDetails,
    files,
    tokens,
    title,
    gist,
    conclusion,
    risk,
    userText: truncate(userText, 600),
    replyText: truncate(replyText, 1200),
    model: active.model || null,
  };
}

function appendNode(state, event) {
  const turn = event.data && Number.isInteger(event.data.turn) ? event.data.turn : 0;
  const reasonKind = event.data && event.data.reason && typeof event.data.reason.kind === 'string'
    ? event.data.reason.kind
    : 'completed';
  const active = state.active || emptyActive(turn, event.time);
  const nodeId = state.sessionId + ':' + turn;
  if (state.nodes.some((node) => node.id === nodeId)) {
    return { ...state, active: null };
  }
  const facts = classifyTurn(active, reasonKind);
  const previous = state.nodes.length > 0 ? state.nodes[state.nodes.length - 1] : null;
  const manual = manualSession(state.sessionId, false);
  const manualNodes = manual && Array.isArray(manual.nodes) ? manual.nodes : [];
  const lastManual = manualNodes.length > 0
    ? manualNodes.slice().sort((a, b) => Number(a.sortKey) - Number(b.sortKey)).at(-1)
    : null;
  const effectivePrevious = lastManual && (!previous || Number(lastManual.sortKey) > Number(previous.turn))
    ? lastManual
    : previous;
  const previousAnnotation = effectivePrevious ? annotations.get(effectivePrevious.id) : null;
  const previousOverride = effectivePrevious && manual ? manual.overrides[effectivePrevious.id] : null;
  const previousSteps = previousOverride && Number.isFinite(previousOverride.steps)
    ? previousOverride.steps
    : previousAnnotation && Number.isFinite(previousAnnotation.steps)
      ? previousAnnotation.steps
      : effectivePrevious
        ? Number(effectivePrevious.steps) || 0
        : 0;
  const y = effectivePrevious
    ? Number(effectivePrevious.y) + Number(effectivePrevious.r) + GAP + STEP_PX * previousSteps + facts.r
    : TOP;
  const layout = { x: 0, y, r: facts.r, type: facts.type, steps: facts.steps };
  const reworkTo = detectReworkTo(active, state.nodes);
  const node = {
    id: nodeId,
    turn,
    x: layout.x,
    y: layout.y,
    r: layout.r,
    type: layout.type,
    steps: layout.steps,
    drift: 0,
    title: facts.title,
    gist: facts.gist,
    conclusion: facts.conclusion,
    risk: facts.risk,
    userText: facts.userText,
    replyText: facts.replyText,
    toolCount: facts.toolCount,
    failCount: facts.failCount,
    toolNames: facts.toolNames,
    toolDetails: facts.toolDetails,
    files: facts.files,
    tokens: facts.tokens,
    conf: facts.conf,
    model: facts.model,
    reason: reasonKind,
    endedAt: event.time,
    // Filled asynchronously by the M2 annotator. null = rules only.
    annotation: null,
    reworkTo,
  };
  const next = {
    ...state,
    nodes: [...state.nodes, node],
    layout: { ...state.layout, [nodeId]: layout },
    active: null,
  };
  persistSession(next);
  queueAnnotation({
    sessionId: state.sessionId,
    nodeId,
    turn,
    history: state.nodes.slice(-8).map((item) => item.turn + ':' + item.title).join(' | '),
    userText: facts.userText,
    replyText: facts.replyText,
    toolCount: facts.toolCount,
    failCount: facts.failCount,
    toolNames: facts.toolNames,
    files: facts.files,
    tokens: facts.tokens,
    reason: reasonKind,
    rule: {
      type: facts.type,
      steps: facts.steps,
      title: facts.title,
      gist: facts.gist,
      conclusion: facts.conclusion,
      risk: facts.risk,
      confidence: facts.conf,
      remaining: null,
      reworkTo,
    },
  });
  return next;
}

function ruleAnnotation(entry, error) {
  return {
    source: 'rules',
    type: entry.rule.type,
    steps: entry.rule.steps,
    title: entry.rule.title,
    gist: entry.rule.gist,
    conclusion: entry.rule.conclusion,
    risk: entry.rule.risk,
    confidence: entry.rule.confidence,
    remaining: null,
    reworkTo: Number.isInteger(entry.rule.reworkTo) ? entry.rule.reworkTo : null,
    error: truncate(String(error || ''), 120),
  };
}

function parseAnnotation(text, entry) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON object');
  const raw = JSON.parse(text.slice(start, end + 1));
  if (!raw || !ANNOTATION_TYPES.has(raw.type)) throw new Error('invalid type');
  const steps = Number(raw.steps);
  if (!Number.isFinite(steps) || steps < 0 || steps > 3) throw new Error('invalid steps');
  const title = String(raw.title || '').trim();
  const gist = String(raw.gist || '').trim();
  if (!title || !gist) throw new Error('title/gist required');
  const confidence = Number.isFinite(Number(raw.confidence))
    ? clamp(Number(raw.confidence), 0, 1)
    : 0.6;
  const remaining = raw.remaining === null || raw.remaining === undefined
    ? null
    : (Number.isFinite(Number(raw.remaining)) ? clamp(Math.round(Number(raw.remaining) * 2) / 2, 0, 3) : null);
  const reworkTo = Number.isInteger(raw.reworkTo) && raw.reworkTo > 0 && raw.reworkTo < entry.turn
    ? raw.reworkTo
    : null;
  return {
    source: 'llm',
    type: raw.type,
    steps: Math.round(steps * 2) / 2,
    title: truncate(title, 40),
    gist: truncate(gist, 90),
    conclusion: truncate(String(raw.conclusion || ''), 140),
    risk: truncate(String(raw.risk || ''), 80),
    confidence,
    remaining,
    reworkTo,
  };
}

function annotationPrompt(entry) {
  const system = [
    'You are the semantic annotation layer of Supervisor, a project progress tree.',
    'You receive facts from one completed agent turn. Output ONLY one JSON object, no markdown, no prose.',
    'Schema:',
    '{"type":"explore|implement|verify|fix|refactor|document|meta|decide","steps":0..3,"title":"...","gist":"...","conclusion":"...","risk":"...","confidence":0..1,"remaining":0..3|null,"reworkTo":turn|null}',
    'steps must be a multiple of 0.5. remaining is your estimate of the steps still needed to the overall goal.',
    'reworkTo is an earlier turn number only when this turn explicitly returns to that earlier work; otherwise null.',
    'Be terse, factual, and do not invent files or tools. The rule baseline is only a hint.',
  ].join('\n');
  const user = [
    'Turn: ' + entry.turn,
    'Goal/history: ' + truncate(entry.history || 'none', 600),
    'User: ' + truncate(entry.userText || '', 600),
    'Assistant: ' + truncate(entry.replyText || '', 1200),
    'Tools: ' + truncate((entry.toolNames || []).join(', ') || 'none', 300) + ' (count=' + entry.toolCount + ', failed=' + entry.failCount + ')',
    'Files: ' + truncate((entry.files || []).join(', ') || 'none', 400),
    'Tokens: ' + entry.tokens,
    'Rule baseline: type=' + entry.rule.type + ', steps=' + entry.rule.steps + ', title=' + truncate(entry.rule.title, 80),
  ].join('\n');
  return { system, user };
}

function commitAnnotation(entry, annotation) {
  if (annotations.has(entry.nodeId)) return;
  annotations.set(entry.nodeId, annotation);
  viewRevision += 1;
  const session = layoutStore.sessions[entry.sessionId];
  if (session) {
    const node = (session.nodes || []).find((item) => item.id === entry.nodeId);
    if (node) {
      node.annotation = annotation;
      if (Number.isFinite(annotation.steps)) node.steps = annotation.steps;
      if (Number.isFinite(annotation.reworkTo)) node.reworkTo = annotation.reworkTo;
    }
    const layout = session.layout && session.layout[entry.nodeId];
    if (layout) {
      layout.type = annotation.type || layout.type;
      if (Number.isFinite(annotation.steps)) layout.steps = annotation.steps;
    }
    session.updatedAt = Date.now();
  }
  writeLayoutStore('annotation ' + entry.nodeId);
  log('annotation ' + entry.nodeId + ' source=' + annotation.source + ' type=' + annotation.type +
    ' steps=' + annotation.steps + (annotation.reworkTo ? ' reworkTo=' + annotation.reworkTo : '') +
    (annotation.error ? ' error=' + annotation.error : ''));
}

async function annotateTurn(entry) {
  const runtime = annotationRuntime;
  if (!runtime || !runtime.llm) {
    commitAnnotation(entry, ruleAnnotation(entry, 'llm service unavailable'));
    return;
  }
  let selection = null;
  try {
    selection = runtime.defaultModel && runtime.defaultModel.currentSelection();
  } catch (error) {
    commitAnnotation(entry, ruleAnnotation(entry, 'model selection error'));
    return;
  }
  if (!selection || !selection.provider || !selection.model) {
    commitAnnotation(entry, ruleAnnotation(entry, 'no default model selection'));
    return;
  }
  const { system, user } = annotationPrompt(entry);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ANNOTATION_TIMEOUT_MS);
  const startedAt = Date.now();
  let text = '';
  let finishKind = 'missing';
  let failure = '';
  log('annotate start ' + entry.nodeId + ' model=' + selection.provider + '/' + selection.model);
  try {
    for await (const chunk of runtime.llm.stream({
      provider: selection.provider,
      model: selection.model,
      reasoningEffort: selection.reasoningEffort,
      system,
      messages: [{ role: 'user', content: [{ type: 'text', text: user }] }],
      maxTokens: ANNOTATION_MAX_TOKENS,
      temperature: 0.2,
      signal: controller.signal,
      sessionId: entry.sessionId,
    })) {
      if (chunk.type === 'text-delta') {
        text += chunk.text;
      } else if (chunk.type === 'finish') {
        finishKind = chunk.reason && chunk.reason.kind ? chunk.reason.kind : 'unknown';
        if (chunk.reason && chunk.reason.kind === 'error') {
          failure = (chunk.reason.failure && (chunk.reason.failure.code || chunk.reason.failure.message)) || 'stream error';
        } else if (chunk.reason && chunk.reason.kind === 'aborted') {
          failure = 'aborted';
        }
        break;
      }
    }
  } catch (error) {
    finishKind = 'error';
    failure = error && (error.code || error.message) ? String(error.code || error.message) : 'llm exception';
  } finally {
    clearTimeout(timer);
  }
  if (finishKind !== 'stop') {
    commitAnnotation(entry, ruleAnnotation(entry, failure || ('finish=' + finishKind)));
    return;
  }
  try {
    const annotation = parseAnnotation(text, entry);
    annotation.provider = selection.provider;
    annotation.model = selection.model;
    annotation.durationMs = Date.now() - startedAt;
    commitAnnotation(entry, annotation);
  } catch (error) {
    commitAnnotation(entry, ruleAnnotation(entry, error && error.message ? error.message : 'invalid annotation'));
  }
}

function queueAnnotation(entry) {
  if (!annotationRuntime) return;
  if (annotations.has(entry.nodeId)) return;
  annotationQueue = annotationQueue
    .then(() => annotateTurn(entry))
    .catch((error) => {
      log('annotation queue error ' + entry.nodeId + ': ' + (error && error.message ? error.message : String(error)));
      commitAnnotation(entry, ruleAnnotation(entry, 'annotation queue error'));
    });
}

// Annotate the stored nodes that predate M2, so the canvas stops showing the
// user's raw prompt as the node title. The rule action title is used in the
// request and remains the instant fallback; each node is annotated only once.
function backfillAnnotations() {
  if (!annotationRuntime) return;
  let queued = 0;
  for (const [sessionId, session] of Object.entries(layoutStore.sessions)) {
    const nodes = Array.isArray(session.nodes) ? session.nodes : [];
    for (let index = 0; index < nodes.length; index++) {
      const node = nodes[index];
      if (!node || !node.id) continue;
      const existing = annotations.get(node.id);
      if (existing) {
        // A rule annotation carrying an error is a transient fallback (usually
        // max-tokens); retry it with the larger annotation budget. A rule
        // annotation without an error is an intentional final fallback.
        if (existing.source === 'rules' && existing.error) {
          annotations.delete(node.id);
        } else {
          continue;
        }
      }
      queueAnnotation({
        sessionId,
        nodeId: node.id,
        turn: node.turn,
        history: nodes.slice(Math.max(0, index - 8), index)
          .map((item) => item.turn + ':' + actionTitleFromNode(item)).join(' | '),
        userText: node.userText || '',
        replyText: node.replyText || '',
        toolCount: Number(node.toolCount) || 0,
        failCount: Number(node.failCount) || 0,
        toolNames: Array.isArray(node.toolNames) ? node.toolNames : [],
        files: Array.isArray(node.files) ? node.files : [],
        tokens: Number(node.tokens) || 0,
        reason: node.reason || 'completed',
        rule: {
          type: node.type || 'meta',
          steps: Number(node.steps) || 0,
          title: actionTitleFromNode(node),
          gist: node.gist || '',
          conclusion: node.conclusion || '',
          risk: node.risk || '',
          confidence: Number.isFinite(node.conf) ? node.conf : 0.6,
          remaining: null,
          reworkTo: Number.isInteger(node.reworkTo) ? node.reworkTo : null,
        },
      });
      queued += 1;
    }
  }
  if (queued > 0) log('backfill queued=' + queued + ' annotations=' + annotations.size);
}

function applyEvent(state, event) {
  switch (event.type) {
    case 'turn/start':
      return { ...state, active: emptyActive(event.data && event.data.turn, event.time) };

    case 'user/message': {
      if (!event.data || !event.data.source || event.data.source.kind !== 'user') return state;
      const text = textOf(event.data);
      if (!text.trim()) return state;
      const active = state.active || emptyActive(0, event.time);
      return { ...state, active: { ...active, userTexts: [...active.userTexts, text] } };
    }

    case 'assistant/message': {
      const active = state.active || emptyActive(0, event.time);
      const text = textOf(event.data && event.data.message);
      const usage = (event.data && event.data.usage) || {};
      const nextUsage = {
        inputTokens: active.usage.inputTokens + (usage.inputTokens || 0),
        outputTokens: active.usage.outputTokens + (usage.outputTokens || 0),
        cacheReadTokens: active.usage.cacheReadTokens + (usage.cacheReadTokens || 0),
        cacheWriteTokens: active.usage.cacheWriteTokens + (usage.cacheWriteTokens || 0),
        totalTokens: active.usage.totalTokens + (usage.totalTokens || (usage.inputTokens || 0) + (usage.outputTokens || 0)),
      };
      const source = event.data && event.data.message && event.data.message.source;
      const model = source && source.kind === 'model'
        ? { provider: source.provider, model: source.model }
        : active.model;
      return {
        ...state,
        active: {
          ...active,
          replyText: text.trim() || active.replyText,
          usage: nextUsage,
          model,
        },
      };
    }

    case 'tool/call': {
      const active = state.active || emptyActive(0, event.time);
      const callId = event.data ? String(event.data.callId) : '';
      if (!callId || active.tools.some((tool) => tool.callId === callId)) return state;
      return {
        ...state,
        active: {
          ...active,
          tools: [...active.tools, {
            callId,
            name: event.data && event.data.name ? String(event.data.name) : 'unknown',
            args: argSummary(event.data && event.data.arguments),
            argsRaw: event.data && typeof event.data.arguments === 'string' ? event.data.arguments : '',
            startedAt: event.time,
            ok: true,
            ms: 0,
            error: null,
          }],
        },
      };
    }

    case 'tool/result': {
      const active = state.active;
      if (!active) return state;
      const message = event.data && event.data.message;
      const callId = message && message.toolCallId ? String(message.toolCallId) : '';
      const isError = !!(message && message.isError);
      const error = event.data && event.data.error
        ? String(event.data.error.code || event.data.error.name || 'error')
        : null;
      let tools = active.tools.map((tool) => (
        tool.callId === callId
          ? { ...tool, ok: !isError, ms: Math.max(0, event.time - tool.startedAt), error: isError ? error : null }
          : tool
      ));
      if (callId && !tools.some((tool) => tool.callId === callId)) {
        tools = [...tools, {
          callId,
          name: 'unknown',
          args: '',
          argsRaw: '',
          startedAt: event.time,
          ok: !isError,
          ms: 0,
          error: isError ? error : null,
        }];
      }
      return { ...state, active: { ...active, tools } };
    }

    case 'request/context': {
      if (!state.active) return state;
      return {
        ...state,
        active: {
          ...state.active,
          model: { provider: event.data.provider, model: event.data.model },
        },
      };
    }

    case 'turn/end':
      return appendNode(state, event);

    default:
      return state;
  }
}

function nodeSummary(node) {
  if (!node) return null;
  const annotation = annotations.get(node.id);
  return {
    id: node.id,
    turn: node.turn,
    type: annotation ? annotation.type : node.type,
    steps: annotation && Number.isFinite(annotation.steps) ? annotation.steps : node.steps,
    x: node.x,
    y: node.y,
    r: Number(node.r.toFixed(2)),
    tools: node.toolCount,
    failed: node.failCount,
    tokens: node.tokens,
    title: annotation ? annotation.title : actionTitleFromNode(node),
    gist: annotation ? annotation.gist : node.gist,
    source: annotation ? annotation.source : 'rules',
    reworkTo: annotation && Number.isInteger(annotation.reworkTo) ? annotation.reworkTo : null,
    files: node.files,
  };
}

function viewSummary(state) {
  return {
    sessionId: state.sessionId,
    goal: state.nodes.length > 0 ? state.nodes[0].userText : '',
    nodes: state.nodes.slice(-8).map(nodeSummary),
  };
}

// Client-visible view. M2 overlays the persisted annotation on the frozen
// rule node; x/y/r never change. The cache is invalidated by viewRevision so
// an annotation can be published on the next projection change/refresh.
const viewCache = new WeakMap();

function viewFor(state) {
  const cached = viewCache.get(state.nodes);
  if (cached && cached.revision === viewRevision) return cached.view;
  const manual = manualSession(state.sessionId, false);
  const overrides = manual ? manual.overrides : {};
  const manualNodes = manual && Array.isArray(manual.nodes) ? manual.nodes : [];
  const sortKey = (node) => (node.manual ? Number(node.sortKey) || 0 : Number(node.turn) || 0);
  const combined = [...state.nodes, ...manualNodes].sort((a, b) => {
    const ak = sortKey(a);
    const bk = sortKey(b);
    if (ak !== bk) return ak - bk;
    return String(a.id).localeCompare(String(b.id));
  });
  const hasManual = manualNodes.length > 0 || Object.keys(overrides).length > 0;
  let y = combined.length > 0 ? Number(combined[0].y) || TOP : TOP;
  const nodes = combined.map((node, index) => {
    if (index > 0) {
      const previous = combined[index - 1];
      const previousOverride = overrides[previous.id];
      const previousAnnotation = annotations.get(previous.id);
      const previousSteps = previousOverride && Number.isFinite(previousOverride.steps)
        ? previousOverride.steps
        : previousAnnotation && Number.isFinite(previousAnnotation.steps)
          ? previousAnnotation.steps
          : Number(previous.steps) || 0;
      y = y + Number(previous.r) + GAP + STEP_PX * previousSteps + Number(node.r);
    } else {
      y = Number(node.y) || TOP;
    }
    const override = overrides[node.id];
    const annotation = annotations.get(node.id);
    const type = (override && override.type) || (annotation && annotation.type) || node.type;
    const steps = override && Number.isFinite(override.steps)
      ? override.steps
      : annotation && Number.isFinite(annotation.steps)
        ? annotation.steps
        : Number(node.steps) || 0;
    const title = (override && override.title) || (annotation && annotation.title) || (node.manual ? node.title : actionTitleFromNode(node));
    const note = override && typeof override.note === 'string' ? override.note : (node.note || '');
    return {
      ...node,
      type,
      steps,
      title,
      gist: (annotation && annotation.gist) || node.gist,
      conclusion: (annotation && annotation.conclusion) || node.conclusion,
      risk: (annotation && annotation.risk) || node.risk,
      conf: annotation && Number.isFinite(annotation.confidence) ? annotation.confidence : node.conf,
      reworkTo: annotation && Number.isInteger(annotation.reworkTo) ? annotation.reworkTo : (node.reworkTo ?? null),
      note,
      manual: !!node.manual,
      annotationSource: node.manual ? 'manual' : (annotation ? annotation.source : (override ? 'manual' : 'rules')),
      annotation: annotation || null,
      y: hasManual ? y : node.y,
      status: index >= combined.length - 3 ? 'active' : 'archived',
    };
  });
  let remaining = null;
  for (let index = nodes.length - 1; index >= 0; index--) {
    const annotation = annotations.get(nodes[index].id);
    if (annotation && Number.isFinite(annotation.remaining)) {
      remaining = annotation.remaining;
      break;
    }
  }
  const firstText = state.nodes.length > 0 ? String(state.nodes[0].userText || '') : '';
  const goal = truncate(firstText.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || '当前会话', 160);
  const view = {
    version: 1,
    sessionId: state.sessionId,
    goal,
    remaining,
    nodes,
  };
  viewCache.set(state.nodes, { revision: viewRevision, view });
  return view;
}

function logEvent(state, event) {
  const sid = state.sessionId;
  const turn = state.active ? state.active.turn : (event.data && event.data.turn) || '?';
  switch (event.type) {
    case 'turn/start':
      log('fold ' + sid + ' turn/start turn=' + turn);
      break;
    case 'user/message':
      log('fold ' + sid + ' user/message turn=' + turn + ' text="' + truncate(textOf(event.data), 60) + '"');
      break;
    case 'assistant/message': {
      const usage = (event.data && event.data.usage) || {};
      log('fold ' + sid + ' assistant/message turn=' + turn + ' in=' + (usage.inputTokens || 0) + ' out=' + (usage.outputTokens || 0));
      break;
    }
    case 'tool/call':
      log('fold ' + sid + ' tool/call turn=' + turn + ' name=' + (event.data && event.data.name) + ' args=' + truncate(event.data && event.data.arguments, 70));
      break;
    case 'tool/result': {
      const message = event.data && event.data.message;
      log('fold ' + sid + ' tool/result turn=' + turn + ' call=' + (message && message.toolCallId) + ' error=' + !!(message && message.isError));
      break;
    }
    case 'turn/end': {
      const node = state.nodes[state.nodes.length - 1];
      log('turn/end ' + sid + ' turn=' + turn + ' node=' + JSON.stringify(nodeSummary(node)));
      log('VIEW ' + JSON.stringify(viewSummary(state)));
      break;
    }
    default:
      break;
  }
}

function projectionDefinition() {
  return {
    key: KEY,
    stateVersion: 1,
    stateSchema: anySchema,
    init(header) {
      const stored = layoutStore.sessions[header.id];
      const nodes = stored && Array.isArray(stored.nodes) ? stored.nodes : [];
      const layout = stored && stored.layout && typeof stored.layout === 'object' ? stored.layout : {};
      log('init ' + header.id + ' (wire: supervisor; storedNodes=' + nodes.length + ')');
      return {
        sessionId: header.id,
        nodes,
        active: null,
        layout,
      };
    },
    apply(state, event) {
      const next = applyEvent(state, event);
      if (next !== state) logEvent(next, event);
      return next;
    },
    wire: {
      viewSchema: anySchema,
      view: viewFor,
      summary: false,
    },
  };
}

function manualJson(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function manualSortKey(node) {
  return node.manual ? Number(node.sortKey) || 0 : Number(node.turn) || 0;
}

function handleManualApi(body) {
  const action = body && body.action;
  const sessionId = body && body.sessionId ? String(body.sessionId) : '';
  if (!sessionId) return { status: 400, payload: { ok: false, error: 'sessionId required' } };
  const manual = manualSession(sessionId, true);
  const session = layoutStore.sessions[sessionId] || { nodes: [], layout: {} };
  const stateNodes = Array.isArray(session.nodes) ? session.nodes : [];

  if (action === 'insert') {
    const type = ANNOTATION_TYPES.has(body.type) ? body.type : 'decide';
    const title = truncate(String(body.title || '线下确认需求').trim() || '线下确认需求', 60);
    const note = truncate(String(body.note || ''), 4000);
    const combined = [...stateNodes, ...manual.nodes].sort((a, b) => manualSortKey(a) - manualSortKey(b));
    const last = combined.length > 0 ? combined[combined.length - 1] : null;
    const lastOverride = last ? manual.overrides[last.id] : null;
    const lastAnnotation = last ? annotations.get(last.id) : null;
    const lastSteps = lastOverride && Number.isFinite(lastOverride.steps)
      ? lastOverride.steps
      : lastAnnotation && Number.isFinite(lastAnnotation.steps)
        ? lastAnnotation.steps
        : last
          ? Number(last.steps) || 0
          : 0;
    const r = 9;
    const y = last ? Number(last.y) + Number(last.r) + GAP + STEP_PX * lastSteps + r : TOP;
    const stateLastTurn = stateNodes.length > 0 ? Number(stateNodes[stateNodes.length - 1].turn) : -1;
    const manualLastSort = manual.nodes.length > 0
      ? Math.max(...manual.nodes.map((node) => Number(node.sortKey) || 0))
      : -1;
    const sortKey = Math.max(stateLastTurn, manualLastSort) + 0.1;
    const node = {
      id: sessionId + ':manual:' + Date.now(),
      turn: Math.max(0, stateLastTurn + 1),
      x: 0,
      y,
      r,
      type,
      steps: 0,
      drift: 0,
      title,
      gist: '人工插入 · ' + type,
      conclusion: '',
      risk: '',
      userText: '',
      replyText: '',
      toolCount: 0,
      failCount: 0,
      toolNames: [],
      toolDetails: [],
      files: [],
      tokens: 0,
      conf: 1,
      model: null,
      reason: 'manual',
      endedAt: Date.now(),
      annotation: null,
      reworkTo: null,
      note,
      manual: true,
      sortKey,
      createdAt: Date.now(),
    };
    manual.nodes.push(node);
    viewRevision += 1;
    writeLayoutStore('manual insert ' + node.id);
    log('manual insert ' + node.id + ' type=' + type + ' title=' + title);
    return { status: 200, payload: { ok: true, nodeId: node.id, node } };
  }

  if (action === 'edit') {
    const nodeId = body.nodeId ? String(body.nodeId) : '';
    if (!nodeId) return { status: 400, payload: { ok: false, error: 'nodeId required' } };
    const override = manual.overrides[nodeId] || {};
    if (body.type !== undefined) {
      if (!ANNOTATION_TYPES.has(body.type)) return { status: 400, payload: { ok: false, error: 'invalid type' } };
      override.type = body.type;
    }
    if (body.steps !== undefined) {
      const steps = Number(body.steps);
      if (!Number.isFinite(steps) || steps < 0 || steps > 3) {
        return { status: 400, payload: { ok: false, error: 'steps must be 0..3' } };
      }
      override.steps = Math.round(steps * 2) / 2;
    }
    if (body.title !== undefined) override.title = truncate(String(body.title), 80);
    if (body.note !== undefined) override.note = truncate(String(body.note), 4000);
    override.updatedAt = Date.now();
    manual.overrides[nodeId] = override;
    viewRevision += 1;
    writeLayoutStore('manual edit ' + nodeId);
    log('manual edit ' + nodeId + ' type=' + (override.type || '-') + ' steps=' + (override.steps ?? '-'));
    return { status: 200, payload: { ok: true, nodeId, override } };
  }

  return { status: 400, payload: { ok: false, error: 'unknown action' } };
}

function registerManualApi(webServer) {
  return webServer.register({
    kind: 'exact',
    path: '/supervisor/api',
    handler: async (req, res) => {
      const send = (payload, status = 200) => {
        res.statusCode = status;
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(payload));
      };
      if (req.method !== 'POST') {
        send({ ok: false, error: 'POST only' }, 405);
        return;
      }
      let raw = '';
      try {
        for await (const chunk of req) raw += chunk;
      } catch {
        send({ ok: false, error: 'read failed' }, 400);
        return;
      }
      let body;
      try {
        body = JSON.parse(raw || '{}');
      } catch {
        send({ ok: false, error: 'invalid JSON' }, 400);
        return;
      }
      try {
        const result = handleManualApi(body);
        send(result.payload, result.status);
      } catch (error) {
        log('manual api failed: ' + (error && error.message ? error.message : String(error)));
        send({ ok: false, error: 'manual api failed' }, 500);
      }
    },
  });
}

export async function apply(ctx) {
  const defaultModel = typeof ctx.get === 'function' ? ctx.get('agentDefaultModel') : undefined;
  annotationRuntime = {
    llm: ctx.llm,
    defaultModel,
  };
  log('m2 start: annotation runtime ready; llm=' + !!ctx.llm + ' defaultModel=' + !!(defaultModel && defaultModel.currentSelection));
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => {
      annotationRuntime = null;
    }, 'supervisor: m2 annotation runtime');
  }
  log('step-3 start: loading layout + registering projection; layout=' + LAYOUT_FILE);
  await loadLayoutStore();
  try {
    await ctx.sessionProjections.register(projectionDefinition());
    log('step-3 projection registered (wire: supervisor; real-only client; M2 annotations)');
    backfillAnnotations();
  } catch (error) {
    log('step-3 projection registration FAILED: ' + (error && error.message ? error.message : String(error)));
    console.error('[supervisor] projection registration failed', error);
    throw error;
  }
  if (ctx.webServer && typeof ctx.webServer.register === 'function') {
    ctx.effect(() => registerManualApi(ctx.webServer), 'supervisor: M4 manual api');
    log('m4 manual api registered: /supervisor/api');
  } else {
    log('m4 manual api unavailable: webServer missing');
  }
}
