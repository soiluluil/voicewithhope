import React,{useEffect,useRef,useState} from "react";
import {Routes,Route,Link,useNavigate,useLocation} from "react-router-dom";
import {motion} from "framer-motion";
import {ArrowLeft,ArrowRight,ArrowUpRight,Globe2,Menu,X,Heart,Vote,Shield,Plus,LogOut,Trash2,Check,Users,Newspaper,Sun,Moon} from "lucide-react";
import { FaInstagram } from "react-icons/fa";
import { BroadcastSection, BroadcastAdmin } from "./Broadcasts.jsx"; 
import logo from "./assets/vwh-logo.jpg";
import worldFlags from "./assets/world-flags-unity.jpg";
import peopleUnity from "./assets/people-unity.jpg";





// Production defaults to the Cloudflare Worker. VITE_API_URL can override this at build time.
const API=(import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://127.0.0.1:8000" : "https://voicewithhope.withsohil.workers.dev")).replace(/\/+$/,"");
function normalizePermissions(value){
  if(Array.isArray(value))return value.filter(x=>typeof x==="string");
  if(typeof value==="string"){try{const parsed=JSON.parse(value);return Array.isArray(parsed)?parsed.filter(x=>typeof x==="string"):[];}catch{return [];}}
  return [];
}
async function api(path,opts={}){const isForm=opts.body instanceof FormData;const headers={...(isForm?{}:{"Content-Type":"application/json"}),...(opts.token?{Authorization:"Bearer "+opts.token}:{}),...opts.headers};const r=await fetch(API+path,{...opts,headers});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.detail||"Something went wrong");return d}

function trackPage(page){
  try{
    let sid=sessionStorage.getItem("vwh_analytics_session");
    if(!sid){sid=(window.crypto?.randomUUID?.()||("s"+Math.random().toString(36).slice(2)+Date.now()));sessionStorage.setItem("vwh_analytics_session",sid);}
    const ref=document.referrer||"";
    const source=!ref?"direct":/google|bing|duckduckgo|yahoo/i.test(ref)?"search":/instagram|facebook|tiktok|x\.com|twitter/i.test(ref)?"social":"referral";
    fetch(API+"/api/analytics/event",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({session_id:sid,page,source})}).catch(()=>{});
  }catch(_){}
}

function applyThemeConfig(config){
  let mode=config?.mode==="dark"?"dark":"light";
  try{
    const personal=localStorage.getItem("vwh_mode_preference");
    if(personal==="dark"||personal==="light") mode=personal;
  }catch(_){}
  const accent=/^#[0-9a-fA-F]{6}$/.test(config?.accent_color||"")?config.accent_color:"#760018";
  document.documentElement.dataset.vwhTheme="original";
  document.documentElement.dataset.vwhMode=mode;
  document.documentElement.style.setProperty("--red",accent);
  document.documentElement.style.setProperty("--vwh-accent",accent);
  document.body.dataset.vwhTheme="original";
  document.body.dataset.vwhMode=mode;
  document.body.style.setProperty("--red",accent);
  document.body.style.setProperty("--vwh-accent",accent);
  const donateUrl=typeof config?.donate_image_url==="string"&&/^https?:\/\//i.test(config.donate_image_url)?config.donate_image_url:"";
  if(donateUrl) document.documentElement.style.setProperty("--vwh-donate-image",`url("${donateUrl.replace(/["\\\n\r]/g,"")}")`); else document.documentElement.style.removeProperty("--vwh-donate-image");
  window.dispatchEvent(new Event("vwh-theme-change"));
}

function setPreferredMode(mode){
  const next=mode==="dark"?"dark":"light";
  try{localStorage.setItem("vwh_mode_preference",next);}catch(_){ }
  document.documentElement.dataset.vwhMode=next;
  document.body.dataset.vwhMode=next;
  window.dispatchEvent(new Event("vwh-theme-change"));
}

function ThemeLoader(){
  useEffect(()=>{
    let alive=true;
    const load=()=>api("/api/theme").then(config=>{if(alive)applyThemeConfig(config)}).catch(()=>{});
    load();
    const timer=setInterval(load,20000);
    return()=>{alive=false;clearInterval(timer)};
  },[]);
  return null;
}

function AnalyticsTracker(){
  const location=useLocation();
  useEffect(()=>{if(!location.pathname.startsWith("/admin"))trackPage(location.pathname+location.search);},[location.pathname,location.search]);
  return null;
}

function AppearanceSettings({token}){
  const [mode,setMode]=useState("light"),[imageUrl,setImageUrl]=useState(""),[communityImageUrl,setCommunityImageUrl]=useState(""),[storiesImageUrl,setStoriesImageUrl]=useState(""),[donateImageUrl,setDonateImageUrl]=useState(""),[accentColor,setAccentColor]=useState("#760018");
  const [history,setHistory]=useState([]),[saving,setSaving]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
  async function loadHistory(){try{setHistory(await api("/api/admin/homepage-images",{token}));}catch(e){setError(e.message);}}
  useEffect(()=>{
    api("/api/theme").then(config=>{setMode(config.mode==="dark"?"dark":"light");setImageUrl(config.hero_image_url||"");setCommunityImageUrl(config.community_image_url||"");setStoriesImageUrl(config.stories_image_url||"");setDonateImageUrl(config.donate_image_url||"");setAccentColor(/^#[0-9a-fA-F]{6}$/.test(config.accent_color||"")?config.accent_color:"#760018");}).catch(e=>setError(e.message));
    loadHistory();
  },[token]);
  async function save(e){
    e?.preventDefault();setSaving(true);setMessage("");setError("");
    try{
      await api("/api/admin/settings",{method:"PUT",token,body:JSON.stringify({key:"global_theme",value:JSON.stringify({theme:"original",mode,accent_color:accentColor})})});
      await api("/api/admin/settings",{method:"PUT",token,body:JSON.stringify({key:"homepage_visual",value:JSON.stringify({mode:"fixed",image_url:imageUrl.trim()})})});
      await api("/api/admin/settings",{method:"PUT",token,body:JSON.stringify({key:"community_visual",value:JSON.stringify({image_url:communityImageUrl.trim()})})});
      await api("/api/admin/settings",{method:"PUT",token,body:JSON.stringify({key:"stories_visual",value:JSON.stringify({image_url:storiesImageUrl.trim()})})});
      await api("/api/admin/settings",{method:"PUT",token,body:JSON.stringify({key:"donate_visual",value:JSON.stringify({image_url:donateImageUrl.trim()})})});
      try{localStorage.removeItem("vwh_mode_preference");}catch(_){}
      applyThemeConfig({theme:"original",mode,accent_color:accentColor,hero_mode:"fixed",hero_image_url:imageUrl.trim(),community_image_url:communityImageUrl.trim(),stories_image_url:storiesImageUrl.trim(),donate_image_url:donateImageUrl.trim()});
      await loadHistory();setMessage("Appearance settings saved. The homepage image now uses this URL on desktop and mobile.");
    }catch(e){setError(e.message);}finally{setSaving(false);}
  }
  async function deleteHistory(id){
    if(!window.confirm("Remove this saved image from the history?"))return;
    try{await api(`/api/admin/homepage-images/${id}`,{method:"DELETE",token});await loadHistory();setMessage("Saved image removed.");}catch(e){setError(e.message);}
  }
  return <div className="appearance-studio"><div className="appearance-panel">
    <div className="section-tag">GLOBAL WEBSITE APPEARANCE</div><h2>Appearance</h2>
    <p>Set the default appearance for visitors. Visitors can still switch between light and dark mode from the website header.</p>
    <div className="appearance-field"><b>Default appearance</b><div className="appearance-choice">
      <button type="button" className={mode==="light"?"chosen":""} onClick={()=>setMode("light")}><Sun size={17}/> Light mode</button>
      <button type="button" className={mode==="dark"?"chosen":""} onClick={()=>setMode("dark")}><Moon size={17}/> Dark mode</button>
    </div></div>
    <div className="appearance-field"><b>Website accent colour</b><div className="accent-color-control"><input aria-label="Website accent colour" type="color" value={accentColor} onChange={e=>setAccentColor(e.target.value)}/><span>{accentColor.toUpperCase()}</span><button type="button" onClick={()=>setAccentColor("#1769d2")}>Blue</button><button type="button" onClick={()=>setAccentColor("#760018")}>Burgundy</button></div></div>
    <label className="appearance-field"><b>Homepage full-screen background image URL</b><input type="url" placeholder="Paste a direct public image URL (https://...)" value={imageUrl} onChange={e=>setImageUrl(e.target.value)}/></label>
    <p className="appearance-help">Use a direct image URL. The image is displayed as a full-screen cover background and automatically adapts to desktop and mobile screens. When you replace it, the previous URL is saved in image history.</p>
    <label className="appearance-field"><b>Community Image URL</b><input type="url" placeholder="Paste a direct public community image URL (https://...)" value={communityImageUrl} onChange={e=>setCommunityImageUrl(e.target.value)}/></label>
    <p className="appearance-help">This image appears in the Community section and automatically crops to fit desktop and mobile layouts.</p>
    <label className="appearance-field"><b>Stories Section Image URL</b><input type="url" placeholder="Paste a direct public stories image URL (https://...)" value={storiesImageUrl} onChange={e=>setStoriesImageUrl(e.target.value)}/></label>
    <p className="appearance-help">This replaces the banner image above “Words can move worlds” in the Stories section. Leave empty to use the default image.</p>
    <label className="appearance-field"><b>Support Us page background image URL</b><input type="url" placeholder="Paste a direct public image URL (https://...)" value={donateImageUrl} onChange={e=>setDonateImageUrl(e.target.value)}/></label>
    <p className="appearance-help">This changes only the background image on the Support Us page hero. Leave empty to use the built-in background.</p>
    <button type="button" className="btn light" disabled={saving} onClick={save}>{saving?"Saving…":"Save appearance settings"}</button>
    {message&&<p className="appearance-success">{message}</p>}{error&&<p className="notice">{error}</p>}
    <div className="homepage-image-history"><h3>Previously used homepage images</h3>{history.length?history.map(item=><div className="admin-item" key={item.id}><div style={{display:"flex",gap:12,alignItems:"center",minWidth:0}}><img src={item.image_url} alt="Saved homepage visual" style={{width:100,height:58,objectFit:"cover",borderRadius:8}}/><div><b>{item.image_url.slice(0,70)}{item.image_url.length>70?"…":""}</b><small>{new Date(item.created_at).toLocaleString()} · {item.changed_by||"Admin"}</small></div></div><div style={{display:"flex",gap:6}}><button type="button" onClick={()=>setImageUrl(item.image_url)}>Use this image</button><button type="button" onClick={()=>deleteHistory(item.id)} style={{color:"#b42332"}}>Delete</button></div></div>):<p className="appearance-help">No previous images have been saved yet. Replacing the current URL will add it here.</p>}</div>
  </div></div>;
}

function Header(){
  const [open,setOpen]=useState(false);
  const [dark,setDark]=useState(()=>document.body.dataset.vwhMode==="dark");
  const [liveCount,setLiveCount]=useState(0);
  useEffect(()=>{
    const sync=()=>setDark(document.body.dataset.vwhMode==="dark");
    window.addEventListener("vwh-theme-change",sync);
    let alive=true;
    const checkLive=()=>api("/api/broadcasts/current").then(d=>{if(alive)setLiveCount((d.broadcasts||(d.broadcast?[d.broadcast]:[])).length);}).catch(()=>{if(alive)setLiveCount(0);});
    checkLive();const timer=setInterval(checkLive,15000);
    return()=>{alive=false;clearInterval(timer);window.removeEventListener("vwh-theme-change",sync);};
  },[]);
  function toggleMode(){
    const next=dark?"light":"dark";
    setPreferredMode(next);
    setDark(next==="dark");
  }
  return <>
    <SponsoredAds placement="header"/>
    <header className="nav newsroom-nav">
      <Link to="/" className="brand"><img src={logo} alt="Voice With Hope raised fist logo"/><span>VOICE <i>WITH</i> HOPE</span></Link>
      <div className="brand-motto">Independent coverage.<br/>People. Movements. Justice.</div>
      <button className="mobile" type="button" aria-label={open?"Close navigation menu":"Open navigation menu"} aria-expanded={open} aria-controls="primary-navigation" onClick={()=>setOpen(!open)}>{open?<X/>:<Menu/>}</button>
      <nav id="primary-navigation" className={open?"show":""}>
        <a href="/#home" onClick={()=>setOpen(false)}>Home</a><a href="/#global-pulse" onClick={()=>setOpen(false)}>News</a><a href="/#issues" onClick={()=>setOpen(false)}>Global issues</a><a href="/#community-pulse" onClick={()=>setOpen(false)}>Community</a><a href="/#stories" onClick={()=>setOpen(false)}>Stories</a><a href="/#broadcast" onClick={()=>setOpen(false)}>Live</a><Link to="/donate" onClick={()=>setOpen(false)}>Support / Donate</Link>
        <button type="button" className="nav-mode-toggle" onClick={toggleMode} aria-label={dark?"Switch to light mode":"Switch to dark mode"} title={dark?"Switch to light mode":"Switch to dark mode"}><span>{dark?"Light":"Dark"}</span></button>
        <Link to="/admin" className="nav-admin" onClick={()=>setOpen(false)}>Admin <ArrowUpRight size={15}/></Link>
      </nav>
    </header>
    <div className="newsroom-categorybar"><a href="/#global-pulse">World</a><a href="/#issues">Human Rights</a><a href="/#stories">Culture</a><a href="/#community-pulse">Community</a><a href="/#stories">Stories</a><a href="/#broadcast">Live {liveCount>0&&<b className="category-live-count">{liveCount}</b>}</a><a href="/#issues">Submit an issue ↗</a></div>
  </>;
}
function Globe(){return <div className="globe-wrap" aria-hidden="true"><div className="globe"><div className="globe-lines"/><div className="globe-glow"/></div><span className="orbit orbit-a"/><span className="orbit orbit-b"/></div>}

function LivePulse(){
  const [items,setItems]=useState([]),[category,setCategory]=useState("all"),[updated,setUpdated]=useState(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[showAll,setShowAll]=useState(false);
  async function load(force=false){
    try{setLoading(true);const d=await api(`/api/news/live?category=${encodeURIComponent(category)}${force?"&refresh=true":""}`);setItems(d.items||[]);setUpdated(d.updated_at);setError(d.errors?.length?`Some sources are temporarily unavailable: ${d.errors.join(", ")}`:"");}
    catch(e){setError(e.message);}
    finally{setLoading(false);}
  }
  useEffect(()=>{load();const id=setInterval(()=>load(),300000);return()=>clearInterval(id);},[category]);
  return <section id="global-pulse" className="editorial-section global-pulse-section">
    <div className="section-tag">LIVE / EXTERNAL SOURCES</div>
    <div className="global-pulse-heading"><div><h2>Global Pulse</h2><p className="pulse-intro">Current headlines on global affairs, press freedom and social issues, fetched directly from external publishers. Voice With Hope does not store these news items.</p></div><button className="btn light pulse-refresh" onClick={()=>load(true)} disabled={loading}>{loading?"Refreshing…":"Refresh news ↻"}</button></div>
    <div className="pulse-mobile-content">
      <div className="pulse-filters" role="group" aria-label="Filter Global Pulse headlines">{[["all","All updates"],["politics","Politics"],["europe","Europe"],["human-rights","Human rights"],["global-issues","Global issues"]].map(([v,l])=><button type="button" key={v} className={category===v?"active":""} aria-pressed={category===v} onClick={()=>{setCategory(v);setShowAll(false)}}>{l}</button>)}</div>
      <div className="pulse-status"><span className="live-dot"/> Live feed · refreshed every 5 minutes {updated?`· Last checked ${new Date(updated).toLocaleTimeString()}`:""}</div>
      {error&&<p className="notice" role="status">{error}</p>}
      {loading&&!items.length?<p>Loading latest updates…</p>:!items.length?<p>No live items are available right now. Try refresh later.</p>:(<><div className="pulse-news-list">{items.slice(0,showAll?items.length:9).map(x=><article key={x.url} className="pulse-news-item"><div className="pulse-news-meta"><span>{x.category}</span><span>{x.source}</span></div><h3>{x.title}</h3>{x.summary&&<p>{x.summary}</p>}<div className="pulse-news-footer"><small>{x.published_at||"Latest update"}</small><a href={x.url} target="_blank" rel="noopener noreferrer">Read more ↗</a></div></article>)}</div>{items.length>9&&<button type="button" className="pulse-more" aria-expanded={showAll} onClick={()=>setShowAll(value=>!value)}>{showAll?"Show fewer ↑":"And more news ↓"}</button>}</>)}
      <p className="pulse-disclaimer">Headlines and summaries are provided by the named publishers. Open the original source for full context. Individual social posts are not presented as verified news.</p>
    </div>
  </section>;
}
function BroadcastStrip(){
  const [items,setItems]=useState([]);
  useEffect(()=>{let alive=true;const load=()=>api("/api/broadcasts/current").then(d=>{if(alive)setItems(d.broadcasts||(d.broadcast?[d.broadcast]:[]));}).catch(()=>{});load();const id=setInterval(load,10000);return()=>{alive=false;clearInterval(id)};},[]);
  return <a className={`broadcast-strip ${items.length?"is-live":""}`} href="#broadcast"><span className="broadcast-strip-dot"/>{items.length?<>LIVE BROADCAST <b>{items.map(x=>x.title).join(" · ")}</b></>:<>VOICE WITH HOPE BROADCAST <b>See upcoming and previous broadcasts</b></>}<span className="broadcast-strip-arrow">↗</span></a>;
}
function SocialPulseStrip(){
  const [data,setData]=useState({items:[],enabled:true,message:"Loading public community posts…"});
  useEffect(()=>{let alive=true;const load=()=>api("/api/social/pulse").then(x=>{if(alive)setData(x)}).catch(e=>{if(alive)setData({items:[],enabled:true,message:e.message})});load();const id=setInterval(load,120000);return()=>{alive=false;clearInterval(id)};},[]);
  return <div className="social-pulse-strip">
    <div className="social-pulse-label"><span className="live-dot"/> COMMUNITY PULSE <small>BLUESKY + MASTODON</small></div>
    <div className="social-pulse-items">{data.items?.length?data.items.slice(0,50).map(x=><a key={x.id} href={x.url} target="_blank" rel="noopener noreferrer" title={x.title||x.text}><b>{x.source} · @{x.username||"user"}</b><span>{(x.title||x.text||"").split(/\\r?\\n/)[0]}</span></a>):<span>{data.message||"No matching public posts are available right now."}</span>}</div>
    {data.errors?.length>0&&<small className="social-pulse-note">{data.errors.join(" · ")}</small>}
    <small className="social-pulse-note">Public posts from independent social platforms · automatic refresh every 2 minutes · open the original post for full context</small>
  </div>;
}
function SponsoredAds({placement="home"}){
  const [items,setItems]=useState([]);
  useEffect(()=>{let alive=true;api(`/api/ads/active?placement=${encodeURIComponent(placement)}`).then(d=>{if(alive){const visible=d.items||[];setItems(visible);visible.forEach(x=>api(`/api/ads/${x.id}/impression`,{method:"POST"}).catch(()=>{}));}}).catch(()=>{});return()=>{alive=false};},[placement]);
  if(!items.length)return null;
  return <section className={`sponsored-section sponsored-placement-${placement}`} aria-label="Sponsored advertisements"><div className="section-tag">PARTNER MESSAGE · SPONSORED</div><div className="sponsored-grid">{items.map(x=><a className="sponsored-card" key={x.id} href={x.target_url} target="_blank" rel="sponsored noopener noreferrer" onClick={()=>api(`/api/ads/${x.id}/click`,{method:"POST"}).catch(()=>{})}><img src={x.image_url} alt={x.title||"Sponsored partner"} loading="lazy"/><div><small>SPONSORED</small><h3>{x.title}</h3><p>{x.description}</p><span>{x.cta_text||"Visit website"} ↗</span></div></a>)}</div></section>;
}

function postCoverImage(post){
  if(post?.image_url)return post.image_url;
  try{const images=JSON.parse(post?.images_json||"[]");return Array.isArray(images)?(images.find(x=>typeof x==="string"&&x.trim())||""):"";}catch{return "";}
}
function resolvePostImage(value){return value?(value.startsWith("http")?value:`${API}${value.startsWith("/")?"":"/"}${value}`):"";}
function PostVideo({url,title}){
  if(!url)return null;
  let parsed;try{parsed=new URL(url,window.location.origin);}catch{return null;}
  const host=parsed.hostname.replace(/^www\./,""),youtube=host==="youtube.com"||host==="m.youtube.com"||host==="youtu.be";
  if(youtube){const id=host==="youtu.be"?parsed.pathname.slice(1):parsed.pathname==="/watch"?parsed.searchParams.get("v"):parsed.pathname.split("/").pop();if(!id)return null;return <iframe className="story-video" src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`} title={title||"Community story video"} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen/>;}
  return <video className="story-video" src={url} controls preload="metadata" playsInline aria-label={title||"Community story video"}/>;
}
function sortIssuesBySupport(list){return [...(Array.isArray(list)?list:[])].sort((a,b)=>(Number(b.votes)||0)-(Number(a.votes)||0));}
function sortHomeItems(list, mode) {
  const items = [...(Array.isArray(list) ? list : [])];

  const dateValue = (x) => {
    const value = x.created_at || x.published_at || x.updated_at || "";
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const supportValue = (x) =>
    Number(x.votes ?? x.support_count ?? x.supports ?? 0) || 0;

  if (mode === "most") {
    return items.sort((a, b) => supportValue(b) - supportValue(a));
  }

  if (mode === "less") {
    return items.sort((a, b) => supportValue(a) - supportValue(b));
  }

  if (mode === "recent") {
    return items.sort((a, b) => dateValue(b) - dateValue(a));
  }

  if (mode === "relevant") {
    const relevanceValue = (x) => {
      const explicit = Number(x.relevance_score ?? x.relevance);
      if (Number.isFinite(explicit) && (x.relevance_score != null || x.relevance != null)) return explicit;
      // When the API does not provide a relevance score, rank by community support
      // first and publication recency as a tie-breaker.
      return supportValue(x) * 1000000000000 + dateValue(x);
    };
    return items.sort((a, b) => relevanceValue(b) - relevanceValue(a));
  }

  return items;
}
const homeSortOptions=[["most","Most support"],["recent","Recently"],["relevant","Relevant"],["less","Less support"]];
function HomeSortControls({value,onChange,label}){
  return <div className="home-sort-controls" role="group" aria-label={label}>{homeSortOptions.map(([key,text])=><button type="button" key={key} className={value===key?"active":""} aria-pressed={value===key} onClick={()=>onChange(key)}>{text}</button>)}</div>;
}

function Home(){const [posts,setPosts]=useState([]),[issues,setIssues]=useState([]),[msg,setMsg]=useState(""),[expandedIssues,setExpandedIssues]=useState([]),[issueSort,setIssueSort]=useState("most"),[storySort,setStorySort]=useState("relevant"),[storySupport,setStorySupport]=useState(null),[storySupportBusy,setStorySupportBusy]=useState(false),[showAllStories,setShowAllStories]=useState(false);const storyRailRef=useRef(null),issueRailRef=useRef(null);const [issue,setIssue]=useState({title:"",region:"",category:"Human rights",description:""});const [issueSubmitting,setIssueSubmitting]=useState(false);const [email,setEmail]=useState("");const [region,setRegion]=useState("");const [emailOptIn,setEmailOptIn]=useState(false);const [heroSettings,setHeroSettings]=useState({hero_mode:"fixed",hero_image_url:"",community_image_url:"",stories_image_url:""});
useEffect(()=>{
  let alive=true;
  api("/api/posts").then(async data=>{
    const list=Array.isArray(data)?data:[];
    // Show published stories as soon as the main feed arrives. Support totals
    // are supplemental and should not delay the homepage's live content.
    if(alive)setPosts(list.map(post=>({...post,support_count:Number(post.support_count??post.supports??0)||0})));
    const enriched=await Promise.all(list.map(async post=>{
      try{
        const support=await api(`/api/posts/${post.id}/support`);
        return {...post,support_count:Number(support.support_count??post.support_count??post.supports??0)||0};
      }catch(_){
        return {...post,support_count:Number(post.support_count??post.supports??0)||0};
      }
    }));
    if(alive)setPosts(enriched);
  }).catch(()=>{});
  api("/api/issues").then(data=>{if(alive)setIssues(Array.isArray(data)?data:[])}).catch(()=>{});
  api("/api/theme").then(config=>{if(alive)setHeroSettings({hero_mode:"fixed",hero_image_url:config.hero_image_url||"",community_image_url:config.community_image_url||"",stories_image_url:config.stories_image_url||""});}).catch(()=>{});
  return()=>{alive=false};
},[]);
const heroImage=heroSettings.hero_image_url||peopleUnity;const communityImage=heroSettings.community_image_url||heroImage;
async function openStorySupport(post){
 setStorySupportBusy(true);setMsg("");
 try{const data=await api(`/api/posts/${post.id}/support`);setStorySupport({...data,title:post.title});}
 catch(e){setMsg(e.message||"Could not load story support details.");}
 finally{setStorySupportBusy(false);}
}
async function supportStory(post){
 setStorySupportBusy(true);setMsg("");
 try{
   await api(`/api/posts/${post.id}/support`,{method:"POST"});
   const data=await api(`/api/posts/${post.id}/support`);
   setStorySupport({...data,title:post.title});
 }catch(e){
   if(e.message?.includes("already been recorded")){
     const data=await api(`/api/posts/${post.id}/support`);
     setStorySupport({...data,title:post.title});
     setMsg("Your network has already supported this story. Here is its current support count.");
   }else setMsg(e.message||"Could not record support.");
 }finally{setStorySupportBusy(false);}
}
async function submitIssue(e){e.preventDefault();if(issue.title.trim().length<5||issue.region.trim().length<2||issue.description.trim().length<20){setMsg("Please enter a title (at least 5 characters), region and explanation (at least 20 characters).");return;}setIssueSubmitting(true);setMsg("");try{const result=await api("/api/issues",{method:"POST",body:JSON.stringify({...issue,title:issue.title.trim(),region:issue.region.trim(),description:issue.description.trim()})});setMsg(result.message||"Thank you. Your issue has been submitted for review.");setIssue({title:"",region:"",category:"Human rights",description:""});}catch(e){setMsg(e.message||"Could not submit the issue. Please try again.");}finally{setIssueSubmitting(false);}}
async function vote(id){try{await api(`/api/issues/${id}/vote`,{method:"POST"});setMsg("Your vote has been recorded.");setIssues(await api("/api/issues"));}catch(e){setMsg(e.message)}}
async function join(e){e.preventDefault();try{const d=await api("/api/community/join",{method:"POST",body:JSON.stringify({email,region,email_opt_in:emailOptIn})});setMsg(d.message);setEmail("");setEmailOptIn(false);}catch(e){setMsg(e.message)}}
return <><Header/><main className="editorial-home">
<section className="newsroom" id="home">
  <div className="breaking-ticker"><strong>NEWSROOM</strong><span>{posts[0]?.title||"Independent stories, global perspectives and the issues shaping our shared future."}</span><small>VOICE WITH HOPE / NEWSROOM</small></div>
  <div className="newsroom-grid">
    <div className="newsroom-main">
      <div className="lead-story-grid">
        <article className="lead-story-copy"><div className="news-category">{posts[0]?.category||"INDEPENDENT COVERAGE"}</div><h1>{posts[0]?.title||<>Different voices.<br/>One shared future.</>}</h1><p>{posts[0]?.summary||"Independent coverage, human stories and perspectives from communities across Europe and around the world."}</p><div className="lead-meta"><span>{posts[0]?.category||"VOICE WITH HOPE DESK"}</span>{posts[0]?.created_at&&<span>{new Date(posts[0].created_at).toLocaleDateString()}</span>}</div><a className="news-read-link" href="#stories">Read the featured story <ArrowUpRight size={15}/></a></article>
        <div className="lead-story-image"><img key={heroImage} src={posts[0]?resolvePostImage(postCoverImage(posts[0]))||heroImage:heroImage} alt={posts[0]?.title||"People gathered in a public demonstration for human rights and solidarity"} onError={e=>{e.currentTarget.onerror=null;e.currentTarget.src=peopleUnity;}}/><span>FEATURED / VOICE WITH HOPE</span></div>
        <div className="lead-side-stories">{posts.slice(1,4).map((post,i)=><article key={post.id} className="lead-side-item">{postCoverImage(post)&&<img src={resolvePostImage(postCoverImage(post))} alt="" loading="lazy"/>}<div><small>{post.category||"COMMUNITY"}</small><h3>{post.title}</h3><p>{post.summary}</p></div></article>)}{!posts.length&&<div className="lead-side-empty"><b>THE NEWSROOM</b><p>Community stories and updates will appear here as they are published.</p><a href="#stories">Explore stories ↗</a></div>}</div>
      </div>
    </div>
    <aside className="newsroom-sidebar"><div className="sidebar-broadcast"><div className="sidebar-section-title"><span className="live-dot"/> BROADCAST</div><BroadcastStrip/><a href="#broadcast" className="sidebar-more">View broadcasts ↗</a></div><div className="sidebar-pulse"><div className="sidebar-section-title">GLOBAL PULSE</div><p>Current headlines on international affairs, human rights and social issues.</p><a href="#global-pulse">Explore Global Pulse ↗</a></div><div className="sidebar-note"><b>VOICE WITH HOPE</b><p>Independent coverage. People, movements and justice.</p></div></aside>
  </div>
  <div className="newsroom-footerline"><span>WORLD · HUMAN RIGHTS · CULTURE · COMMUNITY</span><a href="#global-pulse">SCROLL TO THE LATEST ↓</a></div>
</section>
<section className="editorial-section latest-journalism" id="latest-journalism"><div className="section-head"><div><div className="section-tag">01 / THE NEWSROOM</div><h2>Latest journalism</h2></div><a href="#stories" className="under-link">All stories <ArrowUpRight size={15}/></a></div><div className="newsroom-story-row">{[...posts].sort((a,b)=>Date.parse(b.created_at||b.published_at||b.updated_at||0)-Date.parse(a.created_at||a.published_at||a.updated_at||0)).slice(0,5).map(post=><article className="newsroom-story-card" key={post.id}>{postCoverImage(post)?<img src={resolvePostImage(postCoverImage(post))} alt={post.title} loading="lazy" onError={e=>{e.currentTarget.style.display="none";}}/>:null}<small>{post.category||"COMMUNITY"}</small><h3>{post.title}</h3><p>{post.summary}</p><a href="#stories">Read story ↗</a></article>)}{!posts.length&&<p className="newsroom-no-stories">New stories will appear here when published.</p>}</div></section>
<SponsoredAds placement="home"/><SponsoredAds placement="global"/><LivePulse/><SponsoredAds placement="news"/>
<section className="editorial-section issues-section" id="issues"><div className="section-head"><div><div className="section-tag">02 / THE WORLD RIGHT NOW</div><h2>Issues that <em>matter.</em></h2></div><p>Explore community-submitted topics and issues reviewed by our team. Votes show community interest, not a scientific poll.</p></div><div className="issue-rail-toolbar"><HomeSortControls value={issueSort} onChange={value=>{setIssueSort(value);issueRailRef.current?.scrollTo({left:0,behavior:"smooth"})}} label="Sort issues"/><div className="issue-rail-controls" role="group" aria-label="Scroll issues"><button type="button" aria-label="Scroll issues left" onClick={()=>issueRailRef.current?.scrollBy({left:-Math.max(issueRailRef.current.clientWidth*.8,240),behavior:"smooth"})}><ArrowLeft size={16}/></button><button type="button" aria-label="Scroll issues right" onClick={()=>issueRailRef.current?.scrollBy({left:Math.max(issueRailRef.current.clientWidth*.8,240),behavior:"smooth"})}><ArrowRight size={16}/></button></div></div><div className="issue-grid" ref={issueRailRef}>{sortHomeItems(issues,issueSort).slice(0,30).map((x,i)=>{const expanded=expandedIssues.includes(x.id);return <article className={`issue-card${expanded?" mobile-expanded":""}`} key={x.id}><div className="issue-top"><span>ISSUE / {String(i+1).padStart(2,"0")}</span><span>{x.region}</span></div><h3>{x.title}</h3><p className="issue-description">{x.description}</p><div className="issue-foot"><span className="issue-category">{x.category}</span><div className="issue-actions"><button type="button" className="issue-read-toggle" aria-expanded={expanded} onClick={()=>setExpandedIssues(current=>expanded?current.filter(id=>id!==x.id):[...current,x.id])}>{expanded?"Show less ↑":"Read more ↓"}</button><button type="button" className="issue-support-button" onClick={()=>vote(x.id)}><Vote size={15}/> Support <b>{x.votes}</b></button></div></div></article>})}{!issues.length&&<p className="muted">Approved community issues will appear here.</p>}</div><div className="submit-panel"><div><div className="section-tag">YOUR VOICE COUNTS</div><h3>Have an issue the world should hear?</h3><p>Submit a social issue for review. Approved submissions can appear in the global issues section.</p></div><form onSubmit={submitIssue}><label>Issue title<input required minLength="5" maxLength="140" value={issue.title} onChange={e=>setIssue({...issue,title:e.target.value})}/></label><div className="form-row"><label>Country / region<input required minLength="2" maxLength="80" value={issue.region} onChange={e=>setIssue({...issue,region:e.target.value})}/></label><label>Category<select value={issue.category} onChange={e=>setIssue({...issue,category:e.target.value})}><option>Human rights</option><option>Education</option><option>Environment</option><option>Equality</option><option>Digital rights</option><option>Other</option></select></label></div><label>Why does it matter?<textarea required minLength="20" value={issue.description} onChange={e=>setIssue({...issue,description:e.target.value})}/></label><button type="submit" className="btn light" disabled={issueSubmitting}>{issueSubmitting?"Submitting…":"Submit for review"} <ArrowUpRight size={16}/></button></form></div>{msg&&<p className="notice" role="status">{msg}</p>}</section>
<BroadcastSection/>
<section id="community-pulse" className="editorial-section community-pulse-section"><div className="section-head"><div><div className="section-tag">04 / SOCIAL PLATFORMS</div><h2>Community Pulse</h2></div><p>Public posts from Bluesky and Mastodon. These posts are shared by their authors and are not presented as verified journalism.</p></div><SocialPulseStrip/></section>
<SponsoredAds placement="stories"/><section className="stories editorial-section" id="stories"><div className="section-tag">05 / FROM THE COMMUNITY</div><div className="flags-banner"><img src={heroSettings.stories_image_url||worldFlags} alt="Flags representing people and communities from around the world"/><div><span>ONE PLANET. MANY FLAGS.</span><strong>United by humanity.</strong></div></div><div className="section-head"><h2>Words can <em>move worlds.</em></h2><span className="muted">LATEST UPDATES</span></div><div className="story-rail-toolbar"><HomeSortControls value={storySort} onChange={setStorySort} label="Sort stories"/><div className="story-rail-controls" role="group" aria-label="Scroll community stories"><button type="button" aria-label="Scroll stories left" onClick={()=>storyRailRef.current?.scrollBy({left:-Math.max(storyRailRef.current.clientWidth*.8,240),behavior:"smooth"})}><ArrowLeft size={16}/></button><button type="button" aria-label="Scroll stories right" onClick={()=>storyRailRef.current?.scrollBy({left:Math.max(storyRailRef.current.clientWidth*.8,240),behavior:"smooth"})}><ArrowRight size={16}/></button></div></div><div className="story-grid" ref={storyRailRef} key={storySort}>{(showAllStories?sortHomeItems(posts,storySort):sortHomeItems(posts,storySort).slice(0,17)).map(p=><article className="story" key={p.id}>{p.image_url&&<img src={resolvePostImage(p.image_url)} alt={p.title}/>}<PostVideo url={p.video_url} title={p.title}/>{(()=>{let imgs=[];try{imgs=JSON.parse(p.images_json||"[]")}catch{}return imgs.map((src,i)=><img key={i} src={resolvePostImage(src)} alt="" loading="lazy"/>);})()}<span>{p.category||"Community"}</span><h3>{p.title}</h3><p className="story-summary">{p.summary}</p><small className="story-date">{p.published_at||p.created_at?new Date(p.published_at||p.created_at).toLocaleDateString():""}</small><details><summary>Read more <ArrowUpRight size={15}/></summary><p>{p.body}</p></details><button type="button" className="story-support" onClick={()=>openStorySupport(p)} disabled={storySupportBusy}>Support details <ArrowUpRight size={14}/></button><button type="button" className="story-support story-support-action" onClick={()=>supportStory(p)} disabled={storySupportBusy}>Support this story</button></article>)}{!posts.length&&<p className="muted">Community stories and updates will appear here.</p>}</div>{posts.length>17&&<button type="button" className="show-more-stories" onClick={()=>setShowAllStories(v=>!v)}>{showAllStories?"Show fewer ↑":"Show more stories ↓"}</button>}</section>
<section className="manifesto editorial-section" id="mission"><div className="section-tag">06 / OUR PURPOSE</div><div className="manifesto-grid"><h2>Different stories.<br/><span>One shared humanity.</span></h2><div><p>Voice With Hope is an independent community platform built to amplify social issues, encourage informed conversations and connect people across borders.</p><p>We believe meaningful change begins with listening, reliable information and peaceful collective action.</p><a className="under-link" href="#community">Be part of the movement <ArrowUpRight size={16}/></a></div></div><div className="values"><div><b>01</b><strong>Human dignity</strong><span>Every person deserves respect.</span></div><div><b>02</b><strong>Shared awareness</strong><span>Information creates understanding.</span></div><div><b>03</b><strong>Peaceful action</strong><span>Progress through constructive voices.</span></div></div></section>
{storySupport&&<div className="story-support-overlay" role="presentation" onClick={e=>{if(e.target===e.currentTarget)setStorySupport(null);}}><section className="story-support-dialog" role="dialog" aria-modal="true" aria-label="Story support details"><button type="button" className="story-support-close" onClick={()=>setStorySupport(null)} aria-label="Close">×</button><div className="section-tag">COMMUNITY SUPPORT</div><h2>{storySupport.title}</h2><p><strong>{storySupport.support_count}</strong> support records for this story.</p><h3>Supporters</h3>{storySupport.supporters?.length?<ul>{storySupport.supporters.map((x,i)=><li key={`${x.label}-${i}`}>{x.label}</li>)}</ul>:<p>No support recorded yet. You can be the first.</p>}<small>Supporters are shown anonymously. The website does not collect or display names, emails, or IP addresses.</small><button type="button" className="btn light" onClick={()=>setStorySupport(null)}>Close</button></section></div>}
<SponsoredAds placement="community"/><section className="community editorial-section" id="community"><div className="community-art community-people"><img src={communityImage} alt="People joining hands across cultures"/><span>CONNECTED BY HOPE</span></div><div><div className="section-tag">07 / JOIN THE GLOBAL COMMUNITY</div><h2>Stay aware.<br/><em>Stay connected.</em></h2><p>Receive occasional updates about new stories, community initiatives and issues that deserve attention.</p><form className="join-form" onSubmit={join}><label>Email address<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Country / region (optional)<input autoComplete="country-name" value={region} onChange={e=>setRegion(e.target.value)}/></label><label className="consent-label"><input type="checkbox" required checked={emailOptIn} onChange={e=>setEmailOptIn(e.target.checked)}/> <span>I agree to receive email updates from Voice With Hope. I can unsubscribe at any time.</span></label><button type="submit" className="btn light">Join the community <ArrowUpRight size={16}/></button></form><small>By joining, you agree to receive community updates. Your email is used only for opted-in community updates. Every update email includes an unsubscribe link.</small></div></section>
</main>
<footer className="editorial-footer"><Link to="/" className="brand"><img src={logo} alt=""/><span>VOICE <i>WITH</i> HOPE</span></Link><p>Different voices. Shared humanity. A hopeful future.</p><div><a href="#mission">Mission</a><a href="#issues">Issues</a><a href="#community-pulse">Community</a><a href="#stories">Stories</a><a href="#broadcast">Live</a><Link to="/admin">Admin</Link><Link to="/donate">Support us</Link></div><a className="footer-instagram" href="https://www.instagram.com/voicewithhope?mdxt=MWk0a3V4aXJpbDU4dw==" target="_blank" rel="noopener noreferrer" aria-label="Visit Voice With Hope on Instagram"><FaInstagram size={20}/><span>Follow us on Instagram</span><ArrowUpRight size={14}/></a><small>© {new Date().getFullYear()} Voice With Hope. Built for peaceful awareness and connection.</small></footer></>}

function Donate(){return <><Header/><main className="donate-page"><SponsoredAds placement="donation"/><section className="donate-hero"><div className="section-tag">SUPPORT THE PLATFORM</div><h1>Help keep<br/><em>hope connected.</em></h1><p className="donate-lead">Your support can help Voice With Hope stay online, reliable and accessible to people around the world.</p><div className="donate-status">DONATIONS ARE NOT CURRENTLY BEING ACCEPTED</div></section><section className="donate-content"><div className="donate-copy"><div className="section-tag">WHY YOUR SUPPORT MATTERS</div><h2>Keep the community<br/>running.</h2><p>Voice With Hope is an independent community platform built to amplify social issues, encourage informed conversations and connect people across borders. Contributions, when legally and securely enabled, will help cover the essential costs of operating and maintaining the platform.</p></div><div className="donate-costs"><article><span>01</span><div><h3>Backend & server</h3><p>Running the services that power the website and its community features.</p></div></article><article><span>02</span><div><h3>Database & storage</h3><p>Maintaining the data and storage needed for community content and platform operations.</p></div></article><article><span>03</span><div><h3>Hosting & maintenance</h3><p>Keeping the website available, updated and working smoothly.</p></div></article><article><span>04</span><div><h3>Security & improvements</h3><p>Supporting essential security updates, reliability and future platform improvements.</p></div></article></div></section><section className="donate-note"><h2>Transparent support. <em>Shared purpose.</em></h2><p>Any future donation process will be enabled only after the required legal, guardian and payment-provider checks are completed. We will explain how contributions are handled before accepting them. Voice With Hope is not currently collecting donations, and no payment details should be submitted on this page.</p><span>THANK YOU FOR BELIEVING IN A CONNECTED WORLD.</span><Link className="btn light" to="/">Back to the community <ArrowUpRight size={16}/></Link></section></main><footer className="editorial-footer"><Link to="/" className="brand"><img src={logo}/><span>VOICE <i>WITH</i> HOPE</span></Link><p>Different voices. Shared humanity. A hopeful future.</p><div><Link to="/">Home</Link><Link to="/donate">Support us</Link><Link to="/admin">Admin</Link></div><a className="footer-instagram" href="https://www.instagram.com/voicewithhope?mdxt=MWk0a3V4aXJpbDU4dw==" target="_blank" rel="noopener noreferrer" aria-label="Visit Voice With Hope on Instagram"><FaInstagram size={20}/><span>Follow us on Instagram</span><ArrowUpRight size={14}/></a><small>© {new Date().getFullYear()} Voice With Hope. Built for peaceful awareness and connection.</small></footer></>}

function CommunityList({token,canDelete}){
  const [items,setItems]=useState([]),[error,setError]=useState(""),[notice,setNotice]=useState("");
  async function load(){try{setItems(await api("/api/admin/community",{token}));}catch(e){setError(e.message);}}
  useEffect(()=>{load();},[token]);
  async function remove(x){
    if(!window.confirm(`Permanently remove ${x.email} from newsletter subscribers?`))return;
    try{await api(`/api/admin/community/${x.id}`,{method:"DELETE",token});setNotice("Subscriber removed.");await load();}
    catch(e){setError(e.message);}
  }
  return <>
    {error&&<p className="notice">{error}</p>}{notice&&<p className="notice">{notice}</p>}
    {!items.length&&!error&&<p className="muted">No newsletter subscribers yet.</p>}
    {items.map(x=><div className="admin-item" key={x.id}>
      <div><b>{x.email}</b><small>{x.region||"Region not provided"} · {new Date(x.created_at).toLocaleDateString()} · {x.email_opt_in?"Email updates opted in":"Not opted in"}</small></div>
      {canDelete&&<button onClick={()=>remove(x)} style={{color:"#b42332"}}><Trash2 size={16}/> Delete</button>}
    </div>)}
  </>;
}

function AdsDashboard({token,ads,onRefresh,onNotice,onError,loading=false}){
 const locations=[{id:"home",label:"Homepage"},{id:"community",label:"Community"},{id:"global",label:"Global / Global Pulse"},{id:"header",label:"Header"},{id:"donation",label:"Donation page"},{id:"news",label:"News"},{id:"stories",label:"Stories"}];
 const empty={title:"",description:"",image_url:"",target_url:"",cta_text:"Shop now",placement:"home",placements:["home"],active:true};
 const [form,setForm]=useState(empty),[editing,setEditing]=useState(null),[busy,setBusy]=useState(false),[actionId,setActionId]=useState(null),[query,setQuery]=useState(""),[filter,setFilter]=useState("all"),[uploading,setUploading]=useState(false),[preview,setPreview]=useState("");
 const campaigns=Array.isArray(ads)?ads:[],active=ad=>ad.active===true||Number(ad.active)===1;
 const activeCount=campaigns.filter(active).length,impressions=campaigns.reduce((n,x)=>n+(Number(x.impressions)||0),0),clicks=campaigns.reduce((n,x)=>n+(Number(x.clicks)||0),0);
 const filtered=campaigns.filter(x=>[x.title,x.description,x.target_url].some(v=>String(v||"").toLowerCase().includes(query.toLowerCase()))&&(filter==="all"||(filter==="active"&&active(x))||(filter==="paused"&&!active(x))));
 function placementsOf(ad){if(Array.isArray(ad.placements)&&ad.placements.length)return ad.placements;try{const p=JSON.parse(ad.placements_json||"[]");if(Array.isArray(p)&&p.length)return p;}catch{}return [ad.placement||"home"];}
 async function uploadImage(file){if(!file)return;if(!["image/jpeg","image/png","image/webp"].includes(file.type)){onError("Choose a JPG, PNG or WebP image.");return;}if(file.size>5*1024*1024){onError("Ad image must be 5 MB or smaller.");return;}setUploading(true);onError("");try{const fd=new FormData();fd.append("file",file);const result=await api("/api/admin/ads/upload-image",{method:"POST",token,body:fd});setForm(f=>({...f,image_url:result.url}));setPreview(result.url);onNotice("Ad image uploaded to media storage.");}catch(e){onError(e.message||"Image upload failed. Check the Cloudflare R2 MEDIA binding.");}finally{setUploading(false);}}
 async function save(e){e.preventDefault();if(!form.placements.length){onError("Select at least one placement.");return;}setBusy(true);onError("");try{const payload={...form,title:form.title.trim(),description:form.description.trim(),image_url:form.image_url.trim(),target_url:form.target_url.trim(),placements:form.placements,placement:form.placements[0]};await api(editing?`/api/admin/ads/${editing}`:"/api/admin/ads",{method:editing?"PUT":"POST",token,body:JSON.stringify(payload)});setForm(empty);setEditing(null);setPreview("");await onRefresh();onNotice(editing?"Campaign updated.":"Campaign created.");}catch(err){onError(err.message||"Could not save campaign.");}finally{setBusy(false);}}
 async function remove(id){if(!window.confirm("Delete this ad campaign? This cannot be undone."))return;setActionId(id);onError("");try{await api(`/api/admin/ads/${id}`,{method:"DELETE",token});await onRefresh();onNotice("Campaign deleted.");}catch(e){onError(e.message||"Could not delete campaign.");}finally{setActionId(null);}}
 async function toggle(ad){setActionId(ad.id);onError("");try{const ps=placementsOf(ad);await api(`/api/admin/ads/${ad.id}`,{method:"PUT",token,body:JSON.stringify({title:ad.title,description:ad.description||"",image_url:ad.image_url,target_url:ad.target_url,placement:ps[0]||ad.placement,placements:ps,cta_text:ad.cta_text||"Visit website",active:!active(ad)})});await onRefresh();onNotice(active(ad)?"Campaign paused.":"Campaign activated.");}catch(e){onError(e.message||"Could not update campaign.");}finally{setActionId(null);}}
 function edit(ad){const ps=placementsOf(ad);setEditing(ad.id);setForm({...empty,...ad,placements:ps,placement:ps[0]||"home",active:active(ad)});setPreview(ad.image_url||"");window.scrollTo({top:0,behavior:"smooth"});}
 function togglePlacement(id){setForm(f=>({...f,placements:f.placements.includes(id)?f.placements.filter(x=>x!==id):[...f.placements,id]}));}
 return <div className="ads-manager">
  <div className="ads-manager-intro"><div><span className="ads-kicker">ADVERTISING CONTROL</span><h2>Advertising manager</h2><p>Create partner and e-commerce advertisements, upload creatives and choose exactly where each ad appears.</p></div><button type="button" className="ads-refresh" onClick={onRefresh} disabled={loading}>{loading?"Refreshing…":"↻ Refresh data"}</button></div>
  <div className="ads-stat-grid"><article className="ads-stat"><span>Total campaigns</span><strong>{campaigns.length}</strong><small>All saved campaigns</small></article><article className="ads-stat"><span>Active campaigns</span><strong>{activeCount}</strong><small>{campaigns.length-activeCount} paused</small></article><article className="ads-stat"><span>Impressions</span><strong>{impressions.toLocaleString()}</strong><small>Total recorded views</small></article><article className="ads-stat"><span>Clicks</span><strong>{clicks.toLocaleString()}</strong><small>Total recorded visits</small></article></div>
  <div className="ads-manager-grid">
   <section className="campaign-panel"><div className="campaign-panel-heading"><div><span className="ads-kicker">CAMPAIGN BUILDER</span><h3>{editing?"Edit advertisement":"Create advertisement"}</h3></div><span className="ads-step">{editing?"EDIT":"NEW"}</span></div><p className="ads-help">Add a partner website, online shop or product link. Ads are labelled Sponsored on the public site.</p>
    <form onSubmit={save} className="ads-new-form">
     <label>Advertiser / campaign name<input required minLength="3" maxLength="140" value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="Brand or store name"/></label>
     <label>Advertisement description<textarea rows="3" maxLength="500" value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="Describe the partner or advertised product…"/></label>
     <label>Destination website / product URL<input required type="url" value={form.target_url} onChange={e=>setForm({...form,target_url:e.target.value})} placeholder="https://shop.example.com/product"/></label>
     <label>Button text<input maxLength="32" value={form.cta_text} onChange={e=>setForm({...form,cta_text:e.target.value})} placeholder="Shop now / Visit website"/></label>
     <div className="ads-upload-box"><b>Advertisement creative</b><p>Upload a JPG, PNG or WebP image from your computer (maximum 5 MB).</p><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>uploadImage(e.target.files?.[0])} disabled={uploading}/>{uploading&&<small>Uploading image…</small>}{(preview||form.image_url)&&<div className="ads-upload-preview"><img src={preview||form.image_url} alt="Advertisement preview"/><button type="button" className="ads-secondary" onClick={()=>{setForm({...form,image_url:""});setPreview("");}}>Remove image</button></div>}<label>Or use a public HTTPS image URL<input required type="url" value={form.image_url} onChange={e=>{setForm({...form,image_url:e.target.value});setPreview(e.target.value);}} placeholder="https://example.com/banner.webp"/></label></div>
     <fieldset className="ads-placement-field"><legend>Where should this advertisement appear?</legend><p>Select one or multiple website sections.</p><div className="ads-placement-grid">{locations.map(x=><label key={x.id}><input type="checkbox" checked={form.placements.includes(x.id)} onChange={()=>togglePlacement(x.id)}/><span>{x.label}</span></label>)}</div></fieldset>
     <label className="ads-active-check"><input type="checkbox" checked={form.active} onChange={e=>setForm({...form,active:e.target.checked})}/> Publish as active after saving</label>
     <div className="ads-form-actions"><button className="ads-primary" disabled={busy||uploading}>{busy?"Saving…":editing?"Update advertisement":"Create advertisement"}</button>{editing&&<button type="button" className="ads-secondary" onClick={()=>{setEditing(null);setForm(empty);setPreview("");}}>Cancel edit</button>}</div>
    </form>
    <div className="ads-preview-wrap"><span className="ads-kicker">LIVE CARD PREVIEW</span><article className="ads-preview-card">{(preview||form.image_url)&&<img src={preview||form.image_url} alt=""/>}<div><small>SPONSORED</small><b>{form.title||"Your advertiser or store"}</b><p>{form.description||"Your advertisement description appears here."}</p><span>{form.cta_text||"Visit website"} ↗</span></div></article></div>
   </section>
   <section className="campaign-panel"><div className="campaign-panel-heading"><div><span className="ads-kicker">PERFORMANCE & CONTROL</span><h3>Campaigns</h3></div><span className="ads-total">{campaigns.length} total</span></div><div className="ads-toolbar"><input aria-label="Search campaigns" placeholder="Search campaigns…" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Filter campaigns" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All campaigns</option><option value="active">Active</option><option value="paused">Paused</option></select></div>
    {loading&&!campaigns.length?<div className="ads-empty">Loading campaigns…</div>:filtered.length?filtered.map(ad=><article className="ads-campaign-row" key={ad.id}><div className="ads-campaign-main">{ad.image_url&&<img src={ad.image_url} alt=""/>}<div><b>{ad.title||"Untitled campaign"}</b><small>{placementsOf(ad).map(p=>locations.find(x=>x.id===p)?.label||p).join(" · ")} · {active(ad)?"Active":"Paused"}</small><div className="ads-metrics"><span>{Number(ad.impressions||0).toLocaleString()} impressions</span><span>{Number(ad.clicks||0).toLocaleString()} clicks</span></div></div></div><div className="ads-campaign-actions"><button type="button" onClick={()=>edit(ad)}>Edit</button><button type="button" disabled={actionId===ad.id} onClick={()=>toggle(ad)}>{actionId===ad.id?"Working…":active(ad)?"Pause":"Activate"}</button><button type="button" className="danger" disabled={actionId===ad.id} onClick={()=>remove(ad.id)}>Delete</button></div></article>):<div className="ads-empty">{campaigns.length?"No campaigns match this search or filter.":"No advertisements yet. Create your first campaign."}</div>}
    <p className="ads-footnote">Performance totals are read from the ad API. External destinations open in a separate tab. Review partner links and creative rights before publishing.</p>
   </section>
  </div>
 </div>;
}
function AdminTeamAvatar({url,token,name}){
  const [src,setSrc]=useState("");
  useEffect(()=>{
    if(!url||!token){setSrc("");return;}
    let active=true,objectUrl="";
    fetch(API+url,{headers:{Authorization:"Bearer "+token}})
      .then(response=>{if(!response.ok)throw new Error("Avatar unavailable");return response.blob();})
      .then(blob=>{if(active){objectUrl=URL.createObjectURL(blob);setSrc(objectUrl);}})
      .catch(()=>{if(active)setSrc("");});
    return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[url,token]);
  return src
    ? <img className="admin-team-avatar" src={src} alt={`${name} profile picture`}/>
    : <span className="admin-team-avatar admin-team-avatar-fallback">{(name||"A").charAt(0).toUpperCase()}</span>;
}

function Admin(){
  const [token,setToken]=useState(sessionStorage.getItem("vwh_token")||"");
  const [dark,setDark]=useState(()=>document.body.dataset.vwhMode==="dark");
  const [user,setUser]=useState(""),[pass,setPass]=useState("");
  const [me,setMe]=useState(null),[avatarSrc,setAvatarSrc]=useState(""),[overview,setOverview]=useState(null),[posts,setPosts]=useState([]),[issues,setIssues]=useState([]);
  const [tab,setTab]=useState(()=>{try{return sessionStorage.getItem("vwh_admin_tab")||"overview";}catch{return "overview";}}),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [analytics,setAnalytics]=useState(null),[donations,setDonations]=useState(null),[admins,setAdmins]=useState([]),[backups,setBackups]=useState([]),[audit,setAudit]=useState([]),[loginHistory,setLoginHistory]=useState([]),[securityEvents,setSecurityEvents]=useState([]),[health,setHealth]=useState(null),[security,setSecurity]=useState(null);
  const [period,setPeriod]=useState(30);
  const [form,setForm]=useState({title:"",category:"Community",summary:"",body:"",image_url:"",video_url:"",published:true});
  const [newAdmin,setNewAdmin]=useState({username:"",password:"",role:"admin",permissions:["overview","posts","issues"]});const [permissionDrafts,setPermissionDrafts]=useState({});const [galleryFiles,setGalleryFiles]=useState([]);const [galleryUrls,setGalleryUrls]=useState([]);const [videoUploading,setVideoUploading]=useState(false);
  const [announcement,setAnnouncement]=useState("");const [ads,setAds]=useState([]),[adsLoading,setAdsLoading]=useState(false);const [socialSettings,setSocialSettings]=useState({enabled:true,bluesky_enabled:true,mastodon_enabled:true});const [hopeAISettings,setHopeAISettings]=useState({enabled:false,configured:false});

  const isSuper=me?.role==="super_admin";
  const canAccess=feature=>isSuper||normalizePermissions(me?.permissions).includes(feature);
  const panelStyle={background:"var(--admin-card)",color:"var(--admin-text)",border:"1px solid var(--admin-border)",borderRadius:12,padding:18,marginBottom:16};
  const buttonStyle={background:"var(--admin-elevated)",color:"var(--admin-text)",border:"1px solid var(--admin-border)",borderRadius:8,padding:"10px 14px",cursor:"pointer",fontWeight:700,margin:"4px"};
  const mutedStyle={color:"var(--admin-muted)",fontSize:13};
  function toggleAdminMode(){const next=dark?"light":"dark";setPreferredMode(next);setDark(next==="dark");}
  useEffect(()=>{const sync=()=>setDark(document.body.dataset.vwhMode==="dark");window.addEventListener("vwh-theme-change",sync);sync();return()=>window.removeEventListener("vwh-theme-change",sync);},[]);

  async function load(t){
    try{
      const m=await api("/api/admin/me",{token:t});setMe(m);
      const allowed=f=>m.role==="super_admin"||normalizePermissions(m.permissions).includes(f);
      const tasks=[];
      if(allowed("overview"))tasks.push(["overview",api("/api/admin/overview",{token:t})]);
      if(allowed("posts"))tasks.push(["posts",api("/api/admin/posts",{token:t})]);
      if(allowed("issues"))tasks.push(["issues",api("/api/admin/issues",{token:t})]);
      if(m.role==="super_admin"){tasks.push(["security",api("/api/admin/security",{token:t})]);tasks.push(["health",api("/api/admin/health",{token:t})]);tasks.push(["donations",api("/api/admin/donations",{token:t})]);}
      const results=await Promise.all(tasks.map(async ([k,p])=>[k,await p]));
      for(const [k,v] of results){if(k==="overview")setOverview(v);if(k==="posts")setPosts(v);if(k==="issues")setIssues(v);if(k==="security"){setSecurity(v);setAnnouncement(v.announcement||"");}if(k==="health")setHealth(v);if(k==="donations")setDonations(v);}
      const features=["overview","analytics","broadcasts","appearance","posts","issues","subscribers","reports","social"];
      const first=features.find(allowed)||"overview";
      const permissionTab=tab==="community"?"subscribers":tab;
      if(!allowed(permissionTab))changeTab(first);
      setError("");
    }catch(e){setError(e.message);setToken("");setMe(null);sessionStorage.removeItem("vwh_token");}
  }
  function changeTab(next){
    setTab(next);
    try{sessionStorage.setItem("vwh_admin_tab",next);}catch(_){ }
  }
  // Restore the signed-in administrator profile and permissions after a browser refresh.
  useEffect(()=>{if(token)load(token);},[token]);
  // Fetch the private avatar with the same bearer token used by the admin API.
  useEffect(()=>{
    if(!token||!me?.profile_image_url){setAvatarSrc("");return;}
    let active=true,objectUrl="";
    fetch(API+me.profile_image_url,{headers:{Authorization:"Bearer "+token}})
      .then(response=>{if(!response.ok)throw new Error("Could not load profile picture");return response.blob();})
      .then(blob=>{if(active){objectUrl=URL.createObjectURL(blob);setAvatarSrc(objectUrl);}})
      .catch(()=>{if(active)setAvatarSrc("");});
    return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[token,me?.profile_image_url]);
  async function refreshTab(t=tab){
    try{
      if(t==="analytics"&&canAccess("analytics"))setAnalytics(await api(`/api/admin/analytics?days=${period}`,{token}));
      if(t==="admins"&&isSuper){
        const [rows,history]=await Promise.all([
          api("/api/admin/admins",{token}),
          api("/api/admin/login-history?limit=200",{token})
        ]);
        setAdmins(rows);setLoginHistory(history);
        setPermissionDrafts(Object.fromEntries(rows.map(a=>[a.id,normalizePermissions(a.permissions)])));
      }
      if(t==="backups"&&isSuper)setBackups(await api("/api/admin/backups",{token}));
      if(t==="audit"&&isSuper){
        const [logs,events]=await Promise.all([
          api("/api/admin/audit",{token}),
          api("/api/admin/security-events",{token})
        ]);
        setAudit(logs);setSecurityEvents(events);
      }
      if(t==="security"&&isSuper){setSecurity(await api("/api/admin/security",{token}));setHealth(await api("/api/admin/health",{token}));}
      if(t==="reports"&&canAccess("reports"))setAnalytics(await api(`/api/admin/analytics?days=${period}`,{token}));
      if(t==="ads"){setAdsLoading(true);try{setAds(await api("/api/admin/ads",{token}));}finally{setAdsLoading(false);}}
      if(t==="social"&&canAccess("social"))setSocialSettings(await api("/api/admin/social-settings",{token}));
      if(t==="security"&&isSuper)setHopeAISettings(await api("/api/admin/hope-ai-settings",{token}));
    }catch(e){setError(e.message);}
  }
  useEffect(()=>{if(token)refreshTab(tab);},[tab,token,period,me?.role]);
  async function login(e){
    e.preventDefault();
    try{const d=await api("/api/admin/login",{method:"POST",body:JSON.stringify({username:user,password:pass})});
      sessionStorage.setItem("vwh_token",d.access_token);setToken(d.access_token);setMe({...d.admin,permissions:normalizePermissions(d.admin?.permissions)});setPass("");
    }catch(e){setError(e.message);}
  }
  async function uploadAvatar(e){
    const file=e.target.files?.[0];
    e.target.value="";
    if(!file)return;
    if(file.size>=2*1024*1024){setError("Profile picture must be smaller than 2 MB.");return;}
    if(!["image/jpeg","image/png","image/webp"].includes(file.type)){setError("Choose a JPG, PNG, or WebP image.");return;}
    const data=new FormData();data.append("file",file);
    try{
      setError("");setNotice("");
      const result=await api("/api/admin/me/avatar",{method:"POST",token,body:data});
      setMe(current=>({...current,profile_image_url:result.profile_image_url}));
      setNotice("Profile picture updated.");
    }catch(err){setError(err.message);}
  }
  async function save(e){
    e.preventDefault();setError("");setNotice("");
    try{
      let uploaded=[];
      if(galleryFiles.length){const fd=new FormData();galleryFiles.forEach(f=>fd.append("files",f));const up=await api("/api/admin/uploads/images",{method:"POST",token,body:fd});uploaded=(up.images||[]).map(x=>x.url);}
      const d=await api("/api/admin/posts",{method:"POST",token,body:JSON.stringify({...form,images:uploaded})});
      setForm({title:"",category:"Community",summary:"",body:"",image_url:"",video_url:"",published:true});setGalleryFiles([]);setGalleryUrls([]);await load(token);setNotice(`Post published. Email notifications sent: ${d.email_notifications_sent??0}; failed/not configured: ${d.email_notifications_failed??0}.`);
    }catch(e){setError(e.message);}
  }
  async function uploadPostVideo(file){
    if(!file)return;
    if(!["video/mp4","video/webm","video/ogg","video/quicktime"].includes(file.type)){setError("Upload an MP4, WebM, OGG or MOV video.");return;}
    if(file.size>50*1024*1024){setError("Video must be 50 MB or smaller.");return;}
    setVideoUploading(true);setError("");
    try{const fd=new FormData();fd.append("file",file);const result=await api("/api/admin/uploads/video",{method:"POST",token,body:fd});setForm(f=>({...f,video_url:result.url}));setNotice("Video uploaded.");}
    catch(e){setError(e.message||"Video upload failed.");}finally{setVideoUploading(false);}
  }
  async function moderate(id,status){
    try{await api(`/api/admin/issues/${id}/status?status=${status}`,{method:"PUT",token});await load(token);setNotice("Issue status updated.");}
    catch(e){setError(e.message);}
  }
  async function deleteItem(kind,id){
    if(!window.confirm(`Permanently delete this ${kind}?`))return;
    try{await api(`/api/admin/${kind}/${id}`,{method:"DELETE",token});await load(token);setNotice(`${kind} deleted.`);}
    catch(e){setError(e.message);}
  }
  async function createAdmin(e){
    e.preventDefault();
    try{await api("/api/admin/admins",{method:"POST",token,body:JSON.stringify(newAdmin)});setNewAdmin({username:"",password:"",role:"admin",permissions:["overview","posts","issues"]});await refreshTab("admins");setNotice("Admin account created.");}
    catch(e){setError(e.message);}
  }
  async function saveAdminPermissions(id){
    try{await api(`/api/admin/admins/${id}/permissions`,{method:"PATCH",token,body:JSON.stringify({permissions:permissionDrafts[id]||[]})});await refreshTab("admins");setNotice("Admin feature access updated.");}
    catch(e){setError(e.message);}
  }
  async function toggleAdmin(id,active){
    if(!window.confirm(`${active?"Activate":"Deactivate"} this admin account?`))return;
    try{await api(`/api/admin/admins/${id}/status?active=${active}`,{method:"PATCH",token});await refreshTab("admins");setNotice("Admin access updated.");}
    catch(e){setError(e.message);}
  }
  async function signoutAdminSessions(a){
    if(!window.confirm(`Sign out ${a.username} from all active devices? They will need to sign in again.`))return;
    try{
      const result=await api(`/api/admin/admins/${a.id}/signout`,{method:"POST",token});
      await refreshTab("admins");
      setNotice(result.message||`${a.username} has been signed out from all active sessions.`);
    }catch(e){setError(e.message);}
  }
  async function permanentlyDeleteAdmin(a){
    if(!window.confirm(`Permanently delete administrator "${a.username}"? Their login access will be removed; audit history will be retained.`))return;
    try{await api(`/api/admin/admins/${a.id}`,{method:"DELETE",token});await refreshTab("admins");setNotice("Administrator permanently deleted.");}
    catch(e){setError(e.message);}
  }
  async function toggleLockdown(){
    const enabled=!security?.lockdown;
    if(!window.confirm(enabled?"Activate emergency lockdown? Public submissions and admin content changes will be blocked.":"Deactivate emergency lockdown and restore normal actions?"))return;
    try{await api(`/api/admin/lockdown?enabled=${enabled}`,{method:"POST",token});await load(token);setNotice(`Emergency lockdown ${enabled?"activated":"deactivated"}.`);}
    catch(e){setError(e.message);}
  }
  async function backup(){
    try{const d=await api("/api/admin/backups",{method:"POST",token});await refreshTab("backups");setNotice(`Backup created: ${d.name}`);}
    catch(e){setError(e.message);}
  }
  async function restore(name){
    if(!window.confirm(`Restore database from ${name}? A safety backup will be created first.`))return;
    try{const d=await api(`/api/admin/backups/${encodeURIComponent(name)}/restore`,{method:"POST",token});setNotice(`${d.message} Safety copy: ${d.safety_backup}`);await load(token);await refreshTab("backups");}
    catch(e){setError(e.message);}
  }
  async function deleteBackup(name) {
  if (!window.confirm(
    `Permanently delete backup "${name}"? This cannot be undone.`
  )) return;

  try {
    const result = await api(
      `/api/admin/backups/${encodeURIComponent(name)}`,
      { method: "DELETE", token }
    );

    setNotice(result.message);
    await refreshTab("backups");
  } catch (e) {
    setError(e.message);
  }
}
  async function saveSetting(key,value){
    try{await api("/api/admin/settings",{method:"PUT",token,body:JSON.stringify({key,value})});await load(token);setNotice("Platform setting saved.");}
    catch(e){setError(e.message);}
  }
  async function updateSocialSetting(key,value){
    try{
      const updated=await api("/api/admin/social-settings",{method:"PUT",token,body:JSON.stringify({[key]:value})});
      setSocialSettings(updated);setNotice("Community Pulse settings saved.");
    }catch(e){setError(e.message);}
  }
  async function updateHopeAI(value){
    try{const updated=await api("/api/admin/hope-ai-settings",{method:"PUT",token,body:JSON.stringify({enabled:value})});setHopeAISettings(updated);setNotice(`Hope AI ${value?"enabled":"disabled"}.`);}
    catch(e){setError(e.message);}
  }
  function exportAnalytics(){
    if(!analytics)return;
    const rows=[["day","page_views","sessions"],...(analytics.daily_trend||[]).map(x=>[x.day,x.views,x.sessions])];
    const csv=rows.map(r=>r.map(v=>`"${String(v??"").replaceAll('"','""')}"`).join(",")).join("\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));const a=document.createElement("a");a.href=url;a.download=`vwh-analytics-${period}-days.csv`;a.click();URL.revokeObjectURL(url);
  }
  async function permanentlyClearAudit(){
    const confirmation=window.prompt('This permanently deletes all activity log entries. Type DELETE ALL HISTORY to continue.');
    if(confirmation===null)return;
    try{
      const result=await api("/api/admin/audit",{method:"DELETE",token,body:JSON.stringify({confirmation})});
      setNotice(`${result.message} Protected security record retained.`);
      await refreshTab("audit");
    }catch(e){setError(e.message);}
  } 
  async function permanentlyClearLoginHistory() {
  const confirmation = window.prompt(
    "Type DELETE ALL LOGIN HISTORY to permanently delete all login records."
  );

  if (confirmation === null) return;

  try {
    const result = await api("/api/admin/login-history", {
      method: "DELETE",
      token,
      body: JSON.stringify({ confirmation })
    });

    setNotice(
      `${result.message} ${result.deleted_count} records deleted.`
    );

    await refreshTab("admins");
  } catch (e) {
    setError(e.message);
  }
}
  function logout(){sessionStorage.removeItem("vwh_token");setToken("");setMe(null);setOverview(null);setPosts([]);setIssues([]);}

  if(!token)return <div className="admin-login"><Link to="/" className="back">← Back to website</Link><div className="login-box"><div className="login-brand"><img src={logo} alt=""/><strong>Voice with Hope</strong></div><p>Sign in to manage Voice With Hope content, security and platform operations.</p><form onSubmit={login}><input autoComplete="username" value={user} onChange={e=>setUser(e.target.value)} placeholder="Username" required/><input autoComplete="current-password" type="password" value={pass} onChange={e=>setPass(e.target.value)} placeholder="Password" required/><button className="btn light">Secure sign in <Shield size={16}/></button></form>{error&&<p className="notice">{error}</p>}<small>Access is verified by the backend. Never share administrator credentials.</small></div></div>;

  const tabs=[["overview","Overview","overview"],["analytics","Analytics","analytics"],["broadcasts","Broadcasts","broadcasts"],["appearance","Appearance","appearance"],["posts","Posts","posts"],["issues","Issues","issues"],["community","Subscribers","subscribers"],["reports","Reports","reports"],...[ ["social","Social Pulse","social"] ].filter(([id,,feature])=>canAccess(feature)),...(isSuper?[["ads","Ads manager",null],["admins","Admin team",null],["backups","Database",null],["security","Security",null],["audit","Activity log",null]]:[])].filter(([id,,feature])=>!feature||canAccess(feature));
  const statCards=overview?Object.entries(overview).filter(([k])=>k!=="lockdown").map(([k,v])=><div key={k} style={{...panelStyle,margin:0}}><span style={mutedStyle}>{k.replaceAll("_"," ").toUpperCase()}</span><h2 style={{margin:"8px 0 0",fontSize:27}}>{v}</h2></div>):null;
  return <div className="admin" style={{minHeight:"100vh"}}>
    <aside><Link to="/" className="brand"><img src={logo} alt=""/><span>VWH <i>ADMIN</i></span></Link><p className="section-tag">CONTROL ROOM</p>
      <div className="admin-nav-list">
        {tabs.map(([id,label])=><button key={id} className={tab===id?"active":""} onClick={()=>changeTab(id)}>{label}</button>)}
      </div>
      <div className="admin-sidebar-footer">
        <div className="admin-profile">
          <label className="admin-avatar-upload" title="Change profile picture">
            {avatarSrc
              ? <img className="admin-avatar-image" src={avatarSrc} alt={`${me?.username||"Admin"} profile`} />
              : <span className="admin-avatar">{me?.username?.charAt(0)?.toUpperCase() || "A"}</span>}
            <span className="admin-avatar-camera">＋</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadAvatar} aria-label="Upload profile picture" />
          </label>
          <div className="admin-profile-info">
            <strong>{me?.username || "Admin"}</strong>
            <span className={isSuper?"admin-role-super":"admin-role"}>{isSuper?"SUPER ADMIN":me?.role==="admin"?"ADMIN":(me?.role||"admin").replaceAll("_"," ").toUpperCase()}</span>
          </div>
        </div>
        <button onClick={logout} className="logout">
          <LogOut /> Sign out
        </button>
      </div>
</aside>

    <section className="admin-main" style={{minWidth:0}}>
      <div className="admin-top"><div><div className="section-tag">VOICE WITH HOPE / {me?.role?.toUpperCase()}</div><h1>{tabs.find(x=>x[0]===tab)?.[1]||"Dashboard"}<span>.</span></h1></div><div className="admin-top-actions"><Link to="/" className="text-link">View website ↗</Link></div></div>
      {error&&<p className="notice">{error}</p>}{notice&&<p className="notice">{notice}</p>}
      {security?.lockdown&&<p className="notice" style={{border:"1px solid #c9162b"}}>EMERGENCY LOCKDOWN ACTIVE — public submissions and content changes are blocked.</p>}
      {tab==="overview"&&<>
        <div className="stats" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:12}}>{statCards}</div>
        {isSuper&&<div style={panelStyle}><div className="section-tag">SUPER ADMIN ONLY</div><h2>Donation overview</h2><div className="stats" style={{margin:"12px 0 18px",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))"}}><div><span style={mutedStyle}>VERIFIED DONATIONS</span><h2 style={{margin:"8px 0 0"}}>{donations?.verified_count??0}</h2></div>{(donations?.totals_by_currency||[]).map(x=><div key={x.currency}><span style={mutedStyle}>TOTAL COLLECTED · {x.currency}</span><h2 style={{margin:"8px 0 0"}}>{(x.total_minor/100).toLocaleString(undefined,{style:"currency",currency:x.currency,maximumFractionDigits:2})}</h2></div>)}</div><p style={mutedStyle}>{donations?.note||"Only provider-verified payments are counted."}</p><h3 style={{marginTop:18}}>Recent donation records</h3>{donations?.transactions?.length?donations.transactions.slice(0,8).map(x=><div className="admin-item" key={x.id}><div><b>{x.donor_name||"Anonymous donor"}</b><small>{x.provider} · {x.currency} {(x.amount_minor/100).toFixed(2)} · {x.status}</small></div><small>{x.verified_at?new Date(x.verified_at).toLocaleString():new Date(x.created_at).toLocaleString()}</small></div>):<p style={mutedStyle}>No donation transactions recorded yet.</p>}<p style={mutedStyle}>Payment collection: {donations?.payment_enabled?"Enabled":"Disabled — payment provider approval and verified integration required."}</p></div>}
         <div style={panelStyle}><h2>Platform health</h2><p>API: <b>{health?.api||"Checking…"}</b> · Database: <b>{health?.database||"Checking…"}</b> {isSuper&&<> · Active admins: <b>{overview?.active_admins??"—"}</b></>}</p><p style={mutedStyle}>Daily database snapshots are created automatically when the admin dashboard is accessed. Keep an additional encrypted copy outside this server.</p></div>
        <div style={panelStyle}><h2>Quick actions</h2><button style={buttonStyle} onClick={()=>changeTab("analytics")}>Open analytics</button><button style={buttonStyle} onClick={()=>changeTab("issues")}>Review issues</button>{isSuper&&<button style={buttonStyle} onClick={()=>changeTab("backups")}>Manage backups</button>}</div>
      </>}
      {tab==="broadcasts"&&<BroadcastAdmin token={token}/>}
      {tab==="appearance"&&canAccess("appearance")&&<AppearanceSettings token={token}/>}
        {tab === "ads" && <AdsDashboard token={token} ads={ads} loading={adsLoading} onRefresh={() => refreshTab("ads")} onNotice={setNotice} onError={setError}/>}

      {tab==="analytics"&&<><div style={{...panelStyle,display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}><label>Period <select value={period} onChange={e=>setPeriod(Number(e.target.value))}><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option><option value={365}>365 days</option></select></label><button style={buttonStyle} onClick={exportAnalytics}>Export CSV</button></div>
        <div className="stats" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:12}}>{[["Page views",analytics?.page_views],["Unique sessions",analytics?.unique_sessions]].map(([k,v])=><div key={k} style={panelStyle}><span style={mutedStyle}>{k}</span><h2>{v??"—"}</h2></div>)}</div>
        <div style={panelStyle}><h2>Daily traffic</h2>{!analytics?.daily_trend?.length?<p style={mutedStyle}>No analytics events recorded yet. Page-view tracking starts after this update is installed.</p>:analytics.daily_trend.map(x=><div key={x.day} style={{display:"grid",gridTemplateColumns:"100px 1fr 70px",gap:10,alignItems:"center",margin:"10px 0"}}><small>{x.day}</small><div style={{height:9,background:"var(--admin-elevated)",borderRadius:9,overflow:"hidden"}}><div style={{height:"100%",width:`${Math.max(2,x.views/Math.max(...analytics.daily_trend.map(y=>y.views))*100)}%`,background:"#c9162b"}}/></div><b>{x.views} views</b></div>)}</div>
        <div style={panelStyle}><h2>Popular pages</h2>{(analytics?.popular_pages||[]).map(x=><p key={x.page}>{x.page} <b style={{float:"right"}}>{x.views}</b></p>)}</div>
        <div style={panelStyle}><h2>Traffic sources</h2>{(analytics?.sources||[]).map(x=><p key={x.source}>{x.source} <b style={{float:"right"}}>{x.count}</b></p>)}<p style={mutedStyle}>{analytics?.privacy_note}</p></div>
      </>}
      {tab==="posts"&&<><h2>Publish an update</h2><form className="admin-form" onSubmit={save}><input required minLength="3" placeholder="Post title" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/><input required minLength="2" maxLength="60" placeholder="Country name" aria-label="Country name" value={form.category} onChange={e=>setForm({...form,category:e.target.value})}/><input required placeholder="Short summary" value={form.summary} onChange={e=>setForm({...form,summary:e.target.value})}/><input placeholder="Image URL (optional)" value={form.image_url} onChange={e=>setForm({...form,image_url:e.target.value})}/><input type="url" placeholder="Video URL (optional)" value={form.video_url} onChange={e=>setForm({...form,video_url:e.target.value})}/>
        <label style={{display:"grid",gap:8,border:"1px dashed #b8bbc5",padding:14,borderRadius:12}}>Upload article images from your computer (up to 8; JPG/PNG/WebP, max 5 MB each)<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>{const fs=Array.from(e.target.files||[]).slice(0,8);setGalleryFiles(fs);setGalleryUrls(fs.map(f=>URL.createObjectURL(f)));}}/></label>
        {!!galleryUrls.length&&<div style={{display:"flex",gap:10,flexWrap:"wrap"}}>{galleryUrls.map((u,i)=><div key={u} style={{position:"relative"}}><img src={u} alt="" style={{width:100,height:76,objectFit:"cover",borderRadius:8}}/><button type="button" onClick={()=>{setGalleryFiles(galleryFiles.filter((_,j)=>j!==i));setGalleryUrls(galleryUrls.filter((_,j)=>j!==i));}}>Remove</button></div>)}</div>}
        <label style={{display:"grid",gap:8,border:"1px dashed #b8bbc5",padding:14,borderRadius:12}}>Upload a video (MP4/WebM/OGG/MOV, max 50 MB)<input type="file" accept="video/mp4,video/webm,video/ogg,video/quicktime" disabled={videoUploading} onChange={e=>uploadPostVideo(e.target.files?.[0])}/>{videoUploading&&<small>Uploading video…</small>}</label>
        <textarea required placeholder="Full story / update" value={form.body} onChange={e=>setForm({...form,body:e.target.value})}/><button type="submit" className="btn light">Publish update <Plus size={16}/></button></form><h2>Existing posts</h2>{posts.map(p=><div className="admin-item" key={p.id}><div><b>{p.title}</b><small>{p.category} · {p.published?"Published":"Draft"}</small></div><button onClick={()=>deleteItem("posts",p.id)}><Trash2/></button></div>)}</>}
      {tab==="issues"&&<><h2>Issue moderation</h2>{["pending","approved","rejected"].map(status=><section className="issue-group" key={status}><h2>{status[0].toUpperCase()+status.slice(1)} issues</h2>{issues.filter(x=>x.status===status).map(x=><div className="admin-item" key={x.id}><div className="issue-admin-copy"><b>{x.title}</b><small>{x.region} · {x.category}</small><p>{x.description}</p></div><div className="moderate">{status!=="approved"&&<button onClick={()=>moderate(x.id,"approved")}><Check size={13}/> Approve</button>}{status!=="rejected"&&<button onClick={()=>moderate(x.id,"rejected")}>Reject</button>}<button onClick={()=>deleteItem("issues",x.id)}><Trash2 size={13}/> Delete</button></div></div>)}</section>)}</>}
      {tab==="community"&&<><h2>Newsletter subscribers</h2><p style={mutedStyle}>These are update subscribers, not verified member accounts.</p><CommunityList token={token} canDelete={canAccess("subscribers")}/></>}
      {tab==="social"&&canAccess("social")&&<>
        <div style={panelStyle}>
          <div className="section-tag">SUPER ADMIN ONLY</div>
          <h2>Community Pulse management</h2>
          <p style={mutedStyle}>Control which public social sources appear on the homepage. Access is limited to administrators granted the Social Pulse permission and the Super Admin.</p>
          {[["enabled","Community Pulse"],["bluesky_enabled","Bluesky"],["mastodon_enabled","Mastodon"]].map(([key,label])=><div className="admin-item" key={key}>
            <div><b>{label}</b><small>{key==="enabled"?"Master switch for the public feed":key==="bluesky_enabled"?"Public posts found through Bluesky search":"Public hashtag timelines from the configured Mastodon server"}</small></div>
            <button type="button" className={`admin-toggle ${socialSettings[key]?"is-on":"is-off"}`} aria-pressed={!!socialSettings[key]} onClick={()=>updateSocialSetting(key,!socialSettings[key])}>{socialSettings[key]?"ON":"OFF"}</button>
          </div>)}
          <p style={mutedStyle}>Feed refreshes every 2 minutes. Bluesky uses its public AppView search API. Mastodon uses public hashtag timelines on the configured instance (default: mastodon.social). Either service may rate-limit or temporarily restrict public access.</p>
        </div>
      </>}
      {tab==="admins"&&isSuper&&<>
        <div style={panelStyle}>
          <h2>Create administrator</h2>
          <form onSubmit={createAdmin} style={{display:"grid",gap:10}}>
            <input required minLength="3" placeholder="Username" value={newAdmin.username} onChange={e=>setNewAdmin({...newAdmin,username:e.target.value})}/>
            <input required minLength="12" type="password" placeholder="Temporary password (12+ characters)" value={newAdmin.password} onChange={e=>setNewAdmin({...newAdmin,password:e.target.value})}/>
            <select value={newAdmin.role} onChange={e=>setNewAdmin({...newAdmin,role:e.target.value})}>
              <option value="admin">Admin</option><option value="moderator">Moderator</option><option value="analyst">Analyst</option>
            </select>
            <div className="permission-grid">
              <b>Choose features this admin can access</b>
              {[["overview","Overview"],["analytics","Analytics"],["broadcasts","Broadcasts"],["appearance","Appearance"],["posts","Posts"],["issues","Issues"],["subscribers","Subscribers"],["reports","Reports"],["social","Social Pulse"]].map(([key,label])=><label key={key}><input type="checkbox" checked={newAdmin.permissions.includes(key)} onChange={e=>setNewAdmin({...newAdmin,permissions:e.target.checked?[...newAdmin.permissions,key]:newAdmin.permissions.filter(x=>x!==key)})}/> {label}</label>)}
            </div>
            <button className="btn light">Create admin account</button>
          </form>
        </div>
        <div style={panelStyle}>
          <h2>Admin team</h2>
          <p style={mutedStyle}>Profile pictures and role details are visible only to the Super Admin.</p>
          {admins.map(a=><div className="admin-item admin-team-row" key={a.id}>
            <div className="admin-team-person">
              <AdminTeamAvatar url={a.profile_image_url} token={token} name={a.username}/>
              <div className="admin-team-person-meta">
                <b>{a.username}</b>
                <small><span className={a.role==="admin"?"admin-team-role":"admin-team-role other"}>{a.role.replaceAll("_"," ").toUpperCase()}</span> · {a.active?"Active":"Disabled"} · Created: {new Date(a.created_at).toLocaleDateString()} · Last login: {a.last_login?new Date(a.last_login).toLocaleString():"Never"}</small>
                {a.role!=="super_admin"&&<div className="permission-grid compact">{[["overview","Overview"],["analytics","Analytics"],["broadcasts","Broadcasts"],["appearance","Appearance"],["posts","Posts"],["issues","Issues"],["subscribers","Subscribers"],["reports","Reports"],["social","Social Pulse"]].map(([key,label])=><label key={key}><input type="checkbox" checked={(permissionDrafts[a.id]||[]).includes(key)} onChange={e=>setPermissionDrafts(prev=>({...prev,[a.id]:e.target.checked?[...(prev[a.id]||[]),key]:(prev[a.id]||[]).filter(x=>x!==key)}))}/> {label}</label>)}</div>}
                {a.role!=="super_admin"&&<button type="button" onClick={()=>saveAdminPermissions(a.id)}>Save feature access</button>}
              </div>
            </div>
            {a.role!=="super_admin"&&<div className="admin-team-actions">
              <select aria-label={`Role for ${a.username}`} value={a.role} onChange={async e=>{try{await api(`/api/admin/admins/${a.id}/role?role=${e.target.value}`,{method:"PATCH",token});await refreshTab("admins");setNotice("Admin role updated.");}catch(err){setError(err.message);}}}>
                <option value="admin">Admin</option><option value="moderator">Moderator</option><option value="analyst">Analyst</option>
              </select>
              <button type="button" onClick={()=>signoutAdminSessions(a)}>Sign out sessions</button>
              <button onClick={()=>toggleAdmin(a.id,!a.active)}>{a.active?"Deactivate":"Activate"}</button>
              <button onClick={()=>permanentlyDeleteAdmin(a)} style={{color:"var(--admin-danger)"}}><Trash2 size={14}/> Permanently delete</button>
            </div>}
            {a.role==="super_admin" && a.id!==me?.id && <div className="admin-team-actions">
              <button type="button" onClick={()=>permanentlyDeleteAdmin(a)} style={{color:"var(--admin-danger)",border:"1px solid var(--admin-danger)"}}><Trash2 size={14}/> Delete this Super Admin</button>
            </div>}
          </div>)}
        </div>
        <div style={panelStyle}>
          
         <div style={{
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 12
}}>
  <h2>Admin login history</h2>

  {isSuper && (
    <button
      type="button"
      onClick={permanentlyClearLoginHistory}
      style={{
        background: "var(--admin-danger)",
        color: "#fff",
        border: "none",
        padding: "10px 15px",
        borderRadius: 8,
        cursor: "pointer",
        fontWeight: 700
      }}
    >
      Delete Login History
    </button>
  )}
</div>
           <p style={mutedStyle}>Approximate location is shown only when the request arrives through Cloudflare with geolocation headers. No raw IP address is stored; local development may show Unknown.</p>
          {loginHistory.length?loginHistory.map(x=><div className="admin-item admin-login-row" key={x.id}>
            <div><b>{x.username}</b><small>{x.success?"Successful login":"Failed login"} · {new Date(x.created_at).toLocaleString()}</small></div>
            <div className="admin-login-meta"><span>{[x.city,x.country].filter(v=>v&&v!=="Unknown").join(", ")||"Location unknown"}</span><small>{x.device} · {x.browser}</small></div>
          </div>):<p style={mutedStyle}>No administrator login events have been recorded yet. New logins will appear here.</p>}
        </div>
</>}
      {tab==="backups"&&isSuper&&<>
        <div style={panelStyle}>
          <h2>Database protection</h2>
          <p style={mutedStyle}>This site uses Cloudflare D1. Local SQLite backup files and one-click restore are not supported by this Worker, so this panel does not show local backup or restore controls.</p>
          <p style={mutedStyle}>Use Cloudflare D1 managed backups or Time Travel before applying migrations or making production changes. Verify a restore point in Cloudflare before proceeding.</p>
          <p style={mutedStyle}>The application will never automatically overwrite or reset the production database.</p>
        </div>
        <div style={panelStyle}>
          <h2>Local backups</h2>
          <p className="admin-empty" role="status">No local backup records are available through this Worker deployment. Database recovery is managed by Cloudflare D1.</p>
        </div>
      </>}
      {tab==="audit"&&isSuper&&<>
        <div style={panelStyle}>
          <div className="activity-log-heading">
            <div><h2>Recent administrator activity</h2><p style={mutedStyle}>Activity records can be permanently cleared by the Super Admin.</p></div>
            <button type="button" className="activity-purge-button" onClick={permanentlyClearAudit}><Trash2 size={15}/> Permanently delete history</button>
          </div>
          {audit.length?audit.map(x=><div className="admin-item" key={x.id}><div><b>{x.action}</b><small>{x.username||"System"} · {x.details} · {new Date(x.created_at).toLocaleString()}</small></div></div>):<p className="admin-empty" role="status">No activity log entries are currently available.</p>}
        </div>
      </>}
      {tab==="security"&&isSuper&&<>
        <div style={panelStyle}>
          <h2>Security status</h2>
          <div style={{...panelStyle,marginTop:14,marginBottom:14,background:"var(--admin-elevated)"}}>
            <h3 style={{margin:"0 0 8px"}}>Hope AI chatbot</h3>
            <p style={mutedStyle}>Offline knowledge base · {hopeAISettings.knowledge_base_questions??0} prepared questions</p>
            <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
              <b>Chatbot status: {hopeAISettings.enabled?"ON":"OFF"}</b>
              <button type="button" style={{...buttonStyle,background:hopeAISettings.enabled?"var(--admin-danger)":"var(--admin-success)",color:"#fff"}} onClick={()=>updateHopeAI(!hopeAISettings.enabled)}>{hopeAISettings.enabled?"Turn Hope AI OFF":"Turn Hope AI ON"}</button>
            </div>
            <p style={mutedStyle}>When OFF, the chatbot is hidden from the homepage and its public chat endpoint is disabled.</p>
          </div>
          <p>API: <b>{health?.api||"Checking…"}</b> · Database: <b>{health?.database||"Checking…"}</b> · Integrity: <b>{health?.database_integrity||"—"}</b></p>
          <p>Emergency lockdown: <b>{security?.lockdown?"ON":"OFF"}</b> · Maintenance mode: <b>{security?.maintenance_mode?"ON":"OFF"}</b></p>
          <div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:14}}>
            <button type="button" style={buttonStyle} onClick={toggleLockdown}>{security?.lockdown?"Deactivate emergency lockdown":"Enable emergency lockdown"}</button>
            <button type="button" style={{...buttonStyle,background:security?.maintenance_mode?"var(--admin-success)":"var(--admin-danger)",color:"#fff"}} onClick={async()=>{const enabled=!security?.maintenance_mode;if(!window.confirm(enabled?"Enable maintenance mode? Public visitors will see the maintenance screen; Super Admin can still sign in.":"Disable maintenance mode and reopen the public website?"))return;try{await api("/api/admin/settings",{method:"PUT",token,body:JSON.stringify({key:"maintenance_mode",value:enabled?"1":"0"})});const updated=await api("/api/admin/security",{token});setSecurity(updated);setNotice(`Maintenance mode ${enabled?"enabled":"disabled"}.`);}catch(e){setError(e.message);}}}>{security?.maintenance_mode?"Turn maintenance OFF":"Turn maintenance ON"}</button>
          </div>
          <p style={mutedStyle}>Maintenance mode temporarily blocks public pages and public API requests. The admin control room and maintenance status endpoint remain available so the Super Admin can turn it off.</p>
        </div>
        <div style={panelStyle}><h2>Recent security events</h2>{securityEvents.length?securityEvents.map(x=><div className="admin-item" key={x.id}><div><b>{x.event}</b><small>{x.username} · {x.details} · {new Date(x.created_at).toLocaleString()}</small></div></div>):<p style={mutedStyle}>No protected security events recorded.</p>}</div>
      </>}
      {tab==="reports"&&<div style={panelStyle}><h2>Platform report</h2><p>Content: {overview?.posts??0} posts · {overview?.issues_approved??0} approved issues · {overview?.issues_pending??0} pending issues</p><p>Community updates subscribers: {overview?.community_members??0}</p><p>Traffic in selected {period}-day period: {analytics?.page_views??0} page views · {analytics?.unique_sessions??0} sessions</p><button style={buttonStyle} onClick={exportAnalytics}>Export traffic CSV</button><p style={mutedStyle}>Country-level reporting is intentionally not collected in this privacy-first version.</p></div>}
      <div style={{...panelStyle,marginTop:20}}><small style={mutedStyle}>Voice With Hope · Admin console · Signed in as {me?.username}</small></div>
    </section>
  </div>;
}


function HopeAIWidget(){
  const [enabled,setEnabled]=useState(false),[open,setOpen]=useState(false),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[messages,setMessages]=useState([]),[error,setError]=useState("");
  useEffect(()=>{let live=true;const check=()=>api("/api/hope-ai/status").then(x=>{if(live){setEnabled(!!x.enabled);if(!x.enabled)setOpen(false);}}).catch(()=>{});check();const timer=setInterval(check,8000);return()=>{live=false;clearInterval(timer)};},[]);
  if(!enabled)return null;
  async function send(e){e?.preventDefault();const text=message.trim();if(!text||busy)return;setMessages(m=>[...m,{role:"user",text}]);setMessage("");setBusy(true);setError("");try{const r=await api("/api/hope-ai/chat",{method:"POST",body:JSON.stringify({message:text})});setMessages(m=>[...m,{role:"assistant",text:r.answer}]);}catch(err){setError(err.message||"Hope AI is temporarily unavailable.");}finally{setBusy(false);}}
  return <div className="hope-ai-widget"><button className="hope-ai-launch" type="button" onClick={()=>setOpen(v=>!v)} aria-label="Open Hope AI assistant">{open?"Close":"Ask Hope AI"}</button>{open&&<section className="hope-ai-panel" aria-label="Hope AI chat"><header><div><b>Hope AI</b><small>Voice With Hope community assistant</small></div><button type="button" onClick={()=>setOpen(false)} aria-label="Close chat">×</button></header><div className="hope-ai-messages"><p className="hope-ai-note">I can help find public posts, approved issues and website features. I don't access admin or private member information. This chat isn't saved by the website.</p>{messages.map((m,i)=><div key={i} className={`hope-ai-message ${m.role}`}>{m.text}</div>)}{busy&&<div className="hope-ai-message assistant">Thinking…</div>}{error&&<p className="hope-ai-error">{error}</p>}</div><form onSubmit={send}><input value={message} onChange={e=>setMessage(e.target.value)} maxLength={1200} placeholder="Ask about the community…" aria-label="Message Hope AI"/><button disabled={busy||!message.trim()}>Send</button></form></section>}</div>;
}

function PublicMaintenance({children}){
  const [maintenance,setMaintenance]=useState(false),[checked,setChecked]=useState(false);
  useEffect(()=>{let active=true;api("/api/maintenance-status").then(x=>{if(active)setMaintenance(!!x.maintenance_mode)}).catch(()=>{}).finally(()=>{if(active)setChecked(true)});return()=>{active=false};},[]);
  if(!checked)return <main style={{minHeight:"70vh",display:"grid",placeItems:"center",padding:30}}>Checking website status…</main>;
  if(maintenance)return <main style={{minHeight:"100vh",display:"grid",placeItems:"center",padding:28,textAlign:"center",background:"#f6f5f2",color:"#171b2d"}}><section style={{maxWidth:620}}><div className="section-tag">VOICE WITH HOPE</div><h1 style={{fontSize:"clamp(38px,7vw,64px)",margin:"18px 0"}}>We’ll be back soon.</h1><p style={{fontSize:18,lineHeight:1.7}}>Voice With Hope is temporarily undergoing scheduled maintenance. Please check back shortly.</p><p style={{opacity:.65,fontSize:13,marginTop:28}}>Thank you for your patience.</p></section></main>;
  return children;
}

export default function App(){return <><ThemeLoader/><AnalyticsTracker/><Routes><Route path="/" element={<PublicMaintenance><><Home/><HopeAIWidget/></></PublicMaintenance>}/><Route path="/admin" element={<Admin/>}/><Route path="/donate" element={<PublicMaintenance><Donate/></PublicMaintenance>}/></Routes></>}
