(function(){
  let DATA=[];
  let LIBRARY={sources:[],contexts:[],skills:[],agents:[],bundles:[],projects:[],workflows:[]};
  let activeFilter=null;
  let filterSub=null;
  let filterDetail=null;
  let filterTopic=null;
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

  const MANUAL_CAT_MAP={
    'Alacritty — Terminal':'System',
    'Ciclo de Vida do Zsh':'Zsh',
    'Docker / Compose':'Docker',
    'Editor & Workspace':'Editor',
    'FZF — Navegacao Turbo':'FZF',
    'Ghostty — Terminal Emulator':'System',
    'Git — Fluxo de Trabalho Produtivo':'Git',
    'IA (9Router) — Assistente de Terminal':'AI',
    'Navegacao e Qualidade de Vida':'Navigation',
    'Neovim':'Neovim',
    'Pacotes (Multi-distro)':'Packages',
    'Python & Django':'Python',
    'SSH':'SSH',
    'Seguranca':'System',
    'Sistema e Performance':'System',
    'Tmux — Multiplexador de Terminal':'Tmux',
    'Variaveis de Ambiente':'System',
    'Windows / WSL':'System'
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
      activeFilter=null;filterSub=null;filterDetail=null;filterTopic=null;
      $$('#tabs .tab-btn').forEach(b=>b.classList.toggle('active',b===btn));
      render();
      renderFilters();
    }));

    const saved=localStorage.getItem('cheatsheet-theme');
    if(saved){document.documentElement.setAttribute('data-theme',saved);updateThemeIcon(saved)}

    document.addEventListener('keydown',e=>{
      if(e.key==='Escape'){
        if($('#modal-overlay').classList.contains('active')){closeModal();return}
        if(activeFilter||filterSub||filterDetail||filterTopic){activeFilter=null;filterSub=null;filterDetail=null;filterTopic=null;renderFilters();render();return}
        $('#search').value='';$('#search').blur();render()
      }
      if(e.key==='/'&&document.activeElement.tagName!=='INPUT'){e.preventDefault();$('#search').focus()}
    });
  }

  let currentModalCmd='';

  const CATEGORY_ORDER=['Tmux','Neovim','Git','Docker','AI','Zsh','System','Packages','Filesystem','Navigation','Editor','Python','Network','SSH','FZF'];
  const RISK_ORDER=['safe','review','destructive'];
  const PROFILE_LIST=['desktop','server','wsl','minimal'];

  function renderFilters(){
    const container=$('#quick-filters');
    if(activeTab==='library'){
      renderLibraryFilters(container);
    }else if(activeTab==='operational'){
      renderOperationalFilters(container);
    }else if(activeTab==='manual'){
      renderManualFilters(container);
    }else{
      renderCheatsheetFilters(container);
    }
  }

  function renderCheatsheetFilters(container){
    const cats=CATEGORY_ORDER;
    const riskOptions=['']+RISK_ORDER;
    const allProfiles=[...new Set(DATA.flatMap(d=>d.profiles||[]))].sort();
    
    const categoryGroups={};
    cats.forEach(c=>{
      const meta=CATEGORY_META[c]||{icon:'●'};
      const count=DATA.filter(d=>d.category===c).length;
      categoryGroups[c]={label:meta.icon+' '+c,count,children:[]};
    });
    
    DATA.forEach(d=>{
      if(d.subcategory){
        const cat=categoryGroups[d.category];
        if(cat)cat.children.push(d.subcategory);
      }
    });
    
    Object.values(categoryGroups).forEach(group=>{
      if(group.children){
        group.children=[...new Set(group.children)].sort();
      }
    });
    
    const catOpts=Object.entries(categoryGroups).map(([cat,group])=>{
      return '<optgroup label="'+group.label+'">'+
        '<option value="cat:'+esc(cat)+'">'+group.label+' (all '+group.count+')</option>'+
        (group.children||[]).map(sub=>
          '<option value="sub:'+esc(cat)+'|'+esc(sub)+'">'+'  └─ '+esc(sub)+' ('+DATA.filter(d=>d.category===cat&&d.subcategory===sub).length+')</option>')
      .join('')+
      '</optgroup>';
    }).join('');
    
    const riskOpts=RISK_ORDER.map(r=>'<option value="'+r+'"'+(filterSub===r?' selected':'')+'>'+r.charAt(0).toUpperCase()+r.slice(1)+'</option>').join('');
    const profOpts=allProfiles.map(p=>'<option value="'+p+'"'+(filterDetail===p?' selected':'')+'>'+p+'</option>').join('');

    container.innerHTML='<div class="filter-row">'+
      '<select id="flt-cat" class="filter-select"><option value="">All Categories ('+DATA.length+')</option>'+catOpts+'</select>'+
      '<select id="flt-risk" class="filter-select"><option value="">All Risk Levels</option>'+riskOpts+'</select>'+
      '<select id="flt-prof" class="filter-select"><option value="">All Profiles</option>'+profOpts+'</select>'+
      '</div>';

    setTimeout(()=>{
      $('#flt-cat').addEventListener('change',function(){
        const value=this.value;
        if(value.startsWith('cat:')){
          activeFilter=value.slice(4);filterTopic=null;
        }else if(value.startsWith('sub:')){
          const parts=value.slice(4).split('|');
          activeFilter=parts[0]||null;filterTopic=parts[1]||null;
        }else{
          activeFilter=null;filterTopic=null;
        }
        filterSub=null;filterDetail=null;
        renderFilters();render();
      });
      $('#flt-risk').addEventListener('change',function(){
        filterSub=this.value||null;
        render();
      });
      $('#flt-prof').addEventListener('change',function(){
        filterDetail=this.value||null;
        render();
      });
    },0);
  }

  function renderOperationalFilters(container){
    const groups=[['contexts','Contexts'],['skills','Skills'],['agents','Agents'],['bundles','Bundles'],['projects','Projects'],['workflows','Workflows'],['installation_guide','Guia de Instalação']];
    const typeOpts=groups.map(([key,label])=>{
      const count=key==='installation_guide'?(LIBRARY.installation_guide?1:0):(LIBRARY[key]||[]).length;
      return '<option value="'+key+'"'+(activeFilter===key?' selected':'')+'>'+label+' ('+count+')</option>';
    }).join('');
    container.innerHTML='<div class="filter-row">'+
      '<select id="flt-op-type" class="filter-select"><option value="">Todos os tipos</option>'+typeOpts+'</select>'+
      '<select id="flt-op-link" class="filter-select"><option value="">Todos os vínculos</option></select>'+
      '</div>';
    const link=$('#flt-op-link');
    const ids=[...new Set(['contexts','skills','agents','bundles','projects','workflows'].flatMap(k=>(LIBRARY[k]||[]).flatMap(item=>Object.values(item).filter(v=>/^((CTX|SK|AG|B|PR)\d+)/.test(String(v))))))].sort();
    link.innerHTML='<option value="">Todos os vínculos</option>'+ids.map(id=>'<option value="'+esc(id)+'"'+(filterSub===id?' selected':'')+'>'+esc(id)+'</option>').join('');
    $('#flt-op-type').addEventListener('change',function(){activeFilter=this.value||null;filterSub=null;renderFilters();render()});
    link.addEventListener('change',function(){filterSub=this.value||null;render()});
  }

  function renderManualFilters(container){
    fetch('manual.json').then(r=>r.json()).then(items=>{
      // Create nested parent/child structure
      const sections=[...new Set(items.map(i=>i.section))].sort();
      const cats=[...new Set(items.map(i=>MANUAL_CAT_MAP[i.section]||'').filter(Boolean))].sort();
      
      // Create parent-to-child mapping for manual items
      const sectionToCategory=new Map();
      const sectionCategoryCounts=new Map();
      items.forEach(item=>{
        const section=item.section||'';
        const category=MANUAL_CAT_MAP[section]||'';
        if(!sectionCategoryCounts.has(section))sectionCategoryCounts.set(section,0);
        sectionCategoryCounts.set(section,sectionCategoryCounts.get(section)+1);
        if(!sectionToCategory.has(section))sectionToCategory.set(section,new Set());
        if(category)sectionToCategory.get(section).add(category);
      });

      // Build nested options
      const secOpts=sections.map(s=>{
        const count=sectionCategoryCounts.get(s)||0;
        return '<option value="'+esc(s)+'"'+(activeFilter===s?' selected':'')+'>'+esc(s)+' ('+count+')</option>';
      }).join('');
      
      const catOpts=activeFilter?Array.from(sectionToCategory.get(activeFilter)||[]).map(c=>{
        const count=items.filter(i=>i.section===activeFilter&&MANUAL_CAT_MAP[i.section]===c).length;
        return '<option value="'+esc(c)+'"'+(filterSub===c?' selected':'')+'>'+esc(c)+' ('+count+')</option>';
      }).join(''):
        '<option value="">All Categories</option>' + cats.map(c=>'<option value="'+esc(c)+'"'+(filterSub===c?' selected':'')+'>'+esc(c)+'</option>').join('');

      container.innerHTML='<div class="filter-row">'+
        '<select id="flt-manual-sec" class="filter-select"><option value="">All Sections</option>'+secOpts+'</select>'+
        '<select id="flt-manual-cat" class="filter-select"><option value="">All Categories</option>'+catOpts+'</select>'+
        '</div>';

      setTimeout(()=>{
        $('#flt-manual-sec').addEventListener('change',function(){
          activeFilter=this.value||null;filterSub=null;
          renderFilters();render();
        });
        $('#flt-manual-cat').addEventListener('change',function(){
          filterSub=this.value||null;
          render();
        });
      },0);
    }).catch(()=>{container.innerHTML=''});
  }

  function renderLibraryFilters(container){
    const sources=LIBRARY.sources||[];
    const domains=[...new Set(sources.map(d=>d.domain).filter(Boolean))].sort();
    const subdomains=activeFilter
      ? [...new Set(sources.filter(s=>s.domain===activeFilter).map(s=>s.subdomain).filter(Boolean))].sort()
      : [...new Set(sources.map(s=>s.subdomain).filter(Boolean))].sort();

    const countInDomain=(dom)=>sources.filter(s=>s.domain===dom).length;
    const countInSub=(sub)=>sources.filter(s=>s.subdomain===sub).length;
    const countInDomSub=(dom,sub)=>sources.filter(s=>s.domain===dom&&s.subdomain===sub).length;

    const domOpts=domains.map(d=>{
      const cnt=activeFilter?countInDomSub(activeFilter,d):countInDomain(d);
      return '<option value="'+esc(d)+'"'+(activeFilter===d?' selected':'')+'>'+esc(shortDomain(d))+' ('+cnt+')</option>';
    }).join('');
    const subOpts=subdomains.map(s=>{
      const cnt=activeFilter?countInDomSub(activeFilter,s):countInSub(s);
      return '<option value="'+esc(s)+'"'+(filterSub===s?' selected':'')+'>'+esc(shortDomain(s))+' ('+cnt+')</option>';
    }).join('');

    container.innerHTML='<div class="filter-row">'+
      '<select id="flt-domain" class="filter-select"><option value="">All Domains ('+sources.length+')</option>'+domOpts+'</select>'+
      '<select id="flt-subdomain" class="filter-select"><option value="">All Subdomains</option>'+subOpts+'</select>'+
      '</div>';

    setTimeout(()=>{
      $('#flt-domain').addEventListener('change',function(){
        activeFilter=this.value||null;filterSub=null;
        renderFilters();render();
      });
      $('#flt-subdomain').addEventListener('change',function(){
        filterSub=this.value||null;
        render();
      });
    },0);
  }

  function render(){
    const q=$('#search').value.toLowerCase();
    if(activeTab==='library'){
      renderLibrary(q);return;
    }
    if(activeTab==='operational'){
      renderOperational(q);return;
    }
    if(activeTab==='manual'){
      renderManual(q);return;
    }
    let items=DATA.filter(d=>{
      if(activeFilter&&d.category!==activeFilter)return false;
      if(filterTopic&&d.subcategory!==filterTopic)return false;
      if(filterSub&&d.risk!==filterSub)return false;
      if(filterDetail&&(!d.profiles||!d.profiles.includes(filterDetail)))return false;
      if(q){
        const hay=(d.name+' '+d.command+' '+d.description+' '+(d.details||'')+' '+d.category+' '+d.profiles.join(' ')+' '+(d.requires||[]).join(' ')).toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
    $('#stats').textContent=items.length+' of '+DATA.length+' commands'
      +(activeFilter?' in '+activeFilter:'')
      +(filterTopic?' · '+filterTopic:'')
      +(filterSub?' · '+filterSub:'')
      +(filterDetail?' · '+filterDetail:'');

    const content=$('#content');
    const grouped={};
    items.forEach(d=>{
      if(!grouped[d.category])grouped[d.category]={};
      const risk=d.risk||'safe';
      if(!grouped[d.category][risk])grouped[d.category][risk]=[];
      grouped[d.category][risk].push(d);
    });

    let html='';
    CATEGORY_ORDER.forEach(c=>{
      if(!grouped[c])return;
      const meta=CATEGORY_META[c]||{icon:'●'};
      const catClass='cat-'+c.toLowerCase();
      let totalInCat=0;
      Object.values(grouped[c]).forEach(arr=>totalInCat+=arr.length);
      html+='<div class="category-section" data-cat="'+c+'">';
      html+='<div class="category-header open" onclick="toggleCategory(this)">';
      html+='<span class="arrow">&#9654;</span>';
      html+='<span class="category-icon">'+meta.icon+'</span>';
      html+='<span class="category-title '+catClass+'">'+esc(c)+'</span>';
      html+='<span class="category-count">'+totalInCat+'</span>';
      html+='</div>';
      html+='<div class="category-body open">';
      RISK_ORDER.forEach(r=>{
        if(!grouped[c][r])return;
        const riskLabel=r==='destructive'?'Destructive':r==='review'?'Review':'Safe';
        const riskClass='r-'+r;
        html+='<div class="risk-subgroup">';
        html+='<div class="risk-header"><span class="risk-indicator '+riskClass+'"></span><span class="risk-label">'+riskLabel+'</span><span class="category-count">'+grouped[c][r].length+'</span></div>';
        html+=renderSubcategoryGroups(grouped[c][r]);
        html+='</div>';
      });
      html+='</div></div>';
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
    if(filterSub)sources=sources.filter(s=>s.subdomain===filterSub);
    if(q){
      sources=sources.filter(s=>{
        const hay=(s.title+' '+s.author+' '+s.summary+' '+s.context_name+' '+s.domain+' '+s.subdomain+' '+s.projects+' '+s.bundle_id+' '+s.skill_id+' '+s.agent_id).toLowerCase();
        return hay.includes(q);
      });
    }
    const allSources=LIBRARY.sources||[];
    $('#stats').textContent=sources.length+' of '+allSources.length+' library sources'
      +(activeFilter?' in '+esc(shortDomain(activeFilter)):'')
      +(filterSub?' / '+esc(shortDomain(filterSub)):'')
      +' · '+(LIBRARY.contexts||[]).length+' contexts · '+(LIBRARY.skills||[]).length+' skills · '+(LIBRARY.agents||[]).length+' agents';

    const topGrouped={};
    sources.forEach(s=>{
      const key=s.domain||'Sem domínio';
      if(!topGrouped[key])topGrouped[key]={};
      const sub=s.subdomain||'Sem subdomínio';
      if(!topGrouped[key][sub])topGrouped[key][sub]=[];
      topGrouped[key][sub].push(s);
    });

    let html='';
    Object.keys(topGrouped).sort().forEach(domain=>{
      const subs=topGrouped[domain];
      html+='<div class="library-section">';
      html+='<div class="library-header open" onclick="toggleLibrarySection(this)"><span class="arrow">&#9654;</span><span class="library-title">'+esc(shortDomain(domain))+'</span><span class="library-count">'+sources.filter(s=>s.domain===domain).length+'</span></div><div class="library-body open">';
      Object.keys(subs).sort().forEach(sub=>{
        html+='<div class="library-subsection">';
        html+='<div class="library-subheader"><span class="library-subtitle">'+esc(shortDomain(sub))+'</span><span class="library-count">'+subs[sub].length+'</span></div>';
        html+='<div class="library-grid">'+subs[sub].map(renderLibraryCard).join('')+'</div>';
        html+='</div>';
      });
      html+='</div></div>';
    });
    if(!sources.length)html='<div class="no-results"><span class="emoji">🔍</span>No library sources match your search.</div>';
    $('#content').innerHTML=html;
    bindLibraryClicks();
    bindTagClicks();
  }

  function renderLibraryCard(s){
    const typeClass=(s.type||'book').toLowerCase();
    return '<div class="library-card '+esc(typeClass)+'" data-source="'+esc(s.source_id)+'">'+
      '<div class="library-domain">'+esc(shortDomain(s.domain))+' / '+esc(s.subdomain||'')+'</div>'+
      '<div class="card-header"><span class="card-name">'+esc(s.title)+'</span></div>'+
      '<div class="card-desc">'+esc(s.summary||s.context_name||'')+'</div>'+
      '<div class="library-meta">'+
        renderEntityTag(s.context_id)+
        renderEntityTag(s.skill_id)+
        renderEntityTag(s.agent_id)+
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
      {key:'projects',title:'Projects',items:LIBRARY.projects||[],search:['project_id','project_name','objective','contexts','skills','agents']},
      {key:'workflows',title:'Workflows',items:LIBRARY.workflows||[],search:['workflow_id','workflow_name','objective','file_path','status']}
    ];
    let visible=activeFilter?groups.filter(g=>g.key===activeFilter):groups;
    let total=0;
    let html='';
    if((!activeFilter||activeFilter==='installation_guide')&&LIBRARY.installation_guide){
      const guide=LIBRARY.installation_guide;
      const hay=JSON.stringify(guide).toLowerCase();
      if(!q||hay.includes(q)){
        total+=1;
        html+='<div class="library-section operational-install"><div class="library-header"><span class="library-title">'+esc(guide.title)+'</span><span class="library-count">guia</span></div>'+renderInstallGuide(guide)+'</div>';
      }
    }
    visible=visible.filter(g=>g.key!=='installation_guide');
    visible.forEach(group=>{
      const items=group.items.filter(item=>{
        if(filterSub&&!JSON.stringify(item).includes(filterSub))return false;
        return !q||group.search.some(k=>String(item[k]||'').toLowerCase().includes(q));
      });
      total+=items.length;
      if(!items.length)return;
      const byCat={};
      items.forEach(item=>{const cat=item.category||'Geral'; if(!byCat[cat])byCat[cat]=[]; byCat[cat].push(item)});
      html+='<div class="library-section">';
      html+='<div class="library-header open" onclick="toggleLibrarySection(this)"><span class="arrow">&#9654;</span><span class="library-title">'+group.title+'</span><span class="library-count">'+items.length+'</span></div><div class="library-body open">';
      Object.keys(byCat).sort().forEach(cat=>{
        html+='<div class="library-subsection"><div class="library-subheader"><span class="library-subtitle">'+esc(cat)+'</span><span class="library-count">'+byCat[cat].length+'</span></div>';
        html+='<div class="library-grid">'+byCat[cat].map(item=>renderOperationalCard(group.key,item)).join('')+'</div></div>';
      });
      html+='</div></div>';
    });
    $('#stats').textContent=total+' operational entries · '+(LIBRARY.sources||[]).length+' sources backing map';
    if(!html)html='<div class="no-results"><span class="emoji">🔍</span>No operational entries match your search.</div>';
    $('#content').innerHTML=html;
    bindOperationalClicks();
    bindTagClicks();
  }

  function renderInstallGuide(guide){
    const block=(title,items)=>'<div class="install-block"><h3>'+esc(title)+'</h3><ol>'+((items||[]).map(i=>'<li>'+esc(i)+'</li>').join(''))+'</ol></div>';
    return '<div class="install-grid">'+
      block('Pré-requisitos',guide.prerequisites)+
      block('Passo a passo',guide.steps)+
      block('Configuração inicial',guide.initial_config)+
      block('Exemplos de uso',guide.examples)+
      '</div>';
  }

  function renderOperationalCard(kind,item){
    const title=item.context_name||item.skill_name||item.agent_name||item.bundle_name||item.project_name||item.workflow_name||item.title||item.id||kind;
    const id=item.context_id||item.skill_id||item.agent_id||item.bundle_id||item.project_id||item.workflow_id||'';
    const desc=item.problem_target||item.objective||item.role||'';
    const tags={
      contexts:[item.primary_skill,item.primary_agent],
      skills:[item.skill_id,item.source_contexts],
      agents:[item.agent_id,item.skills],
      bundles:[item.bundle_id,item.skills],
      projects:[item.project_id,item.contexts],
      workflows:[item.workflow_id,item.status]
    }[kind]||[];
    return '<div class="library-card paper op-card op-'+kind+'" data-kind="'+kind+'" data-entity="'+esc(id)+'">'+
      '<div class="library-domain op-label">'+esc(kind.slice(0,1).toUpperCase()+kind.slice(1))+'</div>'+
      '<div class="card-header"><span class="card-name">'+esc(id+' '+title).trim()+'</span></div>'+
      '<div class="card-desc">'+esc(desc)+'</div>'+
      '<div class="library-meta">'+tags.filter(Boolean).flatMap(splitRefs).map(renderEntityTag).join('')+'</div>'+
      '</div>';
  }

  function bindOperationalClicks(){
    $$('.library-card[data-kind]').forEach(card=>{
      card.addEventListener('click',function(){
        const kind=this.getAttribute('data-kind');
        const id=this.getAttribute('data-entity');
        const keyMap={contexts:'context_id',skills:'skill_id',agents:'agent_id',bundles:'bundle_id',projects:'project_id',workflows:'workflow_id'};
        const item=(LIBRARY[kind]||[]).find(x=>String(x[keyMap[kind]])===id);
        if(item)openOperationalModal(kind,item);
      });
    });
  }

  function openOperationalModal(kind,item){
    const title=item.context_name||item.skill_name||item.agent_name||item.bundle_name||item.project_name||item.workflow_name||kind;
    const id=item.context_id||item.skill_id||item.agent_id||item.bundle_id||item.project_id||item.workflow_id||kind;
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

  function renderManual(q){
    fetch('manual.json').then(r=>r.json()).then(items=>{
      let filtered=items.filter(item=>{
        if(activeFilter&&item.section!==activeFilter)return false;
        const mapped=MANUAL_CAT_MAP[item.section]||'';
        if(filterSub&&mapped!==filterSub)return false;
        if(q&&!(item.command.toLowerCase().includes(q)||item.description.toLowerCase().includes(q)||item.section.toLowerCase().includes(q)))return false;
        return true;
      });
      const grouped={};
      filtered.forEach(item=>{
        const sec=item.section;
        if(!grouped[sec])grouped[sec]={};
        const cat=MANUAL_CAT_MAP[sec]||'General';
        if(!grouped[sec][cat])grouped[sec][cat]=[];
        grouped[sec][cat].push(item);
      });
      let html='';
      Object.keys(grouped).sort().forEach(section=>{
        const cats=grouped[section];
        html+='<div class="library-section"><div class="library-header open" onclick="toggleLibrarySection(this)"><span class="arrow">&#9654;</span><span class="library-title">'+esc(section)+'</span><span class="library-count">'+filtered.filter(i=>i.section===section).length+'</span></div><div class="library-body open">';
        Object.keys(cats).sort().forEach(cat=>{
          if(cat!=='General'){
            html+='<div class="library-subsection"><div class="library-subheader"><span class="library-subtitle">'+esc(cat)+'</span><span class="library-count">'+cats[cat].length+'</span></div>';
          }
          html+='<div class="library-grid">'+cats[cat].map(renderManualCard).join('')+'</div>';
          if(cat!=='General')html+='</div>';
        });
        html+='</div></div>';
      });
      $('#stats').textContent=filtered.length+' of '+items.length+' manual entries'
        +(activeFilter?' in '+esc(activeFilter):'')
        +(filterSub?' · '+esc(filterSub):'');
      if(!html)html='<div class="no-results"><span class="emoji">🔍</span>No manual entries match your search.</div>';
      $('#content').innerHTML=html;
      bindManualClicks();
    }).catch(e=>console.error(e));
  }

  function renderManualCard(item){
    const cat=MANUAL_CAT_MAP[item.section]||'';
    const catBadge=cat?'<span class="manual-cat-badge cat-'+cat.toLowerCase()+'">'+esc(cat)+'</span>':'';
    return '<div class="library-card paper" data-manual="'+esc(item.command)+'" data-manual-desc="'+esc(item.description)+'" data-manual-details="'+esc(item.details||'')+'"><div class="library-domain">'+esc(item.section)+catBadge+'</div><div class="card-header"><span class="card-name">'+esc(item.command)+'</span></div><div class="card-desc">'+esc(item.description)+'</div></div>';
  }

  function bindManualClicks(){
    $$('.library-card[data-manual]').forEach(card=>{card.addEventListener('click',function(){openManualModal(this.getAttribute('data-manual'),this.getAttribute('data-manual-desc'),this.getAttribute('data-manual-details'))})});
  }

  function openManualModal(cmd,desc,details){
    $('#modal-name').textContent=cmd;
    $('#modal-cat').textContent='Manual';
    $('#modal-cat').className='modal-cat cat-zsh';
    $('#modal-command').innerHTML='<code>'+esc(cmd)+'</code>';
    $('#modal-description').textContent=desc||'Comando padrão do ambiente';
    $('#modal-details').innerHTML=formatDetails(details||desc||'Comando padrão do ambiente');
    $('#modal-risk').textContent='standard';
    $('#modal-risk').className='modal-risk risk-badge r-safe';
    $('#modal-profiles').innerHTML='Source: manual.json';
    $('#modal-requires').innerHTML='';
    currentModalCmd=cmd;
    $('#modal-overlay').classList.add('active');
    document.body.style.overflow='hidden';
  }

  function renderSubcategoryGroups(items){
    const grouped={};
    items.forEach(item=>{
      const key=item.subcategory||'Geral';
      if(!grouped[key])grouped[key]=[];
      grouped[key].push(item);
    });
    return Object.keys(grouped).sort((a,b)=>(a==='Geral')-(b==='Geral')||a.localeCompare(b)).map(key=>{
      const label=key==='Geral'?'Atalhos gerais':key;
      return '<div class="shortcut-subgroup"><div class="shortcut-subheader"><span>'+esc(label)+'</span><span class="category-count">'+grouped[key].length+'</span></div>'+renderCards(grouped[key])+'</div>';
    }).join('');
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
        '<div class="card-desc">'+esc(d.details_pt||d.description)+'</div>'+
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

  window.toggleLibrarySection=function(header){
    header.classList.toggle('open');
    const body=header.nextElementSibling;
    if(body)body.classList.toggle('open');
  };

  function splitRefs(value){
    return String(value||'').split(/[;,]/).map(s=>s.trim()).filter(Boolean);
  }

  function entityKind(id){
    if(/^CTX\d+/.test(id))return 'contexts';
    if(/^SK\d+/.test(id))return 'skills';
    if(/^AG\d+/.test(id))return 'agents';
    if(/^B\d+/.test(id))return 'bundles';
    if(/^PRJ\d+/.test(id))return 'projects';
    if(/^WF\d+/.test(id))return 'workflows';
    return '';
  }

  function entityTagClass(id){
    const kind=entityKind(String(id));
    return kind?(' tag-'+kind.replace('contexts','ctx').replace('skills','skill').replace('agents','agent').replace('bundles','bundle').replace('projects','prj').replace('workflows','wf')):'';
  }

  function renderEntityTag(id){
    if(!id)return '';
    const clean=String(id).trim();
    const kind=entityKind(clean);
    return '<span class="library-tag'+entityTagClass(clean)+(kind?' tag-clickable':'')+'" '+(kind?'data-navigate="'+esc(clean)+'"':'')+'>'+esc(clean.slice(0,48))+'</span>';
  }

  function bindTagClicks(){
    $$('[data-navigate]').forEach(tag=>tag.addEventListener('click',function(e){
      e.stopPropagation();
      navigateToEntity(this.getAttribute('data-navigate'));
    }));
  }

  function navigateToEntity(id){
    const kind=entityKind(id);
    if(!kind)return;
    activeTab='operational';activeFilter=kind;filterSub=id;filterDetail=null;
    $$('#tabs .tab-btn').forEach(b=>b.classList.toggle('active',b.getAttribute('data-tab')==='operational'));
    closeModal();renderFilters();render();
    setTimeout(()=>{const card=document.querySelector('[data-entity="'+CSS.escape(id)+'"]'); if(card)card.scrollIntoView({behavior:'smooth',block:'center'})},50);
  }

  function formatDetails(details){
    return String(details||'').split('\n').map(line=>{
      if(!line.trim())return '<br>';
      if(/^(Exemplo|Quando usar|Requisitos|Options|Example|Usage|Flow|Mode|Note|Pré-requisitos|Passo a passo|Configuração inicial):/.test(line))return '<strong>'+esc(line)+'</strong>';
      if(/^  /.test(line)||/^\d+\./.test(line))return '<code class="detail-code">'+esc(line.trim())+'</code>';
      return esc(line);
    }).join('<br>');
  }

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

    const details=d.details_pt||d.details||d.description;
    $('#modal-details').innerHTML=formatDetails(details);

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
