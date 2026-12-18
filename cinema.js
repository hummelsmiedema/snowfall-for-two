(() => {
  'use strict';
  const el = id=>document.getElementById(id);
  const date=el('date'), msg=el('feedback'), submit=el('take'), hint=el('hint');
  const screen=el('show'), film=el('film'), busy=el('preparing'), replay=el('resume');
  const octets=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const enc=new TextEncoder();
  const digits=[...'YYYYMMDD'].map(d=> {
    const n=document.createElement('span');n.dataset.guide=d;document.querySelector('.digits').append(n);return n;
  });
  let passKey, content, posterUrl, movieUrl, movieTask, clock=0, before=false, retriable=false, expire;
  function codePreview(){
    clearTimeout(expire);msg.textContent='';
    date.value=date.value.normalize('NFKC').replace(/\D/g,'').slice(0,8);
    const value=date.value;
    digits.forEach((node,i)=>{
      node.classList.toggle('entered',i<value.length);
      node.classList.toggle('current',i===value.length);
      node.textContent=value[i]?(i===value.length-1?value[i]:'•'):node.dataset.guide;
    });
    if(value.length)expire=setTimeout(()=>{digits[value.length-1].textContent='•'},480);
  }
  date.addEventListener('input',codePreview);
  date.addEventListener('click',()=>date.setSelectionRange(date.value.length,date.value.length));
  codePreview();
  el('why').onclick=()=>hint.showModal();
  hint.querySelector('.close').onclick=()=>hint.close();
  el('ok').onclick=()=>{hint.close();date.focus()};
  hint.onclick=e=>{if(e.target===hint&&e.clientY<hint.getBoundingClientRect().top)hint.close()};
  async function bytes(id){
    if(window.reels)return octets(window.reels[id]);
    const response=await fetch(id+'.bin');
    if(!response.ok)throw new Error('connection');
    return new Uint8Array(await response.arrayBuffer());
  }
  async function openAsset(id,key,data){
    const block=data||await bytes(id);
    return crypto.subtle.decrypt({name:'AES-GCM',iv:block.slice(0,12),additionalData:enc.encode(id)},key,block.subarray(12));
  }
  function status(text){
    busy.hidden=false;busy.querySelector('span').textContent=text;
  }
  function prepare(){
    if(movieTask)return movieTask;
    const key=passKey, parts=content.parts, session=clock;
    movieTask=(async()=>{
      let next=0,loaded=0;
      const result=new Array(parts.length);
      async function load(){
        while(next<parts.length && session===clock){
          const i=next++;
          result[i]=await openAsset(parts[i],key);
          if(session===clock&&screen.open)status('正在准备放映  '+Math.round(100*++loaded/parts.length)+'%');
          else loaded++;
        }
      }
      await Promise.all([load(),load(),load()]);
      if(session!==clock)return;
      movieUrl=URL.createObjectURL(new Blob(result,{type:'video/mp4'}));
      film.src=movieUrl;
      return movieUrl;
    })().catch(()=>{
      if(session===clock)movieTask=null;
      return null;
    });
    return movieTask;
  }
  el('entry').addEventListener('submit',async e=>{
    e.preventDefault();
    if(submit.disabled)return;
    if(!/^\d{8}$/.test(date.value)){date.focus();msg.textContent='请按年月日输入八位数字。';return}
    if(!window.crypto?.subtle){msg.textContent='请用系统浏览器或电脑浏览器打开。';return}
    submit.disabled=true;date.readOnly=true;
    const btn=submit.querySelector('span');btn.textContent='正在检票…';msg.textContent='';
    date.blur();
    let accepted=false;
    try{
      const secret=await crypto.subtle.importKey('raw',enc.encode(date.value),'PBKDF2',false,['deriveKey']);
      const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:octets(card.salt),iterations:600000,hash:'SHA-256'},secret,{name:'AES-GCM',length:256},false,['decrypt']);
      const decoded=JSON.parse(new TextDecoder().decode(await openAsset('letter',key,octets(card.letter))));
      accepted=true;
      btn.textContent='正在取票…';
      const ticket=await openAsset(decoded.ticket,key);
      posterUrl=URL.createObjectURL(new Blob([ticket],{type:'image/png'}));
      el('paper').src=posterUrl;await el('paper').decode();
      passKey=key;content=decoded;
      el('words').replaceChildren(...decoded.letter.map(text=>{const p=document.createElement('p');p.textContent=text;return p}));
      date.value='';codePreview();
      el('lobby').hidden=el('why').hidden=true;
      el('room').hidden=el('exit').hidden=false;
      window.scrollTo(0,0);el('stub').focus({preventScroll:true});
      prepare();
    }catch(err){
      if(accepted){
        msg.textContent='取票时断线了，请再试一次。';
        if(posterUrl)URL.revokeObjectURL(posterUrl);
      }else{
        date.value='';codePreview();msg.textContent='日期好像不对，再想想我们在一起的那天。';
        date.readOnly=false;date.focus();
      }
    }finally{submit.disabled=false;date.readOnly=false;btn.textContent='领取电影票'}
  });
  function button(text,retry=false){
    retriable=retry;busy.hidden=true;replay.hidden=false;replay.querySelector('span').textContent=text;
  }
  async function start(){
    if(!screen.open)screen.showModal();
    replay.hidden=true;
    if(!movieUrl){
      status('正在准备放映…');
      const ready=await prepare();
      if(!screen.open)return;
      if(!ready){button('重新加载影片',true);return}
    }
    busy.hidden=true;
    if(film.ended)film.currentTime=0;
    try{await film.play()}catch(e){if(screen.open)button('点击播放')}
  }
  el('stub').onclick=start;
  replay.onclick=()=>{if(retriable&&movieUrl)film.load();start()};
  film.onplay=()=>{busy.hidden=replay.hidden=true};
  film.onended=()=>button('再看一次');
  film.onerror=()=>{if(screen.open)button('重新加载影片',true)};
  screen.querySelector('.close').onclick=()=>screen.close();
  screen.onclick=e=>{if(e.target===screen)screen.close()};
  screen.onclose=()=>{film.pause();el('stub').focus({preventScroll:true})};
  function leave(){
    clock++;film.pause();film.removeAttribute('src');film.load();
    if(screen.open)screen.close();
    if(movieUrl)URL.revokeObjectURL(movieUrl);
    if(posterUrl)URL.revokeObjectURL(posterUrl);
    el('paper').removeAttribute('src');el('words').replaceChildren();
    movieTask=passKey=posterUrl=movieUrl=content=null;
    el('room').hidden=el('exit').hidden=true;el('lobby').hidden=el('why').hidden=false;
    window.scrollTo(0,0);
  }
  el('exit').onclick=leave;
  window.addEventListener('pagehide',()=>{if(content)leave()});
})();
