(function(){
  let DATA=[];
  const $=s=>document.querySelector(s);
  const $$=s=>document.querySelectorAll(s);

  function init(){
    fetch('data.json').then(r=>r.json()).then(d=>{DATA=d;render()}).catch(e=>console.error(e));
    $('#search').addEventListener('input',render);
    $('#cat-filter').addEventListener('change',render);
    $('#profile-filter').addEventListener('change',render);
    $('#risk-filter').addEventListener('change',render);
    $('#theme-toggle').addEventListener('click',toggleTheme);
    document.addEventListener('keydown',e=>{
      if(e.key==='/'&&document.activeElement.tagName!=='INPUT'){e.preventDefault();$('#search').focus()}
      if(e.key==='Escape'){$('#search').value='';$('#search').blur();render()}
    });
    if(window.matchMedia&&window.matchMedia('(prefers-color-scheme:light)').matches){document.documentElement.setAttribute('data-theme','light')}
  }

  function toggleTheme(){
    const t=document.documentElement.getAttribute('data-theme');
    document.documentElement.setAttribute('data-theme',t==='light'?'dark':'light');
  }

  function render(){
    const q=$('#search').value.toLowerCase();
    const cat=$('#cat-filter').value;
    const prof=$('#profile-filter').value;
    const risk=$('#risk-filter').value;
    let items=DATA.filter(d=>{
      if(cat&&d.category!==cat)return false;
      if(prof&&!d.profiles.includes(prof))return false;
      if(risk&&d.risk!==risk)return false;
      if(q){
        const hay=(d.name+' '+d.command+' '+d.description+' '+d.category+' '+d.profiles.join(' ')+' '+(d.requires||[]).join(' ')).toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
    $('#stats').textContent=items.length+' of '+DATA.length+' commands';
    const g=$('#grid');
    if(!items.length){g.innerHTML='<div class="no-results">No commands match your filters.</div>';return}
    g.innerHTML=items.map(d=>{
      const catClass='cat-'+d.category.toLowerCase();
      const riskClass='r-'+d.risk;
      const riskLabel=d.risk==='destructive'?'Destructive':d.risk==='review'?'Review':'Safe';
      const profTags=d.profiles.map(p=>'<span class="tag tag-profile">'+p+'</span>').join('');
      const reqTags=(d.requires||[]).map(r=>'<span class="tag">'+r+'</span>').join('');
      return '<div class="card" data-id="'+d.id+'">'+
        '<div class="card-header">'+
          '<span class="card-name">'+esc(d.name)+'</span>'+
          '<span class="card-cat '+catClass+'">'+esc(d.category)+'</span>'+
        '</div>'+
        '<div class="card-desc">'+esc(d.description)+'</div>'+
        '<div class="card-command"><code>'+esc(d.command)+'</code>'+
          '<button class="copy-btn" title="Copy to clipboard" onclick="copyCmd(this,\''+esc(d.command)+'\')">'+
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>'+
          '</button>'+
        '</div>'+
        '<div class="card-meta">'+
          '<span class="risk-badge '+riskClass+'">'+riskLabel+'</span>'+
          profTags+reqTags+
        '</div>'+
      '</div>';
    }).join('');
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
