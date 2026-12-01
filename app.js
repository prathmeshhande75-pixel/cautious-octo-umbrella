var API_URL="https://yellow-sky-4436.prathmeshhande75.workers.dev";
var $=function(id){return document.getElementById(id);};

// 1. LIVE CLOCK & BATTERY
(function(){
  var tick=function(){if($("clock"))$("clock").textContent=new Date().toTimeString().slice(0,8);};
  tick();setInterval(tick,1000);
  if($("power")&&navigator.getBattery){
    navigator.getBattery().then(function(b){
      var u=function(){$("power").textContent=Math.round(b.level*100)+"%"+(b.charging?"⚡":"");};
      u();b.addEventListener("levelchange",u);b.addEventListener("chargingchange",u);
    }).catch(function(){$("power").textContent="100%";});
  }else if($("power")){$("power").textContent="100%";}
})();

var lang="en-IN",hf=false,wakeMode=false,sfxOn=true,webhookAuto=false;
var listening=false,busy=false,rec=null,recErrs=0,wakeLock=null,deferredPrompt=null;
var swInt=null,swSec=0,tInt=null,tSec=0,laps=[],pendingImg=null,pendingIsVid=false,pendingFile=null,volRaf=null;
var notes=JSON.parse(localStorage.getItem("jarvis_notes")||"[]");
var memory=JSON.parse(localStorage.getItem("jarvis_mem")||"[]");
var voxIdx=+localStorage.getItem("jv_vox")||0,voxList=[];

var VOX=[
  {n:"Jarvis British",t:"UK",l:["en-GB","en-AU","en-US","en-IN"],p:0.90,r:0.98,v:1.0},
  {n:"Deep Mark V",t:"V5",l:["en-GB","en-US","en-IN"],p:0.75,r:0.92,v:1.0},
  {n:"Crisp Tactical",t:"TAC",l:["en-US","en-GB","en-IN"],p:1.05,r:1.10,v:1.0},
  {n:"Calm Advisor",t:"ADV",l:["en-IN","en-GB","en-US"],p:0.96,r:0.90,v:0.95},
  {n:"Dynamic Host",t:"HST",l:["en-US","en-IN","en-GB"],p:1.14,r:1.04,v:1.0}
];

// 2. PWA & WAKE LOCK
try{
  var mf={name:"J.A.R.V.I.S. Mark V HUD",short_name:"JARVIS",start_url:location.href,display:"standalone",background_color:"#050b14",theme_color:"#050b14"};
  var lk=document.createElement("link");lk.rel="manifest";
  lk.href=URL.createObjectURL(new Blob([JSON.stringify(mf)],{type:"application/json"}));
  document.head.appendChild(lk);
}catch(e){}
window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();deferredPrompt=e;if($("install-btn"))$("install-btn").style.display="inline-block";});

function installPWA(){
  if(!deferredPrompt)return rep("Tap browser menu (⋮) and choose 'Add to Home screen', sir.");
  deferredPrompt.prompt();deferredPrompt=null;if($("install-btn"))$("install-btn").style.display="none";
}
function syncWakeLock(){
  if(!("wakeLock" in navigator))return;
  if(hf||wakeMode){if(!wakeLock)navigator.wakeLock.request("screen").then(function(w){wakeLock=w;}).catch(function(){});}
  else if(wakeLock){wakeLock.release().catch(function(){});wakeLock=null;}
}
document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible"&&(hf||wakeMode))syncWakeLock();});

// 3. SFX, REACTIVE ORB & LOGS
var sfx={
  beep:function(f,d){
    if(!sfxOn)return;
    try{var c=new(window.AudioContext||window.webkitAudioContext)(),o=c.createOscillator(),g=c.createGain();o.frequency.value=f||600;g.gain.value=0.06;o.connect(g);g.connect(c.destination);o.start();o.stop(c.currentTime+(d||0.07));}catch(e){}
  },
  click:function(){this.beep(720,0.05);},ok:function(){this.beep(880,0.08);},stop:function(){this.beep(420,0.10);}
};

function pulseOrb(on){
  cancelAnimationFrame(volRaf);
  if(!on){document.documentElement.style.setProperty("--vol","1");return;}
  var t=0;(function loop(){t+=0.22;document.documentElement.style.setProperty("--vol",(1+Math.abs(Math.sin(t))*0.09).toFixed(3));volRaf=requestAnimationFrame(loop);})();
}

function setOrbState(st){
  document.body.classList.remove("listening","speaking","thinking","standby");
  if(st!=="idle")document.body.classList.add(st);
  var map={listening:"LISTENING...",speaking:"SPEAKING",thinking:"PROCESSING...",standby:"WAKE READY",idle:"TAP ORB"};
  if($("orb-label"))$("orb-label").textContent=map[st]||"TAP ORB";
  if($("state"))$("state").textContent=st.toUpperCase();
  pulseOrb(st==="listening"||st==="speaking");
}

function addLog(who,txt,extra){
  var box=$("log");if(!box)return;
  if(box.querySelector(".empty"))box.innerHTML="";
  var d=document.createElement("div");d.className="msg "+(who==="YOU"?"user":"ai");
  d.innerHTML="<small>"+who+"</small><div>"+String(txt).replace(/</g,"&lt;")+"</div>"+(extra||"");
  box.appendChild(d);box.scrollTop=box.scrollHeight;
}
function clearLog(){if($("log"))$("log").innerHTML='<div class="empty">Awaiting command, sir.</div>';sfx.stop();}
function rep(txt,silent,extra){if($("status-bar"))$("status-bar").textContent=txt;addLog("JARVIS",txt,extra);if(!silent)speak(txt);}

// 4. 5 VOICES + HANDS-FREE SWITCHING
var normLang=function(s){return String(s||"").replace(/_/g,"-");};
var loadVox=function(){if("speechSynthesis" in window){var g=speechSynthesis.getVoices();if(g&&g.length)voxList=g;}};
var syncVoxBtn=function(){if($("vox-btn"))$("vox-btn").textContent=(VOX[voxIdx]||VOX[0]).t;};
if("speechSynthesis" in window){loadVox();speechSynthesis.onvoiceschanged=loadVox;}
syncVoxBtn();

function setVox(i,say){
  voxIdx=((i%VOX.length)+VOX.length)%VOX.length;
  try{localStorage.setItem("jv_vox",voxIdx);}catch(e){}
  syncVoxBtn();sfx.click();if(say)rep("Voice switched to "+VOX[voxIdx].n+", sir.");
}
function cycleVoice(){setVox(voxIdx+1,1);}

function handleVoiceCmd(raw){
  var c=String(raw||"").toLowerCase().trim(),num=c.match(/\bvoice\s*([1-5])\b/);
  if(num){setVox(+num[1]-1,1);return true;}
  var map=[["british|jarvis",0],["deep|mark\\s*5|mark\\s*v",1],["tactical|fast|crisp",2],["calm|advisor",3],["dynamic|host",4]];
  for(var i=0;i<map.length;i++)if(new RegExp("\\b("+map[i][0]+")\\s+voice\\b").test(c)){setVox(map[i][1],1);return true;}
  if(/\b(change|switch|next|cycle|another|different|new)\s+(the\s+|my\s+)?(voice|vox)\b/.test(c)){cycleVoice();return true;}
  if(/\b(enable|turn on|activate)\s+wake\s*word\b/.test(c)){if(!wakeMode)toggleWake();return true;}
  if(/\b(disable|turn off|deactivate)\s+wake\s*word\b/.test(c)){if(wakeMode)toggleWake();return true;}
  return false;
}

function speak(txt){
  if(!txt||!("speechSynthesis" in window))return;
  if(!voxList.length)loadVox();
  var m=VOX[voxIdx]||VOX[0],cur=lang.toLowerCase();
  var pref=(cur.slice(0,2)==="hi"||cur.slice(0,2)==="mr")?[cur.slice(0,2)]:m.l,v=null;
  for(var i=0;i<pref.length&&!v;i++){
    var pl=pref[i].toLowerCase();
    v=voxList.find(function(x){return normLang(x.lang).toLowerCase()===pl;})||voxList.find(function(x){return normLang(x.lang).toLowerCase().indexOf(pl.split("-")[0])===0;});
  }
  try{speechSynthesis.cancel();}catch(e){}
  var u=new SpeechSynthesisUtterance(String(txt));
  if(v){u.voice=v;u.lang=normLang(v.lang);}else{u.lang=normLang(lang);}
  u.pitch=m.p;u.rate=m.r;u.volume=m.v;
  u.onstart=function(){setOrbState("speaking");};
  u.onend=u.onerror=function(){setOrbState((hf||wakeMode)?"standby":"idle");if((hf||wakeMode)&&!listening&&!busy)setTimeout(startListen,550);};
  try{speechSynthesis.speak(u);}catch(e){}
}

// 5. CLOUD KV SYNC, PHOTO/VIDEO VISION & FILE UPLOAD
function syncCloud(push){
  fetch(API_URL,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:push?"kv_save":"kv_load",notes:notes,memory:memory,lang:lang})})
    .then(function(r){return r.json();})
    .then(function(d){
      if(d&&Array.isArray(d.notes)&&d.notes.length){notes=Array.from(new Set(notes.concat(d.notes)));localStorage.setItem("jarvis_notes",JSON.stringify(notes));renderNotes();}
      if(d&&Array.isArray(d.memory)&&d.memory.length){memory=Array.from(new Set(memory.concat(d.memory))).slice(0,30);localStorage.setItem("jarvis_mem",JSON.stringify(memory));}
    }).catch(function(){});
}

function triggerCam(){if($("cam-in"))$("cam-in").click();}
function triggerGal(){if($("gal-in"))$("gal-in").click();}
function triggerFile(){if($("file-in"))$("file-in").click();}
function clearMedia(){
  pendingImg=null;pendingIsVid=false;pendingFile=null;
  if($("cam-in"))$("cam-in").value="";if($("gal-in"))$("gal-in").value="";if($("file-in"))$("file-in").value="";
  if($("img-preview"))$("img-preview").style.display="none";if($("cmd"))$("cmd").placeholder="Enter command...";
}
function showMediaBar(html,ph){
  var pv=$("img-preview");
  if(pv){pv.style.display="flex";pv.innerHTML=html+'<button onclick="clearMedia()">✕</button>';}
  if($("cmd"))$("cmd").placeholder=ph;sfx.ok();
}

function handleMedia(inp){
  var file=inp&&inp.files&&inp.files[0];if(!file)return;
  clearMedia();
  if(file.type.indexOf("video/")===0){
    var v=document.createElement("video");v.muted=true;v.playsInline=true;v.src=URL.createObjectURL(file);
    v.onloadedmetadata=function(){
      var dur=(isFinite(v.duration)&&v.duration>0)?v.duration:2,pts=[dur*0.15,dur*0.5,dur*0.85],idx=0;
      var pw=Math.min(480,v.videoWidth||480),ph=Math.round((v.videoHeight||360)*(pw/(v.videoWidth||480)));
      var c=document.createElement("canvas");c.width=pw*3;c.height=ph;var ctx=c.getContext("2d");
      v.onseeked=function(){
        ctx.drawImage(v,idx*pw,0,pw,ph);idx++;
        if(idx<3){v.currentTime=pts[idx];}
        else{pendingImg=c.toDataURL("image/jpeg",0.82);pendingIsVid=true;showMediaBar('<div style="display:flex;align-items:center;gap:8px"><img src="'+pendingImg+'"/><span>🎬 Video ready (3 frames)</span></div>',"Ask about this video...");URL.revokeObjectURL(v.src);}
      };
      v.currentTime=pts[0];
    };
    return;
  }
  var rd=new FileReader();
  rd.onload=function(e){
    var img=new Image();
    img.onload=function(){
      var sc=Math.min(1,1280/Math.max(img.width,img.height)),c=document.createElement("canvas");
      c.width=Math.round(img.width*sc);c.height=Math.round(img.height*sc);
      c.getContext("2d").drawImage(img,0,0,c.width,c.height);
      pendingImg=c.toDataURL("image/jpeg",0.85);pendingIsVid=false;
      showMediaBar('<div style="display:flex;align-items:center;gap:8px"><img src="'+pendingImg+'"/><span>📷 Photo ready</span></div>',"Ask about this photo...");
    };img.src=e.target.result;
  };rd.readAsDataURL(file);
}

function handleFile(inp){
  var f=inp&&inp.files&&inp.files[0];if(!f)return;
  if(f.type.indexOf("image/")===0||f.type.indexOf("video/")===0)return handleMedia(inp);
  if(f.size>4500000){rep("File exceeds 4.5 MB limit, sir.",true);return;}
  clearMedia();
  var isTxt=/\.(txt|csv|json|md|js|py|html|css|xml|log|ts|java|c|cpp)$/i.test(f.name)||f.type.indexOf("text/")===0;
  var rd=new FileReader();
  rd.onload=function(e){
    pendingFile={name:f.name,type:f.type||"application/octet-stream",text:isTxt?String(e.target.result).slice(0,14000):null,data:isTxt?null:e.target.result};
    showMediaBar('<span>📎 '+f.name.replace(/</g,"&lt;")+' ('+Math.max(1,Math.round(f.size/1024))+' KB)</span>',"Ask about "+f.name+"...");
  };
  if(isTxt)rd.readAsText(f);else rd.readAsDataURL(f);
}
// END OF PART 1
// 6. NOTES, STOPWATCH, TIMER, QR & TOOLS
function renderNotes(){
  if($("notes-count"))$("notes-count").textContent=notes.length+" SAVED";
  if(!$("notes-list"))return;
  if(!notes.length){$("notes-list").innerHTML='<div class="empty">No notes. Say "add a note..."</div>';return;}
  $("notes-list").innerHTML=notes.map(function(n,i){return '<div class="note-item"><span>'+n.replace(/</g,"&lt;")+'</span><button onclick="delNote('+i+')">✕</button></div>';}).join("");
}
renderNotes();
function delNote(i){notes.splice(i,1);localStorage.setItem("jarvis_notes",JSON.stringify(notes));renderNotes();syncCloud(true);sfx.stop();}

function doNotes(cmd){
  var m=cmd.toLowerCase();
  if(/\b(clear|delete all)\s+notes?\b/.test(m)){notes=[];localStorage.setItem("jarvis_notes","[]");renderNotes();syncCloud(true);rep("All notes cleared, sir.");return true;}
  if(/\b(show|read|list|my|check)\s+notes?\b/.test(m)||m==="notes"){rep(notes.length?"Your saved notes: "+notes.join("; ")+", sir.":"You have no saved notes, sir.");return true;}
  var add=cmd.match(/(?:add|take|save|create|make)(?: a)? (?:note|task)(?: to| that| for|:)? (.+)/i)||cmd.match(/\b(?:note|remember)(?: that| to| for|:)? (.+)/i)||cmd.match(/^then\s+save\s+(?:it|this|that)\s+(?:for|as|to)\s+(.+)/i);
  if(add&&add[1]){var it=add[1].trim();notes.unshift(it);memory.unshift(it);localStorage.setItem("jarvis_notes",JSON.stringify(notes));localStorage.setItem("jarvis_mem",JSON.stringify(memory.slice(0,30)));renderNotes();syncCloud(true);sfx.ok();rep("Note saved: "+it+", sir.");return true;}
  return false;
}

var fmt=function(s){return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");};
function toggleStopwatchBtn(){respond(swInt?"stop stopwatch":"start stopwatch");}

function doStopwatch(m){
  var s=m.replace(/\bstop\s+watch\b/g,"stopwatch").replace(/\bstopwatch\b/g,"sw");
  if(/\b(start|begin|resume)\s+(the\s+)?sw\b/.test(s)){
    if(swInt){rep("Stopwatch already running, sir.");return true;}
    $("tbox").style.display="block";$("tbox").textContent="⏱ SW: "+fmt(swSec);sfx.ok();rep("Stopwatch started, sir.");
    swInt=setInterval(function(){swSec++;$("tbox").textContent="⏱ SW: "+fmt(swSec);},1000);return true;
  }
  if(/\blap\b/.test(s)&&swInt){laps.push(fmt(swSec));sfx.click();rep("Lap "+laps.length+": "+fmt(swSec)+", sir.");return true;}
  if(/\b(stop|pause|reset)\b/.test(s)&&(swInt||swSec>0||/\bsw\b/.test(s))){
    var r=!!swInt;if(swInt){clearInterval(swInt);swInt=null;}
    var sn=fmt(swSec),lp=laps.length?" Laps: "+laps.join(", "):"";
    if(s.indexOf("reset")!==-1){swSec=0;laps=[];}
    if(!tInt)$("tbox").style.display="none";sfx.stop();rep((r?"Stopwatch stopped at "+sn:"Stopwatch at "+sn)+lp+", sir.");return true;
  }
  return false;
}

function doTimer(m){
  var tm=m.match(/\btimer\s+(?:for\s+)?(\d+)\s*(sec|second|min|minute)/i);
  if(tm){
    clearInterval(tInt);tSec=+tm[1]*(tm[2][0].toLowerCase()==="m"?60:1);
    $("tbox").style.display="block";$("tbox").textContent="⏳ "+fmt(tSec);sfx.ok();rep("Timer set for "+tm[1]+" "+tm[2]+"s, sir.");
    tInt=setInterval(function(){tSec--;$("tbox").textContent="⏳ "+fmt(tSec);if(tSec<=0){clearInterval(tInt);tInt=null;if(!swInt)$("tbox").style.display="none";sfx.ok();rep("Timer complete, sir.");}},1000);return true;
  }
  if(/\b(stop|cancel)\s+timer\b/.test(m)&&tInt){clearInterval(tInt);tInt=null;if(!swInt)$("tbox").style.display="none";sfx.stop();rep("Timer cancelled, sir.");return true;}
  return false;
}

function showQR(data){rep('QR code generated for "'+data+'", sir.',false,'<div class="qr-card"><img src="https://api.qrserver.com/v1/create-qr-code/?size=180x180&data='+encodeURIComponent(data)+'" alt="QR"/></div>');sfx.ok();}
function promptQR(){var v=($("cmd")&&$("cmd").value.trim())||prompt("Enter text or link for QR:");if(v){if($("cmd"))$("cmd").value="";showQR(v);}}

function doTools(cmd){
  var m=cmd.toLowerCase(),qr=cmd.match(/^(?:generate\s+|create\s+|make\s+)?qr(?:\s+code)?(?:\s+for)?[:\s]+(.+)/i);
  if(qr&&qr[1]){showQR(qr[1].trim());return true;}
  if(/\b(webhook|auto\s*reply)\b/.test(m)){
    if(/\b(on|enable|activate|start)\b/.test(m))webhookAuto=true;else if(/\b(off|disable|stop)\b/.test(m))webhookAuto=false;
    rep("Webhook auto-responder is "+(webhookAuto?"ACTIVE":"STANDBY")+", sir.");return true;
  }
  var op=m.match(/^open\s+(youtube|whatsapp|instagram|google|maps|gmail|calendar|github|cloudflare)\b/);
  if(op){
    var urls={youtube:"https://m.youtube.com",whatsapp:"https://wa.me",instagram:"https://instagram.com",google:"https://google.com",maps:"https://maps.google.com",gmail:"https://mail.google.com",calendar:"https://calendar.google.com",github:"https://github.com",cloudflare:"https://dash.cloudflare.com"};
    window.open(urls[op[1]],"_blank");rep("Opening "+op[1]+", sir.");return true;
  }
  return false;
}

// 7. COMMAND ROUTER & WORKER
async function respond(raw){
  var cmd=String(raw||"").trim(),imgData=pendingImg,isVid=pendingIsVid,fileObj=pendingFile;
  if(!cmd&&!imgData&&!fileObj)return;
  if(!cmd&&imgData)cmd=isVid?"Analyze these 3 sequential video frames (start, middle, end) and describe what happens.":"Analyze this image clearly and read any text or details.";
  if(!cmd&&fileObj)cmd="Summarize and explain the key contents of this file.";
  addLog("YOU",(imgData?(isVid?"[🎬 Video] ":"[📷 Photo] "):fileObj?"[📎 "+fileObj.name+"] ":"")+cmd);
  if(imgData||fileObj)clearMedia();
  var m=cmd.toLowerCase();

  if(!imgData&&!fileObj){
    if(handleVoiceCmd(cmd)||doStopwatch(m)||doTimer(m)||doNotes(cmd)||doTools(cmd))return;
    var fx=m.match(/\b(?:convert\s+)?(\d+(?:\.\d+)?)\s*([a-z]{3})\s+(?:to|in|into)\s+([a-z]{3})\b/i);
    if(fx){
      try{
        var fr=await fetch("https://open.er-api.com/v6/latest/"+fx[2].toUpperCase()),fd=await fr.json(),rt=fd.rates&&fd.rates[fx[3].toUpperCase()];
        return rep(rt?fx[1]+" "+fx[2].toUpperCase()+" equals "+(+fx[1]*rt).toFixed(2)+" "+fx[3].toUpperCase()+", sir.":"Unsupported currency, sir.");
      }catch(e){return rep("Unable to fetch exchange rates right now, sir.");}
    }
    if(/\bbriefing\b/.test(m)){
      setOrbState("thinking");var wTxt="";
      try{var wr=await fetch("https://wttr.in/?format=j1"),wd=await wr.json(),c=wd.current_condition[0];wTxt="Weather is "+c.temp_C+"°C, "+c.weatherDesc[0].value+".";}catch(e){}
      var nTxt=notes.length?"You have "+notes.length+" saved notes, starting with: "+notes[0]+".":"No pending notes.";
      return rep("Good day, sir. It is "+new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})+" on "+new Date().toDateString()+". "+wTxt+" "+nTxt);
    }
    if(/\bweather\b/.test(m)){
      try{
        var r2=await fetch("https://wttr.in/?format=j1"),d2=await r2.json(),cur=d2.current_condition[0];
        var area=(d2.nearest_area&&d2.nearest_area[0]&&d2.nearest_area[0].areaName&&d2.nearest_area[0].areaName[0].value)||"your area";
        return rep("Weather in "+area+": "+cur.temp_C+"°C, "+cur.weatherDesc[0].value+", humidity "+cur.humidity+"%, sir.");
      }catch(e){return rep("Unable to fetch weather data right now, sir.");}
    }
    if(/\b(btc|bitcoin|crypto)\b/.test(m)){
      try{
        var r3=await fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd,inr"),d3=await r3.json();
        return rep("Bitcoin is $"+d3.bitcoin.usd.toLocaleString()+" (₹"+d3.bitcoin.inr.toLocaleString()+"), sir.");
      }catch(e){return rep("Unable to fetch Bitcoin price right now, sir.");}
    }
    if(/\b(time|what time)\b/.test(m)&&m.length<25)return rep("The current time is "+new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})+", sir.");
    if(/\b(date|today)\b/.test(m)&&m.length<25)return rep("Today is "+new Date().toDateString()+", sir.");
    var calc=m.replace(/[^0-9+\-*/().%]/g,"");
    if(/^[0-9.(][0-9+\-*/().%]{2,}$/.test(calc)&&/[+\-*/%]/.test(calc)){
      try{var res=Function('"use strict";return('+calc+")")();if(Number.isFinite(res))return rep("The answer is "+res+", sir.");}catch(e){}
    }
  }

  busy=true;setOrbState("thinking");
  var sendPrompt=isVid?"[This image shows 3 sequential keyframes from a video: start, middle, and end] "+cmd:cmd;
  try{
    var r=await fetch(API_URL,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({message:sendPrompt,prompt:sendPrompt,text:sendPrompt,lang:lang,image:imgData||undefined,fileName:fileObj?fileObj.name:undefined,fileType:fileObj?fileObj.type:undefined,fileText:fileObj&&fileObj.text?fileObj.text:undefined,fileData:fileObj&&fileObj.data?fileObj.data:undefined,mode:imgData?"vision":fileObj?"file":"chat",memory:memory.slice(0,10),webhookAuto:webhookAuto})});
    var d=await r.json();
    if(d.tool&&d.tool.name==="open_url"&&d.tool.url)window.open(d.tool.url,"_blank");
    if(d.tool&&d.tool.name==="generate_qr"&&d.tool.data)showQR(d.tool.data);
    rep(d.reply||d.response||d.text||"Command processed, sir.");
  }catch(e){setOrbState("idle");rep("Unable to reach neural server, sir. Check your internet connection.");}
  finally{busy=false;}
}

// 8. VOICE INPUT & CONTROLS
function startListen(){
  var SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR)return rep("Speech recognition is not supported in this browser, sir.",true);
  try{speechSynthesis.cancel();}catch(e){}
  if(listening&&rec){try{rec.stop();}catch(e){}return;}
  rec=new SR();rec.lang=lang;rec.interimResults=false;rec.maxAlternatives=1;
  rec.onstart=function(){listening=true;recErrs=0;setOrbState(wakeMode&&hf?"standby":"listening");if(!wakeMode)sfx.click();};
  rec.onresult=function(e){
    var heard=e.results[0][0].transcript.trim();
    if(wakeMode&&hf){var wm=heard.match(/^(?:hey\s+|ok\s+)?jarvis[,\s]*(.*)$/i);if(!wm)return;sfx.ok();return wm[1].trim()?respond(wm[1].trim()):rep("At your service, sir.");}
    respond(heard);
  };
  rec.onerror=function(){listening=false;recErrs++;setOrbState("idle");};
  rec.onend=function(){listening=false;setOrbState((hf||wakeMode)?"standby":"idle");if((hf||wakeMode)&&!speechSynthesis.speaking&&!busy&&recErrs<4)setTimeout(startListen,700);};
  try{rec.start();}catch(e){}
}

function sendCmd(){var inp=$("cmd");if(!inp||(!inp.value.trim()&&!pendingImg&&!pendingFile))return;var v=inp.value;inp.value="";respond(v);}
function setLang(l){lang=l;if($("lang-tag"))$("lang-tag").textContent=l;document.querySelectorAll("[data-lang]").forEach(function(b){b.classList.toggle("on",b.dataset.lang===l);});sfx.click();rep("Language set to "+l+", sir.");}
function toggleHF(){hf=!hf;if($("hf-btn"))$("hf-btn").classList.toggle("on",hf);syncWakeLock();sfx.click();rep("Hands-free mode "+(hf?"activated":"deactivated")+", sir.");if(hf)startListen();}
function toggleWake(){wakeMode=!wakeMode;if(wakeMode&&!hf){hf=true;if($("hf-btn"))$("hf-btn").classList.add("on");}if($("wake-btn"))$("wake-btn").classList.toggle("on",wakeMode);syncWakeLock();sfx.click();rep(wakeMode?"Wake-word standby active. Say 'Hey Jarvis' before commands, sir.":"Wake-word filter disabled, sir.");if(wakeMode&&!listening)startListen();}
function toggleSFX(){sfxOn=!sfxOn;if($("sfx-btn"))$("sfx-btn").classList.toggle("on",sfxOn);if(sfxOn)sfx.click();}
if($("cmd"))$("cmd").addEventListener("keydown",function(e){if(e.key==="Enter")sendCmd();});
syncCloud(false);
// END OF FILE
