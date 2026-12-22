(() => {
  const icon = (name) => {
    const paths = {
      home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
      services:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
      about:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
      contact:'<path d="M4 5h16v14H4z"/><path d="m4 7 8 6 8-6"/>',
      track:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M11 7v4l3 2"/>',
      privacy:'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m9 12 2 2 4-4"/>',
      terms:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
      dashboard:'<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="5" rx="1"/><rect x="13" y="10" width="8" height="11" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/>',
      menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
      category:'<circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/>'
    };
    return '<svg class="side-icon" viewBox="0 0 24 24" aria-hidden="true">'+(paths[name]||paths.category)+'</svg>';
  };
  const header=document.querySelector('header');
  if(!header) return;
  let nav=document.getElementById('nav');
  if(!nav){
    nav=document.createElement('nav'); nav.id='nav'; nav.setAttribute('aria-label','Main navigation');
    nav.innerHTML='<div class="side-heading">NAVIGATION</div>'+
      '<a href="index.html">'+icon('home')+'<span>Home</span></a>'+
      '<a href="index.html#services">'+icon('services')+'<span>Services</span></a>'+
      '<a href="index.html#about">'+icon('about')+'<span>About us</span></a>'+
      '<a href="index.html#contact">'+icon('contact')+'<span>Contact / Request</span></a>'+
      '<a href="track.html">'+icon('track')+'<span>Track request</span></a>'+
      '<div class="side-divider"></div><div class="side-heading">INFORMATION</div>'+
      '<a href="privacy.html">'+icon('privacy')+'<span>Privacy policy</span></a>'+
      '<a href="terms.html">'+icon('terms')+'<span>Terms of service</span></a>';
    document.body.insertBefore(nav,document.querySelector('main'));
  }
  let menu=document.getElementById('menu');
  if(!menu){
    menu=document.createElement('button'); menu.id='menu'; menu.className='icon';
    menu.type='button'; menu.setAttribute('aria-label','Open navigation'); menu.setAttribute('aria-expanded','false');
    menu.innerHTML=icon('menu'); header.insertBefore(menu,header.firstChild);
  }
  const close=()=>{nav.classList.remove('open');menu.setAttribute('aria-expanded','false');};
  if(!menu.onclick)menu.addEventListener('click',()=>{const open=!nav.classList.contains('open');nav.classList.toggle('open',open);menu.setAttribute('aria-expanded',String(open));});
  nav.addEventListener('click',e=>{if(e.target.closest('a'))close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
  // Add matching line icons to existing navigation links and dynamically-created category entries.
  nav.querySelectorAll('a,button').forEach(el=>{
    if(el.querySelector('.side-icon'))return;
    const label=el.textContent.trim().toLowerCase();
    const kind=label.includes('service')?'services':label.includes('about')?'about':label.includes('contact')?'contact':label.includes('track')?'track':label.includes('home')?'home':'category';
    el.insertAdjacentHTML('afterbegin',icon(kind));
  });
  const categoryIcons=['services','privacy','track','about','contact','dashboard'];
  document.querySelectorAll('#cats .cat').forEach(el=>{
    if(!el.querySelector('.side-icon'))el.insertAdjacentHTML('afterbegin',icon('category'));
  });
})();