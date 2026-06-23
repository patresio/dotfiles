(function(){
  let DATA=[];
  let activeFilter=null;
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
    fetch('data.json').then(r=>r.json()).then(d=>{DATA=d;render();renderFilters()}).catch(e=>console.error(e));
    $('#search').addEventListener('input',render);
    $('#modal-overlay').addEventListener('click',e=>{if(e.target===e.currentTarget)closeModal()});
    $('#modal-close').addEventListener('click',closeModal);
    $('#modal-copy-btn').addEventListener('click',copyModalCmd);
    $('#theme-toggle').addEventListener('click',toggleTheme);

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
    const cats=[...new Set(DATA.map(d=>d.category))];
    const container=$('#quick-filters');
    container.innerHTML=cats.map(c=>{
      const meta=CATEGORY_META[c]||{icon:'●'};
      const count=DATA.filter(d=>d.category===c).length;
      return '<button class="filter-btn'+(activeFilter===c?' active':'')+'" data-cat="'+c+'">'+meta.icon+' '+c+' <span style="opacity:0.5;margin-left:2px">'+count+'</span></button>';
    }).join('');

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

  window.copyCmd=function(btn,cmd){
    navigator.clipboard.writeText(cmd).then(()=>{
      btn.classList.add('copied');
      btn.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>';
      setTimeout(()=>{btn.classList.remove('copied');btn.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>'},1500);
    }).catch(()=>{});
  };

  document.addEventListener('DOMContentLoaded',init);
})();
