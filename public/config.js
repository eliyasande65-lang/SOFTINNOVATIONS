const API_URL = "http://localhost:8787"; // change to your Render URL
const GOOGLE_CLIENT_ID = "1024335232460-spgvecue31lhnntl25lfvvvjcqa5scdv.apps.googleusercontent.com";
async function api(path, body, method, token) {
  const res = await fetch(API_URL + path, {
    method: method || (body ? "POST" : "GET"),
    headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
    body: body && JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || "Request failed."), { status: res.status });
  return data;
}
try { document.documentElement.dataset.theme = localStorage.theme || ""; } catch {}
function toggleTheme() {
  const d = document.documentElement;
  d.dataset.theme = d.dataset.theme === "dark" ? "" : "dark";
  try { localStorage.theme = d.dataset.theme; } catch {}
}
