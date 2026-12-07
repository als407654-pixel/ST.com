const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const multer = require("multer");
const unzipper = require("unzipper");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_DOMAIN = (process.env.BASE_DOMAIN || "localhost").toLowerCase();
const ROOT = __dirname;
const DATA = path.join(ROOT, "data");
const SITES = path.join(DATA, "sites");
fs.mkdirSync(SITES, { recursive: true });

const db = new Database(path.join(DATA, "st.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
 email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sites (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
 name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id)
);
`);

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
 secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
 resave: false, saveUninitialized: false,
 store: new SQLiteStore({ db: "sessions.sqlite", dir: DATA }),
 cookie: { httpOnly: true, sameSite: "lax", secure: process.env.COOKIE_SECURE === "true", maxAge: 7*24*60*60*1000 }
}));
app.use(express.static(path.join(ROOT, "public")));
app.use("/published", express.static(SITES, { fallthrough: true, index: "index.html" }));

const upload = multer({
 dest: path.join(DATA, "tmp"),
 limits: { fileSize: (Number(process.env.MAX_UPLOAD_MB) || 25) * 1024 * 1024, files: 1 }
});
fs.mkdirSync(path.join(DATA, "tmp"), { recursive: true });

const authLimit = rateLimit({ windowMs: 15*60*1000, limit: 30, standardHeaders: true, legacyHeaders: false });
function auth(req,res,next){ if(!req.session.user) return res.status(401).json({error:"Please sign in first."}); next(); }
function cleanSlug(s){ return String(s||"").toLowerCase().trim().replace(/[^a-z0-9-]/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"").slice(0, forty=40); }

app.get("/api/config", (req,res)=>res.json({baseDomain:BASE_DOMAIN, maxUploadMB:Number(process.env.MAX_UPLOAD_MB)||25}));
app.get("/api/me", (req,res)=>res.json({user:req.session.user||null}));
app.post("/api/register", authLimit, async (req,res)=>{
  const {name,email,password}=req.body||{};
  if(!name||!email||!password||String(password).length<8) return res.status(400).json({error:"Name, email and a password of at least 8 characters are required."});
  try{
    const hash=await bcrypt.hash(password,12);
    const result=db.prepare("INSERT INTO users(name,email,password_hash) VALUES(?,?,?)").run(String(name).slice(0,80),String(email).toLowerCase().trim(),hash);
    req.session.user={id:result.lastInsertRowid,name:String(name).slice(0,80),email:String(email).toLowerCase().trim()};
    res.json({user:req.session.user});
  }catch(e){res.status(400).json({error:"That email may already be registered."});}
});
app.post("/api/login", authLimit, async (req,res)=>{
  const {email,password}=req.body||{};
  const user=db.prepare("SELECT * FROM users WHERE email=?").get(String(email||"").toLowerCase().trim());
  if(!user || !(await bcrypt.compare(String(password||""),user.password_hash))) return res.status(401).json({error:"Email or password is incorrect."});
  req.session.user={id:user.id,name:user.name,email:user.email}; res.json({user:req.session.user});
});
app.post("/api/logout",(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/sites",auth,(req,res)=>{
  const sites=db.prepare("SELECT id,name,slug,created_at FROM sites WHERE user_id=? ORDER BY id DESC").all(req.session.user.id);
  res.json({sites,baseDomain:BASE_DOMAIN});
});
app.post("/api/sites",auth,upload.single("zip"),async(req,res)=>{
  if(!req.file) return res.status(400).json({error:"Choose a ZIP file first."});
  const name=String(req.body.name||"My website").trim().slice(0,80);
  const slug=cleanSlug(req.body.slug||name);
  if(!slug){fs.unlinkSync(req.file.path);return res.status(400).json({error:"Choose a valid site name."});}
  if(db.prepare("SELECT id FROM sites WHERE slug=?").get(slug)){fs.unlinkSync(req.file.path);return res.status(409).json({error:"That site address is already taken."});}
  const dest=path.join(SITES,slug); fs.mkdirSync(dest,{recursive:true});
  try{
    const directory=await unzipper.Open.file(req.file.path);
    let total=0;
    for(const entry of directory.files){
      if(entry.type==="Directory") continue;
      const raw=entry.path.replace(/\\/g,"/");
      if(raw.startsWith("/") || raw.split("/").some(p=>p===".." || p==="") || raw.includes("\0")) throw new Error("Unsafe ZIP path detected.");
      total += entry.uncompressedSize || 0;
      if(total > 100*1024*1024) throw new Error("Uncompressed site size exceeds 100 MB.");
      const target=path.join(dest,raw);
      if(!target.startsWith(dest+path.sep)) throw new Error("Invalid file path.");
      fs.mkdirSync(path.dirname(target),{recursive:true});
      await new Promise((resolve,reject)=>entry.stream().pipe(fs.createWriteStream(target)).on("finish",resolve).on("error",reject));
    }
    if(!fs.existsSync(path.join(dest,"index.html"))) throw new Error("ZIP must contain index.html at its top level.");
    const result=db.prepare("INSERT INTO sites(user_id,name,slug) VALUES(?,?,?)").run(req.session.user.id,name,slug);
    fs.unlinkSync(req.file.path);
    res.json({site:{id:result.lastInsertRowid,name,slug,url:`/published/${slug}/`}});
  }catch(e){
    fs.rmSync(dest,{recursive:true,force:true}); if(fs.existsSync(req.file.path))fs.unlinkSync(req.file.path);
    res.status(400).json({error:e.message||"Could not publish this ZIP."});
  }
});
app.delete("/api/sites/:id",auth,(req,res)=>{
  const site=db.prepare("SELECT * FROM sites WHERE id=? AND user_id=?").get(Number(req.params.id),req.session.user.id);
  if(!site)return res.status(404).json({error:"Website not found."});
  db.prepare("DELETE FROM sites WHERE id=?").run(site.id);
  fs.rmSync(path.join(SITES,site.slug),{recursive:true,force:true});
  res.json({ok:true});
});

// Wildcard subdomain routing (requires DNS wildcard + reverse proxy to this app).
app.use((req,res,next)=>{
  const host=String(req.headers.host||"").split(":")[0].toLowerCase();
  const suffix="."+BASE_DOMAIN;
  if(BASE_DOMAIN!=="localhost" && host.endsWith(suffix)){
    const slug=host.slice(0,-suffix.length);
    if(slug && !slug.includes(".")){
      const site=db.prepare("SELECT slug FROM sites WHERE slug=?").get(slug);
      if(site) return express.static(path.join(SITES,slug),{index:"index.html"})(req,res,next);
    }
  }
  next();
});

app.get("*",(req,res)=>res.sendFile(path.join(ROOT,"public","index.html")));
app.listen(PORT,()=>console.log(`ST.com running on http://localhost:${PORT}`));
