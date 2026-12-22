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
    try { return await send(...args); }
    finally {
      await shown;
      if (--pending === 0) { clearTimeout(slow); busy.close(); }
    }
  };
})();
