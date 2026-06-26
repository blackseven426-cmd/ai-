(function(){
  const canvas=document.getElementById('three-bg');
  if(!canvas||!document.body.classList.contains('guest-veil'))return;

  document.body.classList.add('three-intro');

  const KEYWORDS=[
    'AI中台','AI生成','智能分析','提示词模板','AIGC',
    '任务看板','进度追踪','批量管理','成片管理',
    'ROI','消耗同步','成交数据','健康度',
    '团队协作','能力画像','工作评分',
    '积分管理','产品账户','数据报表',
    '短视频','千川投放','素材优化',
    '抖音','视频号'
  ];
  const COLORS=[0x4F8EF7,0x3B82F6,0x60A5FA,0x8B5CF6,0xA78BFA,0x14B8A6,0x06B6D4,0x6366F1];

  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(60,innerWidth/innerHeight,0.1,100);
  const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});
  renderer.setSize(innerWidth,innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));

  // ── 文字精灵 ──
  function makeSprite(text,color,scale){
    const c=document.createElement('canvas'),ctx=c.getContext('2d');
    const dpr=Math.min(devicePixelRatio,2);
    const fs=Math.round(48*dpr);
    const font=`700 ${fs}px system-ui,"PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.font=font;
    const tw=ctx.measureText(text).width;
    c.width=tw+24*dpr; c.height=fs*1.5;
    ctx.font=font;
    ctx.fillStyle='#'+color.toString(16).padStart(6,'0');
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(text,c.width/2,c.height/2);
    const tex=new THREE.CanvasTexture(c);
    tex.minFilter=THREE.LinearFilter;
    const mat=new THREE.SpriteMaterial({map:tex,transparent:true,opacity:0.75,depthWrite:false});
    const sp=new THREE.Sprite(mat);
    const aspect=c.width/c.height;
    sp.scale.set(aspect*scale,scale,1);
    sp.userData={text,baseOpacity:0.75};
    return sp;
  }

  const sprites=[];
  const vel=[];
  const R=6.5;
  const golden=Math.PI*(1+Math.sqrt(5));

  KEYWORDS.forEach((kw,i)=>{
    const isCenter=kw==='AI中台';
    const scale=isCenter?2.0:(0.7+Math.random()*0.5);
    const color=isCenter?0x4F8EF7:COLORS[i%COLORS.length];
    const sp=makeSprite(kw,color,scale);
    if(isCenter){
      sp.position.set(0,0,0);
    }else{
      const idx=i>0?i-1:i;
      const total=KEYWORDS.length-1;
      const phi=Math.acos(1-2*(idx+0.5)/total);
      const theta=golden*idx;
      sp.position.set(R*Math.sin(phi)*Math.cos(theta),R*Math.cos(phi),R*Math.sin(phi)*Math.sin(theta));
    }
    sp.userData.origin=sp.position.clone();
    scene.add(sp);
    sprites.push(sp);
    vel.push({x:(Math.random()-.5)*.015,y:(Math.random()-.5)*.015,z:(Math.random()-.5)*.015});
  });

  // ── 连线 ──
  const maxLines=200;
  const linePos=new Float32Array(maxLines*6);
  const lineGeo=new THREE.BufferGeometry();
  lineGeo.setAttribute('position',new THREE.BufferAttribute(linePos,3));
  lineGeo.setDrawRange(0,0);
  const lineMat=new THREE.LineBasicMaterial({color:0x4F8EF7,transparent:true,opacity:0.07});
  scene.add(new THREE.LineSegments(lineGeo,lineMat));

  // ── 中心线框 ──
  const icoGeo=new THREE.IcosahedronGeometry(1.6,1);
  const icoMat=new THREE.MeshBasicMaterial({color:0x4F8EF7,wireframe:true,transparent:true,opacity:0.09});
  const ico=new THREE.Mesh(icoGeo,icoMat);
  scene.add(ico);

  camera.position.set(0,0,14);
  const linkDistSq=4.2*4.2;
  let t=0,animId=0,introActive=true;

  // ── 提示文字 ──
  const hint=document.createElement('div');
  hint.id='three-hint';
  hint.textContent='点击任意关键词进入';
  document.body.appendChild(hint);

  // ── 内联登录表单 ──
  const loginForm=document.createElement('div');
  loginForm.id='three-login';
  loginForm.innerHTML=
    '<div class="tl-title">登录工作台</div>'+
    '<input id="tl-user" type="text" placeholder="账号" autocomplete="username">'+
    '<input id="tl-pwd" type="password" placeholder="密码" autocomplete="current-password">'+
    '<div id="tl-err" class="tl-err"></div>'+
    '<button id="tl-btn">登 录</button>';
  loginForm.style.display='none';
  document.body.appendChild(loginForm);

  function showLoginForm(){
    loginForm.style.display='';
    setTimeout(()=>{
      loginForm.classList.add('show');
      document.getElementById('tl-user').focus();
    },30);
  }

  async function handleLogin(){
    const u=document.getElementById('tl-user').value.trim().toLowerCase();
    const p=document.getElementById('tl-pwd').value;
    const err=document.getElementById('tl-err');
    const btn=document.getElementById('tl-btn');
    if(!u||!p){err.textContent='请填写账号和密码';return;}
    err.textContent='验证中...';
    btn.disabled=true;
    try{
      const res=await fetch(SB_URL+'/rest/v1/rpc/login',{
        method:'POST',headers:sbH,
        body:JSON.stringify({p_username:u,p_password:p})
      });
      const matched=await res.json();
      if(matched&&matched.id&&matched.token){
        const ud={id:matched.id,display_name:matched.display_name,role:matched.role,color:matched.color,team_id:matched.team_id??null};
        sessionStorage.setItem('wb-user',JSON.stringify(ud));
        sessionStorage.setItem('wb-token',matched.token);
        applyUser(ud);
        loginForm.remove();
        await loadAll();
        renderLogs();
      }else{
        err.textContent='账号或密码错误';
        btn.disabled=false;
      }
    }catch(e){
      err.textContent='网络错误，请重试';
      btn.disabled=false;
    }
  }

  document.getElementById('tl-btn').addEventListener('click',handleLogin);
  document.getElementById('tl-pwd').addEventListener('keydown',e=>{if(e.key==='Enter')handleLogin();});
  document.getElementById('tl-user').addEventListener('keydown',e=>{if(e.key==='Enter')document.getElementById('tl-pwd').focus();});

  // ── 动画 ──
  function animate(){
    animId=requestAnimationFrame(animate);
    t+=0.003;
    sprites.forEach((sp,i)=>{
      if(KEYWORDS[i]==='AI中台'){sp.position.y=Math.sin(t*2)*.25;return;}
      sp.position.x+=vel[i].x; sp.position.y+=vel[i].y; sp.position.z+=vel[i].z;
      const o=sp.userData.origin;
      vel[i].x+=(o.x-sp.position.x)*.0003;
      vel[i].y+=(o.y-sp.position.y)*.0003;
      vel[i].z+=(o.z-sp.position.z)*.0003;
      vel[i].x*=.998; vel[i].y*=.998; vel[i].z*=.998;
    });

    let li=0;
    const lp=lineGeo.attributes.position.array;
    for(let a=0;a<sprites.length&&li<maxLines;a++){
      const pa=sprites[a].position;
      for(let b=a+1;b<sprites.length&&li<maxLines;b++){
        const pb=sprites[b].position;
        const dx=pa.x-pb.x,dy=pa.y-pb.y,dz=pa.z-pb.z;
        if(dx*dx+dy*dy+dz*dz<linkDistSq){
          const off=li*6;
          lp[off]=pa.x;lp[off+1]=pa.y;lp[off+2]=pa.z;
          lp[off+3]=pb.x;lp[off+4]=pb.y;lp[off+5]=pb.z;
          li++;
        }
      }
    }
    lineGeo.setDrawRange(0,li*2);
    lineGeo.attributes.position.needsUpdate=true;

    ico.rotation.x=t*.4; ico.rotation.y=t*.6;
    camera.position.x=Math.sin(t*.2)*12;
    camera.position.z=Math.cos(t*.2)*12;
    camera.position.y=Math.sin(t*.12)*1.5;
    camera.lookAt(0,0,0);
    renderer.render(scene,camera);
  }
  animate();

  // ── 射线检测 ──
  const ray=new THREE.Raycaster();
  const mouse=new THREE.Vector2();
  let hovered=null;

  canvas.addEventListener('mousemove',e=>{
    if(!introActive)return;
    mouse.x=(e.clientX/innerWidth)*2-1;
    mouse.y=-(e.clientY/innerHeight)*2+1;
    ray.setFromCamera(mouse,camera);
    const hits=ray.intersectObjects(sprites);
    if(hovered){hovered.material.opacity=hovered.userData.baseOpacity;hovered=null;}
    if(hits.length){
      hovered=hits[0].object;
      hovered.material.opacity=1;
      canvas.style.cursor='pointer';
    }else{
      canvas.style.cursor='default';
    }
  });

  canvas.addEventListener('click',e=>{
    if(!introActive)return;
    mouse.x=(e.clientX/innerWidth)*2-1;
    mouse.y=-(e.clientY/innerHeight)*2+1;
    ray.setFromCamera(mouse,camera);
    if(!ray.intersectObjects(sprites).length)return;

    introActive=false;
    canvas.style.pointerEvents='none';
    canvas.style.cursor='default';
    if(hint.parentNode)hint.remove();
    showLoginForm();
  });

  // ── resize ──
  window.addEventListener('resize',()=>{
    camera.aspect=innerWidth/innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth,innerHeight);
  });

  // ── 主题 ──
  function syncTheme(){
    const dark=document.documentElement.getAttribute('data-theme')==='dark';
    lineMat.color.set(dark?0x7EB6FF:0x4F8EF7);
    lineMat.opacity=dark?0.05:0.07;
    icoMat.color.set(dark?0x7EB6FF:0x4F8EF7);
  }
  syncTheme();
  new MutationObserver(syncTheme).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});

  // ── 登录后销毁 ──
  function dispose(){
    cancelAnimationFrame(animId);
    renderer.dispose();
    sprites.forEach(sp=>{sp.material.map.dispose();sp.material.dispose();});
    lineGeo.dispose();lineMat.dispose();
    icoGeo.dispose();icoMat.dispose();
    canvas.style.opacity='0';
    if(hint.parentNode)hint.remove();
    if(loginForm.parentNode)loginForm.remove();
    setTimeout(()=>canvas.remove(),500);
  }
  new MutationObserver(()=>{
    if(!document.body.classList.contains('guest-veil'))dispose();
  }).observe(document.body,{attributes:true,attributeFilter:['class']});
})();
