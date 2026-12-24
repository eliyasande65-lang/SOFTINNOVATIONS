(() => {
 if (/\/admin\.html$/i.test(location.pathname) || document.getElementById("softinnov-assistant-host")) return;
 const host=document.createElement("div");host.id="softinnov-assistant-host";
 host.style.cssText="position:fixed;right:22px;bottom:22px;z-index:99999;font-family:inherit";
 const root=host.attachShadow({mode:"open"});
 root.innerHTML='<style>'+
 '*{box-sizing:border-box}.launch{width:62px;height:62px;border:0;border-radius:50%;background:linear-gradient(145deg,#007b80,#004b50);color:#fff;box-shadow:0 8px 28px #001f2480;cursor:pointer;font-size:27px}'+
 '.panel{position:absolute;right:0;bottom:76px;width:min(390px,calc(100vw - 28px));height:min(590px,calc(100dvh - 125px));background:#f8ffff;color:#102526;border:1px solid #b8d8d8;border-radius:18px;box-shadow:0 18px 60px #001d2090;display:none;overflow:hidden}'+
 '.panel.open{display:flex;flex-direction:column}.head{display:flex;align-items:center;gap:11px;padding:14px;background:linear-gradient(120deg,#003b40,#00747a);color:white}.mark{width:38px;height:38px;border-radius:12px;background:#ffffff20;display:grid;place-items:center;font-weight:900}.head b{display:block}.head small{color:#c7eeee;font-size:11px}.close{margin-left:auto;border:0;background:transparent;color:white;font-size:25px;cursor:pointer}'+
 '.messages{flex:1;overflow:auto;padding:15px;display:flex;flex-direction:column;gap:10px;background:#f4fafa}.bubble{max-width:92%;padding:10px 12px;border-radius:13px;font-size:13px;line-height:1.5;text-align:justify;text-justify:inter-word;white-space:pre-wrap;overflow-wrap:anywhere}.bot{align-self:flex-start;background:white;border:1px solid #d8e8e8}.user{align-self:flex-end;background:#00656b;color:white}.typing{padding:0 15px 8px;background:#f4fafa;color:#547071;font-size:12px}.compose{display:flex;gap:8px;padding:11px;border-top:1px solid #d7e7e7;background:white}.compose textarea{flex:1;resize:none;min-width:0;max-height:90px;border:1px solid #c5dddd;border-radius:10px;padding:10px;font:13px Arial}.send{border:0;border-radius:10px;padding:0 15px;background:#00656b;color:white;font-weight:700;cursor:pointer}.send:disabled{opacity:.55}.hint{padding:0 13px 9px;background:white;color:#718787;font-size:10px}'+
 '.actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}.action-btn{border:1px solid #07838a;border-radius:9px;background:#e8f8f8;color:#00575c;padding:9px 11px;font-size:12px;font-weight:700;cursor:pointer}.action-card{width:100%;max-width:100%;text-align:left}.action-form{display:grid;gap:8px;margin-top:8px}.action-form label{display:grid;gap:4px;font-size:11px;font-weight:700;color:#365354}.action-form input,.action-form select,.action-form textarea{width:100%;min-width:0;border:1px solid #c5dddd;border-radius:8px;padding:9px;background:#fff;color:#102526;font:13px Arial}.action-form textarea{min-height:68px;resize:vertical}.action-form button,.action-card button{border:0;border-radius:8px;background:#00656b;color:#fff;padding:10px 12px;font-weight:700;cursor:pointer}.action-form button.secondary,.action-card button.secondary{background:#e8f1f1;color:#315253}.action-status{font-size:12px;color:#315253;white-space:pre-wrap}.result-title{font-weight:800;color:#00656b}.action-card a{color:#00656b;font-weight:700}'+
 '@media(max-width:480px){#softinnov-assistant-host{right:12px!important;bottom:14px!important}.panel{position:fixed;right:10px;bottom:80px;width:calc(100vw - 20px);height:min(680px,calc(100dvh - 108px))}}'+
 '</style>'+
 '<button class="launch" type="button" aria-label="Open SoftInnov Assistant" aria-expanded="false" title="Chat with SoftInnov Assistant">✦</button>'+
 '<section class="panel" role="dialog" aria-label="SoftInnov Assistant"><header class="head"><div class="mark">SI</div><div><b>SoftInnov Assistant</b><small>Company information · Online</small></div><button class="close" type="button" aria-label="Close">×</button></header>'+
 '<div class="messages" aria-live="polite"><div class="bubble bot">Hello! I’m SoftInnov Assistant. I can answer questions, help you track a request, or guide you through placing one. Choose an action below or ask me anything.<div class="actions"><button class="action-btn" data-action="track" type="button">Track a request</button><button class="action-btn" data-action="order" type="button">Place an order</button></div></div></div><div class="typing" hidden>Preparing an answer…</div>'+
 '<form class="compose"><textarea rows="1" maxlength="2500" aria-label="Your question" placeholder="Ask about our services…"></textarea><button class="send" type="submit">Send</button></form><div class="hint">Never share passwords, card details or M-PESA PINs. Orders are submitted only after your confirmation.</div></section>';
 document.body.appendChild(host);
 const $=s=>root.querySelector(s),panel=$(".panel"),launcher=$(".launch"),messages=$(".messages"),field=$("textarea"),form=$(".compose"),send=$(".send"),typing=$(".typing"),history=[];
 const add=(value,role)=>{const el=document.createElement("div");el.className="bubble "+(role==="user"?"user":"bot");el.textContent=value;messages.appendChild(el);messages.scrollTop=messages.scrollHeight;return el;};
 const card=()=>{const el=document.createElement("div");el.className="bubble bot action-card";messages.appendChild(el);messages.scrollTop=messages.scrollHeight;return el;};
 const label=(text,input)=>{const wrap=document.createElement("label");wrap.textContent=text;wrap.appendChild(input);return wrap;};
 const input=(name,placeholder,type="text")=>{const el=document.createElement("input");el.name=name;el.placeholder=placeholder;el.type=type;el.required=true;return el;};
 const status=(parent,text)=>{let el=parent.querySelector(".action-status");if(!el){el=document.createElement("div");el.className="action-status";parent.appendChild(el);}el.textContent=text;return el;};
 const shut=()=>{panel.classList.remove("open");launcher.setAttribute("aria-expanded","false");};
 launcher.addEventListener("click",()=>{panel.classList.toggle("open");launcher.setAttribute("aria-expanded",String(panel.classList.contains("open")));if(panel.classList.contains("open"))field.focus();});
 $(".close").addEventListener("click",shut);
 const showTrack=()=>{
  const c=card();c.textContent="Track your request";
  const f=document.createElement("form");f.className="action-form";
  const ref=input("ref","SI-XXXXXXXXXX");ref.maxLength=20;
  const phone=input("phone","Phone number used for the request","tel");phone.maxLength=30;
  const submit=document.createElement("button");submit.textContent="Check request status";
  f.append(label("Reference number",ref),label("Phone number",phone),submit);c.appendChild(f);
  f.addEventListener("submit",async e=>{e.preventDefault();submit.disabled=true;status(c,"Checking the official request record…");
   try{const response=await fetch("/api/track",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ref:ref.value.trim(),phone:phone.value.trim()})});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Could not find that request.");
    c.textContent="Request status";const title=document.createElement("div");title.className="result-title";title.textContent=data.service+" · "+data.status;c.appendChild(title);
    const details=document.createElement("p");details.textContent=(data.note?"Team update: "+data.note+"\n":"")+"Submitted: "+new Date(data.created_at).toLocaleString()+"\nLast updated: "+new Date(data.updated_at).toLocaleString();c.appendChild(details);
    const link=document.createElement("a");link.textContent="Download request PDF";link.href="/api/applications/"+encodeURIComponent(data.ref)+"/receipt?phone="+encodeURIComponent(phone.value.trim());link.setAttribute("download","Soft-Innovations-"+data.ref+".pdf");c.appendChild(link);
   }catch(err){status(c,err.message);}finally{submit.disabled=false;}
  });
 };
 const showOrder=()=>{
  const c=card();c.textContent="Prepare a service request";
  const f=document.createElement("form");f.className="action-form";
  const name=input("name","Your full name");const email=input("email","you@example.com","email");const phone=input("phone","07XX XXX XXX","tel");
  const service=document.createElement("select");service.name="service";service.required=true;
  [["","Choose a service"],["Security","Security / CCTV / Fire safety"],["Solar Energy Solutions","Solar energy solutions"],["Technology & Technical Support","Technology / routers / devices / repairs"],["Software & Development","Software / website / app development"],["Media","Photography / videography"],["Branding","Branding / T-shirts / stickers / banners"],["Other","Other enquiry"]].forEach(([v,t])=>{const o=document.createElement("option");o.value=v;o.textContent=t;service.appendChild(o);});
  const details=document.createElement("textarea");details.name="details";details.maxLength=2000;details.required=true;details.placeholder="Describe what you need, quantities, location or specifications…";
  const submit=document.createElement("button");submit.textContent="Review request";
  f.append(label("Full name",name),label("Email address",email),label("Phone number",phone),label("Service",service),label("Request details",details),submit);c.appendChild(f);
  f.addEventListener("submit",e=>{e.preventDefault();const values=Object.fromEntries(new FormData(f));f.remove();c.textContent="Please review your request before submitting.";
   const summary=document.createElement("p");summary.textContent="Name: "+values.name+"\nEmail: "+values.email+"\nPhone: "+values.phone+"\nService: "+values.service+"\nDetails: "+values.details;c.appendChild(summary);
   const confirm=document.createElement("button");confirm.textContent="Confirm and submit request";const cancel=document.createElement("button");cancel.className="secondary";cancel.textContent="Edit request";
   const controls=document.createElement("div");controls.className="actions";controls.append(confirm,cancel);c.appendChild(controls);
   cancel.addEventListener("click",()=>{c.remove();showOrder();});
   confirm.addEventListener("click",async()=>{confirm.disabled=true;cancel.disabled=true;status(c,"Submitting your confirmed request…");
    try{const response=await fetch("/api/applications",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...values,confirmed:true})});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"The request could not be submitted.");
     c.textContent="Your request has been submitted successfully.";const ref=document.createElement("p");ref.className="result-title";ref.textContent="Tracking reference: "+data.ref;c.appendChild(ref);
     const info=document.createElement("p");info.textContent="Keep this reference. Our team will follow up to confirm scope, price and timing. This is a request acknowledgement, not a confirmed booking or proof of payment.";c.appendChild(info);
     const copy=document.createElement("button");copy.textContent="Copy reference";copy.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(data.ref);copy.textContent="Copied";}catch{copy.textContent=data.ref;}});c.appendChild(copy);
     const receipt=document.createElement("a");receipt.textContent="Download request PDF";receipt.href="/api/applications/"+encodeURIComponent(data.ref)+"/receipt?phone="+encodeURIComponent(values.phone);receipt.setAttribute("download","Soft-Innovations-"+data.ref+".pdf");receipt.style.display="block";receipt.style.marginTop="10px";c.appendChild(receipt);
    }catch(err){status(c,err.message);confirm.disabled=false;cancel.disabled=false;}
   });
  });
 };
 messages.addEventListener("click",e=>{const action=e.target.closest("[data-action]")?.dataset.action;if(action==="track")showTrack();if(action==="order")showOrder();});
 field.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();form.requestSubmit();}});
 form.addEventListener("submit",async e=>{
  e.preventDefault();const question=field.value.trim();if(!question||send.disabled)return;
  field.value="";add(question,"user");history.push({role:"user",text:question});send.disabled=true;typing.hidden=false;
  try{
   const response=await fetch("/api/assistant",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:history})});
   const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"The assistant is temporarily unavailable.");
   const answer=String(data.answer||"I could not prepare an answer.");add(answer,"model");history.push({role:"model",text:answer});if(history.length>10)history.splice(0,history.length-10);
  }catch(error){add(error.message||"Connection problem. Please try again.","model");history.pop();}
  finally{typing.hidden=true;send.disabled=false;field.focus();}
 });
})();