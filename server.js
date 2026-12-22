const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const mysql = require("mysql2/promise");
const rateLimit = require("express-rate-limit");
const { OAuth2Client } = require("google-auth-library");
const env = process.env;

for (const k of ["DB_HOST","DB_USER","DB_PASSWORD","DB_NAME","ADMIN_PASSWORD","JWT_SECRET","FRONTEND_ORIGIN"])
  if (!env[k]) { console.error("Missing environment variable: " + k); process.exit(1); }

const db = mysql.createPool({
  host: env.DB_HOST, port: Number(env.DB_PORT || 3306), user: env.DB_USER,
  password: env.DB_PASSWORD, database: env.DB_NAME, connectionLimit: 5,
  ssl: env.DB_CA ? { ca: env.DB_CA.replace(/\\n/g, "\n") } : undefined
});
const STATUSES = ["Received","In progress","Completed","Cancelled"];
const google = new OAuth2Client();
const app = express();
app.set("trust proxy", 1);
app.use(cors({ origin: env.FRONTEND_ORIGIN.split(",") }));
app.use(express.json({ limit: "20kb" }));

const limit = max => rateLimit({ windowMs: 15 * 60 * 1000, limit: max });
const wrap = fn => (req, res, next) => fn(req, res).catch(next);
const clean = (v, n) => String(v ?? "").trim().slice(0, n);
const digits = v => String(v ?? "").replace(/\D/g, "").slice(-9);

const log = text => db.execute("INSERT INTO activity (text) VALUES (?)", [text]).catch(e => console.error(e.message));
const online = new Map();
const present = () => {
  for (const [k, v] of online) if (Date.now() - v.seen > 70000) online.delete(k);
  return [...online.values()];
};
app.post("/api/beat", wrap(async (req, res) => {
  const id = clean(req.body?.id, 40), page = req.body?.page === "track" ? "track" : "home";
  present();
  if (id && (online.has(id) || online.size < 500)) online.set(id, { page, seen: Date.now() });
  if (req.body?.view === true)
    await db.execute("INSERT INTO hits (day,page,n) VALUES (CURDATE(),?,1) ON DUPLICATE KEY UPDATE n=n+1", [page]);
  res.json({});
}));

app.post("/api/applications", limit(10), wrap(async (req, res) => {
  const b = req.body || {};
  const name = clean(b.name, 100), phone = clean(b.phone, 30), service = clean(b.service, 100);
  let email = clean(b.email, 150), verified = 0;
  if (!name || !service || digits(phone).length < 9 || !/^\S+@\S+\.\S+$/.test(email))
    return res.status(400).json({ error: "Check your name, email, phone and service." });
  if (b.credential && env.GOOGLE_CLIENT_ID) {
    try {
      const t = await google.verifyIdToken({ idToken: b.credential, audience: env.GOOGLE_CLIENT_ID });
      if (t.getPayload().email_verified) { email = t.getPayload().email; verified = 1; }
    } catch { return res.status(401).json({ error: "Google sign-in expired. Sign in again." }); }
  }
  const ref = "SI-" + crypto.randomBytes(5).toString("hex").toUpperCase();
  await db.execute(
    "INSERT INTO requests (ref,name,email,phone,service,details,verified) VALUES (?,?,?,?,?,?,?)",
    [ref, name, email, phone, service, clean(b.details, 2000), verified]);
  log("New request " + ref + " for " + service);
  res.status(201).json({ ref });
}));

app.post("/api/track", limit(30), wrap(async (req, res) => {
  const [rows] = await db.execute(
    "SELECT ref,phone,service,status,note,created_at,updated_at FROM requests WHERE ref=?",
    [clean(req.body?.ref, 20).toUpperCase()]);
  const row = rows[0];
  if (!row || digits(row.phone) !== digits(req.body?.phone))
    return res.status(404).json({ error: "No request matches that reference and phone number." });
  delete row.phone;
  res.json(row);
}));

const sha = v => crypto.createHash("sha256").update(String(v ?? "")).digest();
app.post("/api/admin/login", limit(8), (req, res) => {
  if (!crypto.timingSafeEqual(sha(req.body?.password), sha(env.ADMIN_PASSWORD)))
    return res.status(401).json({ error: "Wrong password." });
  log("Staff signed in");
  res.json({ token: jwt.sign({ role: "staff" }, env.JWT_SECRET, { expiresIn: "8h" }) });
});

function staff(req, res, next) {
  try {
    jwt.verify((req.headers.authorization || "").slice(7), env.JWT_SECRET, { algorithms: ["HS256"] });
    next();
  } catch { res.status(401).json({ error: "Please sign in again." }); }
}
app.get("/api/admin/requests", staff, wrap(async (req, res) => {
  const [rows] = await db.query("SELECT * FROM requests ORDER BY id DESC LIMIT 500");
  res.json(rows);
}));
app.patch("/api/admin/requests/:id", staff, wrap(async (req, res) => {
  const { status, note } = req.body || {};
  if (!STATUSES.includes(status)) return res.status(400).json({ error: "Invalid status." });
  const [r] = await db.execute("UPDATE requests SET status=?, note=? WHERE id=?",
    [status, clean(note, 500), Number(req.params.id) || 0]);
  if (r.affectedRows) log("Request #" + Number(req.params.id) + " set to " + status);
  res.status(r.affectedRows ? 200 : 404).json({ ok: !!r.affectedRows });
}));

app.get("/api/admin/stats", staff, wrap(async (req, res) => {
  const [traffic] = await db.query("SELECT DATE_FORMAT(day,'%Y-%m-%d') d, SUM(n) n FROM hits WHERE day > CURDATE() - INTERVAL 14 DAY GROUP BY day");
  const [activity] = await db.query("SELECT text,created_at FROM activity ORDER BY id DESC LIMIT 50");
  res.json({ traffic, activity, online: present() });
}));
app.delete("/api/admin/requests/:id", staff, wrap(async (req, res) => {
  const id = Number(req.params.id) || 0;
  const [r] = await db.execute("DELETE FROM requests WHERE id=?", [id]);
  if (r.affectedRows) log("Request #" + id + " deleted");
  res.json({ deleted: r.affectedRows });
}));
app.delete("/api/admin/users", staff, wrap(async (req, res) => {
  const [r] = await db.execute("DELETE FROM requests WHERE email=?", [clean(req.body?.email, 150)]);
  if (r.affectedRows) log("A customer and " + r.affectedRows + " request(s) deleted");
  res.json({ deleted: r.affectedRows });
}));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: "Something went wrong. Try again." });
});

Promise.all([
  db.query("CREATE TABLE IF NOT EXISTS hits (day DATE, page VARCHAR(20), n INT NOT NULL, PRIMARY KEY (day,page))"),
  db.query("CREATE TABLE IF NOT EXISTS activity (id INT AUTO_INCREMENT PRIMARY KEY, text VARCHAR(200) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)"),
  db.query(`CREATE TABLE IF NOT EXISTS requests (
  id INT AUTO_INCREMENT PRIMARY KEY, ref VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL, email VARCHAR(150) NOT NULL, phone VARCHAR(30) NOT NULL,
  service VARCHAR(100) NOT NULL, details TEXT, verified TINYINT NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'Received', note VARCHAR(500) NOT NULL DEFAULT '',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`)])
  .then(() => app.listen(env.PORT || 3000, () => console.log("API running")))
  .catch(e => { console.error("Database error:", e.message); process.exit(1); });
