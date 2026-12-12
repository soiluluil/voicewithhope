// Voice With Hope — Cloudflare Worker API
// Replacement for the previous incomplete Worker. Uses existing D1 migrations 0001–0006.
// R2 uploads are implemented and remain dormant until the optional MEDIA binding is added.
// RSS, Bluesky, Mastodon, and grounded Hope AI integrations use public feeds and D1 content.
export interface Env {
  DB: D1Database;
  BROADCAST_ROOMS: DurableObjectNamespace;
  APP_SECRET: string;
  ADMIN_RECOVERY_SECRET?: string;
  FRONTEND_ORIGIN: string;
  BROADCAST_SCHEDULER_SECRET?: string;
  HOPE_AI_KB_JSON?: string;
  NEWS_RSS_URLS?: string;
  MASTODON_INSTANCE?: string;
  AI?: { run(model: string, input: any): Promise<any> };
  MEDIA?: R2Bucket;
}
const stamp=()=>new Date().toISOString();
const enc=new TextEncoder();const response=(data:any,status=200,headers:Record<string,string>={})=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});
const b64 = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=/g, "");

function unb64(s: string): Uint8Array {
  const clean = String(s || "").replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/g, "");
  if (!/^[A-Za-z0-9+/]*$/.test(clean) || clean.length % 4 === 1) {
    throw new Error("Invalid base64 value");
  }
  const padded = clean + "=".repeat((4 - (clean.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
const fail=(detail:string,status=400)=>response({detail},status);
async function readBody(req: Request): Promise<any> {
  try {
    return await req.json();
  } catch {
    return {};
  }
}
async function hmac(secret:string,value:string){const k=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return new Uint8Array(await crypto.subtle.sign("HMAC",k,enc.encode(value)))}
async function hash(value:string){return b64(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(value))))}
const PASSWORD_ITERATIONS = 100000; // Cloudflare Workers WebCrypto compatibility ceiling.
async function passwordHash(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(password), { name: "PBKDF2" }, false, ["deriveBits"]
  );
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PASSWORD_ITERATIONS }, key, 256
  ));
  return `pbkdf2_sha256$${PASSWORD_ITERATIONS}$${b64(salt)}$${b64(bits)}`;
}
async function passwordOK(password: string, stored: string): Promise<boolean> {
  try {
    if (typeof stored !== "string") return false;
    const parts = stored.trim().split("$");
    const [scheme, rawIterations, rawSalt, rawDigest] = parts;
    const iterations = Number(rawIterations);
    // Existing 310000-iteration hashes cannot be verified by Workers WebCrypto.
    // They must be reset through the one-time recovery route below.
    if (scheme !== "pbkdf2_sha256" || parts.length !== 4 ||
        iterations !== PASSWORD_ITERATIONS || !rawSalt || !rawDigest) return false;
    const salt = unb64(rawSalt);
    const expected = unb64(rawDigest);
    if (salt.length !== 16 || expected.length !== 32) return false;
    const key = await crypto.subtle.importKey(
      "raw", enc.encode(password), { name: "PBKDF2" }, false, ["deriveBits"]
    );
    const actual = new Uint8Array(await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256
    ));
    let diff = actual.length ^ expected.length;
    for (let i = 0; i < expected.length; i++) diff |= actual[i] ^ expected[i];
    return diff === 0;
  } catch {
    return false;
  }
}
function constantTimeTextEqual(a: string, b: string): boolean {
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

async function token(env:Env,a:any){const p=b64(enc.encode(JSON.stringify({sub:a.id,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600,nonce:crypto.randomUUID()})));return p+"."+b64(await hmac(env.APP_SECRET,p))}
async function adminFor(req:Request,env:Env){
  try{const h=req.headers.get("authorization")||"";if(!h.startsWith("Bearer ")||!env.APP_SECRET||env.APP_SECRET.length<32)return null;
    const [p,s]=h.slice(7).split(".");if(!p||!s||b64(await hmac(env.APP_SECRET,p))!==s)return null;
    const d=JSON.parse(new TextDecoder().decode(unb64(p)));if(!d.sub||d.exp<Math.floor(Date.now()/1000))return null;
    const a=await env.DB.prepare("SELECT id,username,role,active,permissions,profile_image_url FROM admins WHERE id=?").bind(d.sub).first<any>();
    if(!a||!a.active)return null;
    const revoked=await env.DB.prepare("SELECT revoked_before FROM admin_session_controls WHERE admin_id=?").bind(a.id).first<any>();
    if(revoked&&Number(revoked.revoked_before)>=Number(d.iat||0))return null;
    return a;
  }catch{return null}
}
async function audit(env:Env,a:any,action:string,details=""){try{await env.DB.prepare("INSERT INTO audit_logs(admin_id,username,action,details,created_at) VALUES(?,?,?,?,?)").bind(a?.id??null,a?.username??"system",action,String(details).slice(0,500),stamp()).run()}catch{}}
function has(a:any,p:string){if(!a)return false;if(a.role==="super_admin")return true;try{return JSON.parse(a.permissions||"[]").includes(p)}catch{return false}}
async function setting(env:Env,key:string,def=""){const r=await env.DB.prepare("SELECT value FROM platform_settings WHERE key=?").bind(key).first<any>();return r?.value??def}
async function setSetting(env:Env,key:string,value:string){await env.DB.prepare("INSERT INTO platform_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(key,value).run()}
async function lockCheck(env:Env){return (await setting(env,"maintenance_mode","0"))==="1"}
async function emergencyLock(env:Env){const r=await env.DB.prepare("SELECT value FROM security_state WHERE key='lockdown'").first<any>();return r?.value==="1"}
function safeUrl(v:any){try{const u=new URL(String(v||""));return u.protocol==="https:"?u.toString():""}catch{return""}}
function safeEmbed(provider:string,value:string){
 const u=safeUrl(value);if(!u)return"";
 const x=new URL(u);
 if(x.username||x.password||!x.hostname||x.hostname==="localhost")return"";
 const hosts:Record<string,string[]>={
  youtube:["youtube.com","www.youtube.com","www.youtube-nocookie.com","youtu.be"],
  twitch:["player.twitch.tv","www.twitch.tv","twitch.tv"],
  facebook:["www.facebook.com","facebook.com"],
  vimeo:["player.vimeo.com","vimeo.com"],
  x:["x.com","www.x.com","twitter.com","www.twitter.com","publish.twitter.com" ]
 };
 if(provider==="news"||provider==="custom")return u;
 if(!hosts[provider]?.includes(x.hostname))return"";
 if(provider==="youtube"&&!((x.hostname==="youtu.be"&&x.pathname.length>1)||x.pathname.startsWith("/embed/")))return"";
 if(provider==="vimeo"&&x.hostname==="player.vimeo.com"&&!x.pathname.startsWith("/video/"))return"";
 return u;
}
async function mediaUpload(env:Env,key:string,data:ArrayBuffer|Uint8Array|ReadableStream<Uint8Array>,type:string){if(!env.MEDIA)throw new Error("R2 media bucket is not configured");await env.MEDIA.put(key,data,{httpMetadata:{contentType:type,cacheControl:"public, max-age=31536000, immutable"}})}
function broadcastPublic(r:any){return r?{...r,chat_enabled:!!r.chat_enabled}:null}
const AD_PLACEMENTS=["home","community","global","header","donation","news","stories"];
function adPlacements(b:any){let raw=Array.isArray(b?.placements)?b.placements:[];raw=raw.map((x:any)=>String(x)).filter((x:string)=>AD_PLACEMENTS.includes(x));if(!raw.length&&AD_PLACEMENTS.includes(String(b?.placement||"")))raw=[String(b.placement)];return [...new Set(raw)].slice(0,AD_PLACEMENTS.length)}
function publicAd(row:any){let placements:any=[];try{placements=JSON.parse(row.placements_json||"[]")}catch{}if(!Array.isArray(placements)||!placements.length)placements=[row.placement||"home"];return {...row,placements,cta_text:row.cta_text||"Visit website"}}


// Per-isolate caches keep public feed requests within reasonable upstream limits.
let NEWS_CACHE:{at:number;data:any}|null=null;
let SOCIAL_CACHE:{at:number;data:any}|null=null;
let HOPE_AI_RATE:{at:number;count:number}={at:0,count:0};
const DEFAULT_RSS=[
 "https://feeds.bbci.co.uk/news/world/rss.xml",
 "https://www.theguardian.com/world/rss",
 "https://news.un.org/feed/subscribe/en/news/all/rss.xml"
];
function xmlText(value:string){
 return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1")
  .replace(/<[^>]+>/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"')
  .replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">")
  .replace(/&#(\d+);/g,(_m,n)=>String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi,(_m,n)=>String.fromCodePoint(parseInt(n,16)))
  .replace(/\s+/g," ").trim();
}
function xmlField(block:string,names:string[]){
 for(const name of names){
  const re=new RegExp(`<${name}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${name}>`,"i");
  const m=block.match(re);if(m)return xmlText(m[1]);
 }
 return "";
}
async function fetchNews(env:Env){
 if(NEWS_CACHE&&Date.now()-NEWS_CACHE.at<300000)return NEWS_CACHE.data;
 const urls=(env.NEWS_RSS_URLS||DEFAULT_RSS.join(",")).split(",").map(x=>x.trim()).filter(Boolean).slice(0,8);
 const errors:string[]=[],items:any[]=[];
 await Promise.all(urls.map(async feed=>{
  try{
   const u=new URL(feed);if(u.protocol!=="https:")throw new Error("HTTPS required");
   const res=await fetch(u.toString(),{headers:{"user-agent":"VoiceWithHopeNews/1.0","accept":"application/rss+xml, application/atom+xml, application/xml, text/xml"},signal:AbortSignal.timeout(9000)});
   if(!res.ok)throw new Error(`HTTP ${res.status}`);
   const body=(await res.text()).slice(0,1500000);
   const source=u.hostname.replace(/^www\./,"");
   const blocks=[...body.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(x=>x[2]);
   for(const block of blocks.slice(0,15)){
    const title=xmlField(block,["title"]);
    let link=xmlField(block,["link"]);
    if(!link){const lm=block.match(/<link[^>]+href=["']([^"']+)["']/i);link=lm?.[1]||""}
    const safe=safeUrl(link);if(!title||!safe)continue;
    const description=xmlField(block,["description","summary","content:encoded"]).slice(0,500);
    const published=xmlField(block,["pubDate","published","updated"]);
    const hay=(title+" "+description).toLowerCase();
    const category=/human rights|refugee|asylum|freedom of speech|press freedom|discrimination|civil rights/.test(hay)?"human-rights":
      /europe|european union|ukraine|france|germany|britain|united kingdom|brussels/.test(hay)?"europe":
      /election|parliament|government|president|minister|policy|political/.test(hay)?"politics":"global-issues";
    items.push({id:safe,url:safe,title,summary:description,source,category,published_at:published||"Latest update"});
   }
  }catch(e){try{errors.push(new URL(feed).hostname)}catch{errors.push("RSS source unavailable")}}
 }));
 const unique=new Map(items.map(x=>[x.url,x]));
 const sorted=[...unique.values()].sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at)).slice(0,40);
 const data={items:sorted,updated_at:stamp(),cache_seconds:300,errors};
 NEWS_CACHE={at:Date.now(),data};return data;
}
function socialErrorLabel(source:string,error:unknown):string{
  if(error instanceof Error){
    if(error.name==="TimeoutError"||error.name==="AbortError")return `${source} request timed out`;
    const status=error.message.match(/HTTP (\d{3})/);
    if(status)return `${source} HTTP ${status[1]}`;
    if(error.name==="TypeError")return `${source} network error`;
  }
  return `${source} request failed`;
}
async function fetchBluesky(){
  const q=encodeURIComponent("human rights");
  const r=await fetch(
    `https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${q}&sort=latest&limit=20`,
    {headers:{"accept":"application/json"},signal:AbortSignal.timeout(12000)}
  );
  if(!r.ok)throw new Error(`HTTP ${r.status}`);
  const d:any=await r.json();
  return (d.posts||[]).map((p:any)=>({
    id:p.uri,
    url:`https://bsky.app/profile/${p.author?.handle}/post/${String(p.uri||"").split("/").pop()}`,
    source:"Bluesky",
    username:p.author?.handle||"",
    text:String(p.record?.text||"").slice(0,600),
    created_at:p.record?.createdAt||p.indexedAt||""
  })).filter((x:any)=>x.text&&safeUrl(x.url));
}
async function fetchMastodon(env:Env){
  // Mastodon instances control anonymous public-feed access independently.
  // Try the configured instance first, then public instances as fallbacks.
  const configured=(env.MASTODON_INSTANCE||"https://mastodon.social").replace(/\/$/,"");
  const candidates=[configured,"https://mstdn.io","https://mastodon.cloud","https://mastodon.network","https://mastodon.xyz"];
  const instances=[...new Set(candidates.map((value)=>{
    const u=new URL(value);
    if(u.protocol!=="https:"||u.username||u.password)throw new Error("Invalid Mastodon instance URL");
    return u.origin;
  }))].slice(0,5);
  const attempts=await Promise.all(instances.map(async(instance)=>{
    try{
      const u=new URL("/api/v1/timelines/public",instance);
      u.searchParams.set("limit","20");
      const r=await fetch(u.toString(),{
        headers:{"accept":"application/json","user-agent":"VoiceWithHope/1.0"},
        signal:AbortSignal.timeout(7000)
      });
      if(!r.ok)return {instance,error:`HTTP ${r.status}`};
      const rows:any[]=await r.json();
      const items=rows.map((p:any)=>({
        id:`${instance}/${p.id}`,
        url:p.url,
        source:"Mastodon",
        instance,
        username:p.account?.acct||"",
        text:xmlText(p.content||"").slice(0,600),
        created_at:p.created_at||""
      })).filter((x:any)=>x.text&&safeUrl(x.url));
      return {instance,items};
    }catch(error){
      return {instance,error:error instanceof Error?(error.name==="TimeoutError"?"timeout":error.message.slice(0,100)):"request failed"};
    }
  }));
  const success=attempts.find((x:any)=>Array.isArray(x.items)&&x.items.length>0);
  if(success)return success.items;
  const empty=attempts.find((x:any)=>Array.isArray(x.items));
  if(empty)return [];
  throw new Error(`No anonymous public timeline available (${attempts.map((x:any)=>`${new URL(x.instance).hostname}: ${x.error}`).join("; ")})`);
}
async function fetchSocial(env:Env){
 if(SOCIAL_CACHE&&Date.now()-SOCIAL_CACHE.at<120000)return SOCIAL_CACHE.data;
 const enabled=(await setting(env,"social_pulse_enabled","1"))==="1";
 const bluesky=(await setting(env,"social_bluesky_enabled","1"))==="1";
 const mastodon=(await setting(env,"social_mastodon_enabled","1"))==="1";
 if(!enabled){return {enabled:false,items:[],message:"Community Pulse is disabled by the platform administrator."}}
 const tasks:any[]=[];const errors:string[]=[];
 if(bluesky)tasks.push(fetchBluesky().catch((error)=>{errors.push(socialErrorLabel("Bluesky",error));return []}));
 if(mastodon)tasks.push(fetchMastodon(env).catch((error)=>{errors.push(socialErrorLabel("Mastodon",error));return []}));
 const groups=await Promise.all(tasks),map=new Map<string,any>();
 for(const item of groups.flat())if(item.url)map.set(item.url,item);
 const items=[...map.values()].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,24);
 const data={enabled:true,items,updated_at:stamp(),sources:{bluesky_enabled:bluesky,mastodon_enabled:mastodon},errors,message:items.length?"":"No matching public posts are available right now."};
 SOCIAL_CACHE={at:Date.now(),data};return data;
}
function normalizeAI(s:string){return String(s||"").toLocaleLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu," ").trim()}
async function hopeKnowledge(env:Env){
 let items:any[]=[];
 if(env.HOPE_AI_KB_JSON){try{const d=JSON.parse(env.HOPE_AI_KB_JSON);if(Array.isArray(d.items))items.push(...d.items)}catch{}}
 try{
  const posts=await env.DB.prepare("SELECT id,title,summary,body,category FROM posts WHERE published=1 ORDER BY created_at DESC LIMIT 40").all<any>();
  for(const p of posts.results||[])items.push({question:`What is ${p.title}?`,answer:`${p.title}. ${p.summary||""} ${p.body||""}`.slice(0,3500),source:`/`});
 }catch{}
 try{
  const issues=await env.DB.prepare("SELECT id,title,region,category,description,status FROM issues WHERE status IN ('approved','open','resolved') ORDER BY created_at DESC LIMIT 40").all<any>();
  for(const x of issues.results||[])items.push({question:`Tell me about ${x.title}`,answer:`${x.title} (${x.region}; ${x.category}). ${x.description}`.slice(0,2500),source:"/ #issues"});
 }catch{}
 return items.filter(x=>typeof x.question==="string"&&typeof x.answer==="string").slice(0,120);
}
const adminOnlyPaths=["/api/admin/"];
export default {
 async fetch(req:Request,env:Env,ctx:ExecutionContext):Promise<Response>{
  const url=new URL(req.url),p=url.pathname,origin=req.headers.get("origin")||"";
  const allowed=(env.FRONTEND_ORIGIN||"").split(",").map(x=>x.trim()).filter(Boolean);
  const cors:Record<string,string>={"access-control-allow-methods":"GET,POST,PUT,PATCH,DELETE,OPTIONS","access-control-allow-headers":"Authorization,Content-Type,X-Scheduler-Secret,X-Admin-Recovery-Secret","vary":"Origin"};
  if(allowed.includes(origin))cors["access-control-allow-origin"]=origin;
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  const send=(d:any,s=200,h:Record<string,string>={})=>response(d,s,{...cors,...h});
  try{
   if(p==="/api/health"&&req.method==="GET")return send({ok:true,service:"voice-with-hope-worker",database:"d1"});
   if(p==="/api/maintenance-status"&&req.method==="GET")return send({maintenance:await lockCheck(env)});
   if(p==="/api/theme"&&req.method==="GET"){
    const keys=["global_theme","homepage_visual","community_visual","stories_visual","donate_visual"];const vals:any={};
    for(const k of keys){try{vals[k]=JSON.parse(await setting(env,k,"{}"))}catch{vals[k]={}}}
    return send({theme:"original",mode:vals.global_theme?.mode||"light",accent_color:vals.global_theme?.accent_color||"#c9162b",hero_mode:vals.homepage_visual?.mode||"fixed",hero_image_url:vals.homepage_visual?.image_url||"",community_image_url:vals.community_visual?.image_url||"",stories_image_url:vals.stories_visual?.image_url||"",donate_image_url:vals.donate_visual?.image_url||""});
   }
   // Public content
   if(p==="/api/posts"&&req.method==="GET"){const rows=await env.DB.prepare("SELECT * FROM posts WHERE published=1 ORDER BY created_at DESC LIMIT 100").all();return send(rows.results||[])}
   let m=p.match(/^\/api\/posts\/(\d+)\/support$/);
   if(m&&req.method==="GET"){const r=await env.DB.prepare("SELECT COUNT(*) count FROM post_supports WHERE post_id=?").bind(+m[1]).first<any>();return send({post_id:+m[1],support_count:r?.count||0,supporters:[]})}
   if(m&&req.method==="POST"){const b=await readBody(req),post=+m[1];const exists=await env.DB.prepare("SELECT id FROM posts WHERE id=? AND published=1").bind(post).first();if(!exists)return send({detail:"Post not found"},404);const ip=req.headers.get("CF-Connecting-IP")||"unknown",finger=b64(await hmac(env.APP_SECRET,ip+"|"+(req.headers.get("user-agent")||"").slice(0,160)));await env.DB.prepare("INSERT OR IGNORE INTO post_supports(post_id,supporter_hash,created_at) VALUES(?,?,?)").bind(post,finger,stamp()).run();const r=await env.DB.prepare("SELECT COUNT(*) count FROM post_supports WHERE post_id=?").bind(post).first<any>();return send({message:"Your support has been recorded.",support_count:r?.count||0})}
   if(p==="/api/issues"&&req.method==="GET"){const rows=await env.DB.prepare("SELECT * FROM issues WHERE status IN ('approved','open','resolved') ORDER BY created_at DESC LIMIT 100").all();return send(rows.results||[])}
   if(p==="/api/issues"&&req.method==="POST"){if(await lockCheck(env))return send({detail:"Website is temporarily under maintenance."},503);if(await emergencyLock(env))return send({detail:"Emergency lockdown is active. Public write actions are disabled."},423);const b=await readBody(req);const title=String(b.title||"").trim(),region=String(b.region||"").trim(),category=String(b.category||"").trim(),description=String(b.description||"").trim();if(title.length<4||title.length>180||!region||!category||description.length<10||description.length>5000)return send({detail:"Please provide a valid title, region, category and description."},422);const r=await env.DB.prepare("INSERT INTO issues(title,region,category,description,status,votes,created_at) VALUES(?,?,?,?, 'pending',0,?)").bind(title,region,category,description,stamp()).run();return send({id:r.meta.last_row_id,message:"Issue submitted for review"},201)}
   m=p.match(/^\/api\/issues\/(\d+)\/vote$/);if(m&&req.method==="POST"){const id=+m[1],ip=req.headers.get("CF-Connecting-IP")||"unknown",finger=b64(await hmac(env.APP_SECRET,ip));const issue=await env.DB.prepare("SELECT id FROM issues WHERE id=? AND status IN ('approved','open')").bind(id).first();if(!issue)return send({detail:"Issue not found"},404);const r=await env.DB.prepare("INSERT OR IGNORE INTO votes(issue_id,voter_hash,created_at) VALUES(?,?,?)").bind(id,finger,stamp()).run();if(r.meta.changes)await env.DB.prepare("UPDATE issues SET votes=votes+1 WHERE id=?").bind(id).run();const n=await env.DB.prepare("SELECT votes FROM issues WHERE id=?").bind(id).first<any>();return send({ok:true,votes:n?.votes||0})}
   if(p==="/api/community/join"&&req.method==="POST"){if(await lockCheck(env))return send({detail:"Website is temporarily under maintenance."},503);if(await emergencyLock(env))return send({detail:"Emergency lockdown is active. Public write actions are disabled."},423);const b=await readBody(req),email=String(b.email||"").trim().toLowerCase(),region=String(b.region||"").trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return send({detail:"Enter a valid email address"},422);const unsub=crypto.randomUUID()+crypto.randomUUID();await env.DB.prepare("INSERT OR IGNORE INTO subscribers(email,region,created_at,email_opt_in,unsubscribe_token) VALUES(?,?,?,1,?)").bind(email,region,stamp(),unsub).run();return send({message:"You have joined the community"})}
   m=p.match(/^\/api\/community\/unsubscribe\/([A-Za-z0-9-]+)$/);if(m&&req.method==="GET"){await env.DB.prepare("DELETE FROM subscribers WHERE unsubscribe_token=?").bind(m[1]).run();return send({message:"Subscription updated"})}
   if(p==="/api/analytics/event"&&req.method==="POST"){const b=await readBody(req),sid=String(b.session_id||"").slice(0,100),page=String(b.page||"").slice(0,300),source=String(b.source||"direct").slice(0,40);if(!sid||!page)return send({detail:"session_id and page required"},422);await env.DB.prepare("INSERT INTO analytics_events(session_id,page,source,created_at) VALUES(?,?,?,?)").bind(sid,page,source,stamp()).run();return send({ok:true})}
   if(p==="/api/ads/active"&&req.method==="GET"){const r=await env.DB.prepare("SELECT id,title,description,image_url,target_url,placement,placements_json,cta_text FROM ads WHERE active=1 ORDER BY id DESC LIMIT 100").all<any>();const requested=url.searchParams.get("placement");const items=(r.results||[]).map(publicAd).filter((x:any)=>!requested||x.placements.includes(requested)||(requested==="home"&&x.placement==="home"));return send({items:items.slice(0,8)})}
   m=p.match(/^\/api\/ads\/(\d+)\/(impression|click)$/);if(m&&req.method==="POST"){const col=m[2]==="click"?"clicks":"impressions";const r=await env.DB.prepare(`UPDATE ads SET ${col}=${col}+1 WHERE id=? AND active=1`).bind(+m[1]).run();return r.meta.changes?send({ok:true}):send({detail:"Active ad campaign not found"},404)}
   if(p==="/api/donations/public"&&req.method==="GET"){const r=await env.DB.prepare("SELECT donor_name,amount_minor,currency,created_at FROM donation_transactions WHERE status='verified' AND display_name_public=1 ORDER BY created_at DESC LIMIT 30").all();return send({items:(r.results||[]).map(broadcastPublic)})}
   if(p==="/api/broadcasts/current"&&req.method==="GET"){const r=await env.DB.prepare("SELECT b.*,CASE WHEN c.broadcast_id IS NULL THEN 0 ELSE 1 END AS camera_enabled FROM broadcasts b LEFT JOIN broadcast_camera_config c ON c.broadcast_id=b.id WHERE b.status='live' ORDER BY b.started_at DESC,b.id DESC LIMIT 5").all();const items=(r.results||[]).map(broadcastPublic);return send({broadcast:items[0]||null,broadcasts:items,limit:5})}
   if(p==="/api/broadcasts"&&req.method==="GET"){const r=await env.DB.prepare("SELECT b.*,CASE WHEN c.broadcast_id IS NULL THEN 0 ELSE 1 END AS camera_enabled FROM broadcasts b LEFT JOIN broadcast_camera_config c ON c.broadcast_id=b.id WHERE b.status IN ('scheduled','ended','archived') ORDER BY CASE WHEN b.status='scheduled' THEN 0 ELSE 1 END,b.scheduled_at DESC,b.id DESC LIMIT 50").all();return send({items:(r.results||[]).map(broadcastPublic)})}
   if(p==="/api/hope-ai/status"&&req.method==="GET"){const items=await hopeKnowledge(env),saved=await setting(env,"hope_ai_enabled",items.length?"1":"0");return send({enabled:saved==="1"&&items.length>0,mode:env.AI?"workers-ai-grounded":"grounded-retrieval",configured:items.length>0})}
   if(p==="/api/hope-ai/chat"&&req.method==="POST"){
    const knowledgeToggle=await setting(env,"hope_ai_enabled",(await hopeKnowledge(env)).length?"1":"0");if(knowledgeToggle!=="1")return send({detail:"Hope AI is currently turned off."},503);
    const b=await readBody(req),q=String(b.message||"").trim();if(!q||q.length>1200)return send({detail:"Enter a question of 1–1200 characters."},422);
    const items=await hopeKnowledge(env);if(!items.length)return send({detail:"Hope AI has no published knowledge yet."},503);
    const terms=new Set(normalizeAI(q).split(" ").filter(x=>x.length>2));
    const ranked=items.map(x=>{const text=normalizeAI(`${x.question} ${x.answer}`),score=[...terms].filter(t=>text.includes(t)).length;return {...x,score}}).filter(x=>x.score>0).sort((x,y)=>y.score-x.score).slice(0,5);
    if(!ranked.length)return send({answer:"I couldn't find a reliable answer in Voice With Hope's published information yet. Try asking about a specific story or approved issue.",mode:"grounded-retrieval",sources_used:0});
    const context=ranked.map((x,i)=>`[${i+1}] ${x.question}\\n${x.answer}`).join("\\n\\n").slice(0,12000);
    if(env.AI){
     try{
      const result:any=await env.AI.run("@cf/meta/llama-3.1-8b-instruct",{messages:[
       {role:"system",content:"You are Hope AI, the public assistant for Voice With Hope. Answer using ONLY the supplied Voice With Hope context. If the context does not answer the question, say so. Be concise, neutral, and respectful. Never claim to be a journalist or verify breaking news. Do not reveal private/admin data."},
       {role:"user",content:`Question: ${q}\\n\\nVoice With Hope context:\\n${context}`}
      ],max_tokens:450});
      const answer=String(result?.response||result?.result?.response||"").trim();
      if(answer)return send({answer,mode:"workers-ai-grounded",sources_used:ranked.length});
     }catch{}
    }
    return send({answer:ranked.map(x=>String(x.answer).slice(0,1000)).join("\\n\\n"),mode:"grounded-retrieval",sources_used:ranked.length});
   }
   // One-time Super Admin password recovery. Configure ADMIN_RECOVERY_SECRET as a
   // Wrangler secret immediately before use, then delete it after a successful reset.
   if(p==="/api/admin/recover-password"&&req.method==="POST"){
    if(!env.ADMIN_RECOVERY_SECRET||env.ADMIN_RECOVERY_SECRET.length<32)return send({detail:"Recovery is not enabled. Configure the temporary recovery secret first."},404);
    const supplied=req.headers.get("X-Admin-Recovery-Secret")||"";
    if(!constantTimeTextEqual(supplied,env.ADMIN_RECOVERY_SECRET))return send({detail:"Invalid recovery authorization."},401);
    const b=await readBody(req),username=String(b.username||"").trim(),pw=String(b.new_password||"");
    if(!/^[A-Za-z0-9_.-]{3,40}$/.test(username)||pw.length<14||pw.length>256)return send({detail:"Provide the Super Admin username and a new password of 14–256 characters."},422);
    const row=await env.DB.prepare("SELECT id,role FROM admins WHERE username=? AND active=1").bind(username).first<any>();
    if(!row||row.role!=="super_admin")return send({detail:"Active Super Admin account not found."},404);
    const stored=await passwordHash(pw);
    await env.DB.prepare("UPDATE admins SET password_hash=? WHERE id=?").bind(stored,row.id).run();
    await env.DB.prepare("INSERT INTO admin_session_controls(admin_id,revoked_before) VALUES(?,?) ON CONFLICT(admin_id) DO UPDATE SET revoked_before=excluded.revoked_before").bind(row.id,Math.floor(Date.now()/1000)).run();
    await audit(env,{id:row.id,username},"super_admin_password_recovered","Password reset through temporary recovery route; prior sessions revoked");
    return send({message:"Super Admin password reset successfully. All previous sessions have been revoked. Remove ADMIN_RECOVERY_SECRET from the Worker now."});
   }
   // Admin authentication and API
   const a=await adminFor(req,env);
   if(p.startsWith("/api/admin/")&&p!=="/api/admin/login"&&p!=="/api/admin/recover-password"&&!a)return send({detail:"Admin login required"},401);
   if(p==="/api/admin/login"&&req.method==="POST"){if(!env.APP_SECRET||env.APP_SECRET.length<32)return send({detail:"Server authentication secret is not configured"},503);const b=await readBody(req);if(!b.username||typeof b.password!=="string"||!b.password||b.password.length>256)return send({detail:"Username and password required"},400);const ip=req.headers.get("CF-Connecting-IP")||"unknown",key=b64(await hmac(env.APP_SECRET,ip)),epoch=Math.floor(Date.now()/1000);await env.DB.prepare("INSERT INTO admin_login_attempts(address_key,window_started_at,attempts) VALUES(?,?,1) ON CONFLICT(address_key) DO UPDATE SET attempts=CASE WHEN window_started_at<? THEN 1 ELSE attempts+1 END,window_started_at=CASE WHEN window_started_at<? THEN excluded.window_started_at ELSE window_started_at END").bind(key,epoch,epoch-600,epoch-600).run();const lim=await env.DB.prepare("SELECT attempts,window_started_at FROM admin_login_attempts WHERE address_key=?").bind(key).first<any>();if(lim?.attempts>8)return send({detail:"Too many sign-in attempts. Try again later."},429,{"retry-after":String(Math.max(1,lim.window_started_at+600-epoch))});const row=await env.DB.prepare("SELECT * FROM admins WHERE username=? AND active=1").bind(String(b.username).trim()).first<any>();const ok=!!row&&await passwordOK(String(b.password),row.password_hash); try {
  await env.DB.prepare("INSERT INTO admin_login_events(admin_id,username,success,country,city,browser,device,created_at) VALUES(?,?,?,?,?,?,?,?)")
    .bind(row?.id??null,String(b.username).slice(0,80),ok?1:0,(req as any).cf?.country||"Unknown",(req as any).cf?.city||"Unknown",req.headers.get("user-agent")||"Unknown","Unknown",stamp()).run();
} catch (eventError: any) {
  console.error("ADMIN_LOGIN_HISTORY_WRITE_FAILED", {
    errorName: eventError instanceof Error ? eventError.name : "UnknownError"
  });
}
if(!ok)return send({detail:"Invalid credentials"},401);await env.DB.prepare("DELETE FROM admin_login_attempts WHERE address_key=?").bind(key).run();await env.DB.prepare("UPDATE admins SET last_login=? WHERE id=?").bind(stamp(),row.id).run();const ad={id:row.id,username:row.username,role:row.role};await audit(env,ad,"login","Administrator signed in");return send({access_token:await token(env,ad),token_type:"bearer",expires_in:3600,admin:ad})}
   if(p==="/api/admin/me"&&req.method==="GET")return send({id:a.id,username:a.username,role:a.role,permissions:JSON.parse(a.permissions||"[]"),profile_image_url:a.profile_image_url||""});
   if(p.startsWith("/uploads/")&&req.method==="GET"){if(!env.MEDIA)return send({detail:"Media storage is not configured"},503);let key="";try{key=decodeURIComponent(p.slice("/uploads/".length))}catch{return send({detail:"Invalid media key"},400)}if(!/^(videos\/[A-Za-z0-9-]+\.(mp4|webm|ogv|mov)|images\/[A-Za-z0-9-]+\.(jpg|png|webp))$/i.test(key))return send({detail:"Invalid media key"},400);const obj=await env.MEDIA.get(key);if(!obj)return send({detail:"Media not found"},404);const h=new Headers(cors);obj.writeHttpMetadata(h);h.set("cache-control","public, max-age=31536000, immutable");return new Response(obj.body,{headers:h})}
   if(p==="/api/admin/me/avatar"&&req.method==="GET"){if(!env.MEDIA)return send({detail:"Media storage is not configured"},503);const key=String(a.profile_image_url||"").replace(/^r2:/,"");if(!key)return send({detail:"Profile picture not found"},404);const obj=await env.MEDIA.get(key);if(!obj)return send({detail:"Profile picture not found"},404);const h=new Headers(cors);obj.writeHttpMetadata(h);h.set("cache-control","private, no-store");return new Response(obj.body,{headers:h})}
   m=p.match(/^\/api\/admin\/admins\/(\d+)\/avatar$/);if(m&&req.method==="GET"){if(!env.MEDIA)return send({detail:"Media storage is not configured"},503);const av=await env.DB.prepare("SELECT profile_image_url FROM admins WHERE id=?").bind(+m[1]).first<any>();if(!av)return send({detail:"Admin not found"},404);const key=String(av.profile_image_url||"").replace(/^r2:/,"");if(!key)return send({detail:"Profile picture not found"},404);const obj=await env.MEDIA.get(key);if(!obj)return send({detail:"Profile picture not found"},404);const h=new Headers(cors);obj.writeHttpMetadata(h);h.set("cache-control","private, no-store");return new Response(obj.body,{headers:h})}
   if(p==="/api/admin/me/avatar"&&req.method==="POST"){if(!env.MEDIA)return send({detail:"Configure the R2 MEDIA bucket binding before uploading avatars."},503);const form=await req.formData(),file=form.get("file");if(!(file instanceof File))return send({detail:"Choose an image first."},400);if(file.size>=2*1024*1024)return send({detail:"Profile pictures must be smaller than 2 MB."},413);const bytes=new Uint8Array(await file.arrayBuffer()),type=file.type.toLowerCase();const ext=type==="image/jpeg"?"jpg":type==="image/png"?"png":type==="image/webp"?"webp":"";const valid=ext==="jpg"?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:ext==="png"?[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v):ext==="webp"?String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP":false;if(!valid)return send({detail:"Only valid JPG, PNG or WebP images are allowed."},415);const key=`avatars/${a.id}/${crypto.randomUUID()}.${ext}`,previous=String(a.profile_image_url||"").replace(/^r2:/,"");await mediaUpload(env,key,bytes,type);await env.DB.prepare("UPDATE admins SET profile_image_url=? WHERE id=?").bind("r2:"+key,a.id).run();if(previous&&previous!==key){try{await env.MEDIA.delete(previous)}catch{}}await audit(env,a,"admin_avatar_updated",type);return send({profile_image_url:"/api/admin/me/avatar?v="+encodeURIComponent(key),message:"Profile picture updated."})}
   if(p==="/api/admin/overview"&&req.method==="GET"){if(!has(a,"overview"))return send({detail:"Permission denied"},403);const q=async(sql:string)=>((await env.DB.prepare(sql).first<any>())?.n||0);const result:any={posts:await q("SELECT COUNT(*) n FROM posts"),issues_pending:await q("SELECT COUNT(*) n FROM issues WHERE status='pending'"),issues_approved:await q("SELECT COUNT(*) n FROM issues WHERE status='approved'"),community_members:await q("SELECT COUNT(*) n FROM subscribers"),lockdown:await lockCheck(env)};if(a.role==="super_admin")result.active_admins=await q("SELECT COUNT(*) n FROM admins WHERE active=1");return send(result)}
   if(p==="/api/admin/posts"&&req.method==="GET"){if(!has(a,"posts"))return send({detail:"Permission denied"},403);const r=await env.DB.prepare("SELECT * FROM posts ORDER BY created_at DESC LIMIT 300").all();return send(r.results||[])}
   if(p==="/api/admin/posts"&&req.method==="POST"){if(!has(a,"posts"))return send({detail:"Permission denied"},403);const b=await readBody(req),title=String(b.title||"").trim(),category=String(b.category||"General"),summary=String(b.summary||""),bodyText=String(b.body||""),video=String(b.video_url||"").trim();if(title.length<3||!bodyText.trim())return send({detail:"Title and article body are required"},422);if(video&&!safeUrl(video))return send({detail:"Use a public HTTPS video URL."},422);const r=await env.DB.prepare("INSERT INTO posts(title,category,summary,body,image_url,published,created_at,images_json,video_url) VALUES(?,?,?,?,?,?,?,?,?)").bind(title,category,summary,bodyText,safeUrl(b.image_url),b.published===false?0:1,stamp(),JSON.stringify(Array.isArray(b.images)?b.images.slice(0,20):[]),safeUrl(video)).run();await audit(env,a,"post_created",title);return send({id:r.meta.last_row_id,message:"Post created"},201)}
   m=p.match(/^\/api\/admin\/posts\/(\d+)$/);if(m&&req.method==="PUT"){if(!has(a,"posts"))return send({detail:"Permission denied"},403);const b=await readBody(req),video=String(b.video_url||"").trim();if(video&&!safeUrl(video))return send({detail:"Use a public HTTPS video URL."},422);const r=await env.DB.prepare("UPDATE posts SET title=?,category=?,summary=?,body=?,image_url=?,published=?,images_json=?,video_url=? WHERE id=?").bind(String(b.title||"").trim(),String(b.category||"General"),String(b.summary||""),String(b.body||""),safeUrl(b.image_url),b.published===false?0:1,JSON.stringify(Array.isArray(b.images)?b.images.slice(0,20):[]),safeUrl(video),+m[1]).run();return r.meta.changes?send({message:"Post updated"}):send({detail:"Post not found"},404)}
   if(m&&req.method==="DELETE"){if(!has(a,"posts"))return send({detail:"Permission denied"},403);await env.DB.prepare("DELETE FROM post_supports WHERE post_id=?").bind(+m[1]).run();const r=await env.DB.prepare("DELETE FROM posts WHERE id=?").bind(+m[1]).run();return r.meta.changes?send({message:"Post deleted"}):send({detail:"Post not found"},404)}
   if(p==="/api/admin/issues"&&req.method==="GET"){if(!has(a,"issues"))return send({detail:"Permission denied"},403);const r=await env.DB.prepare("SELECT * FROM issues ORDER BY created_at DESC LIMIT 300").all();return send(r.results||[])}
   m=p.match(/^\/api\/admin\/issues\/(\d+)\/status$/);if(m&&req.method==="PUT"){if(!has(a,"issues"))return send({detail:"Permission denied"},403);const b=await readBody(req),s=String(b.status||url.searchParams.get("status")||"");if(!["pending","approved","open","resolved","rejected"].includes(s))return send({detail:"Invalid issue status"},422);await env.DB.prepare("UPDATE issues SET status=? WHERE id=?").bind(s,+m[1]).run();return send({message:"Issue status updated"})}
   m=p.match(/^\/api\/admin\/issues\/(\d+)$/);if(m&&req.method==="DELETE"){if(!has(a,"issues"))return send({detail:"Permission denied"},403);await env.DB.prepare("DELETE FROM votes WHERE issue_id=?").bind(+m[1]).run();await env.DB.prepare("DELETE FROM issues WHERE id=?").bind(+m[1]).run();return send({message:"Issue deleted"})}
   if(p==="/api/admin/community"&&req.method==="GET"){if(!has(a,"community"))return send({detail:"Permission denied"},403);const r=await env.DB.prepare("SELECT id,email,region,created_at,email_opt_in FROM subscribers ORDER BY created_at DESC LIMIT 500").all();return send(r.results||[])}
   m=p.match(/^\/api\/admin\/community\/(\d+)$/);if(m&&req.method==="DELETE"){if(!has(a,"community"))return send({detail:"Permission denied"},403);await env.DB.prepare("DELETE FROM subscribers WHERE id=?").bind(+m[1]).run();return send({message:"Subscriber deleted"})}
   if(p==="/api/admin/settings"&&req.method==="PUT"){if(!has(a,"appearance"))return send({detail:"Permission denied"},403);const b=await readBody(req);if(!/^[a-z_]{2,60}$/.test(String(b.key||""))||typeof b.value!=="string"||b.value.length>10000)return send({detail:"Invalid setting"},422);await setSetting(env,b.key,b.value);if(b.key==="homepage_visual"){try{const v=JSON.parse(b.value);if(v.image_url&&safeUrl(v.image_url))await env.DB.prepare("INSERT OR IGNORE INTO homepage_image_history(image_url,created_at,changed_by) VALUES(?,?,?)").bind(safeUrl(v.image_url),stamp(),a.username).run()}catch{}}await audit(env,a,"setting_updated",b.key);return send({message:"Setting saved"})}
   if(p==="/api/admin/homepage-images"&&req.method==="GET"){if(!has(a,"appearance"))return send({detail:"Permission denied"},403);const r=await env.DB.prepare("SELECT * FROM homepage_image_history ORDER BY created_at DESC LIMIT 100").all();return send(r.results)}
   m=p.match(/^\/api\/admin\/homepage-images\/(\d+)$/);if(m&&req.method==="DELETE"){if(!has(a,"appearance"))return send({detail:"Permission denied"},403);await env.DB.prepare("DELETE FROM homepage_image_history WHERE id=?").bind(+m[1]).run();return send({message:"Image history removed"})}
   if(p==="/api/admin/admins"&&req.method==="GET"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);const r=await env.DB.prepare("SELECT id,username,role,active,created_at,last_login,permissions,profile_image_url FROM admins ORDER BY id").all();return send(r.results||[])}
   if(p==="/api/admin/admins"&&req.method==="POST"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);const b=await readBody(req),username=String(b.username||"").trim(),pw=String(b.password||"");if(!/^[A-Za-z0-9_.-]{3,40}$/.test(username)||pw.length<12)return send({detail:"Username must be 3–40 characters and password at least 12 characters"},422);const role=String(b.role||"editor");if(!["editor","admin","moderator","analyst"].includes(role))return send({detail:"Invalid administrator role"},422);const stored=await passwordHash(pw);try{const r=await env.DB.prepare("INSERT INTO admins(username,password_hash,role,active,created_at,permissions) VALUES(?,?,?,?,?,?)").bind(username,stored,role,1,stamp(),JSON.stringify(Array.isArray(b.permissions)?b.permissions:[])).run();await audit(env,a,"admin_created",username);return send({id:r.meta.last_row_id,message:"Admin created"},201)}catch{return send({detail:"Username already exists"},409)}}
   m=p.match(/^\/api\/admin\/admins\/(\d+)(?:\/(permissions|status|signout|role|avatar))?$/);
   if(m&&a.role==="super_admin"){const id=+m[1],action=m[2];if(req.method==="DELETE"&&!action){if(id===a.id)return send({detail:"You cannot delete your own account"},409);const target=await env.DB.prepare("SELECT role FROM admins WHERE id=?").bind(id).first<any>();if(!target)return send({detail:"Admin not found"},404);if(target.role==="super_admin"){const n=await env.DB.prepare("SELECT COUNT(*) n FROM admins WHERE role='super_admin' AND active=1").first<any>();if((n?.n||0)<=1)return send({detail:"The last active Super Admin cannot be deleted."},409)}await env.DB.prepare("DELETE FROM admins WHERE id=?").bind(id).run();return send({message:"Admin deleted"})}
    if(action==="permissions"&&req.method==="PATCH"){const b=await readBody(req);if(!Array.isArray(b.permissions))return send({detail:"permissions array required"},422);await env.DB.prepare("UPDATE admins SET permissions=? WHERE id=?").bind(JSON.stringify(b.permissions.filter((x:any)=>typeof x==="string").slice(0,40)),id).run();return send({message:"Permissions updated"})}
    if(action==="status"&&req.method==="PATCH"){const b=await readBody(req);const active=(b.active===undefined?url.searchParams.get("active")==="true":!!b.active)?1:0;const target=await env.DB.prepare("SELECT role,active FROM admins WHERE id=?").bind(id).first<any>();if(!target)return send({detail:"Admin not found"},404);if(id===a.id&&!active)return send({detail:"You cannot deactivate your own account."},409);if(target.role==="super_admin"&&!active){const n=await env.DB.prepare("SELECT COUNT(*) n FROM admins WHERE role='super_admin' AND active=1").first<any>();if((n?.n||0)<=1)return send({detail:"The last active Super Admin cannot be deactivated."},409)}await env.DB.prepare("UPDATE admins SET active=? WHERE id=?").bind(active,id).run();return send({message:"Admin status updated"})}
    if(action==="role"&&req.method==="PATCH"){const b=await readBody(req),role=String(b.role||url.searchParams.get("role")||"");if(!["editor","admin","moderator","analyst","super_admin"].includes(role))return send({detail:"Invalid role"},422);const target=await env.DB.prepare("SELECT role FROM admins WHERE id=?").bind(id).first<any>();if(!target)return send({detail:"Admin not found"},404);if(id===a.id&&role!=="super_admin")return send({detail:"You cannot downgrade your own Super Admin role"},409);if(target.role==="super_admin"&&role!=="super_admin"){const n=await env.DB.prepare("SELECT COUNT(*) n FROM admins WHERE role='super_admin' AND active=1").first<any>();if((n?.n||0)<=1)return send({detail:"The last active Super Admin cannot be demoted."},409)}await env.DB.prepare("UPDATE admins SET role=? WHERE id=?").bind(role,id).run();return send({message:"Role updated"})}
    if(action==="signout"&&req.method==="POST"){await env.DB.prepare("INSERT INTO admin_session_controls(admin_id,revoked_before) VALUES(?,?) ON CONFLICT(admin_id) DO UPDATE SET revoked_before=excluded.revoked_before").bind(id,Date.now()/1000).run();return send({message:"Admin sessions revoked"})}
   }
   if(p==="/api/admin/audit"&&req.method==="GET"){if(!has(a,"activity"))return send({detail:"Permission denied"},403);const r=await env.DB.prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 300").all();return send(r.results||[])}
   if(p==="/api/admin/audit"&&req.method==="DELETE"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);await env.DB.prepare("DELETE FROM audit_logs").run();return send({message:"Activity log cleared"})}
   if(p==="/api/admin/security-events"&&req.method==="GET"){if(!has(a,"security"))return send({detail:"Permission denied"},403);const r=await env.DB.prepare("SELECT * FROM protected_security_events ORDER BY id DESC LIMIT 300").all();return send(r.results||[])}
   if(p==="/api/admin/login-history"&&req.method==="GET"){if(!has(a,"security"))return send({detail:"Permission denied"},403);const r=await env.DB.prepare("SELECT * FROM admin_login_events ORDER BY id DESC LIMIT 200").all();return send(r.results||[])}
   if(p==="/api/admin/login-history"&&req.method==="DELETE"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);const b=await readBody(req);if(b.confirmation!=="DELETE ALL LOGIN HISTORY")return send({detail:"Type DELETE ALL LOGIN HISTORY to confirm."},400);const n=await env.DB.prepare("SELECT COUNT(*) n FROM admin_login_events").first<any>();await env.DB.prepare("DELETE FROM admin_login_events").run();return send({message:"Login history permanently deleted.",deleted_count:n?.n||0})}
   if(p==="/api/admin/security"&&req.method==="GET"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);return send({lockdown:await emergencyLock(env),maintenance_mode:await lockCheck(env),announcement:await setting(env,"announcement",""),active_admins:(await env.DB.prepare("SELECT COUNT(*) n FROM admins WHERE active=1").first<any>())?.n||0})}
   if(p==="/api/admin/lockdown"&&req.method==="POST"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);const enabled=url.searchParams.get("enabled")==="true";await env.DB.prepare("INSERT INTO security_state(key,value) VALUES('lockdown',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(enabled?"1":"0").run();await audit(env,a,enabled?"emergency_lockdown_enabled":"emergency_lockdown_disabled","Emergency control changed");return send({lockdown:enabled,message:"Emergency lockdown updated"})}
   if(p==="/api/admin/analytics"&&req.method==="GET"){if(!has(a,"analytics"))return send({detail:"Permission denied"},403);const days=Math.max(1,Math.min(365,Number(url.searchParams.get("days")||30)));const span=`-${days} days`;const total=await env.DB.prepare("SELECT COUNT(*) n FROM analytics_events WHERE datetime(created_at)>=datetime('now',?)").bind(span).first<any>();const sessions=await env.DB.prepare("SELECT COUNT(DISTINCT session_id) n FROM analytics_events WHERE datetime(created_at)>=datetime('now',?)").bind(span).first<any>();const pages=await env.DB.prepare("SELECT page,COUNT(*) views FROM analytics_events WHERE datetime(created_at)>=datetime('now',?) GROUP BY page ORDER BY views DESC LIMIT 12").bind(span).all();const sources=await env.DB.prepare("SELECT source,COUNT(*) count FROM analytics_events WHERE datetime(created_at)>=datetime('now',?) GROUP BY source ORDER BY count DESC").bind(span).all();const trend=await env.DB.prepare("SELECT substr(created_at,1,10) day,COUNT(*) views,COUNT(DISTINCT session_id) sessions FROM analytics_events WHERE datetime(created_at)>=datetime('now',?) GROUP BY day ORDER BY day").bind(span).all();return send({period_days:days,page_views:total?.n||0,unique_sessions:sessions?.n||0,popular_pages:pages.results,sources:sources.results,daily_trend:trend.results,privacy_note:"Session IDs are random and no raw IP, email, or precise location is collected."})}
   if(p==="/api/admin/reports"&&req.method==="GET"){if(!has(a,"reports"))return send({detail:"Permission denied"},403);const count=async(t:string)=>((await env.DB.prepare(`SELECT COUNT(*) n FROM ${t}`).first<any>())?.n||0);return send({generated_at:stamp(),content:{posts:await count("posts"),issues_total:await count("issues"),issues_pending:(await env.DB.prepare("SELECT COUNT(*) n FROM issues WHERE status='pending'").first<any>())?.n||0,subscribers:await count("subscribers")},traffic:await count("analytics_events")})}
   if(p==="/api/admin/health"&&req.method==="GET"){
      if(a.role!=="super_admin"){
        return send({detail:"Super Admin permission required"},403);
      }

      // D1 does not support SQLite PRAGMA integrity_check through its query API.
      // Use a supported read query to verify connectivity, then check core tables.
      await env.DB.prepare("SELECT 1 AS ok").first();

      const counts:Record<string,number>={};
      for(const table of ["posts","issues","subscribers","admins"]){
        const result=await env.DB
          .prepare(`SELECT COUNT(*) AS n FROM ${table}`)
          .first<{n:number}>();
        counts[table]=Number(result?.n||0);
      }

      return send({
        api:"online",
        database:"healthy",
        database_integrity:"connection_verified",
        counts,
        backup_directory:false,
        note:"D1 connectivity verified. Database backups are managed by Cloudflare; local SQLite file backups are not available in Workers."
      });
    }
   if(p==="/api/admin/backups"&&req.method==="GET"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);return send([])}
   if(p==="/api/admin/backups"&&req.method==="POST"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);return send({detail:"Local SQLite backup creation is not supported in Workers. Enable D1 managed backups/Time Travel in Cloudflare."},501)}
   if(p==="/api/admin/backups/"&&req.method==="POST")return send({detail:"Not found"},404);
   const backupAction=p.match(/^\/api\/admin\/backups\/([^/]+)\/(restore)?$/);if(backupAction&&(req.method==="POST"||req.method==="DELETE")){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);return send({detail:"SQLite file backup restore/delete is not available on Cloudflare D1. Use Cloudflare D1 Time Travel or managed backups; this endpoint deliberately does not modify production data."},501)}
   if(p==="/api/admin/analytics/export"&&req.method==="GET"){if(!has(a,"analytics"))return send({detail:"Permission denied"},403);const days=Math.max(1,Math.min(365,Number(url.searchParams.get("days")||30)));const rows=await env.DB.prepare("SELECT page,source,created_at FROM analytics_events WHERE datetime(created_at)>=datetime('now',?) ORDER BY created_at DESC").bind(`-${days} days`).all<any>();const esc=(v:any)=>'"'+String(v??"").replace(/"/g,'""')+'"';const csv=["page,source,created_at",...(rows.results||[]).map((x:any)=>[x.page,x.source,x.created_at].map(esc).join(","))].join("\n");return new Response(csv,{headers:{...cors,"content-type":"text/csv; charset=utf-8","content-disposition":`attachment; filename="vwh-analytics-${days}-days.csv"`}})}
   if(p==="/api/admin/donations"&&req.method==="GET"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);const count=await env.DB.prepare("SELECT COUNT(*) n FROM donation_transactions WHERE status='verified'").first<any>();const totals=await env.DB.prepare("SELECT currency,SUM(amount_minor) total_minor FROM donation_transactions WHERE status='verified' GROUP BY currency ORDER BY currency").all();const rows=await env.DB.prepare("SELECT id,provider,provider_payment_id,amount_minor,currency,donor_name,display_name_public,status,verified_at,created_at FROM donation_transactions ORDER BY id DESC LIMIT 200").all();return send({payment_enabled:false,mode:"disabled_until_provider_approval",verified_count:count?.n||0,totals_by_currency:totals.results,transactions:rows.results,note:"Only payment-provider-verified transactions count as collected donations. No payment gateway is connected in this build."})}
   if(p==="/api/admin/ads/upload-image"&&req.method==="POST"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);if(!env.MEDIA)return send({detail:"Configure the R2 MEDIA bucket binding before uploading ad images."},503);const form=await req.formData(),file=form.get("file");if(!(file instanceof File))return send({detail:"Choose an image file."},400);if(file.size>5*1024*1024)return send({detail:"Ad image must be 5 MB or smaller."},413);const type=file.type.toLowerCase(),ext:any={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[type];if(!ext)return send({detail:"Only JPG, PNG and WebP images are allowed."},415);const bytes=new Uint8Array(await file.arrayBuffer()),valid=ext==="jpg"?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:ext==="png"?[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v):String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP";if(!valid)return send({detail:"Image file signature does not match its type."},415);const key=`images/${crypto.randomUUID()}.${ext}`;await mediaUpload(env,key,bytes,type);await audit(env,a,"ad_image_uploaded",`${key} (${file.size} bytes)`);return send({url:new URL("/uploads/"+key,req.url).toString(),message:"Ad image uploaded."},201)}if(p==="/api/admin/ads"&&req.method==="GET"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);const r=await env.DB.prepare("SELECT * FROM ads ORDER BY id DESC").all();return send(r.results)}
   if(p==="/api/admin/ads"&&req.method==="POST"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);const b=await readBody(req),image=safeUrl(b.image_url),target=safeUrl(b.target_url),placements=adPlacements(b);if(!image||!target||!placements.length)return send({detail:"Use HTTPS image/destination URLs and select at least one valid placement."},422);const title=String(b.title||"").trim();if(title.length<3||title.length>140)return send({detail:"Campaign title must be between 3 and 140 characters."},422);const t=stamp(),r=await env.DB.prepare("INSERT INTO ads(title,description,image_url,target_url,placement,placements_json,cta_text,active,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(title,String(b.description||"").slice(0,500),image,target,placements[0],JSON.stringify(placements),String(b.cta_text||"Visit website").slice(0,32),b.active===false?0:1,t,t).run();await audit(env,a,"ad_campaign_created",title);return send({id:r.meta.last_row_id,message:"Ad campaign saved"},201)}
   m=p.match(/^\/api\/admin\/ads\/(\d+)$/);if(m&&req.method==="PUT"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);const b=await readBody(req),image=safeUrl(b.image_url),target=safeUrl(b.target_url),placements=adPlacements(b);if(!image||!target||!placements.length)return send({detail:"Invalid ad fields or no placement selected."},422);const title=String(b.title||"").trim();if(title.length<3||title.length>140)return send({detail:"Campaign title must be between 3 and 140 characters."},422);const r=await env.DB.prepare("UPDATE ads SET title=?,description=?,image_url=?,target_url=?,placement=?,placements_json=?,cta_text=?,active=?,updated_at=? WHERE id=?").bind(title,String(b.description||"").slice(0,500),image,target,placements[0],JSON.stringify(placements),String(b.cta_text||"Visit website").slice(0,32),b.active?1:0,stamp(),+m[1]).run();if(!r.meta.changes)return send({detail:"Ad campaign not found"},404);await audit(env,a,"ad_campaign_updated",title);return send({message:"Ad campaign updated"})}
   if(m&&req.method==="DELETE"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);const r=await env.DB.prepare("DELETE FROM ads WHERE id=?").bind(+m[1]).run();if(!r.meta.changes)return send({detail:"Ad campaign not found"},404);await audit(env,a,"ad_campaign_deleted",String(m[1]));return send({message:"Ad campaign deleted"})}
   if(p==="/api/admin/social-settings"&&req.method==="GET")return send({enabled:(await setting(env,"social_pulse_enabled","1"))==="1",bluesky_enabled:(await setting(env,"social_bluesky_enabled","1"))==="1",mastodon_enabled:(await setting(env,"social_mastodon_enabled","1"))==="1"});
   if(p==="/api/admin/social-settings"&&req.method==="PUT"){if(!has(a,"social"))return send({detail:"Permission denied"},403);const b=await readBody(req),map:any={enabled:"social_pulse_enabled",bluesky_enabled:"social_bluesky_enabled",mastodon_enabled:"social_mastodon_enabled"};for(const k of Object.keys(b)){if(!(k in map)||typeof b[k]!=="boolean")return send({detail:"Invalid social settings"},422);await setSetting(env,map[k],b[k]?"1":"0")}SOCIAL_CACHE=null;return send({enabled:(await setting(env,"social_pulse_enabled","1"))==="1",bluesky_enabled:(await setting(env,"social_bluesky_enabled","1"))==="1",mastodon_enabled:(await setting(env,"social_mastodon_enabled","1"))==="1"})}
   if(p==="/api/social/pulse"&&req.method==="GET")return send(await fetchSocial(env));
   if(p==="/api/news/live"&&req.method==="GET"){const feed=await fetchNews(env),category=url.searchParams.get("category")||"all";return send({...feed,items:category==="all"?feed.items:feed.items.filter((x:any)=>x.category===category)})}
   if(p==="/api/admin/hope-ai-settings"&&req.method==="GET"){const items=await hopeKnowledge(env),saved=await setting(env,"hope_ai_enabled",items.length?"1":"0");return send({enabled:saved==="1"&&items.length>0,configured:items.length>0,knowledge_base_questions:items.length,mode:env.AI?"workers-ai-grounded":"grounded-retrieval"})}
   if(p==="/api/admin/hope-ai-settings"&&req.method==="PUT"){if(a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);const b=await readBody(req);if(typeof b.enabled!=="boolean")return send({detail:"enabled boolean required"},422);const items=await hopeKnowledge(env);if(b.enabled&&!items.length)return send({detail:"Publish some stories or approve issues before enabling Hope AI, or configure HOPE_AI_KB_JSON."},503);await setSetting(env,"hope_ai_enabled",b.enabled?"1":"0");return send({enabled:b.enabled,configured:items.length>0,knowledge_base_questions:items.length,mode:env.AI?"workers-ai-grounded":"grounded-retrieval"})}
   // Broadcast administration
   if(p.startsWith("/api/admin/broadcasts")&&a.role!=="super_admin")return send({detail:"Super Admin permission required"},403);
   if(p==="/api/admin/broadcasts"&&req.method==="GET"){const r=await env.DB.prepare("SELECT b.*,CASE WHEN c.broadcast_id IS NULL THEN 0 ELSE 1 END AS camera_enabled FROM broadcasts b LEFT JOIN broadcast_camera_config c ON c.broadcast_id=b.id ORDER BY b.id DESC LIMIT 200").all();return send({items:(r.results||[]).map(broadcastPublic)})}
   if(p==="/api/admin/broadcasts"&&req.method==="POST"){const b=await readBody(req),title=String(b.title||"").trim(),provider=String(b.provider||"");if(title.length<3||title.length>140)return send({detail:"Title must be between 3 and 140 characters"},422);const mode=String(b.mode||"external");if(!["external","camera","direct"].includes(mode))return send({detail:"Invalid broadcast mode"},422);const scheduledAt=b.scheduled_at?new Date(b.scheduled_at):null,endsAt=b.ends_at?new Date(b.ends_at):null;if(scheduledAt&&Number.isNaN(scheduledAt.getTime()))return send({detail:"Choose a valid broadcast start date and time."},422);if(endsAt&&(Number.isNaN(endsAt.getTime())||!scheduledAt||endsAt<=scheduledAt))return send({detail:"Automatic end time must be later than the scheduled start time."},422);let embed="";if(mode==="external"){embed=safeEmbed(provider,String(b.embed_url||""));if(!embed)return send({detail:"Use a valid HTTPS player URL for the selected provider"},422)}const t=stamp(),status=b.scheduled_at?"scheduled":"draft";const r=await env.DB.prepare("INSERT INTO broadcasts(title,description,mode,provider,embed_url,playback_url,thumbnail_url,scheduled_at,ends_at,recording_url,chat_enabled,status,created_at,updated_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(title,String(b.description||"").slice(0,3000),mode==="camera"?"direct":mode,provider,embed,safeUrl(b.playback_url),safeUrl(b.thumbnail_url),scheduledAt?scheduledAt.toISOString():null,endsAt?endsAt.toISOString():null,String(b.recording_url||""),b.chat_enabled?1:0,status,t,t,a.id).run();if(mode==="camera")await env.DB.prepare("INSERT INTO broadcast_camera_config(broadcast_id,created_at) VALUES(?,?)").bind(r.meta.last_row_id,t).run();await audit(env,a,"broadcast_created",title);return send({id:r.meta.last_row_id,message:"Broadcast created"},201)}
   m=p.match(/^\/api\/admin\/broadcasts\/(\d+)(?:\/(live|end|schedule|camera-ticket))?$/);if(m){const id=+m[1],action=m[2],row=await env.DB.prepare("SELECT b.*,CASE WHEN c.broadcast_id IS NULL THEN 0 ELSE 1 END AS camera_enabled,CASE WHEN c.broadcast_id IS NULL THEN b.mode ELSE 'camera' END AS display_mode FROM broadcasts b LEFT JOIN broadcast_camera_config c ON c.broadcast_id=b.id WHERE b.id=?").bind(id).first<any>();if(!row)return send({detail:"Broadcast not found"},404);
    if(req.method==="PUT"&&!action){const b=await readBody(req),provider=String(b.provider??row.provider),mode=String(b.mode??row.display_mode??row.mode);const startValue=b.scheduled_at===undefined?row.scheduled_at:b.scheduled_at,endValue=b.ends_at===undefined?row.ends_at:b.ends_at;const scheduledAt=startValue?new Date(startValue):null,endsAt=endValue?new Date(endValue):null;if(scheduledAt&&Number.isNaN(scheduledAt.getTime()))return send({detail:"Choose a valid broadcast start date and time."},422);if(endsAt&&(Number.isNaN(endsAt.getTime())||!scheduledAt||endsAt<=scheduledAt))return send({detail:"Automatic end time must be later than the scheduled start time."},422);let embed=String(row.embed_url||"");if(mode==="external"){embed=safeEmbed(provider,String(b.embed_url??row.embed_url));if(!embed)return send({detail:"Invalid supported HTTPS embed URL"},422)}await env.DB.prepare("UPDATE broadcasts SET title=?,description=?,mode=?,provider=?,embed_url=?,playback_url=?,thumbnail_url=?,scheduled_at=?,ends_at=?,recording_url=?,chat_enabled=?,updated_at=? WHERE id=?").bind(String(b.title??row.title).slice(0,140),String(b.description??row.description).slice(0,3000),mode==="camera"?"direct":mode,provider,embed,safeUrl(b.playback_url??row.playback_url),safeUrl(b.thumbnail_url??row.thumbnail_url),scheduledAt?scheduledAt.toISOString():null,endsAt?endsAt.toISOString():null,String(b.recording_url??row.recording_url),b.chat_enabled===undefined?row.chat_enabled:(b.chat_enabled?1:0),stamp(),id).run();if(mode==="camera")await env.DB.prepare("INSERT OR IGNORE INTO broadcast_camera_config(broadcast_id,created_at) VALUES(?,?)").bind(id,stamp()).run();else await env.DB.prepare("DELETE FROM broadcast_camera_config WHERE broadcast_id=?").bind(id).run();return send({message:"Broadcast updated"})}
    if(req.method==="POST"&&action==="live"){const live=await env.DB.prepare("SELECT COUNT(*) n FROM broadcasts WHERE status='live'").first<any>();if(row.status!=="live"&&live.n>=5)return send({detail:"Maximum 5 broadcasts can be live at once"},409);await env.DB.prepare("UPDATE broadcasts SET status='live',started_at=?,ended_at=NULL,updated_at=? WHERE id=?").bind(stamp(),stamp(),id).run();await audit(env,a,"broadcast_started",String(id));return send({message:"Broadcast is now marked live"})}
    if(req.method==="POST"&&action==="end"){await env.DB.prepare("UPDATE broadcasts SET status='ended',ended_at=?,updated_at=? WHERE id=?").bind(stamp(),stamp(),id).run();await audit(env,a,"broadcast_ended",String(id));return send({message:"Broadcast ended"})}
    if(req.method==="POST"&&action==="schedule"){const b=await readBody(req);if(!b.scheduled_at||!Number.isFinite(Date.parse(b.scheduled_at)))return send({detail:"Choose a valid scheduled start date and time."},422);const start=new Date(b.scheduled_at),end=row.ends_at?new Date(row.ends_at):null;if(end&&end<=start)return send({detail:"Automatic end time must be later than the scheduled start time."},422);await env.DB.prepare("UPDATE broadcasts SET status='scheduled',scheduled_at=?,started_at=NULL,ended_at=NULL,updated_at=? WHERE id=?").bind(start.toISOString(),stamp(),id).run();return send({message:"Broadcast scheduled"})}
    if(req.method==="POST"&&action==="camera-ticket"){if(row.status!=="live"||row.display_mode!=="camera")return send({detail:"Start the camera broadcast before connecting"},409);const t=b64(crypto.getRandomValues(new Uint8Array(32)));await env.DB.prepare("INSERT INTO broadcast_events(broadcast_id,event_type,details,created_at) VALUES(?,'camera_ticket',?,?)").bind(id,await hash(t),stamp()).run();return send({ticket:t,expires_in:60})}
    if(req.method==="DELETE"&&!action){await env.DB.prepare("DELETE FROM broadcast_chat_messages WHERE broadcast_id=?").bind(id).run();await env.DB.prepare("DELETE FROM broadcast_events WHERE broadcast_id=?").bind(id).run();await env.DB.prepare("DELETE FROM broadcasts WHERE id=?").bind(id).run();return send({message:"Broadcast deleted"})}
   }
   if(p==="/api/admin/broadcasts/upload-video"&&req.method==="POST"){if(!env.MEDIA)return send({detail:"Configure the R2 MEDIA bucket binding before uploading videos."},503);const contentLength=Number(req.headers.get("content-length")||0);if(contentLength>52*1024*1024)return send({detail:"Video upload request is too large. The maximum video size is 50 MB."},413);const form=await req.formData(),file=form.get("file");if(!(file instanceof File))return send({detail:"Choose a video file."},400);if(file.size>50*1024*1024)return send({detail:"Video must be 50 MB or smaller."},413);const type=file.type.toLowerCase(),ext:any={"video/mp4":"mp4","video/webm":"webm","video/ogg":"ogv","video/quicktime":"mov"}[type];if(!ext)return send({detail:"Upload MP4, WebM, OGG or MOV."},415);const head=new Uint8Array(await file.slice(0,32).arrayBuffer()),valid=(type==="video/mp4"||type==="video/quicktime")&&String.fromCharCode(...head.slice(4,8))==="ftyp"||type==="video/webm"&&head[0]===0x1a&&head[1]===0x45&&head[2]===0xdf&&head[3]===0xa3||type==="video/ogg"&&String.fromCharCode(...head.slice(0,4))==="OggS";if(!valid)return send({detail:"Video file signature does not match its type."},415);const key=`videos/${crypto.randomUUID()}.${ext}`;await mediaUpload(env,key,file.stream(),type);await audit(env,a,"broadcast_video_uploaded",`${key} (${file.size} bytes)`);return send({url:new URL("/uploads/"+key,req.url).toString(),size:file.size,message:"Video uploaded."})}
   if(p==="/api/admin/uploads/video"&&req.method==="POST"){if(!has(a,"posts"))return send({detail:"Permission denied"},403);if(!env.MEDIA)return send({detail:"Configure the R2 MEDIA bucket binding before uploading videos."},503);const form=await req.formData(),file=form.get("file");if(!(file instanceof File))return send({detail:"Choose a video file."},400);if(file.size>50*1024*1024)return send({detail:"Video must be 50 MB or smaller."},413);const type=file.type.toLowerCase(),ext:any={"video/mp4":"mp4","video/webm":"webm","video/ogg":"ogv","video/quicktime":"mov"}[type];if(!ext)return send({detail:"Upload MP4, WebM, OGG or MOV."},415);const head=new Uint8Array(await file.slice(0,32).arrayBuffer()),valid=(ext==="mp4"||ext==="mov")&&String.fromCharCode(...head.slice(4,8))==="ftyp"||ext==="webm"&&head[0]===0x1a&&head[1]===0x45&&head[2]===0xdf&&head[3]===0xa3||ext==="ogv"&&String.fromCharCode(...head.slice(0,4))==="OggS";if(!valid)return send({detail:"Video file signature does not match its type."},415);const key=`videos/${crypto.randomUUID()}.${ext}`;await mediaUpload(env,key,file.stream(),type);const video=new URL("/uploads/"+key,req.url).toString();await audit(env,a,"post_video_uploaded",`${key} (${file.size} bytes)`);return send({url:video,size:file.size})}if(p==="/api/admin/uploads/images"&&req.method==="POST"){if(!has(a,"posts"))return send({detail:"Permission denied"},403);if(!env.MEDIA)return send({detail:"Configure the R2 MEDIA bucket binding before uploading images."},503);const form=await req.formData(),files=form.getAll("files").filter(x=>x instanceof File) as File[];if(!files.length||files.length>8)return send({detail:"Choose between 1 and 8 images."},400);const saved=[];for(const file of files){if(file.size>5*1024*1024)return send({detail:"Each image must be 5 MB or smaller."},413);const type=file.type.toLowerCase(),ext:any={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[type];if(!ext)return send({detail:"Only JPG, PNG and WebP images are allowed."},415);const bytes=new Uint8Array(await file.arrayBuffer()),valid=ext==="jpg"?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:ext==="png"?[137,80,78,71,13,10,26,10].every((v,i)=>v===bytes[i]):String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP";if(!valid)return send({detail:"The uploaded file does not match its declared image format."},415);const key=`images/${crypto.randomUUID()}.${ext}`;await mediaUpload(env,key,bytes,type);saved.push({url:"/uploads/"+key,name:file.name||key})}await audit(env,a,"article_images_uploaded",`${saved.length} image(s)`);return send({images:saved})}
   if(p==="/api/admin/backups"&&req.method==="POST")return send({detail:"D1 backup is managed by Cloudflare, not local file storage."},501);
   // WebRTC signalling relay: the Durable Object isolates each broadcast room.
   const sig=p.match(/^\/api\/broadcasts\/(\d+)\/signal$/);if(sig){const bid=+sig[1],row=await env.DB.prepare("SELECT b.status,CASE WHEN c.broadcast_id IS NULL THEN b.mode ELSE 'camera' END AS mode FROM broadcasts b LEFT JOIN broadcast_camera_config c ON c.broadcast_id=b.id WHERE b.id=?").bind(bid).first<any>();if(!row||row.status!=="live"||row.mode!=="camera")return send({detail:"Camera broadcast is not live"},404);const role=url.searchParams.get("role")||"viewer";if(!["viewer","broadcaster"].includes(role))return send({detail:"Invalid role"},400);if(role==="broadcaster"){const ticket=url.searchParams.get("ticket")||"",h=await hash(ticket);const ev=await env.DB.prepare("SELECT id FROM broadcast_events WHERE broadcast_id=? AND event_type='camera_ticket' AND details=? AND created_at>=? ORDER BY id DESC LIMIT 1").bind(bid,h,new Date(Date.now()-60000).toISOString()).first<any>();if(!ev)return send({detail:"Invalid or expired camera ticket"},401);await env.DB.prepare("DELETE FROM broadcast_events WHERE id=?").bind(ev.id).run()}const id=env.BROADCAST_ROOMS.idFromName(String(bid));return env.BROADCAST_ROOMS.get(id).fetch(req)}
   if(p==="/api/internal/broadcasts/process-schedule"&&req.method==="POST"){const supplied=req.headers.get("X-Scheduler-Secret")||"";if(!env.BROADCAST_SCHEDULER_SECRET||env.BROADCAST_SCHEDULER_SECRET.length<32||supplied!==env.BROADCAST_SCHEDULER_SECRET)return send({detail:"Scheduler authentication failed"},401);return send(await processSchedule(env))}
   return send({detail:"Not found"},404);
  }catch(e:any){console.error("Voice With Hope Worker request failed",e);return send({detail:"Worker request failed. Please try again or contact the administrator."},500)}
 },
 async scheduled(_event:ScheduledController,env:Env,ctx:ExecutionContext){ctx.waitUntil(processSchedule(env))}
};
async function processSchedule(env:Env){
 const t=stamp();const ended=await env.DB.prepare("UPDATE broadcasts SET status='ended',ended_at=?,updated_at=? WHERE status='live' AND ends_at IS NOT NULL AND ends_at<=?").bind(t,t,t).run();
 const live=await env.DB.prepare("SELECT COUNT(*) n FROM broadcasts WHERE status='live'").first<any>();const slots=Math.max(0,5-(live?.n||0));
 let started:any[]=[];if(slots){const due=await env.DB.prepare("SELECT id FROM broadcasts WHERE status='scheduled' AND scheduled_at IS NOT NULL AND scheduled_at<=? ORDER BY scheduled_at,id LIMIT ?").bind(t,slots).all<any>();for(const x of due.results||[]){const r=await env.DB.prepare("UPDATE broadcasts SET status='live',started_at=?,ended_at=NULL,updated_at=? WHERE id=? AND status='scheduled' AND (SELECT COUNT(*) FROM broadcasts WHERE status='live')<5").bind(t,t,x.id).run();if(r.meta.changes)started.push(x.id)}}
 return {ok:true,checked_at:t,started_broadcast_ids:started,ended_count:ended.meta.changes,max_simultaneous_live:5};
}
export class BroadcastRoom {
 state:DurableObjectState;env:Env;
 constructor(state:DurableObjectState,env:Env){this.state=state;this.env=env}
 async fetch(req:Request){
  if(req.headers.get("Upgrade")!=="websocket")return new Response("WebSocket required",{status:426});
  const u=new URL(req.url),role=u.searchParams.get("role")||"viewer",peerId=(u.searchParams.get("peer_id")||crypto.randomUUID()).replace(/[^A-Za-z0-9_-]/g,"").slice(0,80);
  if(!["viewer","broadcaster"].includes(role)||!peerId)return new Response("Invalid signalling identity",{status:400});
  const all=this.state.getWebSockets(),viewers=all.filter(s=>(s.deserializeAttachment() as any)?.role==="viewer"),broadcaster=all.find(s=>(s.deserializeAttachment() as any)?.role==="broadcaster");
  if(role==="viewer"&&viewers.length>=30)return new Response("Viewer limit reached",{status:429});
  if(role==="broadcaster"&&broadcaster)return new Response("Broadcaster already connected",{status:409});
  const pair=new WebSocketPair(),client=pair[0],server=pair[1];server.serializeAttachment({role,peerId});server.accept();
  const send=(s:WebSocket,msg:any)=>{try{s.send(JSON.stringify(msg))}catch{}};
  if(role==="viewer"&&broadcaster)send(broadcaster,{type:"viewer_joined",peer_id:peerId});
  if(role==="broadcaster")for(const v of viewers)send(v,{type:"broadcaster_ready"});
  server.addEventListener("message",ev=>{
    let msg:any;try{msg=JSON.parse(String(ev.data))}catch{return}
    if(!["offer","answer","ice","viewer_ready"].includes(msg.type))return;
    const peers=this.state.getWebSockets(),source=server.deserializeAttachment() as any;
    if(source.role==="viewer"){
      const target=peers.find(s=>(s.deserializeAttachment() as any)?.role==="broadcaster");
      if(msg.type==="viewer_ready"){if(target)send(target,{type:"viewer_joined",peer_id:source.peerId});return}
      if(target)send(target,{type:msg.type,peer_id:source.peerId,data:msg.data});
    }else{
      const targetId=String(msg.peer_id||"");
      const target=peers.find(s=>{const a=s.deserializeAttachment() as any;return a?.role==="viewer"&&a.peerId===targetId});
      if(target)send(target,{type:msg.type,data:msg.data});
    }
  });
  const cleanup=()=>{
    const peers=this.state.getWebSockets(),source=server.deserializeAttachment() as any;
    for(const s of peers){const a=s.deserializeAttachment() as any;
      if(source.role==="broadcaster"&&a?.role==="viewer")send(s,{type:"broadcaster_left"});
      if(source.role==="viewer"&&a?.role==="broadcaster")send(s,{type:"viewer_left",peer_id:source.peerId});
    }
  };
  server.addEventListener("close",cleanup);server.addEventListener("error",cleanup);
  return new Response(null,{status:101,webSocket:client});
 }
}
