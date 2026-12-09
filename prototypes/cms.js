'use strict';
(()=>{
 const {esc,id,date,toast,storage,dialog,confirmAction,shell,tools,validText}=Demo;
 shell({brand:'forma',mark:'▦',theme:'cms',notice:'We do not have permission to share the original client site or its data. This demo uses sample content. Author and editor roles are simulated.'});
 const states=['Draft','In review','Published'];const categories=['Journal','Product','Company'];
 const sample=(title,body,status,author,category)=>({id:id(),title,body,status,author,category,updated:Date.now(),deleted:false,versions:[]});
 const seed=()=>({version:1,posts:[sample('A little more clarity','Good content starts with a clear idea.\n\nThis sample article is yours to edit. Change the headline, rewrite the story, and move it through review to publication.','Draft','Alex','Journal'),sample('Designing for the details','The smallest moments often make an interface feel considered.\n\nUse Preview to see the published reading experience before you make it live.','In review','Jamie','Product'),sample('A space for better work','Welcome to the studio journal.\n\nCreate, review, publish, and refine. Your published stories appear in the Live site tab of this prototype.','Published','Alex','Company')],activity:[{at:Date.now(),message:'Workspace created with three sample articles.'}]});
 const validPost=p=>validText(p.id,80)&&validText(p.title,160)&&validText(p.body,15000)&&states.includes(p.status)&&validText(p.author,60)&&categories.includes(p.category)&&typeof p.deleted==='boolean'&&Number.isFinite(p.updated)&&Array.isArray(p.versions)&&p.versions.length<=20&&p.versions.every(v=>validText(v.title,160)&&validText(v.body,15000)&&categories.includes(v.category)&&Number.isFinite(v.at));
 const store=storage('archive-forma-v1',seed,s=>s?.version===1&&Array.isArray(s.posts)&&s.posts.length<=1000&&s.posts.every(validPost)&&Array.isArray(s.activity)&&s.activity.length<=200&&s.activity.every(a=>validText(a.message,400)&&Number.isFinite(a.at)));
 function migrate(){if(!Array.isArray(store.data.media))store.data.media=[{id:'mountains',name:'Night mountains',alt:'Illustrative mountain landscape',src:'../assets/geopark/mountains.jpg'},{id:'forest',name:'Forest light',alt:'Illustrative forest landscape',src:'../assets/geopark/forest.jpg'}];store.data.media=store.data.media.filter(m=>validText(m?.id,80)&&validText(m.name,80)&&validText(m.alt,160)&&typeof m.src==='string'&&(m.src.startsWith('../assets/')||/^data:image\/(jpeg|png|webp);base64,/.test(m.src))).slice(0,12);}migrate();
 const cover=p=>store.data.media.find(m=>m.id===p.cover);const coverImage=p=>cover(p)?`<img class="story-cover" src="${esc(cover(p).src)}" alt="${esc(cover(p).alt)}">`:'';
 let page='dashboard',role='Editor',search='',status='All',category='All';const main=document.querySelector('#main');
 const canEdit=p=>role==='Editor'||(p.author==='Alex'&&p.status!=='Published');
 function log(message){store.data.activity.unshift({at:Date.now(),message});store.data.activity=store.data.activity.slice(0,200);}
 function snapshot(p){p.versions.unshift({title:p.title,body:p.body,category:p.category,cover:p.cover||'',summary:field(p,'summary',160),slug:articleSlug(p),target:targetDate(p),at:p.updated});p.versions=p.versions.slice(0,20);}
 function save(message){log(message);store.save();render();toast(message);}
 function stats(){const posts=store.data.posts.filter(p=>!p.deleted);return `<div class="stats">${[['All content',posts.length],['Drafts',posts.filter(p=>p.status==='Draft').length],['Awaiting review',posts.filter(p=>p.status==='In review').length],['Published',posts.filter(p=>p.status==='Published').length]].map(([label,count])=>`<div class="stat"><small>${label}</small><strong>${count}</strong></div>`).join('')}</div>`;}
 function field(post,key,limit){
  return typeof post[key]==='string'?post[key].slice(0,limit):'';
 }
 function makeSlug(title){
  return title.normalize('NFKD').replace(/\p{Mark}/gu,'').toLowerCase()
   .replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,84).replace(/-$/,'');
 }
 function articleSlug(post){
  return makeSlug(field(post,'slug',84)||post.title)||'article';
 }
 function targetDate(p){return typeof p.target==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(p.target)?p.target:'';}
 function row(p){return `<article class="list-row"><div><span class="pill-status ${p.status==='Published'?'published':p.status==='In review'?'review':''}">${esc(p.status)}</span><h3>${esc(p.title)}</h3><p>${esc(p.category)} · ${esc(p.author)} · ${esc(date(p.updated))}</p>${targetDate(p)?`<p>Target: <time datetime="${esc(targetDate(p))}">${esc(targetDate(p))}</time></p>`:''}</div><div class="actions"><button class="small" data-preview="${esc(p.id)}">Preview</button>${p.deleted?`<button class="small" data-restore="${esc(p.id)}">Restore</button>`:`<button class="small" data-edit="${esc(p.id)}"${canEdit(p)?'':' disabled'}>Edit</button>`}</div></article>`;}
 function render(){migrate();main.innerHTML=`<div class="title-row"><div><p class="eyebrow">EDITORIAL WORKSPACE</p><h1>Publishing desk</h1></div><button class="primary" id="new-post">Create article</button></div><div class="tabs" aria-label="Workspace views">${[['dashboard','Overview'],['content','Content'],['review','Review queue'],['plan','Editorial plan'],['media','Media library'],['live','Live site'],['trash','Trash'],['activity','Activity']].map(([key,label])=>`<button data-page="${key}" aria-current="${page===key?'page':'false'}">${label}</button>`).join('')}<span class="spacer"></span><label class="sr-only" for="role">Demo role</label><select id="role" aria-label="Demo role"><option${role==='Editor'?' selected':''}>Editor</option><option${role==='Author'?' selected':''}>Author</option></select></div><p class="help">${role==='Editor'?'Editor demo: edit all articles, approve reviews, publish and restore versions.':'Author demo (Alex): create articles, edit your unpublished work and submit it for review. Switch to Editor to approve publication.'}</p><div id="cms-view"></div><div class="footer-tools" id="demo-tools"></div>`;
 document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{page=b.dataset.page;search='';status='All';category='All';render();});document.querySelector('#role').onchange=e=>{role=e.target.value;render();};document.querySelector('#new-post').onclick=()=>edit();tools(store,'forma-content',render);draw();}
 function draw(){const view=document.querySelector('#cms-view'),posts=store.data.posts.filter(p=>!p.deleted);
 if(page==='dashboard')view.innerHTML=stats()+`<div class="split"><section class="panel"><h2>Ready for your attention</h2><div class="list">${posts.filter(p=>p.status==='In review').map(row).join('')||'<p class="empty">All caught up. No articles awaiting review.</p>'}</div></section><section class="panel"><h2>Recent activity</h2>${activity(5)}</section></div>`;
 if(page==='media')media(view);
 if(page==='review')reviewQueue(view,posts);
 if(page==='plan'){const open=posts.filter(p=>p.status!=='Published');const dated=open.filter(p=>targetDate(p)).sort((a,b)=>a.target.localeCompare(b.target));const undated=open.filter(p=>!targetDate(p));view.innerHTML=`<section class="intro-card"><p class="eyebrow">PUBLICATION PLANNING</p><h2>Editorial plan</h2><p>Target dates help you prioritize drafts and reviews. Publishing remains manual in this local demo.</p></section><div class="split"><section class="panel"><h2>Dated work (${dated.length})</h2><div class="list">${dated.map(row).join('')||'<p class="empty">Set a target date while editing an article to add it here.</p>'}</div></section><section class="panel"><h2>Unscheduled (${undated.length})</h2><div class="list">${undated.map(row).join('')||'<p class="empty">No unscheduled work.</p>'}</div></section></div>`;}
 if(page==='activity')view.innerHTML=`<section class="panel"><h2>The story behind your stories</h2>${activity(200)}</section>`;
 if(page==='trash')view.innerHTML=`<h2>Recently removed</h2><p class="subtitle">Restore an article as a draft whenever you need it.</p><div class="list">${store.data.posts.filter(p=>p.deleted&&(role==='Editor'||p.author==='Alex')).map(row).join('')||'<p class="empty">Nothing in the trash.</p>'}</div>`;
 if(page==='content'){view.innerHTML=`<div class="toolbar"><label class="sr-only" for="content-search">Search articles</label><input id="content-search" type="search" placeholder="Search headlines, copy or authors…" value="${esc(search)}"><label class="sr-only" for="content-status">Content status</label><select id="content-status"><option value="All">All statuses</option>${states.map(s=>`<option${s===status?' selected':''}>${s}</option>`).join('')}</select><label class="sr-only" for="content-category">Category</label><select id="content-category"><option value="All">All categories</option>${categories.map(c=>`<option${c===category?' selected':''}>${c}</option>`).join('')}</select></div><div class="list" id="content-results"></div>`;document.querySelector('#content-search').oninput=e=>{search=e.target.value;drawContent();};document.querySelector('#content-status').onchange=e=>{status=e.target.value;drawContent();};document.querySelector('#content-category').onchange=e=>{category=e.target.value;drawContent();};drawContent();}
 if(page==='live'){view.innerHTML=`<section class="intro-card"><p class="eyebrow">THE STUDIO JOURNAL</p><h2>Stories, considered.</h2><p>This is the reader-facing view. Only published articles appear here. Unpublish an article in the editor and it disappears from this view.</p></section><div class="place-grid">${posts.filter(p=>p.status==='Published').map(p=>`<article class="place-card">${coverImage(p)}<p class="eyebrow">${esc(p.category)}</p><h2>${esc(p.title)}</h2><p>${esc(field(p,'summary',160)||p.body.slice(0,160))}${!field(p,'summary',160)&&p.body.length>160?'…':''}</p><button data-preview="${esc(p.id)}">Read article</button></article>`).join('')||'<p class="empty">Your journal is ready. Publish your first story to see it here.</p>'}</div>`;}
 bindRows();}
 function activity(limit){return `<ul class="history-list">${store.data.activity.slice(0,limit).map(a=>`<li>${esc(a.message)}<small>${esc(new Date(a.at).toLocaleString())}</small></li>`).join('')}</ul>`;}
 function drawContent(){document.querySelector('#content-results').innerHTML=store.data.posts.filter(p=>!p.deleted&&(status==='All'||p.status===status)&&(category==='All'||p.category===category)&&`${p.title} ${p.body} ${p.author}`.toLowerCase().includes(search.toLowerCase())).map(row).join('')||'<p class="empty">No articles match these filters.</p>';bindRows();}
 function bindRows(){main.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>edit(b.dataset.edit));main.querySelectorAll('[data-preview]').forEach(b=>b.onclick=()=>preview(store.data.posts.find(p=>p.id===b.dataset.preview)));main.querySelectorAll('[data-restore]').forEach(b=>b.onclick=()=>{const p=store.data.posts.find(p=>p.id===b.dataset.restore);if(role!=='Editor'&&p.author!=='Alex')return;p.deleted=false;p.status='Draft';p.updated=Date.now();save(`Restored “${p.title}” as a draft.`);});}
 function reviewQueue(view,posts){
  const waiting=posts.filter(p=>p.status==='In review')
   .sort((a,b)=>(targetDate(a)||'9999').localeCompare(targetDate(b)||'9999')||a.updated-b.updated);
  const returned=posts.filter(p=>p.status==='Draft'&&field(p,'reviewNote',1000)&&(role==='Editor'||p.author==='Alex'));
  view.innerHTML=`<div class="split forma-review">
   <section class="panel"><h2>Awaiting review <span>${waiting.length}</span></h2>
   ${waiting.map(p=>`<article class="forma-review-card"><p class="eyebrow">${esc(p.category)} · ${esc(p.author)}</p><h3>${esc(p.title)}</h3>
    <p>${esc(field(p,'summary',160)||p.body.slice(0,160))}</p>
    ${targetDate(p)?`<p>Target date: <time datetime="${esc(targetDate(p))}">${esc(targetDate(p))}</time></p>`:''}
    <div class="actions"><button data-preview="${esc(p.id)}">Preview</button>
    ${role==='Editor'?`<button class="primary" data-review="${esc(p.id)}">Open review</button>`:''}</div></article>`).join('')||'<p class="empty">No articles awaiting review.</p>'}</section>
   <section class="panel"><h2>Changes requested <span>${returned.length}</span></h2>${returned.map(p=>`<div class="forma-review-note"><h3>${esc(p.title)}</h3><p>${esc(field(p,'reviewNote',1000))}</p><button data-edit="${esc(p.id)}">Edit draft</button></div>`).join('')||'<p class="empty">No drafts with requested changes.</p>'}</section></div>`;
  view.querySelectorAll('[data-review]').forEach(button=>button.onclick=()=>reviewArticle(button.dataset.review));
 }
 function reviewArticle(postId){
  const post=store.data.posts.find(p=>p.id===postId&&!p.deleted&&p.status==='In review');
  if(role!=='Editor'||!post)return;
  const d=dialog(post.title,`<div class="forma-review-content"><div>${coverImage(post)}<div class="article-preview">${esc(post.body)}</div></div>
   <form><label>Feedback to author<textarea name="feedback" rows="5" maxlength="1000" placeholder="Describe the changes you need"></textarea></label>
   <p class="form-error" role="alert"></p><div class="actions"><button name="decision" value="return">Request changes</button><button class="primary" name="decision" value="publish">Approve and publish</button></div></form></div>`);
  d.querySelector('form').onsubmit=e=>{
   e.preventDefault();
   const publish=e.submitter?.value==='publish';
   const note=new FormData(e.target).get('feedback').trim();
   if(!publish&&!note){d.querySelector('[role=alert]').textContent='Add feedback before returning the article.';return;}
   if(publish&&store.data.posts.some(p=>p!==post&&!p.deleted&&p.status==='Published'&&articleSlug(p)===articleSlug(post))){
    d.querySelector('[role=alert]').textContent='A published article already uses this URL slug. Edit the article before publishing.';
    return;
   }
   snapshot(post);
   post.status=publish?'Published':'Draft';
   post.reviewNote=publish?'':note;
   post.updated=Date.now();
   d.close();
   save(publish?`Published “${post.title}” after review.`:`Requested changes to “${post.title}”.`);
  };
 }
 async function exportCover(image){
  if(!image)return '';
  if(image.src.startsWith('data:'))return image.src;
  await image.decode();
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,1200/Math.max(image.naturalWidth,image.naturalHeight));
  canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
  canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/jpeg',.82);
 }
 async function downloadArticle(post,d,button){
  button.disabled=true;
  const headline=esc(post.title),description=esc(field(post,'summary',160));
  const sections=post.body.split(/\n\s*\n/).map(p=>`<p>${esc(p).replaceAll('\n','<br>')}</p>`).join('');
  const coverImage=d.querySelector('img.story-cover');
  let imageFile='',missingCover=false;
  try{
   const source=await exportCover(coverImage);
   if(source)imageFile=`<img src="${esc(source)}" alt="${esc(coverImage.alt)}">`;
  }catch{
   missingCover=true;
  }
  const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="${description}"><title>${headline}</title><style>body{max-width:46rem;margin:5vh auto;padding:0 1rem;font:1.125rem/1.65 Georgia,serif;color:#271f1b;background:#fffaf1}h1{font-size:clamp(2rem,6vw,4.5rem);line-height:1.05}img{max-width:100%;height:auto}p{overflow-wrap:anywhere}</style><article><h1>${headline}</h1><p>${esc(post.author)} · ${esc(post.category)}</p>${imageFile}${sections}</article>`;
  const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download=articleSlug(post)+'.html';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
  button.disabled=false;
  toast(missingCover?'Downloaded article. Its cover image could not be included.':'Downloaded published article.');
 }
 function preview(p){
  const d=dialog(p.title,`${coverImage(p)}<p class="eyebrow">${esc(p.category)} · ${p.status==='Published'?'PUBLISHED':'UNPUBLISHED PREVIEW'}</p><p class="preview-byline">${esc(p.author)} · ${esc(date(p.updated))}</p><div class="article-preview">${esc(p.body)}</div>${p.status==='Published'&&!p.deleted?'<button id="download-article">Download article HTML</button>':''}`);
  d.querySelector('#download-article')?.addEventListener('click',e=>downloadArticle(p,d,e.currentTarget));
 }
 function edit(postId){const existing=store.data.posts.find(p=>p.id===postId);if(existing&&!canEdit(existing)){toast('Switch to the Editor role to edit published or other authors’ content.');return;}const p=existing||{title:'',body:'',category:'Journal',status:'Draft',author:'Alex',versions:[]};const d=dialog(existing?'Refine your story':'A new story starts here',`<form id="content-form">${field(p,'reviewNote',1000)?`<div class="forma-review-note"><h3>Editor feedback</h3><p>${esc(field(p,'reviewNote',1000))}</p></div>`:''}<label>Headline<input name="title" maxlength="160" required value="${esc(p.title)}"></label><label>Category<select name="category">${categories.map(c=>`<option${p.category===c?' selected':''}>${c}</option>`).join('')}</select></label><label>Cover image<select name="cover"><option value="">No cover image</option>${store.data.media.map(m=>`<option value="${esc(m.id)}"${p.cover===m.id?' selected':''}>${esc(m.name)}</option>`).join('')}</select></label><label>Target publication date <input type="date" name="target" value="${esc(targetDate(p))}"></label><p class="help">Planning only. This date does not publish or schedule the article.</p><label>Article body<textarea name="body" maxlength="15000" rows="10" required>${esc(p.body)}</textarea></label><p class="help">Plain text, safely rendered. Preview updates below as you write. Changes save when you choose an action.</p><section class="forma-publish"><h3>Search preview</h3><label>URL slug<input name="slug" maxlength="84" value="${esc(field(p,'slug',84))}" placeholder="Generated from headline"></label><label>Page description<textarea name="summary" maxlength="160" rows="2">${esc(field(p,'summary',160))}</textarea></label><div id="search-preview" class="forma-search-preview"></div></section><details><summary>Reading preview</summary><div id="writing-preview" class="article-preview"></div></details><p class="form-error" id="content-error" role="alert"></p><div class="dialog-foot"><div class="actions">${existing?`<button type="button" id="history">Versions (${p.versions.length})</button><button type="button" class="danger" id="trash-post">Move to trash</button>`:''}</div><div class="actions"><button type="submit" name="action" value="Draft">Save draft</button><button type="submit" name="action" value="In review">Submit for review</button>${role==='Editor'?'<button class="primary" type="submit" name="action" value="Published">Publish</button>':''}</div></div></form>`);
 const form=d.querySelector('form');const readingPreview=()=>{const fields=Object.fromEntries(new FormData(form));d.querySelector('#search-preview').innerHTML=`<p>Journal / ${esc(articleSlug(fields))}</p><strong>${esc(fields.title||'Your headline')}</strong><p>${esc(fields.summary||'Add a description for this page.')}</p>`;d.querySelector('#writing-preview').innerHTML=`<h2>${esc(fields.title||'Your headline')}</h2>${esc(fields.body||'Your story will appear here.')}`;};form.oninput=readingPreview;readingPreview();
 form.onsubmit=e=>{e.preventDefault();const values=Object.fromEntries(new FormData(form));if(!values.title.trim()||!values.body.trim()){d.querySelector('#content-error').textContent='Add a headline and article body first.';return;}const next=e.submitter?.value||'Draft';if(next==='Published'&&role!=='Editor')return;
 if(!existing&&store.data.posts.length>=1000){d.querySelector('#content-error').textContent='This workspace has reached 1,000 articles.';return;}
 const slug=articleSlug(values);
 if(next==='Published'&&store.data.posts.some(p=>p!==existing&&!p.deleted&&p.status==='Published'&&articleSlug(p)===slug)){d.querySelector('#content-error').textContent='A published article already uses this URL slug.';return;}
 if(existing)snapshot(existing);const updated={...values,slug,summary:field(values,'summary',160).trim(),reviewNote:next==='Draft'?field(p,'reviewNote',1000):'',target:targetDate(values),title:values.title.trim(),body:values.body.trim(),status:next,author:p.author,id:existing?.id||id(),updated:Date.now(),deleted:false,versions:existing?.versions||[]};if(existing)Object.assign(existing,updated);else store.data.posts.unshift(updated);d.close();save(`“${updated.title}” ${next==='Published'?'published':next==='In review'?'submitted for review':'saved as draft'}.`);};
 if(existing){d.querySelector('#history').onclick=()=>showVersions(existing);d.querySelector('#trash-post').onclick=()=>{d.close();confirmAction('Move this article to trash?',p.title,()=>{snapshot(p);p.deleted=true;p.updated=Date.now();save(`Moved “${p.title}” to trash.`);});};}
 }
 function showVersions(p){const d=dialog('Version history',`<p class="help">Restoring an earlier version returns the article to Draft, ready for a fresh review.</p><ul class="history-list">${p.versions.map((v,index)=>`<li><strong>${esc(v.title)}</strong><small>${esc(new Date(v.at).toLocaleString())} · ${esc(v.category)}</small><p>${esc(v.body.slice(0,180))}</p><button data-version="${index}">Restore this version</button></li>`).join('')||'<li>No earlier versions yet. Save an edit to create the first snapshot.</li>'}</ul><button id="back-to-edit">Back to editor</button>`);d.querySelector('#back-to-edit').onclick=()=>edit(p.id);d.querySelectorAll('[data-version]').forEach(b=>b.onclick=()=>{if(!canEdit(p))return;const version={...p.versions[Number(b.dataset.version)]};snapshot(p);p.title=version.title;p.body=version.body;p.category=version.category;p.cover=version.cover||'';p.summary=field(version,'summary',160);p.slug=articleSlug(version);p.target=targetDate(version);p.status='Draft';p.updated=Date.now();d.close();save(`Restored a version of “${p.title}” as a draft.`);});}
 function media(view){view.innerHTML=`<section class="intro-card"><p class="eyebrow">YOUR VISUAL LIBRARY</p><h2>A story worth seeing.</h2><p>Upload an image, describe it, then choose it as an article cover in the editor. Images are resized and saved on this device.</p><form id="media-form"><div class="field-grid"><label>Image name<input name="name" maxlength="80" required></label><label>Alternative text<input name="alt" maxlength="160" required placeholder="Describe the image for readers"></label></div><label>Choose a photo (JPG, PNG or WebP · up to 5 MB)<input type="file" id="media-file" accept="image/jpeg,image/png,image/webp" required></label><button class="primary">Add to library</button><p id="media-error" role="alert"></p></form></section><div class="place-grid">${store.data.media.map(m=>`<article class="place-card"><img class="story-cover" src="${esc(m.src)}" alt="${esc(m.alt)}"><h3>${esc(m.name)}</h3><p>${esc(m.alt)}</p><button data-remove-media="${esc(m.id)}">Remove image</button></article>`).join('')}</div>`;view.querySelectorAll('[data-remove-media]').forEach(button=>button.onclick=()=>confirmAction('Remove this image?','Articles using it will display without a cover.',()=>{store.data.media=store.data.media.filter(m=>m.id!==button.dataset.removeMedia);save('Image removed from library.');}));view.querySelector('form').onsubmit=async e=>{e.preventDefault();const form=e.target,file=form.querySelector('input[type=file]').files[0],error=view.querySelector('#media-error');if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){error.textContent='Choose a JPG, PNG or WebP image smaller than 5 MB.';return;}if(store.data.media.length>=12){error.textContent='The local demo supports 12 images. Remove one before adding another.';return;}const fields=Object.fromEntries(new FormData(form));if(!fields.name.trim()||!fields.alt.trim()){error.textContent='Add a name and an image description.';return;}const submit=form.querySelector('button');submit.disabled=true;submit.textContent='Preparing image…';try{const bitmap=await createImageBitmap(file),canvas=document.createElement('canvas'),scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height));canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);const ctx=canvas.getContext('2d');ctx.fillStyle='#f5f3ed';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();store.data.media.push({id:id(),name:fields.name.trim(),alt:fields.alt.trim(),src:canvas.toDataURL('image/jpeg',.78)});save('Image added. Choose it as a cover in the article editor.');}catch{error.textContent='This image could not be read. Try another file.';submit.disabled=false;submit.textContent='Add to library';}};}
 render();
})();
