(() => {
 const paths={home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',services:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',shield:'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m9 12 2 2 4-4"/>',tech:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M2 21h20M8 17l-1 4m9-4 1 4"/>',code:'<path d="m8 8-4 4 4 4m8-8 4 4-4 4m-3-10-2 12"/>',media:'<path d="M3 7h12v10H3zM15 11l6-3v8l-6-3"/>',about:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',track:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M11 7v4l3 2"/>',privacy:'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m9 12 2 2 4-4"/>',terms:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',close:'<path d="m18 6-12 12M6 6l12 12"/>'};
 const icon=n=>'<svg class="side-icon" viewBox="0 0 24 24" aria-hidden="true">'+paths[n]+'</svg>';
 const header=document.querySelector('header');if(!header)return;
 let nav=document.getElementById('nav');if(!nav){nav=document.createElement('nav');nav.id='nav';nav.setAttribute('aria-label','Main navigation');document.body.insertBefore(nav,document.querySelector('main'));}
 const links=[['index.html','Home','home'],['services.html','Services','services'],['security-energy.html','Security','shield'],['solar.html','Solar Energy Solutions','tech'],['technology.html','Tech Utilities','tech'],['software.html','Software & Development','code'],['media.html','Media','media'],['branding.html','Branding','media'],['about-contact.html','About & Contact','about'],['track.html','Track request','track']];
 const rawPath=decodeURIComponent(location.pathname).replace(/\/+$/,'');
 const pageName=rawPath.split('/').pop().toLowerCase();
 const current=(!pageName||pageName==='index'||pageName==='index.html')?'index.html':pageName.endsWith('.html')?pageName:pageName+'.html';
 nav.innerHTML='<div class="side-brand"><a href="index.html" aria-label="Soft Innovations home"><img src="assets/logo.png" alt="Soft Innovations Enterprise logo"><span>SOFT INNOVATIONS</span></a><button id="side-close" type="button" aria-label="Close navigation">'+icon('close')+'</button></div><div class="side-heading">MAIN MENU</div>'+links.map(([href,label,ico])=>'<a href="'+href+'"'+(current===href.toLowerCase()?' class="active" aria-current="page"':'')+'>'+icon(ico)+'<span>'+label+'</span></a>').join('')+'<div class="side-divider"></div><div class="side-heading">INFORMATION</div><a href="privacy.html">'+icon('privacy')+'<span>Privacy policy</span></a><a href="terms.html">'+icon('terms')+'<span>Terms of service</span></a>';
 let menu=document.getElementById('menu');if(!menu){menu=document.createElement('button');menu.id='menu';menu.className='icon';menu.type='button';menu.setAttribute('aria-label','Open navigation');menu.setAttribute('aria-expanded','false');menu.innerHTML=icon('menu');header.insertBefore(menu,header.firstChild);}
 let backdrop=document.getElementById('nav-backdrop');if(!backdrop){backdrop=document.createElement('button');backdrop.id='nav-backdrop';backdrop.type='button';backdrop.setAttribute('aria-label','Close navigation');backdrop.hidden=true;document.body.appendChild(backdrop);}
 const close=()=>{nav.classList.remove('open');backdrop.hidden=true;menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-label','Open navigation');};
 const open=()=>{nav.classList.add('open');backdrop.hidden=false;menu.setAttribute('aria-expanded','true');menu.setAttribute('aria-label','Close navigation');};
 if(!menu.dataset.sidebarBound){menu.addEventListener('click',()=>nav.classList.contains('open')?close():open());menu.dataset.sidebarBound='true';}
 const sideClose=document.getElementById('side-close');if(sideClose)sideClose.addEventListener('click',close);
 backdrop.addEventListener('click',close);
 nav.addEventListener('click',e=>{if(e.target.closest('a'))close();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
 // Always start closed on small screens, including after browser restores page state.
 if(window.matchMedia('(max-width: 760px)').matches)close();
 if (!/\/admin\.html$/i.test(location.pathname)) {
  const assistantScript=document.createElement('script');
  assistantScript.src='assistant.js';
  assistantScript.defer=true;
  document.body.appendChild(assistantScript);
 }
})();

(() => {
 const box=document.createElement('div');box.className='quick-contact';
 box.innerHTML='<a href="https://wa.me/254100992580" target="_blank" rel="noopener">WhatsApp</a><a href="tel:+254100992580">Call</a>';
 document.body.appendChild(box);
 const foot=document.querySelector('footer');
 if(foot){const p=document.createElement('p');p.innerHTML='<a href="tel:+254100992580">+254 100 992 580</a> | <a href="mailto:softinnovations@outlook.com">softinnovations@outlook.com</a>';foot.appendChild(p);}
})();
