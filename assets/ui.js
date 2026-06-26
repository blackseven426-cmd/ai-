// §27 TAB SWITCH  —  Tab 切换
// ════════════════════════════════════════════════════════════════
function switchTab(name,idx){
  const prev=document.querySelector('.tab.active');
  const next=document.getElementById('tab-'+name);
  if(!next)return;  // unknown tab — bail out before mutating prev
  if(prev===next)return;
  // 离开看板时自动退出多选模式
  if(_batchMode&&name!=='tasks')toggleBatchMode();
  if(prev)prev.classList.remove('active');
  next.classList.remove('tab-anim');
  void next.offsetWidth;
  next.classList.add('active','tab-anim');
  document.querySelectorAll('#seg button').forEach((b,i)=>b.classList.toggle('active',i===idx));
  localStorage.setItem('wb-tab',JSON.stringify({name,idx}));
  if(name==='overview')requestAnimationFrame(()=>fitKpiNum());
  if(name==='credits'){
    if(!ci.credits)requestAnimationFrame(()=>initCreditsChart());
    else requestAnimationFrame(()=>charts.consumption?.resize());
  }
  if(name==='score')requestAnimationFrame(()=>renderScoreTable());
  if(name==='ability')requestAnimationFrame(()=>renderAbilityTab());
  if(name==='oplog')requestAnimationFrame(()=>loadOpLogs());
  if(name==='team')requestAnimationFrame(()=>refreshTeamTab());
  if(name==='people')requestAnimationFrame(()=>refreshPeopleTab());
  if(name==='prompts')requestAnimationFrame(()=>renderPromptTemplatesTab());
}
let _kpiResizeTimer=null;
window.addEventListener('resize',()=>{clearTimeout(_kpiResizeTimer);_kpiResizeTimer=setTimeout(updateCostCard,150);});
window.addEventListener('load',()=>requestAnimationFrame(fitKpiNum));
window.addEventListener('unhandledrejection',e=>{
  setLoad(false);
  const msg=e.reason?.message||String(e.reason||'操作失败');
  showToast(msg.length>80?msg.slice(0,80)+'…':msg,'#F05656');
});

// ════════════════════════════════════════════════════════════════
// §28 THEME  —  主题切换
// ════════════════════════════════════════════════════════════════
function toggleTheme(){
  const n=isDark()?'light':'dark';
  document.documentElement.setAttribute('data-theme',n);
  localStorage.setItem('wb-theme',n);
  document.getElementById('theme-btn').textContent=n==='dark'?'☀':'☾';
  updateChartThemes();
}
document.getElementById('theme-btn').textContent=isDark()?'☀':'☾';

// ════════════════════════════════════════════════════════════════
// §29 COUNTER  —  数字滚动动画
// ════════════════════════════════════════════════════════════════
function countUp(el,target,dur){
  const start=Date.now();
  const tick=()=>{
    const p=Math.min((Date.now()-start)/dur,1);
    const e=1-Math.pow(1-p,3);
    el.textContent=Math.floor(target*e).toLocaleString();
    if(p<1)requestAnimationFrame(tick);else el.textContent=target.toLocaleString();
  };
  requestAnimationFrame(tick);
}
function runCounters(){document.querySelectorAll('[data-count]').forEach(el=>countUp(el,parseInt(el.dataset.count),900));}

// ════════════════════════════════════════════════════════════════
// §30 KEYBOARD  —  键盘 / 点击关闭
// ════════════════════════════════════════════════════════════════
document.getElementById('l-pwd').addEventListener('keydown',e=>{if(e.key==='Enter')doLogin();});
document.getElementById('login-overlay').addEventListener('click',function(e){if(e.target===this)closeLogin();});
document.getElementById('new-task-overlay').addEventListener('click',function(e){if(e.target===this)closeNewTask();});
document.getElementById('task-detail-overlay').addEventListener('click',function(e){if(e.target===this)closeTaskDetail();});
document.getElementById('cost-tasks-overlay').addEventListener('click',function(e){if(e.target===this)closeCostTasks();});
document.getElementById('ab-detail-overlay').addEventListener('click',function(e){if(e.target===this)closeAbDetail();});
document.getElementById('health-config-overlay').addEventListener('click',function(e){if(e.target===this)closeHealthConfig();});
function toggleNotifPanel(e){
  e.stopPropagation();
  const panel=document.getElementById('notif-panel');
  if(panel)panel.classList.toggle('open');
}
document.addEventListener('click',e=>{
  const panel=document.getElementById('notif-panel');
  if(panel&&panel.classList.contains('open')&&!panel.contains(e.target))panel.classList.remove('open');
});

// ════════════════════════════════════════════════════════════════
// §31 GRID INIT  —  仪表盘网格初始化
// ════════════════════════════════════════════════════════════════
function initChartsGrid(){
  localStorage.removeItem('wb-grid-layout');
  const grid=document.getElementById('charts-grid');
  if(window.ResizeObserver&&grid){
    new ResizeObserver(()=>{Object.values(charts).forEach(ch=>{if(ch)ch.resize();});})
      .observe(grid);
  }
  window.addEventListener('resize',()=>{
    Object.values(charts).forEach(ch=>{if(ch)ch.resize();});
  });
}

// ════════════════════════════════════════════════════════════════

// §32 INIT  —  启动入口
// ════════════════════════════════════════════════════════════════
restoreSession();
updateGuestVeil();
loadAll();
initChartsGrid();
(function restoreTab(){
  try{
    const s=localStorage.getItem('wb-tab');if(!s)return;
    const {name,idx}=JSON.parse(s);
    if(!name||name==='overview')return;
    // Guard: tab element must exist (avoids breakage when an old tab name lingers in localStorage)
    if(!document.getElementById('tab-'+name)){localStorage.removeItem('wb-tab');return;}
    // 成效分析（ability/score）仅 admin 可见，其他角色刷新时回总览
    if((name==='ability'||name==='score')&&currentUser?.role!=='admin'){
      localStorage.removeItem('wb-tab');return;
    }
    // 提示词模板仅超级管理员可见
    if(name==='prompts'&&!(currentUser?.team_id==null&&currentUser?.role==='admin')){
      localStorage.removeItem('wb-tab');return;
    }
    const navIdx=(name==='score'||name==='ability')?3:idx;
    switchTab(name,navIdx);setMobileTab(navIdx);
  }catch(e){}
})();
function toggleSidebar(){
  const c=document.body.classList.toggle('sidebar-collapsed');
  document.querySelector('header').classList.toggle('collapsed',c);
  document.getElementById('sidebar-tab').textContent=c?'›':'‹';
  localStorage.setItem('sb-col',c?'1':'');
}
function toggleMobileDrawer(){document.body.classList.toggle('mobile-drawer-open');}
function closeMobileDrawer(){document.body.classList.remove('mobile-drawer-open');}
function setMobileTab(idx){
  document.querySelectorAll('.mbnav-btn').forEach((b,i)=>b.classList.toggle('active',i===idx));
  closeMobileDrawer();
}
(function syncMobileUser(){
  const btn=document.getElementById('mobile-user-btn');
  const av=document.getElementById('user-av');
  if(btn&&av){const t=av.textContent;if(t&&t!=='?')btn.textContent=t;}
  const orig=window.renderAll;
  window.renderAll=function(){if(orig)orig.apply(this,arguments);const av2=document.getElementById('user-av');if(btn&&av2&&av2.textContent!=='?')btn.textContent=av2.textContent;};
})();
// Sidebar collapse legacy (top-nav redesign no longer collapsible) — clear stale state
localStorage.removeItem('sb-col');
document.body.classList.remove('sidebar-collapsed');
const _hdr=document.querySelector('header');if(_hdr)_hdr.classList.remove('collapsed');