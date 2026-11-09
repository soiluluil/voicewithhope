export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  BROADCAST_ROOMS: DurableObjectNamespace;
  APP_SECRET: string;
  FRONTEND_ORIGIN: string;
}
const json = (data: unknown, status=200, extra: Record<string,string>={}) =>
  new Response(JSON.stringify(data), {status, headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...extra}});
const now = () => new Date().toISOString();
const b64u = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
const unb64u = (s:string) => Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((s.length+3)%4)),c=>c.charCodeAt(0));
async function hmac(secret:string, value:string) {
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(value)));
}
async function tokenFor(env:Env, admin:any) {
  const payload=b64u(new TextEncoder().encode(JSON.stringify({sub:admin.id,username:admin.username,role:admin.role,exp:Math.floor(Date.now()/1000)+3600})));
  return payload+"."+b64u(await hmac(env.APP_SECRET,payload));
}
async function getAdmin(req:Request,env:Env) {
  const header=req.headers.get("authorization")||"";
  if(!header.startsWith("Bearer ") || !env.APP_SECRET || env.APP_SECRET.length<32) return null;
  try {
    const [p,s]=header.slice(7).split(".");
    if(b64u(await hmac(env.APP_SECRET,p))!==s) return null;
    const d=JSON.parse(new TextDecoder().decode(unb64u(p)));
    if(d.exp<Math.floor(Date.now()/1000)) return null;
    const row=await env.DB.prepare("SELECT id,username,role,active FROM admins WHERE id=?").bind(d.sub).first<any>();
    return row && row.active ? row : null;
  } catch { return null; }
}
async function verifyPassword(password:string,stored:string) {
  try {
    const [scheme,rounds,salt,digest]=stored.split("$");
    if(scheme!=="pbkdf2_sha256") return false;
    const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
    const bits=new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:unb64u(salt),iterations:Number(rounds)},key,256));
    return b64u(bits)===digest;
  } catch { return false; }
}
function safeEmbed(provider:string, value:string) {
  let u:URL; try {u=new URL(value)} catch {return null}
  if(u.protocol!=="https:") return null;
  const hosts:Record<string,string[]> = {
    youtube:["www.youtube.com","youtube.com","www.youtube-nocookie.com"],
    twitch:["player.twitch.tv","www.twitch.tv"],
    facebook:["www.facebook.com","www.facebook.com"],
    vimeo:["player.vimeo.com","vimeo.com"]
  };
  if(!hosts[provider]?.includes(u.hostname)) return null;
  if(provider==="youtube" && !u.pathname.startsWith("/embed/")) return null;
  if(provider==="twitch" && !u.pathname.startsWith("/")) return null;
  if(provider==="vimeo" && !u.pathname.startsWith("/video/") && u.hostname==="player.vimeo.com") return null;
  return u.toString();
}
async function audit(env:Env,admin:any,action:string,details="") {
  await env.DB.prepare("INSERT INTO audit_logs(admin_id,username,action,details,created_at) VALUES(?,?,?,?,?)")
    .bind(admin.id,admin.username,action,details.slice(0,500),now()).run();
}
async function body(req:Request) { try{return await req.json<any>()}catch{return {}} }

export default {
 async fetch(req:Request,env:Env,ctx:ExecutionContext):Promise<Response> {
  const url=new URL(req.url), path=url.pathname;
  const origin=req.headers.get("origin")||"";
  const allowed=(env.FRONTEND_ORIGIN||"").split(",").map(x=>x.trim()).filter(Boolean);
  const cors:Record<string,string>={"access-control-allow-methods":"GET,POST,PUT,PATCH,DELETE,OPTIONS","access-control-allow-headers":"Authorization,Content-Type","vary":"Origin"};
  if(allowed.includes(origin)) cors["access-control-allow-origin"]=origin;
  if(req.method==="OPTIONS") return new Response(null,{status:204,headers:cors});
  const send=(d:any,s=200,headers:Record<string,string>={})=>json(d,s,{...cors,...headers});
  if(path==="/api/health" && req.method==="GET") return send({ok:true,service:"voice-with-hope-worker",database:"d1"});
  if(path==="/api/admin/login" && req.method==="POST") {
    if(!env.APP_SECRET || env.APP_SECRET.length<32)
      return send({detail:"Server authentication secret is not configured"},503);
    const b=await body(req);
    if(!b.username || !b.password) return send({detail:"Username and password required"},400);
    const epoch=Math.floor(Date.now()/1000);
    const address=req.headers.get("CF-Connecting-IP")||"unknown";
    const addressKey=b64u(await hmac(env.APP_SECRET,address));
    await env.DB.prepare("INSERT INTO admin_login_attempts(address_key,window_started_at,attempts) VALUES(?,?,1) ON CONFLICT(address_key) DO UPDATE SET attempts=CASE WHEN window_started_at < ? THEN 1 ELSE attempts+1 END, window_started_at=CASE WHEN window_started_at < ? THEN excluded.window_started_at ELSE window_started_at END")
      .bind(addressKey,epoch,epoch-600,epoch-600).run();
    const limit=await env.DB.prepare("SELECT attempts,window_started_at FROM admin_login_attempts WHERE address_key=?").bind(addressKey).first<any>();
    if(limit && limit.attempts>8) {
      const retry=Math.max(1,Number(limit.window_started_at)+600-epoch);
      return send({detail:"Too many sign-in attempts. Try again later."},429,{"retry-after":String(retry)});
    }
    if(epoch%60===0) await env.DB.prepare("DELETE FROM admin_login_attempts WHERE window_started_at < ?").bind(epoch-86400).run();
    const row=await env.DB.prepare("SELECT * FROM admins WHERE username=? AND active=1").bind(String(b.username).trim()).first<any>();
    if(!row || !await verifyPassword(String(b.password),row.password_hash)) return send({detail:"Invalid credentials"},401);
    await env.DB.prepare("DELETE FROM admin_login_attempts WHERE address_key=?").bind(addressKey).run();
    await env.DB.prepare("UPDATE admins SET last_login=? WHERE id=?").bind(now(),row.id).run();
    const admin={id:row.id,username:row.username,role:row.role};
    await audit(env,admin,"login","Administrator signed in");
    return send({access_token:await tokenFor(env,admin),token_type:"bearer",expires_in:3600,admin});
  }
  if(path==="/api/broadcasts/current" && req.method==="GET") {
    const row=await env.DB.prepare("SELECT id,title,description,thumbnail_url,mode,provider,embed_url,playback_url,status,scheduled_at,started_at,ended_at,recording_url,chat_enabled,viewer_count FROM broadcasts WHERE status='live' AND mode='external' ORDER BY started_at DESC LIMIT 1").first();
    return send({broadcast:row||null});
  }
  if(path==="/api/broadcasts" && req.method==="GET") {
    const rows=await env.DB.prepare("SELECT id,title,description,thumbnail_url,mode,provider,embed_url,playback_url,status,scheduled_at,started_at,ended_at,recording_url,chat_enabled,viewer_count FROM broadcasts WHERE mode='external' AND status IN ('live','scheduled','ended','archived') ORDER BY CASE status WHEN 'live' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END, COALESCE(scheduled_at,started_at) DESC LIMIT 50").all();
    return send({items:rows.results});
  }
  const admin=await getAdmin(req,env);
  if(path.startsWith("/api/admin/") && !admin) return send({detail:"Admin login required"},401);
  // Broadcast metadata and live controls are restricted to the Super Admin.
  // The role is read from D1 by getAdmin, so changing a role takes effect immediately.
  if(path.startsWith("/api/admin/broadcasts") && admin?.role!=="super_admin")
    return send({detail:"Super Admin permission required"},403);
  if(path==="/api/admin/broadcasts" && req.method==="GET") {
    const rows=await env.DB.prepare("SELECT * FROM broadcasts ORDER BY created_at DESC LIMIT 200").all();
    return send({items:rows.results});
  }
  if(path==="/api/admin/broadcasts" && req.method==="POST") {
    const b=await body(req);
    const title=String(b.title||"").trim(), mode=String(b.mode||"external"), provider=String(b.provider||"");
    if(title.length<3 || title.length>140 || mode!=="external") return send({detail:"Only supported external platform broadcasts are currently available"},400);
    let embed="";
    embed=safeEmbed(provider,String(b.embed_url||""))||"";
    if(!embed)return send({detail:"Use a supported HTTPS embed URL (YouTube, Twitch, Facebook or Vimeo)"},400);
    const t=now();
    const result=await env.DB.prepare("INSERT INTO broadcasts(title,description,thumbnail_url,mode,provider,embed_url,playback_url,status,scheduled_at,chat_enabled,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'draft',?,?,?, ?,?)")
      .bind(title,String(b.description||"").slice(0,3000),String(b.thumbnail_url||"").slice(0,1000),mode,provider,embed,String(b.playback_url||"").slice(0,1000),b.scheduled_at||null,b.chat_enabled?1:0,admin.id,t,t).run();
    await audit(env,admin,"broadcast_create",title);
    return send({id:result.meta.last_row_id,message:"Broadcast saved as draft"},201);
  }
  const bm=path.match(/^\/api\/admin\/broadcasts\/(\d+)(?:\/(live|end|schedule))?$/);
  if(bm) {
    const id=Number(bm[1]), action=bm[2];
    const row=await env.DB.prepare("SELECT * FROM broadcasts WHERE id=?").bind(id).first<any>();
    if(!row) return send({detail:"Broadcast not found"},404);
    if(req.method==="PUT" && !action) {
      const b=await body(req);
      if(row.mode!=="external") return send({detail:"Unsupported legacy broadcast mode"},409);
      const provider=String(b.provider??row.provider);
      const embed=safeEmbed(provider,String(b.embed_url??row.embed_url))||"";
      if(!embed)return send({detail:"Invalid supported embed URL"},400);
      const title=String(b.title??row.title).trim();
      if(title.length<3 || title.length>140) return send({detail:"Title must be between 3 and 140 characters"},400);
      await env.DB.prepare("UPDATE broadcasts SET title=?,description=?,thumbnail_url=?,provider=?,embed_url=?,recording_url=?,chat_enabled=?,updated_at=? WHERE id=?")
       .bind(title,String(b.description??row.description).slice(0,3000),String(b.thumbnail_url??row.thumbnail_url).slice(0,1000),provider,embed,String(b.recording_url??row.recording_url).slice(0,1000),b.chat_enabled===undefined?row.chat_enabled:(b.chat_enabled?1:0),now(),id).run();
      await audit(env,admin,"broadcast_update",String(id));return send({message:"Broadcast updated"});
    }
    if(req.method==="POST" && action==="live") {
      if(row.mode!=="external") return send({detail:"This legacy direct-stream record has no supported media delivery"},409);
      await env.DB.prepare("UPDATE broadcasts SET status='ended',ended_at=?,updated_at=? WHERE status='live'").bind(now(),now()).run();
      await env.DB.prepare("UPDATE broadcasts SET status='live',started_at=?,ended_at=NULL,updated_at=? WHERE id=?").bind(now(),now(),id).run();
      await audit(env,admin,"broadcast_go_live",String(id));return send({message:"Broadcast is live"});
    }
    if(req.method==="POST" && action==="end") {
      await env.DB.prepare("UPDATE broadcasts SET status='ended',ended_at=?,updated_at=? WHERE id=?").bind(now(),now(),id).run();
      await audit(env,admin,"broadcast_end",String(id));return send({message:"Broadcast ended"});
    }
    if(req.method==="POST" && action==="schedule") {
      const b=await body(req);if(!b.scheduled_at || Number.isNaN(Date.parse(b.scheduled_at)))return send({detail:"Valid scheduled_at required"},400);
      await env.DB.prepare("UPDATE broadcasts SET status='scheduled',scheduled_at=?,updated_at=? WHERE id=?").bind(b.scheduled_at,now(),id).run();
      await audit(env,admin,"broadcast_schedule",String(id));return send({message:"Broadcast scheduled"});
    }
    if(req.method==="DELETE" && !action) {
      await env.DB.prepare("DELETE FROM broadcast_chat_messages WHERE broadcast_id=?").bind(id).run();
      await env.DB.prepare("DELETE FROM broadcast_events WHERE broadcast_id=?").bind(id).run();
      await env.DB.prepare("DELETE FROM broadcasts WHERE id=?").bind(id).run();
      await audit(env,admin,"broadcast_delete",String(id));return send({message:"Broadcast deleted"});
    }
  }
  // A Durable Object signalling relay without authenticated broadcaster/viewer
  // clients and a media transport is not a usable broadcast feature. Keep it
  // unreachable until the complete media path is implemented and reviewed.
  return send({detail:"Not found"},404);
 }
};

export class BroadcastRoom {
 state:DurableObjectState; env:Env; sessions:Set<WebSocket>=new Set();
 constructor(state:DurableObjectState,env:Env){this.state=state;this.env=env;}
 async fetch(req:Request) {
  if(req.headers.get("Upgrade")!=="websocket") return new Response("WebSocket required",{status:426});
  const pair=new WebSocketPair();const client=pair[0],server=pair[1];server.accept();this.sessions.add(server);
  server.addEventListener("message",e=>{for(const peer of this.sessions)if(peer!==server)try{peer.send(e.data)}catch{}});
  const close=()=>{this.sessions.delete(server);for(const peer of this.sessions)try{peer.send(JSON.stringify({type:"peer-left"}))}catch{}};
  server.addEventListener("close",close);server.addEventListener("error",close);
  server.send(JSON.stringify({type:"room-state",participants:this.sessions.size}));
  for(const peer of this.sessions)if(peer!==server)try{peer.send(JSON.stringify({type:"peer-joined"}))}catch{}
  return new Response(null,{status:101,webSocket:client});
 }
}
