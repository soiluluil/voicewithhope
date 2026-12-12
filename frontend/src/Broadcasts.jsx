import React,{useEffect,useRef,useState} from "react";
// In local Vite development, send API requests directly to the FastAPI server.
 // For deployment, set VITE_API_URL to the deployed backend origin.
// Production defaults to the Cloudflare Worker. VITE_API_URL can override this at build time.
const API=(import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://127.0.0.1:8000" : "https://voicewithhope.withsohil.workers.dev")).replace(/\/+$/,"");
function toLocalDateTimeInput(value) {
  if(!value) return "";
  const d=new Date(value);
  if(Number.isNaN(d.getTime())) return "";
  const pad=n=>String(n).padStart(2,"0");
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function localInputToISO(value) {
  if(!value) return "";
  const d=new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}
function toProviderEmbedUrl(value,provider) {
  const raw=(value||"").trim();
  if(!raw) return "";
  try {
    const u=new URL(raw);
    if(u.protocol!=="https:" && u.hostname!=="localhost") return raw;
    if(provider==="youtube") {
      let id="";
      if(u.hostname==="youtu.be") id=u.pathname.split("/").filter(Boolean)[0]||"";
      else if(u.hostname.endsWith("youtube.com") || u.hostname.endsWith("youtube-nocookie.com")) {
        if(u.pathname==="/watch") id=u.searchParams.get("v")||"";
        else if(u.pathname.startsWith("/live/") || u.pathname.startsWith("/shorts/") || u.pathname.startsWith("/embed/")) id=u.pathname.split("/").filter(Boolean).slice(-1)[0]||"";
      }
      if(id && !u.pathname.startsWith("/embed/")) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`;
    }
    if(provider==="vimeo" && u.hostname==="vimeo.com") {
      const id=u.pathname.split("/").filter(Boolean)[0];
      if(id && [...id].every(ch=>ch>="0" && ch<="9")) return `https://player.vimeo.com/video/${id}`;
    }
    return raw;
  } catch { return raw; }
}
async function call(path,{token,...opts}={}) {
  let r;
  try {
    r=await fetch(API+path,{...opts,headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{}),...(opts.headers||{})}});
  } catch (err) {
    throw new Error(`Cannot reach the broadcast backend at ${API || "the current website origin"}. Start FastAPI and check VITE_API_URL/CORS. (${err?.message || "Network error"})`);
  }
  const d=await r.json().catch(()=>({}));
  if(!r.ok) {
    const detail = Array.isArray(d.detail)
      ? d.detail.map(x=>x.msg||JSON.stringify(x)).join("; ")
      : (typeof d.detail==="string" ? d.detail : "");
    throw new Error(detail || `Broadcast request failed (${r.status})`);
  }
  return d;
}
function autoplayEmbedUrl(item) {
  const raw=(item.embed_url||"").trim();
  if(!raw) return "";
  try {
    let u=new URL(raw);
    const host=window.location.hostname;
    // Twitch requires the exact embedding site's hostname in its parent parameter.
    if(item.provider==="twitch" && /(^|\.)twitch\.tv$/i.test(u.hostname) && !u.hostname.startsWith("player.")) {
      const channel=u.pathname.split("/").filter(Boolean)[0];
      if(channel) { u=new URL("https://player.twitch.tv/"); u.searchParams.set("channel",channel); }
    }
    if(item.provider==="twitch" && u.hostname==="player.twitch.tv") u.searchParams.set("parent",host);
    if(item.provider==="youtube" || u.hostname.includes("youtube.com") || u.hostname.includes("youtube-nocookie.com")) {
      u.searchParams.set("autoplay","1");
      u.searchParams.set("mute","1");
      u.searchParams.set("playsinline","1");
      return u.toString();
    }
    // Provider autoplay may be blocked by the provider/browser even when requested.
    u.searchParams.set("autoplay","1");
    u.searchParams.set("muted","1");
    return u.toString();
  } catch { return raw; }
}

const ICE_SERVERS=[{urls:"stun:stun.cloudflare.com:3478"},{urls:"stun:stun.l.google.com:19302"}];
function signalUrl(path) {
  const base = API || window.location.origin;
  return base.replace(/^http:/,"ws:").replace(/^https:/,"wss:") + path;
}
function CameraViewer({item}) {
  const videoRef=useRef(null);
  const [state,setState]=useState("Connecting to live camera…");
  useEffect(()=>{
    let alive=true, ws=null, pc=null;
    const peerId=(globalThis.crypto?.randomUUID?.()||Math.random().toString(36).slice(2)+Date.now()).replace(/[^A-Za-z0-9_-]/g,"").slice(0,70);
    const start=()=>{
      ws=new WebSocket(signalUrl(`/api/broadcasts/${item.id}/signal?role=viewer&peer_id=${peerId}`));
      pc=new RTCPeerConnection({iceServers:ICE_SERVERS});
      pc.ontrack=e=>{if(alive&&videoRef.current){videoRef.current.srcObject=e.streams[0];videoRef.current.play().catch(()=>{});setState("Live camera connected");}};
      pc.onicecandidate=e=>{if(e.candidate&&ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify({type:"ice",data:e.candidate.toJSON()}));};
      pc.onconnectionstatechange=()=>{if(alive&&["failed","disconnected"].includes(pc.connectionState))setState("Camera connection interrupted. Retrying may be needed.");};
      ws.onopen=()=>ws.send(JSON.stringify({type:"viewer_ready"}));
      ws.onmessage=async ev=>{
        const msg=JSON.parse(ev.data||"{}");
        try{
          if(msg.type==="offer"){
            await pc.setRemoteDescription(msg.data);
            const answer=await pc.createAnswer(); await pc.setLocalDescription(answer);
            ws.send(JSON.stringify({type:"answer",data:pc.localDescription}));
          } else if(msg.type==="ice"&&msg.data) await pc.addIceCandidate(msg.data);
          else if(msg.type==="broadcaster_ready"){if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify({type:"viewer_ready"}));setState("Broadcaster connected; starting video…");}
          else if(msg.type==="broadcaster_left")setState("Broadcaster disconnected");
        }catch(err){setState("Could not establish camera connection");}
      };
      ws.onerror=()=>{if(alive)setState("Camera signalling unavailable");};
    };
    start();
    return()=>{alive=false;try{ws?.close()}catch{};try{pc?.close()}catch{}};
  },[item.id]);
  return <div style={{background:"#080d14",borderRadius:12,overflow:"hidden"}}>
    <video ref={videoRef} autoPlay playsInline controls muted
  style={{width:"100%",aspectRatio:"16/9",display:"block",background:"#080d14"}}
/>
    <small style={{display:"block",padding:8,color:"#c5cbd5"}}>{state}. If viewers cannot connect across networks, configure a TURN relay.</small>
  </div>;
}
function CameraBroadcaster({item,token}) {
  const videoRef=useRef(null), wsRef=useRef(null), peersRef=useRef({});
  const [state,setState]=useState("Camera not connected");
  const [busy,setBusy]=useState(false);
  async function startCamera(){
    setBusy(true);
    try{
      const stream=await navigator.mediaDevices.getUserMedia({video:true,audio:true});
      if(videoRef.current){videoRef.current.srcObject=stream;await videoRef.current.play().catch(()=>{});}
      const ticket=await call(`/api/admin/broadcasts/${item.id}/camera-ticket`,{token,method:"POST"});
      const ws=new WebSocket(signalUrl(`/api/broadcasts/${item.id}/signal?role=broadcaster&ticket=${encodeURIComponent(ticket.ticket)}`));
      wsRef.current=ws;
      ws.onopen=()=>setState("Camera is live. Keep this tab open.");
      ws.onmessage=async ev=>{
        const msg=JSON.parse(ev.data||"{}");
        if(msg.type==="viewer_joined"){
          const peerId=msg.peer_id;
          const pc=new RTCPeerConnection({iceServers:ICE_SERVERS});
          peersRef.current[peerId]=pc;
          stream.getTracks().forEach(track=>pc.addTrack(track,stream));
          pc.onicecandidate=e=>{if(e.candidate&&ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify({type:"ice",peer_id:peerId,data:e.candidate.toJSON()}));};
          const offer=await pc.createOffer();await pc.setLocalDescription(offer);
          ws.send(JSON.stringify({type:"offer",peer_id:peerId,data:pc.localDescription}));
        } else if(msg.type==="answer"){
          await peersRef.current[msg.peer_id]?.setRemoteDescription(msg.data);
        } else if(msg.type==="ice"){
          await peersRef.current[msg.peer_id]?.addIceCandidate(msg.data).catch(()=>{});
        } else if(msg.type==="viewer_left"){
          peersRef.current[msg.peer_id]?.close();delete peersRef.current[msg.peer_id];
        }
      };
      ws.onerror=()=>setState("Signalling connection failed. Check backend WebSocket support.");
      ws.onclose=()=>setState("Camera connection closed");
    }catch(err){setState(err.message||"Camera/microphone permission was denied or unavailable.");}
    finally{setBusy(false);}
  }
  function stopCamera(){
    Object.values(peersRef.current).forEach(pc=>pc.close());peersRef.current={};
    try{wsRef.current?.close()}catch{}
    const stream=videoRef.current?.srcObject;
    stream?.getTracks().forEach(t=>t.stop());
    if(videoRef.current)videoRef.current.srcObject=null;
    setState("Camera stopped. End the broadcast separately when finished.");
  }
  useEffect(()=>()=>stopCamera(),[]);
  return <div style={{display:"grid",gap:8,background:"#172334",padding:12,borderRadius:12}}>
    <video ref={videoRef} muted autoPlay playsInline style={{width:"100%",aspectRatio:"16/9",background:"#080d14",borderRadius:8}}/>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      <button type="button" onClick={startCamera} disabled={busy}>{busy?"Connecting…":"Start camera + microphone"}</button>
      <button type="button" onClick={stopCamera}>Stop camera</button>
    </div><small>{state}</small>
  </div>;
}

function Player({item}) {
 const [visible,setVisible]=useState(false);
 const [node,setNode]=useState(null);
 const videoRef=useRef(null);
 useEffect(()=>{
   if(!node) return;
   if(!("IntersectionObserver" in window)){setVisible(true);return;}
   const observer=new IntersectionObserver(entries=>{
     const entry=entries[0];
     setVisible(!!entry && entry.isIntersecting);
   },{root:null,rootMargin:"120px 0px",threshold:0.15});
   observer.observe(node);
   return()=>observer.disconnect();
 },[node]);
 useEffect(()=>{
   const video=videoRef.current;
   if(!video) return;
   if(visible) video.play().catch(()=>{});
   else video.pause();
 },[visible,item.playback_url]);
 if(item.mode==="external" && item.embed_url && item.embed_url.startsWith("https://")) return <div ref={setNode} style={{width:"100%",aspectRatio:"16/9",background:"#080d14",borderRadius:14,overflow:"hidden"}}>
   {visible?<iframe title={item.title} src={autoplayEmbedUrl(item)} loading="eager" style={{width:"100%",height:"100%",minWidth:0,border:0,display:"block"}} allow="autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen/>:<div style={{width:"100%",height:"100%",display:"grid",placeItems:"center",color:"#c5cbd5"}}>{item.thumbnail_url?<img src={item.thumbnail_url} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:"Video will load when this broadcast appears on screen."}</div>}
 </div>;
 if(item.mode==="camera"||item.camera_enabled) return <CameraViewer item={item}/>;
if (item.mode === "direct" && item.playback_url) {
  return (
    <div
      ref={setNode}
      style={{
        width: "100%",
        aspectRatio: "16 / 9",
        background: "#080d14",
        overflow: "hidden",
        borderRadius: "12px"
      }}
    >
      <video
        ref={videoRef}
        src={item.playback_url}
        controls
        muted
        autoPlay
        playsInline
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          display: "block",
          background: "#080d14"
        }}
      />
    </div>
  );
}
 return <div style={{aspectRatio:"16/9",display:"grid",placeItems:"center",background:"#151923",color:"white",borderRadius:14}}>Stream source is not connected yet.</div>;
}
export function BroadcastSection(){
 const [items,setItems]=useState([]),[upcoming,setUpcoming]=useState([]),[error,setError]=useState("");
 useEffect(()=>{
   let alive=true;
   const load=async()=>{
     try {
       const [current,list]=await Promise.all([call("/api/broadcasts/current"),call("/api/broadcasts")]);
       if(alive){
         const live=current.broadcasts || (current.broadcast?[current.broadcast]:[]);
         setItems(live.slice(0,5));
         setUpcoming((list.items||[]).filter(x=>x.status==="scheduled"||x.status==="ended"));
         setError("");
       }
     } catch(e) { if(alive)setError(e.message); }
   };
   load();
   const id=setInterval(load,10000);
   return()=>{alive=false;clearInterval(id)};
 },[]);
 return <section id="broadcast" style={{padding:"70px max(6vw,24px)",background:"#101722",color:"#fff"}}>
  <div className="section-tag">VOICE WITH HOPE / LIVE</div>
  <div style={{display:"flex",gap:16,alignItems:"center",flexWrap:"wrap"}}><h2 style={{fontSize:"clamp(32px,5vw,54px)",margin:"12px 0"}}>Live <em>broadcast.</em></h2>{items.length>0&&<span style={{background:"#c9162b",padding:"6px 12px",borderRadius:30,fontSize:12,fontWeight:800}}>● {items.length} LIVE</span>}</div>
  {items.length>0?<><style>{`.vwh-live-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:20px;align-items:start;width:100%}.vwh-live-card{width:100%;min-width:0;box-sizing:border-box;background:#172334;padding:12px;border-radius:14px;border:1px solid #344154}.vwh-live-card h3{font-size:clamp(15px,1.5vw,20px)}`}</style><div className="vwh-live-grid">{items.map(item=><article className="vwh-live-card" key={item.id}><Player item={item}/><div style={{padding:"6px 2px 2px"}}><div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><h3 style={{margin:"7px 0",fontSize:20}}>{item.title}</h3><span style={{background:"#c9162b",padding:"4px 8px",borderRadius:20,fontSize:10,fontWeight:800}}>LIVE</span></div><p style={{color:"#c5cbd5",lineHeight:1.5,fontSize:14}}>{item.description}</p><small style={{color:"#aeb7c5"}}>{item.mode==="external"?(item.provider||"External")+" stream":(item.mode==="camera"||item.camera_enabled)?"Camera + microphone stream":"Recorded video premiere"} · {item.viewer_count||0} viewers</small>{item.chat_enabled&&<p style={{color:"#aeb7c5",fontSize:12}}>Chat availability depends on the connected streaming provider.</p>}</div></article>)}</div></>:<p style={{color:"#c5cbd5"}}>{error||"There is no live broadcast right now. Check the upcoming and previous broadcasts below."}</p>}
  {upcoming.length>0&&<div style={{marginTop:30}}><h3>Upcoming & previous broadcasts</h3><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:14}}>{upcoming.map(x=><article key={x.id} style={{background:"#1a2533",padding:16,borderRadius:12}}>{x.thumbnail_url&&<img src={x.thumbnail_url} alt="" style={{width:"100%",aspectRatio:"16/9",objectFit:"cover",borderRadius:8}}/>}<b>{x.title}</b><p style={{color:"#c5cbd5",fontSize:13}}>{x.status==="scheduled"?"Scheduled: "+new Date(x.scheduled_at).toLocaleString():"Previous broadcast"}</p>{x.recording_url&&<a href={x.recording_url} target="_blank" rel="noreferrer">Watch recording ↗</a>}</article>)}</div></div>}
  <p style={{color:"#9eacbd",fontSize:12,marginTop:18}}>Videos attempt muted autoplay when they enter the screen. Turn on sound using the player controls.</p>
 </section>;
}
export function BroadcastAdmin({token}){
 const empty={title:"",description:"",mode:"external",provider:"youtube",embed_url:"",playback_url:"",thumbnail_url:"",scheduled_at:"",ends_at:"",recording_url:"",chat_enabled:false};
 const [form,setForm]=useState(empty),[items,setItems]=useState([]),[editing,setEditing]=useState(null),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 async function load(){const d=await call("/api/admin/broadcasts",{token});setItems(d.items||[])}
 useEffect(()=>{
   let alive=true;
   const refresh=()=>load().catch(e=>{if(alive)setMessage(e.message)});
   refresh();
   const id=setInterval(refresh,15000);
   return()=>{alive=false;clearInterval(id)};
 },[token]);
 async function save(e){e.preventDefault();setBusy(true);setMessage("");try{
    if(form.ends_at && (!form.scheduled_at || new Date(form.ends_at)<=new Date(form.scheduled_at))) {
      throw new Error("Automatic end time must be later than the start time.");
    }
    const payload={...form,embed_url:toProviderEmbedUrl(form.embed_url,form.provider)};
    if(editing)await call(`/api/admin/broadcasts/${editing}`,{token,method:"PUT",body:JSON.stringify(payload)});
    else await call("/api/admin/broadcasts",{token,method:"POST",body:JSON.stringify(payload)});setForm(empty);setEditing(null);await load();setMessage("Broadcast saved.");}catch(e){setMessage(e.message)}finally{setBusy(false)}}
 async function action(id,verb,method="POST",payload={}){setMessage("");const item=items.find(x=>x.id===id);try{await call(`/api/admin/broadcasts/${id}/${verb}`,{token,method,body:JSON.stringify(payload)});await load();setMessage(verb==="live"&&(item?.mode==="camera"||item?.camera_enabled)?"Broadcast is live. Press Start camera + microphone below to show your video.":verb==="live"?"Broadcast is now live.":verb==="end"?"Broadcast ended.":verb==="schedule"?"Broadcast scheduled.":"Broadcast updated.");}catch(e){setMessage(e.message||"Broadcast action failed.")}}
 async function remove(id){if(!confirm("Delete this broadcast permanently?"))return;setMessage("");try{await call(`/api/admin/broadcasts/${id}`,{token,method:"DELETE"});await load();setMessage("Broadcast deleted.");}catch(e){setMessage(e.message||"Could not delete broadcast.")}}
 return <div style={{display:"grid",gap:18}}>
  <section className="admin-panel" style={{background:"var(--admin-card)",color:"var(--admin-text)",border:"1px solid var(--admin-border)",padding:18,borderRadius:12}}><h2>{editing?"Edit broadcast":"Create broadcast"}</h2><form onSubmit={save} style={{display:"grid",gap:10}}>
   <input required minLength="3" maxLength="140" placeholder="Broadcast title" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/>
   <textarea placeholder="Description" value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/>
   <select value={form.mode} onChange={e=>setForm({...form,mode:e.target.value})}><option value="external">External provider embed</option><option value="direct">Recorded video / video premiere</option><option value="camera">System camera + microphone</option></select>
   {form.mode==="camera"&&<small style={{color:"var(--admin-muted)"}}>Save the broadcast, choose Go live in the library, then press Start camera + microphone below. Your live preview appears here; public viewers see it muted until they turn on sound.</small>}
   {form.mode==="external"&&<select value={form.provider} onChange={e=>setForm({...form,provider:e.target.value})}><option value="youtube">YouTube Live</option><option value="x">X (Twitter) Live / official embed</option><option value="twitch">Twitch</option><option value="facebook">Facebook Live</option><option value="vimeo">Vimeo</option><option value="news">News website live player</option><option value="custom">Other official embeddable player</option></select>}
   {form.mode === "external" && <input required placeholder="Official HTTPS embed/player URL (iframe src)" value={form.embed_url} onChange={(e) => setForm({ ...form, embed_url: e.target.value })} />}
   {form.mode === "external" && <small style={{ color: "var(--admin-muted)" }}>Use the provider's official Embed / Share player URL. The source website must permit embedding.</small>}
   {form.mode==="direct"&&<label>Upload recorded video (MP4, WebM, OGG or MOV; max 300 MB) <input type="file" accept="video/mp4,video/webm,video/ogg,video/quicktime" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;const data=new FormData();data.append("file",file);try{const response=await fetch(API+"/api/admin/broadcasts/upload-video",{method:"POST",headers:{Authorization:"Bearer "+token},body:data});const result=await response.json();if(!response.ok)throw new Error(result.detail||"Upload failed");setForm(f=>({...f,playback_url:result.url}));setMessage("Video uploaded. Save this broadcast to use it.");}catch(err){setMessage(err.message);}}}/><small>Uploaded file will be stored on the backend host. Large files need persistent storage and sufficient hosting limits.</small></label>}
   {form.mode==="direct"&&<input placeholder="Or enter an HTTPS video playback URL" value={form.playback_url||""} onChange={e=>setForm({...form,playback_url:e.target.value})}/>}
   <input placeholder="Thumbnail image URL (optional)" value={form.thumbnail_url} onChange={e=>setForm({...form,thumbnail_url:e.target.value})}/>
   <label>Start date & time (optional) <input type="datetime-local" value={toLocalDateTimeInput(form.scheduled_at)} onChange={e=>setForm({...form,scheduled_at:localInputToISO(e.target.value)})}/></label>
   <label>Automatic end date & time (optional) <input type="datetime-local" min={toLocalDateTimeInput(form.scheduled_at)} value={toLocalDateTimeInput(form.ends_at)} onChange={e=>setForm({...form,ends_at:localInputToISO(e.target.value)})}/></label>
   <small style={{color:"var(--admin-muted)"}}>Times are selected in your device's local timezone. Automatic start/end is checked by Cloudflare Cron (normally within about one minute).</small>
   <input placeholder="Recording URL (optional)" value={form.recording_url} onChange={e=>setForm({...form,recording_url:e.target.value})}/>
   <label><input type="checkbox" checked={form.chat_enabled} onChange={e=>setForm({...form,chat_enabled:e.target.checked})}/> Enable provider chat when available</label>
   <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="btn light" disabled={busy}>{busy?"Saving…":"Save broadcast"}</button>{editing&&<button type="button" onClick={()=>{setEditing(null);setForm(empty)}}>Cancel edit</button>}</div>
  </form>{message&&<p role="status">{message}</p>}</section>
  <section className="admin-panel" style={{background:"var(--admin-card)",color:"var(--admin-text)",border:"1px solid var(--admin-border)",padding:18,borderRadius:12}}><h2>Broadcast library <small style={{fontWeight:400,color:"var(--admin-muted)"}}>· Maximum 5 can be LIVE together</small></h2>{items.map(x=><article key={x.id} style={{borderTop:"1px solid var(--admin-border)",padding:"14px 0",display:"flex",gap:12,justifyContent:"space-between",flexWrap:"wrap"}}><div><b>{x.title}</b><div>{x.camera_enabled?"camera":x.mode} · {x.status} · {x.provider||"Direct"}</div><small>Starts: {x.scheduled_at?new Date(x.scheduled_at).toLocaleString():x.started_at?new Date(x.started_at).toLocaleString():"Not scheduled"}{x.ends_at?" · Auto-ends: "+new Date(x.ends_at).toLocaleString():""}</small></div><div style={{display:"flex",gap:6,flexWrap:"wrap"}}><button onClick={()=>{setEditing(x.id);setForm({...empty,...x,mode:x.camera_enabled?"camera":x.mode,chat_enabled:!!x.chat_enabled})}}>Edit</button><button onClick={()=>action(x.id,"live")}>Go live</button><button onClick={()=>action(x.id,"end")}>End</button><button onClick={()=>action(x.id,"schedule","POST",{scheduled_at:x.scheduled_at||new Date(Date.now()+3600000).toISOString()})}>Schedule</button><button onClick={()=>remove(x.id)}>Delete</button></div>{x.status==="live"&&(x.mode==="camera"||x.camera_enabled)&&<div style={{width:"100%",flexBasis:"100%"}}><CameraBroadcaster item={x} token={token}/></div>}</article>)}{!items.length&&<p>No broadcasts created yet.</p>}</section>
 </div>;
}
