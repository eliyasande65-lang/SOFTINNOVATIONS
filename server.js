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
  password: env.DB_PASSWORD, database: env.DB_NAME,
  connectionLimit: 2, waitForConnections: true, queueLimit: 20, connectTimeout: 10000,
  enableKeepAlive: true, keepAliveInitialDelay: 10000,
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


// Create a compact, multi-page PDF using only Node built-ins.
// The document carries a server-generated HMAC seal so its request data can be checked against the database.
function pdfSafe(value) {
  return String(value ?? "").normalize("NFKD").replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}
function wrapPdfLine(value, width = 92) {
  const words = String(value ?? "").split(/\s+/);
  const lines = []; let line = "";
  for (const word of words) {
    if ((line + " " + word).trim().length > width && line) { lines.push(line); line = word; }
    else line = (line + " " + word).trim();
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}
function decodeLogoPng(png) {
  const zlib = require("zlib");
  if (png.toString("hex", 0, 8) !== "89504e470d0a1a0a") throw new Error("Invalid logo PNG");
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idats = [];
  for (let p = 8; p < png.length;) {
    const len = png.readUInt32BE(p), type = png.toString("ascii", p + 4, p + 8);
    const data = png.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === "IDAT") idats.push(data);
    p += 12 + len;
    if (type === "IEND") break;
  }
  if (!width || !height || bitDepth !== 8 || ![2, 6].includes(colorType) || interlace !== 0)
    throw new Error("Logo PNG must be 8-bit RGB or RGBA, non-interlaced.");
  const channels = colorType === 6 ? 4 : 3, stride = width * channels;
  const raw = zlib.inflateSync(Buffer.concat(idats));
  const pixels = Buffer.alloc(height * stride);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[pos++], row = y * stride;
    for (let x = 0; x < stride; x++) {
      const value = raw[pos++], left = x >= channels ? pixels[row + x - channels] : 0;
      const up = y ? pixels[row - stride + x] : 0;
      const upperLeft = y && x >= channels ? pixels[row - stride + x - channels] : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = up;
      else if (filter === 3) predictor = Math.floor((left + up) / 2);
      else if (filter === 4) {
        const q = left + up - upperLeft, a = Math.abs(q-left), b = Math.abs(q-up), c = Math.abs(q-upperLeft);
        predictor = a <= b && a <= c ? left : b <= c ? up : upperLeft;
      } else if (filter !== 0) throw new Error("Unsupported PNG filter");
      pixels[row + x] = (value + predictor) & 255;
    }
  }
  const rgb = Buffer.alloc(width * height * 3);
  const alpha = colorType === 6 ? Buffer.alloc(width * height) : null;
  for (let i = 0, j = 0; i < width * height; i++, j += channels) {
    rgb[i*3] = pixels[j]; rgb[i*3+1] = pixels[j+1]; rgb[i*3+2] = pixels[j+2];
    if (alpha) alpha[i] = pixels[j+3];
  }
  return { width, height, rgb: zlib.deflateSync(rgb), alpha: alpha && zlib.deflateSync(alpha) };
}
let logoPromise;
async function getReceiptLogo() {
  if (!logoPromise) logoPromise = fetch("https://raw.githubusercontent.com/eliyasande65-lang/SOFTINNOVATIONS/main/public/assets/logo.png")
    .then(r => { if (!r.ok) throw new Error("Could not load official company logo"); return r.arrayBuffer(); })
    .then(b => decodeLogoPng(Buffer.from(b)))
    .catch(e => { logoPromise = null; throw e; });
  return logoPromise;
}
async function buildReceiptPdf(row, signature) {
  const logo = await getReceiptLogo();
  const issued = new Date(row.created_at).toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" });
  const fields = [
    ["REQUEST REFERENCE", row.ref], ["REQUEST STATUS", row.status], ["CUSTOMER", row.name],
    ["EMAIL", row.email], ["PHONE", row.phone], ["SERVICE REQUESTED", row.service],
    ["SUBMITTED", issued], ["REQUEST DETAILS", row.details || "No additional details supplied."],
    ["STAFF NOTE", row.note || "No staff note has been added yet."]
  ];
  const lines = [
    "SECURITY  |  ENERGY  |  TECHNOLOGY  |  SOFTWARE  |  MEDIA", "",
    "This document confirms that the service enquiry below was received by Soft Innovations Enterprise.",
    "It is a request acknowledgement, not an invoice, payment receipt or confirmation that work has begun.",
    "", "REQUEST INFORMATION",
    ...fields.flatMap(([label, value]) => [label + ": " + value, ""]),
    "PAYMENT INFORMATION", "M-PESA PAYBILL: 522533", "ACCOUNT NUMBER: 7899301",
    "Use the reference above when contacting us about this request. Confirm any quoted amount",
    "with Soft Innovations Enterprise before making payment. This document does not prove payment.",
    "", "DOCUMENT AUTHENTICITY", "Server seal (HMAC-SHA256):", signature,
    "This seal is generated from the request record held by Soft Innovations Enterprise.",
    "Changes to the request details will cause the seal verification to fail.", "",
    "Thank you for contacting Soft Innovations Enterprise.",
    "Keep this document and your request reference for follow-up.",
    "Email: softinnovations@outlook.com  |  Phone: 0100992580",
    "© " + new Date().getFullYear() + " Soft Innovations Enterprise. All rights reserved."
  ].flatMap(line => wrapPdfLine(line, 92));
  const chunks = [];
  while (lines.length) chunks.push(lines.splice(0, 41));
  const objects = [];
  const add = value => { objects.push(value); return objects.length; };
  const catalogId = add(""), pagesId = add("");
  const fontId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const gsId = add("<< /Type /ExtGState /ca 0.085 /CA 0.085 >>");
  let maskId = null;
  if (logo.alpha) {
    const maskData = logo.alpha.toString("binary");
    maskId = add("<< /Type /XObject /Subtype /Image /Width " + logo.width + " /Height " + logo.height +
      " /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length " + logo.alpha.length +
      " >>\nstream\n" + maskData + "\nendstream");
  }
  const logoData = logo.rgb.toString("binary");
  const logoId = add("<< /Type /XObject /Subtype /Image /Width " + logo.width + " /Height " + logo.height +
    " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length " + logo.rgb.length +
    (maskId ? " /SMask " + maskId + " 0 R" : "") + " >>\nstream\n" + logoData + "\nendstream");
  const pageIds = [];
  const logoW = 112, logoH = logoW * logo.height / logo.width;
  for (const pageLines of chunks) {
    const stream = [];
    stream.push("q /GS1 gs " + (logoW*2.25) + " 0 0 " + (logoH*2.25) + " " + (297.5-logoW*1.125) + " " + (421-logoH*1.125) + " cm /Logo Do Q");
    stream.push("q " + logoW + " 0 0 " + logoH + " " + ((595-logoW)/2) + " 770 cm /Logo Do Q");
    stream.push("0.02 0.20 0.22 rg 50 760 495 2 re f");
    stream.push("BT /F1 10 Tf 0.25 0.30 0.32 rg 50 742 Td (" + pdfSafe("SERVICE REQUEST RECEIPT") + ") Tj ET");
    let y = 720;
    for (const line of pageLines) {
      const isSection = ["REQUEST INFORMATION", "PAYMENT INFORMATION", "DOCUMENT AUTHENTICITY"].includes(line);
      if (isSection) {
        stream.push("0.02 0.45 0.49 rg 50 " + (y - 3) + " 495 18 re f");
        stream.push("BT /F1 10 Tf 1 1 1 rg 58 " + y + " Td (" + pdfSafe(line) + ") Tj ET");
      } else stream.push("BT /F1 9 Tf 0.12 0.16 0.18 rg 55 " + y + " Td (" + pdfSafe(line) + ") Tj ET");
      y -= 14;
    }
    stream.push("0.4 0.45 0.46 rg 50 38 495 0.7 re f");
    stream.push("BT /F1 8 Tf 0.35 0.39 0.4 rg 50 24 Td (SOFT INNOVATIONS ENTERPRISE  |  OFFICIAL REQUEST ACKNOWLEDGEMENT) Tj ET");
    const streamText = stream.join("\n");
    const contentId = add("<< /Length " + Buffer.byteLength(streamText, "ascii") + " >>\nstream\n" + streamText + "\nendstream");
    const pageId = add("<< /Type /Page /Parent " + pagesId + " 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 " + fontId +
      " 0 R >> /XObject << /Logo " + logoId + " 0 R >> /ExtGState << /GS1 " + gsId + " 0 R >> >> /Contents " + contentId + " 0 R >>");
    pageIds.push(pageId);
  }
  objects[catalogId - 1] = "<< /Type /Catalog /Pages " + pagesId + " 0 R >>";
  objects[pagesId - 1] = "<< /Type /Pages /Kids [" + pageIds.map(id => id + " 0 R").join(" ") + "] /Count " + pageIds.length + " >>";
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, "binary"));
    pdf += (index + 1) + " 0 obj\n" + object + "\nendobj\n";
  });
  const xref = Buffer.byteLength(pdf, "binary");
  pdf += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) pdf += String(offset).padStart(10, "0") + " 00000 n \n";
  pdf += "trailer\n<< /Size " + (objects.length + 1) + " /Root " + catalogId + " 0 R >>\nstartxref\n" + xref + "\n%%EOF";
  return Buffer.from(pdf, "binary");
}
function receiptSeal(row) {
  const canonical = [row.ref, row.name, row.email, row.phone, row.service, row.details || "",
    row.status, row.note || "", new Date(row.created_at).toISOString()].join("|");
  return crypto.createHmac("sha256", env.JWT_SECRET).update(canonical).digest("hex");
}
app.get("/api/applications/:ref/receipt", limit(20), wrap(async (req, res) => {
  const [rows] = await db.execute("SELECT ref,name,email,phone,service,details,status,note,created_at FROM requests WHERE ref=?", [clean(req.params.ref, 20).toUpperCase()]);
  const row = rows[0];
  if (!row || digits(row.phone) !== digits(req.query.phone))
    return res.status(404).json({ error: "Receipt not found. Check the reference and phone number." });
  const seal = receiptSeal(row);
  const pdf = await buildReceiptPdf(row, seal);
  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": 'attachment; filename="Soft-Innovations-' + row.ref + '.pdf"',
    "Content-Length": pdf.length,
    "Cache-Control": "no-store, private",
    "X-Content-Type-Options": "nosniff"
  });
  res.send(pdf);
}));
app.get("/api/verify-receipt/:ref", limit(30), wrap(async (req, res) => {
  const [rows] = await db.execute("SELECT ref,name,email,phone,service,details,status,note,created_at FROM requests WHERE ref=?", [clean(req.params.ref, 20).toUpperCase()]);
  const row = rows[0];
  const supplied = String(req.query.seal || "");
  if (!row || !/^[a-f0-9]{64}$/i.test(supplied))
    return res.status(404).json({ valid: false, error: "No matching receipt record." });
  const expected = receiptSeal(row);
  const valid = crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(supplied, "hex"));
  res.json({ valid, reference: row.ref, message: valid ? "The receipt seal matches the current server record." : "The seal does not match the current server record." });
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

// Start the HTTP server independently of database availability. This keeps the
// service online while Clever Cloud frees a connection or recovers.
const server = app.listen(Number(env.PORT) || 3000, "0.0.0.0", () => {
  console.log("API listening on port " + (Number(env.PORT) || 3000));
});

// Initialize tables one at a time to avoid opening several MySQL connections at once.
// If the database is temporarily at its connection limit, retry without terminating
// the web server. Requests requiring MySQL will work once the database is available.
async function initializeDatabase() {
  const statements = [
    "CREATE TABLE IF NOT EXISTS hits (day DATE, page VARCHAR(20), n INT NOT NULL, PRIMARY KEY (day,page))",
    "CREATE TABLE IF NOT EXISTS activity (id INT AUTO_INCREMENT PRIMARY KEY, text VARCHAR(200) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
    `CREATE TABLE IF NOT EXISTS requests (
      id INT AUTO_INCREMENT PRIMARY KEY, ref VARCHAR(20) NOT NULL UNIQUE,
      name VARCHAR(100) NOT NULL, email VARCHAR(150) NOT NULL, phone VARCHAR(30) NOT NULL,
      service VARCHAR(100) NOT NULL, details TEXT, verified TINYINT NOT NULL DEFAULT 0,
      status VARCHAR(20) NOT NULL DEFAULT 'Received', note VARCHAR(500) NOT NULL DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`
  ];
  while (true) {
    try {
      for (const statement of statements) await db.query(statement);
      console.log("Database initialized successfully");
      return;
    } catch (e) {
      console.error("Database initialization failed; retrying in 15 seconds:", e.message);
      await new Promise(resolve => setTimeout(resolve, 15000));
    }
  }
}
initializeDatabase();

process.on("SIGTERM", () => {
  console.log("SIGTERM received; closing server and database pool");
  server.close(() => db.end().finally(() => process.exit(0)));
});
