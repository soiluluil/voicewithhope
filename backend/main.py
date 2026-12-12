import os, re, sqlite3, hashlib, hmac, secrets, time, json, base64, csv, io, shutil, threading, urllib.request, urllib.parse, xml.etree.ElementTree as ET, smtplib, ssl, uuid, difflib, unicodedata
from datetime import datetime, timezone
from typing import Optional
from fastapi import FastAPI, HTTPException, Depends, Header, Request, UploadFile, File, Form, WebSocket, WebSocketDisconnect
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from email.message import EmailMessage
from pydantic import BaseModel, EmailStr, Field
from dotenv import load_dotenv

load_dotenv()
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.getenv("DATA_DIR", BASE_DIR)

os.makedirs(DATA_DIR, exist_ok=True)

DB = os.path.join(DATA_DIR, "voice_with_hope.db")
BACKUP_DIR = os.path.join(DATA_DIR, "private_backups")
UPLOAD_DIR = os.path.join(DATA_DIR, "uploads")
ADMIN_AVATAR_DIR = os.path.join(DATA_DIR, "private_admin_avatars")

os.makedirs(BACKUP_DIR, exist_ok=True)
os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(ADMIN_AVATAR_DIR, exist_ok=True)

SECRET = os.getenv("APP_SECRET", "").strip()

if len(SECRET) < 32:
    raise RuntimeError("APP_SECRET must be configured with at least 32 characters.")

ADMIN_USER = os.getenv("ADMIN_USERNAME", "").strip()

if not ADMIN_USER:
    raise RuntimeError("ADMIN_USERNAME is required.")

ADMIN_PASS = os.getenv("ADMIN_PASSWORD", "")

ORIGINS = [x.strip() for x in os.getenv("FRONTEND_ORIGIN", "http://localhost:5173").split(",") if x.strip()]

app = FastAPI(title="Voice With Hope API", version="1.1.0")
security = HTTPBearer(auto_error=False)
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_credentials=True,
                   allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
                   allow_headers=["Authorization", "Content-Type"])
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

# Maintenance mode blocks public API traffic while keeping the admin control room available.
@app.middleware("http")
async def maintenance_mode_guard(request: Request, call_next):
    path=request.url.path
    allowed=(path.startswith("/api/admin/") or path=="/api/maintenance-status" or
             path=="/docs" or path=="/openapi.json" or request.method=="OPTIONS")
    if not allowed:
        try:
            with db() as c:
                row=c.execute("SELECT value FROM platform_settings WHERE key='maintenance_mode'").fetchone()
            if row and row["value"]=="1":
                from fastapi.responses import JSONResponse
                return JSONResponse(status_code=503,content={"detail":"Website is temporarily under maintenance."})
        except Exception:
            pass
    return await call_next(request)

class HopeAIChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1200)

# Stateless, process-local throttling only: no visitor identifiers or messages are persisted.
HOPE_AI_RATE = {"window": 0, "count": 0}
HOPE_AI_RATE_LOCK = threading.Lock()

def db():
    con = sqlite3.connect(DB, timeout=15)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con

def init_db():
    with db() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,category TEXT NOT NULL,summary TEXT NOT NULL,body TEXT NOT NULL,image_url TEXT DEFAULT '',published INTEGER DEFAULT 1,created_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS issues(id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,region TEXT NOT NULL,category TEXT NOT NULL,description TEXT NOT NULL,status TEXT DEFAULT 'pending',votes INTEGER DEFAULT 0,created_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS votes(id INTEGER PRIMARY KEY AUTOINCREMENT,issue_id INTEGER NOT NULL,voter_hash TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(issue_id,voter_hash));
        CREATE TABLE IF NOT EXISTS post_supports(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            post_id INTEGER NOT NULL,
            supporter_hash TEXT NOT NULL,
            created_at TEXT NOT NULL,
            UNIQUE(post_id, supporter_hash),
            FOREIGN KEY(post_id) REFERENCES posts(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_post_supports_post_created ON post_supports(post_id, created_at DESC);
        CREATE TABLE IF NOT EXISTS subscribers(id INTEGER PRIMARY KEY AUTOINCREMENT,email TEXT NOT NULL UNIQUE,region TEXT DEFAULT '',created_at TEXT NOT NULL,email_opt_in INTEGER NOT NULL DEFAULT 0,unsubscribe_token TEXT DEFAULT '');
        CREATE TABLE IF NOT EXISTS admins(id INTEGER PRIMARY KEY AUTOINCREMENT,username TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'editor',active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,last_login TEXT,permissions TEXT NOT NULL DEFAULT '[]',profile_image_url TEXT NOT NULL DEFAULT '');
        CREATE TABLE IF NOT EXISTS admin_session_controls(
            admin_id INTEGER PRIMARY KEY,
            revoked_before REAL NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS audit_logs(id INTEGER PRIMARY KEY AUTOINCREMENT,admin_id INTEGER,username TEXT,action TEXT NOT NULL,details TEXT DEFAULT '',created_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS admin_login_events(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            admin_id INTEGER,
            username TEXT NOT NULL,
            success INTEGER NOT NULL DEFAULT 0,
            country TEXT NOT NULL DEFAULT 'Unknown',
            city TEXT NOT NULL DEFAULT 'Unknown',
            browser TEXT NOT NULL DEFAULT 'Unknown',
            device TEXT NOT NULL DEFAULT 'Unknown',
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_admin_login_events_admin_created
            ON admin_login_events(admin_id, created_at DESC);
        CREATE TABLE IF NOT EXISTS protected_security_events(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            admin_id INTEGER,
            username TEXT NOT NULL,
            event TEXT NOT NULL,
            details TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS analytics_events(id INTEGER PRIMARY KEY AUTOINCREMENT,session_id TEXT NOT NULL,page TEXT NOT NULL,source TEXT NOT NULL DEFAULT 'direct',created_at TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS idx_analytics_created ON analytics_events(created_at);
        CREATE TABLE IF NOT EXISTS platform_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS homepage_image_history(id INTEGER PRIMARY KEY AUTOINCREMENT,image_url TEXT NOT NULL UNIQUE,created_at TEXT NOT NULL,changed_by TEXT DEFAULT 'Super Admin');
        CREATE TABLE IF NOT EXISTS ads(id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',image_url TEXT NOT NULL,target_url TEXT NOT NULL,placement TEXT NOT NULL DEFAULT 'home',active INTEGER NOT NULL DEFAULT 1,impressions INTEGER NOT NULL DEFAULT 0,clicks INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS security_state(key TEXT PRIMARY KEY,value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS newsletter_delivery_logs(id INTEGER PRIMARY KEY AUTOINCREMENT,post_id INTEGER,recipient_count INTEGER NOT NULL,success_count INTEGER NOT NULL,failed_count INTEGER NOT NULL,created_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS donation_transactions(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            provider TEXT NOT NULL,
            provider_payment_id TEXT NOT NULL UNIQUE,
            amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
            currency TEXT NOT NULL DEFAULT 'INR',
            donor_name TEXT NOT NULL DEFAULT '',
            display_name_public INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'pending',
            verified_at TEXT,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_donations_status_created
            ON donation_transactions(status, created_at DESC);
        CREATE TABLE IF NOT EXISTS broadcasts(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            mode TEXT NOT NULL DEFAULT 'external',
            provider TEXT NOT NULL DEFAULT 'youtube',
            embed_url TEXT NOT NULL DEFAULT '',
            playback_url TEXT NOT NULL DEFAULT '',
            thumbnail_url TEXT NOT NULL DEFAULT '',
            scheduled_at TEXT,
            ends_at TEXT,
            recording_url TEXT NOT NULL DEFAULT '',
            chat_enabled INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'draft',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            started_at TEXT,
            ended_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_broadcasts_status_schedule ON broadcasts(status, scheduled_at);
        """)
        # Backward-compatible schema migration for existing databases.
        sub_cols={r["name"] for r in c.execute("PRAGMA table_info(subscribers)")}
        if "email_opt_in" not in sub_cols:
            c.execute("ALTER TABLE subscribers ADD COLUMN email_opt_in INTEGER NOT NULL DEFAULT 0")
        if "unsubscribe_token" not in sub_cols:
            c.execute("ALTER TABLE subscribers ADD COLUMN unsubscribe_token TEXT DEFAULT ''")
        post_cols={r["name"] for r in c.execute("PRAGMA table_info(posts)")}
        if "images_json" not in post_cols:
            c.execute("ALTER TABLE posts ADD COLUMN images_json TEXT NOT NULL DEFAULT '[]'")
        if "video_url" not in post_cols:
            c.execute("ALTER TABLE posts ADD COLUMN video_url TEXT NOT NULL DEFAULT ''")
        if ADMIN_PASS and len(SECRET) >= 32 and not c.execute("SELECT 1 FROM admins WHERE username=?", (ADMIN_USER,)).fetchone():
            salt = secrets.token_bytes(16)
            digest = hashlib.pbkdf2_hmac("sha256", ADMIN_PASS.encode(), salt, 310000)
            ph = "pbkdf2_sha256$310000$" + base64.urlsafe_b64encode(salt).decode().rstrip("=") + "$" + base64.urlsafe_b64encode(digest).decode().rstrip("=")
            c.execute("INSERT INTO admins(username,password_hash,role,active,created_at) VALUES(?,?,'super_admin',1,?)",(ADMIN_USER,ph,datetime.now(timezone.utc).isoformat()))
        # The username configured by the server owner is the authoritative Super Admin account.
        if ADMIN_USER:
            c.execute("UPDATE admins SET role='super_admin' WHERE username=?", (ADMIN_USER,))
        admin_cols={r["name"] for r in c.execute("PRAGMA table_info(admins)")}
        if "permissions" not in admin_cols:
            c.execute("ALTER TABLE admins ADD COLUMN permissions TEXT NOT NULL DEFAULT '[]'")
        if "profile_image_url" not in admin_cols:
            c.execute("ALTER TABLE admins ADD COLUMN profile_image_url TEXT NOT NULL DEFAULT ''")
        # Give existing non-super admins a conservative, role-appropriate permission set.
        for a in c.execute("SELECT id,role,permissions FROM admins WHERE role!='super_admin'").fetchall():
            try: existing=json.loads(a["permissions"] or "[]")
            except Exception: existing=[]
            if not existing:
                defaults={"admin":["overview","analytics","broadcasts","appearance","posts","issues","subscribers","reports","social"],"moderator":["overview","posts","issues"],"analyst":["overview","analytics","reports"]}.get(a["role"], ["overview","posts","issues"])
                c.execute("UPDATE admins SET permissions=? WHERE id=?",(json.dumps(defaults),a["id"]))
        broadcast_cols={r["name"] for r in c.execute("PRAGMA table_info(broadcasts)")}
        if "ends_at" not in broadcast_cols:
            c.execute("ALTER TABLE broadcasts ADD COLUMN ends_at TEXT")
        c.execute("INSERT OR IGNORE INTO security_state(key,value) VALUES('lockdown','0')")
        c.execute("INSERT OR IGNORE INTO platform_settings(key,value) VALUES('maintenance_mode','0')")
        c.execute("INSERT OR IGNORE INTO platform_settings(key,value) VALUES('announcement','')")
        c.execute("INSERT OR IGNORE INTO platform_settings(key,value) VALUES('social_bluesky_enabled','1')")
        c.execute("INSERT OR IGNORE INTO platform_settings(key,value) VALUES('social_mastodon_enabled','1')")
        c.execute("INSERT OR IGNORE INTO platform_settings(key,value) VALUES('social_pulse_enabled','1')")
        c.execute("INSERT OR IGNORE INTO platform_settings(key,value) VALUES('hope_ai_enabled','0')")

        if c.execute("SELECT COUNT(*) FROM posts").fetchone()[0] == 0:
            now = datetime.now(timezone.utc).isoformat()
            c.execute("INSERT INTO posts(title,category,summary,body,published,created_at) VALUES(?,?,?,?,1,?)",
                ("A voice can start a movement","Community","A space for stories, awareness and constructive action.","Voice With Hope brings people together around human dignity, equality and peaceful civic participation. We share verified information, listen to communities and encourage respectful action.",now))
            c.execute("INSERT INTO issues(title,region,category,description,status,created_at) VALUES(?,?,?,?,?,?)",
                ("Access to education","Global","Education","Equal access to quality education is essential for every community. Share reliable information and constructive ideas for change.","approved",now))
            c.execute("INSERT INTO issues(title,region,category,description,status,created_at) VALUES(?,?,?,?,?,?)",
                ("Online safety and digital rights","Global","Digital rights","Communities deserve safer digital spaces, privacy and access to trustworthy information.","approved",now))
init_db()

def now(): return datetime.now(timezone.utc).isoformat()
def b64(x): return base64.urlsafe_b64encode(x).decode().rstrip("=")
def b64decode(value):
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))

def password_hash(password):
    salt=secrets.token_bytes(16); digest=hashlib.pbkdf2_hmac("sha256",password.encode(),salt,310000)
    return "pbkdf2_sha256$310000$"+b64(salt)+"$"+b64(digest)

def verify_password(password, stored):
    try:
        scheme, rounds, salt, digest=stored.split("$",3)
        if scheme!="pbkdf2_sha256": return False
        actual=hashlib.pbkdf2_hmac("sha256",password.encode(),b64decode(salt),int(rounds))
        return hmac.compare_digest(actual,b64decode(digest))
    except Exception: return False

def make_token(admin):
    payload=b64(json.dumps({"sub":admin["id"],"iat":int(time.time()),"exp":int(time.time())+3600,"nonce":secrets.token_hex(8)},separators=(",",":")).encode())
    sig=b64(hmac.new(SECRET.encode(),payload.encode(),hashlib.sha256).digest())
    return payload+"."+sig

def resolve_admin_token(token):
    if not SECRET or len(SECRET)<32 or not token: return None
    try:
        payload,signature=token.split(".",1)
        expected=b64(hmac.new(SECRET.encode(),payload.encode(),hashlib.sha256).digest())
        data=json.loads(b64decode(payload))
        if not hmac.compare_digest(signature,expected) or int(data.get("exp",0))<time.time(): return None
        with db() as c:
            row=c.execute("SELECT id,username,role,active,permissions,profile_image_url FROM admins WHERE id=?",(int(data["sub"]),)).fetchone()
            control=c.execute("SELECT revoked_before FROM admin_session_controls WHERE admin_id=?",(int(data["sub"]),)).fetchone()
        if not row or not row["active"]: return None
        revoked_before=float(control["revoked_before"]) if control else 0.0
        issued_at=float(data.get("iat",0))
        if revoked_before and issued_at <= revoked_before: return None
        result=dict(row)
        try: result["permissions"]=json.loads(result.get("permissions") or "[]")
        except Exception: result["permissions"]=[]
        return result
    except Exception: return None

def require_admin(credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)):
    authorization = f"Bearer {credentials.credentials}" if credentials else None
    if not SECRET or len(SECRET)<32: raise HTTPException(503,"Set APP_SECRET (32+ characters) in backend/.env")
    if not authorization or not authorization.startswith("Bearer "): raise HTTPException(401,"Admin login required")
    result=resolve_admin_token(authorization[7:])
    if not result: raise HTTPException(401,"Invalid or expired admin session")
    if result["role"]=="super_admin": result["permissions"]=["overview","analytics","broadcasts","appearance","posts","issues","subscribers","reports","ads","social"]
    return result

def require_content_admin(admin=Depends(require_admin)):
    if admin["role"] not in ("super_admin","admin","moderator"):
        raise HTTPException(403,"Your role does not have content-management permission")
    return admin

def require_super_admin(admin=Depends(require_admin)):
    if admin["role"]!="super_admin": raise HTTPException(403,"Super Admin permission required")
    return admin

ADMIN_FEATURES={"overview","analytics","broadcasts","appearance","posts","issues","subscribers","reports","social"}
def require_permission(feature):
    def dependency(admin=Depends(require_admin)):
        if admin["role"]!="super_admin" and feature not in admin.get("permissions",[]) and not (feature=="analytics" and "reports" in admin.get("permissions",[])):
            raise HTTPException(403,f"Your account has no permission for {feature}.")
        return admin
    return dependency


def audit(admin, action, details="", conn=None):
    query = """
        INSERT INTO audit_logs
        (admin_id, username, action, details, created_at)
        VALUES (?, ?, ?, ?, ?)
    """

    values = (
        admin.get("id"),
        admin.get("username"),
        action,
        str(details)[:500],
        now()
    )

    if conn is not None:
        conn.execute(query, values)
    else:
        with db() as c:
            c.execute(query, values)

def lockdown_active():
    with db() as c: row=c.execute("SELECT value FROM security_state WHERE key='lockdown'").fetchone()
    return bool(row and row["value"]=="1")

def block_if_locked():
    if lockdown_active(): raise HTTPException(423,"Emergency lockdown is active. Public write actions are disabled.")

class Login(BaseModel):
    username: str
    password: str
class PostIn(BaseModel):
    title: str = Field(min_length=3,max_length=140)
    category: str = Field(min_length=2,max_length=60)
    summary: str = Field(min_length=5,max_length=300)
    body: str = Field(min_length=10,max_length=12000)
    image_url: str = Field(default="",max_length=1000)
    video_url: str = Field(default="",max_length=2000)
    images: list[str] = Field(default_factory=list, max_length=8)
    published: bool = True

def post_video_url(value):
    value=(value or "").strip()
    if not value:return ""
    if re.fullmatch(r"/uploads/post_video_[A-Za-z0-9_-]+\.(mp4|webm|ogv|mov)",value,re.I):return value
    parsed=urllib.parse.urlparse(value)
    if parsed.scheme!="https" or not parsed.netloc:raise HTTPException(422,"Use a public HTTPS video URL.")
    return value
class IssueIn(BaseModel):
    title: str = Field(min_length=5,max_length=140)
    region: str = Field(min_length=2,max_length=80)
    category: str = Field(min_length=2,max_length=60)
    description: str = Field(min_length=20,max_length=3000)
class SubscribeIn(BaseModel):
    email: str = Field(min_length=5,max_length=254)
    region: str = Field(default="",max_length=80)
    email_opt_in: bool = False


class BroadcastIn(BaseModel):
    title: str = Field(min_length=3, max_length=140)
    description: str = Field(default="", max_length=5000)
    mode: str = Field(default="external")
    provider: str = Field(default="youtube")
    embed_url: str = Field(default="", max_length=2000)
    playback_url: str = Field(default="", max_length=2000)
    thumbnail_url: str = Field(default="", max_length=2000)
    scheduled_at: Optional[str] = None
    ends_at: Optional[str] = None
    recording_url: str = Field(default="", max_length=2000)
    chat_enabled: bool = False


_public_write_attempts = {}
def limit_public_write(request: Request, bucket: str, maximum: int = 8, window: int = 600):
    ip = request.client.host if request.client else "unknown"
    key = f"{bucket}:{ip}"
    recent = [t for t in _public_write_attempts.get(key, []) if time.time() - t < window]
    if len(recent) >= maximum:
        raise HTTPException(429, "Too many requests. Please try again later.")
    recent.append(time.time())
    _public_write_attempts[key] = recent

def _login_metadata(request: Request):
    """Collect minimal login metadata; no raw IP address is persisted."""
    headers = request.headers
    country = "Unknown"
    city = "Unknown"
    # Only use Cloudflare-provided geo headers when a Cloudflare Ray header is present.
    # Local development and non-Cloudflare deployments will correctly show Unknown.
    if headers.get("cf-ray"):
        country_code = (headers.get("cf-ipcountry") or "").strip().upper()
        if re.fullmatch(r"[A-Z]{2}", country_code):
            country = country_code
        city_value = urllib.parse.unquote((headers.get("cf-ipcity") or "").strip())
        if city_value:
            city = city_value[:80]
    ua = (headers.get("user-agent") or "")[:500].lower()
    if "edg/" in ua:
        browser = "Edge"
    elif "opr/" in ua or "opera" in ua:
        browser = "Opera"
    elif "firefox/" in ua:
        browser = "Firefox"
    elif "chrome/" in ua and "chromium" not in ua:
        browser = "Chrome"
    elif "safari/" in ua and "chrome/" not in ua:
        browser = "Safari"
    else:
        browser = "Unknown"
    if "ipad" in ua or "tablet" in ua:
        device = "Tablet"
    elif "mobile" in ua or "android" in ua or "iphone" in ua:
        device = "Mobile"
    elif ua:
        device = "Desktop"
    else:
        device = "Unknown"
    return {"country": country, "city": city, "browser": browser, "device": device}


def _record_login_event(admin_id, username, success, metadata):
    with db() as c:
        c.execute(
            """INSERT INTO admin_login_events
               (admin_id,username,success,country,city,browser,device,created_at)
               VALUES(?,?,?,?,?,?,?,?)""",
            (admin_id, username[:40], int(bool(success)), metadata["country"],
             metadata["city"], metadata["browser"], metadata["device"], now())
        )


_login_attempts = {}
@app.post("/api/admin/login")
def login(data: Login, request: Request):
    ip=request.client.host if request.client else "unknown"
    hits=[t for t in _login_attempts.get(ip,[]) if time.time()-t<600]
    if len(hits)>=8: raise HTTPException(429,"Too many attempts. Try again later.")
    hits.append(time.time()); _login_attempts[ip]=hits
    metadata = _login_metadata(request)
    with db() as c:
        row=c.execute("SELECT * FROM admins WHERE username=?",(data.username.strip(),)).fetchone()
        valid = bool(row and row["active"] and verify_password(data.password,row["password_hash"]) and SECRET and len(SECRET)>=32)
        if not valid:
            if row:
                c.execute(
                    """INSERT INTO admin_login_events
                       (admin_id,username,success,country,city,browser,device,created_at)
                       VALUES(?,?,0,?,?,?,?,?)""",
                    (row["id"], row["username"], metadata["country"], metadata["city"],
                     metadata["browser"], metadata["device"], now())
                )
            raise HTTPException(401,"Invalid credentials or server security is not configured")
        c.execute("UPDATE admins SET last_login=? WHERE id=?",(now(),row["id"]))
        c.execute(
            """INSERT INTO admin_login_events
               (admin_id,username,success,country,city,browser,device,created_at)
               VALUES(?,?,1,?,?,?,?,?)""",
            (row["id"], row["username"], metadata["country"], metadata["city"],
             metadata["browser"], metadata["device"], now())
        )
    _login_attempts[ip]=[]
    admin={"id":row["id"],"username":row["username"],"role":row["role"],"profile_image_url":f"/api/admin/me/avatar?v={row['profile_image_url']}" if row["profile_image_url"] else ""}
    audit(admin,"login","Administrator signed in")
    return {"access_token":make_token(admin),"token_type":"bearer","expires_in":3600,"admin":admin}

@app.get("/api/posts")
def posts():
    with db() as c:
        return [dict(x) for x in c.execute("SELECT * FROM posts WHERE published=1 ORDER BY id DESC").fetchall()]


@app.post("/api/posts/{post_id}/support")
def support_post(post_id: int, request: Request):
    """Record one anonymous support per network and published story."""
    block_if_locked()
    limit_public_write(request, "post_support", maximum=20, window=600)
    ip = request.client.host if request.client else "unknown"
    if request.headers.get("cf-ray") and request.headers.get("cf-connecting-ip"):
        ip = request.headers.get("cf-connecting-ip", ip).strip()[:64]
    supporter = hashlib.sha256((ip + (SECRET or "local")).encode()).hexdigest()
    with db() as c:
        post = c.execute("SELECT id FROM posts WHERE id=? AND published=1", (post_id,)).fetchone()
        if not post:
            raise HTTPException(404, "Story not found")
        try:
            c.execute("INSERT INTO post_supports(post_id,supporter_hash,created_at) VALUES(?,?,?)",
                      (post_id, supporter, now()))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Support from this network has already been recorded for this story.")
        count = c.execute("SELECT COUNT(*) FROM post_supports WHERE post_id=?", (post_id,)).fetchone()[0]
    return {"message": "Your support has been recorded.", "support_count": count}


@app.get("/api/posts/{post_id}/support")
def get_post_support(post_id: int):
    """Return aggregate count and anonymous supporter labels only."""
    with db() as c:
        post = c.execute("SELECT id FROM posts WHERE id=? AND published=1", (post_id,)).fetchone()
        if not post:
            raise HTTPException(404, "Story not found")
        rows = c.execute("SELECT id,created_at FROM post_supports WHERE post_id=? ORDER BY id DESC LIMIT 100",
                         (post_id,)).fetchall()
        count = c.execute("SELECT COUNT(*) FROM post_supports WHERE post_id=?", (post_id,)).fetchone()[0]
    supporters = [{"label": f"Community supporter #{i+1}", "created_at": row["created_at"]} for i,row in enumerate(rows)]
    return {"post_id": post_id, "support_count": count, "supporters": supporters}

@app.get("/api/issues")
def issues():
    with db() as c:
        return [dict(x) for x in c.execute("SELECT id,title,region,category,description,status,votes,created_at FROM issues WHERE status='approved' ORDER BY votes DESC,id DESC").fetchall()]

@app.post("/api/issues")
def submit_issue(data: IssueIn, request: Request):
    block_if_locked()
    limit_public_write(request, "issue", maximum=5)
    with db() as c:
        cur = c.execute("INSERT INTO issues(title,region,category,description,status,created_at) VALUES(?,?,?,?,?,?)",
            (data.title,data.region,data.category,data.description,"pending",now()))
        return {"message":"Issue submitted for review", "id":cur.lastrowid}

@app.post("/api/issues/{issue_id}/vote")
def vote(issue_id: int, request: Request):
    block_if_locked()
    ip = request.client.host if request.client else "unknown"
    voter = hashlib.sha256((ip + (SECRET or "local")).encode()).hexdigest()
    with db() as c:
        issue = c.execute("SELECT id FROM issues WHERE id=? AND status='approved'",(issue_id,)).fetchone()
        if not issue: raise HTTPException(404,"Issue not found")
        try:
            c.execute("INSERT INTO votes(issue_id,voter_hash,created_at) VALUES(?,?,?)",(issue_id,voter,now()))
            c.execute("UPDATE issues SET votes=votes+1 WHERE id=?",(issue_id,))
        except sqlite3.IntegrityError:
            raise HTTPException(409,"A vote from this network has already been recorded for this issue")
    return {"message":"Vote recorded"}


def unsubscribe_signature(subscriber_id: int) -> str:
    return b64(hmac.new(SECRET.encode(), f"unsubscribe:{subscriber_id}".encode(), hashlib.sha256).digest())

def send_newsletter_email(to_email: str, subject: str, html_body: str, text_body: str):
    host=os.getenv("SMTP_HOST","").strip()
    port=int(os.getenv("SMTP_PORT","587"))
    username=os.getenv("SMTP_USERNAME","").strip()
    password=os.getenv("SMTP_PASSWORD","")
    sender=os.getenv("SMTP_FROM",username).strip()
    if not (host and username and password and sender):
        return False
    msg=EmailMessage()
    msg["Subject"]=subject
    msg["From"]=sender
    msg["To"]=to_email
    msg.set_content(text_body)
    msg.add_alternative(html_body,subtype="html")
    context=ssl.create_default_context()
    with smtplib.SMTP(host,port,timeout=15) as server:
        server.starttls(context=context)
        server.login(username,password)
        server.send_message(msg)
    return True


def send_broadcast_live_notifications(broadcast):
    """Notify only members who explicitly opted in to email updates."""
    with db() as c:
        recipients = c.execute(
            "SELECT id,email,unsubscribe_token FROM subscribers WHERE email_opt_in=1"
        ).fetchall()
    if not recipients:
        return {"recipients": 0, "sent": 0, "failed": 0, "configured": bool(os.getenv("SMTP_HOST"))}

    public_url = os.getenv("PUBLIC_SITE_URL", ORIGINS[0] if ORIGINS else "https://voicewithhope.org").rstrip("/")
    api_url = os.getenv("PUBLIC_API_URL", "").rstrip("/")
    safe_title = (broadcast.get("title") or "Live broadcast").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    safe_description = (broadcast.get("description") or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    sent = failed = 0
    for sub in recipients:
        token = sub["unsubscribe_token"] or ""
        unsub = f"{api_url}/api/community/unsubscribe/{urllib.parse.quote(token)}" if api_url and token else ""
        html = f"<h2>We are live: {safe_title}</h2><p>{safe_description}</p><p><a href=\"{public_url}/#broadcast\">Watch the live broadcast on Voice With Hope</a></p>"
        plain = f"We are live: {broadcast.get('title','Live broadcast')}\\n\\n{broadcast.get('description','')}\\n\\nWatch: {public_url}/#broadcast"
        if unsub:
            html += f"<hr><p><a href=\"{unsub}\">Unsubscribe from email updates</a></p>"
            plain += f"\\n\\nUnsubscribe: {unsub}"
        try:
            if send_newsletter_email(sub["email"], f"🔴 LIVE: {broadcast.get('title','Voice With Hope')}", html, plain):
                sent += 1
            else:
                failed += 1
        except Exception:
            failed += 1
    with db() as c:
        c.execute(
            "INSERT INTO newsletter_delivery_logs(post_id,recipient_count,success_count,failed_count,created_at) VALUES(NULL,?,?,?,?)",
            (len(recipients), sent, failed, now())
        )
    return {"recipients": len(recipients), "sent": sent, "failed": failed, "configured": True}


@app.post("/api/community/join")
def join(data: SubscribeIn, request: Request):
    block_if_locked()
    limit_public_write(request, "newsletter", maximum=5)
    email = data.email.strip().lower()
    if (email.count("@") != 1 or len(email) > 254 or "." not in email.rsplit("@", 1)[-1] or " " in email):
        raise HTTPException(422, "Enter a valid email")
    if not data.email_opt_in:
        raise HTTPException(422, "Please confirm that you want to receive email updates.")
    token=secrets.token_urlsafe(24)
    with db() as c:
        try:
            cur=c.execute("INSERT INTO subscribers(email,region,created_at,email_opt_in,unsubscribe_token) VALUES(?,?,?,?,?)",
                          (email,data.region,now(),1,token))
        except sqlite3.IntegrityError:
            c.execute("UPDATE subscribers SET email_opt_in=1,unsubscribe_token=? WHERE email=?",(token,email))
            return {"message":"You are already on the community update list"}
    return {"message":"Welcome! Your email updates subscription is active."}

@app.get("/api/community/unsubscribe/{token}")
def unsubscribe(token: str):
    with db() as c:
        row=c.execute("SELECT id FROM subscribers WHERE unsubscribe_token=?",(token,)).fetchone()
        if not row: raise HTTPException(404,"Unsubscribe link is invalid or already used")
        c.execute("UPDATE subscribers SET email_opt_in=0,unsubscribe_token='' WHERE id=?",(row["id"],))
    return {"message":"You have been unsubscribed from Voice With Hope email updates."}


@app.get("/api/admin/overview")
def overview(admin=Depends(require_permission("overview"))):
    ensure_daily_backup()
    with db() as c:
        result={"posts":c.execute("SELECT COUNT(*) FROM posts").fetchone()[0],
                "issues_pending":c.execute("SELECT COUNT(*) FROM issues WHERE status='pending'").fetchone()[0],
                "issues_approved":c.execute("SELECT COUNT(*) FROM issues WHERE status='approved'").fetchone()[0],
                "community_members":c.execute("SELECT COUNT(*) FROM subscribers").fetchone()[0],
                "lockdown":lockdown_active()}
        # Admin counts are returned only to Super Admin, never to ordinary Admin accounts.
        if admin.get("role")=="super_admin":
            result["active_admins"]=c.execute("SELECT COUNT(*) FROM admins WHERE active=1").fetchone()[0]
        return result

@app.get("/api/admin/donations")
def admin_donations(admin=Depends(require_super_admin)):
    """Private donation ledger. Only provider-verified records count as collected funds."""
    with db() as c:
        summary=c.execute(
            "SELECT COUNT(*) AS count FROM donation_transactions WHERE status='verified'"
        ).fetchone()
        totals=c.execute(
            "SELECT currency, SUM(amount_minor) AS total_minor FROM donation_transactions "
            "WHERE status='verified' GROUP BY currency ORDER BY currency"
        ).fetchall()
        rows=c.execute(
            "SELECT id,provider,provider_payment_id,amount_minor,currency,donor_name, "
            "display_name_public,status,verified_at,created_at "
            "FROM donation_transactions ORDER BY id DESC LIMIT 200"
        ).fetchall()
    return {
        "payment_enabled": False,
        "mode": "disabled_until_provider_approval",
        "verified_count": summary["count"],
        "totals_by_currency": [dict(r) for r in totals],
        "transactions": [dict(r) for r in rows],
        "note": "Only payment-provider-verified transactions count as collected donations. No payment gateway is connected in this build."
    }


@app.get("/api/donations/public")
def public_verified_donations():
    """Public feed contains only verified donations with explicit display consent."""
    with db() as c:
        rows=c.execute(
            "SELECT donor_name,amount_minor,currency,verified_at FROM donation_transactions "
            "WHERE status='verified' AND display_name_public=1 AND donor_name!='' "
            "ORDER BY verified_at DESC LIMIT 20"
        ).fetchall()
    return [dict(r) for r in rows]


@app.get("/api/admin/posts")
def admin_posts(_: bool=Depends(require_permission("posts"))):
    with db() as c: return [dict(x) for x in c.execute("SELECT * FROM posts ORDER BY id DESC")]

@app.post("/api/admin/posts")
def create_post(data:PostIn, admin=Depends(require_permission("posts"))):
    block_if_locked()
    with db() as c:
        cur=c.execute("INSERT INTO posts(title,category,summary,body,image_url,published,created_at,images_json,video_url) VALUES(?,?,?,?,?,?,?,?,?)",
            (data.title,data.category,data.summary,data.body,data.image_url,int(data.published),now(),json.dumps(data.images[:8]),post_video_url(data.video_url)))
        post_id=cur.lastrowid
        recipients=c.execute("SELECT id,email,unsubscribe_token FROM subscribers WHERE email_opt_in=1").fetchall() if data.published else []
        audit(admin,"post_created",data.title, conn=c)
    sent=failed=0
    if data.published and recipients:
        public_url=os.getenv("PUBLIC_SITE_URL",ORIGINS[0] if ORIGINS else "http://localhost:5173").rstrip("/")
        for sub in recipients:
            unsub=f"{os.getenv('PUBLIC_API_URL','http://127.0.0.1:8000').rstrip('/')}/api/community/unsubscribe/{urllib.parse.quote(sub['unsubscribe_token'])}"
            safe_title=data.title.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;")
            safe_summary=data.summary.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;")
            html=f'<h2>{safe_title}</h2><p>{safe_summary}</p><p><a href="{public_url}/#stories">Read on Voice With Hope</a></p><hr><p><a href="{unsub}">Unsubscribe</a></p>'
            plain=f"{data.title}\\n\\n{data.summary}\\n\\nVisit {public_url}/#stories\\n\\nUnsubscribe: {unsub}"
            try:
                if send_newsletter_email(sub["email"],f"Voice With Hope: {data.title}",html,plain): sent+=1
                else: failed+=1
            except Exception: failed+=1
        with db() as c:
            c.execute("INSERT INTO newsletter_delivery_logs(post_id,recipient_count,success_count,failed_count,created_at) VALUES(?,?,?,?,?)",
                      (post_id,len(recipients),sent,failed,now()))
    return {"id":post_id,"message":"Post saved","email_notifications_sent":sent,"email_notifications_failed":failed,
            "email_note":"Configure SMTP settings in backend/.env to enable delivery." if recipients and sent==0 else "Only opted-in subscribers were considered."}

@app.put("/api/admin/posts/{post_id}")
def update_post(post_id:int,data:PostIn,admin=Depends(require_permission("posts"))):
    block_if_locked()
    with db() as c:
        cur=c.execute("UPDATE posts SET title=?,category=?,summary=?,body=?,image_url=?,published=?,images_json=?,video_url=? WHERE id=?",
            (data.title,data.category,data.summary,data.body,data.image_url,int(data.published),json.dumps(data.images[:8]),post_video_url(data.video_url),post_id))
        if not cur.rowcount: raise HTTPException(404,"Post not found")
    audit(admin,"post_updated",f"Post #{post_id}")
    return {"message":"Post updated"}

@app.delete("/api/admin/posts/{post_id}")
def delete_post(post_id:int,admin=Depends(require_permission("posts"))):
    block_if_locked()
    with db() as c:
        cur=c.execute("DELETE FROM posts WHERE id=?",(post_id,))
        if not cur.rowcount: raise HTTPException(404,"Post not found")
    audit(admin,"post_deleted",f"Post #{post_id}")
    return {"message":"Post deleted"}

@app.get("/api/admin/issues")
def admin_issues(_:bool=Depends(require_permission("issues"))):
    with db() as c: return [dict(x) for x in c.execute("SELECT * FROM issues ORDER BY id DESC")]

@app.put("/api/admin/issues/{issue_id}/status")
def moderate_issue(issue_id:int,status:str,admin=Depends(require_permission("issues"))):
    block_if_locked()
    if status not in ("approved","rejected","pending"): raise HTTPException(400,"Invalid status")
    with db() as c:
        cur=c.execute("UPDATE issues SET status=? WHERE id=?",(status,issue_id))
        if not cur.rowcount: raise HTTPException(404,"Issue not found")
    audit(admin,"issue_moderated",f"Issue #{issue_id}: {status}")
    return {"message":"Issue status updated"}

@app.delete("/api/admin/issues/{issue_id}")
def delete_issue(issue_id: int, admin=Depends(require_permission("issues"))):
    block_if_locked()
    with db() as c:
        cur = c.execute(
            "DELETE FROM issues WHERE id=?",
            (issue_id,)
        )
        if not cur.rowcount:
            raise HTTPException(404, "Issue not found")

    audit(admin,"issue_deleted",f"Issue #{issue_id}")
    return {"message": "Issue deleted"}

@app.get("/api/admin/community")
def admin_community(_:bool=Depends(require_permission("subscribers"))):
    with db() as c: return [dict(x) for x in c.execute("SELECT id,email,region,created_at,email_opt_in FROM subscribers ORDER BY id DESC LIMIT 500")]

@app.post("/api/admin/uploads/video")
async def upload_post_video(file:UploadFile=File(...),admin=Depends(require_permission("posts"))):
    block_if_locked()
    allowed={"video/mp4":(".mp4",b"ftyp"),"video/quicktime":(".mov",b"ftyp"),"video/webm":(".webm",b"\x1aE\xdf\xa3"),"video/ogg":(".ogv",b"OggS")}
    content_type=(file.content_type or "").lower()
    if content_type not in allowed:raise HTTPException(415,"Upload MP4, WebM, OGG or MOV.")
    data=await file.read(50*1024*1024+1)
    if len(data)>50*1024*1024:raise HTTPException(413,"Video must be 50 MB or smaller.")
    ext,signature=allowed[content_type]
    valid=(signature in data[4:12] if ext in (".mp4",".mov") else data.startswith(signature))
    if not valid:raise HTTPException(415,"The uploaded file does not match its declared video format.")
    name=f"post_video_{uuid.uuid4().hex}{ext}"
    with open(os.path.join(UPLOAD_DIR,name),"wb") as out:out.write(data)
    audit(admin,"post_video_uploaded",f"{name} ({len(data)} bytes)")
    return {"url":f"/uploads/{name}","size":len(data)}


@app.post("/api/admin/uploads/images")
async def upload_article_images(files: list[UploadFile] = File(...), admin=Depends(require_permission("posts"))):
    block_if_locked()
    if not files or len(files)>8:
        raise HTTPException(400,"Choose between 1 and 8 images.")
    saved=[]
    allowed={"image/jpeg":".jpg","image/png":".png","image/webp":".webp"}
    for file in files:
        content_type=(file.content_type or "").lower()
        if content_type not in allowed:
            raise HTTPException(415,"Only JPG, PNG and WebP images are allowed.")
        data=await file.read(5*1024*1024+1)
        if len(data)>5*1024*1024:
            raise HTTPException(413,"Each image must be 5 MB or smaller.")
        if not data.startswith((b"\xff\xd8\xff",b"\x89PNG\r\n\x1a\n")) and not (content_type=="image/webp" and data[:4]==b"RIFF" and data[8:12]==b"WEBP"):
            raise HTTPException(415,"The uploaded file does not match a supported image format.")
        name=secrets.token_hex(16)+allowed[content_type]
        with open(os.path.join(UPLOAD_DIR,name),"wb") as out: out.write(data)
        saved.append({"url":f"/uploads/{name}","name":file.filename or name})
    audit(admin,"article_images_uploaded",f"{len(saved)} image(s)")
    return {"images":saved}

@app.delete("/api/admin/admins/{admin_id}")
def permanently_delete_admin(admin_id:int,admin=Depends(require_super_admin)):
    if admin_id==admin["id"]:
        raise HTTPException(400,"You cannot delete your own signed-in account.")
    with db() as c:
        row=c.execute("SELECT id,username,role FROM admins WHERE id=?",(admin_id,)).fetchone()
        if not row: raise HTTPException(404,"Admin not found")
        if row["role"]=="super_admin":
            count=c.execute("SELECT COUNT(*) FROM admins WHERE role='super_admin' AND active=1").fetchone()[0]
            if count<=1: raise HTTPException(400,"At least one active Super Admin must remain.")
        # Preserve the audit trail; remove only the login account.
        c.execute("UPDATE audit_logs SET admin_id=NULL WHERE admin_id=?",(admin_id,))
        c.execute("DELETE FROM admins WHERE id=?",(admin_id,))
    audit(admin,"admin_permanently_deleted",f"{row['username']} (admin #{admin_id})")
    return {"message":"Admin account permanently deleted. Its historical audit entries were retained."}

@app.delete("/api/admin/community/{subscriber_id}")
def delete_subscriber(subscriber_id:int,admin=Depends(require_permission("subscribers"))):
    with db() as c:
        row=c.execute("SELECT email FROM subscribers WHERE id=?",(subscriber_id,)).fetchone()
        if not row: raise HTTPException(404,"Subscriber not found")
        c.execute("DELETE FROM subscribers WHERE id=?",(subscriber_id,))
    audit(admin,"subscriber_deleted",f"Subscriber #{subscriber_id}")
    return {"message":"Subscriber removed from the email update list."}


class AdminCreate(BaseModel):
    username: str = Field(min_length=3,max_length=40,pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=12,max_length=128)
    role: str = Field(default="admin")
    permissions: list[str] = Field(default_factory=lambda:["overview","posts","issues"])

class AnalyticsEvent(BaseModel):
    session_id: str = Field(min_length=16,max_length=100)
    page: str = Field(min_length=1,max_length=120)
    source: str = Field(default="direct",max_length=30)

class SettingIn(BaseModel):
    key: str
    value: str = Field(max_length=2000)

class AdIn(BaseModel):
    title: str = Field(min_length=3,max_length=120)
    description: str = Field(default="",max_length=400)
    image_url: str = Field(min_length=8,max_length=1800)
    target_url: str = Field(min_length=8,max_length=1800)
    placement: str = Field(default="home")
    active: bool = True

def create_backup(kind="manual"):
    stamp=datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    name=f"vwh_{kind}_{stamp}.db"
    destination=os.path.join(BACKUP_DIR,name)
    with sqlite3.connect(DB) as source, sqlite3.connect(destination) as target:
        source.backup(target)
        result=target.execute("PRAGMA integrity_check").fetchone()[0]
    if result!="ok":
        os.remove(destination)
        raise HTTPException(500,"Backup integrity check failed")
    return {"name":name,"size":os.path.getsize(destination),"created_at":datetime.now(timezone.utc).isoformat(),"integrity":"ok"}

def ensure_daily_backup():
    today=datetime.now(timezone.utc).strftime("%Y%m%d")
    if not any(n.startswith("vwh_auto_"+today) for n in os.listdir(BACKUP_DIR)):
        create_backup("auto")

@app.post("/api/analytics/event")
def analytics_event(data: AnalyticsEvent, request: Request):
    limit_public_write(request, "analytics", maximum=60, window=60)
    # Store a random session identifier and aggregate page/source only; never store raw IP or email.
    page=data.page if data.page.startswith("/") and not data.page.startswith("//") else "/"
    source=data.source.lower()
    if source not in ("direct","search","social","referral"): source="direct"
    with db() as c:
        c.execute("INSERT INTO analytics_events(session_id,page,source,created_at) VALUES(?,?,?,?)",
                  (data.session_id,page,source,now()))
    return {"ok":True}

@app.get("/api/admin/me")
def admin_me(admin=Depends(require_admin)):
    result = dict(admin)
    result["profile_image_url"] = f"/api/admin/me/avatar?v={admin['profile_image_url']}" if admin.get("profile_image_url") else ""
    return result


@app.get("/api/admin/me/avatar")
def get_admin_avatar(admin=Depends(require_admin)):
    """Serve the current administrator's avatar only to an authenticated admin."""
    filename = admin.get("profile_image_url") or ""
    expected = rf"{admin['id']}-[a-f0-9]{{32}}\.(jpg|png|webp)"
    if not re.fullmatch(expected, filename):
        raise HTTPException(404, "Profile picture not found.")
    path = os.path.join(ADMIN_AVATAR_DIR, filename)
    if not os.path.isfile(path):
        raise HTTPException(404, "Profile picture not found.")
    mime = {".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}[os.path.splitext(filename)[1]]
    return FileResponse(path, media_type=mime, headers={
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
    })


@app.get("/api/admin/admins/{admin_id}/avatar")
def get_team_admin_avatar(admin_id:int,admin=Depends(require_super_admin)):
    with db() as c:
        row=c.execute("SELECT profile_image_url FROM admins WHERE id=?",(admin_id,)).fetchone()
    if not row:
        raise HTTPException(404,"Administrator not found.")
    filename=row["profile_image_url"] or ""
    expected=rf"{admin_id}-[a-f0-9]{{32}}\.(jpg|png|webp)"
    if not re.fullmatch(expected,filename):
        raise HTTPException(404,"Profile picture not found.")
    path=os.path.join(ADMIN_AVATAR_DIR,filename)
    if not os.path.isfile(path):
        raise HTTPException(404,"Profile picture not found.")
    mime={".jpg":"image/jpeg",".png":"image/png",".webp":"image/webp"}[os.path.splitext(filename)[1]]
    return FileResponse(path,media_type=mime,headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"})


@app.post("/api/admin/me/avatar")
async def upload_admin_avatar(file: UploadFile = File(...), admin=Depends(require_admin)):
    """Upload a small, validated private profile image for the authenticated admin."""
    max_bytes = 2 * 1024 * 1024
    content = await file.read(max_bytes + 1)
    await file.close()
    if not content:
        raise HTTPException(400, "Choose an image first.")
    if len(content) >= max_bytes:
        raise HTTPException(413, "Profile pictures must be smaller than 2 MB.")

    # Decode and re-encode the image: browser MIME types and filenames are not trusted.
    try:
        from PIL import Image
        Image.MAX_IMAGE_PIXELS = 16_000_000
        with Image.open(io.BytesIO(content)) as probe:
            image_format = (probe.format or "").upper()
            if image_format not in ("JPEG", "PNG", "WEBP"):
                raise HTTPException(415, "Only JPG, PNG, or WebP images are allowed.")
            if probe.width * probe.height > 16_000_000:
                raise HTTPException(413, "Image dimensions are too large.")
            probe.verify()
        with Image.open(io.BytesIO(content)) as image:
            image.load()
            if image_format == "JPEG":
                image = image.convert("RGB")
                extension, mime, save_format = ".jpg", "image/jpeg", "JPEG"
            elif image_format == "PNG":
                image = image.convert("RGBA" if "A" in image.getbands() else "RGB")
                extension, mime, save_format = ".png", "image/png", "PNG"
            else:
                image = image.convert("RGBA" if "A" in image.getbands() else "RGB")
                extension, mime, save_format = ".webp", "image/webp", "WEBP"
            clean = io.BytesIO()
            image.save(clean, format=save_format, optimize=True)
            content = clean.getvalue()
    except HTTPException:
        raise
    except ImportError:
        raise HTTPException(503, "Profile image validation is unavailable. Install Pillow in the backend environment.")
    except Exception:
        raise HTTPException(415, "The uploaded file is not a valid supported image.")

    if len(content) >= max_bytes:
        raise HTTPException(413, "Optimized profile picture must be smaller than 2 MB.")

    filename = f"{admin['id']}-{uuid.uuid4().hex}{extension}"
    destination = os.path.join(ADMIN_AVATAR_DIR, filename)
    with open(destination, "xb") as output:
        output.write(content)

    old_name = admin.get("profile_image_url") or ""
    with db() as c:
        c.execute("UPDATE admins SET profile_image_url=? WHERE id=?", (filename, admin["id"]))
    # Remove only the previous generated avatar belonging to this same account.
    if re.fullmatch(rf"{admin['id']}-[a-f0-9]{{32}}\.(jpg|png|webp)", old_name):
        old_path = os.path.join(ADMIN_AVATAR_DIR, old_name)
        if old_name != filename and os.path.isfile(old_path):
            try:
                os.remove(old_path)
            except OSError:
                pass

    audit(admin, "admin_avatar_updated", f"Profile picture updated ({mime})")
    return {
        "profile_image_url": f"/api/admin/me/avatar?v={filename}",
        "message": "Profile picture updated.",
    }


@app.get("/api/admin/analytics")
def admin_analytics(days:int=30,admin=Depends(require_permission("analytics"))):
    days=max(1,min(days,365))
    with db() as c:
        total=c.execute("SELECT COUNT(*) FROM analytics_events WHERE datetime(created_at)>=datetime('now',?)",(f"-{days} days",)).fetchone()[0]
        sessions=c.execute("SELECT COUNT(DISTINCT session_id) FROM analytics_events WHERE datetime(created_at)>=datetime('now',?)",(f"-{days} days",)).fetchone()[0]
        pages=c.execute("SELECT page,COUNT(*) views FROM analytics_events WHERE datetime(created_at)>=datetime('now',?) GROUP BY page ORDER BY views DESC LIMIT 12",(f"-{days} days",)).fetchall()
        sources=c.execute("SELECT source,COUNT(*) count FROM analytics_events WHERE datetime(created_at)>=datetime('now',?) GROUP BY source ORDER BY count DESC",(f"-{days} days",)).fetchall()
        trend=c.execute("SELECT substr(created_at,1,10) day,COUNT(*) views,COUNT(DISTINCT session_id) sessions FROM analytics_events WHERE datetime(created_at)>=datetime('now',?) GROUP BY day ORDER BY day",(f"-{days} days",)).fetchall()
    return {"period_days":days,"page_views":total,"unique_sessions":sessions,
            "popular_pages":[dict(x) for x in pages],"sources":[dict(x) for x in sources],
            "daily_trend":[dict(x) for x in trend],
            "privacy_note":"Session IDs are random and no raw IP, email, or precise location is collected. Country-level analytics are not enabled."}

@app.get("/api/admin/analytics/export")
def analytics_export(days:int=30,admin=Depends(require_permission("analytics"))):
    days=max(1,min(days,365))
    with db() as c: rows=c.execute("SELECT page,source,created_at FROM analytics_events WHERE datetime(created_at)>=datetime('now',?) ORDER BY created_at DESC",(f"-{days} days",)).fetchall()
    output=io.StringIO(); writer=csv.writer(output); writer.writerow(["page","source","created_at"])
    writer.writerows([tuple(r) for r in rows])
    from fastapi.responses import Response
    audit(admin,"analytics_export",f"Last {days} days")
    return Response(content=output.getvalue(),media_type="text/csv",
                    headers={"Content-Disposition":f'attachment; filename="vwh-analytics-{days}-days.csv"'})

@app.get("/api/admin/admins")
def list_admins(admin=Depends(require_super_admin)):
    with db() as c:
        result=[]
        for x in c.execute("SELECT id,username,role,active,created_at,last_login,permissions,profile_image_url FROM admins ORDER BY id").fetchall():
            item=dict(x)
            filename=item.pop("profile_image_url", "") or ""
            item["profile_image_url"] = f"/api/admin/admins/{item['id']}/avatar?v={filename}" if filename else ""
            try: item["permissions"]=json.loads(item.get("permissions") or "[]")
            except Exception: item["permissions"]=[]
            result.append(item)
        return result

@app.post("/api/admin/admins")
def create_admin(data:AdminCreate,admin=Depends(require_super_admin)):
    if data.role not in ("admin","moderator","analyst"): raise HTTPException(422,"Role must be admin, moderator, or analyst")
    permissions=list(dict.fromkeys(data.permissions or []))
    if any(x not in ADMIN_FEATURES for x in permissions): raise HTTPException(422,"Unknown administrator permission")
    with db() as c:
        try:
            cur=c.execute("INSERT INTO admins(username,password_hash,role,active,created_at,permissions) VALUES(?,?,?,?,?,?)",
                          (data.username,password_hash(data.password),data.role,1,now(),json.dumps(permissions)))
        except sqlite3.IntegrityError: raise HTTPException(409,"That username already exists")
    audit(admin,"admin_created",f"{data.username} ({data.role})")
    return {"id":cur.lastrowid,"message":"Admin account created"}

@app.patch("/api/admin/admins/{admin_id}/permissions")
def update_admin_permissions(admin_id:int, data:dict, admin=Depends(require_super_admin)):
    permissions=data.get("permissions",[])
    if not isinstance(permissions,list) or any(x not in ADMIN_FEATURES for x in permissions):
        raise HTTPException(422,"Permissions must be a list of supported features")
    permissions=list(dict.fromkeys(permissions))
    if permissions and "overview" not in permissions: permissions.insert(0,"overview")
    with db() as c:
        row=c.execute("SELECT username,role FROM admins WHERE id=?",(admin_id,)).fetchone()
        if not row: raise HTTPException(404,"Admin not found")
        if row["role"]=="super_admin": raise HTTPException(400,"Super Admin permissions cannot be restricted here")
        c.execute("UPDATE admins SET permissions=? WHERE id=?",(json.dumps(permissions),admin_id))
    audit(admin,"admin_permissions_updated",f"Admin #{admin_id}: {','.join(permissions)}")
    return {"message":"Administrator permissions updated","permissions":permissions}

@app.patch("/api/admin/admins/{admin_id}/status")
def admin_status(admin_id:int,active:bool,admin=Depends(require_super_admin)):
    if admin_id==admin["id"] and not active: raise HTTPException(400,"You cannot deactivate your own Super Admin account")
    with db() as c:
        row=c.execute("SELECT role FROM admins WHERE id=?",(admin_id,)).fetchone()
        if not row: raise HTTPException(404,"Admin not found")
        if row["role"]=="super_admin":
            count=c.execute("SELECT COUNT(*) FROM admins WHERE role='super_admin' AND active=1").fetchone()[0]
            if active is False and count<=1: raise HTTPException(400,"At least one active Super Admin must remain")
        c.execute("UPDATE admins SET active=? WHERE id=?",(int(active),admin_id))
    audit(admin,"admin_status_changed",f"Admin #{admin_id}: active={active}")
    return {"message":"Admin status updated"}


@app.post("/api/admin/admins/{admin_id}/signout")
def signout_admin_sessions(admin_id:int,admin=Depends(require_super_admin)):
    with db() as c:
        target=c.execute("SELECT id,username,role FROM admins WHERE id=?",(admin_id,)).fetchone()
        if not target:
            raise HTTPException(404,"Admin not found")
        if target["role"]=="super_admin":
            raise HTTPException(400,"Remote sign-out is limited to non-Super Admin accounts.")
        cutoff=time.time()
        c.execute(
            """INSERT INTO admin_session_controls(admin_id,revoked_before) VALUES(?,?)
               ON CONFLICT(admin_id) DO UPDATE SET revoked_before=excluded.revoked_before""",
            (admin_id,cutoff)
        )
    audit(admin,"admin_sessions_revoked",f"All active sessions revoked for {target['username']} (admin #{admin_id})")
    return {"message":f"All existing sessions for {target['username']} have been signed out."}


@app.patch("/api/admin/admins/{admin_id}/role")
def change_admin_role(admin_id:int,role:str,admin=Depends(require_super_admin)):
    # Super Admin accounts are provisioned through the trusted initial database
    # setup, never by the general administrator role-change endpoint.
    if role not in ("admin","moderator","analyst"):
        raise HTTPException(422,"Unsupported admin role")
    with db() as c:
        row=c.execute("SELECT role FROM admins WHERE id=?",(admin_id,)).fetchone()
        if not row: raise HTTPException(404,"Admin not found")
        if row["role"]=="super_admin":
            raise HTTPException(400,"Super Admin accounts cannot be changed through this endpoint")
        c.execute("UPDATE admins SET role=? WHERE id=?",(role,admin_id))
    audit(admin,"admin_role_changed",f"Admin #{admin_id}: {role}")
    return {"message":"Admin role updated"}

@app.get("/api/admin/audit")
def get_audit(limit:int=100,admin=Depends(require_super_admin)):
    limit=max(1,min(limit,500))
    with db() as c: return [dict(x) for x in c.execute("SELECT id,username,action,details,created_at FROM audit_logs ORDER BY id DESC LIMIT ?",(limit,)).fetchall()]


@app.delete("/api/admin/audit")
def permanently_clear_audit_history(data:dict,admin=Depends(require_super_admin)):
    if data.get("confirmation") != "DELETE ALL HISTORY":
        raise HTTPException(400,"Type DELETE ALL HISTORY to confirm permanent deletion.")
    with db() as c:
        count=c.execute("SELECT COUNT(*) FROM audit_logs").fetchone()[0]
        c.execute("DELETE FROM audit_logs")
        c.execute(
            """INSERT INTO protected_security_events(admin_id,username,event,details,created_at)
               VALUES(?,?,?,?,?)""",
            (admin["id"],admin["username"],"audit_history_purged",
             f"Super Admin permanently deleted {count} activity log record(s).",now())
        )
    return {"message":"Activity history permanently deleted.","deleted_count":count}


@app.get("/api/admin/security-events")
def get_protected_security_events(limit:int=50,admin=Depends(require_super_admin)):
    limit=max(1,min(limit,200))
    with db() as c:
        return [dict(x) for x in c.execute(
            "SELECT id,username,event,details,created_at FROM protected_security_events ORDER BY id DESC LIMIT ?",
            (limit,)
        ).fetchall()]


@app.get("/api/admin/login-history")
def get_admin_login_history(limit:int=200,admin=Depends(require_super_admin)):
    limit=max(1,min(limit,500))
    with db() as c:
        return [dict(x) for x in c.execute(
            """SELECT id,admin_id,username,success,country,city,browser,device,created_at
               FROM admin_login_events ORDER BY id DESC LIMIT ?""",
            (limit,)
        ).fetchall()]

@app.delete("/api/admin/login-history")
def permanently_clear_login_history(
    data: dict,
    admin=Depends(require_super_admin)
):
    if data.get("confirmation") != "DELETE ALL LOGIN HISTORY":
        raise HTTPException(
            400,
            "Type DELETE ALL LOGIN HISTORY to confirm."
        )

    with db() as c:
        count = c.execute(
            "SELECT COUNT(*) FROM admin_login_events"
        ).fetchone()[0]

        c.execute("DELETE FROM admin_login_events")

        c.execute(
            """INSERT INTO protected_security_events
            (admin_id, username, event, details, created_at)
            VALUES (?, ?, ?, ?, ?)""",
            (
                admin["id"],
                admin["username"],
                "login_history_purged",
                f"Super Admin deleted {count} login history records.",
                now()
            )
        )

    return {
        "message": "Login history deleted successfully.",
        "deleted_count": count
    }


@app.get("/api/admin/security")
def security_status(admin=Depends(require_super_admin)):
    with db() as c:
        settings={x["key"]:x["value"] for x in c.execute("SELECT key,value FROM platform_settings")}
        return {"lockdown":lockdown_active(),"maintenance_mode":settings.get("maintenance_mode","0")=="1",
                "announcement":settings.get("announcement",""),"active_admins":c.execute("SELECT COUNT(*) FROM admins WHERE active=1").fetchone()[0]}

@app.post("/api/admin/lockdown")
def set_lockdown(enabled:bool,admin=Depends(require_super_admin)):
    with db() as c: c.execute("UPDATE security_state SET value=? WHERE key='lockdown'",("1" if enabled else "0",))
    audit(admin,"emergency_lockdown_enabled" if enabled else "emergency_lockdown_disabled","Emergency control changed")
    return {"lockdown":enabled,"message":"Emergency lockdown updated"}

@app.get("/api/theme")
def public_theme():
    """Public, read-only appearance configuration used by every visitor."""
    with db() as c:
        settings={r["key"]:r["value"] for r in c.execute(
            "SELECT key,value FROM platform_settings WHERE key IN ('global_theme','homepage_visual','community_visual','stories_visual','donate_visual')"
        ).fetchall()}
    try:
        theme=json.loads(settings.get("global_theme","{}"))
        if not isinstance(theme,dict): theme={}
    except (TypeError,ValueError): theme={}
    try:
        visual=json.loads(settings.get("homepage_visual","{}"))
        if not isinstance(visual,dict): visual={}
    except (TypeError,ValueError): visual={}
    try:
        community_visual=json.loads(settings.get("community_visual","{}"))
        if not isinstance(community_visual,dict): community_visual={}
    except (TypeError,ValueError): community_visual={}
    stories_visual=json.loads(settings.get("stories_visual","{}")) if settings.get("stories_visual") else {}
    if not isinstance(stories_visual,dict): stories_visual={}
    donate_visual=json.loads(settings.get("donate_visual","{}")) if settings.get("donate_visual") else {}
    if not isinstance(donate_visual,dict): donate_visual={}
    donate_image_url=donate_visual.get("image_url","")
    if not isinstance(donate_image_url,str): donate_image_url=""
    if donate_image_url:
        parsed=urllib.parse.urlparse(donate_image_url)
        if parsed.scheme not in ("http","https") or not parsed.netloc: donate_image_url=""
    stories_image_url=stories_visual.get("image_url","")
    if not isinstance(stories_image_url,str): stories_image_url=""
    if stories_image_url:
        parsed=urllib.parse.urlparse(stories_image_url)
        if parsed.scheme not in ("http","https") or not parsed.netloc: stories_image_url=""
    accent=theme.get("accent_color","#c9162b")
    community_image_url=community_visual.get("image_url","")
    if not isinstance(community_image_url,str): community_image_url=""
    if community_image_url:
        parsed=urllib.parse.urlparse(community_image_url)
        if parsed.scheme not in ("http","https") or not parsed.netloc: community_image_url=""
    if not isinstance(accent,str) or not re.fullmatch(r"#[0-9a-fA-F]{6}",accent): accent="#c9162b"
    image_url=visual.get("image_url","")
    if not isinstance(image_url,str): image_url=""
    mode=visual.get("mode","rotate")
    if mode not in ("rotate","fixed"): mode="rotate"
    if mode=="fixed" and image_url:
        parsed=urllib.parse.urlparse(image_url)
        if parsed.scheme not in ("http","https") or not parsed.netloc:
            image_url=""
    return {"theme":"original","mode":theme.get("mode","light") if theme.get("mode") in ("light","dark") else "light",
            "accent_color":accent,"hero_mode":mode,"hero_image_url":image_url,"community_image_url":community_image_url,"stories_image_url":stories_image_url,"donate_image_url":donate_image_url}

@app.get("/api/admin/homepage-images")
def homepage_image_history(admin=Depends(require_permission("appearance"))):
    with db() as c:
        rows=c.execute("SELECT id,image_url,created_at,changed_by FROM homepage_image_history ORDER BY id DESC LIMIT 100").fetchall()
    return [dict(x) for x in rows]

@app.delete("/api/admin/homepage-images/{image_id}")
def delete_homepage_image(image_id:int,admin=Depends(require_permission("appearance"))):
    with db() as c:
        row=c.execute("SELECT image_url FROM homepage_image_history WHERE id=?",(image_id,)).fetchone()
        if not row: raise HTTPException(404,"Saved image not found")
        c.execute("DELETE FROM homepage_image_history WHERE id=?",(image_id,))
    audit(admin,"homepage_image_deleted",f"Image history #{image_id}")
    return {"message":"Saved image removed from history"}

@app.put("/api/admin/settings")
def update_setting(data:SettingIn,admin=Depends(require_admin)):
    if data.key not in ("maintenance_mode","announcement","global_theme","homepage_visual","community_visual","stories_visual","donate_visual"):
        raise HTTPException(400,"Unsupported setting")
    if data.key in ("global_theme","homepage_visual","community_visual","stories_visual","donate_visual") and admin["role"]!="super_admin" and "appearance" not in admin.get("permissions",[]):
        raise HTTPException(403,"Appearance permission required")
    if data.key in ("maintenance_mode","announcement") and admin["role"]!="super_admin":
        raise HTTPException(403,"Super Admin permission required")
    if data.key=="maintenance_mode" and data.value not in ("0","1"):
        raise HTTPException(400,"Use 0 or 1")
    if data.key in ("global_theme","homepage_visual","community_visual","stories_visual","donate_visual"):
        try:
            value=json.loads(data.value)
            if not isinstance(value,dict): raise ValueError()
        except (TypeError,ValueError):
            raise HTTPException(400,"Appearance settings must be valid JSON")
        if data.key=="global_theme":
            mode=value.get("mode","light")
            accent=value.get("accent_color","#c9162b")
            if mode not in ("light","dark"): raise HTTPException(400,"Invalid appearance mode")
            if not isinstance(accent,str) or not re.fullmatch(r"#[0-9a-fA-F]{6}",accent):
                raise HTTPException(400,"Accent colour must be a valid hex colour")
            value={"theme":"original","mode":mode,"accent_color":accent}
        elif data.key=="homepage_visual":
            image_url=value.get("image_url","")
            if not isinstance(image_url,str) or len(image_url)>1800: raise HTTPException(400,"Invalid image URL")
            image_url=image_url.strip()
            if image_url:
                parsed=urllib.parse.urlparse(image_url)
                if parsed.scheme not in ("http","https") or not parsed.netloc:
                    raise HTTPException(400,"Please paste a valid public image URL starting with https://")
            value={"mode":"fixed","image_url":image_url}
        elif data.key in ("community_visual","stories_visual","donate_visual"):
            image_url=value.get("image_url","")
            if not isinstance(image_url,str) or len(image_url)>1800: raise HTTPException(400,"Invalid image URL")
            image_url=image_url.strip()
            if image_url:
                parsed=urllib.parse.urlparse(image_url)
                if parsed.scheme not in ("http","https") or not parsed.netloc: raise HTTPException(400,"Please paste a valid public image URL starting with https://")
            value={"image_url":image_url}
        data.value=json.dumps(value,separators=(",",":"))
    with db() as c:
        if data.key=="homepage_visual":
            old=c.execute("SELECT value FROM platform_settings WHERE key='homepage_visual'").fetchone()
            old_url=""
            if old:
                try: old_url=json.loads(old["value"]).get("image_url","")
                except Exception: old_url=""
            try: new_url=json.loads(data.value).get("image_url","")
            except Exception: new_url=""
            if old_url and old_url!=new_url:
                c.execute("INSERT OR IGNORE INTO homepage_image_history(image_url,created_at,changed_by) VALUES(?,?,?)",(old_url,now(),admin.get("username","Super Admin")))
        c.execute("INSERT INTO platform_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",(data.key,data.value))
    audit(admin,"setting_updated",data.key)
    return {"message":"Setting saved"}

@app.get("/api/admin/health")
def health(admin=Depends(require_super_admin)):
    with db() as c:
        integrity=c.execute("PRAGMA integrity_check").fetchone()[0]
        counts={"posts":c.execute("SELECT COUNT(*) FROM posts").fetchone()[0],
                "issues":c.execute("SELECT COUNT(*) FROM issues").fetchone()[0],
                "subscribers":c.execute("SELECT COUNT(*) FROM subscribers").fetchone()[0]}
    return {"api":"online","database":"healthy" if integrity=="ok" else "warning",
            "database_integrity":integrity,"counts":counts,"backup_directory":os.path.isdir(BACKUP_DIR)}

@app.get("/api/admin/backups")
def list_backups(admin=Depends(require_super_admin)):
    items=[]
    for name in sorted(os.listdir(BACKUP_DIR),reverse=True):
        if name.startswith("vwh_") and name.endswith(".db"):
            path=os.path.join(BACKUP_DIR,name)
            items.append({"name":name,"size":os.path.getsize(path),
                          "modified_at":datetime.fromtimestamp(os.path.getmtime(path),timezone.utc).isoformat()})
    return items

@app.post("/api/admin/backups")
def manual_backup(admin=Depends(require_super_admin)):
    result=create_backup("manual"); audit(admin,"backup_created",result["name"]); return result

@app.post("/api/admin/backups/{name}/restore")
def restore_backup(name:str,admin=Depends(require_super_admin)):
    if not name.startswith("vwh_") or not name.endswith(".db") or os.path.basename(name)!=name:
        raise HTTPException(400,"Invalid backup name")
    path=os.path.join(BACKUP_DIR,name)
    if not os.path.isfile(path): raise HTTPException(404,"Backup not found")
    # Verify selected backup before taking the database offline.
    with sqlite3.connect(path) as check:
        if check.execute("PRAGMA integrity_check").fetchone()[0]!="ok":
            raise HTTPException(400,"Selected backup failed integrity check")
    safety=create_backup("pre_restore")
    with sqlite3.connect(path) as source, sqlite3.connect(DB) as target:
        source.backup(target)
    # A restored backup may predate columns introduced by later releases.
    # Re-run the idempotent schema setup so the API remains compatible while
    # preserving the restored rows and applying only additive migrations.
    init_db()
    audit(admin,"database_restored",f"{name}; safety copy: {safety['name']}")
    return {"message":"Database restored. Sign in again if your session was invalidated.","safety_backup":safety["name"]}

@app.delete("/api/admin/backups/{name}")
def delete_backup(name: str, admin=Depends(require_super_admin)):
    if (
        not name.startswith("vwh_")
        or not name.endswith(".db")
        or os.path.basename(name) != name
    ):
        raise HTTPException(400, "Invalid backup name")

    path = os.path.join(BACKUP_DIR, name)

    if not os.path.isfile(path):
        raise HTTPException(404, "Backup not found")

    os.remove(path)

    audit(admin, "backup_deleted", name)

    return {"message": "Backup deleted successfully."}

# Live external news aggregation: cache is memory-only and no news items are written to SQLite.
NEWS_CACHE={"at":0.0,"items":[],"errors":[]}
NEWS_FEEDS=[
    ("Euronews","Europe & World","https://www.euronews.com/rss?format=mrss&level=theme&name=news"),
    ("European Parliament","European politics","https://www.europarl.europa.eu/rss/doc/articles/en.xml"),
    ("Amnesty International","Human rights","https://www.amnesty.org/en/rss/"),
    ("UN Geneva","Global issues","https://www.ungeneva.org/news-media/press-releases-list/rss.xml"),
]
def _xml_text(node, names):
    for name in names:
        found=node.find(name)
        if found is not None and found.text: return found.text.strip()
    # RSS/Atom namespace-tolerant fallback
    for child in list(node):
        if child.tag.split("}")[-1].lower() in [n.lower() for n in names] and child.text:
            return child.text.strip()
    return ""
def _fetch_news_feed(source,category,url):
    req=urllib.request.Request(url,headers={"User-Agent":"VoiceWithHopeNewsReader/1.0 (+publisher attribution; RSS reader)"})
    with urllib.request.urlopen(req,timeout=8) as response:
        raw=response.read(1_500_000)
    root=ET.fromstring(raw)
    entries=[]
    for node in root.iter():
        tag=node.tag.split("}")[-1].lower()
        if tag not in ("item","entry"): continue
        title=_xml_text(node,["title"])
        link=_xml_text(node,["link"])
        if not link:
            for child in list(node):
                if child.tag.split("}")[-1].lower()=="link":
                    link=child.attrib.get("href","")
                    if link: break
        published=_xml_text(node,["pubDate","published","updated","date"])
        description=_xml_text(node,["description","summary","content"])
        if title and link.startswith(("https://","http://")):
            entries.append({"title":title[:300],"url":link,"source":source,"category":category,
                            "published_at":published[:100],"summary":re.sub("<[^>]+>"," ",description)[:280].strip()})
        if len(entries)>=12: break
    return entries

SOCIAL_PULSE_CACHE={"at":0.0,"data":None}
SOCIAL_PULSE_CACHE_LOCK=threading.Lock()

def _social_settings():
    with db() as c:
        rows={r["key"]:r["value"] for r in c.execute(
            "SELECT key,value FROM platform_settings WHERE key IN ('social_pulse_enabled','social_bluesky_enabled','social_mastodon_enabled')"
        ).fetchall()}
    return {"enabled":rows.get("social_pulse_enabled","1")=="1",
            "bluesky_enabled":rows.get("social_bluesky_enabled","1")=="1",
            "mastodon_enabled":rows.get("social_mastodon_enabled","1")=="1"}

def _social_json(url):
    request=urllib.request.Request(url,headers={"User-Agent":"VoiceWithHope/1.0","Accept":"application/json"})
    with urllib.request.urlopen(request,timeout=10) as response:
        return json.loads(response.read(1_500_000).decode("utf-8"))

def _fetch_bluesky_posts():
    terms=[x.strip() for x in os.getenv("BLUESKY_PULSE_TERMS","human rights,climate justice,social justice,world peace,press freedom,education access").split(",") if len(x.strip())>=3]
    items=[]
    for term in terms[:8]:
        params=urllib.parse.urlencode({"q":term,"limit":10,"sort":"latest"})
        payload=_social_json("https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts?"+params)
        for post in payload.get("posts",[]):
            record=post.get("record") or {}; author=post.get("author") or {}
            uri=post.get("uri",""); rkey=uri.rsplit("/",1)[-1]; handle=author.get("handle","")
            text_value=(record.get("text") or "").strip()
            if not text_value or not handle or not rkey: continue
            items.append({"id":"bluesky:"+uri,"source":"Bluesky","username":handle,
                "name":author.get("displayName") or handle,"text":text_value[:1200],
                "created_at":record.get("createdAt") or post.get("indexedAt"),
                "url":f"https://bsky.app/profile/{urllib.parse.quote(handle,safe='')}/post/{urllib.parse.quote(rkey,safe='')}",
                "likes":int(post.get("likeCount") or 0),"replies":int(post.get("replyCount") or 0),
                "reposts":int(post.get("repostCount") or 0)})
    return items

def _fetch_mastodon_posts():
    instance=os.getenv("MASTODON_INSTANCE","mastodon.social").strip().lower()
    if not re.fullmatch(r"[a-z0-9.-]{1,190}",instance) or instance.startswith(".") or ".." in instance:
        raise ValueError("MASTODON_INSTANCE must be a hostname such as mastodon.social")
    tags=[x.strip().lstrip("#") for x in os.getenv("MASTODON_PULSE_TAGS","HumanRights,ClimateJustice,SocialJustice,WorldPeace").split(",")
          if re.fullmatch(r"[A-Za-z0-9_]{2,50}",x.strip().lstrip("#"))]
    items=[]
    for tag in tags[:8]:
        payload=_social_json(f"https://{instance}/api/v1/timelines/tag/{urllib.parse.quote(tag,safe='')}?limit=20")
        for post in payload if isinstance(payload,list) else []:
            account=post.get("account") or {}
            text_value=re.sub(r"<[^>]*>"," ",post.get("content",""))
            text_value=re.sub(r"\s+"," ",text_value).strip()
            url=post.get("url") or post.get("uri")
            if not text_value or not url or not str(url).startswith("https://"): continue
            items.append({"id":"mastodon:"+str(post.get("id","")),"source":"Mastodon",
                "username":account.get("acct",""),"name":account.get("display_name") or account.get("acct",""),
                "text":text_value[:1200],"created_at":post.get("created_at"),"url":url,
                "likes":int(post.get("favourites_count") or 0),"replies":int(post.get("replies_count") or 0),
                "reposts":int(post.get("reblogs_count") or 0)})
    return items

@app.get("/api/social/pulse")
def social_pulse():
    settings=_social_settings()
    if not settings["enabled"]:
        return {"enabled":False,"items":[],"message":"Community Pulse is currently disabled by the platform administrator."}
    if not settings["bluesky_enabled"] and not settings["mastodon_enabled"]:
        return {"enabled":True,"items":[],"message":"Both social sources are currently switched off."}
    with SOCIAL_PULSE_CACHE_LOCK:
        if SOCIAL_PULSE_CACHE["data"] is not None and time.time()-SOCIAL_PULSE_CACHE["at"]<120:
            cached=dict(SOCIAL_PULSE_CACHE["data"])
            cached["sources"]={k:settings[k] for k in ("bluesky_enabled","mastodon_enabled")}
            return cached
    items=[]; errors=[]
    if settings["bluesky_enabled"]:
        try: items.extend(_fetch_bluesky_posts())
        except Exception: errors.append("Bluesky temporarily unavailable")
    if settings["mastodon_enabled"]:
        try: items.extend(_fetch_mastodon_posts())
        except Exception: errors.append("Mastodon temporarily unavailable")
    unique={x["url"]:x for x in items}
    items=list(unique.values())
    items.sort(key=lambda x:x.get("created_at") or "",reverse=True)
    result={"enabled":True,"items":items[:24],"updated_at":now(),
            "sources":{k:settings[k] for k in ("bluesky_enabled","mastodon_enabled")},
            "errors":errors,"message":"No matching public posts are available right now." if not items else ""}
    with SOCIAL_PULSE_CACHE_LOCK: SOCIAL_PULSE_CACHE.update({"at":time.time(),"data":result})
    return result

@app.get("/api/admin/social-settings")
def get_social_settings(admin=Depends(require_permission("social"))):
    return _social_settings()

@app.put("/api/admin/social-settings")
def update_social_settings(data: dict, admin=Depends(require_permission("social"))):
    allowed={"enabled":"social_pulse_enabled","bluesky_enabled":"social_bluesky_enabled","mastodon_enabled":"social_mastodon_enabled"}
    if not data or any(k not in allowed or not isinstance(v,bool) for k,v in data.items()):
        raise HTTPException(400,"Provide valid boolean social-feed settings.")
    with db() as c:
        for key,value in data.items():
            c.execute("INSERT INTO platform_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                      (allowed[key],"1" if value else "0"))
    with SOCIAL_PULSE_CACHE_LOCK: SOCIAL_PULSE_CACHE.update({"at":0.0,"data":None})
    audit(admin,"social_feed_settings_updated",", ".join(f"{k}={'on' if v else 'off'}" for k,v in data.items()))
    return _social_settings()

# Hope AI uses the supplied 1,800-entry knowledge base as its grounded reference.
HOPE_AI_KB_PATH = os.getenv("HOPE_AI_KNOWLEDGE_BASE", os.path.join(BASE_DIR, "hope_ai_knowledge_base.json"))
HOPE_AI_KB_CACHE = {"mtime": None, "items": []}

def _load_hope_ai_kb():
    try:
        mtime=os.path.getmtime(HOPE_AI_KB_PATH)
        if HOPE_AI_KB_CACHE["mtime"] != mtime:
            with open(HOPE_AI_KB_PATH, "r", encoding="utf-8") as f:
                data=json.load(f)
            items=data.get("items", []) if isinstance(data,dict) else []
            HOPE_AI_KB_CACHE["items"]=[x for x in items if isinstance(x,dict) and isinstance(x.get("question"),str) and isinstance(x.get("answer"),str)]
            HOPE_AI_KB_CACHE["mtime"]=mtime
        return HOPE_AI_KB_CACHE["items"]
    except (OSError, ValueError, TypeError):
        return []

def _hope_ai_normalize(value):
    value=unicodedata.normalize("NFKC", str(value or "")).casefold()
    value="".join(ch if ch.isalnum() else " " for ch in value)
    return " ".join(value.split())

def _hope_ai_retrieve(question, items, limit=8):
    q=_hope_ai_normalize(question)
    if not q: return []
    stop_words={"a","an","and","are","as","at","be","can","do","does","for","from","how","i","in","is","it","me","my","of","on","or","please","the","to","what","when","where","who","why","with","you","your"}
    q_tokens={token for token in q.split() if token not in stop_words}
    scored=[]
    for item in items:
        candidate=_hope_ai_normalize(item.get("question", ""))
        if not candidate: continue
        tokens={token for token in candidate.split() if token not in stop_words}
        overlap=len(q_tokens & tokens)/max(1,len(q_tokens | tokens))
        seq=difflib.SequenceMatcher(None,q,candidate).ratio()
        # Down-weight raw string similarity; prioritize meaningful shared terms.
        score=max(seq*0.75, overlap*1.5)
        if q==candidate: score=1.0
        if score>=0.35:
            scored.append((score,item))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    if not scored or scored[0][0] < 0.55:
        return []
    return [item for _,item in scored[:limit]]

def _hope_ai_enabled():
    with db() as c:
        row=c.execute("SELECT value FROM platform_settings WHERE key='hope_ai_enabled'").fetchone()
    return bool(row and row["value"] == "1")

@app.get("/api/hope-ai/status")
def hope_ai_status():
    return {"enabled": _hope_ai_enabled()}

@app.get("/api/admin/hope-ai-settings")
def get_hope_ai_settings(admin=Depends(require_super_admin)):
    kb_items = _load_hope_ai_kb()
    return {"enabled": _hope_ai_enabled(), "configured": bool(kb_items),
            "knowledge_base_questions": len(kb_items), "mode": "offline"}


@app.put("/api/admin/hope-ai-settings")
def update_hope_ai_settings(data: dict, admin=Depends(require_super_admin)):
    enabled = data.get("enabled")
    if not isinstance(enabled, bool) or set(data.keys()) != {"enabled"}:
        raise HTTPException(400, "Provide only a boolean enabled setting.")
    if enabled and not _load_hope_ai_kb():
        raise HTTPException(503, "Hope AI knowledge base is missing or invalid.")
    with db() as c:
        c.execute("INSERT INTO platform_settings(key,value) VALUES('hope_ai_enabled',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                  ("1" if enabled else "0",))
    audit(admin, "hope_ai_toggled", "Hope AI " + ("enabled" if enabled else "disabled"))
    return {"enabled": enabled, "configured": bool(_load_hope_ai_kb()),
            "knowledge_base_questions": len(_load_hope_ai_kb()), "mode": "offline"}


def _hope_ai_answer_offline(question, retrieved):
    if not retrieved:
        return "I couldn't find a reliable answer in my offline knowledge base. Could you rephrase your question?"
    primary = (retrieved[0].get("answer") or "").strip()
    if not primary:
        return "I couldn't find a reliable answer in my offline knowledge base. Could you rephrase your question?"
    q_tokens = set(_hope_ai_normalize(question).split())
    for item in retrieved[1:4]:
        candidate_tokens = set(_hope_ai_normalize(item.get("question", "")).split())
        overlap = len(q_tokens & candidate_tokens) / max(1, len(q_tokens | candidate_tokens))
        related_answer = (item.get("answer") or "").strip()
        if overlap >= 0.18 and related_answer and related_answer.casefold() != primary.casefold():
            return primary.rstrip() + " " + related_answer.lstrip()
    return primary


@app.post("/api/hope-ai/chat")
def hope_ai_chat(data: HopeAIChatRequest, request: Request):
    if not _hope_ai_enabled():
        raise HTTPException(503, "Hope AI is currently turned off.")
    now_ts = time.time()
    with HOPE_AI_RATE_LOCK:
        if now_ts - HOPE_AI_RATE["window"] >= 60:
            HOPE_AI_RATE.update({"window": now_ts, "count": 0})
        HOPE_AI_RATE["count"] += 1
        if HOPE_AI_RATE["count"] > 30:
            raise HTTPException(429, "Please wait a moment before sending another message.")
    question = data.message.strip()
    if not question:
        raise HTTPException(422, "Enter a question first.")
    kb_items = _load_hope_ai_kb()
    if not kb_items:
        raise HTTPException(503, "Hope AI knowledge base is unavailable.")
    retrieved = _hope_ai_retrieve(question, kb_items, limit=8)
    return {"answer": _hope_ai_answer_offline(question, retrieved),
            "mode": "offline", "sources_used": len(retrieved)}


@app.get("/api/news/live")
def live_news(category:str="all",refresh:bool=False):
    # Fetch external RSS only; memory cache avoids repeated upstream requests and is never persisted.
    if refresh or time.time()-NEWS_CACHE["at"]>300:
        from concurrent.futures import ThreadPoolExecutor, as_completed
        items=[]; errors=[]
        with ThreadPoolExecutor(max_workers=4) as pool:
            futures={pool.submit(_fetch_news_feed,*feed):feed[0] for feed in NEWS_FEEDS}
            for future in as_completed(futures):
                try: items.extend(future.result())
                except Exception as exc: errors.append(futures[future])
        # Keep publisher-supplied timestamps and avoid duplicate URLs.
        unique={x["url"]:x for x in items}
        NEWS_CACHE.update({"at":time.time(),"items":list(unique.values()),"errors":errors})
    items=NEWS_CACHE["items"]
    key=category.strip().lower()
    if key not in ("all","trending","politics","europe","human-rights","global-issues"):
        raise HTTPException(400,"Unsupported news category")
    if key in ("politics","europe"):
        items=[x for x in items if x["category"] in ("European politics","Europe & World")]
    elif key=="human-rights":
        items=[x for x in items if x["category"]=="Human rights"]
    elif key=="global-issues":
        items=[x for x in items if x["category"] in ("Global issues","Human rights")]
    return {"items":items[:40],"updated_at":datetime.fromtimestamp(NEWS_CACHE["at"],timezone.utc).isoformat() if NEWS_CACHE["at"] else None,
            "cache_seconds":300,"errors":NEWS_CACHE["errors"],
            "storage":"External RSS items are fetched on request and held in temporary memory cache only; they are not stored in the Voice With Hope database.",
            "note":"Headlines and summaries belong to their publishers. Open the source for full reporting; social posts are not included as verified news."}


@app.get("/api/admin/reports")
def reports(admin=Depends(require_permission("reports"))):
    with db() as c:
        return {"generated_at":now(),"content":{"posts":c.execute("SELECT COUNT(*) FROM posts").fetchone()[0],
                "issues_total":c.execute("SELECT COUNT(*) FROM issues").fetchone()[0],
                "issues_pending":c.execute("SELECT COUNT(*) FROM issues WHERE status='pending'").fetchone()[0],
                "subscribers":c.execute("SELECT COUNT(*) FROM subscribers").fetchone()[0]},
                "traffic":c.execute("SELECT COUNT(*) FROM analytics_events").fetchone()[0]}



# Broadcast management: admin writes are authenticated; public endpoints expose only live,
@app.get("/api/ads/active")
def public_active_ads():
    with db() as c:
        rows=c.execute("SELECT id,title,description,image_url,target_url,placement FROM ads WHERE active=1 ORDER BY id DESC LIMIT 8").fetchall()
    return {"items":[dict(x) for x in rows]}

@app.post("/api/ads/{ad_id}/impression")
def ad_impression(ad_id:int,request:Request):
    limit_public_write(request,"ad_impression",maximum=120,window=60)
    with db() as c:
        cur=c.execute("UPDATE ads SET impressions=impressions+1 WHERE id=? AND active=1",(ad_id,))
        if not cur.rowcount: raise HTTPException(404,"Active ad campaign not found")
    return {"ok":True}

@app.post("/api/ads/{ad_id}/click")
def ad_click(ad_id:int,request:Request):
    limit_public_write(request,"ad_click",maximum=30,window=60)
    with db() as c:
        cur=c.execute("UPDATE ads SET clicks=clicks+1 WHERE id=? AND active=1",(ad_id,))
        if not cur.rowcount: raise HTTPException(404,"Active ad campaign not found")
    return {"ok":True}

@app.get("/api/admin/ads")
def admin_ads(admin=Depends(require_super_admin)):
    with db() as c: return [dict(x) for x in c.execute("SELECT * FROM ads ORDER BY id DESC").fetchall()]

def _validate_ad(data:AdIn):
    if data.placement not in ("home","news","stories"): raise HTTPException(422,"Invalid ad placement")
    for value,name in ((data.image_url,"Image URL"),(data.target_url,"Destination URL")):
        u=urllib.parse.urlparse(value.strip())
        if u.scheme!="https" or not u.netloc: raise HTTPException(422,f"{name} must be a public HTTPS URL")
    return data

@app.post("/api/admin/ads")
def create_ad(data:AdIn,admin=Depends(require_super_admin)):
    _validate_ad(data); stamp=now()
    with db() as c:
        cur=c.execute("INSERT INTO ads(title,description,image_url,target_url,placement,active,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
            (data.title.strip(),data.description.strip(),data.image_url.strip(),data.target_url.strip(),data.placement,int(data.active),stamp,stamp))
        ad_id=cur.lastrowid
    audit(admin,"ad_created",f"Ad #{ad_id}: {data.title}")
    return {"id":ad_id,"message":"Ad campaign saved"}

@app.put("/api/admin/ads/{ad_id}")
def update_ad(ad_id:int,data:AdIn,admin=Depends(require_super_admin)):
    _validate_ad(data)
    with db() as c:
        cur=c.execute("UPDATE ads SET title=?,description=?,image_url=?,target_url=?,placement=?,active=?,updated_at=? WHERE id=?",
            (data.title.strip(),data.description.strip(),data.image_url.strip(),data.target_url.strip(),data.placement,int(data.active),now(),ad_id))
        if not cur.rowcount: raise HTTPException(404,"Ad campaign not found")
    audit(admin,"ad_updated",f"Ad #{ad_id}")
    return {"message":"Ad campaign updated"}

@app.delete("/api/admin/ads/{ad_id}")
def delete_ad(ad_id:int,admin=Depends(require_super_admin)):
    with db() as c:
        cur=c.execute("DELETE FROM ads WHERE id=?",(ad_id,))
        if not cur.rowcount: raise HTTPException(404,"Ad campaign not found")
    audit(admin,"ad_deleted",f"Ad #{ad_id}")
    return {"message":"Ad campaign deleted"}

# scheduled and ended broadcasts. Existing tables and records are left untouched.
def _normalize_broadcast_datetime(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            # Treat timezone-naive API values as local server time, then store UTC.
            parsed = parsed.astimezone()
        return parsed.astimezone(timezone.utc).isoformat()
    except (TypeError, ValueError):
        raise HTTPException(422, "Invalid schedule date/time. Please choose a valid date and time.")

def _validate_optional_https_url(value, field_name, required=False):
    value = (value or "").strip()
    if not value:
        if required:
            raise HTTPException(422, f"{field_name} is required.")
        return ""
    parsed = urllib.parse.urlparse(value)
    if parsed.scheme != "https" or not parsed.netloc:
        raise HTTPException(422, f"{field_name} must be a valid HTTPS URL.")
    return value

def _youtube_embed_url(value, provider):
    value = (value or "").strip()
    if provider != "youtube" or not value:
        return value
    parsed = urllib.parse.urlparse(value)
    host = (parsed.hostname or "").lower()
    video_id = ""
    if host == "youtu.be":
        video_id = parsed.path.strip("/").split("/")[0]
    elif host.endswith("youtube.com") or host.endswith("youtube-nocookie.com"):
        if parsed.path == "/watch":
            video_id = urllib.parse.parse_qs(parsed.query).get("v", [""])[0]
        elif parsed.path.startswith(("/live/", "/shorts/", "/embed/")):
            parts = [p for p in parsed.path.split("/") if p]
            if len(parts) >= 2:
                video_id = parts[-1]
    if video_id and not parsed.path.startswith("/embed/"):
        if not re.fullmatch(r"[A-Za-z0-9_-]{6,20}", video_id):
            raise HTTPException(422, "The YouTube video/live ID is invalid.")
        return f"https://www.youtube-nocookie.com/embed/{video_id}"
    if host.endswith("youtube-nocookie.com") and parsed.path.startswith("/embed/"):
        return value
    if host.endswith("youtube.com") and parsed.path.startswith("/embed/"):
        return value
    raise HTTPException(422, "For YouTube, provide a valid YouTube watch, live, shorts, youtu.be, or embed URL.")

def _broadcast_payload(data: BroadcastIn):
    provider = data.provider.strip().lower()
    if provider not in ("youtube", "twitch", "facebook", "vimeo", "x", "news", "custom", "direct"):
        raise HTTPException(422, "Unsupported broadcast provider. Choose YouTube, Twitch, Facebook, Vimeo, X, News website, or Custom embed.")
    mode = data.mode.strip().lower()
    if mode not in ("external", "direct", "camera"):
        raise HTTPException(422, "Broadcast mode must be external or direct.")
    embed_url = _youtube_embed_url(data.embed_url, provider) if mode == "external" else ""
    if mode == "external":
        embed_url = _validate_optional_https_url(embed_url, "Provider embed URL", required=True)
    playback_url = (data.playback_url or "").strip() if mode == "direct" else ""
    if playback_url and playback_url.startswith("/uploads/"):
        if not re.fullmatch(r"/uploads/[A-Za-z0-9_.-]+",playback_url): raise HTTPException(422,"Invalid uploaded video path")
    elif playback_url:
        playback_url = _validate_optional_https_url(playback_url, "Playback URL")
    thumbnail_url = _validate_optional_https_url(data.thumbnail_url, "Thumbnail URL")
    recording_url = _validate_optional_https_url(data.recording_url, "Recording URL")
    scheduled_at = _normalize_broadcast_datetime(data.scheduled_at)
    ends_at = _normalize_broadcast_datetime(data.ends_at)
    if ends_at and not scheduled_at:
        raise HTTPException(422, "Set a start date/time before setting an automatic end time.")
    if ends_at and scheduled_at and ends_at <= scheduled_at:
        raise HTTPException(422, "The automatic end time must be later than the start time.")
    if mode == "direct" and not playback_url:
        raise HTTPException(422, "Upload a recorded video or provide a playback URL for a video premiere.")
    if mode == "camera":
        embed_url=""
        playback_url=""
    return {
        "title": data.title.strip(),
        "description": data.description.strip(),
        "mode": mode,
        "provider": provider,
        "embed_url": embed_url,
        "playback_url": playback_url,
        "thumbnail_url": thumbnail_url,
        "scheduled_at": scheduled_at,
        "ends_at": ends_at,
        "recording_url": recording_url,
        "chat_enabled": int(data.chat_enabled),
    }

def _broadcast_dict(row):
    item = dict(row)
    item["chat_enabled"] = bool(item.get("chat_enabled"))
    return item

@app.post("/api/admin/broadcasts/upload-video")
async def upload_broadcast_video(file:UploadFile=File(...),admin=Depends(require_permission("broadcasts"))):
    block_if_locked()
    allowed={"video/mp4":".mp4","video/webm":".webm","video/ogg":".ogv","video/quicktime":".mov"}
    ext=allowed.get((file.content_type or "").lower())
    if not ext: raise HTTPException(415,"Upload an MP4, WebM, OGG or MOV video file")
    name=f"broadcast_{uuid.uuid4().hex}{ext}"
    destination=os.path.join(UPLOAD_DIR,name)
    total=0; first=b""
    try:
        with open(destination,"wb") as out:
            while True:
                chunk=await file.read(1024*1024)
                if not chunk: break
                if not first: first=chunk[:32]
                total+=len(chunk)
                if total>300*1024*1024: raise HTTPException(413,"Video must be 300 MB or smaller")
                out.write(chunk)
        valid=(file.content_type=="video/mp4" and len(first)>=12 and first[4:8]==b"ftyp") or (file.content_type=="video/quicktime" and len(first)>=12 and first[4:8]==b"ftyp") or (file.content_type=="video/webm" and first.startswith(b"\x1aE\xdf\xa3")) or (file.content_type=="video/ogg" and first.startswith(b"OggS"))
        if not valid: raise HTTPException(415,"The uploaded file does not match its declared video format")
    except Exception:
        if os.path.exists(destination): os.remove(destination)
        raise
    finally:
        await file.close()
    audit(admin,"broadcast_video_uploaded",f"{name} ({total} bytes)")
    return {"url":f"/uploads/{name}","size":total,"message":"Video uploaded. It will play as a synchronized scheduled premiere when you start the broadcast."}

# Lightweight WebRTC peer-to-peer signalling for local/small-group camera broadcasts.
# A TURN relay is required for reliable connections across restrictive networks.
_SIGNAL_ROOMS={}
_CAMERA_TICKETS={}
@app.post("/api/admin/broadcasts/{broadcast_id}/camera-ticket")
def create_camera_ticket(broadcast_id:int,admin=Depends(require_permission("broadcasts"))):
    with db() as c: row=c.execute("SELECT status,mode FROM broadcasts WHERE id=?",(broadcast_id,)).fetchone()
    if not row or row["status"]!="live" or row["mode"]!="camera": raise HTTPException(409,"Start the camera broadcast before connecting the camera")
    ticket=secrets.token_urlsafe(24)
    _CAMERA_TICKETS[ticket]={"broadcast_id":broadcast_id,"admin_id":admin["id"],"expires":time.time()+60}
    # Expire old tickets opportunistically.
    for key,value in list(_CAMERA_TICKETS.items()):
        if value["expires"]<time.time(): _CAMERA_TICKETS.pop(key,None)
    return {"ticket":ticket,"expires_in":60}
@app.websocket("/api/broadcasts/{broadcast_id}/signal")
async def broadcast_signal(websocket:WebSocket,broadcast_id:int,role:str="viewer",peer_id:str="",ticket:str=""):
    if role not in ("viewer","broadcaster"):
        await websocket.close(code=4400); return
    with db() as c: row=c.execute("SELECT status,mode FROM broadcasts WHERE id=?",(broadcast_id,)).fetchone()
    if not row or row["status"]!="live" or row["mode"]!="camera":
        await websocket.close(code=4404); return
    if role=="broadcaster":
        grant=_CAMERA_TICKETS.pop(ticket,None)
        if not grant or grant["broadcast_id"]!=broadcast_id or grant["expires"]<time.time():
            await websocket.close(code=4401); return
    if not peer_id: peer_id=secrets.token_hex(12)
    if not re.fullmatch(r"[A-Za-z0-9_-]{8,80}",peer_id):
        await websocket.close(code=4400); return
    await websocket.accept()
    room=_SIGNAL_ROOMS.setdefault(broadcast_id,{"broadcaster":None,"viewers":{}})
    if role=="broadcaster":
        old=room.get("broadcaster")
        if old and old is not websocket:
            try: await old.close(code=4409)
            except Exception: pass
        room["broadcaster"]=websocket
        for viewer_id in list(room["viewers"].keys()):
            try: await websocket.send_json({"type":"viewer_joined","peer_id":viewer_id})
            except Exception: pass
    else:
        if len(room["viewers"])>=30:
            await websocket.close(code=4429); return
        room["viewers"][peer_id]=websocket
        broadcaster=room.get("broadcaster")
        if broadcaster:
            try: await broadcaster.send_json({"type":"viewer_joined","peer_id":peer_id})
            except Exception: pass
    try:
        while True:
            message=await websocket.receive_json()
            kind=message.get("type")
            if kind not in ("offer","answer","ice","viewer_ready"): continue
            target_id=message.get("peer_id","")
            if role=="broadcaster":
                target=room["viewers"].get(target_id)
            else:
                target=room.get("broadcaster")
            if target:
                payload={"type":kind,"peer_id":peer_id if role=="viewer" else target_id,"data":message.get("data")}
                try: await target.send_json(payload)
                except Exception: pass
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        if role=="broadcaster":
            if room.get("broadcaster") is websocket:
                room["broadcaster"]=None
                for viewer in list(room["viewers"].values()):
                    try: await viewer.send_json({"type":"broadcaster_left"})
                    except Exception: pass
        else:
            room["viewers"].pop(peer_id,None)
            broadcaster=room.get("broadcaster")
            if broadcaster:
                try: await broadcaster.send_json({"type":"viewer_left","peer_id":peer_id})
                except Exception: pass
        if not room.get("broadcaster") and not room.get("viewers"):
            _SIGNAL_ROOMS.pop(broadcast_id,None)

@app.get("/api/broadcasts")
def public_broadcasts():
    with db() as c:
        rows = c.execute(
            "SELECT * FROM broadcasts WHERE status IN ('scheduled','ended') ORDER BY "
            "CASE WHEN status='scheduled' THEN 0 ELSE 1 END, scheduled_at DESC, id DESC LIMIT 50"
        ).fetchall()
    return {"items": [_broadcast_dict(x) for x in rows]}

@app.get("/api/broadcasts/current")
def current_broadcast():
    with db() as c:
        rows = c.execute(
            "SELECT * FROM broadcasts WHERE status='live' ORDER BY started_at DESC, id DESC LIMIT 5"
        ).fetchall()
    items = [_broadcast_dict(row) for row in rows]
    # Keep the legacy `broadcast` key for older frontend versions.
    return {"broadcast": items[0] if items else None, "broadcasts": items, "limit": 5}

@app.get("/api/admin/broadcasts")
def admin_broadcasts(admin=Depends(require_permission("broadcasts"))):
    with db() as c:
        rows = c.execute("SELECT * FROM broadcasts ORDER BY id DESC").fetchall()
    return {"items": [_broadcast_dict(x) for x in rows]}

@app.post("/api/admin/broadcasts")
def create_broadcast(data: BroadcastIn, admin=Depends(require_permission("broadcasts"))):
    block_if_locked()
    payload = _broadcast_payload(data)
    status = "scheduled" if payload["scheduled_at"] else "draft"
    timestamp = now()
    with db() as c:
        cur = c.execute(
            """INSERT INTO broadcasts
            (title,description,mode,provider,embed_url,playback_url,thumbnail_url,
             scheduled_at,ends_at,recording_url,chat_enabled,status,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (payload["title"],payload["description"],payload["mode"],payload["provider"],
             payload["embed_url"],payload["playback_url"],payload["thumbnail_url"],
             payload["scheduled_at"],payload["ends_at"],payload["recording_url"],payload["chat_enabled"],
             status,timestamp,timestamp)
        )
        row = c.execute("SELECT * FROM broadcasts WHERE id=?", (cur.lastrowid,)).fetchone()
    audit(admin, "broadcast_created", payload["title"])
    return {"message":"Broadcast created","broadcast":_broadcast_dict(row)}

@app.put("/api/admin/broadcasts/{broadcast_id}")
def update_broadcast(broadcast_id: int, data: BroadcastIn, admin=Depends(require_permission("broadcasts"))):
    block_if_locked()
    payload = _broadcast_payload(data)
    timestamp = now()
    with db() as c:
        existing = c.execute("SELECT status,started_at,ended_at FROM broadcasts WHERE id=?", (broadcast_id,)).fetchone()
        if not existing:
            raise HTTPException(404, "Broadcast not found")
        status = existing["status"]
        if status == "draft" and payload["scheduled_at"]:
            status = "scheduled"
        elif status == "scheduled" and not payload["scheduled_at"]:
            status = "draft"
        c.execute(
            """UPDATE broadcasts SET title=?,description=?,mode=?,provider=?,embed_url=?,
            playback_url=?,thumbnail_url=?,scheduled_at=?,ends_at=?,recording_url=?,chat_enabled=?,
            status=?,updated_at=? WHERE id=?""",
            (payload["title"],payload["description"],payload["mode"],payload["provider"],
             payload["embed_url"],payload["playback_url"],payload["thumbnail_url"],
             payload["scheduled_at"],payload["ends_at"],payload["recording_url"],payload["chat_enabled"],
             status,timestamp,broadcast_id)
        )
        row = c.execute("SELECT * FROM broadcasts WHERE id=?", (broadcast_id,)).fetchone()
    audit(admin, "broadcast_updated", f"Broadcast #{broadcast_id}")
    return {"message":"Broadcast updated","broadcast":_broadcast_dict(row)}

@app.post("/api/admin/broadcasts/{broadcast_id}/live")
def start_broadcast(broadcast_id: int, admin=Depends(require_permission("broadcasts"))):
    block_if_locked()
    timestamp = now()
    with db() as c:
        row = c.execute("SELECT id,status FROM broadcasts WHERE id=?", (broadcast_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Broadcast not found")
        was_live = row["status"] == "live"
        if row["status"] != "live":
            live_count = c.execute("SELECT COUNT(*) FROM broadcasts WHERE status='live'").fetchone()[0]
            if live_count >= 5:
                raise HTTPException(409, "Maximum 5 broadcasts can be live at the same time. End one before starting another.")
        c.execute(
            "UPDATE broadcasts SET status='live',started_at=?,ended_at=NULL,updated_at=? WHERE id=?",
            (timestamp,timestamp,broadcast_id)
        )
        result = c.execute("SELECT * FROM broadcasts WHERE id=?", (broadcast_id,)).fetchone()
    audit(admin, "broadcast_started", f"Broadcast #{broadcast_id}")
    notification = {"recipients": 0, "sent": 0, "failed": 0, "configured": False}
    if not was_live:
        notification = send_broadcast_live_notifications(_broadcast_dict(result))
    return {"message":"Broadcast is now marked live","broadcast":_broadcast_dict(result),
            "email_notifications": notification,
            "email_note": "Configure SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, SMTP_FROM and PUBLIC_API_URL in backend/.env."}

@app.post("/api/admin/broadcasts/{broadcast_id}/end")
def end_broadcast(broadcast_id: int, admin=Depends(require_permission("broadcasts"))):
    block_if_locked()
    timestamp = now()
    with db() as c:
        row = c.execute("SELECT id FROM broadcasts WHERE id=?", (broadcast_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Broadcast not found")
        c.execute(
            "UPDATE broadcasts SET status='ended',ended_at=?,updated_at=? WHERE id=?",
            (timestamp,timestamp,broadcast_id)
        )
        result = c.execute("SELECT * FROM broadcasts WHERE id=?", (broadcast_id,)).fetchone()
    audit(admin, "broadcast_ended", f"Broadcast #{broadcast_id}")
    return {"message":"Broadcast ended","broadcast":_broadcast_dict(result)}

@app.post("/api/admin/broadcasts/{broadcast_id}/schedule")
def schedule_broadcast(broadcast_id: int, request_data: dict, admin=Depends(require_permission("broadcasts"))):
    block_if_locked()
    scheduled_at = _normalize_broadcast_datetime(request_data.get("scheduled_at"))
    if not scheduled_at:
        raise HTTPException(422, "A valid scheduled_at date/time is required.")
    timestamp = now()
    with db() as c:
        row = c.execute("SELECT id,status,ends_at FROM broadcasts WHERE id=?", (broadcast_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Broadcast not found")
        if row["ends_at"] and row["ends_at"] <= scheduled_at:
            raise HTTPException(422, "The automatic end time must be later than the new start time.")
        if row["status"] == "live":
            raise HTTPException(409, "End the live broadcast before rescheduling it.")
        c.execute(
            "UPDATE broadcasts SET status='scheduled',scheduled_at=?,updated_at=? WHERE id=?",
            (scheduled_at,timestamp,broadcast_id)
        )
        result = c.execute("SELECT * FROM broadcasts WHERE id=?", (broadcast_id,)).fetchone()
    audit(admin, "broadcast_scheduled", f"Broadcast #{broadcast_id}")
    return {"message":"Broadcast scheduled","broadcast":_broadcast_dict(result)}


# Cloudflare Cron Trigger calls this endpoint once per minute.
# Keep the scheduler secret in backend/.env and as a Cloudflare Worker secret.
def _run_broadcast_schedule():
    timestamp = now()
    ended_ids = []
    started_ids = []
    # BEGIN IMMEDIATE serializes local and remote scheduler runs.
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        due_to_end = c.execute(
            "SELECT id FROM broadcasts WHERE status='live' AND ends_at IS NOT NULL AND ends_at <= ? ORDER BY ends_at ASC, id ASC",
            (timestamp,)
        ).fetchall()
        for item in due_to_end:
            c.execute("UPDATE broadcasts SET status='ended', ended_at=?, updated_at=? WHERE id=? AND status='live'",
                      (timestamp, timestamp, item["id"]))
            if c.execute("SELECT changes()").fetchone()[0]: ended_ids.append(item["id"])
        live_count = c.execute("SELECT COUNT(*) FROM broadcasts WHERE status='live'").fetchone()[0]
        free_slots = max(0, 5-live_count)
        if free_slots:
            due_rows = c.execute(
                "SELECT id FROM broadcasts WHERE status='scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ? ORDER BY scheduled_at ASC, id ASC LIMIT ?",
                (timestamp, free_slots)
            ).fetchall()
            for due in due_rows:
                c.execute("UPDATE broadcasts SET status='live', started_at=?, ended_at=NULL, updated_at=? WHERE id=? AND status='scheduled'",
                          (timestamp, timestamp, due["id"]))
                if c.execute("SELECT changes()").fetchone()[0]: started_ids.append(due["id"])
    for broadcast_id in ended_ids:
        audit({"id":None,"username":"schedule-worker"},"broadcast_auto_ended",f"Broadcast #{broadcast_id}")
    for broadcast_id in started_ids:
        audit({"id":None,"username":"schedule-worker"},"broadcast_auto_started",f"Broadcast #{broadcast_id}")
    notification_results = {}
    if started_ids:
        with db() as c:
            started_rows = c.execute(
                f"SELECT * FROM broadcasts WHERE id IN ({','.join('?' for _ in started_ids)})",
                started_ids
            ).fetchall()
        for started_row in started_rows:
            notification_results[str(started_row["id"])] = send_broadcast_live_notifications(_broadcast_dict(started_row))
    return {"ok":True,"checked_at":timestamp,"started_broadcast_ids":started_ids,"ended_broadcast_ids":ended_ids,
            "email_notifications": notification_results,
            "max_simultaneous_live":5,"note":"Up to five broadcasts can be live simultaneously. Additional due broadcasts wait for a free slot."}

@app.post("/api/internal/broadcasts/process-schedule")
def process_broadcast_schedule(
    x_scheduler_secret: str = Header(..., alias="X-Scheduler-Secret")
):
    expected = os.getenv("BROADCAST_SCHEDULER_SECRET", "").strip()
    supplied = x_scheduler_secret.strip()

    if len(expected) < 32 or not hmac.compare_digest(supplied, expected):
        raise HTTPException(401, "Scheduler authentication failed.")

    return _run_broadcast_schedule()

@app.delete("/api/admin/broadcasts/{broadcast_id}")
def delete_broadcast(broadcast_id: int, admin=Depends(require_permission("broadcasts"))):
    block_if_locked()
    with db() as c:
        cur = c.execute("DELETE FROM broadcasts WHERE id=?", (broadcast_id,))
        if not cur.rowcount:
            raise HTTPException(404, "Broadcast not found")
    audit(admin, "broadcast_deleted", f"Broadcast #{broadcast_id}")
    return {"message":"Broadcast deleted"}

def _daily_backup_worker():
    while True:
        try:
            ensure_daily_backup()
        except Exception:
            # Backup errors are visible through the health/backup checks; never stop the API worker.
            pass
        time.sleep(3600)

@app.on_event("startup")
def start_daily_backup_worker():
    worker=threading.Thread(target=_daily_backup_worker,daemon=True,name="vwh-daily-backup")
    worker.start()

def _local_broadcast_scheduler_worker():
    while True:
        try: _run_broadcast_schedule()
        except Exception: pass
        time.sleep(10)

@app.on_event("startup")
def start_local_broadcast_scheduler():
    app_env=os.getenv("APP_ENV","development").lower()
    enabled=os.getenv("ENABLE_LOCAL_BROADCAST_SCHEDULER","1" if app_env!="production" else "0").lower() in ("1","true","yes","on")
    if enabled:
        worker=threading.Thread(target=_local_broadcast_scheduler_worker,daemon=True,name="vwh-local-broadcast-scheduler")
        worker.start()
