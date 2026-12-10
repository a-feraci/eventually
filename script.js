(() => {
  'use strict';
  const BOOK=window.BOOK;
  const root=document.getElementById('book'),shell=document.getElementById('bookShell');
  const previous=document.getElementById('previous'),next=document.getElementById('next');
  const locationLabel=document.getElementById('locationLabel'), pageCount=document.getElementById('pageCount'),progressFill=document.getElementById('progressFill');
  const drawer=document.getElementById('contentsDrawer'),veil=document.getElementById('veil');
  const pages=[];
  pages.push({type:'cover',title:'Cover',id:'cover'});
    pages.push({type:'toc',title:'Table of Contents',id:'contents'});
  const pageMap=new Map();
  const maxPageChars=980;
  function splitParagraphs(body){
    const blocks=body.trim().split(/\n\s*\n/).map(p=>p.trim()).filter(Boolean);
    const paragraphs=[];
    for(const b of blocks){
      if(b==='---'){paragraphs.push(b);continue;}
      if(b.length<maxPageChars){paragraphs.push(b);continue;}
      const sentences=b.match(/[^.!?]+(?:[.!?]+|$)/g)||[b];
      let cur='';
      for(const s of sentences){if(cur && cur.length+s.length>800){paragraphs.push(cur.trim());cur='';}cur+=s;}
      if(cur.trim())paragraphs.push(cur.trim());
    }
    return paragraphs;
  }
  function groupBlocks(body,keepOpeningTogether=false){
    if(keepOpeningTogether){
      const boundary=body.indexOf('\n\n---');
      if(boundary>=0)return [splitParagraphs(body.slice(0,boundary)),...groupBlocks(body.slice(boundary+5))];
    }
    const paragraphs=splitParagraphs(body), out=[];
    let cur=[], len=0;
    for(const block of paragraphs){
      if(block==='---'){
        if(cur.length){out.push(cur);cur=[];len=0;}continue;
      }
      if(cur.length && len+block.length>maxPageChars){out.push(cur);cur=[];len=0;}
      cur.push(block);len+=block.length;
    }
    if(cur.length)out.push(cur);
    return out;
  }
  for(const chapter of BOOK.chapters){
    pageMap.set(chapter.id,pages.length);
    const groups=groupBlocks(chapter.body);
    groups.forEach((blocks,n)=>pages.push({type:'text',chapter:chapter.id,number:chapter.number,title:chapter.title,blocks,id:chapter.id+'-'+(n+1),part:n+1,of:groups.length,mood:chapter.id==='prologue'?(n<5?'I':n<10?'II':n<16?'I':'IV'):chapter.id==='eventually'?'IV':''}));
  }
  pages.push({type:'back',id:'back',title:'To be continued'});
  const findIndex=id=>typeof id!=='string'?-1:id==='cover'?0:(pageMap.get(id)??pages.findIndex(p=>p.id===id));
  const readSetting=(key,fallback)=>{try{return localStorage.getItem(key)??fallback;}catch{return fallback;}};
  const saveSetting=(key,value)=>{try{localStorage.setItem(key,value);}catch{/* Reading still works without browser storage. */}};
  // Older editions used absolute page numbers. Carry those to the matching
  // passage (or the nearest position in its chapter when it was rewritten).
  const legacyPosition=id=>/^page-\d+$/.test(id)?BOOK.legacyPositions?.[Number(id.slice(5))-1]:null;
  let bookmarks=[];
  try{const saved=JSON.parse(readSetting('eventually-bookmarks','[]'));if(Array.isArray(saved))bookmarks=saved.filter(b=>b&&typeof b.id==='string'&&typeof b.title==='string'&&Array.isArray(b.scroll)).slice(0,100);}catch{}
  const migratedBookmarks=new Map();
  for(const bookmark of bookmarks){
    const migrated=legacyPosition(bookmark.id),id=migrated?.id||bookmark.id,target=findIndex(id);
    if(target<0)continue;
    migratedBookmarks.set(id,{...bookmark,id,title:pages[target].title,leaf:target+1,scroll:migrated&&!migrated.exact?[]:bookmark.scroll});
  }
  bookmarks=[...migratedBookmarks.values()];
  saveSetting('eventually-bookmarks',JSON.stringify(bookmarks));
  function storeBookmarks(){try{localStorage.setItem('eventually-bookmarks',JSON.stringify(bookmarks));}catch{document.getElementById('bookmarkStorageNote').textContent='Browser storage is unavailable. Bookmarks will last for this visit.';}}
  function syncBookmarks(){
    const marked=bookmarks.some(b=>b.id===pageHash(index)),button=document.getElementById('bookmarkButton');
    button.setAttribute('aria-pressed',String(marked));button.setAttribute('aria-label',marked?'Remove bookmark for this page':'Bookmark this page');button.title=marked?'Remove this bookmark':'Bookmark this page';button.textContent=marked?'★':'✧';
    document.getElementById('bookmarkList').innerHTML=bookmarks.length?bookmarks.map(b=>`<div class="bookmark-item"><button data-bookmark="${esc(b.id)}"><span>${esc(b.title)}</span><small>Leaf ${esc(b.leaf)}</small></button><button data-remove-bookmark="${esc(b.id)}" aria-label="Remove bookmark: ${esc(b.title)}">✕</button></div>`).join(''):'<p class="bookmark-help">Your saved pages will appear here.</p>';
  }
  function saveBookmark(){
    const id=pageHash(index),existing=bookmarks.findIndex(b=>b.id===id);
    if(existing>=0){bookmarks.splice(existing,1);document.getElementById('bookmarkStatus').textContent='Bookmark removed.';}
    else{
      const scroll=[...root.querySelectorAll('.prose,.toc-on-page')].map(n=>n.scrollTop/Math.max(1,n.scrollHeight-n.clientHeight));
      bookmarks.push({id,title:pages[index].title,leaf:index+1,scroll});document.getElementById('bookmarkStatus').textContent='Page bookmarked. Find it in Contents.';
    }
    storeBookmarks();syncBookmarks();
  }
  const stored=Number(readSetting('eventually-page','0'));
  const savedLocation=findIndex(readSetting('eventually-location',''));
  const migratedLocation=readSetting('eventually-edition','')!==BOOK.edition&&Number.isInteger(stored)?findIndex(BOOK.legacyPositions?.[stored]?.id):-1;
  let index=savedLocation>=0?savedLocation:migratedLocation>=0?migratedLocation:Number.isInteger(stored)&&stored>=0&&stored<pages.length?stored:0;
  const isMobile=()=>window.matchMedia('(max-width:900px)').matches;
  const clamp=n=>Math.max(0,Math.min(pages.length-1,n));
  const spreadStart=n=>n===0||n===pages.length-1||isMobile()?n:1+Math.floor((n-1)/2)*2;
  const esc=str=>String(str).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const inline=str=>esc(str).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/\*(.+?)\*/g,'<em>$1</em>');
  const pageNum=idx=>idx>=2&&idx<pages.length-1?`✧ ${idx-1} ✧`:'';
  function prose(blocks){return blocks.map(b=>`<p>${inline(b)}</p>`).join('');}
  function tocMarkup(){return '<h2 class="page-title">Contents</h2><span class="flourish">❦</span><ol class="toc-list">'+BOOK.chapters.map(c=>'<li><button data-chapter="'+esc(c.id)+'"><span>✧</span><span><strong>'+esc(c.title)+'</strong><small>Draft manuscript</small></span></button></li>').join('')+'</ol>';}
  function renderPage(page,idx,side){
    const bottom=`<div class="page-bottom">${pageNum(idx)}</div>`;
    if(!page)return `<div class="page ${side}" aria-hidden="true"></div>`;
    if(page.type==='cover'||page.type==='back')return '<div class="cover-page relic-cover" data-read-aloud="'+esc(page.type==='cover'?BOOK.title:'To be continued')+'"><div class="cover-frame"><span class="cover-ornament">❦</span><img class="moth-emblem" src="assets/moth.svg" alt=""><h1>'+ (page.type==='cover'?'Eventually':'To be continued')+'</h1><p>'+ (page.type==='cover'?'A dark mythological fairy tale':'The next chapter is still unwritten.')+'</p><button class="enter-button" data-goto="'+(page.type==='cover'?'contents':'cover')+'">'+(page.type==='cover'?'OPEN THE BOOK':'RETURN TO COVER')+'</button></div></div>';
    if(page.type==='toc')return `<article class="page ${side}"><div class="page-inner"><div class="toc-on-page">${tocMarkup()}</div>${bottom}</div></article>`;
    if(page.type==='text')return '<article class="page '+side+'"><div class="page-inner">'+(page.part===1?'<h2 class="page-title">'+esc(page.title)+'</h2>':'')+'<div class="prose" tabindex="0" aria-label="Story text; scroll to read this leaf">'+prose(page.blocks)+'</div>'+bottom+'</div></article>';
    return '';
  }
  function pageHash(n){return pages[n].id||(pages[n].type==='chapter-art'?pages[n].chapter:`page-${n+1}`);}
  function parseHash(){let id;try{id=decodeURIComponent(location.hash.slice(1));}catch{return -1;}const migrated=legacyPosition(id);return findIndex(migrated?.id||id);}
  function render(reason='manual'){
    index=clamp(index);
    const cover=['cover','back'].includes(pages[index].type),start=spreadStart(index);
    const visible=cover||isMobile()?[pages[index]]:[pages[start],pages[start+1]?.type==='back'?null:pages[start+1]];
    root.innerHTML=visible.map((p,j)=>renderPage(p,start+j,isMobile()?'right':j?'right':'left')).join('');
    shell.classList.toggle('cover-mode',cover);shell.classList.toggle('art-mode',!cover&&visible.filter(Boolean).every(p=>['frontispiece','chapter-art','finale','character'].includes(p.type)));root.classList.toggle('is-cover',cover);
    previous.disabled=index===0;next.disabled=index===pages.length-1;
    const page=pages[index];
    locationLabel.textContent=page.type==='text'?`${page.title} · leaf ${page.part} of ${page.of}`:page.title;
    const last=Math.min(pages.length,start+visible.filter(Boolean).length);
    pageCount.textContent=visible.length===2?`${start+1}–${last} / ${pages.length}`:`${index+1} / ${pages.length}`;
    progressFill.style.width=`${Math.round(index/(pages.length-1)*100)}%`;
    document.getElementById('progressTrack').setAttribute('aria-valuenow',String(Math.round(index/(pages.length-1)*100)));
    saveSetting('eventually-page',String(index));
    saveSetting('eventually-location',pageHash(index));
    saveSetting('eventually-edition',BOOK.edition);
    history.replaceState(null,'',`#${pageHash(index)}`);
    syncBookmarks();
    window.ReadAloud?.pageChanged({automatic:reason==='narration'});
    window.BookMusic?.pageChanged(page.mood||'');
  }
  function goto(n,reason='manual'){if(n<0)return false;const before=index;index=clamp(n);closeDrawer();render(reason);if(index!==before)window.Reader?.turn(index-before);return index!==before;}
  function gotoId(id){goto(findIndex(id));}
  function turn(delta,reason='manual'){
    const start=spreadStart(index),step=isMobile()?1:2;
    if(index===0)return delta>0?goto(1,reason):false;
    if(delta<0&&index===pages.length-1)return goto(spreadStart(index-1),reason);
    return goto(delta<0&&start===1?0:start+delta*step,reason);
  }
  window.BookNavigation={nextForNarration(){return index<pages.length-1&&turn(1,'narration');}};
  const viewer=document.getElementById('artViewer'),viewerImage=document.getElementById('viewerImage');
  let zoomOrigin=null,zoomScale=1;
  const viewport=document.getElementById('imageViewport'),canvas=document.getElementById('imageCanvas');
  function applyZoom(){
    if(!viewerImage.naturalWidth)return;
    const fit=Math.min(viewport.clientWidth/viewerImage.naturalWidth,viewport.clientHeight/viewerImage.naturalHeight);
    const w=viewerImage.naturalWidth*fit*zoomScale,h=viewerImage.naturalHeight*fit*zoomScale;
    viewerImage.style.width=w+'px';viewerImage.style.height=h+'px';
    canvas.style.width=Math.max(viewport.clientWidth,w)+'px';canvas.style.height=Math.max(viewport.clientHeight,h)+'px';
    document.getElementById('zoomValue').textContent=Math.round(zoomScale*100)+'%';
    document.getElementById('zoomOut').disabled=zoomScale<=1;document.getElementById('zoomIn').disabled=zoomScale>=4;
  }
  function zoom(img){zoomOrigin=img;zoomScale=1;viewerImage.onload=applyZoom;viewerImage.src=img.src;viewerImage.alt=img.alt;viewer.showModal();applyZoom();viewport.scrollTop=0;viewport.scrollLeft=0;}
  document.getElementById('zoomIn').onclick=()=>{zoomScale=Math.min(4,zoomScale+.5);applyZoom();};
  document.getElementById('zoomOut').onclick=()=>{zoomScale=Math.max(1,zoomScale-.5);applyZoom();};
  viewerImage.onclick=()=>{zoomScale=zoomScale===1?2:1;applyZoom();};
  window.addEventListener('resize',()=>{if(viewer.open)applyZoom();});
  root.addEventListener('click',e=>{const image=e.target.closest('.zoomable');if(image){zoom(image);return;}const t=e.target.closest('[data-chapter],[data-goto]');if(t)gotoId(t.dataset.chapter||t.dataset.goto);});
  root.addEventListener('keydown',e=>{if(e.target.matches('.zoomable')&&['Enter',' '].includes(e.key)){e.preventDefault();zoom(e.target);}});
  document.getElementById('closeViewer').onclick=()=>viewer.close();
  viewer.addEventListener('click',e=>{if(e.target===viewer)viewer.close();});
  viewer.addEventListener('close',()=>zoomOrigin?.isConnected&&zoomOrigin.focus());
  previous.onclick=()=>turn(-1);next.onclick=()=>turn(1);
  document.getElementById('brandHome').onclick=e=>{e.preventDefault();goto(0);};
  const toggle=document.getElementById('contentsToggle');
  function openDrawer(){drawer.classList.add('open');drawer.inert=false;drawer.setAttribute('aria-hidden','false');veil.hidden=false;toggle.setAttribute('aria-expanded','true');document.getElementById('closeDrawer').focus();}
  function closeDrawer(){const wasOpen=drawer.classList.contains('open');drawer.classList.remove('open');drawer.inert=true;drawer.setAttribute('aria-hidden','true');veil.hidden=true;toggle.setAttribute('aria-expanded','false');if(wasOpen)toggle.focus();}
  document.getElementById('bookmarkButton').onclick=saveBookmark;
  document.getElementById('bookmarkList').onclick=e=>{
    const remove=e.target.closest('[data-remove-bookmark]');if(remove){bookmarks=bookmarks.filter(b=>b.id!==remove.dataset.removeBookmark);storeBookmarks();syncBookmarks();return;}
    const link=e.target.closest('[data-bookmark]');if(!link)return;
    const bookmark=bookmarks.find(b=>b.id===link.dataset.bookmark);if(!bookmark)return;
    const target=pages.findIndex((p,n)=>pageHash(n)===bookmark.id);if(target<0)return;
    goto(target);requestAnimationFrame(()=>root.querySelectorAll('.prose,.toc-on-page').forEach((n,j)=>{const ratio=Math.max(0,Math.min(1,Number(bookmark.scroll[j])||0));n.scrollTop=ratio*Math.max(0,n.scrollHeight-n.clientHeight);}));
  };
  toggle.onclick=openDrawer;document.getElementById('closeDrawer').onclick=closeDrawer;veil.onclick=closeDrawer;
  document.getElementById('drawerLinks').innerHTML='<button data-goto="cover">❦ <span>Front Cover</span></button>'+BOOK.chapters.map(c=>'<button data-chapter="'+esc(c.id)+'">✧ <span>'+esc(c.title)+'</span></button>').join('')+'<button data-goto="back">❦ <span>To be continued</span></button>';
  document.getElementById('drawerLinks').onclick=e=>{const t=e.target.closest('[data-chapter],[data-goto]');if(t)gotoId(t.dataset.chapter||t.dataset.goto);};
  document.addEventListener('keydown',e=>{
    if(viewer.open||document.getElementById('settingsDialog').open)return;
    if(drawer.classList.contains('open')){
      if(e.key==='Escape'){closeDrawer();return;}
      if(e.key==='Tab'){const controls=[...drawer.querySelectorAll('button')],first=controls[0],last=controls.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}return;
    }
    if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
    if(e.key==='ArrowRight'){e.preventDefault();turn(1);}if(e.key==='ArrowLeft'){e.preventDefault();turn(-1);}if(e.key==='Home'){e.preventDefault();goto(0);}
  });
  let lastMobile=isMobile();window.addEventListener('resize',()=>{if(lastMobile!==isMobile()){lastMobile=isMobile();render();}});
  window.addEventListener('hashchange',()=>{const n=parseHash();if(n>=0)goto(n);});
  // A shared link takes precedence over saved progress, including the cover link.
  const target=parseHash();if(target>=0)index=target;
  closeDrawer();render();
})();
