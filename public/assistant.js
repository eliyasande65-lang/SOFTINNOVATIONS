(() => {
 if (/\/admin\.html$/i.test(location.pathname) || document.getElementById("softinnov-assistant-host")) return;
 const host=document.createElement("div");host.id="softinnov-assistant-host";
 host.style.cssText="position:fixed;right:22px;bottom:22px;z-index:99999;font-family:inherit";
 const root=host.attachShadow({mode:"open"});
 root.innerHTML='<style>'+
 '*{box-sizing:border-box}.launch{width:62px;height:62px;border:0;border-radius:50%;background:linear-gradient(145deg,#007b80,#004b50);color:#fff;box-shadow:0 8px 28px #001f2480;cursor:pointer;font-size:27px}'+
 '.panel{position:absolute;right:0;bottom:76px;width:min(370px,calc(100vw - 28px));height:min(540px,calc(100dvh - 125px));background:#f8ffff;color:#102526;border:1px solid #b8d8d8;border-radius:18px;box-shadow:0 18px 60px #001d2090;display:none;overflow:hidden}'+
 '.panel.open{display:flex;flex-direction:column}.head{display:flex;align-items:center;gap:11px;padding:14px;background:linear-gradient(120deg,#003b40,#00747a);color:white}.mark{width:38px;height:38px;border-radius:12px;background:#ffffff20;display:grid;place-items:center;font-weight:900}.head b{display:block}.head small{color:#c7eeee;font-size:11px}.close{margin-left:auto;border:0;background:transparent;color:white;font-size:25px;cursor:pointer}'+
 '.messages{flex:1;overflow:auto;padding:15px;display:flex;flex-direction:column;gap:10px;background:#f4fafa}.bubble{max-width:88%;padding:10px 12px;border-radius:13px;font-size:13px;line-height:1.5;text-align:justify;text-justify:inter-word;white-space:pre-wrap;overflow-wrap:anywhere}.bot{align-self:flex-start;background:white;border:1px solid #d8e8e8}.user{align-self:flex-end;background:#00656b;color:white}.typing{padding:0 15px 8px;background:#f4fafa;color:#547071;font-size:12px}.compose{display:flex;gap:8px;padding:11px;border-top:1px solid #d7e7e7;background:white}.compose textarea{flex:1;resize:none;min-width:0;max-height:90px;border:1px solid #c5dddd;border-radius:10px;padding:10px;font:13px Arial}.send{border:0;border-radius:10px;padding:0 15px;background:#00656b;color:white;font-weight:700;cursor:pointer}.send:disabled{opacity:.55}.hint{padding:0 13px 9px;background:white;color:#718787;font-size:10px}'+
 '@media(max-width:480px){.panel{position:fixed;right:10px;bottom:80px;width:calc(100vw - 20px);height:min(620px,calc(100dvh - 108px))}}'+
 '</style>'+
 '<button class="launch" type="button" aria-label="Open SoftInnov Assistant" aria-expanded="false" title="Chat with SoftInnov Assistant">✦</button>'+
 '<section class="panel" role="dialog" aria-label="SoftInnov Assistant"><header class="head"><div class="mark">SI</div><div><b>SoftInnov Assistant</b><small>Company information · Online</small></div><button class="close" type="button" aria-label="Close">×</button></header>'+
 '<div class="messages" aria-live="polite"><div class="bubble bot">Hello! I’m SoftInnov Assistant. Ask me about our services, prices, technology solutions or how to submit a request.</div></div><div class="typing" hidden>Preparing an answer…</div>'+
 '<form class="compose"><textarea rows="1" maxlength="2500" aria-label="Your question" placeholder="Ask about our services…"></textarea><button class="send" type="submit">Send</button></form><div class="hint">AI answers may need confirmation. Never share passwords or payment PINs.</div></section>';
 document.body.appendChild(host);
 const $=s=>root.querySelector(s),panel=$(".panel"),launcher=$(".launch"),messages=$(".messages"),field=$("textarea"),form=$("form"),send=$(".send"),typing=$(".typing"),history=[];
 const add=(value,role)=>{const el=document.createElement("div");el.className="bubble "+(role==="user"?"user":"bot");el.textContent=value;messages.appendChild(el);messages.scrollTop=messages.scrollHeight;};
 const shut=()=>{panel.classList.remove("open");launcher.setAttribute("aria-expanded","false");};
 launcher.addEventListener("click",()=>{panel.classList.toggle("open");launcher.setAttribute("aria-expanded",String(panel.classList.contains("open")));if(panel.classList.contains("open"))field.focus();});
 $(".close").addEventListener("click",shut);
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