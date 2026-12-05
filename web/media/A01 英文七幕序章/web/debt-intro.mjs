const assetBase = new URL('./assets/debt-intro/', import.meta.url)
const filenames = {
  curb:'curb.webp', street:'street.webp', desk:'desk.webp',
  notice:'debt-notice.png', wallet:'wallet.png', back:'hero-back.png', hand:'hand.png',
  poster:'recruitment.png', form:'hire-form.png', seal:'hire-seal.png', badge:'badge.png',
  ribbon:'lanyard.png', stamp:'stamp-tool.png',
  entry:'home-entry.webp', table:'home-table.webp', floor:'home-floor.webp', collector:'home-collector.png',
  cup:'home-cup.webp', shards:'home-shards.webp', grab:'home-grab.webp', impactPose:'home-impact-pose.png', brace:'home-brace.webp'
}
export const chapters = [
  {id:'visit', asset:'home-visit', action:'At My Door', duration:2.50, lines:['The debt collector was back at my door.', '“RM 8,460. I want it today.”']},
  {id:'smash', asset:'home-smash', action:'One More Week', duration:2.40, lines:['I asked for one more week.', 'He picked up Mum’s blue cup and smashed it.']},
  {id:'fall', asset:'home-fall', action:'On the Tiles', duration:2.65, lines:['He hit me. When I opened my eyes,', 'my hand was on the tiles beside Mum’s broken cup.']},
  {id:'debt', asset:'01-debt', action:'Past Due', duration:1.35, lines:['I owed RM 8,460. All I had was a twenty-sen coin.']},
  {id:'advert', asset:'02-advert', action:'The Job Poster', duration:1.45, lines:['Debt collector. From RM 5,000 a month.', 'I stopped on the corner and read it twice.']},
  {id:'peel', asset:'03-peel', action:'Off the Wall', duration:1.60, lines:['I peeled the poster off the wall.', '“Apply upstairs,” it said along the bottom.']},
  {id:'hired', asset:'04-hired', action:'Badge 018', duration:2.05, lines:['The clerk stamped my form and handed me badge 018.', 'Now I’d be the one knocking on doors.']}
].map(chapter=>({...chapter,text:chapter.lines.join(' ')}))
const clamp = n=>Math.min(1,Math.max(0,n))
function ease(t,start,end) {
  const p=clamp((t-start)/(end-start))
  return p*p*(3-2*p)
}
function pulse(t,a,b,c){return ease(t,a,b)*(1-ease(t,b,c))}
const radians = a=>a*Math.PI/180
async function loadArt(base) {
  const pairs=await Promise.all(Object.entries(filenames).map(async ([name,file])=>{
    const im=new Image()
    im.src=new URL(file,base).href
    try { await im.decode() } catch { throw new Error('Could not load the prologue artwork: '+file) }
    return [name,im]
  }))
  return Object.fromEntries(pairs)
}

// Logical drawing units are 1280 x 720. The public canvas and stills are 1920 x 1080.
export async function createDebtIntroScene(canvas,{assets=assetBase}={}) {
  const art=await loadArt(new URL(assets,document.baseURI))
  canvas.width=1920
  canvas.height=1080
  const ctx=canvas.getContext('2d')
  const W=1280,H=720
  function pose(x,y,angle,scale,fn) {
    ctx.save()
    ctx.translate(x,y); ctx.rotate(radians(angle)); ctx.scale(scale,scale)
    fn()
    ctx.restore()
  }
  function sprite(im,x,y,scale=1){
    ctx.drawImage(im,x,y,im.width*.5*scale,im.height*.5*scale)
  }
  function background(im){ctx.drawImage(im,0,0,W,H)}
  function shadow(blur,x,y,draw,opacity=.23) {
    ctx.save()
    ctx.shadowColor='rgba(48,35,28,'+opacity+')'
    ctx.shadowBlur=blur*1.5;ctx.shadowOffsetX=x*1.5;ctx.shadowOffsetY=y*1.5
    draw();ctx.restore()
  }
  // The same sleeve and thumb mark the first-person character in all close shots.
  function grip(x,y,flip=1,size=1,angle=0){
    pose(x,y,angle,size,()=>{
      ctx.scale(flip,1)
      sprite(art.hand,-299,-80)
    })
  }
  const ad={x:866,y:306,s:.89,a:-3,w:332,h:434}
  function wallRemnants(){
    ctx.save()
    ctx.fillStyle='rgba(227,207,151,.78)'
    ctx.strokeStyle='rgba(133,111,72,.42)';ctx.lineWidth=1.3
    for(const [x,y,rot] of [[-128,-204,-.1],[122,-209,.15]]){
      ctx.save();ctx.translate(x,y);ctx.rotate(rot)
      ctx.beginPath();ctx.moveTo(-20,-7);ctx.lineTo(24,-8);ctx.lineTo(22,6)
      ctx.lineTo(13,4);ctx.lineTo(5,8);ctx.lineTo(-8,5);ctx.lineTo(-18,9);ctx.closePath();ctx.fill();ctx.stroke()
      ctx.restore()
    }
    ctx.restore()
  }
  function debt(t,on) {
    if(on('background')) background(art.curb)
    const lift=ease(t,0,1.18), search=pulse(t,.13,.58,1.25)
    pose(540,320+55*(1-lift),-9-4*(1-lift),1.04,()=>{
      if(on('props'))shadow(10,6,11,()=>sprite(art.notice,-183,-214))
      if(on('hero'))grip(-165,61,1,1.50,-6)
    })
    pose(918,466+34*(1-lift)-8*search,11-6*search,.97,()=>{
      if(on('props'))shadow(7,3,8,()=>sprite(art.wallet,-149,-111))
      if(on('hero'))grip(128,46,-1,1.16,16)
    })
  }
  function discover(t,on){
    const move=ease(t,.02,1.42)
    pose(-22*move,-6*move,0,1+.044*move,()=>{
      if(on('background'))background(art.street)
      pose(ad.x,ad.y,ad.a,ad.s,()=>{
        if(on('props')){
          wallRemnants()
          shadow(2,1.6,2.2,()=>sprite(art.poster,-ad.w/2,-ad.h/2))
        }
      })
      if(on('hero'))pose(91-14*move,215+5*move,-6+2*move,1.23,()=>sprite(art.back,0,0))
    })
  }
  function paperOffset(y,bend){return bend*Math.pow(clamp(y/ad.h),1.65)}
  function curvedPaper(bend){
    const im=art.poster,w=ad.w,h=ad.h
    if(Math.abs(bend)<.06){sprite(im,0,0);return}
    // Shear a continuous sequence of rows so the type follows the curling sheet.
    for(let y=0;y<h;y+=5){
      const strip=Math.min(5,h-y),x0=paperOffset(y,bend),x1=paperOffset(y+strip,bend)
      ctx.save();ctx.transform(1,0,(x1-x0)/strip,1,x0,0)
      ctx.drawImage(im,0,y*2,w*2,strip*2,0,0,w,strip+.34)
      ctx.restore();ctx.translate(0,strip)
    }
    ctx.translate(0,-h)
  }
  function peel(t,on){
    const reach=ease(t,.04,.50), bend=pulse(t,.45,.89,1.47)
    const free=ease(t,.76,1.44), follow=pulse(t,1.02,1.25,1.58)
    const zoom=1.26+.04*ease(t,0,1.45)
    // Lock the wall advertisement in the centre of this close shot.
    ctx.save();ctx.translate(775,286);ctx.scale(zoom,zoom);ctx.translate(-ad.x,-ad.y)
    if(on('background'))background(art.street)
    if(on('props'))pose(ad.x,ad.y,ad.a,ad.s,wallRemnants)
    const centreX=ad.x-116*free,centreY=ad.y+14*free+7*follow
    const angle=ad.a-11*free+2*bend-1.5*follow
    pose(centreX,centreY,angle,ad.s*(1+.10*free),()=>{
      ctx.translate(-ad.w/2,-ad.h/2)
      const flex=-30*bend
      if(on('props')){
        // Keep the shadow on the wall as the paper separates from it.
        ctx.save();ctx.fillStyle='rgba(69,48,32,'+(.13+.11*bend)+')'
        ctx.translate(2+7*bend+17*free,3+9*bend+14*free)
        ctx.beginPath();ctx.moveTo(4,6);ctx.lineTo(ad.w-6,4);ctx.lineTo(ad.w-6+flex,ad.h-6)
        ctx.lineTo(7+flex,ad.h-5);ctx.closePath();ctx.fill();ctx.restore()
        curvedPaper(flex)
        if(bend>.001){
          const fold=55*bend, end=ad.w-7+flex
          ctx.save();ctx.globalAlpha=bend
          ctx.fillStyle='#f9df9e';ctx.strokeStyle='#806744';ctx.lineWidth=1.8
          ctx.beginPath();ctx.moveTo(end,ad.h-8-fold)
          ctx.quadraticCurveTo(end-7,ad.h-14,end-fold,ad.h-7)
          ctx.quadraticCurveTo(end-fold*.73,ad.h-12-fold*.65,end,ad.h-8-fold)
          ctx.fill();ctx.stroke();ctx.restore()
        }
      }
      if(on('hero')){
        const gripY=ad.h-41
        grip(ad.w-11+paperOffset(gripY,flex)+225*(1-reach),gripY+168*(1-reach),-1,1.10,4-10*bend)
      }
    })
    ctx.restore()
  }
  function hired(t,on){
    if(on('background'))background(art.desk)
    const touch=ease(t,.42,.51),lift=ease(t,.58,.92),settle=ease(t,.67,1.63)
    pose(526,363,-9,.99,()=>{
      if(on('props')){
        shadow(6,3,5,()=>sprite(art.form,-190,-210))
        if(touch>.1){
          ctx.save();ctx.globalAlpha=touch
          pose(78,133,-5,1,()=>sprite(art.seal,-71,-32))
          ctx.restore()
        }
        const press=pulse(t,.03,.48,.99)
        if(press>0){
          ctx.save();ctx.globalAlpha=Math.min(1,press*3)
          pose(84+104*(1-press)+88*lift,135-210*(1-press)-75*lift,-12+18*(1-press),.87+.22*(1-press),()=>shadow(5,4,5,()=>sprite(art.stamp,-70,-126)))
          ctx.restore()
        }
      }
    })
    const release=ease(t,1.48,2.03),swing=pulse(t,.93,1.24,1.63)
    pose(862+185*(1-settle),410+380*(1-settle),8+9*(1-settle)-3*swing,1.02,()=>{
      if(on('props')){
        pose(1,-145,16-14*swing,1,()=>shadow(4,3,5,()=>sprite(art.ribbon,-85,-325)))
        shadow(5,2,5,()=>sprite(art.badge,-146,-170))
      }
      if(on('hero') && release<1) grip(130+340*release,73+205*release,-1,1.16,19)
    })
  }
  function visitor(x,feet,h,lean=0,figure=art.collector){
    pose(x,feet,lean,1,()=>{
      const w=h*figure.width/figure.height
      ctx.drawImage(figure,-w/2,-h,w,h)
    })
  }
  function contactShadow(x,y,rx,ry,alpha){
    ctx.save();ctx.translate(x,y);ctx.scale(rx,ry)
    const g=ctx.createRadialGradient(0,0,0,0,0,1)
    g.addColorStop(0,'rgba(51,36,24,'+alpha+')');g.addColorStop(1,'rgba(51,36,24,0)')
    ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore()
  }
  function visit(t,on){
    const step=ease(t,.38,1.36),insist=pulse(t,1.52,1.76,2.12)
    const rap=pulse(t,.11,.14,.24)+pulse(t,.31,.34,.44)
    if(on('background')){
      pose(-3-rap,-2,0,1.006,()=>background(art.entry))
    }
    if(on('collector')){
      const x=673-30*step,feet=585+39*step
      contactShadow(x,feet,126+14*step,18,.47)
      visitor(x,feet,439+113*step+7*insist,-1.4*(1-step)-.8*insist)
    }
    const paper=ease(t,.84,1.65)
    const tremble=pulse(t,1.26,1.60,2.42)*Math.sin(t*26)
    pose(235+21*paper+2.7*tremble,557-78*paper,-19+5*paper+.9*tremble,.58+.09*paper,()=>{
      if(on('props'))shadow(6,2,4,()=>sprite(art.notice,-183,-214))
      if(on('hero'))grip(-160,55,1,1.85,-7)
    })
  }
  const debris=[
    [-119,-38,-61,50], [68,-47,20,74], [-164,4,53,58], [-6,23,13,79],
    [74,32,-16,32], [128,-9,62,69], [155,16,-93,88], [-48,-55,29,44]
  ]
  function pieces(elapsed,x,y,size=1){
    if(elapsed<0)return
    debris.forEach(([dx,dy,angle,loft],i)=>{
      const p=clamp(elapsed/(.33+i*.033)),q=1-(1-p)**2
      const skid=ease(elapsed,.27,.83), bounce=Math.sin(p*Math.PI)
      const px=x+size*dx*(.72*q+.28*skid),py=y+size*dy*q
      contactShadow(px,py+8*size,(19+i%3*6)*size,5*size,.26)
      pose(px,py-size*loft*bounce,angle*q+(i%2?24:-24)*bounce,size,()=>{
        ctx.scale(1,.88-.19*q)
        ctx.drawImage(art.shards,(i%4)*224,Math.floor(i/4)*204,224,204,-56,-51,112,102)
      })
    })
  }
  function smash(t,on){
    const hit=1.43,raise=ease(t,.55,1.03),reach=ease(t,.14,.53)
    const fall=clamp((t-1.04)/(hit-1.04)), release=clamp((t-1.08)/.38)
    const x=385+161*raise+394*fall,y=303-138*raise+326*fall*fall
    const angle=-16*raise+108*fall
    const shake=pulse(t,hit,hit+.031,hit+.16)
    ctx.save();ctx.translate(-2+2*shake,-3+3*shake);ctx.scale(1.005,1.005)
    if(on('background'))background(art.table)
    if(on('props')){
      if(t<hit){
        contactShadow(x,372+135*fall,81-26*raise,11,.37-.12*raise)
        pose(x,y,angle,1.02,()=>sprite(art.cup,-78,-76))
      }else{
        pieces(t-hit,940,501,1.04)
      }
    }
    if(on('collector')&&release<1){
      // The fingers follow the handle up to release; the cup then falls independently.
      const beforeRelease=Math.min(fall,.10),rot=radians(-16*raise+108*beforeRelease)
      const handleX=385+161*raise+394*beforeRelease+69*Math.cos(rot)+14*Math.sin(rot)
      const handleY=303-138*raise+326*beforeRelease**2+69*Math.sin(rot)-14*Math.cos(rot)
      pose(handleX+955*(1-reach)+730*release,handleY-127*(1-reach)-150*release,
          -9-5*raise+9*release,1.06,()=>sprite(art.grab,-24,-94))
    }
    ctx.restore()
  }
  function fallDown(t,on){
    const contact=.70,cut=.94
    if(t<cut){
      const jolt=ease(t,contact,cut), approach=ease(t,.1,.58)
      ctx.save();ctx.translate(640,360);ctx.rotate(radians(-9*jolt))
      ctx.scale(1.08+.22*jolt,1.08+.22*jolt);ctx.translate(-640,-360-61*jolt)
      if(on('background'))background(art.entry)
      if(on('collector')){
        const lunge=ease(t,.37,contact), recoil=ease(t,.75,cut)
        // Scale the connected attack pose around the fist, from a short lean to contact.
        const h=668+81*approach+384*lunge-41*recoil
        visitor(654-23*approach-80*lunge,72+.89*h-54*lunge,h,-2-4*lunge,art.impactPose)
      }
      if(on('hero')){
        const shield=ease(t,.31,.72)
        pose(-150+198*shield,615-190*shield,-21-18*shield,1.72,()=>sprite(art.brace,0,0))
      }
      ctx.restore()
    }else{
      const settle=ease(t,cut,1.51),shift=ease(t,1.48,2.37)
      ctx.save();ctx.translate(640,360)
      ctx.rotate(radians(8*(1-settle)));ctx.scale(1.19-.17*settle,1.19-.17*settle)
      ctx.translate(-640,-360)
      if(on('background'))background(art.floor)
      if(on('collector')){
        const x=958+45*shift
        contactShadow(x-148,430,105,18,.52)
        contactShadow(x+119,431,99,18,.56)
        visitor(x,433,1000,-1.3+.9*shift)
      }
      if(on('props'))pieces(1.5,568+3*settle,465,1.14)
      if(on('hero')){
        const brace=ease(t,.98,1.45),tremor=Math.sin((t-1.45)*20)*Math.exp(-4*Math.max(0,t-1.45))*2.8
        contactShadow(287,527,164,29,.26*brace)
        pose(-47+46*brace,467-49*brace+tremor,10-2*brace,1.66,()=>{
          ctx.scale(1,.63+.065*(1-brace));sprite(art.brace,0,0)
        })
      }
      ctx.restore()
    }
    if(on('background')){
      // A single brief blink carries the first-person cut down to tile level.
      const blink=ease(t,.77,.92)*(1-ease(t,.96,1.25))
      const shade=pulse(t,contact,contact+.035,contact+.13)
      ctx.fillStyle='rgba(53,36,29,'+(blink*.82+shade*.27)+')';ctx.fillRect(0,0,W,H)
    }
  }
  const shots=[visit,smash,fallDown,debt,discover,peel,hired]
  function burnCaption(lines){
    ctx.save()
    const shade=ctx.createLinearGradient(0,lines.length===1?560:535,0,H)
    shade.addColorStop(0,'rgba(30,25,19,0)')
    shade.addColorStop(.52,'rgba(30,25,19,.36)')
    shade.addColorStop(1,'rgba(26,23,18,.80)')
    ctx.fillStyle=shade;ctx.fillRect(0,0,W,H)
    ctx.textAlign='center';ctx.textBaseline='alphabetic'
    ctx.font='bold 36px Georgia, "Times New Roman", serif'
    ctx.lineJoin='round';ctx.lineWidth=2.4;ctx.strokeStyle='rgba(37,29,22,.86)'
    ctx.fillStyle='#fff3d9'
    lines.forEach((line,i)=>{
      const y=676-46*(lines.length-1-i)
      ctx.shadowColor='rgba(22,18,15,.8)';ctx.shadowBlur=5;ctx.shadowOffsetY=2
      ctx.strokeText(line,W/2,y)
      ctx.shadowColor='transparent';ctx.fillText(line,W/2,y)
    })
    ctx.restore()
  }
  function draw(index,seconds=Infinity,{background=true,hero=true,props=true,collector=true}={}){
    if(!Number.isInteger(index)||index<0||index>=shots.length)throw RangeError('Scene index must be between 0 and '+(shots.length-1)+'.')
    const layers={background,hero,props,collector}
    ctx.setTransform(1.5,0,0,1.5,0,0)
    ctx.clearRect(0,0,W,H)
    const t=Math.min(chapters[index].duration,Math.max(0,seconds))
    ctx.save();shots[index](t,name=>layers[name]);ctx.restore()
    if(background)burnCaption(chapters[index].lines)
  }
  return {draw,chapters}
}

// Picture, lettering and synchronous stereo foley share a single media clock.
export async function mountDebtIntro(container,{
  onComplete,assets=assetBase,videoAssets,
  reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches
}={}){
  const artURL=new URL(assets,document.baseURI)
  const movieURL=new URL(videoAssets??'../video/',artURL)
  const button=document.createElement('button')
  button.type='button';button.className='debt-intro-stage';button.lang='en-MY'
  button.innerHTML='<video preload="auto" playsinline aria-hidden="true"></video><img class="debt-intro-still" alt="" hidden>'
  const movie=button.querySelector('video'), still=button.querySelector('img')
  movie.disablePictureInPicture=true
  container.append(button)
  let index=0,version=0,complete=false,disposed=false
  function state(mode){
    button.dataset.playback=mode
    still.hidden=!(reducedMotion||mode==='unavailable'||mode==='complete')
    const label=mode==='blocked'?'Play with sound':mode==='complete'?'On duty':index===chapters.length-1?'Start work':'Continue'
    button.setAttribute('aria-label',chapters[index].action+'. '+chapters[index].text+' '+label+'.')
  }
  function start(){
    const token=++version
    state('playing')
    movie.play().catch(err=>{
      if(token!==version||disposed||complete)return
      if(err.name==='NotAllowedError')state('blocked')
      else if(err.name!=='AbortError')state('unavailable')
    })
  }
  function loadChapter(){
    version++;movie.pause()
    const chapter=chapters[index]
    button.dataset.chapter=chapter.id
    still.src=new URL('stills/'+chapter.asset+'.png',artURL).href
    movie.poster=new URL(index===0?'stills/opening.jpg':'stills/'+chapter.asset+'-start.jpg',artURL).href
    movie.src=new URL('intro_'+chapter.asset.replace('-','_')+'.mp4',movieURL).href
    start()
  }
  function next(){
    if(disposed||complete)return false
    if(index+1<chapters.length){index++;loadChapter();return true}
    complete=true;version++;movie.pause();state('complete');button.disabled=true
    container.dispatchEvent(new CustomEvent('debtintrocomplete',{bubbles:true,detail:{chapter:chapters[index].id}}))
    onComplete?.()
    return true
  }
  function activate(){
    if(button.dataset.playback==='blocked')start()
    else next()
  }
  function restart(){
    if(disposed)return
    complete=false;button.disabled=false;index=0;loadChapter()
  }
  function onEnded(){if(!complete&&!disposed&&movie.ended)state('holding')}
  function onError(){if(!complete&&!disposed&&movie.error)state('unavailable')}
  function onKey(event){if(event.repeat && (event.key==='Enter'||event.key===' '))event.preventDefault()}
  movie.addEventListener('ended',onEnded);movie.addEventListener('error',onError)
  button.addEventListener('click',activate);button.addEventListener('keydown',onKey)
  loadChapter()
  return {next,restart,get index(){return index},get completed(){return complete},
    dispose(){
      disposed=true;version++;movie.pause()
      movie.removeEventListener('ended',onEnded);movie.removeEventListener('error',onError)
      button.removeEventListener('click',activate);button.removeEventListener('keydown',onKey)
      movie.removeAttribute('src');movie.load();button.remove()
    }}
}
