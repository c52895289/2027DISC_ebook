
let IMG = document.getElementById('pageImage');
const HOTSPOTS = document.getElementById('hotspots');
const STAGE = document.getElementById('stage');
const LOADING = document.getElementById('loading');
const BGM = document.getElementById('bgm');
const CLICK = document.getElementById('clickSfx');
const BACK_CLICK = document.getElementById('backSfx');
const MUSIC = document.getElementById('musicControl');
let audioReady = false;
let musicOn = false;
let musicManuallyOff = false;

const HOME = '01';
const REPLACEMENT_ART = new Set(['04', '05', '20']);

function spot(label, x, y, w, h, to){
  return {label, x, y, w, h, to};
}

function page(number, alt, back, spots = []){
  const artwork = REPLACEMENT_ART.has(number) ? `${number}N` : number;
  return {img:`assets/${artwork}.webp`, alt, back, spots};
}

const PAGES = {
  '01': page('01', 'DISC 增員攻心術首頁選單', null, [
    spot('增員邀約話術', 2.4, 45.8, 47.1, 23.4, '02'),
    spot('四型線索辨識', 50.8, 45.8, 47.1, 23.4, '03/clues'),
    spot('四型地雷', 2.4, 70, 47.1, 23.4, '03/mines'),
    spot('卓越贏家班開班時間', 50.8, 70, 47.1, 23.4, '20')
  ]),
  '02': page('02', '請選擇邀約切入主題', HOME, [
    spot('DISC轉職族群篇', 2, 19.4, 96, 31.4, '03/career'),
    spot('DISC六大面向篇', 2, 52.2, 96, 31.1, '03/aspects')
  ]),
  '20': page('20', '卓越贏家班開班時間', HOME)
};

const DISC_TYPES = [
  {label:'D 型老虎', x:2.1, y:16.4},
  {label:'I 型孔雀', x:50.6, y:16.4},
  {label:'S 型無尾熊', x:2.1, y:51.7},
  {label:'C 型貓頭鷹', x:50.6, y:51.7}
];

const TOPICS = [
  {id:'career', from:'02', title:'DISC轉職族群篇', start:4},
  {id:'aspects', from:'02', title:'DISC六大面向篇', start:8},
  {id:'clues', from:HOME, title:'四型線索辨識', start:12},
  {id:'mines', from:HOME, title:'四型地雷', start:16}
];

for(const {id, from, title, start} of TOPICS){
  const menu = `03/${id}`;
  const choices = DISC_TYPES.map(({label, x, y}, index)=>{
    const number = String(start + index).padStart(2, '0');
    PAGES[number] = page(number, `${title}：${label}`, menu);
    return spot(label, x, y, 47.3, 34.4, number);
  });
  PAGES[menu] = page('03', `${title}：請選擇 DISC 類型`, from, choices);
}

// 2027DISC_TEST 停用正式分析與 IP 地區查詢。
let current = null;
let homeIntroSeen = false;
let navToken = 0;

function pct(v){return `${v}%`;}

function addSpot(spot){
  const b=document.createElement('button');
  b.type='button';
  b.className='hotspot';
  b.setAttribute('aria-label',spot.label);
  b.style.left=pct(spot.x);
  b.style.top=pct(spot.y);
  b.style.width=pct(spot.w);
  b.style.height=pct(spot.h);
  b.addEventListener('pointerenter', event=>{ if (event.pointerType === 'mouse') prefetchPage(spot.to); });
  b.addEventListener('focus', ()=>{ if (b.matches(':focus-visible')) prefetchPage(spot.to); });
  b.addEventListener('click',()=>go(spot.to));
  HOTSPOTS.appendChild(b);
}

function renderSpots(page){
  HOTSPOTS.innerHTML='';
  if(page.back){
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'hotspot back';
    back.setAttribute('aria-label', '返回上一層');
    const arrow = document.createElement('span');
    arrow.className = 'back-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '‹';
    back.append(arrow, 'BACK');
    back.addEventListener('click', ()=>go(page.back));
    HOTSPOTS.appendChild(back);
  }
  (page.spots||[]).forEach(s=>addSpot(s));
}

function setLoading(show){
  LOADING.classList.toggle('show',show);
}

// Retain a few decoded pages so returning to a menu can reuse the same image.
const pageImages = new Map();
const MAX_CACHED_IMAGES = 5;

function loadImage(src, priority = 'high'){
  let entry = pageImages.get(src);
  if (entry) {
    if (priority === 'high') entry.image.fetchPriority = 'high';
    pageImages.delete(src);
    pageImages.set(src, entry);
    return entry.ready;
  }

  const image = IMG.getAttribute('src') === src ? IMG : new Image();
  image.decoding = 'async';
  image.fetchPriority = priority;
  if (image !== IMG) image.src = src;

  entry = {image, ready: image.decode().then(()=>image)};
  pageImages.set(src, entry);
  entry.ready.catch(()=>{
    if (pageImages.get(src) === entry) pageImages.delete(src);
  });
  if (pageImages.size > MAX_CACHED_IMAGES) pageImages.delete(pageImages.keys().next().value);
  return entry.ready;
}

function prefetchPage(id){
  const connection = navigator.connection;
  if (connection?.saveData || /^(slow-)?2g$|^3g$/.test(connection?.effectiveType ?? '')) return;
  loadImage(PAGES[id].img, 'low').catch(()=>{});
}

function warmNextMenu(id){
  const next = id === HOME ? '02' : id === '02' ? '03/career' : null;
  if (!next) return;
  const warm = ()=>{ if (current === id) prefetchPage(next); };
  if ('requestIdleCallback' in window) requestIdleCallback(warm);
  else setTimeout(warm, 350);
}

const MUSIC_SRC = 'audio/bgm.mp3?v=43';

const CLICK_SFX = 'audio/click.wav?v=43';
const BACK_SFX = 'audio/back.wav?v=43';

// 導航音效預先解碼成 Web Audio Buffer，點擊時直接 start()，避免 HTMLAudio 第一次播放的微小延遲。
let sfxCtx = null;
let clickBuffer = null;
let backBuffer = null;
let sfxDecodePromise = null;

function showMusicControl(){
  MUSIC.hidden=false;
}

function getSfxContext(){
  if(sfxCtx) return sfxCtx;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if(!Ctx) return null;
  try{
    sfxCtx = new Ctx();
    return sfxCtx;
  }catch(e){
    return null;
  }
}

function preloadSfx(){
  const ctx = getSfxContext();
  if(!ctx || sfxDecodePromise) return;
  sfxDecodePromise = Promise.all([
    fetch(CLICK_SFX).then(r=>r.arrayBuffer()).then(b=>ctx.decodeAudioData(b)),
    fetch(BACK_SFX).then(r=>r.arrayBuffer()).then(b=>ctx.decodeAudioData(b))
  ]).then(([click, back])=>{
    clickBuffer = click;
    backBuffer = back;
  }).catch(()=>{});
}

function playBufferedSfx(buffer, fallback){
  if(!musicOn) return;
  const ctx = getSfxContext();
  if(ctx && buffer){
    try{
      if(ctx.state === 'suspended') ctx.resume().catch(()=>{});
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      gain.gain.value = 0.68;
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start(0);
      return;
    }catch(e){}
  }
  // 若瀏覽器尚未完成 Web Audio 解碼，保留原音效作為 fallback。
  if(fallback){
    try{
      fallback.currentTime = 0;
      fallback.volume = 0.68;
      const p = fallback.play();
      if(p && typeof p.catch === 'function') p.catch(()=>{});
    }catch(e){}
  }
}

function playClickSfx(){
  playBufferedSfx(clickBuffer, CLICK);
}

function playBackSfx(){
  playBufferedSfx(backBuffer, BACK_CLICK);
}

function scheduleSfxPreload(){
  const run = ()=>preloadSfx();
  if('requestIdleCallback' in window) requestIdleCallback(run,{timeout:2400});
  else setTimeout(run,1200);
}
scheduleSfxPreload();

async function ensureMusic(autoplay=true){
  showMusicControl();
  if(!BGM.src){
    BGM.volume = 0.18;
    BGM.preload = 'none';
    BGM.autoplay = true;
    BGM.src = MUSIC_SRC;
    BGM.load();
  }
  if(autoplay){
    try{
      await BGM.play();
      audioReady=true;
      musicOn=true;
      musicManuallyOff=false;
      MUSIC.classList.remove('off');
      MUSIC.setAttribute('aria-label','關閉背景音樂');
    }catch(e){
      // 瀏覽器若封鎖有聲自動播放，不把它誤判成「使用者關閉音樂」。
      audioReady = BGM.readyState >= 2;
      if(!musicManuallyOff){
        MUSIC.classList.remove('off');
        MUSIC.setAttribute('aria-label','播放背景音樂');
      }
    }
  }
}

MUSIC.addEventListener('click',async(e)=>{
  e.stopPropagation();
  showMusicControl();
  if(BGM.paused){
    await ensureMusic(true);
  }else{
    BGM.pause();
    musicOn=false;
    musicManuallyOff=true;
    MUSIC.classList.add('off');
    MUSIC.setAttribute('aria-label','開啟背景音樂');
  }
});

// Let the first page load before attempting background playback.
showMusicControl();

document.addEventListener('pointerdown',()=>{
  if(BGM.paused) ensureMusic(true);
},{once:true,passive:true});


async function go(id, push = true){
  const token = ++navToken;
  if(id === current){
    setLoading(false);
    return;
  }
  const page = PAGES[id];
  const firstRender = current === null;
  try{
    setLoading(true);
    const image = await loadImage(page.img);
    if (token !== navToken) return;
    if (image !== IMG) {
      image.id = IMG.id;
      image.className = IMG.className;
      image.draggable = false;
      IMG.replaceWith(image);
      IMG = image;
    }
    IMG.alt = page.alt;
    STAGE.dataset.route = id;
    STAGE.dataset.page = id.slice(0, 2);
    STAGE.classList.toggle('home-intro', id === HOME && !homeIntroSeen);
    if(id === HOME) homeIntroSeen = true;
    renderSpots(page);

    STAGE.classList.remove('page-enter');
    void STAGE.offsetWidth;
    STAGE.classList.add('page-enter');

    current = id;
    if (firstRender) {
      setTimeout(()=>{ if (!musicManuallyOff && BGM.paused) ensureMusic(true); }, 1000);
    }
    warmNextMenu(id);
    if(push) history.pushState({page:id}, '', `#${id}`);
  }catch(error){
    if(token === navToken) console.error(error);
  }finally{
    if(token === navToken) setLoading(false);
  }
}

function routeFromHash(){
  const id = location.hash.slice(1);
  // 舊版地雷深連結沿用選擇的 DISC 類型，開啟對應的新頁面。
  const legacyMine = id.match(/^(1[2-5])\/mines$/);
  if (legacyMine) return String(Number(legacyMine[1]) + 4);
  return Object.hasOwn(PAGES, id) ? id : HOME;
}

window.addEventListener('popstate', ()=>go(routeFromHash(), false));

document.addEventListener('keydown', e=>{
  if(e.key === 'Escape' && current && PAGES[current].back) go(PAGES[current].back);
});

go(routeFromHash(), false);

// 導航點擊音效：只播放極短像素音效，不停止、不降低背景音樂。
document.addEventListener('click', (ev)=>{
  const t = ev.target instanceof Element ? ev.target : null;
  if(!t) return;
  const hit = t.closest('#hotspots button');
  if(!hit) return;

  const label = (hit.getAttribute('aria-label') || hit.textContent || '').trim().toLowerCase();
  const isBack = label.includes('back') || label.includes('返回') || label.includes('上一頁') ||
                 hit.dataset.id === 'back' || hit.classList.contains('back') ||
                 hit.id === 'back' || hit.matches('[data-action="back"]');

  if(isBack) playBackSfx();
  else playClickSfx();
}, true);
