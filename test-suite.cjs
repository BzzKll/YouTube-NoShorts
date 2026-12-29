const vm = require('node:vm');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const files = ['floating-video','background-audio','mini-player','my-ad-block','no-shorts','no-trackers'];
const src = Object.fromEntries(files.map(n => [n, fs.readFileSync(path.join(__dirname,n+'.user.js'),'utf8')]));
function setup(order=files) {
  let time=10000, hidden=false, ad=false, main, ctx;
  const tasks=[], registry=new Map(), log=[];
  const listeners = new Map();
  function on(target, name, callback) {const k=target+':'+name; if(!listeners.has(k))listeners.set(k,[]);listeners.get(k).push(callback);}
  function emit(name, target, scope='window', fields={}) {
    const e={type:name,target,stopped:false,stopImmediatePropagation(){this.stopped=true},stopPropagation(){},preventDefault(){},...fields};
    for(const cb of listeners.get(scope+':'+name)||[]) {cb(e);if(e.stopped)break;}
    return e;
  }
  class Element {
    constructor(tag='div'){this.tag=tag;this.attrs=new Map;this.style={setProperty(){}};this.children=[];this.textContent='';this.isConnected=false;this.parentNode=null;this.id='';this.listeners={};}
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
  movie.querySelector=s=>s==='video'?main:null;
  main=new Video();
  const preview=new Video(), previewPlayer=new Element();
  previewPlayer.querySelector=s=>s==='video'?preview:null;
  const feedHead=new Element('head');
  const feedDoc={head:feedHead, addEventListener(){}, getElementById(){return null;}, importNode(node){return new Element(node.tag)}, querySelectorAll(s){return s==='video'?[preview]:[];}};
  let previewAd=false;
  class Doc {
    get hidden(){return hidden}
    get visibilityState(){return hidden?'hidden':'visible'}
    get webkitHidden(){return hidden}
    get webkitVisibilityState(){return hidden?'hidden':'visible'}
    querySelector(s){
      if(s==='.html5-video-player.ad-showing')return previewAd?previewPlayer:ad?movie:null;
      if(s==='#player-container-id .html5-video-player.ad-showing, #movie_player.html5-video-player.ad-showing')return ad?movie:null;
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
  const schedule=(cb,delay,repeat=false)=>{tasks.push({cb,when:time+delay,delay,repeat});};
  class DateMock extends Date {static now(){return time}}
  class XHR {open(){} send(){} dispatchEvent(){}}
  class Img {get src(){return this._src} set src(v){this._src=v}}
  const location=new URL('https://m.youtube.com/watch?v=test');
  location.assign=location.replace=()=>{};
  const window={document,location,addEventListener:(n,cb)=>on('window',n,cb),fetch:(url)=>Promise.resolve(new Response('{"original":true}')),scrollTo(){},scrollY:0};
  const sandbox={window,document,Document:Doc,location,console,Date:DateMock,URL,URLSearchParams,Response,XMLHttpRequest:XHR,HTMLImageElement:Img,navigator:{sendBeacon:()=>false},Event:class{constructor(type){this.type=type}},MutationObserver:class{observe(){}disconnect(){}},setTimeout:schedule,setInterval:(cb,ms)=>schedule(cb,ms,true),getComputedStyle:()=>({backgroundColor:'white'})};
  ctx=vm.createContext(sandbox);
  for(const n of order)vm.runInContext(src[n],ctx,{filename:n});
  emit('DOMContentLoaded',document,'document');
  const advance=(ms)=>{const end=time+ms;for(;;){tasks.sort((a,b)=>a.when-b.when);if(!tasks.length||tasks[0].when>end)break;const t=tasks.shift();time=t.when;t.cb();if(t.repeat){t.when+=t.delay;tasks.push(t)}}time=end;};
  return {document,window,root,short,ctx,advance,emit,location,preview,container,previewAd:s=>{previewAd=s},video:()=>main,newVideo:()=>{main=new Video();return main},ad:s=>{ad=s},hide:s=>{hidden=s;emit('visibilitychange',document);emit('webkitvisibilitychange',document)},nativeHidden:()=>Doc.prototype.__lookupGetter__('hidden').call(document)};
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
 h.ad(true);h.previewAd(true);h.advance(200);
 assert.equal(v.muted,true);assert.equal(v.currentTime,99.9);assert.equal(p.muted,false);assert.equal(p.currentTime,1);
 h.location.pathname='/';h.advance(200);assert.equal(v.muted,false);assert.equal(v.hasAttribute('data-yt-suite-ad-muted'),false);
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
console.log(passed+' simulated checks passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});

