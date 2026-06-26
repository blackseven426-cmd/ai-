// §4  DATA LOAD  —  初始数据加载
// ════════════════════════════════════════════════════════════════
function getEffectiveTeamId(){
  // admin / viewer 都允许跨组查看，受切换器控制
  // editor / member 强制锁自己组
  if(currentUser && (currentUser.role==='admin' || currentUser.role==='viewer')){
    return currentTeamFilter; // null = 全部
  }
  if(currentUser && currentUser.team_id!=null) return currentUser.team_id;
  return currentTeamFilter;
}
function canAdminEdit(){
  // 是否能在当前视图执行管理员级编辑（新建任务/产品/人员、改配额等）
  if(!currentUser || currentUser.role !== 'admin') return false;
  const view = currentTeamFilter;
  if(currentUser.team_id == null){
    // 超管：必须选具体组才能编辑（避免不知道归到哪）
    return view != null;
  }
  // 组管理员：仅在自己组视图下能编辑
  return view === currentUser.team_id;
}
function isSuperAdmin(){
  return currentUser && currentUser.team_id==null && currentUser.role==='admin';
}
function updateGuestVeil(){
  document.body.classList.toggle('guest-veil', !currentUser);
}
function whyCannotEditCurrent(){
  if(!currentUser) return '请先登录';
  if(currentUser.role === 'viewer') return '领导账号为只读权限';
  if(currentUser.role === 'editor' || currentUser.role === 'member') return null;
  // admin
  if(currentUser.team_id == null){
    if(currentTeamFilter == null) return '请先在顶部选择一个团队';
    return null;
  }
  if(currentTeamFilter !== currentUser.team_id){
    return '当前查看的不是您的团队，请先切换到「'+(cachedTeams.find(t=>t.id===currentUser.team_id)?.name||'本组')+'」';
  }
  return null;
}
async function loadAll(){
  setLoad(true);
  try{
    const isAdmin=currentUser?.role==='admin';
    const safe=p=>p.catch(e=>{console.warn('loadAll partial fail:',e?.message||e);return[];});
    const teamId=getEffectiveTeamId();
    const [accounts,tasks,users,logs,settings,teams,followUps]=await Promise.all([
      safe(sbRpc('account_list',{p_team_id:teamId})),
      safe(sbRpcAll('task_list',{p_team_id:teamId})),
      safe(sbRpc('get_users',{p_team_id:teamId})),
      isAdmin?safe(sbRpc('log_list',{p_limit:100,p_team_id:teamId})):Promise.resolve([]),
      isAdmin?safe(sbRpc('settings_list',{})):Promise.resolve([]),
      currentUser?safe(sbRpc('team_list',{})):Promise.resolve([]),
      currentUser?safe(sbRpc('task_followup_list_all',{})):Promise.resolve([]),
    ]);
    cachedFollowUps=Array.isArray(followUps)?followUps:[];
    cachedAccounts=Array.isArray(accounts)?accounts:[];
    cachedUsers=Array.isArray(users)?users:[];
    cachedTeams=Array.isArray(teams)?teams:[];
    cachedTasks=(Array.isArray(tasks)?tasks:[]).map(t=>{
      const u=t.assignee_id?cachedUsers.find(u=>u.id===t.assignee_id):null;
      return {...t,assignee:u?{id:u.id,display_name:u.display_name,color:u.color}:null};
    });
    cachedLogs=Array.isArray(logs)?logs:[];
    // 平台配额改成从 cachedTeams 取（按当前过滤 team 求和，超级管理员选"全部"时求所有团队和）
    cachedPlatformQuota=getCurrentTeamQuota();
    const qtSetting=Array.isArray(settings)?settings.find(s=>s.key==='problem_quick_tags'):null;
    if(qtSetting?.value){try{const arr=JSON.parse(qtSetting.value);if(Array.isArray(arr)&&arr.length)cachedQuickTags=arr;}catch(e){}}
    const dsSetting=Array.isArray(settings)?settings.find(s=>s.key==='deepseek_api_key'):null;
    if(dsSetting?.value)cachedDeepseekKey=dsSetting.value;
    renderTeamSwitcher();

    // 仅对组管理员且自己组无账户时自动初始化 6 个空产品账户（配额由组内自填）
    if(cachedAccounts.length===0&&isAdmin&&currentUser?.team_id!=null){
      const init=['玻色因喷雾/水乳','377面膜','防晒','玻色因面霜','黄金面膜','黄金眼膜'];
      for(const name of init)await sbRpc('account_upsert',{p_name:name,p_quota:0,p_remain:0});
      const fresh=await sbRpc('account_list',{p_team_id:currentUser.team_id});
      cachedAccounts=Array.isArray(fresh)?fresh:[];
    }
    renderAll();
  }finally{setLoad(false);}
}

function renderAll(){
  renderStats();
  renderActivityFeed();
  renderOverviewPanels();
  if(currentUser)loadNotifications(false);
  renderProdGrid();
  renderAssignLoadPanel();
  renderCreditsSelects();
  renderLogs();
  refreshChannelChips();
  renderTasks();
  if(document.getElementById('tab-ability')?.classList.contains('active'))renderAbilityTab();
  updatePipeActive();
  updatePipeCounts();
  refreshCharts();
  setTimeout(runCounters,300);
}
// 渠道筛选 chip 显隐：仅当当前 team 在该渠道下有任务时显示（应用到所有 .channel-filter-chips 实例）
function refreshChannelChips(){
  const wraps=document.querySelectorAll('.channel-filter-chips');
  if(!wraps.length)return;
  const hasDouyin=cachedTasks.some(t=>(t.channel||'douyin')==='douyin');
  const hasWechat=cachedTasks.some(t=>(t.channel||'douyin')==='wechat');
  const onlyOne=(hasDouyin&&!hasWechat)||(!hasDouyin&&hasWechat);
  const hideAll=onlyOne||(!hasDouyin&&!hasWechat);
  wraps.forEach(wrap=>{
    const bDouyin=wrap.querySelector('[data-channel="douyin"]');
    const bWechat=wrap.querySelector('[data-channel="wechat"]');
    if(bDouyin)bDouyin.style.display=hasDouyin?'':'none';
    if(bWechat)bWechat.style.display=hasWechat?'':'none';
    wrap.style.display=hideAll?'none':'';
  });
  // 当前选中的渠道在隐藏列表里时，自动重置
  if((channelFilter==='douyin'&&!hasDouyin)||(channelFilter==='wechat'&&!hasWechat)){
    channelFilter='';
    document.querySelectorAll('.channel-filter-chips .chip').forEach(b=>{
      b.classList.toggle('on',(b.dataset.channel||'')==='');
    });
  }
}

// ════════════════════════════════════════════════════════════════
// §5  TEAM HELPERS  —  团队权限与切换
// ════════════════════════════════════════════════════════════════
function getCurrentTeamQuota(){
  // 普通组用户：取自己组的配额；超级管理员：按切换器，null=所有组求和
  const tid=getEffectiveTeamId();
  if(tid==null) return cachedTeams.reduce((s,t)=>s+(t.platform_quota||0),0);
  const t=cachedTeams.find(t=>t.id===tid);
  return t?.platform_quota||0;
}
function getCurrentTeamLabel(){
  const tid=getEffectiveTeamId();
  if(tid==null) return '全部团队';
  return cachedTeams.find(t=>t.id===tid)?.name||'团队'+tid;
}
function renderTeamSwitcher(){
  const box=document.getElementById('team-switcher');
  if(!box) return;
  // admin 和 viewer 都显示切换器（admin 可跨组写自己组，viewer 跨组只读）
  const canSwitch=currentUser && (currentUser.role==='admin' || currentUser.role==='viewer');
  if(!canSwitch||!cachedTeams.length){box.style.display='none';return;}
  box.style.display='flex';
  const cur=currentTeamFilter;
  const items=[{id:'',label:'全部',color:null},
    ...cachedTeams.map(t=>({id:String(t.id),label:t.name,color:t.color}))];
  box.innerHTML=items.map(it=>{
    const active=(it.id===''?cur==null:String(cur)===it.id)?' active':'';
    const dot=it.color?`<span class="ts-dot" style="background:${esc(it.color)}"></span>`:'';
    return `<button class="ts-btn${active}" onclick="setTeamFilter('${it.id}')" title="${esc(it.label)}">${dot}<span>${esc(it.label)}</span></button>`;
  }).join('');
  // 团队管理导航按钮 — 仅超管显示
  const gearBtn=document.getElementById('team-mgr-nav');
  if(gearBtn) gearBtn.style.display=isSuperAdmin()?'':'none';
}
async function setTeamFilter(val){
  currentTeamFilter=val===''?null:parseInt(val);
  localStorage.setItem('wb-team',currentTeamFilter==null?'':String(currentTeamFilter));
  adminPersonFilter='';adminProductFilter='';adminKindFilter='';
  await loadAll();
}

// ════════════════════════════════════════════════════════════════
