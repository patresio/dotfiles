var state = {
  activeToolId: TOOLS[0] ? TOOLS[0].id : null,
  query: '',
  mode: 'reference',
};

function init() {
  renderNav();
  render();

  var search = document.getElementById('search');
  var modalOverlay = document.getElementById('modal-overlay');
  var modalClose = document.getElementById('modal-close');
  document.querySelectorAll('.hub-mode').forEach(function(btn) {
    btn.addEventListener('click', function() {
      state.mode = btn.dataset.mode;
      document.querySelectorAll('.hub-mode').forEach(function(x) { x.classList.toggle('active', x === btn); });
      render();
    });
  });

  search.addEventListener('input', function(e) {
    state.query = e.target.value.toLowerCase();
    render();
  });

  modalClose.addEventListener('click', closeModal);
  modalOverlay.addEventListener('click', function(e) {
    if (e.target === modalOverlay) closeModal();
  });

  document.addEventListener('keydown', function(e) {
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT') {
      e.preventDefault();
      search.focus();
    }
    if (e.key === 'Escape') {
      if (modalOverlay.classList.contains('open')) {
        closeModal();
        return;
      }
      search.value = '';
      state.query = '';
      search.blur();
      render();
    }
  });
}

function renderNav() {
  var nav = document.getElementById('tool-nav');
  nav.innerHTML = TOOLS.map(function(tool) {
    var active = tool.id === state.activeToolId ? ' active' : '';
    return '<button class="tool-nav-btn' + active + '" data-tool="' + tool.id + '">' + tool.icon + ' ' + esc(tool.name) + '</button>';
  }).join('');

  nav.querySelectorAll('.tool-nav-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      state.activeToolId = btn.dataset.tool;
      renderNav();
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
}

function render() {
  var tool = getActiveTool();
  var content = document.getElementById('content');

  if (!tool) {
    content.innerHTML = '<div class="empty-state"><span class="emoji">⚠</span>Nenhuma ferramenta encontrada</div>';
    return;
  }

  var matchedShortcuts = filterShortcuts(tool.shortcuts || [], state.query, tool.name);
  var matchedSections = filterSections(tool.sections || [], state.query, tool.name);
  var totalItems = countItems(matchedSections) + matchedShortcuts.length;

  if (state.query && totalItems === 0) {
    content.innerHTML = '<div class="tool-page"><div class="empty-state"><span class="emoji">🔍</span>Nenhum resultado para "' + esc(state.query) + '" em ' + esc(tool.name) + '</div></div>';
    return;
  }

  var html = '';
  html += '<section class="tool-page">';
  html += renderHero(tool, matchedSections, matchedShortcuts);
  html += renderOverview(tool, matchedSections, matchedShortcuts);
  html += renderModePanel(tool);

  if (matchedShortcuts.length > 0) {
    html += '<section class="section">';
    html += '<div class="section-title">Atalhos do App</div>';
    html += '<div class="card-grid">';
    matchedShortcuts.forEach(function(shortcut) {
      html += renderShortcutCard(tool, shortcut);
    });
    html += '</div></section>';
  }

  matchedSections.forEach(function(section) {
    html += '<section class="section">';
    html += '<div class="section-title">' + esc(section.title) + '</div>';
    html += '<div class="card-grid">';
    section.cmds.forEach(function(cmd) {
      html += renderCommandCard(tool, section, cmd);
    });
    html += '</div>';
    if (section.tip) {
      html += '<div class="tip-box">';
      html += '<div class="tip-box-title">' + esc(section.tip.title) + '</div>';
      html += '<div class="tip-box-content">' + esc(section.tip.content) + '</div>';
      html += '</div>';
    }
    html += '</section>';
  });

  html += '</section>';
  content.innerHTML = html;
  bindCards(tool, matchedSections, matchedShortcuts);
}

function renderHero(tool, sections, shortcuts) {
  var html = '';
  html += '<div class="tool-hero">';
  html += '<div class="tool-icon-lg">' + tool.icon + '</div>';
  html += '<div>';
  html += '<div class="tool-hero-title">' + esc(tool.name) + '</div>';
  html += '<div class="tool-hero-tagline">' + esc(tool.tagline) + '</div>';
  html += '<div class="tool-intro">';
  html += '<p>' + esc(tool.intro) + '</p>';
  html += '<div class="config-location">📍 ' + esc(tool.config) + '</div>';
  html += '</div>';
  html += '</div>';
  html += '<div class="tool-badge">' + esc(tool.badge) + '</div>';
  html += '</div>';
  return html;
}

function renderOverview(tool, sections, shortcuts) {
  var html = '';
  html += '<section class="section">';
  html += '<div class="section-title">Visão Geral</div>';
  html += '<div class="overview-grid">';
  html += '<div class="overview-card"><div class="overview-label">Ferramenta</div><div class="overview-value">' + esc(tool.name) + '</div></div>';
  html += '<div class="overview-card"><div class="overview-label">Atalhos</div><div class="overview-value">' + shortcuts.length + '</div></div>';
  html += '<div class="overview-card"><div class="overview-label">Comandos</div><div class="overview-value">' + countItems(sections) + '</div></div>';
  html += '<div class="overview-card"><div class="overview-label">Arquivo de config</div><div class="overview-value">' + esc(tool.config) + '</div></div>';
  html += '</div></section>';
  return html;
}

function renderModePanel(tool) {
  var html = '';
  html += '<section class="section hub-panel">';
  html += '<div class="section-title">Modos do Hub</div>';
  html += '<div class="card-grid">';
  html += '<article class="ref-card"><div class="ref-card-header"><div class="ref-card-title">Referência</div><div class="ref-card-level">oficial</div></div><div class="ref-card-desc">Navegação por ferramenta, comandos e atalhos com foco em consulta rápida.</div></article>';
  html += '<article class="ref-card"><div class="ref-card-header"><div class="ref-card-title">Aprender</div><div class="ref-card-level">guiado</div></div><div class="ref-card-desc">Agrupa ferramentas por trilha de aprendizado, ordem sugerida e primeiros passos.</div></article>';
  html += '<article class="ref-card"><div class="ref-card-header"><div class="ref-card-title">Mapa de teclas</div><div class="ref-card-level">atalhos</div></div><div class="ref-card-desc">Resume quem possui cada atalho importante, evitando conflitos entre camadas.</div></article>';
  html += '<article class="ref-card"><div class="ref-card-header"><div class="ref-card-title">Busca global</div><div class="ref-card-level">index</div></div><div class="ref-card-desc">Pesquisa local em toda a base da cheatsheet, sem depender de rede.</div></article>';
  html += '</div></section>';
  return html;
}

function renderShortcutCard(tool, shortcut) {
  return [
    '<article class="ref-card" data-kind="shortcut" data-tool="', esc(tool.id), '" data-key="', escAttr(shortcut.keys), '">',
    '<div class="ref-card-header">',
    '<div class="ref-card-title">', esc(shortcut.keys), '</div>',
    '<div class="ref-card-level">atalho</div>',
    '</div>',
    '<div class="ref-card-desc">', esc(shortcut.action), '</div>',
    '<div class="ref-card-meta">',
    '<span class="ref-chip context">', esc(shortcut.context), '</span>',
    '<span class="ref-chip">clique para detalhes</span>',
    '</div>',
    '</article>'
  ].join('');
}

function renderCommandCard(tool, section, cmd) {
  return [
    '<article class="ref-card" data-kind="command" data-tool="', esc(tool.id), '" data-section="', escAttr(section.title), '" data-key="', escAttr(cmd.key), '">',
    '<div class="ref-card-header">',
    '<div class="ref-card-title">', esc(cmd.key), '</div>',
    '<div class="ref-card-level">', esc(levelLabel(section.level)), '</div>',
    '</div>',
    '<div class="ref-card-desc">', esc(cmd.desc), '</div>',
    '<div class="ref-card-meta">',
    (cmd.when ? '<span class="ref-chip context">uso: ' + esc(cmd.when) + '</span>' : ''),
    (cmd.example ? '<span class="ref-chip example">exemplo</span>' : ''),
    '</div>',
    '</article>'
  ].join('');
}

function bindCards(tool, sections, shortcuts) {
  document.querySelectorAll('.ref-card').forEach(function(card) {
    card.addEventListener('click', function() {
      var kind = card.dataset.kind;
      if (kind === 'shortcut') {
        var shortcut = shortcuts.find(function(item) { return item.keys === card.dataset.key; });
        if (shortcut) openShortcutModal(tool, shortcut);
        return;
      }

      var section = sections.find(function(item) { return item.title === card.dataset.section; });
      if (!section) return;
      var cmd = section.cmds.find(function(item) { return item.key === card.dataset.key; });
      if (!cmd) return;
      openCommandModal(tool, section, cmd);
    });
  });
}

function openShortcutModal(tool, shortcut) {
  var html = '';
  html += '<div class="modal-body">';
  html += '<div class="modal-top">';
  html += '<div>';
  html += '<div class="modal-title">' + esc(shortcut.action) + '</div>';
  html += '<div class="modal-subtitle">' + esc(shortcut.keys) + '</div>';
  html += '</div>';
  html += '<div class="tool-badge">' + esc(tool.name) + '</div>';
  html += '</div>';
  html += '<div class="modal-grid">';
  html += '<div class="modal-box"><div class="modal-label">Tipo</div><div class="modal-text">Atalho nativo do app</div></div>';
  html += '<div class="modal-box"><div class="modal-label">Contexto</div><div class="modal-text">' + esc(shortcut.context) + '</div></div>';
  html += '</div>';
  html += '<div class="modal-section"><div class="modal-label">Como usar</div><div class="modal-code">' + esc(shortcut.keys) + '</div></div>';
  html += '<div class="modal-section"><div class="modal-label">O que faz</div><div class="modal-text">' + esc(shortcut.action) + ' dentro de ' + esc(tool.name) + '.</div></div>';
  html += '<div class="modal-section"><div class="modal-label">Caso de uso</div><div class="modal-text">Use este atalho quando estiver trabalhando em ' + esc(tool.name) + ' e quiser acelerar a operação sem sair do teclado.</div></div>';
  html += '</div>';
  openModal(html);
}

function openCommandModal(tool, section, cmd) {
  var html = '';
  html += '<div class="modal-body">';
  html += '<div class="modal-top">';
  html += '<div>';
  html += '<div class="modal-title">' + esc(cmd.desc) + '</div>';
  html += '<div class="modal-subtitle">' + esc(cmd.key) + '</div>';
  html += '</div>';
  html += '<div class="tool-badge">' + esc(tool.name) + '</div>';
  html += '</div>';
  html += '<div class="modal-grid">';
  html += '<div class="modal-box"><div class="modal-label">Seção</div><div class="modal-text">' + esc(section.title) + '</div></div>';
  html += '<div class="modal-box"><div class="modal-label">Nível</div><div class="modal-text">' + esc(levelLabel(section.level)) + '</div></div>';
  html += '</div>';
  html += '<div class="modal-section"><div class="modal-label">Comando / Atalho</div><div class="modal-code">' + esc(cmd.key) + '</div></div>';
  html += '<div class="modal-section"><div class="modal-label">Explicação</div><div class="modal-text">' + esc(cmd.desc) + '</div></div>';
  if (cmd.when) {
    html += '<div class="modal-section"><div class="modal-label">Quando usar</div><div class="modal-text">' + esc(cmd.when) + '</div></div>';
  }
  if (cmd.example) {
    html += '<div class="modal-section"><div class="modal-label">Exemplo</div><div class="modal-code">' + esc(cmd.example) + '</div></div>';
  }
  html += '<div class="modal-section"><div class="modal-label">Caso de uso</div><div class="modal-text">Use este item quando estiver trabalhando com ' + esc(tool.name) + ' e precisar executar exatamente este fluxo sem ter que lembrar o detalhe de cabeça.</div></div>';
  html += '</div>';
  openModal(html);
}

function openModal(html) {
  document.getElementById('modal-content').innerHTML = html;
  document.getElementById('modal-overlay').classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  document.getElementById('modal-overlay').classList.remove('open');
  document.body.style.overflow = '';
}

function getActiveTool() {
  return TOOLS.find(function(tool) { return tool.id === state.activeToolId; }) || TOOLS[0] || null;
}

function filterSections(sections, query, toolName) {
  return sections.reduce(function(acc, section) {
    var filteredCmds = section.cmds.filter(function(cmd) {
      if (!query) return true;
      return cmd.key.toLowerCase().indexOf(query) !== -1 ||
        cmd.desc.toLowerCase().indexOf(query) !== -1 ||
        (cmd.when && cmd.when.toLowerCase().indexOf(query) !== -1) ||
        section.title.toLowerCase().indexOf(query) !== -1 ||
        toolName.toLowerCase().indexOf(query) !== -1;
    });
    if (filteredCmds.length > 0) acc.push(Object.assign({}, section, { cmds: filteredCmds }));
    return acc;
  }, []);
}

function filterShortcuts(shortcuts, query, toolName) {
  return shortcuts.filter(function(item) {
    if (!query) return true;
    return item.keys.toLowerCase().indexOf(query) !== -1 ||
      item.action.toLowerCase().indexOf(query) !== -1 ||
      item.context.toLowerCase().indexOf(query) !== -1 ||
      toolName.toLowerCase().indexOf(query) !== -1;
  });
}

function countItems(sections) {
  return sections.reduce(function(total, section) {
    return total + section.cmds.length;
  }, 0);
}

function levelLabel(level) {
  if (level === 'basic') return 'básico';
  if (level === 'intermediate') return 'intermediário';
  if (level === 'advanced') return 'avançado';
  return level || '';
}

function renderGlobalSearchIndex() {
  var texts = TOOLS.map(function(tool) {
    return [tool.name, tool.intro, tool.config, (tool.shortcuts || []).map(function(s) { return s.keys + ' ' + s.action; }).join(' '), (tool.sections || []).map(function(section) { return section.title + ' ' + section.cmds.map(function(c) { return c.key + ' ' + c.desc; }).join(' '); }).join(' ')]
      .join(' ');
  });
  return '<section class="section hub-panel"><div class="section-title">Índice global local</div><div class="tip-box"><div class="tip-box-title">Busca global</div><div class="tip-box-content">' + esc(texts.join(' \n ')) + '</div></div></section>';
}

window.renderGlobalSearch = renderGlobalSearchIndex;
window.sourceExplanation = true;

function esc(s) {
  if (!s) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escAttr(s) {
  return esc(s).replace(/"/g, '&quot;');
}

document.addEventListener('DOMContentLoaded', init);
