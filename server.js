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
  const issued = new Date(row.created_at).toLocaleString("en-KE", {
    timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short"
  });
  const phone = String(row.phone || "").replace(/\D/g, "");
  const displayPhone = phone.startsWith("254") ? "+" + phone :
    phone.startsWith("0") ? "+254" + phone.slice(1) : "+254" + phone;

  const objects = [];
  const add = value => { objects.push(value); return objects.length; };
  const catalogId = add(""), pagesId = add("");
  const fontId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const boldId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  const gsId = add("<< /Type /ExtGState /ca 0.065 /CA 0.065 >>");
  let maskId = null;
  if (logo.alpha) maskId = add("<< /Type /XObject /Subtype /Image /Width " + logo.width +
    " /Height " + logo.height + " /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length " +
    logo.alpha.length + " >>\nstream\n" + logo.alpha.toString("binary") + "\nendstream");
  const logoId = add("<< /Type /XObject /Subtype /Image /Width " + logo.width + " /Height " + logo.height +
    " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length " + logo.rgb.length +
    (maskId ? " /SMask " + maskId + " 0 R" : "") + " >>\nstream\n" + logo.rgb.toString("binary") + "\nendstream");

  const pages = [];
  let ops = [], y = 0, pageNo = 0;
  const ink = "0.10 0.15 0.16", muted = "0.30 0.39 0.40";
  const text = (value, x, baseline, size = 9, bold = false, color = ink) => {
    ops.push("BT /" + (bold ? "F2" : "F1") + " " + size + " Tf " + color + " rg " +
      x + " " + baseline + " Td (" + pdfSafe(value) + ") Tj ET");
  };
  const rect = (x, top, w, h, color) => {
    ops.push(color + " rg " + x + " " + (top-h) + " " + w + " " + h + " re f");
  };
  const outline = (x, top, w, h, color = "0.68 0.77 0.77", width = 0.8) => {
    ops.push(color + " RG " + width + " w " + x + " " + (top-h) + " " + w + " " + h + " re S");
  };
  const wrap = (value, maxChars) => {
    const words = String(value ?? "").replace(/\s+/g, " ").trim().split(" ");
    const lines = []; let line = "";
    for (const word of words) {
      if (line && (line + " " + word).length > maxChars) { lines.push(line); line = word; }
      else line = (line ? line + " " : "") + word;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  };
  const beginPage = () => {
    pageNo++;
    ops = [];
    rect(0, 842, 595, 96, "0.025 0.09 0.11");
    ops.push("q /GS1 gs 230 0 0 " + (230*logo.height/logo.width) + " 182 " +
      (325-(230*logo.height/logo.width)/2) + " cm /Logo Do Q");
    ops.push("q 72 0 0 " + (72*logo.height/logo.width) + " 48 760 cm /Logo Do Q");
    text("SOFT INNOVATIONS ENTERPRISE", 132, 790, 16, true, "1 1 1");
    text("SECURITY  |  ENERGY  |  TECHNOLOGY  |  SOFTWARE  |  MEDIA", 133, 772, 7.2, true, "0.76 0.89 0.89");
    text("SERVICE REQUEST ACKNOWLEDGEMENT", 48, 719, 14, true, "0.02 0.24 0.26");
    text("Official record of your submitted service enquiry", 48, 703, 8.5, false, muted);
    rect(48, 690, 499, 2, "0.02 0.48 0.50");
    y = 674;
  };
  const finishPage = () => {
    rect(48, 48, 499, 0.8, "0.72 0.78 0.78");
    text("SOFT INNOVATIONS ENTERPRISE  |  softinnovations@outlook.com", 48, 32, 7, false, muted);
    text("+254100992580", 457, 32, 7, true, "0.02 0.35 0.37");
    text("PAGE " + pageNo, 520, 18, 6.5, false, muted);
    const streamText = ops.join("\n");
    const contentId = add("<< /Length " + Buffer.byteLength(streamText, "ascii") + " >>\nstream\n" + streamText + "\nendstream");
    const pageId = add("<< /Type /Page /Parent " + pagesId + " 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 " +
      fontId + " 0 R /F2 " + boldId + " 0 R >> /XObject << /Logo " + logoId +
      " 0 R >> /ExtGState << /GS1 " + gsId + " 0 R >> >> /Contents " + contentId + " 0 R >>");
    pages.push(pageId);
  };
  const ensure = height => {
    if (y - height < 68) {
      finishPage();
      beginPage();
      text("REQUEST DETAILS (CONTINUED)", 48, 674, 9, true, "0.02 0.37 0.40");
      y = 653;
    }
  };
  const section = title => {
    ensure(28);
    rect(48, y, 499, 19, "0.02 0.34 0.37");
    text(title, 58, y-13, 8, true, "1 1 1");
    y -= 25;
  };
  const card = (x, top, w, label, value, chars, fontSize = 8.8) => {
    const lines = wrap(value, chars);
    const lineHeight = 10.5;
    const h = Math.max(38, 23 + lines.length * lineHeight);
    rect(x, top, w, h, "0.985 0.992 0.99");
    outline(x, top, w, h);
    rect(x, top, 3, h, "0.02 0.48 0.50");
    text(label.toUpperCase(), x+10, top-12, 6.4, true, "0.18 0.40 0.41");
    lines.forEach((line, i) => text(line, x+10, top-25-i*lineHeight, fontSize, false, ink));
    return h;
  };
  const pair = (left, right) => {
    const gap = 9, w = (499-gap)/2;
    const leftLines = wrap(left[1], 35), rightLines = wrap(right[1], 35);
    const h = Math.max(38, 23 + Math.max(leftLines.length, rightLines.length)*10.5);
    ensure(h+6);
    card(48, y, w, left[0], left[1], 35);
    card(48+w+gap, y, w, right[0], right[1], 35);
    y -= h+7;
  };
  const full = (label, value, chars = 82) => {
    const lines = wrap(value, chars);
    const h = Math.max(39, 23 + lines.length*10.5);
    ensure(h+6);
    card(48, y, 499, label, value, chars);
    y -= h+7;
  };

  beginPage();
  section("REQUEST OVERVIEW");
  pair(["REFERENCE", row.ref], ["CURRENT STATUS", row.status]);
  pair(["CUSTOMER NAME", row.name], ["PHONE NUMBER", displayPhone]);
  pair(["EMAIL ADDRESS", row.email], ["SERVICE REQUESTED", row.service]);
  full("DATE SUBMITTED", issued, 82);
  section("REQUEST DESCRIPTION");
  full("CUSTOMER DETAILS", row.details || "No additional details supplied.", 88);
  full("STAFF NOTE", row.note || "No staff note has been added yet.", 88);

  section("PAYMENT INSTRUCTIONS");
  ensure(62);
  const payTop = y, payH = 55, half = 245;
  rect(48, payTop, 499, payH, "0.96 0.98 0.975");
  outline(48, payTop, 499, payH, "0.55 0.70 0.69");
  text("M-PESA PAYBILL", 61, payTop-15, 6.5, true, muted);
  text("522533", 61, payTop-35, 13, true, "0.02 0.34 0.36");
  ops.push("0.65 0.74 0.74 RG 0.7 w 297 " + (payTop-payH+8) + " m 297 " + (payTop-8) + " l S");
  text("ACCOUNT NUMBER", 315, payTop-15, 6.5, true, muted);
  text("7899301", 315, payTop-35, 13, true, "0.02 0.34 0.36");
  y -= payH+10;
  text("Confirm any quoted amount with our team before payment. This acknowledgement is not proof of payment.", 52, y, 7.2, false, muted);
  y -= 18;

  section("AUTHENTICITY & VERIFICATION");
  const authText = "This record is protected by a server-generated HMAC-SHA256 seal. Verify the seal against the current company record; changes to protected request data invalidate it.";
  const authLines = wrap(authText, 104);
  const sealLines = wrap(signature, 65);
  const authH = 32 + authLines.length*9.5 + sealLines.length*9;
  ensure(authH+6);
  rect(48, y, 499, authH, "0.985 0.992 0.99");
  outline(48, y, 499, authH);
  authLines.forEach((line,i) => text(line, 59, y-13-i*9.5, 7.3, false, ink));
  const sealY = y-17-authLines.length*9.5;
  text("SERVER SEAL (SHA-256 HMAC)", 59, sealY, 6.1, true, "0.18 0.40 0.41");
  sealLines.forEach((line,i) => text(line, 59, sealY-11-i*9, 6.5, false, ink));
  y -= authH+12;

  if (y-39 < 65) { finishPage(); beginPage(); }
  rect(48, y, 499, 36, "0.02 0.22 0.24");
  text("THANK YOU FOR CHOOSING SOFT INNOVATIONS", 60, y-14, 8.5, true, "1 1 1");
  text("Keep this acknowledgement and your reference for future follow-up.", 60, y-27, 7, false, "1 1 1");
  finishPage();

  objects[catalogId-1] = "<< /Type /Catalog /Pages " + pagesId + " 0 R >>";
  objects[pagesId-1] = "<< /Type /Pages /Kids [" + pages.map(id => id + " 0 R").join(" ") + "] /Count " + pages.length + " >>";
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, "binary"));
    pdf += (index+1) + " 0 obj\n" + object + "\nendobj\n";
  });
  const xref = Buffer.byteLength(pdf, "binary");
  pdf += "xref\n0 " + (objects.length+1) + "\n0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) pdf += String(offset).padStart(10, "0") + " 00000 n \n";
  pdf += "trailer\n<< /Size " + (objects.length+1) + " /Root " + catalogId + " 0 R >>\nstartxref\n" + xref + "\n%%EOF";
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

// History reads existing rows only: no new tables, columns or writes.
app.post("/api/history", limit(30), wrap(async (req, res) => {
  let email;
  try {
    const t = await google.verifyIdToken({ idToken: String(req.body?.credential || ""), audience: env.GOOGLE_CLIENT_ID });
    if (t.getPayload().email_verified) email = t.getPayload().email;
  } catch {}
  if (!env.GOOGLE_CLIENT_ID || !email) return res.status(401).json({ error: "Sign in with Google again to see your history." });
  const [requests] = await db.execute(
    "SELECT ref,service,status,created_at FROM requests WHERE email=? ORDER BY created_at DESC LIMIT 50", [email]);
  res.json({ requests });
}));

const sha = v => crypto.createHash("sha256").update(String(v ?? "")).digest();

const assistantSystem = [
 "You are SoftInnov Assistant, the official customer information assistant for Soft Innovations Enterprise in Kenya.",
 "Answer clearly and concisely using only the company information below. Never invent stock, availability, warranties, exact quotations, delivery times or capabilities.",
 "Soft Innovations is located in Murumba market Busia County, Kenya.",
 "Do not identify, discuss, speculate about, or reveal the founder or private personal details of any individual. If asked about the founder or ownership, politely say you can help with company services and enquiries but cannot provide founder information.",
 "Customers can submit service requests through the website or the assistant\u0027s Place an order action. The assistant interface also provides Track a request, which checks the real request record using its reference and phone number. Direct customers to those actions for submission and tracking; never ask them to send phone numbers or reference details into the AI chat. A submitted request is not a confirmed booking, paid order or contract; the team follows up to confirm scope, price and timing. Listed prices may change and should be confirmed before payment.",
 "Soft Innovations Enterprise presents itself as a practical technology and creative-services business serving homes, businesses and institutions. Public tagline: Secure it. Power it. Connect it. Build it. The company highlights clear communication, useful technical solutions, and discussing requirements, scope, pricing and timing before work begins. Service areas: Security (CCTV installation and equipment enquiries, fire extinguisher sales/repair, antivirus installation); Solar Energy Solutions (solar panels and solar energy systems, with sizing, components and installation costs based on customer power needs and site requirements); Technology & Technical Support (Airtel 5G routers, Safaricom routers, Wi-Fi installation/configuration/networking, printer supplies, copier machines, Epson products, laptops, screen protectors, cookers, printer diagnosis/servicing, desktop/laptop servicing); Software & Development (business portfolio websites, POS terminals, school management systems, blogs/publishing sites, e-commerce platforms, online/offline Android and Apple apps, Python/C++ desktop apps, .com/.co.ke/.net/.online/.org domains and hosting); Media (Basic, Bronze, Silver and Gold videography packages, plus photography for personal, business and event needs); Branding (T-shirt branding, stickers, banner design, logo design, business cards and flyers, branded merchandise). Installation quotes depend on the site, selected equipment and customer requirements. For solar, system sizing, components and installation costs depend on power needs and site requirements. Router coverage, device availability and packages must be confirmed for the customer's location.",
 "Published prices on the current public pages: .com domain KSh 1,655/year; .co.ke domain KSh 866/year; Basic videography KSh 15,000; Bronze videography KSh 20,000; Silver videography KSh 35,000; Gold videography KSh 70,000. .net, .online and .org domains require a quotation. Other products/services may require a quotation. Confirm current prices and availability.",
 "Service-request acknowledgement payment instructions: M-PESA Paybill 522533, account 7899301. Ask customers to confirm the amount and instructions with the company before paying. An acknowledgement is not proof of payment.",
 "Contact: softinnovations@outlook.com; phone 0100992580 (Kenya). Customers can submit website service requests and track them using their reference and phone number.",
 "Never claim to have received payment, submitted a request, scheduled a technician, checked live stock or accessed a customer's account."
].join("\n");
app.post("/api/assistant", limit(20), wrap(async (req, res) => {
 if (!env.GEMINI_API_KEY) return res.status(503).json({error:"SoftInnov Assistant is being configured. Please contact the team directly."});
 const input=Array.isArray(req.body?.messages)?req.body.messages.slice(-10):[];
 const contents=input.filter(m=>m&&["user","model"].includes(m.role)&&typeof m.text==="string")
  .map(m=>({role:m.role,parts:[{text:clean(m.text,2500)}]})).filter(m=>m.parts[0].text);
 if(!contents.length||contents[contents.length-1].role!=="user") return res.status(400).json({error:"Please enter a question."});
 try{
  const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key="+encodeURIComponent(env.GEMINI_API_KEY),{
   method:"POST",headers:{"Content-Type":"application/json"},
   body:JSON.stringify({systemInstruction:{parts:[{text:assistantSystem}]},contents,generationConfig:{temperature:0.35,maxOutputTokens:650}}),
   signal:AbortSignal.timeout(25000)
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok){console.error("Gemini assistant error:",response.status,data.error?.message||"Unknown");return res.status(502).json({error:"The assistant is temporarily unavailable. Please try again shortly."});}
  const answer=(data.candidates?.[0]?.content?.parts||[]).map(p=>p.text||"").join("").trim();
  if(!answer)return res.status(502).json({error:"I could not prepare an answer. Please try again."});
  res.json({answer});
 }catch(error){console.error("Gemini assistant request failed:",error.message);res.status(502).json({error:"The assistant is temporarily unavailable. Please try again shortly."});}
}));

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
