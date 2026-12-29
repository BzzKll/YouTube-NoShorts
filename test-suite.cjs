const vm = require('node:vm');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const files = ['floating-video','background-audio','mini-player','my-ad-block','no-shorts','no-trackers'];
const src = Object.fromEntries(files.map(n => [n, fs.readFileSync(path.join(__dirname,n+'.user.js'),'utf8')]));
function setup(order=files, url="https://m.youtube.com/watch?v=test", frameKind=null) {
  let time=10000, hidden=false, ad=false, main, ctx;
  const tasks=[], registry=new Map(), observers=new Map();
  let timerCalls=0;
  class Observer {
    constructor(cb){this.cb=cb}
    observe(node,options){observers.set(this,{node,options})}
    disconnect(){observers.delete(this)}
  }
  function notify(target,attributeName,addedNodes=[]) {
    const type=attributeName?'attributes':'childList';
    for(const [observer,{node,options}] of [...observers]) {
      if(node!==target && !(options.subtree && node===document))continue;
      if(!options[type] || (attributeName && !options.attributeFilter?.includes(attributeName)))continue;
      observer.cb([{type,target,attributeName,addedNodes}],observer);
    }
  }
  const listeners = new Map();
  function on(target, name, callback) {const k=target+':'+name; if(!listeners.has(k))listeners.set(k,[]);listeners.get(k).push(callback);}
  function emit(name, target, scope='window', fields={}) {
    const e={type:name,target,defaultPrevented:false,stopped:false,stopImmediatePropagation(){this.stopped=true},stopPropagation(){},preventDefault(){this.defaultPrevented=true},...fields};
    for(const cb of listeners.get(scope+':'+name)||[]) {cb(e);if(e.stopped)break;}
    return e;
  }
  class Element {
    constructor(tag='div'){this.nodeType=1;this.localName=this.tag=tag;this.attrs=new Map;this.style={setProperty(){}};this.children=[];this.textContent='';this.isConnected=false;this.parentNode=null;this.id='';this.listeners={};}
    setAttribute(k,v){this.attrs.set(k,String(v));}
    getAttribute(k){return this.attrs.get(k)??null;}
    hasAttribute(k){return this.attrs.has(k);}
    removeAttribute(k){this.attrs.delete(k);}
    toggleAttribute(k, val){if(val??!this.hasAttribute(k))this.setAttribute(k,'');else this.removeAttribute(k);}
    appendChild(ch){ch.parentNode=this;ch.isConnected=true;this.children.push(ch);if(ch.id)registry.set(ch.id,ch);if(ch.tag==='script') vm.runInContext(ch.textContent,ctx);return ch;}
    append(...chs){chs.forEach(ch=>this.appendChild(ch))}
    remove(){this.isConnected=false;}
    addEventListener(n,fn){(this.listeners[n]??=[]).push(fn)}
    click(){for(const fn of this.listeners.click||[])fn({target:this,stopPropagation(){},preventDefault(){}})}
    dispatchEvent(e){emit(e.type,this,'document');}
    closest(){return null;}
    contains(el){return this===el||this.children.some(x=>x.contains(el));}
    querySelector(){return null;}
    querySelectorAll(){return [];}
    matches(){return false;}
    getClientRects(){return this.visible===false?[]:[{}];}
    getBoundingClientRect(){return {width:320,height:180}}
  }
  class Video extends Element {
    constructor(){super('video');this.paused=true;this.ended=false;this.muted=false;this.volume=1;this.currentSrc='mock:one';this.readyState=4;this.currentTime=1;this.duration=100;this.playbackRate=1;this.playCalls=0;this.webkitPresentationMode='inline';}
    play(){this.playCalls++;this.paused=false;emit('play',this);emit('playing',this);return Promise.resolve();}
    pause(){this.paused=true;emit('pause',this);}
    closest(s){return ad&&s.includes('ad-showing')?movie:null}
  }
  const root=new Element('html'),head=new Element('head'),body=new Element('body'),container=new Element(),movie=new Element();
  const short=new Element();short.textContent='Shorts';
  movie.getPlayerResponse=()=>({microformat:{playerMicroformatRenderer:{category:'Music'}},videoDetails:{musicVideoType:'official'}});
  movie.isConnected=true;
  movie.classList={contains:name=>ad && name==='ad-showing'};
  movie.querySelector=s=>s==='video'?main:null;
  const skip=new Element('button');
  let skipClicks=0;
  skip.visible=false;
  skip.addEventListener('click',()=>{skipClicks++});
  movie.querySelectorAll=s=>s.includes('.ytp-skip-ad-button')?[skip]:[];
  main=new Video();
  const preview=new Video(), previewPlayer=new Element();
  previewPlayer.querySelector=s=>s==='video'?preview:null;
  const feedHead=new Element('head');
  const feedDoc={head:feedHead, dispatchEvent(){}, querySelector(){return null;}, addEventListener(){}, getElementById(){return null;}, importNode(node){return new Element(node.tag)}, querySelectorAll(s){return s==='video'?[preview]:[];}};
  let previewAd=false;
  class Doc {
    get hidden(){return hidden}
    get visibilityState(){return hidden?'hidden':'visible'}
    get webkitHidden(){return hidden}
    get webkitVisibilityState(){return hidden?'hidden':'visible'}
    querySelector(s){
      if(s==='.html5-video-player.ad-showing')return previewAd?previewPlayer:ad?movie:null;
      if(s==='#player-container-id .html5-video-player, #movie_player.html5-video-player')return movie.isConnected?movie:null;
      if(location.pathname!=='/watch' && !/^\/(live|embed)\//.test(location.pathname))return null;
      if(s==='#player-container-id #movie_player')return movie;
      if(s==='#player-container-id')return container;
      if(s.includes('video'))return main;
      return null;
    }
    querySelectorAll(s){return s.includes('ytm-pivot-bar-item-renderer')?[short]:[];}
    getElementById(id){return registry.get(id)||null;}
    createElement(tag){
      const el=new Element(tag);
      if(tag==='iframe'){el.contentDocument=feedDoc;el.contentWindow={location:new URL('https://m.youtube.com/')};}
      return el;
    }
    createElementNS(ns,tag){return new Element(tag)}
    addEventListener(n,fn){on('document',n,fn)}
    dispatchEvent(e){emit(e.type,this,'document')}
  }
  const document=new Doc();
  Object.assign(document,{documentElement:root,head,body});
  const schedule=(cb,delay,repeat=false)=>{
    const t={cb,when:time+delay,delay,repeat};tasks.push(t);return t;
  };
  function cancel(t){const i=tasks.indexOf(t);if(i>=0)tasks.splice(i,1)}
  class DateMock extends Date {static now(){return time}}
  class XHR {open(){} send(){} dispatchEvent(){}}
  class Img {get src(){return this._src} set src(v){this._src=v}}
  const location=new URL(url);
  const navigations=[];
  function go(method,href){
    location.href=new URL(href,location.href).href;
    navigations.push({method,href:location.href});
  }
  location.assign=href=>go('assign',href);
  location.replace=href=>go('replace',href);
  const history={pushState:(_state,_title,href)=>go('pushState',href),replaceState:(_state,_title,href)=>go('replaceState',href)};
  const window={document,location,history,addEventListener:(n,cb)=>on('window',n,cb),fetch:(url)=>Promise.resolve(new Response('{"original":true}')),scrollTo(){},scrollY:0};
  window.self=window;
  window.top=window.parent=frameKind?{}:window;
  if(frameKind){
    window.frameElement=new Element('iframe');
    window.frameElement.id=frameKind;
    if(frameKind==='mini-watch')window.frameElement.setAttribute('data-yt-suite-watch','');
  }
  const sandbox={window,document,Document:Doc,location,console,Date:DateMock,URL,URLSearchParams,Response,XMLHttpRequest:XHR,HTMLImageElement:Img,navigator:{sendBeacon:()=>false},Event:class{constructor(type){this.type=type}},MutationObserver:Observer,clearTimeout:cancel,setTimeout:schedule,setInterval:(cb,ms)=>schedule(cb,ms,true),getComputedStyle:()=>({backgroundColor:'white',visibility:'visible',opacity:'1',pointerEvents:'auto'})};
  ctx=vm.createContext(sandbox);
  for(const n of order)vm.runInContext(src[n],ctx,{filename:n});
  emit('DOMContentLoaded',document,'document');
  const advance=(ms)=>{const end=time+ms;for(;;){tasks.sort((a,b)=>a.when-b.when);if(!tasks.length||tasks[0].when>end)break;const t=tasks.shift();time=t.when;timerCalls++;t.cb();if(t.repeat){t.when+=t.delay;tasks.push(t)}}time=end;};
  return {document,window,navigations,root,short,ctx,advance,emit,location,preview,container,notify,movie,skip,
    feedDoc,timerCalls:()=>timerCalls,clicks:()=>skipClicks,previewAd:s=>{previewAd=s},video:()=>main,newVideo:()=>{main=new Video();emit('loadstart',main,'document');return main},ad:s=>{ad=s;notify(movie,'class')},hide:s=>{hidden=s;emit('visibilitychange',document);emit('webkitvisibilitychange',document)},nativeHidden:()=>Doc.prototype.__lookupGetter__('hidden').call(document)};
}
let passed=0;
async function test(label,fn){await fn();console.log('PASS '+label);passed++}
(async()=>{
for(const order of [files,[...files].reverse()]) {
 const prefix=order[0]==='floating-video'?'floating-first':'background-after-other-scripts';
 await test(prefix+' shared visibility, music PiP, lock resume and next-song audio',()=>{
   const h=setup(order),v=h.video();
   assert.equal(h.document.hidden,false);
   h.advance(250);assert.equal(h.root.hasAttribute('data-can-float'),true);
   v.play();h.hide(true);assert.equal(h.nativeHidden(),true);assert.equal(h.document.hidden,false);
   v.pause();h.advance(300);assert.equal(v.paused,false);assert.equal(v.playCalls,2);
   v.ended=true;v.pause();h.emit('ended',v);
   v.ended=false;v.currentSrc='mock:two';h.emit('loadstart',v);v.muted=true;v.volume=0;h.emit('loadedmetadata',v);v.play();
   assert.equal(v.muted,false);assert.equal(v.volume,1);
   h.hide(false);assert.equal(h.document.hidden,false);
 });
}
await test('reverse visibility installation (background before floating)',()=>{
 const h=setup(['background-audio','floating-video']);h.video().play();h.hide(true);assert.equal(h.nativeHidden(),true);assert.equal(h.document.hidden,false);h.video().pause();h.advance(300);assert.equal(h.video().paused,false);
});
await test('background only: later lock pause gets a bounded retry',()=>{
 const h=setup(['background-audio']),v=h.video();v.play();h.hide(true);h.advance(600);v.pause();h.advance(100);assert.equal(v.playCalls,2);v.pause();h.advance(1000);assert.equal(v.playCalls,2);assert.equal(v.paused,true);
});
await test('floating only: no background masking unless PiP',()=>{
 const h=setup(['floating-video']),v=h.video();v.play();h.hide(true);assert.equal(h.document.hidden,true);v.webkitPresentationMode='picture-in-picture';assert.equal(h.document.hidden,false);h.hide(false);
});
await test('ad mute is not undone by background audio and restores original mute',()=>{
 const h=setup(),v=h.video();v.play();h.hide(true);v.ended=true;h.emit('ended',v);v.ended=false;h.emit('loadstart',v);h.ad(true);h.advance(200);assert.equal(v.muted,true);assert.equal(v.hasAttribute('data-yt-suite-ad-muted'),true);h.emit('playing',v);h.emit('volumechange',v);assert.equal(v.muted,true);h.ad(false);h.advance(200);assert.equal(v.muted,false);assert.equal(v.hasAttribute('data-yt-suite-ad-muted'),false);
});
await test('ad element replacement does not strand an old muted element',()=>{
 const h=setup(),v=h.video();h.ad(true);h.advance(200);assert.equal(v.muted,true);const n=h.newVideo();h.advance(200);assert.equal(v.muted,false);assert.equal(n.muted,true);h.ad(false);h.advance(200);assert.equal(n.muted,false);
});
await test('mini close uses explicit intent and cancels lock retry',()=>{
 const h=setup(),v=h.video();v.play();h.hide(true);
 const cover=h.document.getElementById('mini-cover');cover.children[1].click();h.advance(1200);assert.equal(v.paused,true);assert.equal(v.playCalls,1);assert.equal(h.root.getAttribute('data-mini'),'closed');assert.equal(h.document.hidden,true);
});
await test('mini pause button cancels lock retry',()=>{
 const h=setup(),v=h.video();v.play();h.hide(true);
 const cover=h.document.getElementById('mini-cover');cover.children[0].click();h.advance(1200);assert.equal(v.paused,true);assert.equal(v.playCalls,1);
});
await test('user-muted content remains muted during next song',()=>{
 const h=setup(),v=h.video();v.muted=true;v.play();h.hide(true);v.ended=true;h.emit('ended',v);v.ended=false;h.emit('loadstart',v);v.muted=false;h.emit('loadedmetadata',v);assert.equal(v.muted,true);
});
await test('new video element receives desired sound only during transition',()=>{
 const h=setup(),v=h.video();v.play();h.hide(true);v.ended=true;h.emit('ended',v);const n=h.newVideo();n.muted=true;n.volume=0;h.emit('loadstart',n);n.play();assert.equal(n.muted,false);assert.equal(n.volume,1);
});
await test('foreground mute remains user-controlled',()=>{
 const h=setup(),v=h.video();v.play();v.muted=true;h.emit('volumechange',v);assert.equal(v.muted,true);v.pause();h.hide(true);h.advance(1000);assert.equal(v.paused,true);assert.equal(v.playCalls,1);
});
await test('no shorts styling and ad parser remain functional',()=>{
 const h=setup();assert.ok(h.document.getElementById('no-shorts-style'));assert.ok(h.document.getElementById('my-ad-block-style'));assert.ok(h.short.hasAttribute('data-no-shorts-hidden'));assert.equal(vm.runInContext('JSON.parse(\'{"adSlots":[1],"videoDetails":{}}\').adSlots',h.ctx),undefined);assert.equal(vm.runInContext('JSON.parse(\'{"videoDetails":{"x":1}}\').videoDetails.x',h.ctx),1);
});
await test('tracker fetch blocked, player request passed through',async()=>{
 const h=setup();assert.deepEqual(await (await h.window.fetch('https://m.youtube.com/youtubei/v1/log_event')).json(),{});assert.deepEqual(await (await h.window.fetch('https://m.youtube.com/youtubei/v1/player')).json(),{original:true});
});
await test('ad block alone preserves intentional mute and playback rate',()=>{
 const h=setup(['my-ad-block']),v=h.video();v.muted=true;v.playbackRate=1.5;h.ad(true);h.advance(200);v.playbackRate=2;h.ad(false);h.advance(200);assert.equal(v.muted,true);assert.equal(v.playbackRate,2);
});
await test('background only does not resume already-paused content',()=>{
 const h=setup(['background-audio']),v=h.video();h.hide(true);h.advance(2000);assert.equal(v.playCalls,0);assert.equal(h.document.hidden,true);
});
await test('foreground return cancels pending lock retry',()=>{
 const h=setup(),v=h.video();v.play();h.hide(true);v.pause();h.hide(false);h.advance(1000);assert.equal(v.playCalls,1);
});
await test('native homepage preview retains sound and mute control despite stale ad flag',()=>{
 const h=setup(),v=h.preview;h.location.pathname='/';h.previewAd(true);
 v.play();h.advance(1000);assert.equal(v.paused,false);assert.equal(v.muted,false);assert.equal(v.currentTime,1);
 v.muted=true;h.advance(500);assert.equal(v.muted,true);
 v.muted=false;h.advance(500);assert.equal(v.muted,false);assert.equal(v.currentTime,1);
});
await test('watch ads still skip while a feed preview is also present; navigation restores mute',()=>{
 const h=setup(),v=h.video(),p=h.preview;
 h.skip.visible=true;h.ad(true);h.previewAd(true);h.advance(200);
 assert.equal(v.muted,true);assert.equal(h.clicks(),1);assert.equal(v.currentTime,1);assert.equal(p.muted,false);assert.equal(p.currentTime,1);
 h.location.pathname='/';h.emit('popstate',h.window);h.advance(200);assert.equal(v.muted,false);assert.equal(v.hasAttribute('data-yt-suite-ad-muted'),false);
});
await test('closing mini player releases temporary preview mute and restores native controls',()=>{
 const h=setup(),v=h.video(),p=h.preview;v.play();
 h.emit('touchstart',h.container,'document',{touches:[{clientX:10,clientY:20}]});
 h.emit('touchmove',h.container,'document',{touches:[{clientX:10,clientY:150}]});
 h.emit('touchend',h.container,'document');
 assert.equal(h.root.getAttribute('data-mini'),'on');
 p.play();h.advance(250);assert.equal(p.muted,true);
 h.document.getElementById('mini-cover').children[1].click();
 assert.equal(v.paused,true);assert.equal(p.muted,false);
 p.muted=true;h.advance(1000);assert.equal(p.muted,true);
 p.muted=false;h.advance(1000);assert.equal(p.muted,false);assert.equal(p.paused,false);
});
await test('closing mini player does not unmute a previously muted preview',()=>{
 const h=setup(),p=h.preview;p.muted=true;
 h.emit('touchstart',h.container,'document',{touches:[{clientX:10,clientY:20}]});
 h.emit('touchmove',h.container,'document',{touches:[{clientX:10,clientY:150}]});
 h.emit('touchend',h.container,'document');h.advance(250);
 h.document.getElementById('mini-cover').children[1].click();h.advance(500);
 assert.equal(p.muted,true);
});
await test('one-hour program and short clip keep their playheads through an unskippable ad',()=>{
 for(const duration of [3600,15,Infinity]){
   const h=setup(),v=h.video();v.duration=duration;v.currentTime=duration===15?4:117;
   const before=v.currentTime;v.play();h.ad(true);h.advance(3000);
   assert.equal(v.currentTime,before);assert.equal(v.muted,true);assert.equal(h.clicks(),0);
   h.ad(false);assert.equal(v.muted,false);assert.equal(v.currentTime,before);
 }
});
await test('Skip waits for visible enabled control, throttles taps and stops when the ad ends',()=>{
 const h=setup(['my-ad-block']);h.ad(true);h.advance(600);assert.equal(h.clicks(),0);
 h.skip.disabled=true;h.skip.visible=true;h.advance(600);assert.equal(h.clicks(),0);
 h.skip.disabled=false;h.advance(300);assert.equal(h.clicks(),1);
 h.advance(900);assert.equal(h.clicks(),1);h.ad(false);h.advance(3000);assert.equal(h.clicks(),1);
 h.ad(true);assert.equal(h.clicks(),2);
});
await test('detaching an ad player releases mute and stops retries',()=>{
 const h=setup();h.ad(true);assert.equal(h.video().muted,true);
 h.movie.isConnected=false;h.notify(h.root);assert.equal(h.video().muted,false);
 h.advance(500);const count=h.timerCalls();h.advance(10000);assert.equal(h.timerCalls(),count);
});
await test('nested player JSON loses ad metadata and keeps the program and unrelated data',()=>{
 const h=setup();
 const data=vm.runInContext(`JSON.parse('{"response":{"playerResponse":{"adSlots":[1],"videoDetails":{"title":"example"}}},"settings":{"adSlots":[1]}}')`,h.ctx);
 assert.equal(data.response.playerResponse.adSlots,undefined);
 assert.equal(data.response.playerResponse.videoDetails.title,'example');
 assert.equal(data.settings.adSlots.length,1);
});
await test('idle homepage runs no scheduled callbacks for one simulated minute',()=>{
 const h=setup(files,'https://m.youtube.com/');h.advance(60000);assert.equal(h.timerCalls(),0);
});
await test('expanding the mini player stops the mini feed timer',()=>{
 const h=setup();h.emit('touchstart',h.container,'document',{touches:[{clientX:0,clientY:0}]});
 h.emit('touchmove',h.container,'document',{touches:[{clientX:0,clientY:100}]});
 h.emit('touchend',h.container,'document');h.advance(500);
 assert.equal(h.root.getAttribute('data-mini'),'on');
 h.document.getElementById('mini-cover').click();h.advance(500);
 const count=h.timerCalls();h.advance(60000);assert.equal(h.timerCalls(),count);
});
await test('late DOM rows and reused rows update without a polling loop',()=>{
 const h=setup(['my-ad-block'],'https://m.youtube.com/');
 const row=h.document.createElement('ytm-rich-section-renderer');
 row.isConnected=true;row.textContent='YouTube Playables';row.matches=s=>s.includes(row.tag);
 h.notify(h.root,null,[row]);h.advance(100);assert.ok(row.hasAttribute('data-my-hidden-row'));
 row.textContent='Recommended';row.closest=s=>row.matches(s)?row:null;
 h.notify(row);h.advance(100);assert.ok(!row.hasAttribute('data-my-hidden-row'));
 h.location.pathname='/@example/posts';h.emit('yt-navigate-finish',h.document,'document');
 assert.ok(h.root.hasAttribute('data-my-posts-page'));
});
await test('Shorts redirect survives in-page navigation and reused labels stay visible',()=>{
 const h=setup(['no-shorts'],'https://m.youtube.com/');let target;
 h.location.replace=s=>{target=s};
 h.short.textContent='Videos';h.short.closest=s=>s.includes('ytm-pivot')?h.short:null;
 h.notify(h.short);assert.ok(!h.short.hasAttribute('data-no-shorts-hidden'));
 h.location.pathname='/shorts/test123';h.notify(h.root);
 assert.equal(target,'https://m.youtube.com/watch?v=test123');
 target=null;h.location.pathname='/shorts/another';h.emit('yt-navigate-finish',h.document,'document');
 assert.equal(target,'https://m.youtube.com/watch?v=another');
});
await test('floating eligibility follows replacement video and PiP restrictions',()=>{
 const h=setup(['floating-video']);const v=h.newVideo();v.disablePictureInPicture=true;
 h.emit('loadedmetadata',v);assert.equal(v.disablePictureInPicture,false);
 v.disablePictureInPicture=true;h.notify(v,'disablepictureinpicture');assert.equal(v.disablePictureInPicture,false);
 h.location.pathname='/';h.emit('popstate',h.window);assert.equal(h.root.hasAttribute('data-can-float'),false);
});
await test('a separate playing ad is muted without touching the paused program',()=>{
 const h=setup(),v=h.video(),adVideo=h.preview;
 adVideo.play();h.movie.querySelectorAll=s=>s.includes('.video-ads video')?[adVideo]:[];
 h.ad(true);h.advance(500);
 assert.equal(v.muted,false);assert.equal(adVideo.muted,true);assert.equal(adVideo.currentTime,1);
 h.ad(false);assert.equal(adVideo.muted,false);assert.equal(v.currentTime,1);
});
await test('mini feed respects the independent No Shorts switch',()=>{
 for(const enabled of [false,true]){
   const h=setup(enabled?['mini-player','no-shorts']:['mini-player']);
   let click,prevented=false;
   h.feedDoc.addEventListener=(name,fn)=>{if(name==='click')click=fn};
   h.emit('touchstart',h.container,'document',{touches:[{clientX:0,clientY:0}]});
   h.emit('touchmove',h.container,'document',{touches:[{clientX:0,clientY:100}]});
   h.emit('touchend',h.container,'document');h.advance(250);
   click({target:{closest:()=>({href:'https://m.youtube.com/shorts/example'})},
     preventDefault(){prevented=true},stopImmediatePropagation(){}});
   assert.equal(prevented,enabled);
   if(enabled)assert.equal(h.document.body.children.at(-1).href,'/watch?v=example');
 }
});
function swipeDown(h,el) {
 h.emit('touchstart',el,'document',{touches:[{clientX:5,clientY:5}]});
 h.emit('touchmove',el,'document',{touches:[{clientX:5,clientY:145}]});
 h.emit('touchend',el,'document');
}
function minimize(h) {
 h.video().play();
 swipeDown(h,h.container);
 assert.equal(h.location.pathname,'/watch');
 assert.equal(h.root.getAttribute('data-mini'),'on');
 return h.document.getElementById('mini-feed');
}
for(const action of ['X','swipe']) {
 await test(action+' close preserves Home feed and leaves a reloadable Home URL',()=>{
   const h=setup(files,'https://m.youtube.com/watch?v=previous&list=queue&t=20#start');
   const frame=minimize(h);
   frame.contentWindow.scrollY=470;
   h.advance(500);
   const cover=h.document.getElementById('mini-cover');
   if(action==='X')cover.children[1].click();else swipeDown(h,cover);
   assert.equal(h.location.href,'https://m.youtube.com/');
   assert.equal(h.video().paused,true);
   h.advance(3100);
   assert.equal(h.root.getAttribute('data-mini'),'closed');
   assert.equal(frame.contentWindow.scrollY,470);
   assert.equal(frame.isConnected,true);
   assert.deepEqual(h.navigations,[{method:'replaceState',href:'https://m.youtube.com/'}]);
   const refreshed=setup(files,h.location.href);
   assert.equal(refreshed.document.querySelector('#player-container-id'),null);
   assert.equal(refreshed.video().playCalls,0);
 });
}
await test('closing on a search feed keeps the visible destination and a new video opens normally',()=>{
 const h=setup(['mini-player']);let click;
 h.feedDoc.addEventListener=(name,fn)=>{if(name==='click')click=fn};
 const frame=minimize(h);
 frame.contentWindow.location.href='https://m.youtube.com/results?search_query=bikes';
 h.advance(250);
 h.document.getElementById('mini-cover').children[1].click();
 assert.equal(h.location.href,frame.contentWindow.location.href);
 h.advance(1500);
 click({target:{closest:()=>({href:'https://m.youtube.com/watch?v=next'})},preventDefault(){},stopImmediatePropagation(){}});
 assert.equal(h.location.href,'https://m.youtube.com/watch?v=next');
 assert.equal(h.video().playCalls,1);
});
await test('immediate close during frame load falls back to Home, even if history is unavailable',()=>{
 const h=setup(['mini-player']);const frame=minimize(h);
 frame.contentWindow.location.href='about:blank';
 h.window.history.replaceState=()=>{throw new Error('unavailable')};
 h.document.getElementById('mini-cover').children[1].click();
 assert.deepEqual(h.navigations,[{method:'replace',href:'https://m.youtube.com/'}]);
});
await test('expand and pause retain the watch URL while closing with an inaccessible feed uses Home',()=>{
 const h=setup(['mini-player']),frame=minimize(h),cover=h.document.getElementById('mini-cover');
 cover.children[0].click();cover.click();
 assert.equal(h.location.href,'https://m.youtube.com/watch?v=test');
 assert.equal(h.navigations.length,0);
 minimize(h);
 Object.defineProperty(frame.contentWindow,'location',{get(){throw new Error('cross origin')}});
 cover.children[1].click();
 assert.equal(h.location.href,'https://m.youtube.com/');
});
function homeClick(h,href,options={}) {
 const link=h.document.createElement('a');
 link.href=href;
 link.closest=selector=>selector==='a[href]'?link:null;
 return h.emit('click',link,'window',options);
}
await test('Home selection opens a watch layer, keeping the original feed document',()=>{
 const h=setup(files,'https://m.youtube.com/');
 h.window.scrollY=580;
 const event=homeClick(h,'/watch?v=selected');
 assert.equal(event.stopped,true);
 const frame=h.document.getElementById('mini-watch');
 assert.equal(frame.src,'https://m.youtube.com/watch?v=selected');
 assert.equal(h.document.getElementById('mini-feed'),null);
 assert.equal(h.window.scrollY,580);
 assert.equal(h.root.getAttribute('data-mini-watch'),'full');
 h.location.href='https://m.youtube.com/';h.emit('popstate',h.window);
 assert.equal(h.root.hasAttribute('data-mini-watch'),false);
 assert.equal(h.window.scrollY,580);
 h.advance(16000);assert.equal(h.navigations.length,1);
});
await test('Home leaves modified clicks, other sites, search and Shorts alone',()=>{
 const h=setup(['mini-player'],'https://m.youtube.com/');
 for(const href of ['https://example.org/watch?v=bad','/results?search_query=abc','/shorts/abc','/watch']){
   assert.equal(homeClick(h,href).stopped,false);
 }
 assert.equal(homeClick(h,'/watch?v=abc',{metaKey:true}).stopped,false);
 assert.equal(homeClick(h,'/watch?v=abc',{button:1}).stopped,false);
 assert.equal(h.navigations.length,0);
});
await test('watch frame loading timeout falls back to the selected watch page',()=>{
 const h=setup(['mini-player'],'https://m.youtube.com/');
 homeClick(h,'/watch?v=chosen');h.advance(16000);
 assert.equal(h.root.hasAttribute('data-mini-watch'),false);
 assert.equal(h.navigations.at(-1).method,'assign');
 assert.equal(h.location.href,'https://m.youtube.com/watch?v=chosen');
});
await test('enabled companion scripts work inside the watch frame and ignore unrelated frames',async()=>{
 const companions=files.filter(name=>name!=='mini-player');
 for(const frame of ['mini-watch','mini-feed','other']){
   const h=setup(companions,'https://m.youtube.com/watch?v=test',frame);
   const expected=frame==='mini-watch';
   assert.equal(!!h.document.getElementById('my-ad-block-style'),expected);
   assert.equal(!!h.document.getElementById('no-shorts-style'),expected);
   assert.equal(!!h.document.getElementById('float-button'),expected);
   assert.equal(!!h.window.__ytUserscriptsVisibility_v2?.policies.has('background-audio'),expected);
   const result=await (await h.window.fetch('https://m.youtube.com/youtubei/v1/log_event')).json();
   assert.equal(!!result.original,!expected);
 }
});
function touchCard(h, kind) {
 const card=h.document.createElement('ytm-rich-item-renderer');
 card.isConnected=true;
 const title=h.document.createElement('span');
 const link=h.document.createElement('a');
 link.href='https://m.youtube.com/watch?v=selected';
 const another=h.document.createElement('a');
 another.href='https://m.youtube.com/watch?v=another';
 card.querySelectorAll=()=>kind==='ambiguous'?[link,another]:[link];
 title.closest=s=>s.includes('ytm-rich-item-renderer')?card:(kind==='button' && s.includes('button, input')?title:null);
 const t={identifier:1,clientX:20,clientY:100};
 h.emit('touchstart',title,'window',{touches:[t]});
 if(kind==='scroll')h.emit('touchmove',title,'window',{touches:[{...t,clientY:160}]});
 if(kind==='hold')h.advance(650);
 return h.emit('touchend',title,'window',{touches:[],changedTouches:[t]});
}
await test('title touch opens the watch layer before click without changing Home URL',()=>{
 const h=setup(files,'https://m.youtube.com/');
 assert.equal(touchCard(h,'title').stopped,true);
 assert.equal(h.location.href,'https://m.youtube.com/');
 assert.equal(h.document.getElementById('mini-watch').src,'https://m.youtube.com/watch?v=selected');
});
await test('scrolls, long presses, multiple video destinations and buttons stay native',()=>{
 for(const kind of ['scroll','hold','ambiguous','button']){
   const h=setup(files,'https://m.youtube.com/');
   assert.equal(touchCard(h,kind).stopped,false);
   assert.equal(h.document.getElementById('mini-watch'),null);
 }
});
await test('failed watch overlay saves only the visible video IDs and titles for the matching watch',()=>{
 const h=setup(['mini-player'],'https://m.youtube.com/');
 let saved;
 h.window.sessionStorage={setItem:(key,value)=>{saved=JSON.parse(value)}};
 const link=h.document.createElement('a');
 link.href='https://m.youtube.com/watch?v=selected&tracking=discard';
 link.textContent='Original title';
 link.getBoundingClientRect=()=>({width:300,height:210,top:-48});
 h.document.querySelectorAll=s=>s.includes('a[href')?[link]:[];
 homeClick(h,link.href);h.advance(15500);
 assert.equal(saved.forVideo,'selected');assert.equal(saved.top,-48);
 assert.deepEqual(saved.cards,[{id:'selected',title:'Original title'}]);
 assert.ok(!JSON.stringify(saved).includes('tracking'));
});
function shortsClick(h, href, fields = {}, attrs = {}) {
 const link = h.document.createElement('a');
 link.href = href;
 for (const [name, value] of Object.entries(attrs)) link.setAttribute(name, value);
 link.closest = s => s.includes('/shorts') ? link : null;
 return h.emit('click', link, 'document', {button:0, ...fields});
}
await test('Cmd, Ctrl, Shift, Alt and non-primary clicks retain browser navigation',()=>{
 const h=setup(['no-shorts'],'https://www.youtube.com/');
 for(const fields of [{metaKey:true},{ctrlKey:true},{shiftKey:true},{altKey:true},{button:1},{button:2}]){
   const event=shortsClick(h,'/shorts/example?t=20',fields);
   assert.equal(event.stopped,false,JSON.stringify(fields));
   assert.equal(event.defaultPrevented,false);
 }
 assert.deepEqual(h.navigations,[]);
});
await test('nested tab labels update every matching ancestor after reuse',()=>{
 const h=setup(['no-shorts']);
 const outer=h.short,inner=h.document.createElement('yt-tab-shape');
 outer.appendChild(inner);
 outer.closest=()=>outer;
 inner.closest=()=>inner;
 inner.parentElement=outer;
 inner.setAttribute('data-no-shorts-hidden','');
 for(const label of ['Videos','Shorts','Playlists']){
   outer.textContent=inner.textContent=label;
   h.notify(inner);
   for(const el of [inner,outer])assert.equal(el.hasAttribute('data-no-shorts-hidden'),label==='Shorts');
 }
});
await test('ordinary click keeps the timestamp and drops unrelated sharing parameters',()=>{
 const h=setup(['no-shorts'],'https://m.youtube.com/');
 const e=shortsClick(h,'/shorts/example?si=share&t=20&v=other');
 assert.equal(e.defaultPrevented,true);
 assert.deepEqual(h.navigations,[{method:'assign',href:'https://m.youtube.com/watch?v=example&t=20'}]);
});
await test('direct and in-page Shorts redirects keep offsets using history replacement',()=>{
 const h=setup(['no-shorts'],'https://www.youtube.com/shorts/sample?t=1m2s');
 assert.deepEqual(h.navigations,[{method:'replace',href:'https://www.youtube.com/watch?v=sample&t=1m2s'}]);
 for(const [suffix,expected] of [['#t=22s','&t=22s'],['?start=14','&t=14'],['?t=0','&t=0'],['','']]){
   h.location.href='https://www.youtube.com/shorts/sample'+suffix;
   h.emit('yt-navigate-finish',h.document,'document');
   assert.deepEqual(h.navigations.at(-1),{method:'replace',href:'https://www.youtube.com/watch?v=sample'+expected});
 }
});
await test('new-window targets, downloads and cancelled clicks stay native',()=>{
 const h=setup(['no-shorts']);
 for(const attrs of [{target:'_blank'},{target:'custom'},{download:''}]){
   const e=shortsClick(h,'/shorts/example',{},attrs);
   assert.equal(e.defaultPrevented,false);
   assert.equal(e.stopped,false);
 }
 assert.equal(shortsClick(h,'/shorts/example',{defaultPrevented:true}).stopped,false);
 assert.deepEqual(h.navigations,[]);
});
await test('ordinary video, playlist, channel and off-site links are left alone',()=>{
 const h=setup(['no-shorts']);
 for(const href of ['/watch?v=full&t=12','/playlist?list=abc','/@creator/shorts','/shortshelf',
                   '/results?search_query=/shorts/test','https://example.org/shorts/test']){
   const e=shortsClick(h,href);
   assert.equal(e.defaultPrevented,false);
   assert.equal(e.stopped,false);
 }
 assert.deepEqual(h.navigations,[]);
});
console.log(passed+' simulated checks passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});

