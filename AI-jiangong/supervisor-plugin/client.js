/**
 * Supervisor — M0 client half.
 *
 * M0.2 visual pivot: a fixed cosmic instrument panel. No light/dark theme
 * switching on this surface. A cached night-sky nebula, 240 independently
 * breathing stars, energy-core nodes, and a radar-lighthouse goal anchor.
 *
 * Performance chassis (ahead of M3):
 *   - star positions are generated once per resize and never recalculated
 *     per frame; each frame only updates alpha with one sin() per star,
 *   - star sprites are pre-rendered offscreen (no per-frame gradients),
 *   - the nebula background is cached offscreen,
 *   - pointer/wheel input lives in refs and is consumed once per RAF,
 *   - node glow uses shadowBlur at rest and sheds it during drag/zoom.
 *
 * M3 adds the full LOD ladder, drawer, collapse, icons and heavier
 * interactions on top of this chassis; do not move those concerns down here.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-supervisor',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useRef, useState } = React;

    // ─────────────────────────────────────────────────────────────────────
    // Constants: fixed cosmic palette, no theme switching
    // ─────────────────────────────────────────────────────────────────────
    const NS = 'supervisor';
    const PLUGIN_ID = '@local/dsh-supervisor';
    const KIND = 'supervisor';
    const TAU = Math.PI * 2;

    const STEP_PX = 50;
    const GAP = 10;
    const TOP = 96;
    const MIN_R = 8;
    const MAX_R = 22;
    const STAR_COUNT = 240;

    const PAL = {
      gold: '#FFD166',
      rework: '#FFB347',
      dead: '#4A5260',
      label: '#DCE7F8',
      labelDim: '#8FA2C4',
      starColors: ['#9CC4FF', '#C3A6FF', '#FFE2A8', '#E8F1FF'],
    };

    const TYPES = {
      explore: { zh: '探索', en: 'Explore', color: '#7C6CF0' },
      implement: { zh: '实现', en: 'Implement', color: '#3B9DF8' },
      verify: { zh: '验证', en: 'Verify', color: '#22C08A' },
      fix: { zh: '修复', en: 'Fix', color: '#F2A03D' },
      refactor: { zh: '重构', en: 'Refactor', color: '#9AA3B2' },
      document: { zh: '文档', en: 'Document', color: '#C07CE8' },
      meta: { zh: '元讨论', en: 'Meta', color: '#6B7280' },
      decide: { zh: '决策', en: 'Decide', color: '#D96A8B' },
    };

    const DICT = {
      zh: {
        title: '监工',
        open: '打开监工',
        short: '监工',
        goalFallback: '当前会话',
        remainingPending: '剩余 · 待 M2',
        remainingValue: '剩余 {n} 步',
        tools: '工具',
        bridgeWaiting: '正在连接真实投影…',
        bridgeEmpty: '等待第一轮 · 发送一条消息开始生长',
        bridgeError: '真实投影不可用 · 请检查 Host 后刷新',
        jumpToChat: '回到对话原文',
        jumpFailed: '未定位到对话原文（可能尚未加载）',
        userText: '你的原话',
        replyText: '本轮回复',
        confidence: '置信度',
        clickDetail: '点击查看详情',
        sourceAI: 'AI 评注',
        sourceRules: '规则评注',
        sourceManual: '人工',
        nodeEdit: '编辑节点',
        insertNode: '插入人工节点',
        insertDefault: '线下确认需求',
        manualTitle: '标题',
        manualType: '类型',
        manualNote: '备注（Markdown）',
        insert: '插入',
        cancel: '取消',
        note: '我的备注',
        notePlaceholder: '写 Markdown 备注…',
        save: '保存',
        saved: '已保存',
        statsTurns: '轮数',
        statsSteps: '步数',
        statsSuccess: '成功率',
        statsCost: 'Token 成本',
        exportPng: '导出高清长图',
        exportCycle: '导出 cycle.json',
        exportReport: '导出 report.md',
        focus: '聚焦当前',
        focusExit: '退出聚焦',
        fit: '整树',
        achieve: '达成',
        export: '导出',
        close: '关闭',
        canvasAria: 'Supervisor 进度树画布',
        type: '类型',
        'type.explore': '探索',
        'type.implement': '实现',
        'type.verify': '验证',
        'type.fix': '修复',
        'type.refactor': '重构',
        'type.document': '文档',
        'type.meta': '元讨论',
        'type.decide': '决策',
        turn: '轮次',
        steps: '步',
        conclusion: '结论',
        risk: '风险',
        artifacts: '产物',
        files: '文件',
        commits: '提交',
        dead: '死枝 · 已被回溯',
        focusHint: '滚轮缩放 · 拖拽平移 · 点击节点聚焦',
        goalLabel: '目标 · ',
        rework: '返工 · 回到第 {n} 轮',
        drift: '偏离 · 横向游走',
        deadBranch: '死枝 · 已回滚',
        milestone: '步',
      },
      en: {
        title: 'Supervisor',
        open: 'Open supervisor',
        short: 'Supervise',
        goalFallback: 'Current session',
        remainingPending: 'Remaining · M2 pending',
        remainingValue: 'Remaining {n} steps',
        tools: 'tools',
        bridgeWaiting: 'Connecting to the real projection…',
        bridgeEmpty: 'Waiting for the first turn · send a message to grow the tree',
        bridgeError: 'Real projection unavailable · check the Host and refresh',
        jumpToChat: 'Back to conversation',
        jumpFailed: 'Could not locate the conversation message (it may not be loaded)',
        userText: 'Your message',
        replyText: 'Turn reply',
        confidence: 'Confidence',
        clickDetail: 'Click for details',
        sourceAI: 'AI annotation',
        sourceRules: 'Rule annotation',
        sourceManual: 'Manual',
        nodeEdit: 'Edit node',
        insertNode: 'Insert manual node',
        insertDefault: 'Confirm requirements offline',
        manualTitle: 'Title',
        manualType: 'Type',
        manualNote: 'Note (Markdown)',
        insert: 'Insert',
        cancel: 'Cancel',
        note: 'My note',
        notePlaceholder: 'Write a Markdown note…',
        save: 'Save',
        saved: 'Saved',
        statsTurns: 'Turns',
        statsSteps: 'Steps',
        statsSuccess: 'Success',
        statsCost: 'Token cost',
        exportPng: 'Export long PNG',
        exportCycle: 'Export cycle.json',
        exportReport: 'Export report.md',
        focus: 'Focus current',
        focusExit: 'Exit focus',
        fit: 'Whole tree',
        achieve: 'Achievement',
        export: 'Export',
        close: 'Close',
        canvasAria: 'Supervisor progress tree canvas',
        type: 'Type',
        'type.explore': 'Explore',
        'type.implement': 'Implement',
        'type.verify': 'Verify',
        'type.fix': 'Fix',
        'type.refactor': 'Refactor',
        'type.document': 'Document',
        'type.meta': 'Meta',
        'type.decide': 'Decide',
        turn: 'Turn',
        steps: 'steps',
        conclusion: 'Conclusion',
        risk: 'Risk',
        artifacts: 'Artifacts',
        files: 'files',
        commits: 'commits',
        dead: 'Dead branch · rolled back',
        focusHint: 'Wheel to zoom · drag to pan · click a node to focus',
        goalLabel: 'Goal · ',
        rework: 'Rework · back to turn {n}',
        drift: 'Drift · lateral walk',
        deadBranch: 'Dead branch · rolled back',
        milestone: 'steps',
      },
    };

    // ─────────────────────────────────────────────────────────────────────
    // Small helpers
    // ─────────────────────────────────────────────────────────────────────
    const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
    const easeOutBack = (t) => {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    };

    function rgba(hex, alpha) {
      const s = hex.replace('#', '');
      const n = parseInt(s.length === 3 ? s.split('').map((c) => c + c).join('') : s, 16);
      const r = (n >> 16) & 255;
      const g = (n >> 8) & 255;
      const b = n & 255;
      return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
    }

    /** Add alpha to either a hex or an rgb()/rgba() string. */
    function withAlpha(color, alpha) {
      if (!color) return 'rgba(0,0,0,0)';
      if (color.charAt(0) === '#') return rgba(color, alpha);
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(color);
      if (m) return 'rgba(' + m[1] + ',' + m[2] + ',' + m[3] + ',' + alpha + ')';
      return color;
    }

    function mixHex(a, b, t) {
      const pa = parseInt(a.replace('#', ''), 16);
      const pb = parseInt(b.replace('#', ''), 16);
      const ch = (shift) => Math.round((((pa >> shift) & 255) * (1 - t)) + (((pb >> shift) & 255) * t));
      return 'rgb(' + ch(16) + ',' + ch(8) + ',' + ch(0) + ')';
    }

    function typeColor(type) {
      return (TYPES[type] || TYPES.meta).color;
    }

    const COST_PER_MILLION_TOKENS = 0.28;

    function computeStats(nodes, remaining) {
      const list = Array.isArray(nodes) ? nodes : [];
      const nonManual = list.filter((node) => !node.manual);
      const turns = nonManual.length;
      const steps = list.reduce((sum, node) => sum + (Number(node.steps) || 0), 0);
      const completed = nonManual.filter((node) => node.reason === 'completed').length;
      const success = turns > 0 ? completed / turns : 0;
      const tokens = list.reduce((sum, node) => sum + (Number(node.tokens) || 0), 0);
      const cost = (tokens / 1000000) * COST_PER_MILLION_TOKENS;
      const reworks = list.filter((node) => Number.isInteger(node.reworkTo)).length;
      const rem = Number.isFinite(remaining) ? remaining : null;
      const attainment = rem !== null && steps + rem > 0
        ? steps / (steps + rem)
        : (turns > 0 ? 1 : 0);
      return { turns, steps, success, tokens, cost, reworks, remaining: rem, attainment };
    }

    function fmtTokens(n) {
      if (!n) return '0';
      if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k';
      return String(n);
    }

    function truncate(g, text, maxWidth) {
      if (g.measureText(text).width <= maxWidth) return text;
      let s = text;
      while (s.length > 1 && g.measureText(s + '…').width > maxWidth) s = s.slice(0, -1);
      return s + '…';
    }

    /** Rounded-rect path without depending on ctx.roundRect. */
    function roundRectPath(ctx, x, y, w, h, r) {
      const rr = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + w, y, x + w, y + h, rr);
      ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr);
      ctx.arcTo(x, y, x + w, y, rr);
      ctx.closePath();
    }

    // ─────────────────────────────────────────────────────────────────────
    function emptyScene() {
      return {
        nodes: [],
        byId: new Map(),
        edges: [],
        reworks: [],
        milestones: [],
        lastMain: null,
        anchor: null,
        goal: '',
        remaining: null,
        sessionId: null,
      };
    }

    // Read-only bridge from the Host wire view to the same scene shape the
    // renderer already understands. Coordinates/types/radii are frozen on the
    // Host; this function never recomputes layout and never mutates the view.
    function buildRealScene(view) {
      const raw = view && Array.isArray(view.nodes) ? view.nodes : [];
      const nodes = raw.map((node, index) => {
        const files = Array.isArray(node.files) ? node.files : [];
        const toolCount = Number(node.toolCount || 0);
        return {
          ...node,
          order: index,
          parent: null,
          children: [],
          dead: false,
          drift: 0,
          fails: Number(node.failCount || 0),
          tools: toolCount,
          toolCount,
          files,
          commits: 0,
          conf: node.conf == null ? 0.8 : node.conf,
          concl: node.conclusion || '',
          status: node.status || (index >= raw.length - 3 ? 'active' : 'archived'),
          revealAt: null,
        };
      });
      for (let index = 1; index < nodes.length; index++) {
        nodes[index].parent = nodes[index - 1];
        nodes[index - 1].children.push(nodes[index]);
      }
      const edges = nodes.slice(1).map((node) => ({ from: node.parent, to: node, kind: 'grow' }));
      const milestones = [];
      let cumulative = 0;
      let next = 5;
      for (const node of nodes) {
        cumulative += Number(node.steps) || 0;
        while (cumulative >= next) {
          milestones.push({ at: next, label: '', y: node.y });
          next += 5;
        }
      }
      const lastMain = nodes.length > 0 ? nodes[nodes.length - 1] : null;
      const goal = view && typeof view.goal === 'string' ? view.goal : '';
      const byTurn = new Map(nodes.map((node) => [node.turn, node]));
      const reworks = [];
      for (const node of nodes) {
        if (!Number.isInteger(node.reworkTo)) continue;
        const from = byTurn.get(node.reworkTo);
        if (from && from.id !== node.id) reworks.push({ from: from.id, to: node.id, kind: 'rework' });
      }
      const remaining = view && Number.isFinite(view.remaining) ? view.remaining : null;
      const anchor = lastMain
        ? {
            x: lastMain.x,
            y: lastMain.y + lastMain.r + GAP + 180,
            text: goal || '当前会话',
            remaining,
            remainingLabel: '',
            remainingShortLabel: '',
          }
        : null;
      return {
        nodes,
        byId: new Map(nodes.map((node) => [node.id, node])),
        edges,
        reworks,
        milestones,
        lastMain,
        anchor,
        goal,
        remaining,
        sessionId: view && view.sessionId ? view.sessionId : null,
      };
    }

    function buildStressScene(count) {
      const total = clamp(Number(count) || 1000, 100, 2000);
      const types = ['explore', 'implement', 'verify', 'fix'];
      const nodes = [];
      const milestones = [];
      let prev = null;
      let cumulative = 0;
      let next = 5;
      for (let i = 0; i < total; i++) {
        const type = types[i % types.length];
        const steps = 0.5 + (i % 3) * 0.5;
        const r = 6 + (i % 9) * 1.2;
        const y = prev ? prev.y + prev.r + GAP + STEP_PX * prev.steps + r : TOP;
        const reworkTo = i >= 97 && i % 97 === 0 ? i - 3 : null;
        const node = {
          id: 'stress:' + i,
          turn: i,
          x: 0,
          y,
          r,
          type,
          steps,
          status: i >= total - 3 ? 'active' : 'archived',
          title: '压测节点 ' + (i + 1) + ' · ' + type,
          gist: '1000 节点压测 · tools=' + (i % 7) + ' · tokens=' + (1000 + i * 7),
          conclusion: '',
          risk: '',
          userText: 'debug stress node ' + (i + 1),
          replyText: 'debug stress reply ' + (i + 1),
          toolCount: i % 7,
          failCount: i % 11 === 0 ? 1 : 0,
          toolNames: i % 7 > 0 ? ['read', 'edit'] : [],
          toolDetails: i % 7 > 0
            ? [{ name: 'read', args: '{"path":"stress-' + i + '.ts"}', ok: true, ms: 4 + (i % 20), error: null }]
            : [],
          files: i % 7 > 0 ? ['src/stress-' + i + '.ts'] : [],
          tokens: 1000 + i * 7,
          conf: 0.55 + (i % 4) * 0.1,
          reworkTo,
          annotationSource: 'rules',
          annotation: null,
          dead: false,
          drift: 0,
          order: i,
          parent: null,
          children: [],
          revealAt: null,
        };
        nodes.push(node);
        cumulative += steps;
        while (cumulative >= next) {
          milestones.push({ at: next, label: '', y });
          next += 5;
        }
        prev = node;
      }
      for (let index = 1; index < nodes.length; index++) {
        nodes[index].parent = nodes[index - 1];
        nodes[index - 1].children.push(nodes[index]);
      }
      const edges = nodes.slice(1).map((node) => ({ from: node.parent, to: node, kind: 'grow' }));
      const byTurn = new Map(nodes.map((node) => [node.turn, node]));
      const reworks = [];
      for (const node of nodes) {
        if (!Number.isInteger(node.reworkTo)) continue;
        const from = byTurn.get(node.reworkTo);
        if (from && from.id !== node.id) reworks.push({ from: from.id, to: node.id, kind: 'rework' });
      }
      const lastMain = nodes[nodes.length - 1];
      return {
        nodes,
        byId: new Map(nodes.map((node) => [node.id, node])),
        edges,
        reworks,
        milestones,
        lastMain,
        anchor: {
          x: 0,
          y: lastMain.y + lastMain.r + GAP + 180,
          text: 'STRESS ' + total,
          remaining: null,
          remainingLabel: '',
          remainingShortLabel: '',
        },
        goal: 'Debug stress · ' + total + ' nodes',
        remaining: null,
        sessionId: 'debug-stress',
      };
    }

    // ─────────────────────────────────────────────────────────────────────
    // CSS: fixed dark glass instrument, no theme tokens on this surface
    // ─────────────────────────────────────────────────────────────────────
    const CSS = `
.sup-root{
  position:relative;height:100%;min-height:0;overflow:hidden;isolation:isolate;
  background:linear-gradient(180deg,#05070F 0%,#0B1026 55%,#1A0F33 100%);
  color:#DCE7F8;
  font-family:ui-sans-serif,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;
}
.sup-toolbar{
  position:absolute;top:0;left:0;right:0;z-index:3;
  display:flex;align-items:center;gap:8px;height:46px;padding:0 10px;
  background:rgba(6,10,22,0.55);
  -webkit-backdrop-filter:blur(14px) saturate(140%);
  backdrop-filter:blur(14px) saturate(140%);
  border-bottom:1px solid rgba(160,190,255,0.12);
}
.sup-goal{display:flex;align-items:center;gap:7px;min-width:0;flex:1 1 auto}
.sup-diamond{width:8px;height:8px;flex:0 0 auto;transform:rotate(45deg);border-radius:1.5px;
  background:var(--sup-gold);box-shadow:0 0 10px var(--sup-gold)}
.sup-goal-text{font-size:12px;color:#E8EEF9;white-space:nowrap;
  overflow:hidden;text-overflow:ellipsis}
.sup-remain{font-size:11px;color:#9FB3D9;white-space:nowrap;
  padding:2px 7px;border-radius:999px;border:1px solid rgba(160,190,255,0.18);
  background:rgba(10,16,32,0.35)}
.sup-actions{display:flex;align-items:center;gap:1px;flex:0 0 auto}
.sup-btn{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 6px;
  border:1px solid transparent;border-radius:6px;background:transparent;cursor:pointer;
  color:rgba(220,231,248,0.72);font:inherit;font-size:11px;line-height:1}
.sup-btn:hover{background:rgba(255,255,255,0.07);color:#fff}
.sup-btn:focus-visible{outline:2px solid rgba(120,170,255,0.75);outline-offset:1px}
.sup-btn svg{display:block;flex:0 0 auto}
.sup-btn-label{white-space:nowrap}
.sup-btn.gold{color:var(--sup-gold)}
.sup-btn.gold:hover{color:var(--sup-gold);background:rgba(255,209,102,0.08)}
.sup-btn.active{color:var(--sup-gold);background:rgba(255,209,102,0.10);
  border-color:rgba(255,209,102,0.28)}
.sup-debug{position:absolute;left:12px;bottom:24px;z-index:2;padding:2px 6px;border-radius:999px;
  border:1px solid rgba(160,190,255,0.20);background:rgba(6,10,22,0.5);color:#8FA2C4;
  font:9px/1 ui-monospace,SFMono-Regular,Consolas,monospace;letter-spacing:.06em;
  cursor:pointer;opacity:.4;user-select:none}
.sup-debug:hover{opacity:1;color:#E8EEF9}
.sup-debug[data-active="true"]{color:#FFD166;border-color:rgba(255,209,102,0.38);opacity:.9}
.sup-stats{position:absolute;right:10px;top:52px;z-index:2;display:flex;flex-wrap:wrap;gap:3px 8px;
  max-width:calc(100% - 20px);padding:5px 8px;border-radius:8px;border:1px solid rgba(160,190,255,.12);
  background:rgba(6,10,22,.42);font-size:9.5px;color:#8FA2C4;pointer-events:none;
  -webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
.sup-export-menu{position:absolute;right:10px;top:46px;z-index:11;display:flex;flex-direction:column;
  min-width:170px;padding:5px;border-radius:9px;border:1px solid rgba(160,190,255,.22);
  background:rgba(6,10,22,.95);box-shadow:0 18px 50px rgba(0,0,0,.55)}
.sup-export-menu button{height:28px;padding:0 9px;border:0;border-radius:6px;background:transparent;
  color:#DCE7F8;font:inherit;font-size:11px;text-align:left;cursor:pointer}
.sup-export-menu button:hover{background:rgba(255,255,255,.07)}
.sup-stage{position:absolute;inset:0;min-width:0;min-height:0;contain:layout paint}
.sup-stage canvas{position:absolute;inset:0;display:block;width:100%;height:100%;
  touch-action:none;cursor:grab;outline:none;user-select:none}
.sup-stage canvas:active{cursor:grabbing}
.sup-stage canvas:focus-visible{outline:2px solid rgba(120,170,255,0.75);outline-offset:-2px}
.sup-hint{position:absolute;left:12px;bottom:10px;font-size:10px;letter-spacing:.02em;
  color:#8FA2C4;opacity:.55;pointer-events:none;user-select:none;
  text-shadow:0 1px 3px rgba(0,0,0,.6)}
.sup-fps{position:absolute;right:12px;bottom:10px;font:9px/1 ui-monospace,SFMono-Regular,Consolas,monospace;
  letter-spacing:.06em;color:#8FA2C4;opacity:.32;pointer-events:none;
  user-select:none;font-variant-numeric:tabular-nums}
.sup-bridge{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);
  max-width:260px;text-align:center;font-size:12px;line-height:19px;color:#8FA2C4;
  padding:8px 12px;border:1px solid rgba(160,190,255,0.16);border-radius:9px;
  background:rgba(6,10,22,0.42);pointer-events:none;user-select:none;
  -webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);
  text-shadow:0 1px 4px rgba(0,0,0,.55)}
.sup-card-hint{font-size:9.5px;letter-spacing:.02em;color:#7E93B8;margin-top:6px;opacity:.8}
.sup-drawer{position:absolute;top:46px;right:0;bottom:0;z-index:6;width:min(360px,calc(100% - 8px));
  display:flex;flex-direction:column;gap:7px;padding:14px 14px 20px;overflow-y:auto;box-sizing:border-box;
  background:rgba(6,10,22,0.80);border-left:1px solid rgba(160,190,255,0.18);
  -webkit-backdrop-filter:blur(16px) saturate(140%);backdrop-filter:blur(16px) saturate(140%);
  box-shadow:-24px 0 70px rgba(0,0,0,.48);color:#E8EEF9;user-select:text}
.sup-drawer-head{display:flex;align-items:center;gap:7px;flex:0 0 auto}
.sup-drawer-turn{font-size:10px;color:#8FA2C4}
.sup-drawer-close{margin-left:auto;width:24px;height:24px;border:1px solid transparent;border-radius:6px;
  background:transparent;color:#9FB3D9;font-size:18px;line-height:1;cursor:pointer}
.sup-drawer-close:hover{background:rgba(255,255,255,.07);color:#fff}
.sup-drawer-title{font-size:15px;font-weight:650;line-height:21px;color:#F4F8FF;margin-top:2px}
.sup-drawer-gist{font-size:12.5px;line-height:19px;color:#C7D6EF;margin-bottom:2px}
.sup-drawer-meta{font-size:10.5px;line-height:16px;color:#8FA2C4;font-variant-numeric:tabular-nums}
.sup-drawer-section{display:flex;flex-direction:column;gap:3px;padding-top:7px;border-top:1px solid rgba(160,190,255,.10)}
.sup-drawer-section b{font-size:10.5px;font-weight:600;color:#B8C9E6;letter-spacing:.02em}
.sup-drawer-section p{margin:0;font-size:11.5px;line-height:17px;color:#A9BCD8;white-space:pre-wrap;word-break:break-word}
.sup-drawer-quote{color:#DCE7F8 !important;border-left:2px solid rgba(255,209,102,.45);padding-left:8px}
.sup-tool-list{display:flex;flex-direction:column;gap:3px}
.sup-tool-row{display:flex;align-items:baseline;gap:6px;font-size:10.5px;line-height:15px;color:#9FB3D9;min-width:0}
.sup-tool-name{flex:0 0 auto;color:#C7D6EF;font-weight:600}
.sup-tool-row[data-tool-ok="false"] .sup-tool-name{color:#F2A03D}
.sup-tool-args{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  color:#7E93B8;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:9.5px}
.sup-tool-ms{flex:0 0 auto;color:#7E93B8;font-size:9.5px}
.sup-file-list{display:flex;flex-direction:column;gap:2px}
.sup-file-list code{font-size:9.5px;line-height:14px;color:#A9C4E8;word-break:break-all}
.sup-jump{margin-top:9px;height:32px;border-radius:8px;border:1px solid rgba(255,209,102,.36);
  background:rgba(255,209,102,.12);color:#FFD166;font:inherit;font-size:12px;font-weight:600;
  cursor:pointer;letter-spacing:.02em}
.sup-jump:hover{background:rgba(255,209,102,.19)}
.sup-jump-note{font-size:10.5px;line-height:15px;color:#F2A03D}
.sup-context{position:fixed;z-index:9;width:268px;padding:10px;border-radius:10px;
  border:1px solid rgba(160,190,255,0.22);background:rgba(6,10,22,0.92);color:#E8EEF9;
  box-shadow:0 18px 50px rgba(0,0,0,.55);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);
  user-select:none}
.sup-context-title{font-size:10px;line-height:15px;color:#8FA2C4;margin-bottom:7px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sup-context-types{display:grid;grid-template-columns:1fr 1fr;gap:3px}
.sup-context-type{display:flex;align-items:center;gap:5px;height:24px;padding:0 6px;border-radius:6px;
  border:1px solid transparent;background:transparent;color:#B8C9E6;font:inherit;font-size:10.5px;
  text-align:left;cursor:pointer}
.sup-context-type:hover{background:rgba(255,255,255,.06)}
.sup-context-type[data-active="true"]{border-color:color-mix(in srgb,var(--sup-accent) 45%,transparent);
  background:color-mix(in srgb,var(--sup-accent) 13%,transparent);color:var(--sup-accent)}
.sup-context-dot{width:7px;height:7px;flex:0 0 auto;border-radius:50%;background:var(--sup-accent);
  box-shadow:0 0 8px var(--sup-accent)}
.sup-context-steps{display:flex;align-items:center;gap:5px;margin-top:8px;padding-top:8px;
  border-top:1px solid rgba(160,190,255,.10);font-size:10.5px;color:#9FB3D9}
.sup-context-steps span{flex:1 1 auto}
.sup-context-steps button{width:24px;height:22px;border-radius:5px;border:1px solid rgba(160,190,255,.18);
  background:rgba(10,16,32,.5);color:#DCE7F8;font:inherit;font-size:13px;line-height:1;cursor:pointer}
.sup-context-steps button:hover{background:rgba(255,255,255,.08)}
.sup-context-close{margin-top:8px;width:100%;height:24px;border-radius:6px;border:1px solid transparent;
  background:transparent;color:#8FA2C4;font:inherit;font-size:10.5px;cursor:pointer}
.sup-context-close:hover{background:rgba(255,255,255,.06);color:#fff}
.sup-dialog-back{position:fixed;inset:0;z-index:10;display:flex;align-items:center;justify-content:center;
  background:rgba(2,5,12,.55);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}
.sup-dialog{width:min(360px,calc(100vw - 32px));padding:16px;border-radius:12px;
  border:1px solid rgba(160,190,255,0.22);background:rgba(6,10,22,0.96);color:#E8EEF9;
  box-shadow:0 28px 80px rgba(0,0,0,.65)}
.sup-dialog-title{font-size:14px;font-weight:650;margin-bottom:10px}
.sup-dialog-field{display:flex;flex-direction:column;gap:4px;margin-bottom:9px;font-size:10.5px;color:#9FB3D9}
.sup-dialog-field input,.sup-dialog-field select,.sup-dialog-field textarea{
  width:100%;box-sizing:border-box;border-radius:7px;border:1px solid rgba(160,190,255,.18);
  background:rgba(10,16,32,.55);color:#E8EEF9;padding:6px 8px;font:inherit;font-size:11.5px;outline:none}
.sup-dialog-field textarea{resize:vertical}
.sup-dialog-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}
.sup-dialog-actions button{height:28px;padding:0 12px;border-radius:7px;border:1px solid rgba(160,190,255,.18);
  background:transparent;color:#B8C9E6;font:inherit;font-size:11.5px;cursor:pointer}
.sup-dialog-actions .sup-primary{border-color:rgba(255,209,102,.36);background:rgba(255,209,102,.12);color:#FFD166}
.sup-note-editor{width:100%;box-sizing:border-box;margin-top:4px;border-radius:7px;
  border:1px solid rgba(160,190,255,.16);background:rgba(10,16,32,.45);color:#DCE7F8;
  padding:6px 8px;font:inherit;font-size:11px;line-height:16px;resize:vertical;outline:none}
.sup-note-actions{display:flex;align-items:center;gap:8px;margin-top:5px}
.sup-note-save{height:24px;padding:0 10px;border-radius:6px;border:1px solid rgba(160,190,255,.22);
  background:rgba(10,16,32,.5);color:#DCE7F8;font:inherit;font-size:10.5px;cursor:pointer}
.sup-note-saved{font-size:10px;color:#22C08A}
.sup-note-md{margin-top:6px;font-size:11px;line-height:17px;color:#B8C9E6}
.sup-note-h{font-weight:700;color:#F2F6FE;margin-top:4px}
.sup-note-li{padding-left:4px}
.sup-note-gap{height:5px}
.sup-note-p{margin:0}
.sup-note-code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10px;
  background:rgba(160,190,255,.10);border-radius:3px;padding:0 3px}
.sup-note-md a{color:#7FB6FF;text-decoration:underline}
.sup-card{
  position:absolute;left:0;top:0;z-index:4;width:258px;padding:11px 12px 12px;pointer-events:none;
  box-sizing:border-box;will-change:transform;border-radius:11px;
  border:1px solid rgba(160,190,255,0.20);
  background:rgba(7,12,26,0.56);
  -webkit-backdrop-filter:blur(10px) saturate(140%);
  backdrop-filter:blur(10px) saturate(140%);
  color:#E8EEF9;
  box-shadow:0 24px 70px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.07);
}
.sup-card-top{display:flex;align-items:center;gap:6px;margin-bottom:6px}
.sup-chip{font-size:10px;line-height:15px;padding:0 6px;border-radius:5px;font-weight:600;
  color:var(--sup-accent);border:1px solid;border-color:color-mix(in srgb,var(--sup-accent) 42%,transparent);
  background:color-mix(in srgb,var(--sup-accent) 14%,transparent)}
.sup-turn{font-size:10px;color:#8FA2C4}
.sup-up{margin-left:auto;font-size:10px;color:#9FB3D9;
  font-variant-numeric:tabular-nums}
.sup-card-title{font-size:13px;font-weight:600;line-height:18px;margin-bottom:3px;color:#F2F6FE}
.sup-card-gist{font-size:12px;line-height:18px;color:#A9BCD8}
.sup-card-row{display:flex;gap:6px;font-size:11px;line-height:16px;margin-top:6px}
.sup-card-row b{font-weight:600;color:#DCE7F8;flex:0 0 auto}
.sup-card-row span{color:#9FB3D9;min-width:0}
.sup-card-meta{font-size:10.5px;color:#93A7C8;margin-top:7px;
  font-variant-numeric:tabular-nums}
.sup-risk{font-size:10.5px;line-height:15px;margin-top:6px;color:#FFB35C}
.sup-dead{font-size:10.5px;line-height:15px;margin-top:6px;color:#8FA2C4;
  text-decoration:line-through}
.sup-open{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 7px;
  border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:transparent;
  color:var(--dsw-alias-label-secondary);cursor:pointer;font:inherit;font-size:11px;line-height:1}
.sup-open:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.sup-open:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.sup-open-icon{display:block;flex:0 0 auto}
.sup-open-label{white-space:nowrap}
.sup-root[data-mini="true"] .sup-goal-text{display:none}
.sup-root[data-mini="true"] .sup-remain{display:none}
.sup-root[data-mini="true"] .sup-btn-label{display:none}
.sup-root[data-mini="true"] .sup-hint{display:none}
`;

    // ─────────────────────────────────────────────────────────────────────
    // Toolbar and card
    // ─────────────────────────────────────────────────────────────────────
    function icon(name) {
      const common = { viewBox: '0 0 16 16', width: 13, height: 13, 'aria-hidden': true, fill: 'none' };
      if (name === 'focus') {
        return h('svg', common,
          h('circle', { cx: 8, cy: 8, r: 3.3, stroke: 'currentColor', strokeWidth: 1.3 }),
          h('path', { d: 'M8 1.2v2.2M8 12.6v2.2M1.2 8h2.2M12.6 8h2.2', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }));
      }
      if (name === 'fit') {
        return h('svg', common,
          h('path', { d: 'M2.2 6V3.6a1.4 1.4 0 0 1 1.4-1.4H6M10 2.2h2.4a1.4 1.4 0 0 1 1.4 1.4V6M13.8 10v2.4a1.4 1.4 0 0 1-1.4 1.4H10M6 13.8H3.6a1.4 1.4 0 0 1-1.4-1.4V10', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }));
      }
      if (name === 'achieve') {
        return h('svg', common,
          h('rect', { x: 5.2, y: 5.2, width: 5.6, height: 5.6, rx: 1, transform: 'rotate(45 8 8)', stroke: 'currentColor', strokeWidth: 1.3 }),
          h('circle', { cx: 8, cy: 8, r: 7, stroke: 'currentColor', strokeWidth: 0.8, opacity: 0.35 }));
      }
      if (name === 'export') {
        return h('svg', common,
          h('path', { d: 'M8 2v7.2M5.2 6.8 8 9.6l2.8-2.8', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round' }),
          h('path', { d: 'M2.8 11.2v1.3a1.3 1.3 0 0 0 1.3 1.3h7.8a1.3 1.3 0 0 0 1.3-1.3v-1.3', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }));
      }
      if (name === 'manual') {
        return h('svg', common,
          h('path', { d: 'M8 3v10M3 8h10', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
          h('circle', { cx: 8, cy: 8, r: 6.4, stroke: 'currentColor', strokeWidth: 0.9, opacity: 0.45 }));
      }
      return h('svg', common,
        h('path', { d: 'M3.6 3.6l8.8 8.8M12.4 3.6l-8.8 8.8', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }));
    }

    function Toolbar(props) {
      const { mini, compact, t, goal, remaining, focusActive, onFocus, onFit, onAchieve, onInsert, onExport, onClose } = props;
      const btn = (key, label, action, opts) => h('button', {
        type: 'button',
        className: 'sup-btn' + (opts && opts.gold ? ' gold' : '') + (opts && opts.active ? ' active' : ''),
        title: label,
        'aria-label': label,
        onClick: action,
      }, icon(key), !mini && !compact ? h('span', { className: 'sup-btn-label' }, label) : null);

      return h('div', { className: 'sup-toolbar' },
        h('div', { className: 'sup-goal' },
          h('span', { className: 'sup-diamond' }),
          h('span', { className: 'sup-goal-text' }, goal || t('goalFallback')),
          !compact ? h('span', { className: 'sup-remain' }, remaining || t('remainingPending')) : null),
        h('div', { className: 'sup-actions' },
          btn('focus', focusActive ? t('focusExit') : t('focus'), onFocus, { active: focusActive }),
          btn('fit', t('fit'), onFit),
          btn('achieve', t('achieve'), onAchieve, { gold: true }),
          btn('manual', t('insertNode'), onInsert),
          btn('export', t('export'), onExport),
          btn('close', t('close'), onClose)));
    }

    function NodeCard(props) {
      const { node: n, t, cardRef, pos } = props;
      const color = n.dead ? PAL.dead : typeColor(n.type);
      const fileCount = Array.isArray(n.files) ? n.files.length : 0;
      const toolCount = Number(n.toolCount || 0);
      const meta = t('artifacts') + ' ' + toolCount + ' ' + t('tools') + ' · ' +
        fileCount + ' ' + t('files') + ' · ' + fmtTokens(n.tokens) + ' token';
      const style = {
        transform: 'translate3d(' + pos.x + 'px,' + pos.y + 'px,0)',
        '--sup-accent': color,
      };
      return h('div', { className: 'sup-card', ref: cardRef, style },
        h('div', { className: 'sup-card-top' },
          h('span', { className: 'sup-chip' }, t('type.' + n.type)),
          h('span', { className: 'sup-turn' }, t('turn') + ' ' + n.turn),
          h('span', { className: 'sup-up' }, '↑ ' + n.steps + ' ' + t('steps'))),
        h('div', { className: 'sup-card-title' }, n.title),
        h('div', { className: 'sup-card-gist' }, n.gist),
        n.concl ? h('div', { className: 'sup-card-row' },
          h('b', null, t('conclusion')),
          h('span', null, n.concl)) : null,
        h('div', { className: 'sup-card-meta' }, meta),
        h('div', { className: 'sup-card-hint' }, t('clickDetail')),
        n.risk ? h('div', { className: 'sup-risk' }, t('risk') + ': ' + n.risk) : null,
        n.dead ? h('div', { className: 'sup-dead' }, t('dead')) : null);
    }

    function inlineMarkdown(text) {
      const value = String(text || '');
      const out = [];
      const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
      let last = 0;
      let match;
      let key = 0;
      while ((match = re.exec(value)) !== null) {
        if (match.index > last) out.push(value.slice(last, match.index));
        const token = match[0];
        if (token.startsWith('**')) out.push(h('strong', { key: key++ }, token.slice(2, -2)));
        else if (token.startsWith('`')) out.push(h('code', { key: key++, className: 'sup-note-code' }, token.slice(1, -1)));
        else if (token.startsWith('[')) {
          const link = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
          if (link) out.push(h('a', { key: key++, href: link[2], target: '_blank', rel: 'noreferrer' }, link[1]));
          else out.push(token);
        } else out.push(h('em', { key: key++ }, token.slice(1, -1)));
        last = match.index + token.length;
      }
      if (last < value.length) out.push(value.slice(last));
      return out.length > 0 ? out : [''];
    }

    function MarkdownNote(props) {
      const lines = String(props.text || '').split(/\r?\n/);
      return h('div', { className: 'sup-note-md' }, lines.map((line, index) => {
        if (/^#{1,3}\s+/.test(line)) {
          return h('div', { className: 'sup-note-h', key: index }, inlineMarkdown(line.replace(/^#{1,3}\s+/, '')));
        }
        if (/^\s*[-*]\s+/.test(line)) {
          return h('div', { className: 'sup-note-li', key: index }, '• ', inlineMarkdown(line.replace(/^\s*[-*]\s+/, '')));
        }
        const ordered = line.match(/^\s*\d+\.\s+(.*)$/);
        if (ordered) return h('div', { className: 'sup-note-li', key: index }, '› ', inlineMarkdown(ordered[1]));
        if (!line.trim()) return h('div', { className: 'sup-note-gap', key: index });
        return h('div', { className: 'sup-note-p', key: index }, inlineMarkdown(line));
      }));
    }

    function DetailDrawer(props) {
      const { node, t, onClose, onJump, onSaveNote } = props;
      const [jumpNote, setJumpNote] = useState('');
      const [noteDraft, setNoteDraft] = useState(node.note || '');
      const [noteSaved, setNoteSaved] = useState(false);
      const color = typeColor(node.type);
      const tools = Array.isArray(node.toolDetails) && node.toolDetails.length > 0
        ? node.toolDetails
        : (Array.isArray(node.toolNames) ? node.toolNames : []).map((name) => ({ name, args: '', ok: true, ms: 0, error: null }));
      const files = Array.isArray(node.files) ? node.files : [];
      const source = node.annotationSource === 'llm'
        ? t('sourceAI')
        : node.annotationSource === 'manual'
          ? t('sourceManual')
          : (node.annotationSource === 'rules' ? t('sourceRules') : '');
      const requestJump = () => {
        const ok = onJump(node.turn);
        if (!ok) setJumpNote(t('jumpFailed'));
      };
      const saveNote = () => {
        setNoteSaved(false);
        Promise.resolve(onSaveNote(node.id, noteDraft))
          .then(() => setNoteSaved(true))
          .catch((error) => console.error('[supervisor] note save failed', error));
      };
      return h('aside', {
        className: 'sup-drawer',
        role: 'dialog',
        'aria-label': node.title,
        style: { '--sup-accent': color },
      },
        h('div', { className: 'sup-drawer-head' },
          h('span', { className: 'sup-chip' }, t('type.' + node.type)),
          h('span', { className: 'sup-drawer-turn' }, t('turn') + ' ' + node.turn),
          h('button', {
            type: 'button',
            className: 'sup-drawer-close',
            'aria-label': t('close'),
            onClick: onClose,
          }, '×')),
        h('div', { className: 'sup-drawer-title' }, node.title),
        h('div', { className: 'sup-drawer-gist' }, node.gist),
        h('div', { className: 'sup-drawer-meta' },
          '↑ ' + node.steps + ' ' + t('steps'),
          ' · ' + t('confidence') + ' ' + Math.round((node.conf == null ? 0.8 : node.conf) * 100) + '%',
          source ? ' · ' + source : '',
          node.reworkTo ? ' · rework → ' + node.reworkTo : ''),
        node.conclusion ? h('div', { className: 'sup-drawer-section' },
          h('b', null, t('conclusion')),
          h('p', null, node.conclusion)) : null,
        node.risk ? h('div', { className: 'sup-drawer-section' },
          h('b', null, t('risk')),
          h('p', null, node.risk)) : null,
        h('div', { className: 'sup-drawer-section' },
          h('b', null, t('userText')),
          h('p', { className: 'sup-drawer-quote' }, node.userText || '—')),
        h('div', { className: 'sup-drawer-section' },
          h('b', null, t('replyText')),
          h('p', null, node.replyText || '—')),
        h('div', { className: 'sup-drawer-section' },
          h('b', null, t('tools') + ' · ' + node.toolCount),
          tools.length > 0 ? h('div', { className: 'sup-tool-list' }, tools.map((tool, index) => h('div', {
            className: 'sup-tool-row',
            key: index,
            'data-tool-ok': tool.ok ? 'true' : 'false',
          },
            h('span', { className: 'sup-tool-name' }, tool.name),
            tool.args ? h('span', { className: 'sup-tool-args' }, tool.args) : null,
            h('span', { className: 'sup-tool-ms' }, tool.ok ? (tool.ms || 0) + 'ms' : 'failed')))) : h('p', null, '—')),
        h('div', { className: 'sup-drawer-section' },
          h('b', null, t('files') + ' · ' + files.length),
          files.length > 0 ? h('div', { className: 'sup-file-list' }, files.map((file, index) => h('code', { key: index }, file))) : h('p', null, '—')),
        h('div', { className: 'sup-drawer-meta' },
          'tokens ' + fmtTokens(node.tokens) + (node.failCount ? ' · failed ' + node.failCount : '')),
        h('div', { className: 'sup-drawer-section' },
          h('b', null, t('note')),
          h('textarea', {
            className: 'sup-note-editor',
            value: noteDraft,
            rows: 4,
            placeholder: t('notePlaceholder'),
            onChange: (event) => {
              setNoteDraft(event.target.value);
              setNoteSaved(false);
            },
          }),
          h('div', { className: 'sup-note-actions' },
            h('button', { type: 'button', className: 'sup-note-save', onClick: saveNote }, t('save')),
            noteSaved ? h('span', { className: 'sup-note-saved' }, t('saved')) : null),
          noteDraft.trim() ? h(MarkdownNote, { text: noteDraft }) : null),
        h('button', {
          type: 'button',
          className: 'sup-jump',
          onClick: requestJump,
        }, t('jumpToChat')),
        jumpNote ? h('div', { className: 'sup-jump-note' }, jumpNote) : null);
    }

    function ContextMenu(props) {
      const { node, t, x, y, onEdit, onClose } = props;
      if (!node) return null;
      return h('div', {
        className: 'sup-context',
        style: { left: x, top: y },
        onMouseDown: (event) => event.stopPropagation(),
      },
        h('div', { className: 'sup-context-title' }, t('nodeEdit') + ' · ' + String(node.title || '').slice(0, 24)),
        h('div', { className: 'sup-context-types' }, Object.keys(TYPES).map((type) => h('button', {
          type: 'button',
          key: type,
          className: 'sup-context-type',
          'data-active': node.type === type ? 'true' : 'false',
          style: { '--sup-accent': TYPES[type].color },
          onClick: () => onEdit({ type }),
        }, h('span', { className: 'sup-context-dot' }), t('type.' + type)))),
        h('div', { className: 'sup-context-steps' },
          h('span', null, t('steps') + ' ' + node.steps),
          h('button', { type: 'button', onClick: () => onEdit({ steps: Math.max(0, Number(node.steps) - 0.5) }) }, '−'),
          h('button', { type: 'button', onClick: () => onEdit({ steps: Math.min(3, Number(node.steps) + 0.5) }) }, '+')),
        h('button', { type: 'button', className: 'sup-context-close', onClick: onClose }, t('close')));
    }

    function InsertDialog(props) {
      const { t, onClose, onInsert } = props;
      const [title, setTitle] = useState(t('insertDefault'));
      const [type, setType] = useState('decide');
      const [note, setNote] = useState('');
      return h('div', {
        className: 'sup-dialog-back',
        onMouseDown: (event) => {
          if (event.target === event.currentTarget) onClose();
        },
      },
        h('div', { className: 'sup-dialog' },
          h('div', { className: 'sup-dialog-title' }, t('insertNode')),
          h('label', { className: 'sup-dialog-field' }, h('span', null, t('manualTitle')),
            h('input', { value: title, onChange: (event) => setTitle(event.target.value) })),
          h('label', { className: 'sup-dialog-field' }, h('span', null, t('manualType')),
            h('select', { value: type, onChange: (event) => setType(event.target.value) },
              Object.keys(TYPES).map((key) => h('option', { key, value: key }, t('type.' + key))))),
          h('label', { className: 'sup-dialog-field' }, h('span', null, t('manualNote')),
            h('textarea', { value: note, rows: 3, onChange: (event) => setNote(event.target.value) })),
          h('div', { className: 'sup-dialog-actions' },
            h('button', { type: 'button', onClick: onClose }, t('cancel')),
            h('button', {
              type: 'button',
              className: 'sup-primary',
              onClick: () => onInsert({ title: title.trim() || t('insertDefault'), type, note }),
            }, t('insert')))));
    }

    function ExportMenu(props) {
      const { t, onPng, onCycle, onReport, onClose } = props;
      return h('div', {
        className: 'sup-export-menu',
        onMouseDown: (event) => event.stopPropagation(),
      },
        h('button', { type: 'button', onClick: () => { onPng(); onClose(); } }, t('exportPng')),
        h('button', { type: 'button', onClick: () => { onCycle(); onClose(); } }, t('exportCycle')),
        h('button', { type: 'button', onClick: () => { onReport(); onClose(); } }, t('exportReport')));
    }

    // ─────────────────────────────────────────────────────────────────────
    // Body: cosmic canvas host
    // ─────────────────────────────────────────────────────────────────────
    function makeBody(t, onClose, refreshProjections) {
      return function SupervisorBody(props) {
        const wrapRef = useRef(null);
        const canvasRef = useRef(null);
        const cardRef = useRef(null);
        const fpsRef = useRef(null);
        const apiRef = useRef(null);
        const hoverPosRef = useRef({ x: 8, y: 58 });
        // Input state lives in refs, never in React state: pointer moves and
        // wheel deltas are consumed once per RAF frame.
        const pointerRef = useRef({ x: 0, y: 0, inside: false, down: false, sx: 0, sy: 0, camX: 0, camY: 0, moved: false, click: false });
        const wheelRef = useRef({ x: 0, y: 0, delta: 0 });
        const lastCountRef = useRef(0);
        const pollTimersRef = useRef([]);
        const refreshRef = useRef(refreshProjections);
        const [hoverNode, setHoverNode] = useState(null);
        const [detailNode, setDetailNode] = useState(null);
        const [mini, setMini] = useState(false);
        const [compact, setCompact] = useState(false);
        // The real projection is the only scene source in step 3. Until it
        // arrives the panel shows the starfield + a neutral bridge note; an
        // invalid view shows an error note. No fake nodes are ever rendered.
        const [bridgeState, setBridgeState] = useState('waiting');
        const [focusActive, setFocusActive] = useState(false);
        const [stressActive, setStressActive] = useState(false);
        const [contextMenu, setContextMenu] = useState(null);
        const [insertOpen, setInsertOpen] = useState(false);
        const [exportOpen, setExportOpen] = useState(false);
        const useProjection = props && typeof props.useProjection === 'function'
          ? props.useProjection
          : () => undefined;
        const projection = useProjection('supervisor');
        const useChat = props && typeof props.useChat === 'function'
          ? props.useChat
          : () => undefined;
        const chatItems = useChat((snapshot) => (
          snapshot && snapshot.navigation && typeof snapshot.navigation.items === 'function'
            ? snapshot.navigation.items()
            : undefined
        ));

        useEffect(() => {
          // ═══════════════════════════════════════════════════════════════
          // M0.2 性能底盘（提前于 M3；M3 在此基础上增加完整 LOD / 抽屉 /
          // 折叠 / 图标展示 / 复杂交互动效。这里优先保证 60fps 与手感。）
          //
          // 星空铁律：
          //   1. 星星坐标只在 init/resize 生成一次，RAF 里绝不重算。
          //   2. 每帧每颗星只做一次 sin() 求 alpha + 一次 drawImage。
          //   3. 星光贴图预渲染；背景星云/暗角离屏缓存。
          //   4. 拖拽/缩放不改变星空坐标，只改变相机和节点绘制。
          //   5. 输入只写 ref，RAF 统一消费；绝不每 move setState。
          // ═══════════════════════════════════════════════════════════════
          const wrap = wrapRef.current;
          const canvas = canvasRef.current;
          if (!wrap || !canvas) return;
          const stage = canvas.parentElement;
          if (!stage) return;
          const g = canvas.getContext('2d', { alpha: false });
          if (!g) return;

          let active = emptyScene();
          let byId = active.byId;
          let initialized = false;
          let latestView = null;
          let stressMode = false;
          const view = { vw: 1, vh: 1, dpr: 1 };
          const cam = { x: 0, y: TOP + 160, zoom: 0.7 };
          let camTarget = null;
          let userMoved = false;
          let bgCanvas = null;
          let bgKey = '';
          let miniMode = false;
          let compactMode = false;
          let reduced = false;
          let disposed = false;
          let raf = 0;
          let needsFrame = true;
          let needsPick = false;
          let hoverId = null;
          let hoverNodeRef = null;
          let selectedId = null;
          let focusSet = null;
          let focusMode = false;
          let focusModeId = null;
          let focusModeSet = null;
          let introStart = performance.now() + 140;
          let followed = false;
          let achieve = null;
          let inited = false;
          let lastCardTransform = '';
          let fpsFrames = 0;
          let fpsLast = performance.now();
          let frameLast = performance.now();
          let frameMsEma = 16.7;
          let interactiveUntil = 0;
          let starBudget = STAR_COUNT;
          let stars = [];
          let starSprites = [];
          let flareSprites = [];
          const pointer = pointerRef.current;
          const wheel = wheelRef.current;

          const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
          reduced = mq.matches;
          const onMq = () => { reduced = mq.matches; needsFrame = true; };
          if (mq.addEventListener) mq.addEventListener('change', onMq);

          const stagger = () => (reduced ? 0 : 55);
          const growDur = () => (reduced ? 120 : 420);

          const project = (wx, wy) => ({
            x: (wx - cam.x) * cam.zoom + view.vw / 2,
            y: (wy - cam.y) * cam.zoom + view.vh / 2,
          });
          const world = (px, py) => ({
            x: (px - view.vw / 2) / cam.zoom + cam.x,
            y: (py - view.vh / 2) / cam.zoom + cam.y,
          });

          const revealT = (node) => {
            const dur = reduced ? 120 : node.drift ? 520 : 420;
            if (node.revealAt != null) {
              return clamp((performance.now() - node.revealAt) / dur, 0, 1);
            }
            return clamp((performance.now() - (introStart + node.order * stagger())) / dur, 0, 1);
          };

          const computeFocus = (id) => {
            if (!id) return null;
            const set = new Set();
            let cur = byId.get(id);
            while (cur) {
              set.add(cur.id);
              cur = cur.parent;
            }
            const target = byId.get(id);
            if (target) for (const ch of target.children) set.add(ch.id);
            return set;
          };
          const computeFocusModeSet = (id) => {
            const index = active.nodes.findIndex((node) => node.id === id);
            if (index < 0) return null;
            const set = new Set();
            const from = Math.max(0, index - 3);
            const to = Math.min(active.nodes.length - 1, index + 3);
            for (let i = from; i <= to; i++) set.add(active.nodes[i].id);
            return set;
          };
          const focusAlpha = (node) => {
            if (focusMode && focusModeSet) return focusModeSet.has(node.id) ? 1 : 0.15;
            return focusSet === null ? 1 : focusSet.has(node.id) ? 1 : 0.13;
          };

          // ── real-only projection bridge ────────────────────────────────
          // The M0.2 fake scene is gone. The panel renders only the Host wire
          // view; a missing/invalid view leaves the starfield plus a neutral
          // bridge note, never fake nodes and never a blank crash.
          const applyScene = (next, options) => {
            const now = performance.now();
            const previousById = active.byId || byId;
            const nextById = next.byId || new Map(next.nodes.map((node) => [node.id, node]));
            for (let index = 0; index < next.nodes.length; index++) {
              const node = next.nodes[index];
              const old = previousById ? previousById.get(node.id) : undefined;
              if (old && old.revealAt != null) {
                node.revealAt = old.revealAt;
              } else if (node.revealAt == null) {
                node.revealAt = options && options.initial ? now + index * (reduced ? 0 : 30) : now;
              }
            }
            active = next;
            next.byId = nextById;
            byId = nextById;
            introStart = now - 10000;
            followed = true;
            if (selectedId && !nextById.has(selectedId)) {
              selectedId = null;
              focusSet = null;
            }
            if (selectedId) {
              const selected = nextById.get(selectedId);
              if (selected) {
                setDetailNode(selected);
              } else {
                selectedId = null;
                focusSet = null;
                setDetailNode(null);
              }
            }
            if (hoverId && !nextById.has(hoverId)) {
              hoverId = null;
              hoverNodeRef = null;
              setHoverNode(null);
            }
            if (options && options.initial) userMoved = false;
            if ((!userMoved || (options && options.initial)) && next.lastMain) {
              camTarget = {
                x: 0,
                y: next.lastMain.y - (view.vh * 0.12) / Math.max(cam.zoom, 0.5),
                zoom: Math.max(cam.zoom, 0.68),
              };
            }
            needsPick = pointer.inside;
            needsFrame = true;
          };

          const showEmpty = (nextState) => {
            setBridgeState(nextState);
            applyScene(emptyScene(), { initial: false });
            needsFrame = true;
          };

          const setProjection = (viewValue) => {
            latestView = viewValue;
            if (stressMode) return;
            if (viewValue === undefined || viewValue === null) {
              showEmpty('waiting');
              return;
            }
            if (!Array.isArray(viewValue.nodes)) {
              showEmpty('error');
              return;
            }
            try {
              const real = buildRealScene(viewValue);
              if (real.anchor) {
                const remainingLabel = Number.isFinite(real.remaining)
                  ? t('remainingValue').replace('{n}', String(real.remaining))
                  : t('remainingPending');
                real.anchor.remaining = Number.isFinite(real.remaining) ? real.remaining : null;
                real.anchor.remainingLabel = remainingLabel;
                real.anchor.remainingShortLabel = remainingLabel;
              }
              setBridgeState(real.nodes.length > 0 ? 'ready' : 'empty');
              applyScene(real, { initial: !initialized });
              initialized = true;
            } catch (error) {
              console.error('[supervisor] projection bridge error', error);
              showEmpty('error');
            }
          };

          const setStress = (on, count) => {
            focusMode = false;
            focusModeId = null;
            focusModeSet = null;
            setFocusActive(false);
            if (on) {
              stressMode = true;
              setStressActive(true);
              const scene = buildStressScene(count);
              setBridgeState('ready');
              applyScene(scene, { initial: true });
              needsFrame = true;
              needsPick = pointer.inside;
              return;
            }
            stressMode = false;
            setStressActive(false);
            if (latestView !== undefined && latestView !== null) setProjection(latestView);
            else showEmpty('waiting');
          };

          // ── star sprites: pre-rendered once, no per-frame gradients ─────
          const makeStarSprite = (color, flare) => {
            const c = document.createElement('canvas');
            c.width = 64;
            c.height = 64;
            const x = c.getContext('2d');
            if (!x) return c;
            const gr = x.createRadialGradient(32, 32, 0, 32, 32, 31);
            gr.addColorStop(0, 'rgba(255,255,255,0.98)');
            gr.addColorStop(0.16, withAlpha(color, 0.95));
            gr.addColorStop(0.42, withAlpha(color, 0.30));
            gr.addColorStop(1, withAlpha(color, 0));
            x.fillStyle = gr;
            x.fillRect(0, 0, 64, 64);
            if (flare) {
              x.save();
              x.globalCompositeOperation = 'lighter';
              x.translate(32, 32);
              const line = x.createLinearGradient(-32, 0, 32, 0);
              line.addColorStop(0, withAlpha(color, 0));
              line.addColorStop(0.5, 'rgba(255,255,255,0.62)');
              line.addColorStop(1, withAlpha(color, 0));
              x.fillStyle = line;
              x.fillRect(-32, -0.7, 64, 1.4);
              x.rotate(Math.PI / 2);
              x.fillRect(-32, -0.7, 64, 1.4);
              x.restore();
            }
            return c;
          };

          const buildSprites = () => {
            starSprites = PAL.starColors.map((c) => makeStarSprite(c, false));
            flareSprites = PAL.starColors.map((c) => makeStarSprite(c, true));
          };

          // 240 stars, generated once per resize. Bright first so the adaptive
          // budget can shed dim stars without losing the anchors of the sky.
          const buildStars = () => {
            const next = [];
            const pick = () => {
              const r = Math.random();
              return r < 0.35 ? 0 : r < 0.61 ? 1 : r < 0.76 ? 2 : 3;
            };
            for (let i = 0; i < STAR_COUNT; i++) {
              const depth = i < 24 ? 2 : i < 100 ? 1 : 0;
              const ci = pick();
              const size = depth === 2 ? 5 + Math.random() * 7 : depth === 1 ? 2.2 + Math.random() * 3.4 : 1 + Math.random() * 2.2;
              const base = depth === 2 ? 0.38 + Math.random() * 0.30 : depth === 1 ? 0.18 + Math.random() * 0.30 : 0.08 + Math.random() * 0.28;
              const amp = depth === 2 ? 0.16 + Math.random() * 0.20 : 0.12 + Math.random() * 0.24;
              const period = depth === 2 ? 5 + Math.random() * 7 : 2.8 + Math.random() * 6;
              next.push({
                x: Math.random() * view.vw,
                y: Math.random() * view.vh,
                size,
                sprite: (depth === 2 ? flareSprites : starSprites)[ci],
                base,
                amp,
                omega: TAU / period,
                phase: Math.random() * TAU,
              });
            }
            stars = next;
            starBudget = STAR_COUNT;
          };

          // ── background: fixed night-sky gradient + nebula, cached ──────
          const rebuildBackground = () => {
            const key = view.vw + 'x' + view.vh + ':' + view.dpr;
            if (key === bgKey && bgCanvas) return;
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(view.vw * view.dpr));
            c.height = Math.max(1, Math.round(view.vh * view.dpr));
            const b = c.getContext('2d');
            if (!b) return;
            b.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);

            const grad = b.createLinearGradient(0, 0, 0, view.vh);
            grad.addColorStop(0, '#05070F');
            grad.addColorStop(0.55, '#0B1026');
            grad.addColorStop(1, '#1A0F33');
            b.fillStyle = grad;
            b.fillRect(0, 0, view.vw, view.vh);

            const nebula = (x, y, r, inner, mid) => {
              const gr = b.createRadialGradient(x, y, 0, x, y, r);
              gr.addColorStop(0, inner);
              gr.addColorStop(0.55, mid);
              gr.addColorStop(1, 'rgba(0,0,0,0)');
              b.fillStyle = gr;
              b.fillRect(0, 0, view.vw, view.vh);
            };
            const max = Math.max(view.vw, view.vh);
            nebula(view.vw * 0.78, view.vh * 0.18, max * 0.62, 'rgba(109,76,255,0.15)', 'rgba(109,76,255,0.05)');
            nebula(view.vw * 0.18, view.vh * 0.72, max * 0.58, 'rgba(46,107,255,0.11)', 'rgba(46,107,255,0.035)');
            nebula(view.vw * 0.54, view.vh * 0.48, max * 0.42, 'rgba(178,75,255,0.05)', 'rgba(178,75,255,0.015)');

            const vig = b.createRadialGradient(
              view.vw * 0.5, view.vh * 0.45, Math.min(view.vw, view.vh) * 0.22,
              view.vw * 0.5, view.vh * 0.5, Math.max(view.vw, view.vh) * 0.82,
            );
            vig.addColorStop(0, 'rgba(0,0,0,0)');
            vig.addColorStop(1, 'rgba(0,0,0,0.55)');
            b.fillStyle = vig;
            b.fillRect(0, 0, view.vw, view.vh);

            bgCanvas = c;
            bgKey = key;
            needsFrame = true;
          };

          const initCamera = () => {
            if (inited || view.vw < 200) return;
            inited = true;
            cam.zoom = clamp(view.vw / 760, 0.58, 1.05);
            cam.x = 0;
            cam.y = TOP + 160;
            introStart = performance.now() + 140;
            followed = false;
          };

          const resize = () => {
            const rect = stage.getBoundingClientRect();
            view.vw = Math.max(1, Math.round(rect.width));
            view.vh = Math.max(1, Math.round(rect.height));
            view.dpr = Math.min(2, window.devicePixelRatio || 1);
            canvas.width = Math.max(1, Math.round(view.vw * view.dpr));
            canvas.height = Math.max(1, Math.round(view.vh * view.dpr));
            g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
            const nextMini = view.vw < 320;
            if (nextMini !== miniMode) {
              miniMode = nextMini;
              setMini(nextMini);
            }
            const nextCompact = view.vw < 460;
            if (nextCompact !== compactMode) {
              compactMode = nextCompact;
              setCompact(nextCompact);
            }
            rebuildBackground();
            buildStars();
            initCamera();
            needsFrame = true;
          };

          const fitAll = (animate) => {
            if (!active.nodes.length) return;
            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            for (const n of active.nodes) {
              if (miniMode && (n.dead || n.drift)) continue;
              minX = Math.min(minX, n.x);
              maxX = Math.max(maxX, n.x);
              minY = Math.min(minY, n.y);
              maxY = Math.max(maxY, n.y);
            }
            maxY = Math.max(maxY, active.anchor ? active.anchor.y : maxY);
            const b = { minX: minX - 80, maxX: maxX + 80, minY: minY - 60, maxY: maxY + 110 };
            const z = clamp(Math.min(view.vw / Math.max(120, b.maxX - b.minX), view.vh / Math.max(120, b.maxY - b.minY)), 0.18, 1.4);
            const target = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, zoom: z };
            userMoved = true;
            if (animate && !reduced) {
              camTarget = target;
            } else {
              cam.x = target.x;
              cam.y = target.y;
              cam.zoom = target.zoom;
              camTarget = null;
            }
            needsFrame = true;
          };

          const focusCurrent = () => {
            const last = active.lastMain;
            if (!last) return;
            userMoved = true;
            const target = {
              x: 0,
              y: last.y - (view.vh * 0.08) / Math.max(cam.zoom, 0.5),
              zoom: Math.max(cam.zoom, 0.95),
            };
            if (reduced) {
              cam.x = target.x;
              cam.y = target.y;
              cam.zoom = target.zoom;
              camTarget = null;
            } else {
              camTarget = target;
            }
            needsFrame = true;
          };

          const toggleFocusMode = () => {
            if (focusMode) {
              focusMode = false;
              focusModeId = null;
              focusModeSet = null;
              setFocusActive(false);
              needsFrame = true;
              needsPick = pointer.inside;
              return;
            }
            const id = selectedId || (active.lastMain && active.lastMain.id) || null;
            if (!id) return;
            const set = computeFocusModeSet(id);
            if (!set) return;
            focusMode = true;
            focusModeId = id;
            focusModeSet = set;
            setFocusActive(true);
            const node = byId.get(id);
            if (node) {
              userMoved = true;
              const target = {
                x: node.x,
                y: node.y - (view.vh * 0.08) / Math.max(cam.zoom, 0.5),
                zoom: Math.max(cam.zoom, 0.95),
              };
              if (reduced) {
                cam.x = target.x;
                cam.y = target.y;
                cam.zoom = target.zoom;
                camTarget = null;
              } else {
                camTarget = target;
              }
            }
            needsFrame = true;
            needsPick = pointer.inside;
          };

          const downloadBlob = (blob, name) => {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = name;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1500);
          };
          const downloadText = (name, text, type) => {
            downloadBlob(new Blob([text], { type: type || 'text/plain;charset=utf-8' }), name);
          };
          const exportPng = () => {
            try {
              canvas.toBlob((blob) => {
                if (!blob) return;
                downloadBlob(blob, 'supervisor-m0.png');
              }, 'image/png');
            } catch (err) {
              console.error('[supervisor] export failed', err);
            }
          };

          const exportLongPng = () => {
            try {
              const nodes = active.nodes;
              if (!nodes.length) return;
              const anchor = active.anchor;
              const minX = Math.min(...nodes.map((n) => n.x), anchor ? anchor.x : 0) - 80;
              const maxX = Math.max(...nodes.map((n) => n.x), anchor ? anchor.x : 0) + 320;
              const minY = Math.min(...nodes.map((n) => n.y), anchor ? anchor.y : 0) - 40;
              const maxY = Math.max(...nodes.map((n) => n.y), anchor ? anchor.y : 0) + 220;
              const baseW = Math.max(980, maxX - minX + 120);
              const baseH = Math.max(640, maxY - minY + 330);
              const maxDim = 30000;
              let s = 2;
              if (baseH * s > maxDim) s = Math.max(0.4, maxDim / baseH);
              const w = Math.max(2, Math.ceil(baseW * s));
              const h = Math.max(2, Math.ceil(baseH * s));
              const off = document.createElement('canvas');
              off.width = w;
              off.height = h;
              const c = off.getContext('2d');
              if (!c) return;
              const stats = computeStats(nodes, active.remaining);
              const bg = c.createLinearGradient(0, 0, 0, h);
              bg.addColorStop(0, '#05070F');
              bg.addColorStop(0.55, '#080D1E');
              bg.addColorStop(1, '#0A0718');
              c.fillStyle = bg;
              c.fillRect(0, 0, w, h);
              const nebula = (x, y, radius, color) => {
                const grad = c.createRadialGradient(x, y, 0, x, y, radius);
                grad.addColorStop(0, color);
                grad.addColorStop(1, 'rgba(0,0,0,0)');
                c.fillStyle = grad;
                c.fillRect(0, 0, w, h);
              };
              nebula(w * 0.18, h * 0.24, w * 0.5, 'rgba(64,104,220,0.10)');
              nebula(w * 0.86, h * 0.62, w * 0.42, 'rgba(150,88,240,0.08)');
              nebula(w * 0.55, h * 0.92, w * 0.35, 'rgba(40,180,200,0.05)');
              let seed = 20261130;
              const rnd = () => {
                seed = (seed * 1664525 + 1013904223) >>> 0;
                return seed / 4294967296;
              };
              const starCount = Math.min(900, Math.max(320, Math.round((w * h) / 9000)));
              for (let i = 0; i < starCount; i++) {
                const x = rnd() * w;
                const y = rnd() * h;
                const a = 0.08 + rnd() * 0.5;
                const radius = rnd() * 1.4 + 0.3;
                c.fillStyle = 'rgba(210,225,255,' + a + ')';
                c.beginPath();
                c.arc(x, y, radius, 0, Math.PI * 2);
                c.fill();
              }
              const X = (x) => (x - minX) * s + 70 * s;
              const Y = (y) => (y - minY) * s + 96 * s;
              const font = (weight, size) => weight + ' ' + Math.round(size * s) + 'px ui-sans-serif,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif';
              c.textBaseline = 'middle';
              for (const edge of active.edges) {
                const a = edge.from;
                const b = edge.to;
                if (!a || !b) continue;
                c.strokeStyle = withAlpha(typeColor(b.type), 0.34);
                c.lineWidth = Math.max(1, 1.4 * s);
                c.beginPath();
                c.moveTo(X(a.x), Y(a.y));
                c.lineTo(X(b.x), Y(b.y));
                c.stroke();
              }
              for (const rework of active.reworks) {
                const a = active.byId.get(rework.from);
                const b = active.byId.get(rework.to);
                if (!a || !b) continue;
                const pa = { x: X(a.x), y: Y(a.y) };
                const pb = { x: X(b.x), y: Y(b.y) };
                const bulge = 100 * s;
                c.strokeStyle = 'rgba(255,179,71,0.78)';
                c.lineWidth = Math.max(1, 1.6 * s);
                c.setLineDash([6 * s, 5 * s]);
                c.beginPath();
                c.moveTo(pa.x, pa.y);
                c.bezierCurveTo(pa.x + bulge, pa.y, pb.x + bulge, pb.y, pb.x, pb.y);
                c.stroke();
                c.setLineDash([]);
              }
              for (const node of nodes) {
                const x = X(node.x);
                const y = Y(node.y);
                const r = Math.max(4, node.r * s * 0.9);
                const color = node.dead ? '#6B7280' : typeColor(node.type);
                const glow = c.createRadialGradient(x, y, 0, x, y, r * 3.6);
                glow.addColorStop(0, withAlpha(color, 0.34));
                glow.addColorStop(0.5, withAlpha(color, 0.10));
                glow.addColorStop(1, withAlpha(color, 0));
                c.fillStyle = glow;
                c.beginPath();
                c.arc(x, y, r * 3.6, 0, Math.PI * 2);
                c.fill();
                const core = c.createRadialGradient(x, y, 0, x, y, r);
                core.addColorStop(0, 'rgba(255,255,255,0.98)');
                core.addColorStop(0.3, mixHex(color, '#ffffff', 0.6));
                core.addColorStop(1, color);
                c.fillStyle = core;
                c.beginPath();
                c.arc(x, y, r, 0, Math.PI * 2);
                c.fill();
                c.strokeStyle = withAlpha(color, 0.55);
                c.lineWidth = Math.max(0.6, 0.9 * s);
                c.beginPath();
                c.arc(x, y, r * 1.32, 0, Math.PI * 2);
                c.stroke();
                c.font = font('600', 13);
                c.fillStyle = 'rgba(235,242,252,0.94)';
                c.fillText(truncate(c, node.title || '', 280), x + r * 1.6 + 6 * s, y - 4 * s);
                c.font = font('400', 10);
                c.fillStyle = 'rgba(150,170,200,0.9)';
                c.fillText(truncate(c, (node.gist || '') + (node.steps ? ' · ' + node.steps + ' steps' : ''), 300), x + r * 1.6 + 6 * s, y + 10 * s);
                if (node.toolCount > 0 || node.failCount > 0) {
                  c.font = font('500', 9);
                  c.fillStyle = 'rgba(160,185,220,0.85)';
                  c.fillText('tools ' + node.toolCount + (node.failCount ? ' · fail ' + node.failCount : ''), x + r * 1.6 + 6 * s, y + 24 * s);
                }
              }
              if (anchor) {
                const ax = X(anchor.x);
                const ay = Y(anchor.y);
                c.strokeStyle = 'rgba(255,209,102,0.20)';
                c.lineWidth = Math.max(0.6, 0.9 * s);
                for (let i = 0; i < 3; i++) {
                  c.beginPath();
                  c.arc(ax, ay, (18 + i * 13) * s, 0, Math.PI * 2);
                  c.stroke();
                }
                c.save();
                c.translate(ax, ay);
                c.rotate(Math.PI / 4);
                c.fillStyle = '#FFD166';
                c.shadowColor = 'rgba(255,209,102,0.9)';
                c.shadowBlur = 18 * s;
                c.fillRect(-5 * s, -5 * s, 10 * s, 10 * s);
                c.restore();
                c.shadowBlur = 0;
                c.font = font('600', 12);
                c.fillStyle = '#FFD166';
                c.fillText('目标锚', ax + 24 * s, ay - 10 * s);
                c.font = font('400', 11);
                c.fillStyle = 'rgba(235,242,252,0.9)';
                c.fillText(truncate(c, anchor.text || '', 300), ax + 24 * s, ay + 8 * s);
                c.fillStyle = 'rgba(255,209,102,0.9)';
                c.font = font('400', 10);
                c.fillText(anchor.remainingLabel || '', ax + 24 * s, ay + 24 * s);
              }
              c.fillStyle = 'rgba(255,255,255,0.92)';
              c.font = font('600', 18);
              c.fillText('Supervisor · AI 项目监工', 40 * s, 40 * s);
              c.font = font('400', 11);
              c.fillStyle = 'rgba(160,185,220,0.9)';
              c.fillText(truncate(c, active.goal || '', 520), 40 * s, 58 * s);
              c.fillText(new Date().toLocaleString(), w - 200 * s, 40 * s);
              const legendY = h - 92 * s;
              let legendX = 40 * s;
              c.font = font('500', 10);
              for (const key of Object.keys(TYPES)) {
                c.fillStyle = TYPES[key].color;
                c.beginPath();
                c.arc(legendX, legendY, 4 * s, 0, Math.PI * 2);
                c.fill();
                c.fillStyle = 'rgba(200,215,235,0.9)';
                c.fillText(TYPES[key].label, legendX + 8 * s, legendY);
                legendX += 64 * s;
              }
              c.font = font('400', 10);
              c.fillStyle = 'rgba(160,185,220,0.9)';
              c.fillText(
                '轮数 ' + stats.turns + ' · 总步数 ' + stats.steps + ' · 成功率 ' + Math.round(stats.success * 100) + '% · 返工 ' + stats.reworks + ' · tokens ' + stats.tokens + ' · 估算 $' + stats.cost.toFixed(3),
                40 * s, h - 62 * s,
              );
              c.fillStyle = 'rgba(160,185,220,0.55)';
              c.fillText('目标达成率 ' + Math.round(stats.attainment * 100) + '% · 2x offscreen render · supervisor', 40 * s, h - 44 * s);
              off.toBlob((blob) => {
                if (blob) downloadBlob(blob, 'supervisor-long.png');
              }, 'image/png');
            } catch (err) {
              console.error('[supervisor] long export failed', err);
            }
          };

          const exportCycle = () => {
            const stats = computeStats(active.nodes, active.remaining);
            const serializeNode = (node) => {
              const { parent, children, ...rest } = node;
              return rest;
            };
            const data = {
              version: 1,
              exportedAt: new Date().toISOString(),
              sessionId: active.sessionId,
              goal: active.goal,
              remaining: active.remaining,
              stats,
              nodes: active.nodes.map(serializeNode),
              edges: active.edges.map((edge) => ({
                from: edge.from ? edge.from.id : null,
                to: edge.to ? edge.to.id : null,
                kind: edge.kind,
              })),
              reworks: active.reworks,
            };
            downloadText('supervisor-cycle.json', JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
          };

          const exportReport = () => {
            const stats = computeStats(active.nodes, active.remaining);
            const lines = [
              '# Supervisor 战报',
              '',
              '- 目标：' + (active.goal || '当前会话'),
              '- 生成时间：' + new Date().toLocaleString(),
              '- 目标达成率：' + Math.round(stats.attainment * 100) + '%',
              '- 总轮数：' + stats.turns,
              '- 总步数：' + stats.steps,
              '- 成功率：' + Math.round(stats.success * 100) + '%',
              '- 返工次数：' + stats.reworks,
              '- Token：' + stats.tokens + '（估算 $' + stats.cost.toFixed(3) + '）',
              '',
              '## 节点',
              '',
              '| 轮 | 类型 | 标题 | 步数 | 工具 | 返工 |',
              '| --- | --- | --- | ---: | ---: | --- |',
            ];
            for (const node of active.nodes) {
              lines.push('| ' + node.turn + ' | ' + node.type + ' | ' + String(node.title || '').replace(/\|/g, '\\|') + ' | ' + node.steps + ' | ' + (node.toolCount || 0) + ' | ' + (Number.isInteger(node.reworkTo) ? '→' + node.reworkTo : '') + ' |');
            }
            lines.push('', '---', '', '由 Supervisor 自动生成。');
            downloadText('supervisor-report.md', lines.join('\n'), 'text/markdown;charset=utf-8');
          };


          // ── drawing ─────────────────────────────────────────────────────
          const drawBackground = () => {
            g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
            g.globalAlpha = focusMode ? 0.15 : 1;
            if (bgCanvas) {
              g.save();
              g.setTransform(1, 0, 0, 1, 0, 0);
              g.drawImage(bgCanvas, 0, 0);
              g.restore();
            } else {
              g.fillStyle = '#05070F';
              g.fillRect(0, 0, view.vw, view.vh);
            }
            g.globalAlpha = 1;
          };

          const drawStars = (now) => {
            if (!stars.length) return;
            const t = now / 1000;
            const count = Math.min(starBudget, stars.length);
            const focusDim = focusMode ? 0.15 : 1;
            g.save();
            g.globalCompositeOperation = 'lighter';
            for (let i = 0; i < count; i++) {
              const s = stars[i];
              const alpha = reduced
                ? clamp(s.base + s.amp * 0.3, 0, 1)
                : clamp(s.base + s.amp * (0.5 + 0.5 * Math.sin(s.omega * t + s.phase)), 0, 1);
              g.globalAlpha = alpha * focusDim;
              g.drawImage(s.sprite, s.x - s.size / 2, s.y - s.size / 2, s.size, s.size);
            }
            g.restore();
          };

          const drawAnchorHalo = () => {
            const anchor = active.anchor;
            if (!anchor) return;
            const p = project(anchor.x, anchor.y);
            if (p.y < -340 || p.y > view.vh + 340) return;
            const radius = Math.max(180, Math.min(340, Math.max(view.vw, view.vh) * 0.45));
            const grad = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
            grad.addColorStop(0, withAlpha(PAL.gold, 0.16));
            grad.addColorStop(0.4, withAlpha(PAL.gold, 0.055));
            grad.addColorStop(1, withAlpha(PAL.gold, 0));
            g.save();
            g.globalCompositeOperation = 'lighter';
            g.fillStyle = grad;
            g.beginPath();
            g.arc(p.x, p.y, radius, 0, TAU);
            g.fill();
            g.restore();
          };

          const drawMilestones = () => {
            if (miniMode) return;
            g.font = '10px ui-sans-serif,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif';
            g.textBaseline = 'middle';
            g.textAlign = 'left';
            const focusDim = focusMode ? 0.15 : 1;
            for (const m of active.milestones) {
              const p = project(0, m.y);
              if (p.y < -20 || p.y > view.vh + 20) continue;
              g.strokeStyle = 'rgba(148,163,184,' + (0.12 * focusDim) + ')';
              g.lineWidth = 1;
              g.setLineDash([2, 7]);
              g.beginPath();
              g.moveTo(18, p.y);
              g.lineTo(view.vw - 18, p.y);
              g.stroke();
              g.setLineDash([]);
              if (view.vw > 300 && cam.zoom >= 0.5) {
                g.globalAlpha = focusDim;
                g.fillStyle = PAL.labelDim;
                g.fillText(m.at + ' ' + t('milestone') + (m.label ? ' · ' + m.label : ''), 20, p.y - 9);
                g.globalAlpha = 1;
              }
            }
          };

          const drawEdges = () => {
            for (const edge of active.edges) {
              const a = edge.from;
              const b = edge.to;
              if (miniMode && (b.dead || b.drift)) continue;
              const tr = revealT(b);
              if (tr <= 0) continue;
              const pa = project(a.x, a.y);
              const pb = project(b.x, b.y);
              if ((pa.y < -200 && pb.y < -200) || (pa.y > view.vh + 200 && pb.y > view.vh + 200)) continue;
              const color = b.dead ? PAL.dead : typeColor(b.type);
              const dim = Math.min(focusAlpha(a), focusAlpha(b));
              const alpha = (b.dead ? 0.3 : 0.56) * dim * (0.15 + 0.85 * tr);
              g.strokeStyle = withAlpha(color, alpha);
              g.lineWidth = Math.max(1, (edge.kind === 'drift' ? 1 : 2) * cam.zoom);
              g.beginPath();
              if (edge.kind === 'drift') {
                const dx = pb.x - pa.x;
                g.moveTo(pa.x, pa.y);
                g.bezierCurveTo(pa.x + dx * 0.45, pa.y + 16 * Math.max(cam.zoom, 0.5), pb.x - dx * 0.25, pb.y - 2, pb.x, pb.y);
              } else {
                g.moveTo(pa.x, pa.y);
                g.lineTo(pb.x, pb.y);
              }
              if (tr < 1 && edge.kind !== 'dead') {
                const len = Math.hypot(pb.x - pa.x, pb.y - pa.y) * 1.3 + 2;
                g.setLineDash([len, len]);
                g.lineDashOffset = len * (1 - tr);
              } else if (edge.kind === 'dead') {
                g.setLineDash([3, 4]);
              }
              g.stroke();
              g.setLineDash([]);
              g.lineDashOffset = 0;
            }
          };

          const arrow = (x, y, angle, color, alpha) => {
            g.save();
            g.translate(x, y);
            g.rotate(angle);
            g.fillStyle = withAlpha(color, alpha);
            g.beginPath();
            g.moveTo(0, 0);
            g.lineTo(-7.5, 3.4);
            g.lineTo(-7.5, -3.4);
            g.closePath();
            g.fill();
            g.restore();
          };

          const drawRework = () => {
            for (const r of active.reworks) {
              if (miniMode) continue;
              const from = byId.get(r.from);
              const to = byId.get(r.to);
              if (!from || !to) continue;
              const base = (from.revealAt || 0) + (reduced ? 0 : 260);
              const p = clamp((performance.now() - base) / (reduced ? 120 : 600), 0, 1);
              if (p <= 0) continue;
              const pa = project(from.x, from.y);
              const pb = project(to.x, to.y);
              const bulge = (118 + Math.min(50, Math.abs(pb.y - pa.y) * 0.1)) * cam.zoom;
              const c1 = { x: pa.x + bulge, y: pa.y };
              const c2 = { x: pb.x + bulge, y: pb.y };
              const dim = focusAlpha(to);
              g.save();
              g.shadowBlur = 10 * cam.zoom;
              g.shadowColor = withAlpha(PAL.rework, 0.55 * p * dim);
              g.strokeStyle = withAlpha(PAL.rework, (0.15 + 0.8 * p) * dim);
              g.lineWidth = Math.max(1.1, 1.5 * cam.zoom);
              g.setLineDash([6, 6]);
              g.lineDashOffset = -p * 52;
              g.beginPath();
              g.moveTo(pa.x, pa.y);
              g.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, pb.x, pb.y);
              g.stroke();
              g.restore();
              g.setLineDash([]);
              g.lineDashOffset = 0;
              const ang = Math.atan2(pb.y - c2.y, pb.x - c2.x);
              arrow(pb.x, pb.y, ang, PAL.rework, 0.9 * p * dim);
              if (cam.zoom >= 0.5) {
                const mx = (pa.x + 3 * c1.x + 3 * c2.x + pb.x) / 8;
                const my = (pa.y + 3 * c1.y + 3 * c2.y + pb.y) / 8;
                g.font = '10px ui-sans-serif,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif';
                g.textAlign = 'center';
                g.textBaseline = 'middle';
                g.fillStyle = withAlpha(PAL.rework, 0.85 * p * dim);
                g.fillText(t('rework').replace('{n}', String(to.turn)), mx + 12, my);
              }
            }
          };

          const drawNodes = (now) => {
            // 4.9 LOD ladder: far = nodes + trunk only; mid = short summary;
            // near = full title plus tool/failure badges.
            const lod = cam.zoom < 0.5 ? 0 : cam.zoom <= 1.1 ? 1 : 2;
            const glowOn = active.nodes.length <= 800 && cam.zoom > 0.45 && !miniMode;
            const shadowOn = active.nodes.length <= 300 && cam.zoom > 0.55 && now > interactiveUntil;
            const simple = active.nodes.length > 800;
            for (const node of active.nodes) {
              if (miniMode && (node.dead || node.drift)) continue;
              const tr = revealT(node);
              if (tr <= 0) continue;
              const p = project(node.x, node.y);
              if (p.y < -100 || p.y > view.vh + 100 || p.x < -100 || p.x > view.vw + 100) continue;
              const active = node.status === 'active';
              const hovered = hoverId === node.id;
              const selected = selectedId === node.id;
              const dim = focusAlpha(node);
              const grow = node.drift && !reduced ? easeOutBack(tr) : easeOutCubic(tr);
              const scale = 0.4 + 0.6 * grow;
              const sr = clamp(node.r * cam.zoom, 2.6, 34) * scale * (hovered ? 1.16 : 1);
              const alpha = Math.pow(tr, 0.75) * dim;
              if (alpha <= 0.01) continue;
              const color = node.dead ? PAL.dead : typeColor(node.type);

              g.globalAlpha = alpha;

              if (!node.dead && glowOn) {
                const pulse = active ? 1 + 0.10 * Math.sin(now / 382 + node.turn) : 1;
                // Outer diffusion: the big, soft, translucent halo.
                const outerR = sr * (active ? 3.8 : 3.2) * pulse;
                const outer = g.createRadialGradient(p.x, p.y, sr * 0.6, p.x, p.y, outerR);
                outer.addColorStop(0, withAlpha(color, active ? 0.20 : 0.11));
                outer.addColorStop(0.52, withAlpha(color, active ? 0.06 : 0.03));
                outer.addColorStop(1, withAlpha(color, 0));
                g.save();
                g.globalCompositeOperation = 'lighter';
                g.fillStyle = outer;
                g.beginPath();
                g.arc(p.x, p.y, outerR, 0, TAU);
                g.fill();
                g.restore();
                // Mid shell: the translucent energy envelope.
                const mid = g.createRadialGradient(p.x, p.y, sr * 0.15, p.x, p.y, sr * 1.65);
                mid.addColorStop(0, withAlpha(color, active ? 0.34 : 0.22));
                mid.addColorStop(0.6, withAlpha(color, active ? 0.10 : 0.06));
                mid.addColorStop(1, withAlpha(color, 0));
                g.save();
                g.globalCompositeOperation = 'lighter';
                g.fillStyle = mid;
                g.beginPath();
                g.arc(p.x, p.y, sr * 1.65, 0, TAU);
                g.fill();
                g.restore();
              }

              if (node.dead) {
                g.fillStyle = withAlpha(PAL.dead, 0.55);
                g.beginPath();
                g.arc(p.x, p.y, sr * 0.7, 0, TAU);
                g.fill();
                g.setLineDash([2, 3]);
                g.strokeStyle = withAlpha(PAL.dead, 0.8);
                g.lineWidth = 1.1;
                g.beginPath();
                g.arc(p.x, p.y, sr * 0.9, 0, TAU);
                g.stroke();
                g.setLineDash([]);
              } else if (simple) {
                g.fillStyle = color;
                g.beginPath();
                g.arc(p.x, p.y, sr * 0.7, 0, TAU);
                g.fill();
                g.strokeStyle = withAlpha(color, 0.55);
                g.lineWidth = 1;
                g.stroke();
              } else {
                // Energy core: white-hot center -> type color -> transparent.
                // No specular highlight, no rim, no inner lens ring: it is a
                // light source, not a plastic ball.
                if (shadowOn) {
                  g.shadowColor = withAlpha(color, 0.95);
                  g.shadowBlur = Math.min(34, sr * 2.6 + 8);
                }
                const coreR = sr * 0.62;
                const core = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, coreR);
                core.addColorStop(0, 'rgba(255,255,255,0.98)');
                core.addColorStop(0.22, mixHex(color, '#ffffff', 0.72));
                core.addColorStop(0.62, color);
                core.addColorStop(1, withAlpha(color, 0));
                g.fillStyle = core;
                g.beginPath();
                g.arc(p.x, p.y, coreR, 0, TAU);
                g.fill();
                g.shadowBlur = 0;
                g.shadowColor = 'transparent';
                // A single hot pinpoint keeps the core from reading flat.
                const hot = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, sr * 0.24);
                hot.addColorStop(0, 'rgba(255,255,255,1)');
                hot.addColorStop(0.55, 'rgba(255,255,255,0.65)');
                hot.addColorStop(1, 'rgba(255,255,255,0)');
                g.fillStyle = hot;
                g.beginPath();
                g.arc(p.x, p.y, sr * 0.24, 0, TAU);
                g.fill();
              }

              if (active && !node.dead) {
                const ringR = sr * 1.16 + 1.4 * Math.sin(now / 382 + node.turn);
                g.strokeStyle = withAlpha(color, 0.22);
                g.lineWidth = 1;
                g.beginPath();
                g.arc(p.x, p.y, ringR, 0, TAU);
                g.stroke();
              }

              if (node.conf < 0.5 && !node.dead) {
                g.setLineDash([1.5, 3]);
                g.strokeStyle = 'rgba(214,222,234,0.55)';
                g.lineWidth = 1;
                g.beginPath();
                g.arc(p.x, p.y, sr * 1.32, 0, TAU);
                g.stroke();
                g.setLineDash([]);
              }

              if (hovered || selected) {
                g.strokeStyle = 'rgba(255,255,255,0.85)';
                g.lineWidth = 1.3;
                g.beginPath();
                g.arc(p.x, p.y, sr * 1.28, 0, TAU);
                g.stroke();
              }

              if (achieve && node === active.lastMain) {
                const at = clamp((now - achieve.start) / 300, 0, 1);
                const fade = 1 - clamp((now - achieve.start - 900) / 420, 0, 1);
                const goldA = at * fade;
                if (goldA > 0) {
                  g.fillStyle = withAlpha(PAL.gold, 0.34 * goldA);
                  g.beginPath();
                  g.arc(p.x, p.y, sr * 1.2, 0, TAU);
                  g.fill();
                  g.strokeStyle = withAlpha(PAL.gold, 0.95 * goldA);
                  g.lineWidth = 2.2;
                  g.beginPath();
                  g.arc(p.x, p.y, sr * 1.35, 0, TAU);
                  g.stroke();
                }
              }

              if (lod >= 2 && !miniMode && sr >= 5.5) {
                if (node.tools > 0) {
                  g.font = '9px ui-monospace,SFMono-Regular,Consolas,monospace';
                  g.fillStyle = PAL.labelDim;
                  g.textAlign = 'right';
                  g.textBaseline = 'middle';
                  g.fillText(String(node.tools), p.x - sr * 1.1 - 3, p.y - sr * 1.1 - 4);
                  g.textAlign = 'left';
                }
                if (node.fails > 0) {
                  g.fillStyle = '#FF7A7A';
                  g.beginPath();
                  g.arc(p.x + sr * 0.9, p.y - sr * 0.9, 2.3, 0, TAU);
                  g.fill();
                }
              }

              if (lod >= 1 && !miniMode && view.vw > 360) {
                const full = lod >= 2;
                g.font = full
                  ? '11px ui-sans-serif,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif'
                  : '10px ui-sans-serif,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif';
                g.fillStyle = full ? PAL.label : PAL.labelDim;
                g.textAlign = 'left';
                g.textBaseline = 'middle';
                g.fillText(truncate(g, node.title, full ? 150 : 24), p.x + sr * 1.3 + 8, p.y + 1);
              }
              g.globalAlpha = 1;
              g.shadowBlur = 0;
            }
          };

          const drawAnchor = (now) => {
            const a = active.anchor;
            if (!a || !active.lastMain) return;
            const p = project(a.x, a.y);
            if (p.y < -160 || p.y > view.vh + 200) return;
            const last = project(active.lastMain.x, active.lastMain.y);
            const remainingLabel = a.remainingLabel || t('remainingPending');
            const remainingShort = a.remainingShortLabel || t('remainingPending');

            g.save();
            g.strokeStyle = withAlpha(PAL.gold, 0.18);
            g.lineWidth = 1;
            g.setLineDash([2, 6]);
            g.beginPath();
            g.moveTo(last.x, last.y + 12);
            g.lineTo(p.x, p.y - 12);
            g.stroke();
            g.setLineDash([]);

            // Radar/lighthouse rings: three phase-offset ripples.
            g.save();
            g.globalCompositeOperation = 'lighter';
            for (let k = 0; k < 3; k++) {
              const phase = ((now / 2400) + k / 3) % 1;
              const rr = 18 + phase * 120;
              g.strokeStyle = withAlpha(PAL.gold, (1 - phase) * 0.32);
              g.lineWidth = 1.4 - phase * 0.7;
              g.beginPath();
              g.arc(p.x, p.y, rr, 0, TAU);
              g.stroke();
            }
            // A slow rotating 60° beam gives the lighthouse its direction.
            const ang = (now / 6000) * TAU;
            g.strokeStyle = withAlpha(PAL.gold, 0.20);
            g.lineWidth = 1.4;
            g.beginPath();
            g.arc(p.x, p.y, 36 + 2 * Math.sin(now / 900), ang, ang + Math.PI / 3);
            g.stroke();
            g.restore();

            const breath = reduced ? 0 : Math.sin((now / 2400) * TAU);
            const haloR = 26 + 7 * breath;
            const halo = g.createRadialGradient(p.x, p.y, 1, p.x, p.y, haloR);
            halo.addColorStop(0, withAlpha(PAL.gold, 0.30));
            halo.addColorStop(1, withAlpha(PAL.gold, 0));
            g.save();
            g.globalCompositeOperation = 'lighter';
            g.fillStyle = halo;
            g.beginPath();
            g.arc(p.x, p.y, haloR, 0, TAU);
            g.fill();
            g.restore();

            g.save();
            g.translate(p.x, p.y);
            g.rotate(Math.PI / 4);
            const s = 9;
            g.shadowColor = withAlpha(PAL.gold, 0.9);
            g.shadowBlur = 22;
            g.fillStyle = PAL.gold;
            g.beginPath();
            g.rect(-s / 2, -s / 2, s, s);
            g.fill();
            g.shadowBlur = 0;
            g.strokeStyle = 'rgba(255,255,255,0.8)';
            g.lineWidth = 1;
            g.stroke();
            g.restore();

            const maxW = Math.min(230, view.vw - 40);
            const canRight = p.x + 26 + maxW <= view.vw - 10;
            const canLeft = p.x - 26 - maxW >= 10;
            let lx;
            let align;
            let ly1;
            let ly2;
            if (canRight) {
              lx = p.x + 26;
              align = 'left';
              ly1 = p.y - 8;
              ly2 = p.y + 12;
            } else if (canLeft) {
              lx = p.x - 26;
              align = 'right';
              ly1 = p.y - 8;
              ly2 = p.y + 12;
            } else {
              lx = p.x;
              align = 'center';
              ly1 = p.y - 44;
              ly2 = p.y - 24;
            }
            g.textAlign = align;
            g.textBaseline = 'middle';

            if (cam.zoom >= 0.5) {
              if (!miniMode) {
                g.font = '11px ui-sans-serif,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif';
                const goal = truncate(g, t('goalLabel') + a.text, maxW);
                const gw = g.measureText(goal).width;
                g.font = '600 12px ui-sans-serif,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif';
                const rw = g.measureText(remainingLabel).width;
                const boxW = Math.min(maxW, Math.max(gw, rw)) + 20;
                const boxX = align === 'center' ? lx - boxW / 2 : align === 'left' ? lx - 10 : lx - boxW + 10;
                g.save();
                g.fillStyle = 'rgba(5,9,20,0.62)';
                g.strokeStyle = 'rgba(255,209,102,0.20)';
                g.lineWidth = 1;
                roundRectPath(g, boxX, ly1 - 13, boxW, 42, 9);
                g.fill();
                g.stroke();
                g.restore();
                g.font = '11px ui-sans-serif,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif';
                g.fillStyle = PAL.label;
                g.fillText(goal, lx, ly1);
                g.font = '600 12px ui-sans-serif,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif';
                g.fillStyle = PAL.gold;
                g.fillText(remainingLabel, lx, ly2);
              } else {
                g.font = '600 15px ui-sans-serif,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif';
                g.textAlign = 'center';
                g.fillStyle = PAL.gold;
                g.fillText(remainingShort, p.x, p.y - 48);
              }
            }
            g.restore();
          };

          const drawAchieve = (now) => {
            if (!achieve || !active.lastMain || !active.anchor) return;
            const p = clamp((now - achieve.start) / 1200, 0, 1);
            if (p >= 1) return;
            const from = project(active.lastMain.x, active.lastMain.y);
            const anchor = project(active.anchor.x, active.anchor.y);
            const dist = Math.hypot(anchor.x - from.x, anchor.y - from.y);
            const e = easeOutCubic(p);
            g.strokeStyle = withAlpha(PAL.gold, 0.55 * (1 - p));
            g.lineWidth = 2;
            g.beginPath();
            g.arc(from.x, from.y, 12 + (dist - 12) * e, 0, TAU);
            g.stroke();
            const p2 = clamp((p - 0.16) / 0.84, 0, 1);
            g.strokeStyle = withAlpha(PAL.gold, 0.32 * (1 - p2));
            g.lineWidth = 1.4;
            g.beginPath();
            g.arc(from.x, from.y, 12 + (dist - 12) * easeOutCubic(p2), 0, TAU);
            g.stroke();
            g.fillStyle = withAlpha(PAL.gold, 0.16 * (1 - p));
            g.beginPath();
            g.arc(anchor.x, anchor.y, 18 + 34 * p, 0, TAU);
            g.fill();
            g.strokeStyle = withAlpha(PAL.gold, 0.85 * (1 - p));
            g.lineWidth = 1.6;
            g.beginPath();
            g.arc(from.x, from.y, 16 + 10 * p, 0, TAU);
            g.stroke();
          };

          const draw = (now) => {
            drawBackground();
            drawStars(now);
            drawAnchorHalo();
            drawMilestones();
            drawEdges();
            drawRework();
            drawNodes(now);
            drawAnchor(now);
            drawAchieve(now);
          };

          // ── picking & hover card (DOM position updated by ref) ──────────
          const pick = (px, py) => {
            const w = world(px, py);
            let best = null;
            let bestD = Infinity;
            const pad = 8 / cam.zoom;
            for (const n of active.nodes) {
              if (miniMode && (n.dead || n.drift)) continue;
              const dx = w.x - n.x;
              const dy = w.y - n.y;
              const rr = n.r + pad;
              const d2 = dx * dx + dy * dy;
              if (d2 <= rr * rr && d2 < bestD) {
                best = n;
                bestD = d2;
              }
            }
            return best;
          };

          const updateHoverPos = (px, py) => {
            const cardW = 268;
            const cardH = 214;
            const x = clamp(px + 16, 8, Math.max(8, view.vw - cardW));
            const y = clamp(py + 16, 56, Math.max(56, view.vh - cardH));
            hoverPosRef.current = { x, y };
          };

          const point = (e) => {
            const x = e.offsetX;
            const y = e.offsetY;
            if (typeof x === 'number' && typeof y === 'number' && isFinite(x) && isFinite(y)) {
              return { x, y };
            }
            const r = canvas.getBoundingClientRect();
            return { x: e.clientX - r.left, y: e.clientY - r.top };
          };

          // ── input: refs only, never setState per move ───────────────────
          const onMove = (e) => {
            if (disposed) return;
            let src = e;
            if (typeof e.getCoalescedEvents === 'function') {
              const list = e.getCoalescedEvents();
              if (list && list.length) src = list[list.length - 1];
            }
            const p = point(src);
            pointer.x = p.x;
            pointer.y = p.y;
            pointer.inside = true;
            if (pointer.down) {
              if (!pointer.moved && Math.abs(p.x - pointer.sx) + Math.abs(p.y - pointer.sy) > 3) {
                pointer.moved = true;
                if (hoverId !== null) {
                  hoverId = null;
                  hoverNodeRef = null;
                  setHoverNode(null);
                }
              }
            } else {
              needsPick = true;
            }
            needsFrame = true;
          };

          const onDown = (e) => {
            if (e.button !== 0) return;
            const p = point(e);
            pointer.x = p.x;
            pointer.y = p.y;
            pointer.inside = true;
            pointer.down = true;
            pointer.sx = p.x;
            pointer.sy = p.y;
            pointer.camX = cam.x;
            pointer.camY = cam.y;
            pointer.moved = false;
            canvas.focus({ preventScroll: true });
            try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            needsFrame = true;
            e.preventDefault();
          };

          const onUp = (e) => {
            if (!pointer.down) return;
            const p = point(e);
            pointer.x = p.x;
            pointer.y = p.y;
            pointer.inside = true;
            const wasMoved = pointer.moved;
            pointer.down = false;
            try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            if (!wasMoved) pointer.click = true;
            else needsPick = true;
            needsFrame = true;
          };

          const onCancel = (e) => {
            pointer.down = false;
            pointer.moved = false;
            try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            needsPick = true;
            needsFrame = true;
          };

          const onLeave = () => {
            if (pointer.down) return;
            pointer.inside = false;
            if (hoverId !== null) {
              hoverId = null;
              hoverNodeRef = null;
              setHoverNode(null);
            }
            needsFrame = true;
          };

          const onWheel = (e) => {
            e.preventDefault();
            const p = point(e);
            const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
            wheel.x = p.x;
            wheel.y = p.y;
            wheel.delta += e.deltaY * scale;
            needsFrame = true;
          };

          const onKey = (e) => {
            if (e.key === 'Escape') {
              if (focusMode) {
                toggleFocusMode();
                return;
              }
              selectedId = null;
              focusSet = null;
              hoverId = null;
              hoverNodeRef = null;
              setHoverNode(null);
              needsFrame = true;
            } else if (e.key === 'f' || e.key === 'F') {
              toggleFocusMode();
            } else if (e.key === '0') {
              fitAll(true);
            }
          };

          const onContext = (e) => {
            e.preventDefault();
            const p = point(e);
            const hit = pick(p.x, p.y);
            if (!hit) {
              setContextMenu(null);
              return;
            }
            const width = typeof window !== 'undefined' ? window.innerWidth : 1200;
            const height = typeof window !== 'undefined' ? window.innerHeight : 800;
            setContextMenu({
              nodeId: hit.id,
              x: Math.max(8, Math.min(e.clientX, width - 300)),
              y: Math.max(8, Math.min(e.clientY, height - 340)),
            });
          };

          const onDblClick = (e) => {
            const p = point(e);
            const hit = pick(p.x, p.y);
            if (hit) {
              setContextMenu(null);
              setDetailNode(hit);
            }
          };

          const onVisibility = () => {
            if (document.hidden) {
              if (raf) cancelAnimationFrame(raf);
              raf = 0;
            } else if (!raf) {
              fpsFrames = 0;
              fpsLast = performance.now();
              frameLast = performance.now();
              needsFrame = true;
              raf = requestAnimationFrame(frame);
            }
          };

          // ── RAF: the only place that applies input / draws ─────────────
          const frame = (now) => {
            if (disposed) return;
            raf = requestAnimationFrame(frame);

            // 1. wheel zoom around the last cursor position
            if (wheel.delta !== 0) {
              const px = wheel.x;
              const py = wheel.y;
              const w = world(px, py);
              const next = clamp(cam.zoom * Math.exp(-wheel.delta * 0.0015), 0.2, 2);
              wheel.delta = 0;
              if (Math.abs(next - cam.zoom) > 0.0005) {
                cam.zoom = next;
                cam.x = w.x - (px - view.vw / 2) / next;
                cam.y = w.y - (py - view.vh / 2) / next;
                camTarget = null;
                userMoved = true;
                needsPick = true;
                needsFrame = true;
                interactiveUntil = now + 240;
              }
            }

            // 2. drag: apply the latest pointer delta once per frame
            if (pointer.down && pointer.moved) {
              cam.x = pointer.camX - (pointer.x - pointer.sx) / cam.zoom;
              cam.y = pointer.camY - (pointer.y - pointer.sy) / cam.zoom;
              camTarget = null;
              userMoved = true;
              needsPick = false;
              needsFrame = true;
              interactiveUntil = now + 240;
            }

            // 3. camera target (focus / fit / intro follow)
            if (camTarget) {
              const k = reduced ? 0.5 : 0.14;
              cam.x += (camTarget.x - cam.x) * k;
              cam.y += (camTarget.y - cam.y) * k;
              cam.zoom += (camTarget.zoom - cam.zoom) * k;
              const close = Math.abs(camTarget.x - cam.x) < 0.6 &&
                Math.abs(camTarget.y - cam.y) < 0.6 &&
                Math.abs(camTarget.zoom - cam.zoom) < 0.002;
              if (close) {
                cam.x = camTarget.x;
                cam.y = camTarget.y;
                cam.zoom = camTarget.zoom;
                camTarget = null;
              }
              if (pointer.inside) needsPick = true;
              needsFrame = true;
            }

            // 4. cinematic intro: pan to the anchor once the tree settles
            if (!followed) {
              const total = (active.nodes.length - 1) * stagger() + growDur() + 220;
              if (active.anchor && now > introStart + total) {
                followed = true;
                if (!userMoved) {
                  const target = {
                    x: 0,
                    y: active.anchor.y - (view.vh / 2 - 100) / cam.zoom,
                    zoom: cam.zoom,
                  };
                  if (reduced) {
                    cam.x = target.x;
                    cam.y = target.y;
                  } else {
                    camTarget = target;
                  }
                  needsFrame = true;
                }
              }
            }

            // 5. click → selection (no React state for the canvas)
            if (pointer.click) {
              pointer.click = false;
              const hit = pick(pointer.x, pointer.y);
              const next = hit ? (selectedId === hit.id ? null : hit.id) : null;
              selectedId = next;
              focusSet = computeFocus(next);
              setDetailNode(next && hit ? hit : null);
              userMoved = true;
              camTarget = null;
              if (hit) {
                hoverId = hit.id;
                hoverNodeRef = hit;
                updateHoverPos(pointer.x, pointer.y);
                setHoverNode(hit);
              } else {
                hoverId = null;
                hoverNodeRef = null;
                setHoverNode(null);
              }
              needsFrame = true;
              needsPick = true;
            }

            // 6. hover picking (only on input/camera change, not every frame)
            if (needsPick && !pointer.down && pointer.inside) {
              needsPick = false;
              const hit = pick(pointer.x, pointer.y);
              const id = hit ? hit.id : null;
              if (id !== hoverId) {
                hoverId = id;
                hoverNodeRef = hit || null;
                if (hit) updateHoverPos(pointer.x, pointer.y);
                setHoverNode(hit || null);
                needsFrame = true;
              } else if (hit) {
                updateHoverPos(pointer.x, pointer.y);
              }
            }

            // 7. card follows the cursor via transform, not layout
            if (hoverNodeRef && cardRef.current) {
              const hp = hoverPosRef.current;
              const transform = 'translate3d(' + hp.x + 'px,' + hp.y + 'px,0)';
              if (transform !== lastCardTransform) {
                lastCardTransform = transform;
                cardRef.current.style.transform = transform;
              }
            }

            // 8. draw. Normal motion breathes every frame; reduced motion
            //    only redraws on input/animation.
            const animating = !reduced || !!camTarget || !!achieve || now < introStart + 2400;
            if (needsFrame || animating) {
              draw(now);
              needsFrame = false;
            }

            // 9. RAF-rate readout + adaptive star budget (200 floor).
            fpsFrames += 1;
            if (now - fpsLast >= 500 && fpsRef.current) {
              const fps = Math.round((fpsFrames * 1000) / (now - fpsLast));
              fpsRef.current.textContent = fps + ' fps';
              fpsFrames = 0;
              fpsLast = now;
            }
            frameMsEma = frameMsEma * 0.94 + Math.min(60, now - frameLast) * 0.06;
            frameLast = now;
            if (now - introStart > 2500 && frameMsEma > 18 && starBudget > 200) {
              starBudget = 200;
            }
          };

          canvas.addEventListener('pointermove', onMove, { passive: true });
          canvas.addEventListener('pointerdown', onDown);
          canvas.addEventListener('pointerup', onUp);
          canvas.addEventListener('pointercancel', onCancel);
          canvas.addEventListener('pointerleave', onLeave);
          canvas.addEventListener('wheel', onWheel, { passive: false });
          canvas.addEventListener('keydown', onKey);
          canvas.addEventListener('contextmenu', onContext);
          canvas.addEventListener('dblclick', onDblClick);
          document.addEventListener('visibilitychange', onVisibility);

          buildSprites();
          const ro = new ResizeObserver(() => resize());
          ro.observe(stage);
          resize();
          needsFrame = true;

          apiRef.current = {
            focusCurrent,
            fitAll,
            exportPng,
            setProjection,
            toggleFocus: toggleFocusMode,
            toggleStress: (count) => setStress(!stressMode, count || 1000),
            exportLongPng,
            exportCycle,
            exportReport,
            closeDetail: () => {
              selectedId = null;
              focusSet = null;
              setDetailNode(null);
              needsFrame = true;
            },
            achieve: () => {
              // Reduced motion gets only the last 120ms of the gold wave.
              achieve = { start: performance.now() - (reduced ? 1080 : 0) };
              needsFrame = true;
            },
          };

          const stressApi = typeof window !== 'undefined'
            ? {
                on: (count) => setStress(true, count || 1000),
                off: () => setStress(false),
                toggle: (count) => setStress(!stressMode, count || 1000),
                count: (value) => setStress(true, value || 1000),
                active: () => stressMode,
              }
            : null;
          if (stressApi) window.__supervisorStress = stressApi;

          raf = requestAnimationFrame(frame);

          return () => {
            disposed = true;
            if (raf) cancelAnimationFrame(raf);
            ro.disconnect();
            canvas.removeEventListener('pointermove', onMove);
            canvas.removeEventListener('pointerdown', onDown);
            canvas.removeEventListener('pointerup', onUp);
            canvas.removeEventListener('pointercancel', onCancel);
            canvas.removeEventListener('pointerleave', onLeave);
            canvas.removeEventListener('wheel', onWheel);
            canvas.removeEventListener('keydown', onKey);
            canvas.removeEventListener('contextmenu', onContext);
            canvas.removeEventListener('dblclick', onDblClick);
            document.removeEventListener('visibilitychange', onVisibility);
            if (mq.removeEventListener) mq.removeEventListener('change', onMq);
            if (stressApi && window.__supervisorStress === stressApi) delete window.__supervisorStress;
            apiRef.current = null;
          };
        }, []);

        useEffect(() => {
          const api = apiRef.current;
          if (api && typeof api.setProjection === 'function') api.setProjection(projection);
        }, [projection]);

        useEffect(() => {
          refreshRef.current = refreshProjections;
        }, [refreshProjections]);

        // M2 annotations are written by the Host after turn/end; the projection
        // service is event-driven, so schedule a few snapshot refreshes to pull
        // the annotation (and the rework arc) onto the canvas without a manual
        // page reload.
        useEffect(() => {
          const count = projection && Array.isArray(projection.nodes) ? projection.nodes.length : 0;
          if (!refreshProjections) return;
          if (count === lastCountRef.current) return;
          lastCountRef.current = count;
          for (const timer of pollTimersRef.current) clearTimeout(timer);
          pollTimersRef.current = [1200, 3500, 7000, 12000, 20000, 30000].map((ms) => setTimeout(() => {
            const refresh = refreshRef.current;
            if (refresh && props.sessionId) refresh(props.sessionId);
          }, ms));
        }, [projection, refreshProjections, props.sessionId]);

        useEffect(() => () => {
          for (const timer of pollTimersRef.current) clearTimeout(timer);
          pollTimersRef.current = [];
        }, []);

        const reducedMotion = typeof window.matchMedia === 'function'
          && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        // DSH Chat has no public turn-jump service. The Chat rows expose
        // data-chat-turn and the shared [data-conversation-scroll] scrollport;
        // its public useChat snapshot gives the stable anchor key. Use those
        // semantic anchors, never another plugin's layout or CSS.
        const jumpToTurn = (turn) => {
          if (!Number.isInteger(turn) || typeof document === 'undefined') return false;
          const item = Array.isArray(chatItems) ? chatItems.find((entry) => entry.turn === turn) : null;
          const anchorKey = item && item.anchorKey;
          let target = Array.from(document.querySelectorAll('[data-chat-turn]'))
            .find((element) => Number(element.getAttribute('data-chat-turn')) === turn) || null;
          if (!target && anchorKey) {
            target = Array.from(document.querySelectorAll('[data-chat-anchor-key]'))
              .find((element) => element.getAttribute('data-chat-anchor-key') === anchorKey) || null;
          }
          if (!target) return false;
          const scroller = target.closest('[data-conversation-scroll]');
          if (scroller) {
            const rect = target.getBoundingClientRect();
            const scrollerRect = scroller.getBoundingClientRect();
            scroller.scrollTo({
              top: scroller.scrollTop + rect.top - scrollerRect.top - 80,
              behavior: reducedMotion ? 'auto' : 'smooth',
            });
          } else if (typeof target.scrollIntoView === 'function') {
            target.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' });
          }
          if (typeof target.animate === 'function') {
            target.animate(
              [{ outline: '2px solid rgba(255,209,102,0.9)' }, { outline: '2px solid rgba(255,209,102,0)' }],
              { duration: 1400, easing: 'ease-out' },
            );
          }
          return true;
        };

        const onJump = (turn) => {
          const ok = jumpToTurn(turn);
          if (ok) {
            setDetailNode(null);
            const api = apiRef.current;
            if (api && typeof api.closeDetail === 'function') api.closeDetail();
          }
          return ok;
        };

        const realView = projection && Array.isArray(projection.nodes) ? projection : null;
        const goalText = realView && realView.goal ? realView.goal : t('goalFallback');
        const remainingText = realView && Number.isFinite(realView.remaining)
          ? t('remainingValue').replace('{n}', String(realView.remaining))
          : t('remainingPending');
        const contextMenuNode = contextMenu && realView
          ? realView.nodes.find((node) => node.id === contextMenu.nodeId) || null
          : null;
        const stats = computeStats(realView ? realView.nodes : [], realView ? realView.remaining : null);

        const callApi = (payload) => {
          const sessionId = props && props.sessionId;
          if (!sessionId) return Promise.reject(new Error('no session'));
          return fetch('/supervisor/api', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ ...payload, sessionId }),
          }).then(async (response) => {
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.ok) throw new Error(data.error || 'supervisor api failed');
            if (typeof refreshProjections === 'function') refreshProjections(sessionId);
            return data;
          });
        };
        const editNode = (patch) => {
          if (!contextMenu) return;
          callApi({ action: 'edit', nodeId: contextMenu.nodeId, ...patch })
            .catch((error) => console.error('[supervisor] node edit failed', error));
        };
        const saveNote = (nodeId, note) => callApi({ action: 'edit', nodeId, note });
        const insertNode = (payload) => callApi({ action: 'insert', ...payload })
          .then(() => setInsertOpen(false))
          .catch((error) => console.error('[supervisor] insert failed', error));

        useEffect(() => {
          if (!contextMenu && !insertOpen && !exportOpen) return;
          const close = (event) => {
            if (insertOpen && event.target.closest && event.target.closest('.sup-dialog')) return;
            if (contextMenu && event.target.closest && event.target.closest('.sup-context')) return;
            if (exportOpen && event.target.closest && event.target.closest('.sup-export-menu')) return;
            setContextMenu(null);
            if (insertOpen) setInsertOpen(false);
            if (exportOpen) setExportOpen(false);
          };
          document.addEventListener('pointerdown', close, true);
          return () => document.removeEventListener('pointerdown', close, true);
        }, [contextMenu, insertOpen, exportOpen]);

        return h('div', {
          className: 'sup-root',
          ref: wrapRef,
          'data-mini': mini ? 'true' : 'false',
          style: { '--sup-gold': PAL.gold },
        },
          h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
          h('div', { className: 'sup-stage' },
            h('canvas', { ref: canvasRef, tabIndex: 0, 'aria-label': t('canvasAria') }),
            bridgeState !== 'ready' ? h('div', { className: 'sup-bridge' },
              bridgeState === 'error'
                ? t('bridgeError')
                : bridgeState === 'empty'
                  ? t('bridgeEmpty')
                  : t('bridgeWaiting')) : null,
            hoverNode ? h(NodeCard, {
              node: hoverNode,
              t,
              cardRef,
              pos: hoverPosRef.current,
            }) : null,
            h('div', { className: 'sup-hint' }, t('focusHint')),
            h('button', {
              type: 'button',
              className: 'sup-debug',
              'data-active': stressActive ? 'true' : 'false',
              title: 'Debug stress · 1000 nodes (window.__supervisorStress)',
              onClick: () => {
                const api = apiRef.current;
                if (api) api.toggleStress(1000);
              },
            }, stressActive ? '1000' : 'STRESS'),
            h('div', { className: 'sup-stats' },
              h('span', null, t('statsTurns') + ' ' + stats.turns),
              h('span', null, t('statsSteps') + ' ' + stats.steps),
              h('span', null, t('statsSuccess') + ' ' + Math.round(stats.success * 100) + '%'),
              h('span', null, t('statsCost') + ' $' + stats.cost.toFixed(3))),
            h('div', { className: 'sup-fps', ref: fpsRef, 'aria-hidden': true })),
          detailNode ? h(DetailDrawer, {
            key: detailNode.id,
            node: detailNode,
            t,
            onClose: () => {
              const api = apiRef.current;
              if (api && typeof api.closeDetail === 'function') api.closeDetail();
            },
            onJump,
            onSaveNote: saveNote,
          }) : null,
          contextMenuNode ? h(ContextMenu, {
            node: contextMenuNode,
            t,
            x: contextMenu.x,
            y: contextMenu.y,
            onEdit: editNode,
            onClose: () => setContextMenu(null),
          }) : null,
          insertOpen ? h(InsertDialog, {
            t,
            onClose: () => setInsertOpen(false),
            onInsert: insertNode,
          }) : null,
          exportOpen ? h(ExportMenu, {
            t,
            onPng: () => apiRef.current && apiRef.current.exportLongPng(),
            onCycle: () => apiRef.current && apiRef.current.exportCycle(),
            onReport: () => apiRef.current && apiRef.current.exportReport(),
            onClose: () => setExportOpen(false),
          }) : null,
          h(Toolbar, {
            mini,
            compact,
            t,
            goal: goalText,
            remaining: remainingText,
            focusActive,
            onFocus: () => apiRef.current && apiRef.current.toggleFocus(),
            onFit: () => apiRef.current && apiRef.current.fitAll(true),
            onAchieve: () => apiRef.current && apiRef.current.achieve(),
            onInsert: () => setInsertOpen(true),
            onExport: () => setExportOpen(true),
            onClose: onClose,
          }));
      };
    }

    // ─────────────────────────────────────────────────────────────────────
    // Entry control in the composer tool row
    // ─────────────────────────────────────────────────────────────────────
    function makeOpenButton(t, onOpen) {
      return function SupervisorOpen() {
        return h('button', {
          type: 'button',
          className: 'sup-open',
          title: t('open'),
          'aria-label': t('open'),
          onClick: onOpen,
        },
          h('svg', { className: 'sup-open-icon', viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true },
            h('path', { d: 'M8 1.4V8.6', stroke: '#7C6CF0', strokeWidth: 1.5, strokeLinecap: 'round' }),
            h('circle', { cx: 8, cy: 2.3, r: 1.7, fill: '#7C6CF0' }),
            h('circle', { cx: 8, cy: 5.3, r: 1.7, fill: '#3B9DF8' }),
            h('circle', { cx: 8, cy: 8.4, r: 1.7, fill: '#22C08A' }),
            h('path', { d: 'M8 9.3V11.1', stroke: '#FFD166', strokeWidth: 1.1, strokeDasharray: '1.5 2', strokeLinecap: 'round' }),
            h('rect', { x: 6.5, y: 11.3, width: 3, height: 3, rx: 0.5, fill: '#FFD166', transform: 'rotate(45 8 12.8)' })),
          h('span', { className: 'sup-open-label' }, t('short')));
      };
    }

    // ─────────────────────────────────────────────────────────────────────
    // Client plugin
    // ─────────────────────────────────────────────────────────────────────
    function makeTranslator(ctx) {
      let t = (key) => DICT.zh[key] || key;
      try {
        const locale = ctx.get('locale');
        if (locale && typeof locale.register === 'function') {
          for (const lang of Object.keys(DICT)) {
            try { locale.register(NS, lang, DICT[lang]); } catch (err) { /* locale is optional */ }
          }
        }
        if (locale && typeof locale.bind === 'function') {
          const bound = locale.bind(NS);
          if (typeof bound === 'function') {
            t = (key) => {
              try {
                const value = bound(key);
                return typeof value === 'string' && value ? value : (DICT.zh[key] || key);
              } catch (err) {
                return DICT.zh[key] || key;
              }
            };
          }
        }
      } catch (err) { /* keep fallback copy */ }
      return t;
    }

    function apply(ctx) {
      const t = makeTranslator(ctx);

      const open = (tries) => {
        const nav = ctx.get('sidebarRight');
        if (!nav || typeof nav.openTab !== 'function') {
          if ((tries || 0) > 0) setTimeout(() => open((tries || 0) - 1), 250);
          else console.error('[supervisor] sidebarRight navigation is unavailable');
          return;
        }
        try {
          nav.openTab(KIND);
        } catch (err) {
          if ((tries || 0) > 0) setTimeout(() => open((tries || 0) - 1), 250);
          else console.error('[supervisor] could not open the supervisor tab', err);
        }
      };

      const close = () => {
        const layout = ctx.get('layout');
        if (layout && typeof layout.closeRightbar === 'function') {
          try { layout.closeRightbar(); } catch (err) { console.error('[supervisor] close failed', err); }
        }
      };

      const sessions = ctx.get('sessions');
      const refreshProjections = (sessionId) => {
        if (!sessions || typeof sessions.refreshProjections !== 'function' || !sessionId) return;
        try {
          void Promise.resolve(sessions.refreshProjections(sessionId)).catch(() => {});
        } catch (err) { /* projection refresh is best-effort */ }
      };

      const Body = makeBody(t, close, refreshProjections);
      const Open = makeOpenButton(t, () => open(6));

      // 1. Tab type. sidebar-right may not be active at our activation tick, so
      //    install defensively and retry briefly instead of failing silently.
      ctx.effect(() => {
        let disposeType = null;
        let timer = 0;
        let tries = 0;
        let cancelled = false;
        const install = () => {
          if (cancelled) return;
          const tabs = ctx.get('sidebarRightTabs');
          if (tabs && typeof tabs.register === 'function') {
            try {
              disposeType = tabs.register({
                id: PLUGIN_ID,
                kind: KIND,
                title: () => t('title'),
              });
            } catch (err) {
              console.error('[supervisor] tab type registration failed', err);
            }
            return;
          }
          if (++tries < 50) timer = setTimeout(install, 200);
          else console.error('[supervisor] sidebarRightTabs never became available');
        };
        install();
        return () => {
          cancelled = true;
          clearTimeout(timer);
          try { if (disposeType) disposeType(); } catch (err) { /* ignore */ }
        };
      }, 'supervisor: tab type');

      // 2. Tab body. Keyed by the type id, as the sidebar-right contract requires.
      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab',
        key: PLUGIN_ID,
      }, Body)), 'supervisor: tab body');

      // 3. Entry control in the composer tool row.
      ctx.effect(() => ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
        name: 'conversation.input.left',
        id: 'supervisor.open',
        order: 40,
        label: () => t('open'),
      }, Open)), 'supervisor: open control');
    }

    return { inject: ['slots'], apply };
  },
});
