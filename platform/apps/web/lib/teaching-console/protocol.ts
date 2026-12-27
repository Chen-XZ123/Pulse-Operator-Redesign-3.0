export const teachingConsoleProtocol = "classroom.slides/v1";
export interface TeachingConsoleFrameIdentity {
  instance: string;
  deck_id: string;
  class_session_id: string;
}

/** Only server-validated static HTML is rendered. Executable content belongs to this trusted player. */
export function teachingConsoleDocument(
  html: string,
  identity: TeachingConsoleFrameIdentity,
  scriptNonce: string,
): string {
  const inertHtml = html.replace(
    /\b(src|poster)="(ct-asset:[a-f0-9]{64})"/gu,
    'data-ct-$1="$2"',
  );
  const configuration = JSON.stringify(identity).replaceAll("<", "\\u003c");
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${scriptNonce}'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; font-src 'none'; media-src blob:"><meta name="referrer" content="no-referrer"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}body{font-family:system-ui,sans-serif}*{box-sizing:border-box}[data-slide-id]{min-height:100vh}img{max-width:100%;height:auto}</style></head><body>${inertHtml}<style>button[data-ct-enable-media]{all:revert!important;position:fixed!important;left:50%!important;top:50%!important;transform:translate(-50%,-50%)!important;z-index:2147483647!important;background:#fff!important;color:#132038!important;border:2px solid #315eae!important;border-radius:10px!important;padding:16px 24px!important;font:600 18px system-ui!important;cursor:pointer!important}button[data-ct-enable-media][hidden]{display:none!important}</style><button type="button" data-ct-enable-media hidden>启用视频声音 / Enable video audio</button><script nonce="${scriptNonce}">
(()=>{"use strict";
const identity=${configuration};const protocol="${teachingConsoleProtocol}";let applied=-1,sequence=0,lastSlide=null,lastMediaRevision=-1,latest=null;const blockedMedia=new Set(),resourceUrls=new Map();
const send=(type,extra={})=>parent.postMessage({protocol,...identity,type,...extra},"*");
const slides=[...document.querySelectorAll("[data-slide-id]")],videos=[...document.querySelectorAll("video[data-media-id]")],original=new WeakMap(),sources=new WeakMap(),styles=[...document.querySelectorAll("style")].map(node=>[node,node.textContent]);
const enable=document.querySelector("[data-ct-enable-media]");
for(const node of document.querySelectorAll("[data-slide-id],[data-step]"))original.set(node,[node.style.getPropertyValue("display"),node.style.getPropertyPriority("display")]);
for(const node of document.querySelectorAll("[src],[poster],[data-ct-src],[data-ct-poster]"))sources.set(node,[node.getAttribute("data-ct-src")||node.getAttribute("src"),node.getAttribute("data-ct-poster")||node.getAttribute("poster")]);
const visible=(node,show)=>{const saved=original.get(node);if(!show)node.style.setProperty("display","none","important");else if(saved[0])node.style.setProperty("display",saved[0],saved[1]);else node.style.removeProperty("display");};
const suspend=()=>{for(const video of videos)video.pause();enable.hidden=true;};
for(const node of slides)visible(node,false);
const valid=(m)=>m&&m.protocol===protocol&&m.instance===identity.instance&&m.deck_id===identity.deck_id&&m.class_session_id===identity.class_session_id;
const replace=(value,assets)=>value.replace(/ct-asset:([a-f0-9]{64})/g,(_match,id)=>typeof assets[id]==="string"&&assets[id].startsWith("blob:")?assets[id]:"");
const metadata=(video)=>video.readyState>=1?Promise.resolve():new Promise((resolve,reject)=>{const timer=setTimeout(()=>finish(false),15000);const loaded=()=>finish(true),failed=()=>finish(false);function finish(ok){clearTimeout(timer);video.removeEventListener("loadedmetadata",loaded);video.removeEventListener("error",failed);ok?resolve():reject(new Error("media_failed"));}video.addEventListener("loadedmetadata",loaded,{once:true});video.addEventListener("error",failed,{once:true});});
// Loading is required; eager decoding is only an optimization. A hidden frame's
// decode promise can remain pending even after the image has loaded successfully.
const imageReady=async(img)=>{
 img.loading="eager";
 await new Promise((resolve,reject)=>{
  let timer;
  const finish=()=>{clearTimeout(timer);img.removeEventListener("load",finish);img.removeEventListener("error",failed);img.complete&&img.naturalWidth>0?resolve():reject(new Error("image_failed"));};
  const failed=()=>{clearTimeout(timer);img.removeEventListener("load",finish);img.removeEventListener("error",failed);reject(new Error("image_failed"));};
  if(img.complete){finish();return;}
  img.addEventListener("load",finish,{once:true});img.addEventListener("error",failed,{once:true});
  timer=setTimeout(failed,10000);
 });
 if(!img.decode)return;
 let timer;
 try{await Promise.race([img.decode(),new Promise((resolve,reject)=>{timer=setTimeout(()=>{img.complete&&img.naturalWidth>0?resolve():reject(new Error("image_failed"));},1000);})]);}
 finally{clearTimeout(timer);}
};
async function apply(m, retry=false){
 if(!Number.isSafeInteger(m.revision)||m.revision<applied||!Number.isSafeInteger(m.step)||m.step<0)return;
 const target=slides.find(node=>node.dataset.slideId===m.slide_id);if(!target){send("error",{revision:m.revision,error:"protocol_error"});return;}
 const ticket=++sequence, changed=lastSlide!==m.slide_id, changedMedia=lastMediaRevision!==m.revision||changed;
 if(changed){suspend();for(const node of slides)visible(node,false);}
 const incoming=new Set(Object.keys(m.assets||{}));
 for(const [id,url] of resourceUrls)if(!incoming.has(id)){URL.revokeObjectURL(url);resourceUrls.delete(id);}
 for(const slide of slides)if(slide!==target){for(const node of slide.querySelectorAll("[data-ct-src],[data-ct-poster]")){node.removeAttribute("src");node.removeAttribute("poster");}for(const video of slide.querySelectorAll("video"))video.load();}
 const assets={};for(const [id,blob] of Object.entries(m.assets||{})){if(!/^[a-f0-9]{64}$/.test(id)||!(blob instanceof Blob))continue;if(!resourceUrls.has(id))resourceUrls.set(id,URL.createObjectURL(blob));}for(const [id,url] of resourceUrls)assets[id]=url;
 for(const [node,source] of styles)node.textContent=replace(source,assets);
 for(const node of target.querySelectorAll("[src],[poster],[data-ct-src],[data-ct-poster]")){const saved=sources.get(node);if(!saved)continue;for(let i=0;i<2;i++){const key=i===0?"src":"poster",source=saved[i];if(!source||!source.startsWith("ct-asset:"))continue;const url=replace(source,assets);if(!url){send("error",{revision:m.revision,error:"load_failed"});return;}if(node.getAttribute(key)!==url){node.setAttribute(key,url);if(node.tagName==="VIDEO")node.load();if(node.tagName==="SOURCE")node.parentElement.load();}}}
 for(const node of target.querySelectorAll("[data-step]"))visible(node,Number(node.dataset.step)<=m.step);
 try{await Promise.all([...target.querySelectorAll("img")].map(imageReady));}catch{if(ticket===sequence)send("error",{revision:m.revision,error:"load_failed"});return;}
 if(ticket!==sequence)return;
 for(const node of slides)visible(node,node===target);
 let blocked=false;
 for(const video of videos){
  if(!target.contains(video)){video.pause();continue;}
  video.muted=m.role!=="display";video.controls=!!m.local_preview;video.playsInline=true;
  if(m.local_preview){if(changed){video.pause();const saved=(m.media||[]).find(item=>item.media_id===video.dataset.mediaId);if(saved){try{await metadata(video);video.currentTime=Math.min(saved.position_seconds,Number.isFinite(video.duration)?video.duration:saved.position_seconds);}catch{}}}continue;}
  const wanted=(m.media||[]).find(item=>item.media_id===video.dataset.mediaId);
  if(!wanted||!wanted.playing){video.pause();blockedMedia.delete(video.dataset.mediaId);}
  if(wanted?.playing&&blockedMedia.has(video.dataset.mediaId))blocked=true;
  if(wanted&&(changedMedia||retry)){
   const started=performance.now();
   try{await metadata(video);}catch{if(ticket===sequence)send("error",{revision:m.revision,error:"load_failed"});return;}
   if(ticket!==sequence)return;
   const position=Math.max(0,wanted.position_seconds+(wanted.playing?(performance.now()-started)/1000:0));
   video.currentTime=Number.isFinite(video.duration)?Math.min(position,video.duration):position;
   if(wanted.playing&&(!Number.isFinite(video.duration)||position<video.duration))try{await video.play();blockedMedia.delete(video.dataset.mediaId);}catch(error){if(error&&error.name==="NotAllowedError"){blocked=true;blockedMedia.add(video.dataset.mediaId);enable.hidden=false;}else if(ticket===sequence){send("error",{revision:m.revision,error:"load_failed"});return;}}
  }
 }
 if(ticket!==sequence)return;
 applied=m.revision;lastSlide=m.slide_id;lastMediaRevision=m.revision;latest=m;
 if(!blocked)enable.hidden=true;
 send(blocked?"error":"ack",{revision:m.revision,slide_id:m.slide_id,step:m.step,...(blocked?{error:"autoplay_blocked"}:{})});
}
addEventListener("message",event=>{
 const m=event.data;if(event.source!==parent||!valid(m))return;
 if(m.type==="suspend"){sequence++;suspend();for(const node of slides)visible(node,false);lastSlide=null;return;}
 if(m.type==="apply")void apply(m);
});
addEventListener("keydown",event=>{if(!latest||latest.role!=="teacher"||(!latest.local_preview&&(!latest.keyboard_navigation||!["ArrowLeft","ArrowRight"].includes(event.key)))||event.defaultPrevented||event.repeat||event.isComposing||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey||event.target.closest("input,textarea,select,[contenteditable]:not([contenteditable=false]),button,a,video,audio,[role=slider]"))return;const key=event.key.length===1?event.key.toLowerCase():event.key;if(!["ArrowRight","ArrowLeft","PageDown","PageUp","Home","End","f","r"].includes(key))return;event.preventDefault();send("preview-key",{revision:latest.revision,key});});
enable.addEventListener("click",()=>{if(!latest)return;const wanted=(latest.media||[]).find(item=>item.playing),video=videos.find(v=>v.dataset.mediaId===wanted?.media_id);if(!video)return;video.muted=false;void video.play().then(()=>{blockedMedia.delete(video.dataset.mediaId);enable.hidden=true;send("ack",{revision:latest.revision,slide_id:latest.slide_id,step:latest.step});}).catch(()=>send("error",{revision:latest.revision,error:"autoplay_blocked"}));});
setInterval(()=>{if(!latest||latest.role!=="teacher")return;for(const video of videos)if(video.closest("[data-slide-id]")?.dataset.slideId===lastSlide&&Number.isFinite(video.duration))send("media-progress",{revision:latest.revision,media_id:video.dataset.mediaId,position_seconds:video.currentTime,duration_seconds:video.duration,playing:!video.paused&&!video.ended});},500);
addEventListener("pagehide",()=>{suspend();for(const url of resourceUrls.values())URL.revokeObjectURL(url);resourceUrls.clear();});
send("ready",{capabilities:["absolute-position","steps","media"]});
})();</script></body></html>`;
}
export function matchesTeachingConsoleFrame(
  value: unknown,
  identity: TeachingConsoleFrameIdentity,
): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const message = value as Record<string, unknown>;
  return (
    message.protocol === teachingConsoleProtocol &&
    message.instance === identity.instance &&
    message.deck_id === identity.deck_id &&
    message.class_session_id === identity.class_session_id
  );
}
