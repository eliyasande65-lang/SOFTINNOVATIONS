(() => {
  const style = document.createElement("style");
  style.textContent = `
  .logo-top{display:block;width:110px;height:72px;object-fit:contain;margin:0 auto 8px;justify-self:center;animation:drop .5s}
  #busy{margin:auto;border:0;background:transparent;color:#fff;text-align:center;font-weight:700;overflow:hidden;padding:20px;outline:0}
  #busy::backdrop{background:#001416aa;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
  .spin{width:96px;height:96px;margin:0 auto 18px;border-radius:50%;border:7px solid #b5ffff33;border-top-color:#b5ffff;animation:spin .9s linear infinite}
  .dots i{display:inline-block;width:10px;height:10px;margin:10px 4px;border-radius:50%;background:#b5ffff;animation:hop .9s infinite}
  .dots i:nth-child(2){animation-delay:.15s}.dots i:nth-child(3){animation-delay:.3s}
  @keyframes spin{to{transform:rotate(360deg)}}
  @keyframes hop{50%{transform:translateY(-10px)}}
  @keyframes drop{from{opacity:0;transform:translateY(-14px)}}`;
  document.head.appendChild(style);

  // Logo at the top of every popup, and every form that is not inside a popup
  document.querySelectorAll("dialog, form").forEach(box => {
    if (box.tagName === "FORM" && box.closest("dialog")) return;
    const img = new Image();
    img.src = "assets/logo.png"; img.alt = "Soft Innovations"; img.className = "logo-top";
    img.onerror = () => img.remove();
    box.prepend(img);
  });

  // Blurred loading screen while any request to the server is running
  const busy = document.createElement("dialog");
  busy.id = "busy";
  busy.innerHTML = '<div class="spin"></div><div role="status"></div><div class="dots"><i></i><i></i><i></i></div>';
  busy.addEventListener("cancel", e => e.preventDefault());
  document.body.appendChild(busy);

  const send = window.api;
  let pending = 0, slow;
  window.api = async (...args) => {
    if (pending++ === 0) {
      const text = busy.querySelector("[role=status]");
      text.textContent = "Please wait";
      busy.showModal();
      slow = setTimeout(() => text.textContent = "Still working, the server is taking longer than usual", 8000);
    }
    const shown = new Promise(done => setTimeout(done, 700));
    let result;
    try { result = await send(...args); }
    finally {
      await shown;
      if (--pending === 0) { clearTimeout(slow); busy.close(); }
    }
    if (args[0] === "/api/applications") receipt(result.ref, args[1].email, args[1].phone);
    return result;
  };

  // Reveal page sections and cards as they enter the viewport
  const revealTargets = document.querySelectorAll("main > section, main .feature-card, main .split-panel, footer");
  if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -35px 0px" });
    revealTargets.forEach((element, index) => {
      element.classList.add("scroll-reveal");
      element.style.transitionDelay = (index % 4) * 70 + "ms";
      revealObserver.observe(element);
    });
  } else {
    revealTargets.forEach(element => element.classList.add("is-visible"));
  }

  // Reference card shown after a request is sent
  const extra = document.createElement("style");
  extra.textContent = `#receipt{margin:auto;width:min(440px,94%);padding:28px 20px;border:2px solid var(--cyan);border-radius:20px;background:var(--bg);color:var(--ink);text-align:center;animation:drop .4s}
  #receipt::backdrop{background:#001416cc;backdrop-filter:blur(6px)}
  .tick{width:68px;height:68px;margin:0 auto 10px;border-radius:50%;background:#0a8f6a;display:grid;place-items:center}
  .tick svg{width:36px;fill:none;stroke:#fff;stroke-width:3}
  .code{width:100%;margin:14px 0;padding:16px;border:2px dashed var(--cyan);border-radius:12px;background:var(--card);color:var(--cyan);font:800 1.5rem monospace;cursor:pointer;user-select:all}`;
  document.head.appendChild(extra);
  function receipt(ref, email, phone) {
    const d = document.createElement("dialog");
    d.id = "receipt";
    d.innerHTML = '<div class="tick"><svg viewBox="0 0 24 24"><path d="M4 12l5 5L20 6"/></svg></div><h2>Request sent</h2><p>Your tracking number. Tap it to copy.</p><button type="button" class="code"></button><p role="status"></p><a class="btn" id="download-receipt">Download request PDF</a><a class="btn" id="email-receipt">Resend to my email</a><a class="btn secondary" href="track.html">Track request</a><button type="button" class="btn secondary">Close</button>';
    const code = d.querySelector(".code");
    code.textContent = ref;
    const download = d.querySelector("#download-receipt");
    download.href = API_URL + "/api/applications/" + encodeURIComponent(ref) + "/receipt?phone=" + encodeURIComponent(phone || "");
    download.setAttribute("download", "Soft-Innovations-" + ref + ".pdf");
    code.onclick = async () => {
      let ok = true;
      try { await navigator.clipboard.writeText(ref); } catch { ok = false; }
      d.querySelector("[role=status]").textContent = ok ? "Copied" : "Select the number and copy it";
    };
    d.querySelector("#email-receipt").href = "mailto:" + encodeURIComponent(email) + "?subject=" + encodeURIComponent("Soft Innovations tracking number " + ref) + "&body=" + encodeURIComponent("Tracking number: " + ref + "\nTrack it at " + new URL("track.html", location.href));
    d.querySelector("button.btn").onclick = () => d.close();
    d.onclose = () => d.remove();
    document.body.appendChild(d);
    d.showModal();
  }

  // Anonymous visit counter and "online now" signal (not sent from the staff panel)
  if (!location.pathname.includes("admin")) {
    let id = Math.random().toString(36).slice(2);
    try { id = sessionStorage.vid || (sessionStorage.vid = id); } catch {}
    const page = location.pathname.includes("track") ? "track" : "home";
    const beat = view => fetch(API_URL + "/api/beat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, page, view }) }).catch(() => {});
    beat(true);
    setInterval(() => document.hidden || beat(false), 30000);
  }
})();
