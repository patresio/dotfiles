// =============================================================================
// app.js — cheatsheet interativo (atalhos, aprender, treino, teclas globais)
// Dados: data.js (TOOLS) e learning.js (TOOL_GROUPS, KEY_OWNERSHIP, LEARNING_GUIDES)
// =============================================================================
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const main = $('#main');
  const sidebar = $('#sidebar');
  const search = $('#search');
  const toolById = Object.fromEntries(TOOLS.map((t) => [t.id, t]));
  const toolOrder = TOOL_GROUPS.flatMap((g) => g.tools).filter((id) => toolById[id]);

  const ORIGINS = { 'padrão': 'padrao', nosso: 'nosso', plugin: 'plugin' };
  const ORIGIN_LABEL = { 'padrão': 'Padrão', nosso: 'Nosso', plugin: 'Plugin' };

  const state = { origin: 'todos', query: '' };

  // localStorage pode falhar (modo privado, bloqueado): tudo é opcional.
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sem persistência */ }
    },
  };

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function highlight(text, query) {
    const safe = esc(text);
    if (!query) return safe;
    const words = query.trim().split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!words.length) return safe;
    return safe.replace(new RegExp(`(${words.join('|')})`, 'gi'), '<mark>$1</mark>');
  }

  // ------------------------------------------------------------------ Teclas
  // "Ctrl+Shift+H / Prefix → c" vira <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>H</kbd> ou ...
  const KEY_WORDS = /^(Ctrl|Shift|Alt|Super|Cmd|Enter|Esc|Tab|Space|Backspace|Del|Insert|Home|End|PageUp|PageDown|Prefix|[A-Za-z0-9]{1,2}|[^\sA-Za-z0-9]{1,3}|F\d{1,2}|[←→↑↓]|\d\.\.\d|<[^>]+>|Ctrl\+.*)$/;

  function renderKey(token) {
    if (token === '…' || token === '...') return '<span class="k-plus">…</span>';
    const cls = token === 'Space' || token === 'Prefix' ? ' class="leader"' : '';
    return `<kbd${cls}>${esc(token)}</kbd>`;
  }

  function renderStep(step) {
    return step.split(/\s+/).filter(Boolean).map((token) => {
      if (token.length > 1 && token.includes('+') && !/^\++$/.test(token)) {
        return token.split('+').map((part) => renderKey(part || '+')).join('<span class="k-plus">+</span>');
      }
      if (!KEY_WORDS.test(token) && token.length > 3 && /^[a-zà-ú]/i.test(token)) {
        return `<span class="k-text">${esc(token)}</span>`;
      }
      return renderKey(token);
    }).join(' ');
  }

  function renderKeys(keys) {
    let note = '';
    const text = String(keys).replace(/\s*\(([^)]*)\)\s*$/, (_, n) => { note = n; return ''; });
    const html = text.split(' / ').map((alt) => {
      if (/^[A-Za-zÀ-ú ]{8,}$/.test(alt.trim()) && !/\b(Ctrl|Alt|Shift|Space|Enter|Esc|Tab)\b/.test(alt)) {
        return `<span class="k-text">${esc(alt)}</span>`;
      }
      return alt.split(/\s*→\s*/).map(renderStep).join(' <span class="k-then">→</span> ');
    }).join(' <span class="k-or">/</span> ');
    return html + (note ? ` <span class="k-note">${esc(note)}</span>` : '');
  }

  const badge = (origin) => `<span class="badge ${ORIGINS[origin] || 'padrao'}">${ORIGIN_LABEL[origin] || origin}</span>`;

  // ------------------------------------------------------------------ Sidebar
  function renderSidebar(activeId) {
    sidebar.innerHTML = TOOL_GROUPS.map((group) => {
      const links = group.tools.filter((id) => toolById[id]).map((id) => {
        const tool = toolById[id];
        const count = (tool.shortcuts || []).length + (tool.sections || []).reduce((n, s) => n + s.cmds.length, 0);
        return `<a class="side-link${id === activeId ? ' active' : ''}" href="#/tool/${id}">
          <span class="side-icon">${tool.icon}</span><span>${esc(tool.name)}</span><span class="side-count">${count}</span></a>`;
      }).join('');
      return `<div class="side-group"><div class="side-group-title">${group.icon} ${esc(group.name)}</div>${links}</div>`;
    }).join('');
  }

  // ------------------------------------------------------------------ Busca
  function matches(text, query) {
    const hay = text.toLowerCase();
    return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
  }

  function originOk(origin) {
    return state.origin === 'todos' || ORIGINS[origin] === state.origin;
  }

  // ------------------------------------------------------------------ Atalhos
  function shortcutRow(s, query, toolTag) {
    return `<div class="row">
      <div class="row-keys">${renderKeys(s.keys)}</div>
      <div class="row-action">${highlight(s.action, query)}${badge(s.origin)}
        ${toolTag ? `<span class="tool-tag">${esc(toolTag)}</span>` : ''}
        ${s.tip ? `<span class="row-tip">${esc(s.tip)}</span>` : ''}</div>
    </div>`;
  }

  function cmdRow(c, query, toolTag) {
    return `<div class="cmd" data-copy="${esc(c.example || c.key)}" title="Clique para copiar">
      <code>${highlight(c.key, query)}</code>
      <div class="cmd-desc">${highlight(c.desc, query)}
        ${toolTag ? `<span class="when">${esc(toolTag)}</span>` : ''}
        ${c.when ? `<span class="when">Quando: ${esc(c.when)}</span>` : ''}
        ${c.example && c.example !== c.key ? `<span class="ex">$ ${esc(c.example)}</span>` : ''}</div>
    </div>`;
  }

  // Legenda: de onde vem cada atalho (o filtro usa a mesma divisão).
  const sourceExplanation = {
    padrao: 'Padrão: vem de fábrica na ferramenta — vale em qualquer máquina.',
    nosso: 'Nosso: personalizado neste dotfiles (arquivo no topo da página).',
    plugin: 'Plugin: vem de um plugin que instalamos.',
  };

  function filterBar(counts) {
    const opts = [['todos', 'Todos'], ['padrao', 'Padrão'], ['nosso', 'Nossos'], ['plugin', 'Plugins']];
    return `<div class="toolbar">${opts.map(([id, label]) =>
      `<button class="filter${state.origin === id ? ' active' : ''}" data-origin="${id}">${label}<span class="n">${counts[id] ?? 0}</span></button>`).join('')}
      <span class="toolbar-note" title="${esc(Object.values(sourceExplanation).join('\n'))}">${esc(sourceExplanation[state.origin] || 'Clique num comando para copiar')}</span></div>`;
  }

  function countOrigins(list) {
    const counts = { todos: list.length, padrao: 0, nosso: 0, plugin: 0 };
    list.forEach((s) => { counts[ORIGINS[s.origin] || 'padrao'] += 1; });
    return counts;
  }

  function renderTool(id) {
    const tool = toolById[id] || toolById[toolOrder[0]];
    renderSidebar(tool.id);
    const shortcuts = (tool.shortcuts || []).filter((s) => originOk(s.origin));
    const byContext = new Map();
    shortcuts.forEach((s) => {
      if (!byContext.has(s.context)) byContext.set(s.context, []);
      byContext.get(s.context).push(s);
    });

    const cards = [...byContext].map(([ctx, list]) =>
      `<section class="card"><div class="card-title"><span>${esc(ctx)}</span><span>${list.length}</span></div>
        ${list.map((s) => shortcutRow(s)).join('')}</section>`).join('');

    const sections = state.origin === 'todos' || state.origin === 'nosso'
      ? (tool.sections || []).map((sec) => `<section class="section">
          <h2>${esc(sec.title)}</h2>
          ${sec.tip ? `<p class="tip"><strong>${esc(sec.tip.title)}:</strong> ${esc(sec.tip.content).replace(/`([^`]+)`/g, '<code>$1</code>')}</p>` : ''}
          <div class="card">${sec.cmds.map((c) => cmdRow(c)).join('')}</div></section>`).join('')
      : '';

    const guides = LEARNING_GUIDES.filter((g) => g.tool === tool.id);

    main.innerHTML = `
      <div class="hero">
        <div class="hero-top"><div class="hero-icon">${tool.icon}</div>
          <div><h1>${esc(tool.name)}</h1><p class="hero-tagline">${esc(tool.tagline)}</p></div></div>
        <p class="hero-intro">${esc(tool.intro)}</p>
        <div class="hero-meta">
          <span class="chip" data-copy="${esc(tool.config)}" title="Copiar caminho">⚙ ${esc(tool.config)}</span>
          ${guides.length ? `<a class="chip" href="#/learn">📚 ${guides.length} lições de ${esc(tool.name)}</a>` : ''}
        </div>
      </div>
      ${(tool.shortcuts || []).length ? filterBar(countOrigins(tool.shortcuts)) : ''}
      ${cards ? `<div class="cards">${cards}</div>` : ((tool.shortcuts || []).length ? '<p class="empty">Nenhum atalho com esse filtro.</p>' : '')}
      ${sections}`;
  }

  function renderGlobalSearch(query) {
    renderSidebar(null);
    const hits = [];
    TOOLS.forEach((tool) => {
      (tool.shortcuts || []).forEach((s) => {
        if (originOk(s.origin) && matches(`${s.keys} ${s.action} ${s.context} ${s.tip || ''} ${tool.name}`, query)) {
          hits.push({ type: 's', tool, item: s });
        }
      });
      (tool.sections || []).forEach((sec) => sec.cmds.forEach((c) => {
        if (matches(`${c.key} ${c.desc} ${c.when || ''} ${c.example || ''} ${tool.name} ${sec.title}`, query)) {
          hits.push({ type: 'c', tool, item: c });
        }
      }));
    });

    const shortcuts = hits.filter((h) => h.type === 's');
    const cmds = hits.filter((h) => h.type === 'c');
    main.innerHTML = `
      <div class="hero"><h1>Busca: “${esc(query)}”</h1>
        <p class="hero-tagline">${hits.length} resultado(s) em todas as ferramentas</p></div>
      ${shortcuts.length ? `<div class="card">${shortcuts.map((h) => shortcutRow(h.item, query, `${h.tool.icon} ${h.tool.name} · ${h.item.context}`)).join('')}</div>` : ''}
      ${cmds.length ? `<section class="section"><h2>Comandos</h2><div class="card">${cmds.map((h) => cmdRow(h.item, query, `${h.tool.icon} ${h.tool.name}`)).join('')}</div></section>` : ''}
      ${hits.length ? '' : '<p class="empty">Nada encontrado. Tente outra palavra (ex.: “split”, “copiar”, “commit”).</p>'}`;
  }

  // ------------------------------------------------------------------ Aprender
  function renderLearnList() {
    renderSidebar(null);
    const done = store.get('cs-done', {});
    main.innerHTML = `
      <div class="hero"><h1>Aprender</h1>
        <p class="hero-intro">Trilhas curtas e práticas. Cada lição tem um exercício — faça no terminal ao lado.
        Comece pelo Neovim na ordem: cada lição usa o que a anterior ensinou.</p></div>
      <div class="guides">${LEARNING_GUIDES.map((g) => `
        <a class="guide-card" href="#/learn/${g.id}">
          <span class="level ${esc(g.level)}">${esc(g.level)}</span>
          <h3>${esc(g.title)}</h3><p>${esc(g.goal)}</p>
          <span class="${done[g.id] ? 'done' : 'k-note'}">${done[g.id] ? '✓ concluída' : `${g.steps.length} passos · ${esc(toolById[g.tool]?.name || g.tool)}`}</span>
        </a>`).join('')}</div>`;
  }

  function renderLesson(id) {
    const idx = LEARNING_GUIDES.findIndex((g) => g.id === id);
    if (idx < 0) return renderLearnList();
    renderSidebar(null);
    const g = LEARNING_GUIDES[idx];
    const prev = LEARNING_GUIDES[idx - 1];
    const next = LEARNING_GUIDES[idx + 1];
    const done = store.get('cs-done', {});
    main.innerHTML = `
      <article class="lesson">
        <a class="lesson-back" href="#/learn">← todas as lições</a>
        <h1>${esc(g.title)}</h1>
        <p class="lesson-goal"><span class="level ${esc(g.level)}">${esc(g.level)}</span> ${esc(g.goal)}</p>
        ${g.steps.map((s, i) => `<div class="step"><span class="step-n">${i + 1}</span>
          <div class="row-keys">${renderKeys(s.keys)}</div><div class="step-text">${esc(s.text)}</div></div>`).join('')}
        <div class="practice"><strong>Pratique:</strong> ${esc(g.practice)}</div>
        <div class="lesson-nav">
          ${prev ? `<a class="btn" href="#/learn/${prev.id}">← ${esc(prev.title)}</a>` : '<span></span>'}
          <button class="btn ${done[g.id] ? 'good' : 'primary'}" data-done="${g.id}">${done[g.id] ? '✓ Concluída' : 'Marcar como concluída'}</button>
          ${next ? `<a class="btn" href="#/learn/${next.id}">${esc(next.title)} →</a>` : '<span></span>'}
        </div>
      </article>`;
  }

  // ------------------------------------------------------------------ Treino
  // Flashcard: mostra a AÇÃO, você lembra a TECLA. Os que você erra ganham peso
  // e voltam mais vezes (repetição espaçada simples, salva no navegador).
  const train = { tool: store.get('cs-train-tool', 'todos'), card: null, revealed: false, ok: 0, total: 0 };

  function trainPool() {
    return TOOLS.filter((t) => train.tool === 'todos' || t.id === train.tool)
      .flatMap((t) => (t.shortcuts || []).map((s) => ({ tool: t, s, id: `${t.id}|${s.keys}` })));
  }

  function nextCard() {
    const pool = trainPool();
    const weights = store.get('cs-weights', {});
    const total = pool.reduce((n, c) => n + (weights[c.id] || 1), 0);
    let r = Math.random() * total;
    train.card = pool.find((c) => (r -= weights[c.id] || 1) <= 0) || pool[0];
    train.revealed = false;
    renderTrain();
  }

  function answer(knew) {
    if (!train.card || !train.revealed) return;
    const weights = store.get('cs-weights', {});
    const w = weights[train.card.id] || 1;
    weights[train.card.id] = knew ? Math.max(0.25, w / 2) : Math.min(8, w * 2);
    store.set('cs-weights', weights);
    train.total += 1;
    if (knew) train.ok += 1;
    nextCard();
  }

  function renderTrain() {
    renderSidebar(null);
    if (!train.card) { nextCard(); return; }
    const c = train.card;
    const options = ['<option value="todos">Todas as ferramentas</option>']
      .concat(toolOrder.filter((id) => (toolById[id].shortcuts || []).length)
        .map((id) => `<option value="${id}"${train.tool === id ? ' selected' : ''}>${toolById[id].icon} ${esc(toolById[id].name)}</option>`));
    main.innerHTML = `
      <div class="train">
        <div class="hero"><h1>Treino</h1><p class="hero-tagline">Leia a ação, lembre a tecla, revele e seja honesto. Os que você erra voltam mais.</p></div>
        <div class="train-controls">
          <select id="train-tool" aria-label="Ferramenta">${options.join('')}</select>
          <span class="score">acertos <b>${train.ok}</b> / ${train.total}</span>
        </div>
        <div class="flash">
          <div class="flash-tool">${c.tool.icon} ${esc(c.tool.name)}</div>
          <div class="flash-q">${esc(c.s.action)}</div>
          <div class="flash-ctx">${esc(c.s.context)} ${badge(c.s.origin)}</div>
          <div class="flash-a">${train.revealed ? renderKeys(c.s.keys) : '<span class="flash-hidden">Qual é a tecla? <kbd>Space</kbd> revela</span>'}</div>
          <div class="flash-actions">${train.revealed
            ? '<button class="btn good" data-answer="1">Sabia <kbd>y</kbd></button><button class="btn bad" data-answer="0">Não sabia <kbd>n</kbd></button>'
            : '<button class="btn primary" data-reveal>Revelar <kbd>Space</kbd></button>'}</div>
        </div>
      </div>`;
  }

  // ------------------------------------------------------------------ Teclas globais
  function renderKeysPage() {
    renderSidebar(null);
    main.innerHTML = `
      <div class="hero"><h1>Teclas globais</h1>
        <p class="hero-intro">Atalhos que valem no shell ou no terminal inteiro. Cada tecla tem um único dono — assim nada briga com nada.</p></div>
      <div class="card"><table class="owners">
        <thead><tr><th>Tecla</th><th>Dono</th><th>Detalhe</th></tr></thead>
        <tbody>${KEY_OWNERSHIP.map((k) => `<tr>
          <td><div class="row-keys">${renderKeys(k.key)}</div></td>
          <td><strong>${esc(k.owner)}</strong><br><code>${esc(k.widget)}</code></td>
          <td class="note">${esc(k.note)}</td></tr>`).join('')}</tbody>
      </table></div>`;
  }

  // ------------------------------------------------------------------ Roteamento
  function route() {
    const hash = location.hash.replace(/^#\/?/, '');
    const [mode, arg] = hash.split('/');
    document.querySelectorAll('.mode').forEach((a) => {
      const m = a.dataset.mode;
      a.classList.toggle('active', (m === 'reference' && (!mode || mode === 'tool')) || (m === 'keymap' && mode === 'keys') || m === mode);
    });
    sidebar.classList.remove('open');

    if (state.query) return renderGlobalSearch(state.query);
    if (mode === 'learn') return arg ? renderLesson(arg) : renderLearnList();
    if (mode === 'train') return renderTrain();
    if (mode === 'keys') return renderKeysPage();
    return renderTool(mode === 'tool' && arg ? arg : store.get('cs-last-tool', toolOrder[0]));
  }

  function currentToolId() {
    const m = location.hash.match(/#\/tool\/([\w-]+)/);
    return m ? m[1] : store.get('cs-last-tool', toolOrder[0]);
  }

  window.addEventListener('hashchange', () => {
    const id = location.hash.match(/#\/tool\/([\w-]+)/);
    if (id) store.set('cs-last-tool', id[1]);
    if (state.query) { state.query = ''; search.value = ''; }
    route();
    main.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  });

  // ------------------------------------------------------------------ Tema
  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    store.set('cs-theme', theme);
    $('#theme-btn').textContent = theme === 'light' ? '☾' : '☀';
  }
  const prefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
  setTheme(store.get('cs-theme', prefersLight ? 'light' : 'dark'));

  // ------------------------------------------------------------------ Eventos
  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1600);
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast(`Copiado: ${text}`); } catch { toast('Não foi possível copiar'); }
  }

  search.addEventListener('input', () => {
    state.query = search.value.trim();
    route();
  });

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-origin],[data-copy],[data-done],[data-reveal],[data-answer],[data-close]');
    if (!t) return;
    if (t.dataset.origin) { state.origin = t.dataset.origin; route(); }
    else if (t.dataset.copy) copy(t.dataset.copy);
    else if (t.dataset.done) {
      const done = store.get('cs-done', {});
      done[t.dataset.done] = !done[t.dataset.done];
      store.set('cs-done', done);
      route();
    } else if (t.hasAttribute('data-reveal')) { train.revealed = true; renderTrain(); }
    else if (t.dataset.answer) answer(t.dataset.answer === '1');
    else if (t.hasAttribute('data-close')) $('#help').hidden = true;
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'train-tool') {
      train.tool = e.target.value;
      store.set('cs-train-tool', train.tool);
      nextCard();
    }
  });

  $('#theme-btn').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'));
  $('#help-btn').addEventListener('click', () => { $('#help').hidden = false; });
  $('#help').addEventListener('click', (e) => { if (e.target.id === 'help') e.target.hidden = true; });
  $('#menu-btn').addEventListener('click', () => sidebar.classList.toggle('open'));

  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    if (e.key === 'Escape') {
      if (!$('#help').hidden) { $('#help').hidden = true; return; }
      if (state.query || typing) { search.value = ''; state.query = ''; search.blur(); route(); }
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;

    const inTrain = location.hash.startsWith('#/train');
    if (inTrain && e.key === ' ') { e.preventDefault(); if (!train.revealed) { train.revealed = true; renderTrain(); } return; }
    if (inTrain && train.revealed && (e.key === 'y' || e.key === 'n')) { answer(e.key === 'y'); return; }

    const routes = { 1: '#/', 2: '#/learn', 3: '#/train', 4: '#/keys' };
    if (e.key === '/') { e.preventDefault(); search.focus(); search.select(); }
    else if (routes[e.key]) location.hash = routes[e.key];
    else if (e.key === 't') setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
    else if (e.key === '?') $('#help').hidden = false;
    else if (e.key === '[' || e.key === ']') {
      const i = toolOrder.indexOf(currentToolId());
      const next = toolOrder[(i + (e.key === ']' ? 1 : -1) + toolOrder.length) % toolOrder.length];
      location.hash = `#/tool/${next}`;
    }
  });

  route();
})();
