(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const minimap = document.getElementById('minimap');
  const mctx = minimap.getContext('2d');

  const ARENA = 4000;
  const START_MASS = 20;
  const FOOD_COUNT = 400;
  const AI_COUNT = 20;
  const FOOD_MASS = 1;

  let DPR = Math.max(1, window.devicePixelRatio || 1);
  let W = 0, H = 0;
  let running = false;
  let paused = false;
  let gameOver = false;
  let rafId = null;
  let lastTime = 0;
  let survivalStart = 0;
  let survivalTime = 0;

  // settings
  let soundOn = true;
  let showMinimap = true;
  let graphicsHigh = true;

  // input
  const mouse = { x: 0, y: 0, down: false };
  let touchActive = false;

  // game objects
  let player = null;
  let foods = [];
  let ais = [];
  let particles = [];
  let camera = { x: 0, y: 0 };

  const names = ['Blobby','Gloop','Slime','Munch','Wobble','Splat','Drip','Plop','Bloop','Zorp','Noodle','Pudding','Gel','Ooze','Squish','Wiggle','Bounce','Chomp','Munchy','Gobbler','Fatty','Tiny','Biggie','Shadow','Nova','Rex','Luna','Kai','Zed','Mia'];
  const colors = ['#ff6b6b','#ffd93d','#6bcB77','#4d96ff','#c77dff','#ff9f43','#00d2d3','#ff6b81','#a29bfe','#fd79a8','#00cec9','#fab1a0','#e17055','#74b9ff','#55efc4','#ffeaa7','#dfe6e9','#b2bec3'];

  function rand(a,b){ return a + Math.random()*(b-a); }
  function randInt(a,b){ return Math.floor(rand(a,b+1)); }
  function pick(arr){ return arr[Math.floor(Math.random()*arr.length)]; }
  function dist(a,b){ const dx=a.x-b.x, dy=a.y-b.y; return Math.hypot(dx,dy); }

  function massToRadius(m){ return Math.sqrt(m) * 4; }
  function speedFor(m){ return Math.max(60, 420 / Math.sqrt(m)); }

  class Blob {
    constructor(x,y,mass,color,name,isPlayer){
      this.x = x; this.y = y; this.mass = mass;
      this.color = color; this.name = name;
      this.isPlayer = !!isPlayer;
      this.vx = 0; this.vy = 0;
      this.targetX = x; this.targetY = y;
      this.dead = false;
      this.pulse = Math.random()*Math.PI*2;
    }
    get r(){ return massToRadius(this.mass); }
    update(dt, targetX, targetY){
      if (this.dead) return;
      this.pulse += dt*3;
      const dx = targetX - this.x;
      const dy = targetY - this.y;
      const d = Math.hypot(dx,dy);
      const speed = speedFor(this.mass);
      if (d > 1){
        const nx = dx/d, ny = dy/d;
        const step = Math.min(d, speed*dt);
        this.x += nx*step;
        this.y += ny*step;
      }
      // bounds
      const r = this.r;
      this.x = Math.max(r, Math.min(ARENA-r, this.x));
      this.y = Math.max(r, Math.min(ARENA-r, this.y));
    }
  }

  class Food {
    constructor(){
      this.x = rand(20, ARENA-20);
      this.y = rand(20, ARENA-20);
      this.mass = FOOD_MASS;
      this.color = pick(colors);
      this.r = 4 + Math.random()*2;
      this.pulse = Math.random()*Math.PI*2;
    }
    respawn(){ this.x = rand(20, ARENA-20); this.y = rand(20, ARENA-20); this.color = pick(colors); }
  }

  class Particle {
    constructor(x,y,color){
      this.x=x; this.y=y; this.color=color;
      const a = Math.random()*Math.PI*2;
      const sp = rand(80,260);
      this.vx = Math.cos(a)*sp;
      this.vy = Math.sin(a)*sp;
      this.life = 0.6;
      this.maxLife = 0.6;
      this.r = rand(2,5);
    }
    update(dt){
      this.x += this.vx*dt;
      this.y += this.vy*dt;
      this.vx *= 0.92;
      this.vy *= 0.92;
      this.life -= dt;
    }
  }

  function resize(){
    DPR = Math.max(1, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W*DPR;
    canvas.height = H*DPR;
    canvas.style.width = W+'px';
    canvas.style.height = H+'px';
    ctx.setTransform(DPR,0,0,DPR,0,0);
    minimap.width = 150;
    minimap.height = 150;
  }

  function loadBest(){
    const v = localStorage.getItem('blobio_best');
    return v ? parseInt(v,10) : 0;
  }
  function saveBest(m){
    const cur = loadBest();
    if (m > cur) localStorage.setItem('blobio_best', String(m));
  }

  function spawnFood(){
    foods = [];
    for (let i=0;i<FOOD_COUNT;i++) foods.push(new Food());
  }
  function spawnAI(){
    ais = [];
    for (let i=0;i<AI_COUNT;i++){
      const b = new Blob(rand(100,ARENA-100), rand(100,ARENA-100), randInt(15,40), pick(colors), pick(names), false);
      ais.push(b);
    }
  }

  function initGame(){
    const name = (document.getElementById('nameInput').value || 'Player').trim().slice(0,16);
    player = new Blob(ARENA/2, ARENA/2, START_MASS, pick(colors), name, true);
    // give player a distinct color
    player.color = '#4d96ff';
    spawnFood();
    spawnAI();
    particles = [];
    camera.x = player.x - W/2;
    camera.y = player.y - H/2;
    survivalStart = performance.now();
    survivalTime = 0;
    gameOver = false;
    paused = false;
  }

  // AI logic
  function aiThink(blob, dt){
    if (blob.dead) return;
    // find nearest food
    let bestFood = null, bestFoodD = 120;
    for (const f of foods){
      const d = dist(blob, f);
      if (d < bestFoodD){ bestFoodD = d; bestFood = f; }
    }
    // find threats and prey
    let flee = null, fleeD = 200;
    let chase = null, chaseD = 250;
    const allBlobs = [player, ...ais].filter(b=>b!==blob && !b.dead);
    for (const b of allBlobs){
      const d = dist(blob, b);
      const ratio = b.mass / blob.mass;
      if (ratio > 1.1 && d < fleeD){ fleeD = d; flee = b; }
      if (ratio < 0.9 && d < chaseD){ chaseD = d; chase = b; }
    }
    let tx = blob.x, ty = blob.y;
    if (flee){
      // run away
      const dx = blob.x - flee.x, dy = blob.y - flee.y;
      const d = Math.hypot(dx,dy) || 1;
      tx = blob.x + (dx/d)*300;
      ty = blob.y + (dy/d)*300;
    } else if (chase){
      tx = chase.x; ty = chase.y;
    } else if (bestFood){
      tx = bestFood.x; ty = bestFood.y;
    } else {
      // wander
      if (Math.random() < 0.02){
        blob.targetX = rand(100, ARENA-100);
        blob.targetY = rand(100, ARENA-100);
      }
      tx = blob.targetX || blob.x;
      ty = blob.targetY || blob.y;
      if (!blob.targetX){ blob.targetX = blob.x; blob.targetY = blob.y; }
    }
    blob.update(dt, tx, ty);
  }

  function burst(x,y,color,n=18){
    for (let i=0;i<n;i++) particles.push(new Particle(x,y,color));
  }

  function absorb(winner, loser){
    winner.mass += loser.mass;
    loser.dead = true;
    burst(loser.x, loser.y, loser.color, 24);
    if (loser.isPlayer){
      // game over
      endGame();
    }
    if (winner.isPlayer){
      // camera shake? no
    }
  }

  function checkCollisions(){
    const blobs = [player, ...ais].filter(b=>!b.dead);
    // food
    for (const b of blobs){
      for (let i=foods.length-1;i>=0;i--){
        const f = foods[i];
        if (dist(b, f) < b.r + f.r){
          b.mass += f.mass;
          f.respawn();
          if (b.isPlayer) burst(b.x,b.y,f.color,6);
        }
      }
    }
    // blob vs blob
    for (let i=0;i<blobs.length;i++){
      for (let j=i+1;j<blobs.length;j++){
        const a = blobs[i], bb = blobs[j];
        if (a.dead || bb.dead) continue;
        const d = dist(a, bb);
        if (d < a.r + bb.r){
          // overlap
          if (a.mass > bb.mass * 1.1){
            absorb(a, bb);
          } else if (bb.mass > a.mass * 1.1){
            absorb(bb, a);
          } else {
            // push apart slightly
            const dx = bb.x - a.x, dy = bb.y - a.y;
            const dd = Math.hypot(dx,dy) || 1;
            const push = (a.r+bb.r - d)*0.5;
            a.x -= (dx/dd)*push*0.5;
            a.y -= (dy/dd)*push*0.5;
            bb.x += (dx/dd)*push*0.5;
            bb.y += (dy/dd)*push*0.5;
          }
        }
      }
    }
  }

  function respawnAI(blob){
    blob.dead = false;
    blob.mass = randInt(15,40);
    blob.x = rand(100, ARENA-100);
    blob.y = rand(100, ARENA-100);
    blob.color = pick(colors);
    blob.name = pick(names);
  }

  function update(dt){
    if (paused || gameOver) return;
    // player movement target from mouse (screen -> world)
    const targetWorldX = camera.x + mouse.x;
    const targetWorldY = camera.y + mouse.y;
    player.update(dt, targetWorldX, targetWorldY);

    for (const b of ais){
      if (b.dead){
        // respawn timer handled by simple immediate? Use a small delay via property
        if (!b.respawnAt){ b.respawnAt = performance.now() + 2000; }
        if (performance.now() >= b.respawnAt){ b.respawnAt = null; respawnAI(b); }
        continue;
      }
      aiThink(b, dt);
    }

    checkCollisions();

    // respawn dead ais handled above; ensure respawnAt init
    for (const b of ais){
      if (b.dead && !b.respawnAt) b.respawnAt = performance.now() + 2000;
    }

    // particles
    for (let i=particles.length-1;i>=0;i--){
      particles[i].update(dt);
      if (particles[i].life <= 0) particles.splice(i,1);
    }

    // camera follow
    camera.x += (player.x - W/2 - camera.x)*0.12;
    camera.y += (player.y - H/2 - camera.y)*0.12;
    camera.x = Math.max(0, Math.min(ARENA-W, camera.x));
    camera.y = Math.max(0, Math.min(ARENA-H, camera.y));

    survivalTime = (performance.now() - survivalStart)/1000;

    updateHUD();
  }

  function rankOf(blob){
    const all = [player, ...ais].filter(b=>!b.dead);
    all.sort((a,b)=>b.mass-a.mass);
    return all.indexOf(blob)+1;
  }

  function updateHUD(){
    document.getElementById('hudMass').textContent = Math.floor(player.mass);
    const r = rankOf(player);
    document.getElementById('hudRank').textContent = '#'+r;
    // leaderboard
    const all = [player, ...ais].filter(b=>!b.dead).sort((a,b)=>b.mass-a.mass).slice(0,5);
    const lb = document.getElementById('leaderboard');
    let html = '<div class="lb-title">Leaderboard</div>';
    for (const b of all){
      const me = b.isPlayer ? ' me' : '';
      html += `<div class="lb-row${me}"><span>${b.name}</span><span>${Math.floor(b.mass)}</span></div>`;
    }
    lb.innerHTML = html;
  }

  function drawGrid(){
    const size = 80;
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    const startX = Math.floor(camera.x / size)*size - camera.x;
    const startY = Math.floor(camera.y / size)*size - camera.y;
    ctx.beginPath();
    for (let x=startX; x<=W; x+=size){ ctx.moveTo(x,0); ctx.lineTo(x,H); }
    for (let y=startY; y<=H; y+=size){ ctx.moveTo(0,y); ctx.lineTo(W,y); }
    ctx.stroke();
  }

  function drawArenaBorder(){
    ctx.strokeStyle = 'rgba(77,150,255,0.4)';
    ctx.lineWidth = 4;
    const bx = -camera.x, by = -camera.y;
    ctx.strokeRect(bx, by, ARENA, ARENA);
  }

  function drawBlob(b){
    const sx = b.x - camera.x;
    const sy = b.y - camera.y;
    const r = b.r;
    // glow
    if (graphicsHigh){
      const grad = ctx.createRadialGradient(sx,sy,r*0.2, sx,sy,r*1.4);
      grad.addColorStop(0, b.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.35;
      ctx.beginPath(); ctx.arc(sx,sy,r*1.4,0,Math.PI*2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // body
    ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.arc(sx,sy,r,0,Math.PI*2); ctx.fill();
    // inner highlight
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(sx - r*0.3, sy - r*0.3, r*0.35,0,Math.PI*2); ctx.fill();
    // name
    const fontSize = Math.max(10, Math.min(20, r*0.5));
    ctx.font = `bold ${fontSize}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 3;
    ctx.strokeText(b.name, sx, sy - r - 10);
    ctx.fillText(b.name, sx, sy - r - 10);
    // mass
    ctx.font = `${Math.max(9, fontSize-2)}px sans-serif`;
    ctx.strokeText(Math.floor(b.mass), sx, sy);
    ctx.fillText(Math.floor(b.mass), sx, sy);
  }

  function drawFood(f){
    const sx = f.x - camera.x;
    const sy = f.y - camera.y;
    if (sx < -10 || sx > W+10 || sy < -10 || sy > H+10) return;
    f.pulse += 0.05;
    const r = f.r + Math.sin(f.pulse)*0.6;
    ctx.fillStyle = f.color;
    ctx.beginPath(); ctx.arc(sx,sy,r,0,Math.PI*2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath(); ctx.arc(sx-r*0.3, sy-r*0.3, r*0.3,0,Math.PI*2); ctx.fill();
  }

  function drawParticles(){
    for (const p of particles){
      const sx = p.x - camera.x;
      const sy = p.y - camera.y;
      ctx.globalAlpha = Math.max(0, p.life/p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(sx,sy,p.r,0,Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawMinimap(){
    if (!showMinimap){ minimap.style.display='none'; return; }
    minimap.style.display='block';
    mctx.clearRect(0,0,150,150);
    mctx.fillStyle = '#0a0e27';
    mctx.fillRect(0,0,150,150);
    const scale = 150/ARENA;
    // food dots
    mctx.fillStyle = 'rgba(255,255,255,0.3)';
    for (const f of foods){
      mctx.fillRect(f.x*scale, f.y*scale, 1,1);
    }
    // blobs
    const all = [player, ...ais].filter(b=>!b.dead);
    for (const b of all){
      mctx.fillStyle = b.color;
      mctx.beginPath();
      mctx.arc(b.x*scale, b.y*scale, Math.max(2, b.r*scale), 0, Math.PI*2);
      mctx.fill();
      if (b.isPlayer){
        mctx.strokeStyle = '#fff';
        mctx.lineWidth = 1;
        mctx.stroke();
      }
    }
    // viewport
    mctx.strokeStyle = 'rgba(255,255,255,0.2)';
    mctx.strokeRect(camera.x*scale, camera.y*scale, W*scale, H*scale);
  }

  function render(){
    ctx.fillStyle = '#0a0e27';
    ctx.fillRect(0,0,W,H);
    drawGrid();
    drawArenaBorder();
    for (const f of foods) drawFood(f);
    // draw smaller blobs first? just draw all
    const all = [player, ...ais].filter(b=>!b.dead).sort((a,b)=>a.r-b.r);
    for (const b of all) drawBlob(b);
    drawParticles();
    drawMinimap();
  }

  function endGame(){
    if (gameOver) return;
    gameOver = true;
    survivalTime = (performance.now()-survivalStart)/1000;
    const m = Math.floor(player.mass);
    saveBest(m);
    document.getElementById('finalMass').textContent = m;
    document.getElementById('finalTime').textContent = survivalTime.toFixed(1)+'s';
    document.getElementById('finalRank').textContent = '#'+rankOf(player);
    document.getElementById('finalBest').textContent = loadBest();
    document.getElementById('gameover').classList.remove('hidden');
    document.getElementById('hud').classList.add('hidden');
  }

  function gameLoop(ts){
    if (!running) return;
    if (!lastTime) lastTime = ts;
    const dt = Math.min(0.05, (ts-lastTime)/1000);
    lastTime = ts;
    if (!paused && !gameOver){
      update(dt);
    }
    render();
    rafId = requestAnimationFrame(gameLoop);
  }

  function startGame(){
    // cancel existing
    if (rafId){ cancelAnimationFrame(rafId); rafId = null; }
    initGame();
    // hide screens
    document.getElementById('menu').classList.add('hidden');
    document.getElementById('howto').classList.add('hidden');
    document.getElementById('settings').classList.add('hidden');
    document.getElementById('gameover').classList.add('hidden');
    document.getElementById('paused').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');
    running = true;
    lastTime = 0;
    rafId = requestAnimationFrame(gameLoop);
  }

  function toMenu(){
    running = false;
    if (rafId){ cancelAnimationFrame(rafId); rafId=null; }
    document.getElementById('menu').classList.remove('hidden');
    document.getElementById('hud').classList.add('hidden');
    document.getElementById('gameover').classList.add('hidden');
    document.getElementById('paused').classList.add('hidden');
    document.getElementById('bestMass').textContent = loadBest();
  }

  // input
  function updateMouse(e){
    const rect = canvas.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
  }
  canvas.addEventListener('mousemove', updateMouse);
  canvas.addEventListener('mousedown', e=>{ mouse.down=true; updateMouse(e); });
  canvas.addEventListener('mouseup', ()=>{ mouse.down=false; });
  canvas.addEventListener('touchstart', e=>{
    e.preventDefault();
    touchActive = true;
    const t = e.touches[0];
    const rect = canvas.getBoundingClientRect();
    mouse.x = t.clientX - rect.left;
    mouse.y = t.clientY - rect.top;
  }, {passive:false});
  canvas.addEventListener('touchmove', e=>{
    e.preventDefault();
    const t = e.touches[0];
    const rect = canvas.getBoundingClientRect();
    mouse.x = t.clientX - rect.left;
    mouse.y = t.clientY - rect.top;
  }, {passive:false});
  canvas.addEventListener('touchend', ()=>{ touchActive=false; });

  // buttons
  document.getElementById('playBtn').addEventListener('click', startGame);
  document.getElementById('howBtn').addEventListener('click', ()=>{
    document.getElementById('menu').classList.add('hidden');
    document.getElementById('howto').classList.remove('hidden');
  });
  document.getElementById('settingsBtn').addEventListener('click', ()=>{
    document.getElementById('menu').classList.add('hidden');
    document.getElementById('settings').classList.remove('hidden');
  });
  document.getElementById('backFromHow').addEventListener('click', ()=>{
    document.getElementById('howto').classList.add('hidden');
    document.getElementById('menu').classList.remove('hidden');
  });
  document.getElementById('backFromSettings').addEventListener('click', ()=>{
    document.getElementById('settings').classList.add('hidden');
    document.getElementById('menu').classList.remove('hidden');
  });
  document.getElementById('restartBtn').addEventListener('click', startGame);
  document.getElementById('menuBtn').addEventListener('click', toMenu);
  document.getElementById('pauseBtn').addEventListener('click', ()=>{
    if (!running || gameOver) return;
    paused = true;
    document.getElementById('paused').classList.remove('hidden');
  });
  document.getElementById('resumeBtn').addEventListener('click', ()=>{
    paused = false;
    document.getElementById('paused').classList.add('hidden');
    lastTime = 0;
  });
  document.getElementById('quitBtn').addEventListener('click', ()=>{
    paused = false;
    document.getElementById('paused').classList.add('hidden');
    toMenu();
  });

  // settings toggles
  document.getElementById('soundToggle').addEventListener('click', function(){
    soundOn = !soundOn;
    this.textContent = soundOn ? 'On' : 'Off';
  });
  document.getElementById('minimapToggle').addEventListener('click', function(){
    showMinimap = !showMinimap;
    this.textContent = showMinimap ? 'On' : 'Off';
  });
  document.getElementById('graphicsToggle').addEventListener('click', function(){
    graphicsHigh = !graphicsHigh;
    this.textContent = graphicsHigh ? 'High' : 'Low';
  });

  // keyboard
  window.addEventListener('keydown', e=>{
    if (e.key === 'Escape' && running && !gameOver){
      if (paused){ document.getElementById('resumeBtn').click(); }
      else { document.getElementById('pauseBtn').click(); }
    }
  });

  window.addEventListener('resize', resize);
  resize();
  document.getElementById('bestMass').textContent = loadBest();
})();
