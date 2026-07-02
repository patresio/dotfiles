(function(){
  let DATA=[];
  let LIBRARY={sources:[],contexts:[],skills:[],agents:[],bundles:[],projects:[]};
  let activeFilter=null;
  let activeTab='cheatsheet';
  const $=s=>document.querySelector(s);
  const $$=s=>document.querySelectorAll(s);

  const CATEGORY_META={
    'Tmux':{icon:'⊞',order:0},
    'Neovim':{icon:'◈',order:1},
    'Git':{icon:'⎇',order:2},
    'Docker':{icon:'⬡',order:3},
    'AI':{icon:'◉',order:4},
    'Zsh':{icon:'▹',order:5},
    'System':{icon:'⚙',order:6},
    'Packages':{icon:'⊞',order:7},
    'Filesystem':{icon:'📁',order:8},
    'Navigation':{icon:'↗',order:9},
    'Editor':{icon:'✎',order:10},
    'Python':{icon:'🐍',order:11},
    'Network':{icon:'⇄',order:12},
    'SSH':{icon:'⚿',order:13},
    'FZF':{icon:'⊕',order:14}
  };

  function init(){
    Promise.all([
      fetch('data.json').then(r=>r.json()),
      fetch('operacional.json').then(r=>r.json()).catch(()=>LIBRARY)
    ]).then(([commands,library])=>{DATA=commands;LIBRARY=library;render();renderFilters()}).catch(e=>console.error(e));
    $('#search').addEventListener('input',render);
    $('#modal-overlay').addEventListener('click',e=>{if(e.target===e.currentTarget)closeModal()});
    $('#modal-close').addEventListener('click',closeModal);
    $('#modal-copy-btn').addEventListener('click',copyModalCmd);
    $('#theme-toggle').addEventListener('click',toggleTheme);
    $$('#tabs .tab-btn').forEach(btn=>btn.addEventListener('click',()=>{
      activeTab=btn.getAttribute('data-tab');
      activeFilter=null;
      $$('#tabs .tab-btn').forEach(b=>b.classList.toggle('active',b===btn));
      render();
      renderFilters();
    }));

    const saved=localStorage.getItem('cheatsheet-theme');
    if(saved){document.documentElement.setAttribute('data-theme',saved);updateThemeIcon(saved)}

    document.addEventListener('keydown',e=>{
      if(e.key==='Escape'){
        if($('#modal-overlay').classList.contains('active')){closeModal();return}
        if(activeFilter){activeFilter=null;renderFilters();render();return}
        $('#search').value='';$('#search').blur();render()
      }
      if(e.key==='/'&&document.activeElement.tagName!=='INPUT'){e.preventDefault();$('#search').focus()}
    });
  }

  let currentModalCmd='';

  const CATEGORY_ORDER=['Tmux','Neovim','Git','Docker','AI','Zsh','System','Packages','Filesystem','Navigation','Editor','Python','Network','SSH','FZF'];

  function renderFilters(){
    const container=$('#quick-filters');
    if(activeTab==='library'){
      const domains=[...new Set(LIBRARY.sources.map(d=>d.domain).filter(Boolean))].sort();
      container.innerHTML=domains.map(d=>{
        const count=LIBRARY.sources.filter(s=>s.domain===d).length;
        return '<button class="filter-btn'+(activeFilter===d?' active':'')+'" data-cat="'+d+'">📚 '+shortDomain(d)+' <span style="opacity:0.5;margin-left:2px">'+count+'</span></button>';
      }).join('');
    }else if(activeTab==='operational'){
      const groups=[['contexts','Contexts'],['skills','Skills'],['agents','Agents'],['bundles','Bundles'],['projects','Projects']];
      container.innerHTML=groups.map(([key,label])=>'<button class="filter-btn'+(activeFilter===key?' active':'')+'" data-cat="'+key+'">'+label+' <span style="opacity:0.5;margin-left:2px">'+(LIBRARY[key]||[]).length+'</span></button>').join('');
    }else{
      const cats=[...new Set(DATA.map(d=>d.category))];
      container.innerHTML=cats.map(c=>{
        const meta=CATEGORY_META[c]||{icon:'●'};
        const count=DATA.filter(d=>d.category===c).length;
        return '<button class="filter-btn'+(activeFilter===c?' active':'')+'" data-cat="'+c+'">'+meta.icon+' '+c+' <span style="opacity:0.5;margin-left:2px">'+count+'</span></button>';
      }).join('');
    }

    container.querySelectorAll('.filter-btn').forEach(btn=>{
      btn.addEventListener('click',function(){
        const cat=this.getAttribute('data-cat');
        activeFilter=activeFilter===cat?null:cat;
        renderFilters();
        render();
      });
    });
  }

  function render(){
    const q=$('#search').value.toLowerCase();
    if(activeTab==='library'){
      renderLibrary(q);
      return;
    }
    if(activeTab==='operational'){
      renderOperational(q);
      return;
    }
    let items=DATA.filter(d=>{
      if(activeFilter&&d.category!==activeFilter)return false;
      if(q){
        const hay=(d.name+' '+d.command+' '+d.description+' '+(d.details||'')+' '+d.category+' '+d.profiles.join(' ')+' '+(d.requires||[]).join(' ')).toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
    $('#stats').textContent=items.length+' of '+DATA.length+' commands'+(activeFilter?' in '+activeFilter:'');

    const content=$('#content');
    const grouped={};
    items.forEach(d=>{
      if(!grouped[d.category])grouped[d.category]=[];
      grouped[d.category].push(d);
    });

    let html='';
    CATEGORY_ORDER.forEach(c=>{
      if(!grouped[c])return;
      const meta=CATEGORY_META[c]||{icon:'●'};
      const catClass='cat-'+c.toLowerCase();
      html+='<div class="category-section" data-cat="'+c+'">';
      html+='<div class="category-header open" onclick="toggleCategory(this)">';
      html+='<span class="arrow">&#9654;</span>';
      html+='<span class="category-icon">'+meta.icon+'</span>';
      html+='<span class="category-title '+catClass+'">'+esc(c)+'</span>';
      html+='<span class="category-count">'+grouped[c].length+'</span>';
      html+='</div>';
      html+='<div class="category-body open">'+renderCards(grouped[c])+'</div>';
      html+='</div>';
    });

    if(!items.length){
      html='<div class="no-results"><span class="emoji">🔍</span>No commands match your search.</div>';
    }

    content.innerHTML=html;
    bindCardClicks();
  }

  function renderLibrary(q){
    let sources=LIBRARY.sources||[];
    if(activeFilter)sources=sources.filter(s=>s.domain===activeFilter);
    if(q){
      sources=sources.filter(s=>{
        const hay=(s.title+' '+s.author+' '+s.summary+' '+s.context_name+' '+s.domain+' '+s.subdomain+' '+s.projects+' '+s.bundle_id+' '+s.skill_id+' '+s.agent_id).toLowerCase();
        return hay.includes(q);
      });
    }
    $('#stats').textContent=sources.length+' of '+(LIBRARY.sources||[]).length+' library sources · '+(LIBRARY.contexts||[]).length+' contexts · '+(LIBRARY.skills||[]).length+' skills · '+(LIBRARY.agents||[]).length+' agents';
    const grouped={};
    sources.forEach(s=>{
      const key=s.domain||'Sem domínio';
      if(!grouped[key])grouped[key]=[];
      grouped[key].push(s);
    });
    let html='';
    Object.keys(grouped).sort().forEach(domain=>{
      html+='<div class="library-section">';
      html+='<div class="library-header"><span class="library-title">'+esc(shortDomain(domain))+'</span><span class="library-count">'+grouped[domain].length+'</span></div>';
      html+='<div class="library-grid">'+grouped[domain].map(renderLibraryCard).join('')+'</div>';
      html+='</div>';
    });
    if(!sources.length)html='<div class="no-results"><span class="emoji">🔍</span>No library sources match your search.</div>';
    $('#content').innerHTML=html;
    bindLibraryClicks();
  }

  function renderLibraryCard(s){
    const typeClass=(s.type||'book').toLowerCase();
    return '<div class="library-card '+esc(typeClass)+'" data-source="'+esc(s.source_id)+'">'+
      '<div class="library-domain">'+esc(shortDomain(s.domain))+' / '+esc(s.subdomain||'')+'</div>'+
      '<div class="card-header"><span class="card-name">'+esc(s.title)+'</span></div>'+
      '<div class="card-desc">'+esc(s.summary||s.context_name||'')+'</div>'+
      '<div class="library-meta">'+
        '<span class="library-tag">'+esc(s.context_id||'')+'</span>'+
        '<span class="library-tag">'+esc(s.skill_id||'')+'</span>'+
        '<span class="library-tag">'+esc(s.agent_id||'')+'</span>'+
        '<span class="library-tag">'+esc(s.priority||'')+'</span>'+
      '</div></div>';
  }

  function bindLibraryClicks(){
    $$('.library-card').forEach(card=>{
      card.addEventListener('click',function(){
        const id=this.getAttribute('data-source');
        const source=LIBRARY.sources.find(s=>s.source_id===id);
        if(source)openLibraryModal(source);
      });
    });
  }

  function renderOperational(q){
    const groups=[
      {key:'contexts',title:'Contexts',items:LIBRARY.contexts||[],search:['context_id','context_name','problem_target','primary_skill','primary_agent']},
      {key:'skills',title:'Skills',items:LIBRARY.skills||[],search:['skill_id','skill_name','objective','source_contexts']},
      {key:'agents',title:'Agents',items:LIBRARY.agents||[],search:['agent_id','agent_name','role','skills','contexts']},
      {key:'bundles',title:'Bundles',items:LIBRARY.bundles||[],search:['bundle_id','bundle_name','problem_target','skills','agents']},
      {key:'projects',title:'Projects',items:LIBRARY.projects||[],search:['project_id','project_name','objective','contexts','skills','agents']}
    ];
    const visible=activeFilter?groups.filter(g=>g.key===activeFilter):groups;
    let total=0;
    let html='';
    visible.forEach(group=>{
      const items=group.items.filter(item=>!q||group.search.some(k=>String(item[k]||'').toLowerCase().includes(q)));
      total+=items.length;
      if(!items.length)return;
      html+='<div class="library-section">';
      html+='<div class="library-header"><span class="library-title">'+group.title+'</span><span class="library-count">'+items.length+'</span></div>';
      html+='<div class="library-grid">'+items.map(item=>renderOperationalCard(group.key,item)).join('')+'</div>';
      html+='</div>';
    });
    $('#stats').textContent=total+' operational entries · '+(LIBRARY.sources||[]).length+' sources backing map';
    if(!html)html='<div class="no-results"><span class="emoji">🔍</span>No operational entries match your search.</div>';
    $('#content').innerHTML=html;
    bindOperationalClicks();
  }

  function renderOperationalCard(kind,item){
    const title=item.context_name||item.skill_name||item.agent_name||item.bundle_name||item.project_name||item.title||item.id||kind;
    const id=item.context_id||item.skill_id||item.agent_id||item.bundle_id||item.project_id||'';
    const desc=item.problem_target||item.objective||item.role||'';
    const tags={
      contexts:[item.primary_skill,item.primary_agent],
      skills:[item.skill_id,item.source_contexts],
      agents:[item.agent_id,item.skills],
      bundles:[item.bundle_id,item.skills],
      projects:[item.project_id,item.contexts]
    }[kind]||[];
    return '<div class="library-card paper" data-kind="'+kind+'" data-entity="'+esc(id)+'">'+
      '<div class="library-domain">'+esc(kind.slice(0,1).toUpperCase()+kind.slice(1))+'</div>'+
      '<div class="card-header"><span class="card-name">'+esc(id+' '+title).trim()+'</span></div>'+
      '<div class="card-desc">'+esc(desc)+'</div>'+
      '<div class="library-meta">'+tags.filter(Boolean).map(t=>'<span class="library-tag">'+esc(String(t).slice(0,48))+'</span>').join('')+'</div>'+
      '</div>';
  }

  function bindOperationalClicks(){
    $$('.library-card[data-kind]').forEach(card=>{
      card.addEventListener('click',function(){
        const kind=this.getAttribute('data-kind');
        const id=this.getAttribute('data-entity');
        const keyMap={contexts:'context_id',skills:'skill_id',agents:'agent_id',bundles:'bundle_id',projects:'project_id'};
        const item=(LIBRARY[kind]||[]).find(x=>String(x[keyMap[kind]])===id);
        if(item)openOperationalModal(kind,item);
      });
    });
  }

  function openOperationalModal(kind,item){
    const title=item.context_name||item.skill_name||item.agent_name||item.bundle_name||item.project_name||kind;
    const id=item.context_id||item.skill_id||item.agent_id||item.bundle_id||item.project_id||kind;
    $('#modal-name').textContent=title;
    const catEl=$('#modal-cat');
    catEl.textContent=kind;
    catEl.className='modal-cat cat-system';
    $('#modal-command').innerHTML='<code>'+esc(id)+'</code>';
    $('#modal-description').textContent=item.problem_target||item.objective||item.role||item.when_use||'';
    $('#modal-details').innerHTML=Object.entries(item).filter(([,v])=>v).map(([k,v])=>'<strong>'+esc(k)+':</strong><br>'+esc(String(v))).join('<br><br>');
    $('#modal-risk').textContent='mapped';
    $('#modal-risk').className='modal-risk risk-badge r-safe';
    $('#modal-profiles').innerHTML='Type: <span class="tag tag-profile">'+esc(kind)+'</span>';
    $('#modal-requires').innerHTML='';
    currentModalCmd=id;
    $('#modal-overlay').classList.add('active');
    document.body.style.overflow='hidden';
  }

  function renderCards(items){
    return '<div class="grid">'+items.map(d=>{
      const catClass='cat-'+d.category.toLowerCase();
      const riskLabel=d.risk==='destructive'?'Destructive':d.risk==='review'?'Review':'Safe';
      const profTags=d.profiles.map(p=>'<span class="tag tag-profile">'+p+'</span>').join('');
      const reqTags=(d.requires||[]).map(r=>'<span class="tag">'+r+'</span>').join('');
      return '<div class="card clickable" data-id="'+d.id+'">'+
        '<div class="card-header">'+
          '<span class="card-name">'+esc(d.name)+'</span>'+
          '<span class="card-cat '+catClass+'">'+esc(d.category)+'</span>'+
        '</div>'+
        '<div class="card-desc">'+esc(d.description)+'</div>'+
        '<div class="card-command"><code>'+esc(d.command)+'</code>'+
          '<button class="copy-btn" title="Copy to clipboard" onclick="event.stopPropagation();copyCmd(this,\''+esc(d.command).replace(/'/g,"\\'")+'\')">'+
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>'+
          '</button>'+
        '</div>'+
        '<div class="card-meta">'+
          '<span class="risk-badge r-'+d.risk+'">'+riskLabel+'</span>'+
          profTags+reqTags+
        '</div>'+
      '</div>';
    }).join('')+'</div>';
  }

  function bindCardClicks(){
    $$('.card.clickable').forEach(card=>{
      card.addEventListener('click',function(){
        const id=this.getAttribute('data-id');
        const item=DATA.find(d=>d.id===id);
        if(item)openModal(item);
      });
    });
  }

  window.toggleCategory=function(header){
    header.classList.toggle('open');
    const body=header.nextElementSibling;
    body.classList.toggle('open');
  };

  function openLibraryModal(s){
    $('#modal-name').textContent=s.title;
    const catEl=$('#modal-cat');
    catEl.textContent=s.context_id||'Library';
    catEl.className='modal-cat cat-ai';
    $('#modal-command').innerHTML='<code>'+esc(s.source_id)+'</code>';
    $('#modal-description').textContent=s.summary||s.context_name||'';
    $('#modal-details').innerHTML=[
      ['Autor',s.author],
      ['Domínio',shortDomain(s.domain)+' / '+(s.subdomain||'')],
      ['Contexto',s.context_name],
      ['Quando usar',s.when_use],
      ['Quando não usar',s.when_not],
      ['Perguntas',s.questions],
      ['Consulta MCP',s.mcp_prompt],
      ['Saída esperada',s.expected_output],
      ['Arquivo',s.file_path]
    ].filter(([,v])=>v).map(([k,v])=>'<strong>'+esc(k)+':</strong><br>'+esc(v)).join('<br><br>');
    $('#modal-risk').textContent=s.status||'enabled';
    $('#modal-risk').className='modal-risk risk-badge r-safe';
    $('#modal-profiles').innerHTML='Bundle: <span class="tag tag-profile">'+esc(s.bundle_id||'-')+'</span> Skill: <span class="tag tag-profile">'+esc(s.skill_id||'-')+'</span>';
    $('#modal-requires').innerHTML='Agent: <span class="tag">'+esc(s.agent_id||'-')+'</span>';
    currentModalCmd=s.mcp_prompt||s.source_id;
    $('#modal-overlay').classList.add('active');
    document.body.style.overflow='hidden';
  }

  function openModal(d){
    const catClass='cat-'+d.category.toLowerCase();
    const riskLabel=d.risk==='destructive'?'Destructive':d.risk==='review'?'Review':'Safe';

    $('#modal-name').textContent=d.name;
    const catEl=$('#modal-cat');
    catEl.textContent=d.category;
    catEl.className='modal-cat '+catClass;

    $('#modal-command').innerHTML='<code>'+esc(d.command)+'</code>';
    $('#modal-description').textContent=d.description;

    const details=d.details||d.description;
    const detailsHtml=details.split('\n').map(line=>{
      if(!line.trim())return '<br>';
      if(/^(Example|Usage|Options|Layout|Flow|Keyboard shortcut|Equivalent to|Benefits|Features|Includes|Supported formats|Removes|Cleans|Shows|Auto-detects|Default|Powered by|Prompts for|Equivalent|Opens|Fetches|Mode|Note):/.test(line))return '<strong>'+esc(line)+'</strong>';
      if(/^  /.test(line))return '<code class="detail-code">'+esc(line.trim())+'</code>';
      if(/^\d+\./.test(line))return '<code class="detail-code">'+esc(line)+'</code>';
      return esc(line);
    }).join('<br>');
    $('#modal-details').innerHTML=detailsHtml;

    const riskEl=$('#modal-risk');
    riskEl.textContent=riskLabel;
    riskEl.className='modal-risk risk-badge r-'+d.risk;

    $('#modal-profiles').innerHTML='Profiles: '+d.profiles.map(p=>'<span class="tag tag-profile">'+p+'</span>').join(' ');
    $('#modal-requires').innerHTML=(d.requires&&d.requires.length)?'Requires: '+d.requires.map(r=>'<span class="tag">'+r+'</span>').join(' '):'';

    currentModalCmd=d.command;
    $('#modal-overlay').classList.add('active');
    document.body.style.overflow='hidden';
  }

  function closeModal(){
    $('#modal-overlay').classList.remove('active');
    document.body.style.overflow='';
  }

  function copyModalCmd(){
    navigator.clipboard.writeText(currentModalCmd).then(()=>{
      const btn=$('#modal-copy-btn');
      btn.textContent='Copied!';
      btn.classList.add('copied');
      setTimeout(()=>{btn.textContent='Copy Command';btn.classList.remove('copied')},1500);
    }).catch(()=>{});
  }

  function toggleTheme(){
    const current=document.documentElement.getAttribute('data-theme');
    const next=current==='dark'?'light':'dark';
    document.documentElement.setAttribute('data-theme',next);
    localStorage.setItem('cheatsheet-theme',next);
    updateThemeIcon(next);
  }

  function updateThemeIcon(theme){
    const dark=$('#theme-icon-dark');
    const light=$('#theme-icon-light');
    if(theme==='dark'){dark.style.display='block';light.style.display='none'}
    else{dark.style.display='none';light.style.display='block'}
  }

  function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')}
  function shortDomain(d){return d?d.replace(/^0\d_/,'').replace(/_/g,' '):''}

  window.copyCmd=function(btn,cmd){
    navigator.clipboard.writeText(cmd).then(()=>{
      btn.classList.add('copied');
      btn.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>';
      setTimeout(()=>{btn.classList.remove('copied');btn.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>'},1500);
    }).catch(()=>{});
  };

  document.addEventListener('DOMContentLoaded',init);
})();
