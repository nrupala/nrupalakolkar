/* dogear reader v1.1.1 — Document in, place kept, resume anywhere.
   Owned by 2351485 ALBERTA INC. (https://nrupalakolkar.com) · Built with Muse by Meta (https://muse.ai/join) · https://getdogear.app.
   Self-contained embed: drop this file in a <script> tag (or inline it), then put
   <div data-dogear></div> where the reader should mount. Optional attributes:
     data-dogear-scope   CSS selector for the readable region (default: article)
     data-dogear-select  selectors for readable blocks (default: h1,h2,p,li)
     data-dogear-exclude selectors to skip (default: .dg,.share-row,.news-box,.crumbs,aside,.disclaimer,.meta,.refs,.related)
   SKINS: the chrome honors --dg-* CSS custom properties (set them on :root or the
   mount). The DEFAULT skin is Ether — the deep-listening skin (deep indigo,
   aquamarine sound-energy, soft off-white type). Override the tokens to re-skin,
   e.g. the phosphor-green Matrix skin (--dg-accent:#8dffb9; --dg-bg:#0a0f0c; …).
   No libraries, no autoplay, no tracking. Place is kept per article in localStorage.

   WHAT'S NEW IN v1.1.0 — background playback. v1.0.7 read with the
   device voice only (window.speechSynthesis), and a mobile browser
   kills that speech the moment the page is minimized or the phone
   locks — the reader stopped, every time, on every site carrying
   this embed. v1.1.0 plays through a VOICE ENGINE (below): the
   first engine is the DogEar voice pack, whose audio is rendered
   locally and played as real media, so reading now continues with
   the screen locked or the browser minimized, with lock-screen
   controls. Nothing heavy loads before the first press of Play:
   the press itself is the gesture that loads the engine.
   Listening through this embed is UNMETERED by the Director's
   decision (2026-12-07): his sites are the billboard of the
   product, not something that consumes it — the app's daily free
   cap does not apply here, deliberately. See NOTES.md §3. If the
   pack cannot load (offline first visit, an old browser), the
   reader falls back to the device voice — and says so on its face:
   the device voice does NOT read in the background, and the embed
   never claims it does.

   WHAT'S NEW IN v1.1.1 — the fallback is a NOTICE, not a whisper.
   v1.1.0 announced a failed pack download only in the small
   status line, and the listener it happened to (the owner, on
   his own blog) never saw it as a message: the pack download
   itself gave up on the first dropped connection besides.
   v1.1.1 pairs the app's rebuilt downloader (chunked, resumable,
   retried — the download survives the connection) with an
   unmistakable notice box on the reader's face: the pack did
   not download, you are hearing the device voice, it stops at
   the lock screen — and a "Try the voice pack again" button
   that resumes the download from the bytes already kept.

   ================= THE VOICE-ENGINE INTERFACE =================
   The player never speaks to a speech API directly. It speaks to
   an ENGINE — a small named seam, defined here, that turns text
   into audible speech one chunk at a time, in the chunk/event
   shape the player loop has always consumed:

     engine = {
       id:    'pack' | 'system' | …,          // stable name
       label: 'DogEar voice pack' | …,        // shown in the picker
       background: true | false,              // TRUE only if this
                       // engine's playback survives the page being
                       // minimized / the screen locking. An engine
                       // that cannot prove it does not claim it.
       voices: [{ id, label, lang }, …],      // selectable voices
       load: function (done) {},              // lazy heavy loading
                       // happens here, never before; done(err)
                       // with err null on success.
       speak: function (req, events) {},      // req = { text,
                       // voice, rate }; events = { onend(),
                       // onerror(err) } — exactly one of them,
                       // exactly once, per chunk. err.superseded
                       // marks a chunk displaced by another
                       // mount's speak() on a shared engine:
                       // the loop ignores those.
       pause: function () {},
       resume: function () {},
       cancel: function () {}                 // stops the current
                       // chunk silently (no events fire for it)
     }

   TWO ENGINES SHIP IN THIS BUILD:
     'pack'   — the DogEar voice pack (Kokoro-82M, rendered on the
                device; the article text never leaves the device).
                Playback runs in a small player page on the app
                origin (app.getdogear.app/embed) inside an iframe,
                because the pack's engine and model are served
                from that origin and a web page may only run them
                same-origin; the two pages talk over a postMessage
                bridge (protocol 'dogear-embed' v1, origin-checked
                on both sides). Inside that page the proven app
                transport (ttspack.js + mediasession.js) renders
                each chunk to a media element with the silent-
                anchor discipline: every terminal error path parks
                the anchor, so a dead session can never hold the
                OS media presence open. background: true.
     'system' — the device voice (window.speechSynthesis): the
                whole of v1.0.7's behaviour, kept intact behind
                this interface as the built-in fallback.
                background: false, and labelled so.

   THE SEAM IS THE POINT: another engine connects here later — a
   user bringing their own engine (the Whisper family was the
   Director's example: one of many possible engines) implements
   the shape above and registers it, and the player, the picker
   and the place-keeping work unchanged. This build ships the
   interface and the two built-ins only; there is deliberately
   NO public plugin loader and no third-party engine support in
   this pass. */
(function(){
'use strict';
var HOME='https://getdogear.app';
var APP_ORIGIN='https://app.getdogear.app';
var EMBED_PLAYER_URL=APP_ORIGIN+'/embed#dogear-embed-v1';

/* ---- brand CSS, injected once (identical dogear surface on every site) ---- */
var CSS=
'.dg{margin:.6rem 0 1.3rem;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:.85rem;line-height:1.5;color:var(--dg-ink,#e9f2f1);}'
+'.dg-row{display:flex;align-items:center;gap:.5rem .7rem;flex-wrap:wrap;background:var(--dg-bg,#081322);border:1px solid var(--dg-ring,rgba(111,242,220,.4));border-radius:12px;padding:.55rem .8rem;box-shadow:0 0 18px var(--dg-glow,rgba(111,242,220,.12));}'
+'.dg-play{font:inherit;font-weight:700;color:var(--dg-play-ink,#042a28);background:var(--dg-accent,#6ff2dc);border:0;border-radius:999px;padding:.45rem 1.1rem;cursor:pointer;}'
+'.dg-play:hover{filter:brightness(1.07);}'
+'.dg-play:focus-visible,.dg-stop:focus-visible,.dg-rate select:focus-visible,.dg-voice select:focus-visible{outline:2px solid var(--dg-accent,#6ff2dc);outline-offset:2px;}'
+'.dg-stop{font:inherit;color:var(--dg-accent,#6ff2dc);background:transparent;border:1px solid var(--dg-ring,rgba(111,242,220,.4));border-radius:999px;padding:.4rem .8rem;cursor:pointer;}'
+'.dg-stop:disabled{opacity:.35;cursor:default;}'
+'.dg-rate,.dg-voice{display:inline-flex;align-items:center;gap:.35rem;color:var(--dg-accent,#6ff2dc);}'
+'.dg-rate select,.dg-voice select{font:inherit;color:var(--dg-ink,#e9f2f1);background:var(--dg-bg,#081322);border:1px solid var(--dg-ring,rgba(111,242,220,.4));border-radius:8px;padding:.3rem .4rem;}'
+'.dg-progress{flex:1 1 100%;height:4px;background:var(--dg-track,rgba(111,242,220,.15));border-radius:2px;overflow:hidden;}'
+'.dg-fill{display:block;height:100%;width:0;background:var(--dg-accent,#6ff2dc);transition:width .25s ease;}'
+'.dg-sub{display:flex;justify-content:space-between;gap:.6rem;margin-top:.45rem;font-size:.7rem;color:var(--dg-dim,rgba(190,225,220,.55));}'
+'.dg-sub a{color:var(--dg-accent,#6ff2dc);text-decoration:none;border-bottom:1px dotted var(--dg-ring,rgba(111,242,220,.4));}'
+'.dg-notice{display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;margin-top:.5rem;font-size:.85rem;line-height:1.45;color:var(--dg-ink,#e9f2f1);background:var(--dg-bg,#081322);border:1px solid var(--dg-accent,#6ff2dc);border-radius:10px;padding:.55rem .8rem;}'
+'.dg-notice[hidden]{display:none;}'
+'.dg-retry{font:inherit;font-weight:700;color:var(--dg-play-ink,#042a28);background:var(--dg-accent,#6ff2dc);border:0;border-radius:999px;padding:.35rem .9rem;cursor:pointer;}'
+'.dg-retry:hover{filter:brightness(1.07);}'
+'.dg-retry:focus-visible{outline:2px solid var(--dg-accent,#6ff2dc);outline-offset:2px;}'
+'.dg-sent.dg-on{background:var(--dg-hi,rgba(111,242,220,.14));border-radius:3px;}'
+'@media (prefers-reduced-motion:reduce){.dg-fill{transition:none;}}';

/* ---- reader chrome ---- */
var ROW=
'<div class="dg-row">'
+'<button type="button" class="dg-play" aria-pressed="false">\u25B6 dogear</button>'
+'<button type="button" class="dg-stop" disabled aria-label="Stop reading">\u23F9</button>'
+'<label class="dg-voice">Voice <select class="dg-voicesel" aria-label="Reading voice"></select></label>'
+'<label class="dg-rate">Speed <select class="dg-speed" aria-label="Reading speed">'
+'<option value="0.8">0.8\u00D7</option><option value="1" selected>1\u00D7</option>'
+'<option value="1.25">1.25\u00D7</option><option value="1.5">1.5\u00D7</option>'
+'</select></label>'
+'<div class="dg-progress" aria-hidden="true"><span class="dg-fill"></span></div>'
+'</div>'
+'<div class="dg-sub"><span class="dg-status">document in, place kept, resume anywhere</span>'
+'<a href="'+HOME+'" target="_blank" rel="noopener">getdogear.app</a></div>'
+'<div class="dg-notice" role="alert" hidden><span class="dg-notice-text"></span>'
+'<button type="button" class="dg-retry">Try the voice pack again</button></div>';

/* ================= engine: 'system' — the device voice =================
   v1.0.7's speech, kept whole behind the interface: English-voice
   preference, the utterance chain, the error contract. It is the
   fallback engine, and it does not read in the background. */
function createSystemEngine(){
  var synth=('speechSynthesis' in window)?window.speechSynthesis:null;
  var voice=null;
  function pickVoice(){
    if(!synth)return;
    var vs=synth.getVoices();
    if(!vs||!vs.length)return;
    var en=vs.filter(function(v){return/^en/i.test(v.lang||'');});
    en.sort(function(a,b){
      var ga=/google/i.test(a.name||'')?0:1,gb=/google/i.test(b.name||'')?0:1;
      if(ga!==gb)return ga-gb;
      var ua=/en[-_]us/i.test(a.lang||'')?0:1,ub=/en[-_]us/i.test(b.lang||'')?0:1;
      return ua-ub;
    });
    voice=(en[0]||vs[0])||null;
  }
  if(synth){
    try{if('onvoiceschanged' in synth)synth.onvoiceschanged=pickVoice;}catch(e){}
    pickVoice();
  }
  return {
    id:'system',
    label:'Device voice',
    background:false,
    voices:[{id:'device',label:'Device voice',lang:''}],
    load:function(done){done(synth?null:{error:'no device voice here'});},
    speak:function(req,events){
      if(!synth){events.onerror({error:'no device voice here'});return;}
      var u=new SpeechSynthesisUtterance(req.text);
      if(voice)u.voice=voice;
      u.rate=(typeof req.rate==='number'&&isFinite(req.rate))?req.rate:1;
      var settled=false;
      u.onend=function(){if(settled)return;settled=true;events.onend();};
      u.onerror=function(){
        if(settled)return;settled=true;
        /* document.hidden rides the error so the loop can apply
           the suspended-not-failed rule (see the loop's onerror):
           on a hidden page the OS killed the utterance; the chunk
           did not fail. */
        events.onerror({error:'device voice error',hidden:!!document.hidden});
      };
      try{synth.speak(u);}catch(e){
        if(!settled){settled=true;events.onerror({error:String(e&&e.message||e)});}
      }
    },
    pause:function(){try{if(synth)synth.pause();}catch(e){}},
    resume:function(){try{if(synth)synth.resume();}catch(e){}},
    cancel:function(){try{if(synth)synth.cancel();}catch(e){}}
  };
}

/* ================= engine: 'pack' — the DogEar voice pack =================
   One shared engine per page (the pack is ~130 MB the first time;
   no page pays for it twice). The player page on the app origin
   does the rendering; this side is the bridge client. Origin is
   checked on every inbound message; the article text crosses
   only as postMessage payloads inside the visitor's own browser
   — it is never sent over the network, to anyone. */
var PACK_VOICES=[
  {id:'af_heart',label:'Heart',lang:'en-US'},
  {id:'af_bella',label:'Bella',lang:'en-US'},
  {id:'bf_emma',label:'Emma',lang:'en-GB'},
  {id:'am_michael',label:'Michael',lang:'en-US'}
];
var packShared=null;
function getPackEngine(){
  if(packShared)return packShared;
  var frame=null,ready=false,prepared=false,preparing=false;
  var loadWaiters=[],progressCb=null,pending=null,seq=0;
  var controlSink=null,watchdog=null,stallTimer=null,failed=null;

  function post(msg){
    if(!frame||!frame.contentWindow)return;
    msg.ns='dogear-embed';msg.v=1;
    try{frame.contentWindow.postMessage(msg,APP_ORIGIN);}catch(e){}
  }
  function clearTimers(){
    if(watchdog){clearTimeout(watchdog);watchdog=null;}
    if(stallTimer){clearTimeout(stallTimer);stallTimer=null;}
  }
  function failAll(err){
    failed=err;preparing=false;clearTimers();
    var w=loadWaiters;loadWaiters=[];
    w.forEach(function(cb){cb(err);});
    if(pending){var p=pending;pending=null;p.events.onerror(err);}
  }
  function armStall(){
    if(stallTimer)clearTimeout(stallTimer);
    stallTimer=setTimeout(function(){
      failAll({error:'the voice pack stopped loading — check your connection'});
    },180000);
  }
  function ensureFrame(){
    if(frame)return;
    frame=document.createElement('iframe');
    frame.src=EMBED_PLAYER_URL;
    frame.setAttribute('allow','autoplay');
    frame.setAttribute('aria-hidden','true');
    frame.setAttribute('tabindex','-1');
    frame.setAttribute('title','DogEar voice pack player');
    frame.style.cssText='position:absolute;width:1px;height:1px;left:-1px;top:-1px;border:0;opacity:.01;pointer-events:none;';
    frame.addEventListener('load',function(){post({type:'hello'});});
    document.body.appendChild(frame);
  }
  function onMessage(ev){
    if(ev.origin!==APP_ORIGIN)return;
    if(!frame||ev.source!==frame.contentWindow)return;
    var m=ev.data;
    if(!m||m.ns!=='dogear-embed'||m.v!==1)return;
    if(m.type==='ready'){
      ready=true;
      if(watchdog){clearTimeout(watchdog);watchdog=null;}
      if(preparing&&!prepared){post({type:'prepare'});armStall();}
    }else if(m.type==='progress'){
      if(progressCb)progressCb(m);
      if(preparing)armStall();
    }else if(m.type==='prepared'){
      prepared=true;preparing=false;clearTimers();
      var w=loadWaiters;loadWaiters=[];
      w.forEach(function(cb){cb(null);});
    }else if(m.type==='loaderror'){
      failAll({error:m.error||'the voice pack could not be loaded'});
    }else if(m.type==='ended'){
      if(pending&&m.seq===pending.seq){var p=pending;pending=null;p.events.onend();}
    }else if(m.type==='error'){
      if(pending&&m.seq===pending.seq){
        var q=pending;pending=null;
        q.events.onerror({error:m.error||'voice pack playback failed'});
      }
    }else if(m.type==='control'){
      if(controlSink)controlSink(m.action);
    }
  }
  window.addEventListener('message',onMessage);

  packShared={
    id:'pack',
    label:'DogEar voice pack',
    background:true,
    voices:PACK_VOICES,
    load:function(done){
      if(failed){done(failed);return;}
      if(prepared){done(null);return;}
      loadWaiters.push(done);
      if(preparing)return;
      preparing=true;
      ensureFrame();
      if(ready){post({type:'prepare'});armStall();}
      else{
        post({type:'hello'});
        watchdog=setTimeout(function(){
          if(!ready)failAll({error:'the voice pack player did not answer'});
        },30000);
      }
    },
    onProgress:function(cb){progressCb=cb;},
    /* Clear a latched load failure so the next load() really
       tries again: failAll latches `failed`, and without this
       door a retry would be refused by the latch before the
       player page ever hears of it. The frame and its ready
       state survive — only the failure is forgotten. The
       download itself resumes from the chunks the shelf
       client kept, so a retry is a continuation, not a
       restart. */
    reset:function(){
      failed=null;preparing=false;prepared=false;clearTimers();
    },
    setControlSink:function(fn){controlSink=fn;},
    setTrack:function(title,site){
      post({type:'track',title:String(title||'DogEar'),site:String(site||'')});
    },
    speak:function(req,events){
      if(pending){
        var old=pending;pending=null;
        old.events.onerror({error:'superseded',superseded:true});
      }
      var my=++seq;
      pending={seq:my,events:events};
      post({type:'speak',seq:my,text:req.text,voice:req.voice,rate:req.rate});
    },
    pause:function(){post({type:'pause'});},
    resume:function(){post({type:'resume'});},
    cancel:function(){pending=null;post({type:'cancel'});}
  };
  return packShared;
}

/* the engine registry — the seam. This build registers the two
   built-ins; a future engine registers here the same way. */
var ENGINES={
  pack:getPackEngine,
  system:createSystemEngine
};

function boot(){
  if(!document.querySelector('[data-dogear]'))return;
  if(!document.querySelector('style[data-dogear-css]')){
    var st=document.createElement('style');
    st.setAttribute('data-dogear-css','1');
    st.textContent=CSS;
    document.head.appendChild(st);
  }
  var mounts=document.querySelectorAll('[data-dogear]');
  Array.prototype.forEach.call(mounts,function(m){init(m);});
}
/* Boot contract (v1.0.5): NEVER initialize while the document is still parsing.
   An inline script tag executes synchronously, so readable content placed after
   the embed in the HTML would otherwise be invisible to the reader — this is
   the same family as the onsmartgrid script-close incident, the getdogear
   below-mount truncation, and the worker article pages that only ever wrapped
   the headline. Deferring to DOMContentLoaded makes the reader independent of
   embed placement: no per-site script moves, one invariant for every site. */
if(document.readyState==='loading'){
  document.addEventListener('DOMContentLoaded',boot);
}else{
  boot();
}

function init(mount){
  var scopeEl=mount.getAttribute('data-dogear-scope');
  var scope=scopeEl?document.querySelector(scopeEl):document.querySelector('article');
  if(!scope){mount.style.display='none';return;}
  mount.classList.add('dg');
  mount.innerHTML=ROW;
  var play=mount.querySelector('.dg-play'),
      stopBtn=mount.querySelector('.dg-stop'),
      voiceSel=mount.querySelector('.dg-voicesel'),
      rateSel=mount.querySelector('.dg-speed'),
      fill=mount.querySelector('.dg-fill'),
      statusEl=mount.querySelector('.dg-status'),
      noticeEl=mount.querySelector('.dg-notice'),
      noticeText=mount.querySelector('.dg-notice-text'),
      retryBtn=mount.querySelector('.dg-retry');

  var select=mount.getAttribute('data-dogear-select')||'h1,h2,p,li';
  var excl=mount.getAttribute('data-dogear-exclude')||'.dg,.share-row,.news-box,.crumbs,aside,.disclaimer,.meta,.refs,.related';
  var blocks=[];
  Array.prototype.forEach.call(scope.querySelectorAll(select),function(el){
    if(el.closest(excl))return;
    if(el.textContent.replace(/\s+/g,''))blocks.push(el);
  });
  /* Orphan-text fallback (v1.0.7): some article bodies are stored as bare
     text inside a container — no <p>/<h2>/<li> markup at all. The block
     selector then matches only the headline and dek, and everything below
     the player is silently skipped (TWF "Navigating the Gig Economy and
     Taxes", found 2026-10-13: 3 spans total, body invisible to the reader).
     A container holding real direct text and NO selected block inside it
     is itself a block; only the outermost such container is taken, so its
     text is walked once, in order. Markup-rich pages are unaffected: their
     containers hold selected blocks and are never re-read. */
  var orphans=[];
  Array.prototype.forEach.call(scope.querySelectorAll('div,section,blockquote,td,dd,dt,figcaption'),function(el){
    if(el.closest(excl))return;
    if(el.querySelector(select))return;
    var direct=false;
    Array.prototype.forEach.call(el.childNodes,function(n){
      if(n.nodeType===3&&n.nodeValue.replace(/\s+/g,''))direct=true;
    });
    if(direct)orphans.push(el);
  });
  orphans=orphans.filter(function(el){
    return !orphans.some(function(o){return o!==el&&o.contains(el);});
  });
  blocks=blocks.concat(orphans);
  blocks.sort(function(a,b){
    var r=a.compareDocumentPosition(b);
    return (r&2)?1:((r&4)?-1:0);
  });

  /* split into sentences, wrap for highlight */
  var sents=[];
  blocks.forEach(function(el){
    var walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT,null,false);
    var nodes=[],n;
    while((n=walker.nextNode())){
      if(n.parentElement&&n.parentElement.closest(excl))continue; /* skip text inside excluded descendants */
      if(n.nodeValue.replace(/\s+/g,''))nodes.push(n);
    }
    nodes.forEach(function(tn){
      var parts=tn.nodeValue.split(/(?<=[.!?])\s+/);
      var frag=document.createDocumentFragment();
      parts.forEach(function(p){
        if(!p.replace(/\s+/g,''))return;
        var sp=document.createElement('span');
        sp.className='dg-sent';
        sp.textContent=p;
        frag.appendChild(sp);
        frag.appendChild(document.createTextNode(' '));
        sents.push({el:sp,text:p.replace(/\s+/g,' ').trim()});
      });
      tn.parentNode.replaceChild(frag,tn);
    });
  });
  if(!sents.length){mount.style.display='none';return;}

  /* group sentences into ~240-char spoken chunks */
  var chunks=[];
  sents.forEach(function(s){
    var t=s.text;
    while(t.length>240){
      var c=t.lastIndexOf(',',240);
      if(c<80)c=t.lastIndexOf(' ',240);
      if(c<80)c=240;
      chunks.push({el:s.el,text:t.slice(0,c+1)});
      t=t.slice(c+1).replace(/^\s+/,'');
    }
    if(t)chunks.push({el:s.el,text:t});
  });

  /* ---- engine + voice selection ---- */
  var packEngine=getPackEngine();
  var systemEngine=createSystemEngine();
  var engines={pack:packEngine,system:systemEngine};
  var engine=packEngine,voiceId='af_heart';
  (function fillVoices(){
    var g1=document.createElement('optgroup');
    g1.label='DogEar voice pack — reads in the background';
    PACK_VOICES.forEach(function(v){
      var o=document.createElement('option');
      o.value='pack:'+v.id;o.textContent=v.label+' ('+v.lang+')';
      g1.appendChild(o);
    });
    var g2=document.createElement('optgroup');
    g2.label='Device voice — stops when the screen locks';
    var o2=document.createElement('option');
    o2.value='system:device';o2.textContent='Device voice';
    g2.appendChild(o2);
    voiceSel.appendChild(g1);
    voiceSel.appendChild(g2);
    var saved=null;
    try{saved=localStorage.getItem('dogear:embed:voice');}catch(e){}
    if(saved&&/^(pack|system):/.test(saved)){
      voiceSel.value=saved;
      if(voiceSel.value===saved)applyVoice(saved,false);
    }else{
      voiceSel.value='pack:af_heart';
    }
  })();
  function applyVoice(val,restart){
    var parts=String(val||'').split(':');
    var eid=parts[0]==='system'?'system':'pack';
    if(eid==='pack')hidePackNotice();
    engine=engines[eid];
    voiceId=(eid==='pack'&&parts[1])?parts[1]:'device';
    try{localStorage.setItem('dogear:embed:voice',eid+':'+voiceId);}catch(e){}
    if(restart&&state==='playing'){
      gen++;engine.cancel();speak(idx,gen);
    }else if(restart&&state==='paused'){
      gen++;engine.cancel();state='playing';setPlay();arm();lock();speak(idx,gen);
    }
    setStatus();
  }

  /* place kept: per-article chunk index in localStorage */
  function pkey(){return 'dogear:place:'+location.pathname;}
  function loadPlace(){
    try{
      var p=JSON.parse(localStorage.getItem(pkey()));
      if(p&&typeof p.i==='number'&&p.i>0&&p.i<chunks.length&&p.n===chunks.length)return p;
    }catch(e){}
    return null;
  }
  function savePlace(i){
    try{localStorage.setItem(pkey(),JSON.stringify({i:i,n:chunks.length,t:Date.now()}));}catch(e){}
  }
  function clearPlace(){try{localStorage.removeItem(pkey());}catch(e){}}

  /* screen wake lock: the display must not time out mid-article */
  var wakeLock=null;
  function lock(){
    if(!('wakeLock' in navigator))return;
    try{navigator.wakeLock.request('screen').then(function(s){wakeLock=s;},function(){});}catch(e){}
  }
  function unlock(){
    if(wakeLock){try{wakeLock.release();}catch(e){}wakeLock=null;}
  }

  var state='idle',idx=0,gen=0,keepAlive=null,packFailed=false;
  function clearHi(){
    var h=scope.querySelector('.dg-sent.dg-on');
    if(h)h.classList.remove('dg-on');
  }
  function progress(i){
    if(fill)fill.style.width=(i<0?0:Math.round(((i+1)/chunks.length)*100))+'%';
  }
  function setStatus(msg){
    if(!statusEl)return;
    if(msg){statusEl.textContent=msg;return;}
    if(state==='loading'){
      statusEl.textContent='Loading the voice pack — one-time download, then it keeps reading with the screen locked.';
    }else if(packFailed&&engine.id==='system'){
      statusEl.textContent='Voice pack unavailable — device voice · stops when the screen locks';
    }else if(engine.id==='pack'){
      statusEl.textContent='Voice pack · keeps reading with the screen locked';
    }else{
      statusEl.textContent='Device voice · stops when the screen locks';
    }
  }
  /* The pack-failure notice: NOT a status line. When the
     voice pack cannot be downloaded, the reader falls back to
     the device voice — a real downgrade (it stops at the lock
     screen) — and the listener is told so in a box they cannot
     miss, with the way back offered on the same face: the
     retry resumes the download from the bytes already kept.
     (Field lesson, 2026-12-07: the small status line alone
     did not reach the listener as a message.) */
  function showPackNotice(){
    if(!noticeEl)return;
    noticeText.textContent='The voice pack did not download, so you are hearing the device voice. '+
      'It stops when the screen locks. What downloaded safely is kept — trying again picks up from there.';
    noticeEl.hidden=false;
  }
  function hidePackNotice(){ if(noticeEl)noticeEl.hidden=true; }
  function retryPack(){
    hidePackNotice();
    packFailed=false;
    /* stop the device-voice reading where it stands; the
       place is kept and the pack reading resumes from it */
    gen++;disarm();unlock();
    engine.cancel();
    savePlace(idx);
    state='idle';idx=0;clearHi();progress(-1);
    packEngine.reset();
    var saved=null;
    try{saved=localStorage.getItem('dogear:embed:voice');}catch(e){}
    var val=(saved&&saved.indexOf('pack:')===0)?saved:'pack:af_heart';
    voiceSel.value=val;
    applyVoice(val,false);
    setPlay();
    doPlay();
  }
  if(retryBtn)retryBtn.addEventListener('click',retryPack);
  function setPlay(){
    if(state==='playing'){play.textContent='\u23F8 Pause';}
    else if(state==='paused'){play.textContent='\u25B6 Resume';}
    else if(state==='loading'){play.textContent='Loading\u2026';}
    else{
      var p=loadPlace();
      play.textContent=p?('\u25B6 Resume \u00B7 '+Math.round((p.i/chunks.length)*100)+'%'):'\u25B6 dogear';
    }
    play.setAttribute('aria-pressed',state==='playing'?'true':'false');
    stopBtn.disabled=(state==='idle');
  }
  /* Android Chrome suspends long device-voice utterances: nudge it awake.
     Only the system engine needs the nudge; the pack holds its own session. */
  function disarm(){if(keepAlive){clearInterval(keepAlive);keepAlive=null;}}
  function arm(){
    disarm();
    keepAlive=setInterval(function(){
      try{if(state==='playing'&&engine.id==='system')engine.resume();}catch(e){}
    },8000);
  }
  function speak(i,g){
    if(g!==gen||state!=='playing')return;
    if(i>=chunks.length){finish();return;}
    idx=i;
    var ch=chunks[i];
    clearHi();
    ch.el.classList.add('dg-on');
    engine.speak(
      {text:ch.text,voice:voiceId,rate:parseFloat(rateSel.value)||1},
      {
        onend:function(){
          if(g!==gen||state!=='playing')return;
          progress(i);
          savePlace(i+1);
          speak(i+1,g);
        },
        onerror:function(err){
          if(err&&err.superseded)return;
          if(g!==gen||state!=='playing')return;
          /* Suspended, not failed (v1.0.6, kept for every engine):
             on a hidden page an error means the OS suspended the
             speech mid-chunk. Advancing on error cascades to the
             end and finish() CLEARS the saved place — the reader
             then restarted from the top. Keep the place at the
             current chunk and stop here. */
          if(document.hidden||(err&&err.hidden)){
            savePlace(idx);gen++;disarm();unlock();state='idle';setPlay();return;
          }
          speak(i+1,g);
        }
      }
    );
  }
  function beginFromPlace(){
    var p=loadPlace();
    state='playing';setPlay();setStatus();arm();lock();
    if(engine.id==='pack'){
      packEngine.setControlSink(onOsControl);
      packEngine.setTrack(document.title,location.hostname);
    }
    speak(p?p.i:0,gen);
  }
  function doPlay(){
    if(state==='playing'){
      engine.pause();
      state='paused';savePlace(idx);setPlay();disarm();unlock();return;
    }
    if(state==='paused'){
      engine.resume();
      state='playing';setPlay();setStatus();arm();lock();return;
    }
    if(state==='loading'){
      /* a second press while loading cancels the wait; the pack
         keeps downloading in the background and the next press
         finds it ready */
      gen++;state='idle';setPlay();setStatus();return;
    }
    gen++;
    engine.cancel();
    if(engine.id==='pack'){
      state='loading';setPlay();setStatus();
      var g=gen,pressTime=Date.now();
      packEngine.onProgress(function(m){
        if(g!==gen||state!=='loading')return;
        if(typeof m.pct==='number'){
          setStatus('Loading the voice pack — '+Math.round(m.pct)+'% (one-time download). Then it keeps reading with the screen locked.');
        }
      });
      packEngine.load(function(err){
        if(g!==gen||state!=='loading')return;
        if(!err&&Date.now()-pressTime>4000){
          /* A real download happened, so the press that started
             it is seconds-to-minutes old — and a browser only lets
             media start inside a FRESH press. Starting now would
             hand the player page a stream it may refuse or stall.
             Rest, say the pack is ready, and let the listener's
             next press — a live gesture, with the pack now
             instant — start the reading cleanly. */
          state='idle';setPlay();
          hidePackNotice();
          setStatus('Voice pack ready — press Play. It keeps reading with the screen locked.');
          return;
        }
        if(err){
          /* the pack cannot load here: fall back to the device
             voice for this page, say so on the face — in the
             notice box, not only the status line — and still
             read: the press must produce reading */
          packFailed=true;
          engine=systemEngine;
          voiceSel.value='system:device';
          voiceId='device';
          showPackNotice();
          beginFromPlace();
          setStatus();
          return;
        }
        hidePackNotice();
        beginFromPlace();
      });
      return;
    }
    beginFromPlace();
  }
  function finish(){
    gen++;disarm();unlock();
    engine.cancel();
    clearPlace();
    state='idle';idx=0;clearHi();progress(-1);setPlay();setStatus();
  }
  function stopAll(){
    gen++;disarm();unlock();
    engine.cancel();
    savePlace(idx);
    state='idle';idx=0;clearHi();progress(-1);setPlay();setStatus();
  }
  /* lock-screen / headphone controls, forwarded by the pack
     player page through the bridge */
  function onOsControl(action){
    if(engine.id!=='pack')return;
    if(action==='pause'&&state==='playing')doPlay();
    else if(action==='play'&&state==='paused')doPlay();
    else if(action==='next'&&state!=='idle'){
      gen++;engine.cancel();state='playing';setPlay();speak(Math.min(idx+1,chunks.length-1),gen);
    }
    else if(action==='prev'&&state!=='idle'){
      gen++;engine.cancel();state='playing';setPlay();speak(Math.max(idx-1,0),gen);
    }
  }
  play.addEventListener('click',doPlay);
  stopBtn.addEventListener('click',stopAll);
  rateSel.addEventListener('change',function(){
    if(state!=='playing')return;
    gen++;
    engine.cancel();
    speak(idx,gen);
  });
  voiceSel.addEventListener('change',function(){
    applyVoice(voiceSel.value,true);
  });
  /* The pack reads on in the background — that is its purpose —
     so visibility handling reconciles ONLY the device voice: on
     return, if the OS stopped it, the reader rests at its place.
     For the pack, leaving keeps the place saved and the reading
     going; nothing here may stop it. */
  document.addEventListener('visibilitychange',function(){
    if(document.hidden){
      unlock();disarm();
      if(state==='playing')savePlace(idx);
    }else if(state==='playing'){
      lock();arm();
      if(engine.id==='system'){
        try{
          var ss=window.speechSynthesis;
          if(ss&&!ss.speaking&&!ss.paused){state='idle';setPlay();}
        }catch(e){}
      }
    }
  });
  document.addEventListener('pagehide',function(){
    savePlace(idx);unlock();disarm();
    if(engine.id==='system')engine.cancel();
  });
  setPlay();
  setStatus();
}
})();

