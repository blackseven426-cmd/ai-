/* ════════════════════════════════════════════════════════════════
 * AI 中台 · app.js
 * ----------------------------------------------------------------
 * 目录：
 *   §0  CONFIG          常量与字典
 *   §1  STATE           全局状态变量
 *   §2  API             Supabase / COS 网络层
 *   §3  UTILS           工具函数（esc / fmt / 健康度 / 导出辅助 ...）
 *   §4  DATA LOAD       初始数据加载
 *   §5  TEAM HELPERS    团队权限与切换
 *   §6  STATS           顶部统计与筛选
 *   §7  PRODUCT OVERVIEW 产品账户卡片
 *   §8  ACTIVITY FEED   动态流
 *   §9  NOTIFICATIONS   通知中心
 *   §10 TASKS           任务列表渲染、筛选、卡片
 *   §11 TASK DETAIL     任务详情弹窗
 *   §12 NEW TASK        新建任务表单
 *   §13 CSV IMPORT      成片批量导入
 *   §14 EXPORT          任务报表导出
 *   §15 COST SYNC       云管家消耗 / 成交同步
 *   §16 CREDITS         积分增减
 *   §17 LOG TABLE       操作记录表
 *   §18 AUTH            登录 / 登出 / 会话
 *   §19 TEAM MGMT       团队管理（超管）
 *   §20 USER MGMT       人员管理（管理员）
 *   §21 CHARTS          各图表绘制
 *   §22 HEALTH CONFIG   健康度阈值配置
 *   §23 SCORE           工作量评分
 *   §24 ABILITY         能力画像
 *   §25 INSIGHT FALLBACK AI 洞察解析兜底
 *   §26 OP LOG          操作日志查看
 *   §27 TAB SWITCH      Tab 切换
 *   §28 THEME           主题切换
 *   §29 COUNTER         数字滚动动画
 *   §30 KEYBOARD        键盘 / 点击关闭
 *   §31 GRID INIT       仪表盘网格初始化
 *   §32 INIT            启动入口
 * ════════════════════════════════════════════════════════════════ */


// ════════════════════════════════════════════════════════════════
// §0  CONFIG  —  常量与字典
// ════════════════════════════════════════════════════════════════
const SB_URL='https://fbnlqvhavihntmxtvxdh.supabase.co';
const SB_KEY='sb_publishable_iCBVoZXLihRGngzNd-k5fw_kK4D-VYM';
const COS_BUCKET='kans-5-team-1436158907';
const COS_REGION='ap-shanghai';
const COS_SECRET_ID='';
const COS_SECRET_KEY='';
const PF={jiemeng:'即梦',tapnow:'tapnow',cloud:'云管家'};
// 渠道（抖音 / 视频号）字典
const CHANNEL={douyin:'抖音',wechat:'视频号'};
function channelLabel(c){return CHANNEL[c]||'抖音';}
// 产品 → 渠道：优先读 cachedAccounts 里的 channel 字段（数据库驱动，可在积分管理 UI 修改）
function defaultChannelOf(product){
  if(!product)return 'douyin';
  const a=(typeof cachedAccounts!=='undefined'?cachedAccounts:[]).find(x=>x.name===product);
  return a?.channel||'douyin';
}
const OVERVIEW_ARCHIVE_COVER_ENABLED=false;
const DL={t0:'t0 困难',t1:'t1 高级',t2:'t2 中级',t3:'t3 初级'};
const DC={t0:'bd-t0',t1:'bd-t1',t2:'bd-t2',t3:'bd-t3'};
const HEALTH_KEY='wb-health-thresholds';
const DEFAULT_HEALTH={high:1.5,mid:1};
const TASKS_PER_PAGE=48;
const AUTO_ASSIGN_TEAM_ID=1;
const AUTO_ASSIGN_DEFAULT_DAYS=7;


// ════════════════════════════════════════════════════════════════
// §1  STATE  —  全局状态变量
// ════════════════════════════════════════════════════════════════
// --- 用户与数据缓存 ---
let currentUser=null;
let cachedAccounts=[];
let cachedTasks=[];
let cachedUsers=[];
let cachedLogs=[];
let cachedNotifications=[];
let cachedTeams=[];
let cachedFollowUps=[];
let cachedPlatformQuota=64700;
let cachedQuickTags=['画面不够吸睛','文案稍弱','节奏偏慢','产品呈现不清晰','转化点不明确','无明显问题'];
let cachedDeepseekKey='';

// --- 筛选状态 ---
let currentTeamFilter=(()=>{
  const v=localStorage.getItem('wb-team');
  if(v==null||v==='')return null;
  const n=parseInt(v);
  return isNaN(n)?null:n;
})();
let taskFilter='all';
let costDateRange='all';
let costDateStart='';
let costDateEnd='';
let dateFilter='all';
let dateStart='';
let dateEnd='';
let adminPersonFilter='';
let adminKindFilter='';
let channelFilter=''; // '' | 'douyin' | 'wechat'
let abPersonFilter='all';
let abTimeDim='all';
let abTimePeriod='';
let logDateFilter='all';
let logDateStart='';
let logDateEnd='';
let searchQuery='';
let taskPage=0;
let _autoAssignDays=AUTO_ASSIGN_DEFAULT_DAYS;
let _autoAssignPlan=[];   // [{task, candidateId, skipped, reason, stats}]
let _autoAssignExcluded=new Set(); // 本次面板中排除的 uid
let chartDateFilters={
  status:{range:'all',start:'',end:''},
  members:{range:'all',start:'',end:''},
  products:{range:'all',start:'',end:''},
  memberCost:{range:'all',start:'',end:''},
  workload:{range:'all',start:'',end:''},
  difficulty:{range:'all',start:'',end:''},
};

// --- 图表与通知缓存 ---
let charts={};
let ci={tasks:false,credits:false,trend:false};
let notifTimer=null;
let lastNotifId=0;

// --- 其他 ---
const _insightCache={};
let _sumInsightMap={};let _sumInsightCounter=0;
let _clickTimer=null;
let _cosClient=null;


// ════════════════════════════════════════════════════════════════
// §2  API  —  Supabase / COS 网络层
// ════════════════════════════════════════════════════════════════
const sbH={'apikey':SB_KEY,'Authorization':'Bearer '+SB_KEY,'Content-Type':'application/json'};
function getAuthToken(){return sessionStorage.getItem('wb-token')||null;}
async function sbGet(t,p=''){const r=await fetch(SB_URL+'/rest/v1/'+t+p,{headers:sbH});return r.json();}
async function sbRpc(fn,body={},noToken){
  const t=getAuthToken();
  if(t&&!noToken&&body.p_token===undefined)body.p_token=t;
  const r=await fetch(SB_URL+'/rest/v1/rpc/'+fn,{method:'POST',headers:sbH,body:JSON.stringify(body)});
  if(!r.ok){
    const txt=await r.text();
    if(r.status===400&&/unauthenticated/i.test(txt)){sessionStorage.removeItem('wb-token');sessionStorage.removeItem('wb-user');}
    throw new Error(fn+' 失败('+r.status+')：'+txt);
  }
  if(r.status===204||r.headers.get('content-length')==='0')return null;
  return r.json();
}
async function sbRpcAll(fn,body={}){
  const PAGE=500,all=[],seenIds=new Set();
  let p_offset=0;
  for(let guard=0;guard<100;guard++){
    const page=await sbRpc(fn,{...body,p_limit:PAGE,p_offset});
    if(!Array.isArray(page)||!page.length)break;
    if(page[0]?.id!=null&&seenIds.has(page[0].id))break;
    page.forEach(row=>{if(row?.id!=null)seenIds.add(row.id);});
    all.push(...page);
    if(page.length<PAGE)break;
    p_offset+=page.length;
  }
  return all;
}
function opLog(action,targetType,targetId,targetName,detail){
  sbRpc('op_log_create',{p_action:action,p_target_type:targetType||null,p_target_id:String(targetId||''),p_target_name:targetName||'',p_detail:detail||{}}).catch(()=>{});
}
function getCOS(){if(!_cosClient)_cosClient=new COS({SecretId:COS_SECRET_ID,SecretKey:COS_SECRET_KEY});return _cosClient;}
async function uploadCOSFile(path,file,onProgress){
  return new Promise((resolve,reject)=>{
    getCOS().putObject({Bucket:COS_BUCKET,Region:COS_REGION,Key:path,Body:file,onProgress:onProgress||null},
      (err,data)=>{if(err)reject(err);else resolve('https://'+COS_BUCKET+'.cos.'+COS_REGION+'.myqcloud.com/'+path);});
  });
}


// ════════════════════════════════════════════════════════════════
// §3  UTILS  —  工具函数
// ════════════════════════════════════════════════════════════════
// --- DOM / 转义 ---
function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function setLoad(on){const b=document.getElementById('loading-bar');b.className=on?'active':'';}

// --- 时间日期 ---
function fmtTime(dt){
  const now=new Date(),diff=now-dt;
  if(diff<60000)return '刚刚';
  if(diff<3600000)return Math.floor(diff/60000)+'分钟前';
  if(diff<86400000)return Math.floor(diff/3600000)+'小时前';
  if(diff<172800000)return '昨天';
  return (dt.getMonth()+1)+'/'+(dt.getDate());
}
function fmtDateTime(dt){
  return (dt.getMonth()+1)+'/'+(dt.getDate())+' '+String(dt.getHours()).padStart(2,'0')+':'+String(dt.getMinutes()).padStart(2,'0');
}
function fmtShortDate(v){
  if(!v)return '—';
  const dt=new Date(String(v).includes('T')?v:v+'T00:00:00');
  if(isNaN(dt))return '—';
  return (dt.getMonth()+1)+'/'+dt.getDate();
}
function fmtExportDate(v){
  if(!v)return '';
  const dt=new Date(String(v).includes('T')?v:v+'T00:00:00');
  if(isNaN(dt))return '';
  return dateKey(dt);
}
function dateKey(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}

// --- 任务通用 ---
function taskQty(t){return Math.max(1,parseInt(t.quantity)||1);}
function parseTaskUrls(raw){if(!raw)return[];try{const p=JSON.parse(raw);if(Array.isArray(p))return p;}catch(e){}return[raw];}
function getTaskStatForRange(task,range,rangeStart,rangeEnd){
  range=range??costDateRange;
  rangeStart=rangeStart??costDateStart;
  rangeEnd=rangeEnd??costDateEnd;
  const full={cost:Number(task.stat_cost??0),pay:Number(task.pay_amount??0)};
  if(!task.stat_date_map||range==='all')return full;
  let dm;try{dm=JSON.parse(task.stat_date_map);}catch(e){return full;}
  const daily=dm.daily||{};
  const today=new Date();const todayStr=dateKey(today);
  let start,end;
  if(range==='today'){start=end=todayStr;}
  else if(range==='7d'){end=todayStr;start=dateKey(new Date(today.getFullYear(),today.getMonth(),today.getDate()-6));}
  else if(range==='30d'){end=todayStr;start=dateKey(new Date(today.getFullYear(),today.getMonth(),today.getDate()-29));}
  else if(range==='specific'){
    if(!rangeStart&&!rangeEnd)return full;
    start=rangeStart||'2020-01-01';end=rangeEnd||todayStr;
  }else return full;
  let cost=0,pay=0;
  for(const [date,d] of Object.entries(daily)){if(date>=start&&date<=end){cost+=d.cost??0;pay+=d.pay??0;}}
  return{cost,pay};
}
function taskAttachmentHtml(task){
  if(!task.attachment_url)return '';
  const url=esc(task.attachment_url);
  if(task.attachment_type==='image')return `<div class="task-attachment"><img src="${url}" alt="任务附件"></div>`;
  if(task.attachment_type==='video')return `<div class="task-attachment"><video src="${url}" controls preload="metadata"></video></div>`;
  return `<div class="task-attachment"><a href="${url}" target="_blank" rel="noopener">查看附件</a></div>`;
}
function taskBoardTitle(task){
  return [task.name,task.product,task.material_type,task.task_kind].filter(Boolean).join('——');
}
function materialNameFromLogs(task,logs){
  const suffix=' / '+task.name;
  const log=(logs||[]).find(l=>l.type==='扣除'&&l.note&&String(l.note).endsWith(suffix));
  if(!log)return '';
  return String(log.note).split(' / ')[0]||'';
}
function taskCreditCostFromLogs(task,logs=cachedLogs){
  const suffix=' / '+task.name;
  const log=(logs||[]).find(l=>
    l.type==='扣除'&&
    l.note&&
    String(l.note).endsWith(suffix)&&
    (!task.product||l.name===task.product)
  );
  return Number(log?.delta||task.credit_cost||0);
}
function taskCountByStatus(list,status){return list.filter(t=>t.status===status).length;}
function orderCountByStatus(list,status){return list.filter(t=>t.status===status).reduce((s,t)=>s+taskQty(t),0);}

// --- 健康度 ---
function getHealthThresholds(){try{return {...DEFAULT_HEALTH,...JSON.parse(localStorage.getItem(HEALTH_KEY)||'{}')};}catch(e){return {...DEFAULT_HEALTH};}}
function getHealthStatus(roi){
  const h=getHealthThresholds();
  if(!Number.isFinite(roi))return null;
  return roi>=h.high?'green':roi>=h.mid?'mid':'red';
}
function getHealthClass(roi){const s=getHealthStatus(roi);return s==='green'?'hb-green':s==='mid'?'hb-yellow':s==='red'?'hb-red':'';}
function getHealthLabel(roi){const s=getHealthStatus(roi);return s==='green'?'健康':s==='mid'?'及格':s==='red'?'不健康':'无数据';}
function getHealthBadge(roi){const cls=getHealthClass(roi);return cls?`<span class="health-badge ${cls}">${getHealthLabel(roi)}</span>`:'';}

// --- 导出辅助 ---
function exportStatusLabel(s){
  return s==='pending'?'待分配':s==='inprogress'?'制作中':s==='done'?'已完成':(s||'');
}
function exportProgress(s){
  if(s==='done')return 1;
  if(s==='inprogress')return 0.5;
  return 0;
}
function csvCell(v){
  const s=v==null?'':String(v);
  return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
}

// ════════════════════════════════════════════════════════════════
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
// §6  STATS  —  顶部统计与筛选
// ════════════════════════════════════════════════════════════════
function renderStats(){
  const totalUsed=cachedAccounts.reduce((s,a)=>s+(a.quota-a.remain),0);
  const totalAssigned=cachedAccounts.reduce((s,a)=>s+a.quota,0);
  const pq=getCurrentTeamQuota();
  const unassigned=pq-totalAssigned;
  sv('stat-c-total',pq);
  sv('stat-c-assigned',totalAssigned);
  sv('stat-c-unassigned',unassigned);
  sv('stat-c-used',totalUsed);
  const pqEl=document.getElementById('platform-quota');
  if(pqEl&&!pqEl.value)pqEl.value=pq;
}
function sv(id,val){const el=document.getElementById(id);if(el){el.dataset.count=val;el.textContent=val.toLocaleString();}}

let editorMyOrders=false;
function toggleMyOrders(){
  editorMyOrders=!editorMyOrders;
  taskPage=0;
  const btn=document.getElementById('my-orders-btn');
  if(btn)btn.classList.toggle('on',editorMyOrders);
  renderTasks();updatePipeCounts();
}
function setAdminPersonFilter(val){
  adminPersonFilter=val;
  taskPage=0;
  renderTasks();updatePipeCounts();
}
function setAdminKindFilter(val){
  adminKindFilter=val;
  taskPage=0;
  document.querySelectorAll('.kind-filter-chips .chip').forEach(b=>{
    b.classList.toggle('on',(b.dataset.kind||'')===(val||''));
  });
  renderTasks();updatePipeCounts();refreshCharts();
  if(document.getElementById('tab-score')?.classList.contains('active'))renderScoreTable();
  if(document.getElementById('tab-ability')?.classList.contains('active'))renderAbilityTab();
}
function setChannelFilter(val){
  channelFilter=val;
  taskPage=0;
  document.querySelectorAll('.channel-filter-chips .chip').forEach(b=>{
    b.classList.toggle('on',(b.dataset.channel||'')===(val||''));
  });
  renderAll();
  if(document.getElementById('tab-score')?.classList.contains('active'))renderScoreTable();
  if(document.getElementById('tab-ability')?.classList.contains('active'))renderAbilityTab();
}
function editorScope(list){
  if(currentUser?.role!=='editor'||!editorMyOrders)return list;
  return list.filter(t=>t.orderer===currentUser.display_name);
}
let adminProductFilter='';
function setAdminProductFilter(val){
  adminProductFilter=val;
  taskPage=0;
  renderTasks();updatePipeCounts();
}
function populateAdminProductFilter(){
  const sel=document.getElementById('admin-product-filter');
  if(!sel)return;
  const cur=sel.value;
  sel.innerHTML='<option value="">全部账号</option>'+
    cachedAccounts.map(a=>`<option value="${esc(a.name)}">${esc(a.name)}</option>`).join('');
  sel.value=cur;
}
function populateAdminPersonFilter(){
  const sel=document.getElementById('admin-person-filter');
  if(!sel)return;
  const cur=sel.value;
  sel.innerHTML='<option value="">全部人员</option>'+
    cachedUsers.filter(u=>u.role==='member').map(u=>`<option value="${u.id}">${esc(u.display_name)}</option>`).join('');
  sel.value=cur;
}
function applyBoardFilters(list){
  list=editorScope(list);
  if(adminKindFilter)list=list.filter(t=>t.task_kind===adminKindFilter);
  if(channelFilter)list=list.filter(t=>(t.channel||'douyin')===channelFilter);
  if(adminProductFilter)list=list.filter(t=>t.product===adminProductFilter);
  if(adminPersonFilter)list=list.filter(t=>String(t.assignee?.id||'')===String(adminPersonFilter));
  return list;
}
function updatePipeCounts(){
  const scoped=applyBoardFilters(filterTasksBase(tasksWithFollowUps()));
  const unassigned=scoped.filter(t=>t.status==='pending'&&!t.assignee);
  const readyto=scoped.filter(t=>t.status==='pending'&&t.assignee);
  const p=unassigned.reduce((s,t)=>s+taskQty(t),0);
  const r=readyto.reduce((s,t)=>s+taskQty(t),0);
  const i=orderCountByStatus(scoped,'inprogress');
  const d=orderCountByStatus(scoped,'done');
  const pt=unassigned.length;
  const rt=readyto.length;
  const it=taskCountByStatus(scoped,'inprogress');
  const dt=taskCountByStatus(scoped,'done');
  document.getElementById('pipe-pending').textContent=p;
  document.getElementById('pipe-readyto').textContent=r;
  document.getElementById('pipe-inprog').textContent=i;
  document.getElementById('pipe-done').textContent=d;
  document.getElementById('pipe-pending-sub').innerHTML=`<strong>${pt}</strong> 个任务`;
  document.getElementById('pipe-readyto-sub').innerHTML=`<strong>${rt}</strong> 个任务`;
  document.getElementById('pipe-inprog-sub').innerHTML=`<strong>${it}</strong> 个任务`;
  document.getElementById('pipe-done-sub').innerHTML=`<strong>${dt}</strong> 个任务`;
}

// ════════════════════════════════════════════════════════════════
// §7  PRODUCT OVERVIEW  —  产品账户卡片
// ════════════════════════════════════════════════════════════════
function renderProdGrid(){
  const isAdmin=canAdminEdit();
  const cards=cachedAccounts.map((p,i)=>{
    const used=Math.max(0,p.quota-p.remain);
    const pct=p.quota>0?Math.max(0,p.remain/p.quota*100):0;
    const cls=pct<20?'prog-lo':pct<45?'prog-mid':'prog-hi';
    const ringColor=pct<20?'#F05656':pct<45?'#F5A623':'#22D47A';
    const circ=226.2;
    const offset=(circ*(1-pct/100)).toFixed(2);
    const periodCost=getPeriodCost(p.name);
    const usedLabel=periodCost!=null?'期间消耗':'已用';
    const usedVal=periodCost!=null?periodCost:used;
    const _ch=p.channel||'douyin';
    return `<div class="quota-card" style="opacity:0;animation:fadeUp .4s ${i*55}ms ease both">
      <div class="qc-head">
        <div class="qc-name">${esc(p.name)}</div>
        ${isAdmin?`<div style="display:flex;gap:4px;flex-shrink:0">
          <button class="quota-edit-btn" onclick="openEditAccount(${p.id})" title="编辑">✎</button>
          <button class="quota-edit-btn quota-del-btn" onclick="deleteAccount(${p.id})" title="删除">×</button>
        </div>`:''}
      </div>
      <div style="margin:-4px 0 8px"><span class="tk-chip ch-${_ch}" style="font-size:10px;height:16px;padding:0 6px">${esc(channelLabel(_ch))}</span></div>
      <div class="qc-ring-wrap">
        <svg viewBox="0 0 88 88" class="qc-svg">
          <circle class="qc-ring-bg" cx="44" cy="44" r="36"/>
          <circle class="qc-ring-fill ${cls}" cx="44" cy="44" r="36" data-offset="${offset}" style="stroke-dashoffset:${circ}"/>
        </svg>
        <div class="qc-center">
          <div class="qc-pct" style="color:${ringColor}">${pct.toFixed(0)}<span style="font-size:11px;font-weight:600">%</span></div>
          <div class="qc-sub">剩余</div>
        </div>
      </div>
      <div class="qc-stats">
        <div class="qc-stat"><div class="qc-stat-lbl">初始</div><div class="qc-stat-val">${p.quota.toLocaleString()}</div></div>
        <div class="qc-stat"><div class="qc-stat-lbl">剩余</div><div class="qc-stat-val" style="color:${ringColor}">${p.remain.toLocaleString()}</div></div>
        <div class="qc-stat"><div class="qc-stat-lbl">${usedLabel}</div><div class="qc-stat-val" style="${periodCost!=null?'color:var(--red)':''}">${usedVal.toLocaleString()}</div></div>
      </div>
      ${isAdmin?`<div style="margin-top:12px;border-top:1px solid var(--sep2);padding-top:12px">
        <div id="qc-add-form-${p.id}" style="display:none;margin-bottom:8px">
          <input class="fi" type="number" id="qc-pts-${p.id}" placeholder="增加积分数" min="1" style="font-size:12px;padding:7px 10px;margin-bottom:6px">
          <input class="fi" type="text" id="qc-note-${p.id}" placeholder="备注（可选）" style="font-size:12px;padding:7px 10px;margin-bottom:8px">
          <button onclick="addCreditsInline(${p.id})" style="width:100%;padding:7px;border-radius:8px;border:none;background:var(--green);color:#fff;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">确认增加</button>
        </div>
        <button onclick="toggleQcAdd(${p.id})" id="qc-add-btn-${p.id}" style="width:100%;padding:7px;border-radius:8px;border:1px dashed var(--sep2);background:transparent;color:var(--t3);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;transition:all .15s">＋ 增加积分</button>
      </div>`:''}
    </div>`;
  });
  // 管理员视角末尾追加"新增产品"虚线卡片
  if(isAdmin){
    cards.push(`<div class="quota-card quota-card-add" onclick="openNewAccount()" title="新增产品账号">
      <div class="qc-add-inner">
        <div class="qc-add-plus">+</div>
        <div class="qc-add-label">新增产品</div>
      </div>
    </div>`);
  }
  document.getElementById('prod-grid').innerHTML=cards.join('');
  animateProds('prod-grid');
}

let editingAccountId=null;
function openEditAccount(id){
  const p=cachedAccounts.find(a=>a.id===id);
  if(!p)return;
  editingAccountId=id;
  document.getElementById('ea-modal-title').textContent='编辑产品账号';
  document.getElementById('ea-name').value=p.name;
  document.getElementById('ea-channel').value=p.channel||'douyin';
  document.getElementById('ea-quota').value=p.quota;
  document.getElementById('ea-remain').value=p.remain;
  document.getElementById('ea-err').textContent='';
  document.getElementById('edit-account-overlay').classList.add('show');
}
function openNewAccount(){
  const reason=whyCannotEditCurrent();
  if(reason){showToast(reason,'#f59e0b');return;}
  editingAccountId=null;
  document.getElementById('ea-modal-title').textContent='新增产品账号';
  document.getElementById('ea-name').value='';
  document.getElementById('ea-channel').value='douyin';
  document.getElementById('ea-quota').value='';
  document.getElementById('ea-remain').value='';
  document.getElementById('ea-err').textContent='';
  document.getElementById('edit-account-overlay').classList.add('show');
  setTimeout(()=>document.getElementById('ea-name').focus(),100);
}
function closeEditAccount(){
  document.getElementById('edit-account-overlay').classList.remove('show');
  editingAccountId=null;
}
async function saveEditAccount(){
  const name=document.getElementById('ea-name').value.trim();
  const channel=document.getElementById('ea-channel').value||'douyin';
  const quota=parseInt(document.getElementById('ea-quota').value);
  const remain=parseInt(document.getElementById('ea-remain').value);
  const errEl=document.getElementById('ea-err');
  if(!name){errEl.textContent='产品名称不能为空';return;}
  if(isNaN(quota)||quota<0){errEl.textContent='初始积分需为非负整数';return;}
  if(isNaN(remain)||remain<0){errEl.textContent='剩余积分需为非负整数';return;}
  setLoad(true);
  try{
    if(editingAccountId==null){
      // 新建
      const teamId=getEffectiveTeamId();
      const created=await sbRpc('account_upsert',{p_name:name,p_quota:quota,p_remain:remain,p_team_id:teamId});
      if(created&&created.id){
        cachedAccounts.push(created);
        // 渠道单独写一次（account_upsert 不接受 p_channel）
        try{await sbRpc('account_set_channel',{p_id:created.id,p_channel:channel},true);created.channel=channel;}catch(e){
          errEl.textContent='产品已创建，但渠道保存失败：'+(e?.message||'请手动编辑渠道');
          renderProdGrid();setLoad(false);return;
        }
      }
      opLog('新建产品','account',String(created?.id||''),name,{quota,channel});
    }else{
      const p=cachedAccounts.find(a=>a.id===editingAccountId);
      if(!p)return;
      const oldName=p.name;
      const oldCh=p.channel||'douyin';
      await sbRpc('account_upsert',{p_id:p.id,p_name:name,p_quota:quota,p_remain:remain});
      p.name=name;p.quota=quota;p.remain=remain;
      if(channel!==oldCh){
        try{await sbRpc('account_set_channel',{p_id:p.id,p_channel:channel},true);p.channel=channel;}catch(e){
          errEl.textContent='渠道保存失败：'+(e?.message||'');
          setLoad(false);return;
        }
      }
      opLog('修改产品','account',String(editingAccountId),name,{quota,remain,channel});
      // 改名时同步更新引用此产品的本地任务缓存（避免列表显示错位）
      if(oldName!==name){
        cachedTasks.forEach(t=>{if(t.product===oldName)t.product=name;});
      }
    }
    closeEditAccount();
    renderProdGrid();
    refreshCharts();
    renderCreditsSelects();
    renderTasks();
  }catch(e){errEl.textContent='保存失败：'+(e?.message||'请重试').split('：').pop();}
  finally{setLoad(false);}
}
async function deleteAccount(id){
  const p=cachedAccounts.find(a=>a.id===id);
  if(!p)return;
  const refCount=cachedTasks.filter(t=>t.product===p.name).length;
  const msg=refCount>0
    ? `「${p.name}」当前被 ${refCount} 个任务引用为所属项目。删除后这些任务的所属项目将变为空，但任务本身不会删除。\n\n确定删除？`
    : `确定删除产品账号「${p.name}」？`;
  if(!confirm(msg))return;
  setLoad(true);
  try{
    await sbRpc('account_delete',{p_id:id});
    opLog('删除产品','account',String(id),p.name);
    cachedAccounts=cachedAccounts.filter(a=>a.id!==id);
    renderProdGrid();
    refreshCharts();
    renderCreditsSelects();
    showToast('已删除「'+p.name+'」');
  }catch(e){
    alert('删除失败：'+(e?.message||e));
  }finally{setLoad(false);}
}

function animateProds(cid){
  setTimeout(()=>{
    document.querySelectorAll('#'+cid+' .qc-ring-fill').forEach(el=>{el.style.strokeDashoffset=el.dataset.offset;});
  },80);
}

// ── 近 N 天分配负荷（默认 7 天）：按当前团队 member 聚合任务数 / 产品 / 难度
function computeRecentAssignLoad(days){
  const d=days||7;
  const cutoff=Date.now()-d*86400000;
  const tid=getEffectiveTeamId();
  const members=cachedUsers.filter(u=>u.role==='member'&&(tid==null||u.team_id===tid));
  const map=new Map(members.map(u=>[u.id,{user:u,total:0,products:{},difficulties:{}}]));
  for(const t of cachedTasks){
    if(!t.assignee_id||!t.due_date)continue;
    if(tid!=null&&t.team_id!=null&&t.team_id!==tid)continue;
    if(new Date(t.due_date).getTime()<cutoff)continue;
    const row=map.get(t.assignee_id);
    if(!row)continue;
    row.total++;
    if(t.product)row.products[t.product]=(row.products[t.product]||0)+1;
    if(t.difficulty)row.difficulties[t.difficulty]=(row.difficulties[t.difficulty]||0)+1;
  }
  return [...map.values()].sort((a,b)=>b.total-a.total);
}
function renderAssignLoadPanel(){
  const box=document.getElementById('assign-load-list');
  if(!box)return;
  const rows=computeRecentAssignLoad(7).filter(r=>r.total>0);
  if(!rows.length){
    box.innerHTML='<div class="empty-state" style="padding:16px">近7天内无截止任务</div>';
    return;
  }
  const max=Math.max(1,...rows.map(r=>r.total));
  box.innerHTML=rows.map(r=>{
    const u=r.user;
    const heat=max>0?r.total/max:0;
    const color=r.total===0?'var(--t3)':heat>=0.75?'var(--red)':heat>=0.5?'#F5A623':'var(--green)';
    const prods=Object.entries(r.products).sort((a,b)=>b[1]-a[1]);
    const shown=prods.slice(0,3);
    const more=prods.length-3;
    const prodHtml=shown.length
      ? shown.map(([p,c])=>`<span class="alp-tag">${esc(p)} ×${c}</span>`).join('')+(more>0?`<span class="alp-tag alp-more">+${more}</span>`:'')
      : '<span class="alp-empty">—</span>';
    const diffEntries=Object.entries(r.difficulties).sort((a,b)=>a[0].localeCompare(b[0]));
    const diffHtml=diffEntries.length
      ? diffEntries.map(([d,c])=>`<span class="alp-diff alp-diff-${d}">${esc((DL[d]||d).replace(/^t\d\s*/,''))} ×${c}</span>`).join('')
      : '<span class="alp-empty">—</span>';
    return `<div class="alp-row">
      <div class="alp-name"><span class="alp-dot" style="background:${esc(u.color||'#7A8599')}"></span>${esc(u.display_name)}</div>
      <div class="alp-total" style="color:${color}">${r.total} 任务</div>
      <div class="alp-prods">${prodHtml}</div>
      <div class="alp-diffs">${diffHtml}</div>
    </div>`;
  }).join('');
}

// ── 自动分配（仅 team_id=AUTO_ASSIGN_TEAM_ID 试行） ────────────────────
function isAutoAssignTeam(){
  // 只要当前视图过滤的是 team 1 就启用（超管查看 team 1 时也能用）
  return getEffectiveTeamId()===AUTO_ASSIGN_TEAM_ID;
}
function autoAssignCandidates(){
  return cachedUsers.filter(u=>u.role==='member'&&u.team_id===AUTO_ASSIGN_TEAM_ID&&!_autoAssignExcluded.has(u.id));
}
// 所有统计指标都按 task_kind 过滤：素材和成片的负载彼此独立
// - currentLoad：当前手头同 kind 的未完成任务条数（status != 'done'）
// - productCount：近 N 天该产品下同 kind 的已分配条数
// - kindScore：近 N 天该产品下同 kind 的 done 评分总和（仅素材有意义，但成片也按同套规则统计）
// extraCounts: Map<uid, {loadByKind:Map<kind,int>, productCountsByKind:Map<kind,Map<product,int>>}>
function autoAssignStats(product,taskKind,days,extraCounts){
  const cands=autoAssignCandidates();
  const cutoff=Date.now()-days*86400000;
  const rules=getScoreRules();
  const stats=new Map(cands.map(u=>[u.id,{currentLoad:0,productCount:0,materialScore:0}]));
  for(const t of cachedTasks){
    if(!t.assignee_id||!stats.has(t.assignee_id))continue;
    // 关键：所有统计只看同 task_kind 的任务
    if(taskKind&&t.task_kind!==taskKind)continue;
    const s=stats.get(t.assignee_id);
    if(t.status!=='done')s.currentLoad+=taskQty(t);
    if(!product||t.product!==product)continue;
    const dueTs=t.due_date?new Date(t.due_date).getTime():null;
    if(dueTs==null||dueTs<cutoff)continue;
    s.productCount+=taskQty(t);
    if(t.status==='done')
      s.materialScore+=taskQty(t)*(rules[t.difficulty]??0);
  }
  if(extraCounts)for(const [uid,info] of extraCounts){
    if(!stats.has(uid))continue;
    const s=stats.get(uid);
    s.currentLoad+=(info.loadByKind?.get(taskKind)||0);
    if(product){
      const pc=info.productCountsByKind?.get(taskKind);
      if(pc)s.productCount+=(pc.get(product)||0);
    }
  }
  return {cands,stats};
}
function pickAutoAssignee(product,taskKind,days,extraCounts){
  const {cands,stats}=autoAssignStats(product,taskKind,days,extraCounts);
  if(!cands.length)return {userId:null,reason:'当前团队无可分配成员',stats:null};
  if(!taskKind)return {userId:null,reason:'未填写任务分类，跳过',stats:null};
  if(!product)return {userId:null,reason:'未填写产品，跳过',stats:null};
  const ranked=cands.slice().sort((a,b)=>{
    const sa=stats.get(a.id),sb=stats.get(b.id);
    // 1) 该 kind 下当前手头未完成最少 → 别压一个人
    if(sa.currentLoad!==sb.currentLoad)return sa.currentLoad-sb.currentLoad;
    // 2) 该 kind 下近 N 天该产品分配条数最少 → 照顾产品维度的均衡
    if(sa.productCount!==sb.productCount)return sa.productCount-sb.productCount;
    // 3) 该 kind 下该产品的 done 评分最少
    if(sa.materialScore!==sb.materialScore)return sa.materialScore-sb.materialScore;
    return a.id-b.id;
  });
  return {userId:ranked[0].id,reason:'',stats};
}
// 把一条已分配的任务累加到 extra 里（按 task_kind 嵌套）
function _autoAssignAccumulate(extra,uid,task){
  if(!uid)return;
  if(!extra.has(uid))extra.set(uid,{loadByKind:new Map(),productCountsByKind:new Map()});
  const info=extra.get(uid);
  const qty=taskQty(task);
  const kind=task.task_kind||'';
  info.loadByKind.set(kind,(info.loadByKind.get(kind)||0)+qty);
  if(task.product){
    if(!info.productCountsByKind.has(kind))info.productCountsByKind.set(kind,new Map());
    const pc=info.productCountsByKind.get(kind);
    pc.set(task.product,(pc.get(task.product)||0)+qty);
  }
}
// 看板批量预览：当前过滤范围内 pending + 未分配的任务
function planAutoAssign(days){
  const d=days||_autoAssignDays;
  let pool=filterTasksBase(cachedTasks).filter(t=>t.status==='pending'&&!t.assignee_id);
  // 按截止日期升序（近的先分），无截止日期排最后
  pool.sort((a,b)=>{
    const ad=a.due_date||'9999-99-99',bd=b.due_date||'9999-99-99';
    return ad.localeCompare(bd)||(new Date(a.created_at||0)-new Date(b.created_at||0));
  });
  const extra=new Map();
  return pool.map(t=>{
    const r=pickAutoAssignee(t.product,t.task_kind,d,extra);
    _autoAssignAccumulate(extra,r.userId,t);
    return {task:t,candidateId:r.userId,reason:r.reason,stats:r.stats};
  });
}
function toggleAutoAssignExclude(uid){
  if(_autoAssignExcluded.has(uid))_autoAssignExcluded.delete(uid);
  else _autoAssignExcluded.add(uid);
  _autoAssignPlan=planAutoAssign(_autoAssignDays);
  renderAutoAssignPanel();
}
function openAutoAssignPanel(){
  if(!isAutoAssignTeam()){showToast('自动分配仅在指定团队启用','#F5A623');return;}
  _autoAssignDays=AUTO_ASSIGN_DEFAULT_DAYS;
  _autoAssignExcluded=new Set();
  _autoAssignPlan=planAutoAssign(_autoAssignDays);
  document.getElementById('auto-assign-overlay').classList.add('show');
  renderAutoAssignPanel();
}
function closeAutoAssignPanel(){
  document.getElementById('auto-assign-overlay').classList.remove('show');
  _autoAssignPlan=[];
}
function setAutoAssignDays(d){
  _autoAssignDays=d;
  _autoAssignPlan=planAutoAssign(d);
  renderAutoAssignPanel();
}
function autoAssignSetUser(idx,uidStr){
  const p=_autoAssignPlan[idx];if(!p)return;
  p.candidateId=uidStr?parseInt(uidStr):null;
  p.reason=uidStr?'':'已取消';
  // 重新计算后续行（受 extra 影响）
  const extra=new Map();
  for(let i=0;i<=idx;i++){
    const row=_autoAssignPlan[i];
    _autoAssignAccumulate(extra,row.candidateId,row.task);
  }
  for(let i=idx+1;i<_autoAssignPlan.length;i++){
    const row=_autoAssignPlan[i];
    const r=pickAutoAssignee(row.task.product,row.task.task_kind,_autoAssignDays,extra);
    row.candidateId=r.userId;row.reason=r.reason;row.stats=r.stats;
    _autoAssignAccumulate(extra,r.userId,row.task);
  }
  renderAutoAssignPanel();
}
function renderAutoAssignPanel(){
  const days=_autoAssignDays;
  const cands=autoAssignCandidates();
  const userOpts=cands.map(u=>`<option value="${u.id}">${esc(u.display_name)}</option>`).join('');
  document.querySelectorAll('#auto-assign-overlay .aa-chip').forEach(b=>{
    b.classList.toggle('on',Number(b.dataset.d)===days);
  });
  const allMembers=cachedUsers.filter(u=>u.role==='member'&&u.team_id===AUTO_ASSIGN_TEAM_ID);
  const excRow=document.getElementById('aa-exclude-row');
  if(excRow){
    excRow.innerHTML='<span style="font-size:12px;color:var(--t3);font-weight:600;flex-shrink:0">去成片：</span>'+
      allMembers.map(u=>{
        const ex=_autoAssignExcluded.has(u.id);
        return `<button onclick="toggleAutoAssignExclude(${u.id})" style="padding:4px 10px;border-radius:20px;border:1px solid ${ex?'var(--red)':'var(--sep2)'};background:${ex?'var(--red-bg,rgba(220,53,53,.08))':'var(--bg2)'};color:${ex?'var(--red)':'var(--t2)'};font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;text-decoration:${ex?'line-through':'none'};transition:all .15s">${esc(u.display_name)}</button>`;
      }).join('');
  }
  const tbody=document.getElementById('auto-assign-tbody');
  if(!_autoAssignPlan.length){
    tbody.innerHTML='<tr><td colspan="5" style="padding:24px;text-align:center;color:var(--t3)">当前筛选范围内无未分配任务</td></tr>';
    document.getElementById('aa-summary').textContent='共 0 个任务';
    document.getElementById('aa-apply-btn').disabled=true;
    return;
  }
  const assignCount=_autoAssignPlan.filter(p=>p.candidateId).length;
  const skipCount=_autoAssignPlan.length-assignCount;
  document.getElementById('aa-summary').textContent=`共 ${_autoAssignPlan.length} 个任务 · 将分配 ${assignCount} · 跳过 ${skipCount}`;
  document.getElementById('aa-apply-btn').disabled=assignCount===0;
  tbody.innerHTML=_autoAssignPlan.map((p,idx)=>{
    const t=p.task;
    const stat=p.candidateId&&p.stats?p.stats.get(p.candidateId):null;
    const statText=stat?`手头 ${stat.currentLoad} · 本期 ${stat.productCount} 条 · 评分 ${stat.materialScore.toFixed(1)}`:'';
    return `<tr>
      <td><div style="font-weight:600;font-size:12.5px">${esc(t.name)}</div>
        <div style="font-size:11px;color:var(--t3);margin-top:2px">
          ${t.task_kind?`<span class="aa-kind aa-kind-${t.task_kind==='成片'?'film':'mat'}">${esc(t.task_kind)}</span> `:''}
          ${t.difficulty?esc(DL[t.difficulty]||t.difficulty)+' · ':''}
          ×${taskQty(t)}${t.due_date?' · 截止 '+fmtShortDate(t.due_date):''}
        </div></td>
      <td style="font-size:12px;color:var(--t2)">${esc(t.product||'—')}</td>
      <td>
        <select class="fs aa-sel" onchange="autoAssignSetUser(${idx},this.value)" style="min-width:120px">
          <option value="">${p.reason?esc(p.reason):'不分配'}</option>
          ${userOpts.replace(`value="${p.candidateId}"`,`value="${p.candidateId}" selected`)}
        </select>
      </td>
      <td style="font-size:11px;color:var(--t3)">${statText}</td>
      <td><button class="aa-skip" onclick="autoAssignSetUser(${idx},'')">取消</button></td>
    </tr>`;
  }).join('');
}
async function applyAutoAssign(){
  const btn=document.getElementById('aa-apply-btn');
  if(btn)btn.disabled=true;
  const items=_autoAssignPlan.filter(p=>p.candidateId);
  let okCount=0;
  for(const p of items){
    try{
      await sbRpc('task_update',{p_id:p.task.id,p_fields:{assignee_id:p.candidateId}});
      const u=cachedUsers.find(u=>u.id===p.candidateId);
      p.task.assignee_id=p.candidateId;
      p.task.assignee=u?{id:u.id,display_name:u.display_name,color:u.color}:null;
      await sendNotif(p.candidateId,'你有一个新任务','任务：'+p.task.name+(p.task.due_date?' / 截止：'+p.task.due_date:''),p.task.id);
      opLog('自动分配','task',String(p.task.id),p.task.name,{assignee:u?.display_name||''});
      okCount++;
    }catch(e){console.warn('auto-assign failed for',p.task.id,e);}
  }
  closeAutoAssignPanel();
  showToast(`已自动分配 ${okCount} 个任务`);
  renderTasks();updatePipeCounts();refreshCharts();
}
function refreshAutoAssignVisibility(){
  const show=isAutoAssignTeam();
  const btn=document.getElementById('auto-assign-btn');
  if(btn)btn.style.display=show?'':'none';
  const ntBtn=document.getElementById('nt-auto-btn');
  if(ntBtn)ntBtn.style.display=show?'':'none';
}
// 新建任务表单：按当前产品+难度推荐一个人填入下拉框
function autoFillNewTaskAssignee(){
  const prod=document.getElementById('nt-product')?.value||'';
  if(!prod){showToast('请先选择产品账号','#F5A623');return;}
  const kind=document.getElementById('nt-kind')?.value||'';
  if(!kind){showToast('请先选择任务分类','#F5A623');return;}
  const r=pickAutoAssignee(prod,kind,AUTO_ASSIGN_DEFAULT_DAYS,null);
  if(!r.userId){showToast(r.reason||'无可推荐人选','#F5A623');return;}
  const sel=document.getElementById('nt-assignee');
  if(sel){sel.value=String(r.userId);}
  const u=cachedUsers.find(u=>u.id===r.userId);
  if(u)showToast('已推荐：'+u.display_name);
}

// ════════════════════════════════════════════════════════════════
// §8  ACTIVITY FEED  —  动态流
// ════════════════════════════════════════════════════════════════
function _buildActivityEvents(){
  // 积分日志事件
  const events=cachedLogs.map(log=>({
    kind:'log',
    at:log.created_at,
    log,
  }));
  // 跟单事件：创建 + 已交付
  cachedFollowUps.forEach(fu=>{
    if(fu.status==='cancelled')return;
    const parent=cachedTasks.find(t=>t.id===fu.parent_task_id);
    const orderer=followUpOrdererUser(fu);
    const assignee=parent?.assignee;
    events.push({kind:'fu_create',at:fu.created_at,fu,parent,orderer,assignee});
    if(fu.status==='done'&&fu.done_at){
      events.push({kind:'fu_done',at:fu.done_at,fu,parent,orderer,assignee});
    }
  });
  events.sort((a,b)=>new Date(b.at)-new Date(a.at));
  return events;
}
function _renderActivityEvent(ev){
  if(ev.kind==='log'){
    const log=ev.log;
    const isD=log.type==='扣除';
    const ic=isD?'var(--red-bg)':'var(--green-bg)';
    const it=isD?'var(--red)':'var(--green)';
    return `<div class="act-item">
      <div class="act-icon" style="background:${ic};color:${it}">${isD?'▼':'▲'}</div>
      <div>
        <div class="act-text">「${esc(log.name)}」${esc(log.type)} <strong style="color:${it}">${isD?'-':'+'} ${log.delta.toLocaleString()}</strong> 积分</div>
        <div class="act-time">${fmtTime(new Date(log.created_at))}${log.note?' · '+esc(log.note):''}</div>
      </div>
    </div>`;
  }
  if(ev.kind==='fu_create'){
    return `<div class="act-item">
      <div class="act-icon" style="background:var(--blue-bg);color:var(--blue)">+1</div>
      <div>
        <div class="act-text"><strong>${esc(ev.orderer?.display_name||'编导')}</strong> 跟单了《${esc(ev.parent?.name||'—')}》：<strong style="color:var(--blue)">${esc(ev.fu.product)}</strong></div>
        <div class="act-time">${fmtTime(new Date(ev.at))} · 跟单创建</div>
      </div>
    </div>`;
  }
  if(ev.kind==='fu_done'){
    return `<div class="act-item">
      <div class="act-icon" style="background:var(--green-bg);color:var(--green)">✓</div>
      <div>
        <div class="act-text"><strong>${esc(ev.assignee?.display_name||'制作')}</strong> 交付《${esc(ev.parent?.name||'—')}》的跟单产品 <strong style="color:var(--green)">${esc(ev.fu.product)}</strong></div>
        <div class="act-time">${fmtTime(new Date(ev.at))} · 跟单交付${ev.fu.credit_cost?' · -'+ev.fu.credit_cost+' 积分':''}</div>
      </div>
    </div>`;
  }
  return '';
}
function renderActivityFeed(){
  const feed=document.getElementById('activity-feed');
  const summary=document.getElementById('activity-summary');
  if(!feed&&!summary)return;
  const events=_buildActivityEvents();
  if(!events.length){
    if(summary)summary.textContent='暂无动态';
    if(feed)feed.innerHTML='<div class="act-item"><div style="padding:8px;color:var(--t3);font-size:13px">暂无动态</div></div>';
    return;
  }
  const latest=events[0];
  if(summary){
    if(latest.kind==='log'){
      const isD=latest.log.type==='扣除';
      summary.textContent=`${fmtTime(new Date(latest.at))} · 「${latest.log.name}」${latest.log.type} ${isD?'-':'+'}${latest.log.delta.toLocaleString()} 积分`;
    } else if(latest.kind==='fu_create'){
      summary.textContent=`${fmtTime(new Date(latest.at))} · ${latest.orderer?.display_name||'编导'} 跟单 ${latest.fu.product}`;
    } else if(latest.kind==='fu_done'){
      summary.textContent=`${fmtTime(new Date(latest.at))} · 跟单交付 ${latest.fu.product}`;
    }
  }
  if(feed)feed.innerHTML=events.slice(0,3).map(_renderActivityEvent).join('');
}

// ════════════════════════════════════════════════════════════════
// §9  NOTIFICATIONS  —  通知中心
// ════════════════════════════════════════════════════════════════
function askNotifyPermission(){
  if(!('Notification' in window))return;
  if(Notification.permission==='default')Notification.requestPermission().catch(()=>{});
}
function maybeBrowserNotify(items){
  if(!('Notification' in window)||Notification.permission!=='granted')return;
  items.filter(n=>n.id>lastNotifId&&!n.read_at).forEach(n=>{
    new Notification(n.title||'新任务通知',{body:n.body||''});
  });
}
async function loadNotifications(showBrowser=true){
  if(!currentUser||!getAuthToken())return;
  let list;
  try{list=await sbRpc('notif_list',{});}catch(e){return;}
  if(!Array.isArray(list))return;
  list.sort((a,b)=>(b.id||0)-(a.id||0));
  list=list.slice(0,20);
  if(showBrowser)maybeBrowserNotify(list);
  cachedNotifications=list;
  lastNotifId=Math.max(lastNotifId,...list.map(n=>n.id||0),0);
  renderNotifications();
}
function renderNotifications(){
  const panel=document.getElementById('notif-panel');
  const badge=document.getElementById('notif-badge');
  const box=document.getElementById('notif-list');
  const tools=document.getElementById('notif-tools');
  if(!panel||!badge||!box)return;
  panel.style.display=currentUser?'block':'none';
  const unread=cachedNotifications.filter(n=>!n.read_at).length;
  badge.style.display=unread?'flex':'none';
  badge.textContent=unread>99?'99+':String(unread);
  if(tools)tools.style.display=unread?'flex':'none';
  if(!cachedNotifications.length){
    box.innerHTML='<div class="empty-state" style="padding:16px 8px;font-size:12px">暂无通知</div>';
    return;
  }
  box.innerHTML=cachedNotifications.slice(0,8).map(n=>`
    <div class="notif-item ${n.read_at?'':'unread'}" onclick="markNotificationRead(${n.id},${n.task_id||'null'})">
      <div class="notif-name">${esc(n.title||'新通知')}</div>
      <div class="notif-body">${esc(n.body||'')}</div>
      <div class="notif-body">${fmtTime(new Date(n.created_at))}</div>
    </div>
  `).join('');
}
async function markAllNotificationsRead(event){
  event?.stopPropagation();
  if(!currentUser)return;
  const unread=cachedNotifications.filter(n=>!n.read_at);
  if(!unread.length)return;
  const now=new Date().toISOString();
  unread.forEach(n=>{n.read_at=now;});
  renderNotifications();
  await sbRpc('notif_mark_all_read',{});
}
async function markNotificationRead(id,taskId){
  const n=cachedNotifications.find(x=>x.id===id);
  if(n&&!n.read_at)n.read_at=new Date().toISOString();
  renderNotifications();
  await sbRpc('notif_mark_read',{p_id:id});
  if(taskId){
    switchTab('tasks',1);
    setTimeout(()=>openTaskDetail(taskId),80);
  }
}
function startNotificationPolling(){
  if(notifTimer)clearInterval(notifTimer);
  loadNotifications(false);
  notifTimer=setInterval(()=>loadNotifications(true),30000);
}

async function sendNotif(userId,title,body,taskId){
  if(!userId||userId===currentUser?.id)return;
  if(!getAuthToken())return;
  await sbRpc('notif_create',{p_user_id:userId,p_task_id:taskId||null,p_title:title,p_body:body});
}

// ════════════════════════════════════════════════════════════════
// §10 TASKS  —  任务列表渲染、筛选、卡片
// ════════════════════════════════════════════════════════════════
function updatePipeActive(){
  document.querySelectorAll('.pipe-stage[data-status]').forEach(el=>{
    el.classList.toggle('on',taskFilter!=='all'&&el.dataset.status===taskFilter);
  });
}
function setStatus(s){
  taskFilter=taskFilter===s?'all':s;
  taskPage=0;
  updatePipeActive();
  renderTasks();
  updatePipeCounts();
}
function overviewGoTasks(status='all'){
  taskFilter=status;
  taskPage=0;
  switchTab('tasks',1);
  setMobileTab(1);
  updatePipeActive();
  renderTasks();
  updatePipeCounts();
  requestAnimationFrame(()=>document.getElementById('tab-tasks')?.scrollIntoView({block:'start'}));
}
function setDateRange(r,btn){
  dateFilter=r;
  taskPage=0;
  if(r!=='specific'){dateStart='';dateEnd='';}
  document.querySelectorAll('#tab-tasks .date-filter .chip').forEach(b=>b.classList.toggle('on',b.dataset.r===r));
  const s=document.getElementById('task-date-start');
  const e=document.getElementById('task-date-end');
  [s,e].forEach(inp=>{
    if(!inp)return;
    inp.disabled=r!=='specific';
    if(r!=='specific')inp.value='';
  });
  renderTasks();
  updatePipeCounts();
  refreshCharts();
}
function setSpecificDate(){
  const s=document.getElementById('task-date-start');
  const e=document.getElementById('task-date-end');
  dateStart=s?.value||'';
  dateEnd=e?.value||'';
  dateFilter=(dateStart||dateEnd)?'specific':'all';
  taskPage=0;
  document.querySelectorAll('#tab-tasks .date-filter .chip').forEach(b=>b.classList.toggle('on',b.dataset.r===dateFilter));
  renderTasks();
  updatePipeCounts();
  refreshCharts();
}
function filterTasks(){
  searchQuery=document.querySelector('.t-search').value.toLowerCase();
  taskPage=0;
  renderTasks();
  updatePipeCounts();
}
function debounce(fn,ms){let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),ms);};}
const filterTasksDebounced=debounce(filterTasks,150);
function handleTaskClick(id){
  // 虚拟跟单卡片：跳转到 parent 详情（制作在原单详情的"跟单产出"区填链接）
  if(typeof id==='string'&&id.startsWith('fu-')){
    const fuId=parseInt(id.slice(3));
    const fu=cachedFollowUps.find(f=>f.id===fuId);
    if(fu)openTaskDetail(fu.parent_task_id);
    return;
  }
  if(_batchMode){toggleTaskSelection(id);return;}
  if(_clickTimer){
    clearTimeout(_clickTimer);_clickTimer=null;
    const task=cachedTasks.find(t=>t.id===id);
    const urls=parseTaskUrls(task?.task_url);
    if(task?.status==='done'&&urls.length){
      if(urls.length===1){window.open(urls[0],'_blank');}
      else{openUrlPicker(urls);}
      return;
    }
  }
  _clickTimer=setTimeout(()=>{_clickTimer=null;openTaskDetail(id);},220);
}
function setLogDateRange(r,btn){
  logDateFilter=r;
  if(r!=='specific'){logDateStart='';logDateEnd='';}
  document.querySelectorAll('#tab-credits .date-filter .chip').forEach(b=>b.classList.remove('on'));
  if(btn)btn.classList.add('on');
  const s=document.getElementById('log-date-start');
  const e=document.getElementById('log-date-end');
  [s,e].forEach(inp=>{
    if(!inp)return;
    inp.disabled=r!=='specific';
    if(r!=='specific')inp.value='';
  });
  renderLogs();
}
function setSpecificLogDate(){
  const s=document.getElementById('log-date-start');
  const e=document.getElementById('log-date-end');
  logDateStart=s?.value||'';
  logDateEnd=e?.value||'';
  logDateFilter=(logDateStart||logDateEnd)?'specific':'all';
  document.querySelectorAll('#tab-credits .date-filter .chip').forEach(b=>b.classList.remove('on'));
  if(logDateStart||logDateEnd){
    const btn=document.getElementById('log-date-specific-chip');
    if(btn)btn.classList.add('on');
  }else{
    const btn=document.querySelector('#tab-credits .date-filter .chip');
    if(btn)btn.classList.add('on');
  }
  renderLogs();
}
function setChartDateRange(key,range){
  const f=chartDateFilters[key];
  if(!f)return;
  f.range=range;
  if(range!=='specific'){f.start='';f.end='';}
  const s=document.getElementById('chart-'+key+'-start');
  const e=document.getElementById('chart-'+key+'-end');
  const sep=document.getElementById('chart-'+key+'-sep');
  [s,e].forEach(inp=>{
    if(!inp)return;
    inp.disabled=range!=='specific';
    if(range!=='specific')inp.value='';
  });
  if(sep)sep.classList.toggle('off',range!=='specific');
  refreshCharts();
}
function setSpecificChartDate(key){
  const f=chartDateFilters[key];
  if(!f)return;
  const s=document.getElementById('chart-'+key+'-start');
  const e=document.getElementById('chart-'+key+'-end');
  f.start=s?.value||'';
  f.end=e?.value||'';
  f.range=(f.start||f.end)?'specific':'all';
  if(f.start&&!f.end&&e)try{e.showPicker();}catch(_){e.focus();}
  refreshCharts();
}
function dueDateMatches(dueDate,range,startVal,endVal){
  if(range==='all')return true;
  if(!dueDate)return false;
  const today=new Date();
  const todayKey=dateKey(today);
  if(range==='today')return dueDate===todayKey;
  if(range==='specific'){
    if(startVal&&dueDate<startVal)return false;
    if(endVal&&dueDate>endVal)return false;
    return !!(startVal||endVal);
  }
  const due=new Date(dueDate+'T00:00:00');
  const days=range==='7d'?7:30;
  const end=new Date(today.getFullYear(),today.getMonth(),today.getDate()+1);
  const start=new Date(today.getFullYear(),today.getMonth(),today.getDate()-days+1);
  return due>=start&&due<end;
}
function chartDateMatches(dateStr,range,startVal,endVal){
  if(range==='all')return true;
  if(!dateStr)return false;
  const today=new Date();
  const todayKey=dateKey(today);
  if(range==='today')return dateStr===todayKey;
  if(range==='specific'){
    if(startVal&&dateStr<startVal)return false;
    if(endVal&&dateStr>endVal)return false;
    return !!(startVal||endVal);
  }
  const days=range==='7d'?7:30;
  const start=new Date(today.getFullYear(),today.getMonth(),today.getDate()-days+1);
  return dateStr>=dateKey(start)&&dateStr<=todayKey;
}
const CHART_DATE_FIELD={difficulty:'due_date'};
function chartTaskList(key){
  const f=chartDateFilters[key]||{range:'all',start:'',end:''};
  const field=CHART_DATE_FIELD[key]||'created_at';
  let list=tasksWithFollowUps().filter(t=>chartDateMatches(fmtExportDate(t[field]),f.range,f.start,f.end));
  if(adminKindFilter)list=list.filter(t=>t.task_kind===adminKindFilter);
  if(channelFilter)list=list.filter(t=>(t.channel||'douyin')===channelFilter);
  return list;
}
function workloadTaskList(){
  const f=chartDateFilters['workload']||{range:'all',start:'',end:''};
  let list=tasksWithFollowUps().filter(t=>t.status==='done'&&chartDateMatches(fmtExportDate(t.due_date),f.range,f.start,f.end));
  if(adminKindFilter)list=list.filter(t=>t.task_kind===adminKindFilter);
  if(channelFilter)list=list.filter(t=>(t.channel||'douyin')===channelFilter);
  return list;
}
function memberWorkloadStats(list){
  const wd={};
  list.forEach(t=>{
    if(!t.assignee)return;
    const n=t.assignee.display_name;
    wd[n]=(wd[n]||0)+taskQty(t);
  });
  return wd;
}
function filterTasksBase(list){
  let out=list;
  if(adminKindFilter)out=out.filter(t=>t.task_kind===adminKindFilter);
  if(channelFilter)out=out.filter(t=>(t.channel||'douyin')===channelFilter);
  if(searchQuery)out=out.filter(t=>[t.name,t.product,t.material_type,t.task_kind,t.orderer].filter(Boolean).join(' ').toLowerCase().includes(searchQuery));
  if(dateFilter!=='all'){
    out=out.filter(t=>dueDateMatches(t.due_date,dateFilter,dateStart,dateEnd));
  }
  return out;
}
function filterLogsBase(list){
  let out=list;
  if(logDateFilter!=='all'){
    const today=new Date();
    const todayKey=dateKey(today);
    out=out.filter(log=>{
      const logKey=dateKey(new Date(log.created_at));
      if(logDateFilter==='today')return logKey===todayKey;
      if(logDateFilter==='specific'){
        if(logDateStart&&logKey<logDateStart)return false;
        if(logDateEnd&&logKey>logDateEnd)return false;
        return !!(logDateStart||logDateEnd);
      }
      const dt=new Date(logKey+'T00:00:00');
      const days=logDateFilter==='7d'?7:30;
      const start=new Date(today.getFullYear(),today.getMonth(),today.getDate()-days+1);
      const end=new Date(today.getFullYear(),today.getMonth(),today.getDate()+1);
      return dt>=start&&dt<end;
    });
  }
  return out;
}
function sortTasksForBoard(list){
  return [...list].sort((a,b)=>{
    const ad=a.due_date||'',bd=b.due_date||'';
    if(ad!==bd)return bd.localeCompare(ad);
    return new Date(b.created_at||0)-new Date(a.created_at||0);
  });
}
function taskMatchesBoardStatus(t,status){
  if(status==='all')return true;
  if(status==='unassigned')return t.status==='pending'&&!t.assignee;
  if(status==='readyto')return t.status==='pending'&&!!t.assignee;
  return t.status===status;
}
function parseCoverUrls(raw){
  if(!raw)return [];
  if(Array.isArray(raw))return raw.filter(Boolean);
  try{const p=JSON.parse(raw);return Array.isArray(p)?p.filter(Boolean):[String(raw)];}catch(e){return [String(raw)];}
}
function _coverMediaHtml(url){
  const isVideo=/\.(mp4|mov|webm|m4v)(\?|$)/i.test(url);
  return isVideo
    ?`<video src="${esc(url)}" preload="metadata" muted playsinline></video>`
    :`<img src="${esc(url)}" alt="" loading="lazy">`;
}
function taskCoverHtml(t){
  // 优先级 1：cover_url（云管家拉的封面 或 制作手填的视频/图片 URL），多链接时多张并排
  const covers=parseCoverUrls(t.cover_url);
  if(covers.length){
    const cls=covers.length>=2?' tk-cover-multi':'';
    return `<div class="tk-cover${cls}">${covers.slice(0,4).map(_coverMediaHtml).join('')}${covers.length>4?`<span class="tk-cover-more">+${covers.length-4}</span>`:''}</div>`;
  }
  // 优先级 2：编导上传的附件
  const url=t.attachment_url;
  if(url&&t.attachment_type==='image')return `<div class="tk-cover"><img src="${esc(url)}" alt="" loading="lazy"></div>`;
  if(url&&t.attachment_type==='video')return `<div class="tk-cover"><video src="${esc(url)}" preload="metadata" muted playsinline></video></div>`;
  // 优先级 3：备注
  const notes=(t.notes||'').trim();
  if(notes)return `<div class="tk-cover tk-cover-notes"><span class="tk-cover-notes-text">${esc(notes)}</span></div>`;
  // 兜底：占位
  return `<div class="tk-cover tk-cover-empty"><span class="tk-cover-empty-text">${esc(t.product||t.material_type||'无封面')}</span></div>`;
}
function renderTaskRow(t,i){
  const statusCls='ts-'+(t.status==='pending'?(t.assignee?'readyto':'unassigned'):t.status);
  const asgn=t.assignee;
  const _rowUrls=parseTaskUrls(t.task_url);
  const hasUrl=_rowUrls.length>0;
  const coverHtml=taskCoverHtml(t);
  const _isVFu=t._isFollowUpVirtual;
  const fuCount=_isVFu?0:followUpsOf(t.id).length;
  const fuBadge=_isVFu
    ?`<span class="tk-fu-badge" title="跟单待制作">跟单</span>`
    :((fuCount>0&&!_batchMode)?`<span class="tk-fu-badge" title="${fuCount} 条跟单">跟单×${fuCount}</span>`:'');
  // stats: inline single-line for done tasks with cost
  let statsHtml='';
  if(t.status==='done'){
    const _rs=t.stat_cost!=null?getTaskStatForRange(t):null;
    const c=_rs?_rs.cost:0,p=_rs?_rs.pay:0;
    const roi=c>0?p/c:null;
    if(c>0){
      const fmtN=n=>n>=10000?(n/10000).toFixed(1).replace(/\.0$/,'')+'万':Math.round(n).toLocaleString();
      const roiCls=roi!=null&&roi<1?' warn':'';
      statsHtml=`<div class="tk-stats">
        <span class="tk-st"><i>消耗</i>¥${fmtN(c)}</span>
        <span class="tk-st"><i>成交</i>¥${p>0?fmtN(p):'0'}</span>
        <span class="tk-st roi${roiCls}"><i>ROI</i>${roi!=null?roi.toFixed(2):'—'}</span>
      </div>`;
    }
  }
  // meta line: only the 2 important colored chips, rest as text separated by ·
  const _ch=t.channel||'douyin';
  const chips=[
    `<span class="tk-chip ch-${_ch}">${esc(channelLabel(_ch))}</span>`,
    t.task_kind?`<span class="tk-chip kind-${t.task_kind==='成片'?'film':'mat'}">${esc(t.task_kind)}</span>`:'',
    t.difficulty?`<span class="tk-chip bd ${DC[t.difficulty]||''}">${esc(DL[t.difficulty]||t.difficulty)}</span>`:'',
  ].filter(Boolean).join('');
  const inlineText=[
    t.product?esc(t.product):'',
    taskQty(t)>1?`×${taskQty(t)}`:'',
  ].filter(Boolean).join(' · ');
  // bottom row: assignee + due
  const asgnHtml=asgn
    ?`<span class="tk-assignee"><span class="tk-av" style="background:${asgn.color}">${esc(asgn.display_name[0])}</span>${esc(asgn.display_name)}</span>`
    :`<span class="tk-assignee unassigned">未分配</span>`;
  const dueHtml=t.due_date?`<span class="tk-due">${fmtShortDate(t.due_date)}</span>`:'';
  const _bSel=_batchSelected.has(t.id);
  const _bCls=_bSel?' batch-selected':'';
  const _canCardFu=currentUser?.role==='editor'&&!_isVFu&&t.status!=='done';
  const cardFuBtn=_canCardFu?`<button class="tk-fu-btn" onclick="event.stopPropagation();openFollowUpModal(${t.id})" title="+1 跟单">跟单</button>`:'';
  return `<div class="task-card ${statusCls}${_bCls}${coverHtml?' has-cover':''}" onclick="handleTaskClick(${t.id})"${hasUrl?' title="单击详情 / 双击打开链接"':''}>
    <span class="tk-accent"></span>
    ${_batchMode?`<div class="tk-batch ${_bSel?'on':''}">${_bSel?'✓':''}</div>`:''}
    ${fuBadge}
    ${coverHtml}
    <div class="tk-title-row"><div class="tk-title" title="${esc(taskBoardTitle(t))}">${esc(taskBoardTitle(t))}</div>${cardFuBtn}</div>
    ${(chips||inlineText)?`<div class="tk-meta">${chips}${inlineText?`<span class="tk-text">${inlineText}</span>`:''}</div>`:''}
    <div class="tk-foot">
      <div class="tk-foot-l">${asgnHtml}${dueHtml}</div>
      ${hasUrl?`<button class="tk-link" onclick="event.stopPropagation();openTaskUrls(${t.id})" title="${_rowUrls.length>1?'选择素材链接':'打开素材链接'}">↗</button>`:''}
    </div>
    ${statsHtml}
  </div>`;
}
let taskSort='latest';
function setTaskSort(v){taskSort=v;taskPage=0;renderTasks();}
function applyTaskSort(items){
  const cost=t=>{const r=t.stat_cost!=null?getTaskStatForRange(t):null;return r?r.cost:0;};
  const pay=t=>{const r=t.stat_cost!=null?getTaskStatForRange(t):null;return r?r.pay:0;};
  const roi=t=>{const c=cost(t);return c>0?pay(t)/c:-1;};
  const due=t=>t.due_date||'';
  const cmp={
    'latest':null,
    'due-asc':(a,b)=>due(a).localeCompare(due(b)),
    'due-desc':(a,b)=>due(b).localeCompare(due(a)),
    'roi-desc':(a,b)=>roi(b)-roi(a),
    'roi-asc':(a,b)=>{const ra=roi(a),rb=roi(b);if(ra<0&&rb<0)return 0;if(ra<0)return 1;if(rb<0)return -1;return ra-rb;},
    'cost-desc':(a,b)=>cost(b)-cost(a),
    'pay-desc':(a,b)=>pay(b)-pay(a),
  }[taskSort];
  return cmp?[...items].sort(cmp):items;
}
function renderTaskPager(page,totalPages,totalTasks){
  const el=document.getElementById('task-pager');
  if(!el)return;
  if(totalPages<=1){el.style.display='none';return;}
  el.style.display='flex';
  el.innerHTML=`<button class="pager-btn" onclick="goTaskPage(${page-1})" ${page===0?'disabled':''}>‹ 上一页</button>
    <span class="pager-info">第 ${page+1} / ${totalPages} 页 · 共 ${totalTasks} 个任务</span>
    <button class="pager-btn" onclick="goTaskPage(${page+1})" ${page>=totalPages-1?'disabled':''}>下一页 ›</button>`;
}
function goTaskPage(page){
  taskPage=page;
  renderTasks();
  document.getElementById('tab-tasks')?.scrollIntoView({block:'start'});
}
function renderTasks(){
  // 已完成 parent 的 pending 跟单子单，提升成虚拟卡片合入列表（进入"待制作"列）
  const fuPendingVirtual=cachedFollowUps.map(followUpPendingToVirtualTask).filter(Boolean);
  let list=applyBoardFilters(filterTasksBase([...cachedTasks,...fuPendingVirtual]));
  if(taskFilter!=='all')list=list.filter(t=>taskMatchesBoardStatus(t,taskFilter));
  const el=document.getElementById('task-list');
  if(!list.length){updateKanbanCostBar([]);el.innerHTML='<div class="empty-state">暂无任务</div>';renderTaskPager(0,0,0);return;}
  const groupDefs=[
    ['unassigned','待分配'],
    ['readyto','待制作'],
    ['inprogress','制作中'],
    ['done','已完成'],
  ].filter(([status])=>taskFilter==='all'||taskFilter===status||(taskFilter==='pending'&&(status==='unassigned'||status==='readyto')));
  const orderedGroups=groupDefs.map(([status,label])=>({
    status,label,
    items:applyTaskSort(sortTasksForBoard(list.filter(t=>taskMatchesBoardStatus(t,status))))
  })).filter(g=>g.items.length);
  const totalTasks=list.length;
  const totalPages=Math.ceil(totalTasks/TASKS_PER_PAGE);
  taskPage=Math.min(taskPage,Math.max(0,totalPages-1));
  const pageStart=taskPage*TASKS_PER_PAGE;
  const pageEnd=pageStart+TASKS_PER_PAGE;
  let rowIndex=0,globalIdx=0,html='';
  for(const {label,items} of orderedGroups){
    const groupEnd=globalIdx+items.length;
    const sliceStart=Math.max(0,pageStart-globalIdx);
    const sliceEnd=Math.min(items.length,pageEnd-globalIdx);
    if(sliceStart<sliceEnd){
      const pageItems=items.slice(sliceStart,sliceEnd);
      const totalCount=items.reduce((s,t)=>s+taskQty(t),0);
      html+=`<div class="task-group">
        <div class="task-group-head"><span>${label}</span><span class="task-group-count">${totalCount} 单 / ${items.length} 个任务</span></div>
        <div class="asset-grid task-grid">${pageItems.map(t=>renderTaskRow(t,rowIndex++)).join('')}</div>
      </div>`;
    }
    globalIdx+=items.length;
  }
  el.innerHTML=html;
  updateKanbanCostBar(list);
  renderTaskPager(taskPage,totalPages,totalTasks);
  refreshAutoAssignVisibility();
}
let _kanbanCostTasks=[];
function updateKanbanCostBar(list){
  const bar=document.getElementById('kanban-cost-bar');
  if(!bar)return;
  const doneSynced=list.filter(t=>t.status==='done'&&t.stat_cost!=null);
  _kanbanCostTasks=doneSynced;
  if(!doneSynced.length){bar.style.display='none';return;}
  bar.style.display='block';
  let cost=0,pay=0;
  doneSynced.forEach(t=>{const rs=getTaskStatForRange(t);cost+=rs.cost;pay+=rs.pay;});
  const fmt=n=>n>0?n.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
  const ce=document.getElementById('kb-cost');if(ce)ce.textContent=fmt(cost);
  const pe=document.getElementById('kb-pay');if(pe)pe.textContent=fmt(pay);
  const re=document.getElementById('kb-roi');if(re)re.textContent=cost>0?(pay/cost).toFixed(2):'—';
}
function openCostTasks(){
  const fmt=n=>n>0?n.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
  const rows=_kanbanCostTasks.map(t=>({t,rs:getTaskStatForRange(t)})).filter(r=>r.rs.cost>0||r.rs.pay>0).sort((a,b)=>b.rs.cost-a.rs.cost);
  let totalCost=0,totalPay=0;rows.forEach(r=>{totalCost+=r.rs.cost;totalPay+=r.rs.pay;});
  const sm=document.getElementById('cost-tasks-summary');
  if(sm)sm.innerHTML=`共 <b style="color:var(--t1)">${rows.length}</b> 个任务 · 消耗 <b style="color:var(--orange)">${fmt(totalCost)}</b> · 成交 <b style="color:var(--green)">${fmt(totalPay)}</b> · ROI <b style="color:var(--blue)">${totalCost>0?(totalPay/totalCost).toFixed(2):'—'}</b>`;
  const body=document.getElementById('cost-tasks-body');
  if(rows.length){
    body.innerHTML=rows.map(({t,rs})=>{
      const roi=rs.cost>0?(rs.pay/rs.cost).toFixed(2):'—';
      const pname=t.product||'';
      const who=t.assignee?.display_name||'未分配';
      return `<div class="cost-task-item" onclick="openTaskDetail(${t.id})">
        <div style="flex:1;min-width:0">
          <div class="cti-name">${esc(t.name)}</div>
          <div style="font-size:11px;color:var(--t3);margin-top:2px">${esc(pname)}${pname?' · ':''}${esc(who)}</div>
        </div>
        <div class="cti-stat" style="width:96px"><div class="cti-stat-lbl">消耗</div><div class="cti-stat-val" style="color:var(--orange)">${fmt(rs.cost)}</div></div>
        <div class="cti-stat" style="width:96px"><div class="cti-stat-lbl">成交</div><div class="cti-stat-val" style="color:var(--green)">${fmt(rs.pay)}</div></div>
        <div class="cti-stat" style="width:48px"><div class="cti-stat-lbl">ROI</div><div class="cti-stat-val" style="color:var(--blue)">${roi}</div></div>
      </div>`;
    }).join('');
  }else{
    body.innerHTML='<div class="empty-state" style="padding:32px;text-align:center;color:var(--t3)">当前筛选条件下暂无消耗任务</div>';
  }
  document.getElementById('cost-tasks-overlay').classList.add('show');
}
function closeCostTasks(){document.getElementById('cost-tasks-overlay').classList.remove('show');}

// --- 批量修改（多选 + 筛选两种模式）---
let _batchMode=false;
let _batchSelected=new Set();
let _batchTargetIds=[];   // openBatchEditModal 时定下，submit 时使用

function _currentFilteredTasks(){
  let list=applyBoardFilters(filterTasksBase(cachedTasks));
  if(taskFilter!=='all')list=list.filter(t=>taskMatchesBoardStatus(t,taskFilter));
  return list;
}
function toggleBatchMode(){
  _batchMode=!_batchMode;
  document.body.classList.toggle('batch-mode',_batchMode);
  const btn=document.getElementById('batch-mode-btn');
  if(btn){btn.classList.toggle('on',_batchMode);btn.textContent=_batchMode?'✕ 退出多选':'☐ 多选';}
  const bar=document.getElementById('batch-floating-bar');
  if(bar)bar.classList.toggle('show',_batchMode);
  if(!_batchMode)_batchSelected.clear();
  updateBatchFloatingBar();
  renderTasks();
}
function toggleTaskSelection(id){
  if(_batchSelected.has(id))_batchSelected.delete(id);
  else _batchSelected.add(id);
  updateBatchFloatingBar();
  renderTasks();
}
function batchSelectAllVisible(){
  const list=_currentFilteredTasks();
  list.forEach(t=>_batchSelected.add(t.id));
  updateBatchFloatingBar();
  renderTasks();
}
function batchClearSelection(){
  _batchSelected.clear();
  updateBatchFloatingBar();
  renderTasks();
}
function updateBatchFloatingBar(){
  const n=_batchSelected.size;
  const total=_currentFilteredTasks().length;
  const c=document.getElementById('bfb-count');
  const h=document.getElementById('bfb-hint');
  if(c)c.textContent='已选 '+n+' 个';
  if(h)h.textContent='当前列表 '+total+' 个可选';
}
function openBatchEditModal(scope){
  // scope: 'selected'（多选模式下勾的）| 'filtered'（当前筛选下全部）
  if(scope==='selected'){
    if(_batchSelected.size===0){showToast('请先勾选任务','#f59e0b');return;}
    _batchTargetIds=Array.from(_batchSelected);
  }else{
    const list=_currentFilteredTasks();
    if(list.length===0){showToast('当前筛选下没有任务','#f59e0b');return;}
    if(list.length>50){
      if(!confirm(`将修改当前筛选下的 ${list.length} 个任务，确认继续？`))return;
    }
    _batchTargetIds=list.map(t=>t.id);
  }
  document.getElementById('be-modal-title').textContent='批量修改任务';
  document.getElementById('be-target-desc').textContent='将修改 '+_batchTargetIds.length+' 个任务';
  document.getElementById('be-err').textContent='';
  // 复位所有复选框
  ['product','material_type','task_kind','assignee_id','difficulty','status','due_date'].forEach(k=>{
    const chk=document.getElementById('be-chk-'+k);
    if(chk)chk.checked=false;
    const inp=document.getElementById('be-'+k);
    if(inp){inp.disabled=true;if(inp.tagName==='INPUT')inp.value='';}
  });
  // 填充产品下拉
  const ps=document.getElementById('be-product');
  if(ps){
    ps.innerHTML='<option value="">无</option>'+
      cachedAccounts.map(a=>`<option value="${esc(a.name)}">${esc(a.name)}</option>`).join('');
  }
  // 填充人员下拉
  const as=document.getElementById('be-assignee_id');
  if(as){
    as.innerHTML='<option value="">暂不分配</option>'+
      cachedUsers.filter(u=>u.role==='member').map(u=>`<option value="${u.id}">${esc(u.display_name)}</option>`).join('');
  }
  // 监听勾选 → 切换 input disabled
  ['product','material_type','task_kind','assignee_id','difficulty','status','due_date'].forEach(k=>{
    const chk=document.getElementById('be-chk-'+k);
    const inp=document.getElementById('be-'+k);
    if(chk&&inp){chk.onchange=()=>{inp.disabled=!chk.checked;};}
  });
  document.getElementById('batch-edit-overlay').classList.add('show');
}
function closeBatchEditModal(){
  document.getElementById('batch-edit-overlay').classList.remove('show');
  _batchTargetIds=[];
}
async function applyBatchEdit(){
  const reason=whyCannotEditCurrent();
  if(reason){document.getElementById('be-err').textContent=reason;return;}
  const fields={};
  const keys=['product','material_type','task_kind','assignee_id','difficulty','status','due_date'];
  keys.forEach(k=>{
    const chk=document.getElementById('be-chk-'+k);
    if(!chk?.checked)return;
    const inp=document.getElementById('be-'+k);
    let v=inp?.value;
    if(k==='assignee_id'){v=v?parseInt(v):null;}
    else if(v==='')v=null;
    fields[k]=v;
  });
  if(Object.keys(fields).length===0){
    document.getElementById('be-err').textContent='请至少勾选一个要修改的字段';
    return;
  }
  const ids=[..._batchTargetIds];
  if(!ids.length){document.getElementById('be-err').textContent='没有目标任务';return;}
  const total=ids.length;
  closeBatchEditModal();
  const prog=document.getElementById('import-progress');
  prog.style.display='';
  prog.style.background='';
  let done=0,fail=0;
  const setP=()=>{prog.textContent=`✎ 修改中 ${done+fail}/${total}`;};
  setP();
  const BATCH=5;
  for(let i=0;i<ids.length;i+=BATCH){
    const batch=ids.slice(i,i+BATCH);
    const results=await Promise.allSettled(
      batch.map(id=>sbRpc('task_update',{p_id:id,p_fields:fields}).then(updated=>{
        if(updated){
          // 用返回值更新本地缓存
          const idx=cachedTasks.findIndex(t=>t.id===id);
          if(idx>=0){
            const u=updated.assignee_id?cachedUsers.find(u=>u.id===updated.assignee_id):null;
            cachedTasks[idx]={...updated,assignee:u?{id:u.id,display_name:u.display_name,color:u.color}:null};
          }
        }
      }))
    );
    results.forEach((r,j)=>{
      if(r.status==='fulfilled')done++;
      else{fail++;console.error('batch update',ids[i+j],r.reason);}
    });
    setP();
  }
  opLog('批量修改任务','task','',`任务×${done}`,{fields,ids,failed:fail});
  _batchSelected.clear();
  renderAll();
  const failTxt=fail?`，失败 ${fail} 条`:'';
  prog.textContent=`✓ 已修改 ${done} 条${failTxt}`;
  prog.style.background=fail?'var(--orange)':'var(--green,#22D47A)';
  setTimeout(()=>{prog.style.display='none';prog.style.background='';},3000);
}
async function batchDeleteSelected(){
  const ids=[..._batchTargetIds];
  if(!ids.length){showToast('没有目标任务','#f59e0b');return;}
  if(!confirm(`确定删除选中的 ${ids.length} 个任务？已产生的积分日志不会回滚。`))return;
  closeBatchEditModal();
  let done=0,fail=0;
  const BATCH=5;
  for(let i=0;i<ids.length;i+=BATCH){
    const b=ids.slice(i,i+BATCH);
    const results=await Promise.allSettled(b.map(id=>sbRpc('task_delete',{p_id:id})));
    results.forEach((r,j)=>{
      if(r.status==='fulfilled'){cachedTasks=cachedTasks.filter(t=>t.id!==b[j]);done++;}
      else{fail++;console.error('batch delete',b[j],r.reason);}
    });
  }
  opLog('批量删除任务','task','',`任务×${done}`,{ids,failed:fail});
  _batchSelected.clear();
  if(_batchMode)toggleBatchMode();
  renderAll();
  showToast(`已删除 ${done} 个任务${fail?'，失败 '+fail+' 条':''}`);
}

// ════════════════════════════════════════════════════════════════
// FOLLOW-UP HELPERS  —  跟单数据查询
// ════════════════════════════════════════════════════════════════
function followUpsOf(parentId){
  return cachedFollowUps.filter(f=>f.parent_task_id===parentId&&f.status!=='cancelled');
}
function followUpPendingCount(parentId){
  return cachedFollowUps.filter(f=>f.parent_task_id===parentId&&f.status==='pending').length;
}
function followUpOrdererUser(fu){
  return cachedUsers.find(u=>u.id===fu.orderer_id);
}

// ════════════════════════════════════════════════════════════════
// FOLLOW-UP MODAL  —  +1 跟单弹窗
// ════════════════════════════════════════════════════════════════
let _fuParentId=null;
function openFollowUpModal(parentId){
  const task=cachedTasks.find(t=>t.id===parentId);
  if(!task)return;
  if(currentUser?.role!=='editor'){showToast('只有编导可以跟单','var(--red)');return;}
  if(task.status==='done'){showToast('已完成的任务不能跟单','var(--red)');return;}
  _fuParentId=parentId;
  const info=document.getElementById('fu-parent-info');
  info.innerHTML=`原单：<b style="color:var(--t1)">${esc(task.name)}</b>${task.product?`<br>原产品：${esc(task.product)} · 难度沿用：${esc(DL[task.difficulty]||task.difficulty||'—')}`:''}`;
  // 产品列表：排除原单产品
  const list=document.getElementById('fu-product-list');
  const opts=cachedAccounts.filter(a=>a.name!==task.product);
  if(!opts.length){
    list.innerHTML='<div style="font-size:12px;color:var(--t3);padding:8px 0;text-align:center">没有可跟单的产品（仅有原单产品）</div>';
  }else{
    list.innerHTML=opts.map(a=>`<label class="fu-prod-row"><input type="checkbox" value="${esc(a.name)}"><span class="fu-prod-name">${esc(a.name)}</span><span class="fu-prod-remain">剩余 ${a.remain??0}</span></label>`).join('');
  }
  // 默认截止日期：原单截止后一天，或今天 +3
  const def=task.due_date||(()=>{const d=new Date();d.setDate(d.getDate()+3);return d.toISOString().slice(0,10);})();
  document.getElementById('fu-due').value=def;
  document.getElementById('fu-notes').value='';
  document.getElementById('fu-err').textContent='';
  document.getElementById('follow-up-overlay').classList.add('show');
}
function closeFollowUpModal(){
  document.getElementById('follow-up-overlay').classList.remove('show');
  _fuParentId=null;
}
async function submitFollowUp(){
  const err=document.getElementById('fu-err');
  err.textContent='';
  if(!_fuParentId){err.textContent='参数错误';return;}
  const parent=cachedTasks.find(t=>t.id===_fuParentId);
  if(!parent){err.textContent='原单已不存在';return;}
  const products=Array.from(document.querySelectorAll('#fu-product-list input[type="checkbox"]:checked')).map(b=>b.value);
  if(!products.length){err.textContent='至少选一个产品';return;}
  const due=document.getElementById('fu-due').value;
  if(!due){err.textContent='请填截止日期';return;}
  const notes=document.getElementById('fu-notes').value.trim()||null;
  if(parent.due_date&&due<parent.due_date){
    if(!confirm('跟单截止早于原单截止，确认提交？'))return;
  }
  try{
    setLoad(true);
    const ids=await sbRpc('task_followup_create',{
      p_parent_id:_fuParentId,
      p_orderer_id:currentUser.id,
      p_products:products,
      p_due_date:due,
      p_notes:notes,
      p_credit_cost:0,
    });
    // 重新拉跟单列表
    const fresh=await sbRpc('task_followup_list_all',{});
    cachedFollowUps=Array.isArray(fresh)?fresh:cachedFollowUps;
    // 通知：原单 assignee + 原单 orderer
    const prodLabel=products.join('、');
    if(parent.assignee_id)await sendNotif(parent.assignee_id,'有人跟单了你正在做的任务',`${currentUser.display_name} 跟单了《${parent.name}》：${prodLabel}`,parent.id);
    const ordererUser=cachedUsers.find(u=>u.display_name===parent.orderer);
    if(ordererUser)await sendNotif(ordererUser.id,'你的任务被跟单',`${currentUser.display_name} 跟单了《${parent.name}》：${prodLabel}`,parent.id);
    opLog('+1 跟单','task',String(_fuParentId),parent.name,{products,due,count:ids?.length||products.length});
    closeFollowUpModal();
    showToast(`已跟单 ${products.length} 个产品`);
    // 刷新详情视图 + 列表角标
    _renderTaskDetailView(parent);
    renderTasks();
  }catch(e){
    err.textContent='跟单失败：'+(e?.message||'未知错误');
  }finally{setLoad(false);}
}

// ════════════════════════════════════════════════════════════════
// FOLLOW-UP RENDER  —  跟单产出区块（详情弹窗下半部）
// ════════════════════════════════════════════════════════════════
function _renderFollowUpsSection(task){
  const fus=followUpsOf(task.id);
  if(!fus.length)return '';
  const isAssignee=currentUser?.id===task.assignee_id;
  const isAdmin=currentUser?.role==='admin';
  const rows=fus.map(fu=>{
    const orderer=followUpOrdererUser(fu);
    const ordererHtml=orderer
      ?`<span class="fu-orderer"><span class="fu-orderer-dot" style="background:${esc(orderer.color||'#7A8599')}"></span>${esc(orderer.display_name)}</span>`
      :`<span class="fu-orderer">编导 #${fu.orderer_id}</span>`;
    const isDone=fu.status==='done';
    const statusCls=isDone?'fu-status-done':'fu-status-pending';
    const statusLabel=isDone?'已交付':'待制作';
    const isMineEditor=currentUser?.id===fu.orderer_id;
    const dueWarn=task.due_date&&fu.due_date&&fu.due_date<task.due_date?'style="color:var(--orange);font-weight:700"':'';
    const noteHtml=fu.notes?`<div class="fu-notes">${esc(fu.notes)}</div>`:'';

    let action='';
    if(isDone&&fu.task_url){
      const urls=parseTaskUrls(fu.task_url);
      const cost=fu.stat_cost!=null?Number(fu.stat_cost):null;
      const pay=fu.pay_amount!=null?Number(fu.pay_amount):null;
      const roi=cost&&cost>0?(pay/cost).toFixed(2):null;
      const statsHtml=cost!=null?`<span class="fu-stat">消耗 <b>¥${cost.toLocaleString()}</b></span><span class="fu-stat">成交 <b>¥${(pay||0).toLocaleString()}</b></span><span class="fu-stat fu-stat-roi${roi!=null&&roi<1?' warn':''}">ROI <b>${roi??'—'}</b></span>`:'';
      action=`<div class="fu-action">
        <a href="${esc(urls[0])}" target="_blank" rel="noopener" class="fu-link">${esc(urls[0].length>40?urls[0].slice(0,40)+'…':urls[0])}</a>
        ${urls.length>1?`<span class="fu-link-more">+${urls.length-1}</span>`:''}
        ${statsHtml}
        <button class="fu-btn-sync" onclick="syncStatCost('fu-${fu.id}')" title="同步云管家消耗/成交">同步</button>
        <button class="fu-btn-cover" onclick="editFollowUpCover(${fu.id})" title="手填封面 URL">封面</button>
      </div>`;
    } else if(!isDone){
      const canDeliver=isAssignee||isAdmin;
      const canCancel=isMineEditor||isAdmin;
      if(canDeliver||canCancel){
        const acct=cachedAccounts.find(a=>a.name===fu.product);
        const remainHint=acct?`剩余 ${acct.remain??0}`:'⚠ 未找到积分账户';
        action=`<div class="fu-action">
          ${canDeliver?`<input class="fi fu-url-input" id="fu-url-${fu.id}" placeholder="粘贴成片链接（多条用换行）" type="text">
            <input class="fi fu-pts-input" id="fu-pts-${fu.id}" type="number" min="1" placeholder="积分" title="${esc(remainHint)}">
            <button class="fu-btn-done" onclick="completeFollowUp(${fu.id})">交付</button>`:''}
          ${canCancel?`<button class="fu-btn-cancel" onclick="cancelFollowUp(${fu.id})" title="撤销跟单">×</button>`:''}
        </div>`;
      }
    }

    return `<div class="fu-row ${statusCls}">
      <div class="fu-row-head">
        <span class="fu-product">${esc(fu.product)}</span>
        ${ordererHtml}
        <span class="fu-due" ${dueWarn}>截止 ${esc(fu.due_date)}</span>
        <span class="fu-status ${statusCls}">${statusLabel}</span>
      </div>
      ${noteHtml}
      ${action}
    </div>`;
  }).join('');
  return `<div class="td-section">
    <div class="td-section-title">跟单产出 <span style="color:var(--t3);font-weight:600;font-size:11px;margin-left:6px">${fus.length} 条</span></div>
    <div class="fu-list">${rows}</div>
  </div>`;
}

async function editTaskCover(taskId){
  const t=cachedTasks.find(t=>t.id===taskId);
  if(!t)return;
  const cur=parseCoverUrls(t.cover_url);
  const def=cur.join('\n');
  const input=prompt('粘贴封面 URL（图片或 mp4 视频，多条用换行分隔）：',def);
  if(input===null)return;
  const urls=input.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const cover_url=urls.length?(urls.length===1?urls[0]:JSON.stringify(urls)):null;
  try{
    await sbRpc('task_update',{p_id:taskId,p_fields:{cover_url}});
    t.cover_url=cover_url;
    _renderTaskDetailView(t);renderTasks();
    showToast('封面已更新');
  }catch(e){showToast('保存失败：'+(e?.message||''),'var(--red)');}
}
async function editFollowUpCover(fuId){
  const fu=cachedFollowUps.find(f=>f.id===fuId);
  if(!fu)return;
  const cur=parseCoverUrls(fu.cover_url);
  const def=cur.join('\n');
  const input=prompt('粘贴跟单封面 URL（图片或 mp4 视频，多条用换行分隔）：',def);
  if(input===null)return;
  const urls=input.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const cover_url=urls.length?(urls.length===1?urls[0]:JSON.stringify(urls)):null;
  try{
    await sbRpc('task_followup_update_stat',{
      p_id:fuId,
      p_stat_cost:fu.stat_cost,
      p_pay_amount:fu.pay_amount,
      p_stat_date_map:fu.stat_date_map,
      p_cover_url:cover_url,
    });
    fu.cover_url=cover_url;
    const parent=cachedTasks.find(t=>t.id===fu.parent_task_id);
    if(parent)_renderTaskDetailView(parent);
    renderTasks();
    showToast('封面已更新');
  }catch(e){showToast('保存失败：'+(e?.message||''),'var(--red)');}
}

async function completeFollowUp(id){
  const fu=cachedFollowUps.find(f=>f.id===id);
  if(!fu)return;
  const urlEl=document.getElementById('fu-url-'+id);
  const ptsEl=document.getElementById('fu-pts-'+id);
  const url=(urlEl?.value||'').trim();
  const pts=parseInt(ptsEl?.value||'0');
  if(!url){showToast('请填成片链接','var(--red)');urlEl?.focus();return;}
  if(!pts||pts<1){showToast('请填积分消耗','var(--red)');ptsEl?.focus();return;}
  const acct=cachedAccounts.find(a=>a.name===fu.product);
  if(!acct){showToast(`未找到产品「${fu.product}」的积分账户`,'var(--red)');return;}
  if(pts>acct.remain){
    if(!confirm(`扣减 ${pts} 分将让账户「${fu.product}」剩余 ${acct.remain-pts}（透支 ${pts-acct.remain}），继续？`))return;
  }
  const parent=cachedTasks.find(t=>t.id===fu.parent_task_id);
  const orderer=followUpOrdererUser(fu);
  try{
    setLoad(true);
    // 1. 扣积分账户
    const newRemain=acct.remain-pts;
    await sbRpc('account_upsert',{p_id:acct.id,p_remain:newRemain});
    acct.remain=newRemain;
    // 2. 写积分日志
    const note=`[跟单] ${parent?.name||''} / ${orderer?.display_name||''} / ${fu.product}`;
    const logRet=await sbRpc('log_create',{p_name:acct.name,p_type:'扣除',p_delta:pts,p_remain:newRemain,p_note:note,p_team_id:acct.team_id});
    if(logRet)cachedLogs.unshift(logRet);
    // 3. 标记跟单 done + 写 credit_cost
    const updated=await sbRpc('task_followup_complete',{p_id:id,p_task_url:url,p_credit_cost:pts});
    Object.assign(fu,updated);
    // 4. 通知跟单 orderer
    if(fu.orderer_id&&parent)await sendNotif(fu.orderer_id,'你的跟单已交付',`制作完成了《${parent.name}》的跟单产品「${fu.product}」，扣 ${pts} 积分`,parent.id);
    opLog('交付跟单','task_followup',String(id),fu.product,{url,pts});
    if(parent)_renderTaskDetailView(parent);
    renderTasks();
    showToast(`已交付，扣 ${pts} 分`);
  }catch(e){
    showToast('交付失败：'+(e?.message||''),'var(--red)');
  }finally{setLoad(false);}
}

async function cancelFollowUp(id){
  const fu=cachedFollowUps.find(f=>f.id===id);
  if(!fu)return;
  if(!confirm(`撤销跟单「${fu.product}」？`))return;
  try{
    setLoad(true);
    await sbRpc('task_followup_cancel',{p_id:id});
    fu.status='cancelled';
    const parent=cachedTasks.find(t=>t.id===fu.parent_task_id);
    if(parent?.assignee_id)await sendNotif(parent.assignee_id,'跟单已撤销',`${currentUser?.display_name||'编导'} 撤销了《${parent.name}》的跟单产品「${fu.product}」`,parent.id);
    opLog('撤销跟单','task_followup',String(id),fu.product,{});
    if(parent)_renderTaskDetailView(parent);
    renderTasks();
    showToast('已撤销');
  }catch(e){
    showToast('撤销失败：'+(e?.message||''),'var(--red)');
  }finally{setLoad(false);}
}

// ════════════════════════════════════════════════════════════════
// §11 TASK DETAIL  —  任务详情弹窗
// ════════════════════════════════════════════════════════════════
function openTaskDetail(id){
  const task=cachedTasks.find(t=>t.id===id);
  if(!task)return;
  _renderTaskDetailView(task);
  document.getElementById('task-detail-overlay').classList.add('show');
}
function _renderTaskDetailView(task){
  document.getElementById('task-detail-body').innerHTML=_buildTaskDetailHtml(task);
  if(task.status==='done'&&parseTaskUrls(task.task_url).length>1)loadUrlBreakdown(task);
  _bindTaskDetailAutoSave(task.id);
}
// 渲染可编辑徽章：admin/可编辑者看到 select 风格徽章，普通用户看普通 badge
function _renderEditableBadge(task,key,opts,canEdit,labelPrefix,extraClass){
  const cur=task[key]??'';
  if(!canEdit){
    const curLabel=opts.find(o=>o[0]==cur)?.[1]||cur;
    if(!curLabel)return '';
    return `<span class="badge ${extraClass||''}" style="background:var(--bg4);color:var(--t2)">${esc(labelPrefix?labelPrefix+'：':'')}${esc(curLabel)}</span>`;
  }
  const optHtml=opts.map(([v,l])=>`<option value="${esc(String(v))}" ${String(v)===String(cur)?'selected':''}>${esc(l)}</option>`).join('');
  return `<select class="td-badge-edit" data-key="${key}" onchange="applyTaskField(${task.id},'${key}',this.value||null)">${optHtml}</select>`;
}
function _renderStatusTabs(task,canEdit){
  const stages=[
    {key:'pending',label:'待分配',activeLabel:task.assignee?'已分配·待制作':'待分配'},
    {key:'inprogress',label:'制作中'},
    {key:'done',label:'已完成'},
  ];
  return `<div class="td-status-tabs">${stages.map(s=>{
    const active=task.status===s.key;
    const cls='td-status-tab'+(active?' active td-status-'+s.key:'')+(canEdit?'':' td-readonly');
    const labelText=active&&s.activeLabel?s.activeLabel:s.label;
    const click=canEdit?`onclick="switchTaskStatus(${task.id},'${s.key}')"`:'';
    return `<div class="${cls}" ${click}>${labelText}</div>`;
  }).join('')}</div>`;
}
function _buildTaskDetailHtml(task){
  const id=task.id;
  const isAdmin=currentUser?.role==='admin';
  const canEdit=isAdmin||currentUser?.role==='member'||(currentUser?.role==='editor'&&task.orderer===currentUser?.display_name);
  const asgn=task.assignee;

  // 元信息：#id · 创建时间 · 下单人 · 数量
  const createdStr=task.created_at?fmtTime(new Date(task.created_at)):'';
  const metaParts=[`#${id}`];
  if(createdStr)metaParts.push('创建 '+createdStr);
  if(task.orderer)metaParts.push('下单 '+task.orderer);
  if(!canEdit&&task.quantity>1)metaParts.push('×'+task.quantity+' 条');

  // 可编辑徽章：难度 / 分类 / 项目 / 素材类型（只读）
  const diffBadge=_renderEditableBadge(task,'difficulty',Object.entries(DL),canEdit);
  const kindBadge=_renderEditableBadge(task,'task_kind',[['','未分类'],['成片','成片'],['素材','素材']],canEdit);
  const prodOpts=[['','无项目']].concat(cachedAccounts.map(a=>[a.name,a.name]));
  const prodBadge=_renderEditableBadge(task,'product',prodOpts,canEdit);
  const matBadge=task.material_type?`<span class="badge" style="background:var(--bg4);color:var(--t3)">${esc(task.material_type)}</span>`:'';
  // 渠道徽章（带默认 douyin 兜底）
  const _taskCh={...task,channel:task.channel||'douyin'};
  const channelBadge=_renderEditableBadge(_taskCh,'channel',[['douyin','抖音'],['wechat','视频号']],canEdit);

  // 截止日期：admin 可点击编辑
  const dueHtml=canEdit
    ?`<span class="td-due-edit">截止：<input type="date" value="${esc(task.due_date||'')}" onchange="applyTaskField(${id},'due_date',this.value||null)"></span>`
    :(task.due_date?`<span>截止：${esc(task.due_date)}</span>`:'');

  // 状态条
  const statusTabs=_renderStatusTabs(task,canEdit);

  // 制作人
  let assignSection='';
  if(isAdmin){
    const opts=cachedUsers.filter(u=>u.role==='member').map(u=>
      `<option value="${u.id}" ${asgn?.id===u.id?'selected':''}>${esc(u.display_name)}</option>`
    ).join('');
    const _lCutoff=Date.now()-7*86400000;
    const _lTid=getEffectiveTeamId();
    const _lProd=task.product||null;
    const _lMap=new Map(cachedUsers.filter(u=>u.role==='member'&&(_lTid==null||u.team_id===_lTid)).map(u=>[u.id,{user:u,total:0,diffs:{}}]));
    for(const t of cachedTasks){
      if(!t.assignee_id||!t.created_at)continue;
      if(_lTid!=null&&t.team_id!=null&&t.team_id!==_lTid)continue;
      if(new Date(t.created_at).getTime()<_lCutoff)continue;
      const _lr=_lMap.get(t.assignee_id);
      if(!_lr)continue;
      _lr.total++;
      if(_lProd&&t.product===_lProd&&t.difficulty)_lr.diffs[t.difficulty]=(_lr.diffs[t.difficulty]||0)+1;
    }
    const loadRows=[..._lMap.values()].filter(r=>r.total>0).sort((a,b)=>b.total-a.total);
    const loadHtml=loadRows.map(r=>{
      const diffEntries=Object.entries(r.diffs).sort((a,b)=>a[0].localeCompare(b[0]));
      const diffHtml=diffEntries.length
        ?diffEntries.map(([d,c])=>`<span class="alp-diff alp-diff-${d}">${esc((DL[d]||d).replace(/^t\d\s*/,''))}×${c}</span>`).join('')
        :`<span style="color:var(--t3);font-size:10px">—</span>`;
      return `<span class="td-load-item"><span class="alp-dot" style="background:${esc(r.user.color||'#7A8599')}"></span>${esc(r.user.display_name)}<span class="td-load-diffs">${diffHtml}</span></span>`;
    }).join('');
    assignSection=`<div class="td-assignee-row">
      <select class="fs" id="td-assignee" onchange="applyTaskField(${id},'assignee_id',this.value?parseInt(this.value):null)"><option value="">未分配</option>${opts}</select>
      ${asgn?`<div class="av-sm" style="background:${asgn.color}">${esc(asgn.display_name[0])}</div>`:''}
    </div>
    ${loadRows.length?`<div class="td-load-bar">${loadHtml}</div>`:''}`;
  } else {
    assignSection=`<div class="td-assignee-row">
      ${asgn?`<div class="av-sm" style="background:${asgn.color}">${esc(asgn.display_name[0])}</div><span style="font-size:13px">${esc(asgn.display_name)}</span>`:'<span style="font-size:13px;color:var(--t3)">未分配</span>'}
    </div>`;
  }

  // 备注（失焦自动保存）
  const notesSection=canEdit
    ?`<div class="td-textarea-wrap">
        <textarea class="fi" id="td-notes" style="min-height:76px;font-size:12px;line-height:1.6;resize:vertical" placeholder="添加备注 / 脚本...">${esc(task.notes||'')}</textarea>
      </div>`
    :(task.notes?`<div class="td-notes-readonly">${esc(task.notes)}</div>`:'<span style="font-size:12px;color:var(--t3)">暂无备注</span>');

  // 素材链接区（保留原逻辑，加 onblur 自动保存）
  const _qty=taskQty(task);
  const _existingUrls=parseTaskUrls(task.task_url);
  const _urlInputsHtml=canEdit
    ?Array.from({length:_qty},(_,i)=>{
        const v=_existingUrls[i]||'';
        return `<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px">
          ${_qty>1?`<span style="font-size:11px;color:var(--t3);white-space:nowrap;min-width:20px">${i+1}.</span>`:''}
          <input class="fi" type="url" id="td-url-${i}" value="${esc(v)}" placeholder="粘贴链接..." style="flex:1;font-size:12px">
        </div>`;
      }).join('')
    :_existingUrls.length
      ?_existingUrls.map((u,i)=>`<div style="margin-bottom:4px">${_qty>1?`<span style="font-size:11px;color:var(--t3)">${i+1}. </span>`:''}<a href="${esc(u)}" target="_blank" rel="noopener" style="font-size:12px;color:var(--blue);word-break:break-all">${esc(u)}</a></div>`).join('')
      :'<span style="font-size:12px;color:var(--t3)">暂无链接</span>';
  const _hasUrls=_existingUrls.length>0;
  const _multiUrl=_existingUrls.length>1;
  const _detailRs=task.stat_cost!=null?getTaskStatForRange(task):null;
  const _taskRoi=_detailRs&&_detailRs.cost>0?(_detailRs.pay/_detailRs.cost).toFixed(2):null;
  const statCostSection=task.status==='done'?`<div class="td-section">
    <div class="td-section-title">收益统计</div>
    <div class="td-stat-row">
      <div class="td-stat-cell">
        <span class="td-stat-lbl">${_multiUrl?'总消耗':'消耗'}</span>
        <span id="td-stat-cost" class="td-stat-val" style="color:var(--orange)">${_detailRs!=null?Number(_detailRs.cost).toLocaleString():'—'}</span>
      </div>
      <div class="td-stat-cell">
        <span class="td-stat-lbl">${_multiUrl?'总成交':'成交金额'}</span>
        <span id="td-pay-amount" class="td-stat-val" style="color:var(--green)">${_detailRs!=null?Number(_detailRs.pay).toLocaleString():'—'}</span>
      </div>
      <div class="td-stat-cell">
        <span class="td-stat-lbl">ROI</span>
        <span id="td-roi" class="td-stat-val" style="color:var(--blue)">${_taskRoi??'—'}</span>
      </div>
      ${_hasUrls?`<button onclick="syncStatCost(${id})" style="margin-left:4px;padding:5px 12px;border-radius:8px;border:none;background:var(--orange-bg);color:var(--orange);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit">同步</button>`:''}
      <button onclick="editTaskCover(${id})" style="padding:5px 12px;border-radius:8px;border:none;background:var(--blue-bg);color:var(--blue);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit" title="手填封面 URL（图片或视频）">封面</button>
      <span id="sync-err" style="font-size:12px;color:var(--red)"></span>
    </div>
    ${_multiUrl?`<div style="margin-top:10px">
      <div class="td-stat-lbl" style="margin-bottom:6px">分素材明细</div>
      <div id="td-breakdown-rows" style="font-size:12px;color:var(--t3)">加载中...</div>
    </div>`:''}
  </div>`:'';
  const canViewArchive=isAdmin||currentUser?.role==='member';
  const canEditArchive=canViewArchive&&(isAdmin||(currentUser?.role==='member'&&task.assignee_id===currentUser?.id));
  const hasArchive=!!(task.ai_prompt||task.problems_and_issues);
  const archiveSection=(task.status==='done'&&canViewArchive&&task.task_kind!=='成片')?`<div class="td-section">
    <div class="td-section-title">素材档案 ${canEditArchive?`<button onclick="openArchiveEdit(${id})" style="margin-left:auto;padding:2px 8px;border-radius:6px;border:none;background:var(--bg4);color:var(--t2);font-size:11px;font-weight:600;cursor:pointer;font-family:inherit">${hasArchive?'编辑':'补录'}</button>`:''}</div>
    <div id="archive-view-${id}">
      ${hasArchive?`
        ${task.ai_prompt?`<div style="margin-bottom:12px">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:5px">
            <span style="font-size:12px;font-weight:600;color:var(--t2)">AI 提示词</span>
            <button data-text="${esc(task.ai_prompt||'')}" onclick="copyText(this.dataset.text,this)" style="padding:2px 8px;border-radius:6px;border:none;background:var(--bg4);color:var(--t2);font-size:11px;font-weight:600;cursor:pointer;font-family:inherit">复制</button>
          </div>
          <div style="font-size:12px;color:var(--t1);line-height:1.6;white-space:pre-wrap;background:var(--bg3);border-radius:8px;padding:10px 12px;word-break:break-all">${esc(task.ai_prompt)}</div>
        </div>`:''}
        ${task.problems_and_issues?`<div>
          <div style="font-size:12px;font-weight:600;color:var(--t2);margin-bottom:5px">遇到的问题/不足</div>
          <div style="font-size:12px;color:var(--t2);line-height:1.6;white-space:pre-wrap;background:var(--bg3);border-radius:8px;padding:10px 12px;border-left:3px solid var(--sep2)">${esc(task.problems_and_issues)}</div>
        </div>`:''}
      `:`<div style="font-size:12px;color:var(--t3);padding:8px 0">${canEditArchive?'尚未填写档案，点击「补录」按钮添加':'该素材档案信息尚未填写'}</div>`}
    </div>
    <div id="archive-edit-${id}" style="display:none">
      <div class="fg" style="margin-bottom:10px">
        <label class="fl">AI 提示词 *</label>
        <textarea class="fi" id="ae-prompt-${id}" style="min-height:80px;font-size:12px;line-height:1.6;resize:vertical" placeholder="粘贴你这次使用的完整 prompt">${esc(task.ai_prompt||'')}</textarea>
      </div>
      <div class="fg" style="margin-bottom:8px">
        <label class="fl">遇到的问题/不足 *</label>
        <textarea class="fi" id="ae-problems-${id}" style="min-height:70px;font-size:12px;line-height:1.6;resize:vertical" placeholder="简要描述本次制作中遇到的问题">${esc(task.problems_and_issues||'')}</textarea>
        <div id="ae-quick-tags-${id}" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px"></div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <button onclick="saveArchive(${id})" style="padding:8px 16px;border-radius:8px;border:none;background:var(--blue);color:#fff;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit">保存档案</button>
        <button onclick="closeArchiveEdit(${id})" style="padding:8px 16px;border-radius:8px;border:none;background:var(--bg4);color:var(--t2);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit">取消</button>
        <span id="ae-msg-${id}" style="font-size:12px;color:var(--green)"></span>
      </div>
    </div>
  </div>`:'';

  // 重组 URL section：标题行内嵌"条数"控制 + 保存提示，输入框失焦自动保存（在 _bindTaskDetailAutoSave 里绑定）
  const qtyControlHtml=canEdit?`<div style="display:inline-flex;align-items:center;gap:6px;margin-left:8px">
    <span style="font-size:11px;color:var(--t3)">条数</span>
    <input class="fi" type="number" id="td-qty" min="1" max="99" value="${_qty}" style="width:50px;font-size:11px;text-align:center;padding:3px 6px">
    <button onclick="saveTaskQty(${id})" style="padding:3px 8px;border-radius:6px;border:none;background:var(--bg4);color:var(--t1);font-size:11px;font-weight:600;cursor:pointer;font-family:inherit">更新</button>
  </div>`:'';
  const urlControlHtml=canEdit?`<div style="display:inline-flex;align-items:center;gap:6px;margin-left:8px;flex-wrap:wrap">
    <input type="file" id="td-url-csv-${id}" accept=".csv" style="display:none" onchange="importTaskUrlsFromCsv(${id})">
    <button onclick="document.getElementById('td-url-csv-${id}').click()" style="padding:3px 10px;border-radius:6px;border:1px solid var(--blue);background:var(--blue-bg);color:var(--blue);font-size:11px;font-weight:600;cursor:pointer;font-family:inherit" title="从 CSV 批量导入链接（GBK 编码，含「视频链接」列）">📤 表格导入</button>
  </div>`:'';
  const urlSectionHtml=task.status==='done'?`<div class="td-section">
    <div class="td-section-title">素材链接${urlControlHtml}<span class="td-save-hint" id="td-url-hint"></span></div>
    ${_urlInputsHtml}
  </div>`:'';

  // 积分消耗显示
  const creditSection=(task.status==='done'&&task.credit_cost>0)?`<div class="td-section">
    <div style="display:flex;align-items:center;gap:8px"><span style="font-size:12px;color:var(--t2)">积分消耗</span><span style="font-size:15px;font-weight:800;color:var(--red)">-${task.credit_cost.toLocaleString()}</span></div>
  </div>`:'';

  const canFollowUp=currentUser?.role==='editor'&&task.status!=='done';
  const followUpBtnHtml=canFollowUp?`<button class="td-followup-btn" onclick="openFollowUpModal(${id})" title="编导跟单：为其他产品复用本任务的参考素材和脚本">+1 跟单</button>`:'';
  const _fuCnt=followUpsOf(id).length;
  const titleFuBadge=_fuCnt>0?`<span class="td-fu-indicator" title="${_fuCnt} 条跟单">跟单×${_fuCnt}</span>`:'';
  return `
    <div class="td-section td-first">
      <div class="td-title-row"><div class="td-title"${canEdit?` ondblclick="renameTaskTitle(${id},this)" title="双击改名" style="cursor:text"`:''}>${esc(task.name)}</div>${titleFuBadge}${followUpBtnHtml}</div>
      <div class="td-meta">${metaParts.map(esc).join(' · ')}${dueHtml?' · '+dueHtml:''}</div>
      <div class="td-meta-row">${channelBadge}${diffBadge}${kindBadge}${prodBadge}${matBadge}${qtyControlHtml}</div>
      ${taskAttachmentHtml(task)}
    </div>
    <div class="td-section">
      <div class="td-section-title">状态</div>
      ${statusTabs}
    </div>
    <div class="td-section">
      <div class="td-section-title">制作人</div>
      ${assignSection}
    </div>
    <div class="td-section">
      <div class="td-section-title">备注 / 脚本<span class="td-save-hint" id="td-notes-hint"></span></div>
      ${notesSection}
    </div>
    ${_renderFollowUpsSection(task)}
    ${urlSectionHtml}
    ${creditSection}
    ${statCostSection}
    ${archiveSection}
    ${canEdit?`<button class="td-delete-btn" onclick="deleteTask(${id})">删除任务</button>`:''}
  `;
}
function closeTaskDetail(){document.getElementById('task-detail-overlay').classList.remove('show');}
function renameTaskTitle(id,el){
  const cur=el.textContent.trim();
  const inp=document.createElement('input');
  inp.value=cur;
  inp.style.cssText='width:100%;font-size:inherit;font-weight:inherit;color:inherit;background:var(--bg3);border:1px solid var(--blue);border-radius:6px;padding:4px 8px;font-family:inherit;box-sizing:border-box;outline:none';
  el.textContent='';el.appendChild(inp);inp.focus();inp.select();
  let done=false;
  const commit=async()=>{
    if(done)return;done=true;
    const val=inp.value.trim();
    if(!val||val===cur){el.textContent=cur;return;}
    el.textContent=val;
    await applyTaskField(id,'name',val);
  };
  inp.addEventListener('blur',commit);
  inp.addEventListener('keydown',e=>{
    if(e.key==='Enter'){e.preventDefault();commit();}
    if(e.key==='Escape'){done=true;el.textContent=cur;}
  });
}

// ── 任务详情：可编辑字段统一保存入口
async function applyTaskField(id,key,value){
  const t=cachedTasks.find(t=>t.id===id);
  if(!t)return;
  const patch={[key]:value};
  // 状态变更副作用
  if(key==='status'){
    if(value==='done'&&!t.completed_at)patch.completed_at=new Date().toISOString();
    else if(value!=='done')patch.completed_at=null;
  }
  try{
    await sbRpc('task_update',{p_id:id,p_fields:patch});
    Object.assign(t,patch);
    // 副作用：assignee 同步并通知
    if(key==='assignee_id'){
      const u=value?cachedUsers.find(u=>u.id===value):null;
      t.assignee=u?{id:u.id,display_name:u.display_name,color:u.color}:null;
      if(u)await sendNotif(u.id,'你有一个新任务','任务：'+t.name+(t.orderer?' / 下单人：'+t.orderer:''),id);
    }
    // 状态切到 done 时通知下单人
    if(key==='status'&&value==='done'){
      const orderer=cachedUsers.find(u=>u.display_name===t.orderer);
      if(orderer)await sendNotif(orderer.id,'你的订单已完成','任务：'+t.name,id);
    }
    _renderTaskDetailView(t);
    renderTasks();updatePipeCounts();refreshCharts();
  }catch(e){
    showToast('保存失败：'+(e?.message||'未知错误'),'var(--red)');
  }
}
function switchTaskStatus(id,newStatus){
  const t=cachedTasks.find(t=>t.id===id);
  if(!t||t.status===newStatus)return;
  if(newStatus==='done'){enterCompleteMode(id);return;}
  applyTaskField(id,'status',newStatus);
}
function enterCompleteMode(id){
  const task=cachedTasks.find(t=>t.id===id);
  if(!task)return;
  const isZP=task.task_kind==='成片';
  const body=document.getElementById('task-detail-body');
  body.innerHTML=`
    <div class="td-section td-first">
      <button type="button" class="td-complete-back" onclick="exitCompleteMode(${id})">← 返回详情</button>
      <div class="td-title" style="margin-top:10px">${esc(task.name)}</div>
      <div class="td-meta"><span>#${id}</span>${task.orderer?'<span>下单 '+esc(task.orderer)+'</span>':''}${task.quantity>1?'<span>×'+task.quantity+' 条</span>':''}</div>
    </div>
    <div class="td-section">
      <div class="td-section-title">${isZP?'标记为已完成':'记录积分消耗 / 完成任务'}</div>
      <div id="complete-form">
        <div class="fg"><label class="fl">平台 *</label><select class="fs" id="cf-platform"><option value="">请选择</option><option value="jiemeng">即梦</option><option value="tapnow">tapnow</option><option value="cloud">云管家</option></select></div>
        <div class="fg"><label class="fl">素材名称 *</label><input class="fi" type="text" id="cf-material" placeholder="输入素材名称"></div>
        <div class="fg" id="cf-urls-wrapper"><label class="fl">素材链接 *</label><div id="cf-urls-container"></div></div>
        <div class="fg"><label class="fl">积分消耗 *</label><input class="fi" type="number" id="cf-pts" placeholder="本次消耗积分" min="1" oninput="saveCfDraftCurrent()"></div>
        <div class="fg"><label class="fl">AI 提示词 *</label><textarea class="fi" id="cf-ai-prompt" rows="3" placeholder="粘贴你这次使用的完整 prompt（至少 10 字）" style="min-height:76px;resize:vertical;font-size:12px;line-height:1.6" oninput="saveCfDraftCurrent()"></textarea></div>
        <div class="fg">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:5px">
            <label class="fl" style="margin:0">遇到的问题/不足 *</label>
            <span id="cf-edit-tags-btn" style="display:none;font-size:11px;color:var(--blue);cursor:pointer;font-weight:600" onclick="openTagEditor()">⚙ 编辑标签</span>
          </div>
          <div id="cf-quick-tags" style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px"></div>
          <textarea class="fi" id="cf-problems" rows="3" placeholder="简要描述本次制作中遇到的问题（至少 2 字）" style="min-height:60px;resize:vertical;font-size:12px;line-height:1.6" oninput="saveCfDraftCurrent()"></textarea>
        </div>
        <div class="err-msg" id="cf-err"></div>
        <div class="modal-row" style="margin-top:4px">
          <button class="btn-sec" onclick="exitCompleteMode(${id})">取消</button>
          <button class="btn-p" style="flex:1;margin-top:0" onclick="confirmComplete(${id})">${isZP?'标记为已完成':'状态已完成并扣分'}</button>
        </div>
      </div>
    </div>
  `;
  // 复用 showCompleteForm 内的字段初始化逻辑（cf-urls / draft / 隐藏成片字段 / 标签）
  showCompleteForm(id);
}
function exitCompleteMode(id){
  const t=cachedTasks.find(t=>t.id===id);
  if(t)_renderTaskDetailView(t);
}
// 失焦自动保存：备注 + 素材链接
function _bindTaskDetailAutoSave(id){
  const notes=document.getElementById('td-notes');
  if(notes){
    let last=notes.value;
    notes.addEventListener('input',()=>{
      if(notes.value!==last)_setSaveHint('td-notes-hint','dirty','未保存');
    });
    notes.addEventListener('blur',async()=>{
      if(notes.value===last)return;
      _setSaveHint('td-notes-hint','saving','保存中…');
      try{
        await sbRpc('task_update',{p_id:id,p_fields:{notes:notes.value.trim()||null}});
        const t=cachedTasks.find(t=>t.id===id);
        if(t)t.notes=notes.value.trim()||null;
        last=notes.value;
        _setSaveHint('td-notes-hint','saved','已保存');
      }catch(e){_setSaveHint('td-notes-hint','dirty','保存失败');}
    });
  }
  // URL 输入框失焦自动保存（保存所有非空 URL）
  const urlInputs=document.querySelectorAll('[id^="td-url-"]');
  urlInputs.forEach(inp=>{
    let last=inp.value;
    inp.addEventListener('input',()=>{
      if(inp.value!==last)_setSaveHint('td-url-hint','dirty','未保存');
    });
    inp.addEventListener('blur',async()=>{
      if(inp.value===last)return;
      _setSaveHint('td-url-hint','saving','保存中…');
      try{
        const t=cachedTasks.find(t=>t.id===id);
        const qty=taskQty(t);
        const urls=Array.from({length:qty},(_,i)=>document.getElementById('td-url-'+i)?.value.trim()||'').filter(Boolean);
        const taskUrl=urls.length?JSON.stringify(urls):null;
        await sbRpc('task_update',{p_id:id,p_fields:{task_url:taskUrl}});
        if(t)t.task_url=taskUrl;
        last=inp.value;
        _setSaveHint('td-url-hint','saved','已保存');
        renderTasks();
      }catch(e){_setSaveHint('td-url-hint','dirty','保存失败');}
    });
  });
}
function _setSaveHint(elId,state,text){
  const el=document.getElementById(elId);
  if(!el)return;
  el.className='td-save-hint '+state;
  el.textContent=text;
  if(state==='saved'){
    setTimeout(()=>{if(el&&el.textContent===text){el.textContent='';el.className='td-save-hint';}},2000);
  }
}
function openUrlPicker(urls){
  const list=document.getElementById('url-picker-list');
  if(!list)return;
  list.innerHTML=urls.map((url,i)=>{
    const vid=url.match(/video-detail\/(\d+)/)?.[1];
    const label=vid?`视频 #${vid}`:url.length>40?url.slice(0,37)+'...':url;
    return`<button type="button" data-idx="${i}" style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:10px;border:1px solid var(--sep);background:var(--bg3);color:var(--t1);font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;text-align:left;width:100%;transition:background .12s" onmouseover="this.style.background='var(--bg4)'" onmouseout="this.style.background='var(--bg3)'">
      <span style="font-size:11px;color:var(--t3);min-width:20px">${i+1}.</span>
      <span style="flex:1;color:var(--blue)">${esc(label)}</span>
      <span style="color:var(--t3)">↗</span>
    </button>`;
  }).join('');
  list.querySelectorAll('button[data-idx]').forEach(btn=>{
    btn.addEventListener('click',()=>{window.open(urls[+btn.dataset.idx],'_blank');closeUrlPicker();});
  });
  document.getElementById('url-picker-overlay').classList.add('show');
}
function closeUrlPicker(){document.getElementById('url-picker-overlay')?.classList.remove('show');}
function openTaskUrls(taskId){
  const task=cachedTasks.find(t=>t.id===taskId);
  const urls=parseTaskUrls(task?.task_url);
  if(!urls.length)return;
  if(urls.length===1){window.open(urls[0],'_blank');return;}
  openUrlPicker(urls);
}
async function loadUrlBreakdown(task){
  const el=document.getElementById('td-breakdown-rows');
  if(!el)return;
  const urls=parseTaskUrls(task.task_url);
  try{
    let results;
    // 优先从 stat_date_map 缓存计算，无需发请求
    if(task.stat_date_map){
      let dm;try{dm=JSON.parse(task.stat_date_map);}catch(e){dm=null;}
      if(dm?.byUrl){
        const today=new Date();const todayStr=dateKey(today);
        let start=null,end=null;
        if(costDateRange==='today'){start=end=todayStr;}
        else if(costDateRange==='7d'){end=todayStr;start=dateKey(new Date(today.getFullYear(),today.getMonth(),today.getDate()-6));}
        else if(costDateRange==='30d'){end=todayStr;start=dateKey(new Date(today.getFullYear(),today.getMonth(),today.getDate()-29));}
        else if(costDateRange==='specific'&&(costDateStart||costDateEnd)){start=costDateStart||'2020-01-01';end=costDateEnd||todayStr;}
        results=urls.map(url=>{
          const vid=url.match(/video-detail\/(\d+)/)?.[1];
          if(!vid)return{url,err:'链接格式无效'};
          const urlDaily=dm.byUrl[vid]||{};
          let cost=0,pay=0;
          for(const [date,d] of Object.entries(urlDaily)){
            if((!start||date>=start)&&(!end||date<=end)){cost+=d.cost??0;pay+=d.pay??0;}
          }
          return{url,statCost:cost,pay};
        });
      }
    }
    // 兜底：API 请求
    if(!results){
      results=await Promise.all(urls.map(async url=>{
        const match=url.match(/video-detail\/(\d+)/);
        if(!match)return{url,err:'链接格式无效'};
        try{
          const r=await fetchVideoStatCost(parseInt(match[1]));
          return{url,statCost:r.statCost,pay:r.payOrderAmount};
        }catch(e){return{url,err:e.message};}
      }));
    }
    const fmtN=n=>Number(n).toLocaleString(undefined,{maximumFractionDigits:0});
    const header=`<div style="display:flex;gap:8px;align-items:center;padding:2px 0 4px;font-size:10px;font-weight:600;color:var(--t3);letter-spacing:.05em">
      <span style="min-width:20px">#</span>
      <span style="flex:1">视频 ID</span>
      <span style="min-width:60px;text-align:right">消耗</span>
      <span style="min-width:60px;text-align:right">成交</span>
      <span style="min-width:36px;text-align:right">ROI</span>
    </div>`;
    const rows=results.map((r,i)=>{
      const vid=r.url.match(/video-detail\/(\d+)/)?.[1]||'?';
      if(r.err)return`<div style="display:flex;gap:8px;align-items:center;padding:5px 0;border-top:1px solid var(--sep2)">
        <span style="color:var(--t3);min-width:20px">${i+1}.</span>
        <a href="${esc(r.url)}" target="_blank" style="flex:1;color:var(--blue);font-size:11px">#${esc(vid)}</a>
        <span style="color:var(--red);font-size:11px">${esc(r.err)}</span>
      </div>`;
      const roi=r.statCost>0?(r.pay/r.statCost).toFixed(2):null;
      return`<div style="display:flex;gap:8px;align-items:center;padding:5px 0;border-top:1px solid var(--sep2)">
        <span style="color:var(--t3);min-width:20px">${i+1}.</span>
        <a href="${esc(r.url)}" target="_blank" style="flex:1;color:var(--blue);font-size:11px">#${esc(vid)}</a>
        <span style="color:var(--orange);font-weight:700;font-size:12px;min-width:60px;text-align:right;font-variant-numeric:tabular-nums">${fmtN(r.statCost)}</span>
        <span style="color:var(--green);font-weight:700;font-size:12px;min-width:60px;text-align:right;font-variant-numeric:tabular-nums">${fmtN(r.pay)}</span>
        <span style="color:var(--blue);font-weight:700;font-size:12px;min-width:36px;text-align:right">${roi??'—'}</span>
      </div>`;
    }).join('');
    el.innerHTML=header+rows;
  }catch(e){if(el)el.textContent='加载失败: '+e.message;}
}
function copyText(text,btn){
  navigator.clipboard.writeText(text).then(()=>{
    if(btn){const orig=btn.textContent;btn.textContent='已复制';setTimeout(()=>{if(btn)btn.textContent=orig;},1500);}
  }).catch(()=>{
    const ta=document.createElement('textarea');
    ta.value=text;document.body.appendChild(ta);ta.select();document.execCommand('copy');document.body.removeChild(ta);
    if(btn){const orig=btn.textContent;btn.textContent='已复制';setTimeout(()=>{if(btn)btn.textContent=orig;},1500);}
  });
}
async function saveTaskNotes(id){
  const notes=document.getElementById('td-notes').value.trim()||null;
  await sbRpc('task_update',{p_id:id,p_fields:{notes}});
  const t=cachedTasks.find(t=>t.id===id);
  if(t)t.notes=notes;
  const msg=document.getElementById('td-notes-msg');
  if(msg){msg.textContent='已保存';setTimeout(()=>{if(msg)msg.textContent='';},2000);}
}
function showCompleteForm(taskId){
  const task=cachedTasks.find(t=>t.id===taskId);
  const qty=taskQty(task);
  const existing=parseTaskUrls(task?.task_url);
  const cf=document.getElementById('complete-form');
  if(cf)cf.style.display='block';
  const tdAct=document.getElementById('td-actions');
  if(tdAct)tdAct.style.display='none';
  const err=document.getElementById('cf-err');
  if(err)err.textContent='';
  const container=document.getElementById('cf-urls-container');
  if(container){
    container.innerHTML=Array.from({length:qty},(_,i)=>{
      const v=existing[i]||'';
      return `<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px">
        ${qty>1?`<span style="font-size:11px;color:var(--t3);white-space:nowrap;min-width:20px">${i+1}.</span>`:''}
        <input class="fi" type="url" id="cf-url-${i}" value="${esc(v)}" placeholder="https://ygj.chicmax.net/#/video-detail/..." style="flex:1">
      </div>`;
    }).join('')
    +`<div style="margin-top:4px"><input type="file" id="cf-url-csv" accept=".csv" style="display:none" onchange="importCfUrlsFromCsv(${qty})"><button type="button" onclick="document.getElementById('cf-url-csv').click()" style="padding:3px 10px;border-radius:6px;border:1px solid var(--blue);background:var(--blue-bg);color:var(--blue);font-size:11px;font-weight:600;cursor:pointer;font-family:inherit" title="从 CSV 批量导入链接（GBK 编码，含「视频链接」列）">📤 表格导入</button></div>`;
  }
  const form=document.getElementById('complete-form');
  if(form)form.dataset.taskId=taskId;
  const isZP=task?.task_kind==='成片';
  ['cf-platform','cf-material','cf-pts','cf-ai-prompt','cf-problems'].forEach(fid=>{
    const fg=document.getElementById(fid)?.closest('.fg');
    if(fg)fg.style.display=isZP?'none':'';
  });
  const cfBtn=document.querySelector('#complete-form .btn-p');
  if(cfBtn)cfBtn.textContent=isZP?'标记为已完成':'状态已完成并扣分';
  const editBtn=document.getElementById('cf-edit-tags-btn');
  if(editBtn)editBtn.style.display=currentUser?.role==='admin'?'':'none';
  renderQuickTags();
  document.getElementById('cf-ai-prompt').value='';
  document.getElementById('cf-problems').value='';
  if(!isZP){
    const draft=JSON.parse(localStorage.getItem('cf_draft_'+taskId)||'null');
    if(draft){
      if(draft.platform)document.getElementById('cf-platform').value=draft.platform;
      if(draft.material)document.getElementById('cf-material').value=draft.material;
      if(draft.pts)document.getElementById('cf-pts').value=draft.pts;
      if(draft.aiPrompt)document.getElementById('cf-ai-prompt').value=draft.aiPrompt;
      if(draft.problems)document.getElementById('cf-problems').value=draft.problems;
    }
    document.getElementById('cf-platform').focus();
  }
}
function saveCfDraft(id){
  const aiEl=document.getElementById('cf-ai-prompt');
  const pbEl=document.getElementById('cf-problems');
  const d={
    platform:document.getElementById('cf-platform')?.value||'',
    material:document.getElementById('cf-material')?.value||'',
    pts:document.getElementById('cf-pts')?.value||'',
    aiPrompt:aiEl?.value||'',
    problems:pbEl?.value||'',
  };
  localStorage.setItem('cf_draft_'+id,JSON.stringify(d));
}
function saveCfDraftCurrent(){
  const form=document.getElementById('complete-form');
  const id=form?.dataset.taskId;
  if(id)saveCfDraft(parseInt(id));
}
function renderQuickTags(){
  const container=document.getElementById('cf-quick-tags');
  if(!container)return;
  container.innerHTML=cachedQuickTags.map(tag=>
    `<button type="button" onclick="appendQuickTag(${JSON.stringify(tag)})" style="padding:4px 10px;border-radius:20px;border:1px solid var(--sep2);background:var(--bg3);color:var(--t2);font-size:11px;font-weight:500;cursor:pointer;font-family:inherit;transition:background .1s" onmouseover="this.style.background='var(--bg4)'" onmouseout="this.style.background='var(--bg3)'">${esc(tag)}</button>`
  ).join('');
}
function appendQuickTag(tag){
  const ta=document.getElementById('cf-problems');
  if(!ta)return;
  const v=ta.value.trim();
  ta.value=v?v+'；'+tag:tag;
  saveCfDraftCurrent();
}
function openTagEditor(){
  renderTagEditorList();
  document.getElementById('tag-editor-overlay').classList.add('show');
}
function closeTagEditor(){document.getElementById('tag-editor-overlay').classList.remove('show');}
function renderTagEditorList(){
  const list=document.getElementById('tag-editor-list');
  if(!list)return;
  list.innerHTML=cachedQuickTags.map((tag,i)=>
    `<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
      <input class="fi" id="tge-${i}" value="${esc(tag)}" style="flex:1;font-size:13px">
      <button onclick="removeQuickTag(${i})" style="padding:6px 10px;border-radius:8px;border:none;background:var(--red-bg);color:var(--red);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit">删</button>
    </div>`
  ).join('');
}
function removeQuickTag(i){
  cachedQuickTags.splice(i,1);
  renderTagEditorList();
}
function addQuickTag(){
  const inp=document.getElementById('tag-editor-new');
  const v=inp?.value.trim();
  if(!v)return;
  cachedQuickTags.push(v);
  inp.value='';
  renderTagEditorList();
}
async function saveQuickTags(){
  const inputs=document.querySelectorAll('#tag-editor-list input[id^="tge-"]');
  cachedQuickTags=Array.from(inputs).map(i=>i.value.trim()).filter(Boolean);
  const val=JSON.stringify(cachedQuickTags);
  await sbRpc('settings_set',{p_key:'problem_quick_tags',p_value:val});
  closeTagEditor();
  renderQuickTags();
}
function openArchiveEdit(id){
  document.getElementById('archive-view-'+id).style.display='none';
  const editDiv=document.getElementById('archive-edit-'+id);
  editDiv.style.display='';
  const tagsDiv=document.getElementById('ae-quick-tags-'+id);
  if(tagsDiv)tagsDiv.innerHTML=cachedQuickTags.map(t=>`<span onclick="aeAppendTag(${id},'${t.replace(/'/g,"\\'")}')" style="font-size:11px;padding:3px 10px;border-radius:20px;background:var(--bg4);color:var(--t2);cursor:pointer;border:1px solid var(--sep2)">${esc(t)}</span>`).join('');
}
function closeArchiveEdit(id){
  document.getElementById('archive-view-'+id).style.display='';
  document.getElementById('archive-edit-'+id).style.display='none';
}
function aeAppendTag(id,tag){
  const ta=document.getElementById('ae-problems-'+id);
  if(!ta)return;
  const cur=ta.value.trim();
  ta.value=cur?(cur+'\n'+tag):tag;
  ta.focus();
}
async function saveArchive(id){
  const prompt=(document.getElementById('ae-prompt-'+id)?.value||'').trim();
  const problems=(document.getElementById('ae-problems-'+id)?.value||'').trim();
  const msg=document.getElementById('ae-msg-'+id);
  if(prompt.length<10){if(msg){msg.style.color='var(--red)';msg.textContent='AI 提示词至少 10 个字符';}return;}
  if(problems.length<2){if(msg){msg.style.color='var(--red)';msg.textContent='请填写遇到的问题（至少 2 字）';}return;}
  if(msg)msg.textContent='保存中...';
  await sbRpc('task_update',{p_id:id,p_fields:{ai_prompt:prompt,problems_and_issues:problems}});
  const t=cachedTasks.find(t=>t.id===id);
  if(t){t.ai_prompt=prompt;t.problems_and_issues=problems;}
  renderTasks();
  setTimeout(()=>openTaskDetail(id),100);
}
async function changeStatus(id,newStatus){
  const patch={status:newStatus};
  if(newStatus==='done')patch.completed_at=new Date().toISOString();
  await sbRpc('task_update',{p_id:id,p_fields:patch});
  const t=cachedTasks.find(t=>t.id===id);
  if(t){
    Object.assign(t,patch);
    const sl=newStatus==='inprogress'?'制作中':'已完成';
    for(const a of cachedUsers.filter(u=>u.role==='admin'))
      await sendNotif(a.id,'任务状态更新',t.name+' → '+sl,id);
    if(newStatus==='done'){
      const orderer=cachedUsers.find(u=>u.display_name===t.orderer);
      if(orderer)await sendNotif(orderer.id,'你的订单已完成','任务：'+t.name,id);
    }
  }
  closeTaskDetail();
  renderAll();
}
let _completing=false;
async function confirmComplete(id){
  const err=document.getElementById('cf-err');
  const task=cachedTasks.find(t=>t.id===id);
  if(!task)return;
  const isZP=task.task_kind==='成片';
  const qty=taskQty(task);
  const urls=Array.from({length:qty},(_,i)=>document.getElementById('cf-url-'+i)?.value.trim()||'');
  // 成片：链接选填（编辑后通常隔天才能补上链接，所以完成时允许任意空）
  // 素材：链接保持必填
  if(!isZP){
    const emptyIdx=urls.findIndex(u=>!u);
    if(emptyIdx>=0){if(err)err.textContent=`请填写链接 ${emptyIdx+1}`;return;}
  }
  const filledUrls=urls.filter(Boolean);
  const taskUrl=filledUrls.length?JSON.stringify(filledUrls):null;
  const completedAt=new Date();
  const completedDate=dateKey(completedAt);
  if(isZP){
    const taskPatch={status:'done',completed_at:completedAt.toISOString(),due_date:task.due_date===completedDate?task.due_date:completedDate,task_url:taskUrl};
    if(_completing)return;
    _completing=true;setLoad(true);
    try{
      await sbRpc('task_update',{p_id:id,p_fields:taskPatch});
      Object.assign(task,taskPatch);
    }finally{setLoad(false);_completing=false;}
    for(const a of cachedUsers.filter(u=>u.role==='admin'))
      await sendNotif(a.id,'任务已完成',task.name+' / 制作人：'+(currentUser?.display_name||''),id);
    const orderer2=cachedUsers.find(u=>u.display_name===task.orderer);
    if(orderer2)await sendNotif(orderer2.id,'你的订单已完成','任务：'+task.name,id);
    opLog('完成成片','task',String(id),task.name);
    closeTaskDetail();renderAll();
    return;
  }
  const platform=document.getElementById('cf-platform').value;
  const material=document.getElementById('cf-material').value.trim();
  const pts=parseInt(document.getElementById('cf-pts').value);
  if(!task.product){if(err)err.textContent='请先为任务设置所属项目，再完成扣分';return;}
  const acct=cachedAccounts.find(a=>a.name===task.product);
  if(!acct){if(err)err.textContent='未找到所属项目对应的积分账号';return;}
  if(!platform){if(err)err.textContent='请选择平台';return;}
  if(!material){if(err)err.textContent='请填写素材名称';return;}
  if(!pts||pts<=0){if(err)err.textContent='请填写大于 0 的积分消耗';return;}
  const aiPrompt=document.getElementById('cf-ai-prompt')?.value.trim()||'';
  const problems=document.getElementById('cf-problems')?.value.trim()||'';
  if(aiPrompt.length<10){if(err)err.textContent='AI 提示词至少需要 10 字';return;}
  if(problems.length<2){if(err)err.textContent='请填写遇到的问题（至少 2 字）';return;}
  const newRemain=acct.remain-pts;
  const op=currentUser?.display_name||'未知';
  const taskPatch={status:'done',credit_cost:pts,platform,completed_at:completedAt.toISOString(),due_date:task.due_date===completedDate?task.due_date:completedDate,task_url:taskUrl,ai_prompt:aiPrompt,problems_and_issues:problems};
  if(_completing)return;
  _completing=true;setLoad(true);
  try{
    const res=await sbRpc('task_complete',{
      p_id:id,p_fields:taskPatch,p_account_id:acct.id,p_pts:pts,
      p_log_note:material+' / '+op+' / '+(PF[platform]||platform)+' / '+task.name
    });
    Object.assign(task,taskPatch);
    acct.remain=(res&&res.remain!=null)?res.remain:newRemain;
    if(res&&res.log)cachedLogs.unshift(res.log);
  }finally{setLoad(false);_completing=false;}
  opLog('完成任务','task',String(id),task.name,{credit_cost:pts,platform:PF[platform]||platform});
  localStorage.removeItem('cf_draft_'+id);
  for(const a of cachedUsers.filter(u=>u.role==='admin'))
    await sendNotif(a.id,'任务已完成',task.name+' / 制作人：'+(currentUser?.display_name||''),id);
  const orderer=cachedUsers.find(u=>u.display_name===task.orderer);
  if(orderer)await sendNotif(orderer.id,'你的订单已完成','任务：'+task.name,id);
  closeTaskDetail();renderAll();
}
async function doAssign(id){
  const uid=document.getElementById('td-assignee').value;
  await sbRpc('task_update',{p_id:id,p_fields:{assignee_id:uid?parseInt(uid):null}});
  const t=cachedTasks.find(t=>t.id===id);
  if(t){
    t.assignee_id=uid?parseInt(uid):null;
    const u=uid?cachedUsers.find(u=>u.id===parseInt(uid)):null;
    t.assignee=u?{id:u.id,display_name:u.display_name,color:u.color}:null;
    if(u)await sendNotif(u.id,'你有一个新任务','任务：'+t.name+(t.orderer?' / 下单人：'+t.orderer:''),id);
  }
  closeTaskDetail();
  renderAll();
}
async function saveTaskInfo(id){
  const status=document.getElementById('td-status').value;
  const diff=document.getElementById('td-diff').value;
  const prod=document.getElementById('td-product').value||null;
  const kind=document.getElementById('td-kind')?.value||null;
  const due=document.getElementById('td-due').value||null;
  const t=cachedTasks.find(t=>t.id===id);
  const patch={status,difficulty:diff,product:prod,task_kind:kind,due_date:due};
  if(status==='done'&&!t?.completed_at)patch.completed_at=new Date().toISOString();
  if(status!=='done')patch.completed_at=null;
  await sbRpc('task_update',{p_id:id,p_fields:patch});
  const msg=document.getElementById('td-edit-msg');
  if(msg){msg.textContent='已保存';setTimeout(()=>{if(msg)msg.textContent='';},2000);}
  if(t){Object.assign(t,patch);}
  if(status==='done'){
    const orderer=cachedUsers.find(u=>u.display_name===t?.orderer);
    if(orderer)await sendNotif(orderer.id,'你的订单已完成','任务：'+(t?.name||''),id);
  }
  renderTasks();
  updatePipeCounts();
  refreshCharts();
}
async function deleteTask(id){
  const task=cachedTasks.find(t=>t.id===id);
  const name=task?.name||'这个任务';
  if(!confirm('确定删除「'+name+'」？已产生的积分日志不会回滚。'))return;
  if(task?.attachment_url&&task.attachment_url.includes('.cos.')){
    const key=task.attachment_url.replace(/^https?:\/\/[^/]+\//,'');
    getCOS().deleteObject({Bucket:COS_BUCKET,Region:COS_REGION,Key:key},()=>{});
  }
  await sbRpc('task_delete',{p_id:id});
  opLog('删除任务','task',String(id),name);
  cachedTasks=cachedTasks.filter(t=>t.id!==id);
  closeTaskDetail();
  renderAll();
}

// ════════════════════════════════════════════════════════════════
// §12 NEW TASK  —  新建任务表单
// ════════════════════════════════════════════════════════════════
function openNewTask(){
  document.getElementById('nt-product').innerHTML='<option value="">请选择</option>'+
    cachedAccounts.map(a=>`<option value="${esc(a.name)}">${esc(a.name)}</option>`).join('');
  document.getElementById('nt-assignee').innerHTML='<option value="">暂不分配</option>'+
    cachedUsers.filter(u=>u.role==='member').map(u=>`<option value="${u.id}">${esc(u.display_name)}</option>`).join('');
  ['nt-name','nt-orderer','nt-notes'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
  if(currentUser?.role==='editor'){const oe=document.getElementById('nt-orderer');if(oe)oe.value=currentUser.display_name;}
  document.getElementById('nt-due').value='';
  document.getElementById('nt-attachment').value='';
  document.getElementById('nt-err').textContent='';
  document.getElementById('nt-kind').value='';
  document.getElementById('nt-mtype').value='';
  document.getElementById('nt-channel').value='douyin';
  document.getElementById('nt-mtype-wrap').style.display='';
  document.getElementById('new-task-overlay').classList.add('show');
  refreshAutoAssignVisibility();
  setTimeout(()=>document.getElementById('nt-name').focus(),100);
}
function closeNewTask(){document.getElementById('new-task-overlay').classList.remove('show');}
// 新建任务：选产品时按 PRODUCT_CHANNEL 映射自动联动渠道（用户仍可手动覆盖）
function ntSyncChannelFromProduct(){
  const prod=document.getElementById('nt-product').value;
  const ch=defaultChannelOf(prod);
  const sel=document.getElementById('nt-channel');
  if(sel)sel.value=ch;
}
let _toastTimer=null;
function showToast(msg,color='#22D47A'){const t=document.getElementById('toast');t.textContent=msg;t.style.background=color;t.classList.add('show');clearTimeout(_toastTimer);_toastTimer=setTimeout(()=>t.classList.remove('show'),2500);}
async function uploadTaskAttachment(){
  const file=document.getElementById('nt-attachment').files?.[0];
  if(!file)return {url:null,type:null};
  const type=file.type.startsWith('image/')?'image':file.type.startsWith('video/')?'video':'file';
  if(type==='file')throw new Error('只支持上传图片或视频');
  const ext=(file.name.split('.').pop()||type).toLowerCase().replace(/[^a-z0-9]/g,'');
  const path='tasks/'+Date.now()+'-'+Math.random().toString(36).slice(2)+'.'+ext;
  const err=document.getElementById('nt-err');
  const url=await uploadCOSFile(path,file,p=>{
    err.textContent='正在上传... '+Math.round(p.percent*100)+'%';
  });
  return {url,type};
}
async function createTask(){
  const name=document.getElementById('nt-name').value.trim();
  if(!name){document.getElementById('nt-err').textContent='请填写任务名称';return;}
  const taskKind=document.getElementById('nt-kind').value;
  if(!taskKind){document.getElementById('nt-err').textContent='请选择任务分类（成片 / 素材）';return;}
  const uid=document.getElementById('nt-assignee').value;
  const err=document.getElementById('nt-err');
  err.textContent='';
  const reason=whyCannotEditCurrent();
  if(reason){err.textContent=reason;return;}
  const taskTeamId=getEffectiveTeamId();
  let attachment;
  try{
    err.textContent='正在上传附件...';
    attachment=await uploadTaskAttachment();
    err.textContent='';
  }catch(e){
    err.textContent='附件上传失败：'+(e?.message||'请检查网络或 COS 配置');
    return;
  }
  const created=await sbRpc('task_create',{p_fields:{
    name,
    product:document.getElementById('nt-product').value||null,
    channel:document.getElementById('nt-channel').value||'douyin',
    material_type:document.getElementById('nt-mtype').value||null,
    task_kind:taskKind,
    difficulty:document.getElementById('nt-diff').value,
    orderer:document.getElementById('nt-orderer').value.trim()||null,
    notes:document.getElementById('nt-notes').value.trim()||null,
    due_date:document.getElementById('nt-due').value||null,
    quantity:parseInt(document.getElementById('nt-qty').value)||1,
    assignee_id:uid?parseInt(uid):null,
    attachment_url:attachment.url,
    attachment_type:attachment.type,
    status:'pending',credit_cost:0,
    team_id:taskTeamId,
  }});
  const task=created&&created.id?created:null;
  if(task){
    // RPC 可能只返回部分字段，手动补齐本地表单值，防止缓存里缺字段
    if(!task.task_kind)task.task_kind=taskKind||null;
    if(!task.product)task.product=document.getElementById('nt-product').value||null;
    if(!task.channel)task.channel=document.getElementById('nt-channel').value||'douyin';
    if(!task.material_type)task.material_type=document.getElementById('nt-mtype').value||null;
    if(!task.difficulty)task.difficulty=document.getElementById('nt-diff').value||null;
    if(!task.due_date)task.due_date=document.getElementById('nt-due').value||null;
    if(task.assignee_id){
      const u=cachedUsers.find(u=>u.id===task.assignee_id);
      if(u)task.assignee={id:u.id,display_name:u.display_name,color:u.color};
    }
    cachedTasks.unshift(task);
  }
  // 通知由后端 task_create 自动写入（给所有 admin + assignee）
  // 这里只保留"当前用户就是被分配的人"时的浏览器原生弹窗（UX 即时反馈）
  if(task&&uid&&currentUser?.id===parseInt(uid)&&'Notification' in window&&Notification.permission==='granted'){
    const body=[
      '任务：'+name,
      task.orderer?'下单人：'+task.orderer:'',
      task.due_date?'截止：'+task.due_date:'',
    ].filter(Boolean).join(' / ');
    new Notification('你有一个新任务',{body});
  }
  if(task) opLog('新建任务','task',String(task.id),name,{product:task.product||'',kind:taskKind});
  closeNewTask();
  showToast('任务创建成功');
  renderAll();
  switchTab('tasks',1);
}

async function saveTaskUrl(id){
  const t=cachedTasks.find(t=>t.id===id);
  const qty=taskQty(t);
  const urls=Array.from({length:qty},(_,i)=>document.getElementById('td-url-'+i)?.value.trim()||'').filter(Boolean);
  const taskUrl=urls.length?JSON.stringify(urls):null;
  await sbRpc('task_update',{p_id:id,p_fields:{task_url:taskUrl}});
  if(t)t.task_url=taskUrl;
  const msg=document.getElementById('td-url-msg');
  if(msg){msg.textContent='已保存';setTimeout(()=>{if(msg)msg.textContent='';},2000);}
  renderTasks();
}
async function importTaskUrlsFromCsv(id){
  const fileInput=document.getElementById('td-url-csv-'+id);
  const file=fileInput?.files?.[0];
  if(!file)return;
  const t=cachedTasks.find(t=>t.id===id);
  if(!t){fileInput.value='';return;}
  const qty=taskQty(t);
  try{
    const text=new TextDecoder('gbk').decode(await file.arrayBuffer());
    const lines=text.split(/\r?\n/).filter(l=>l.trim());
    if(lines.length<2)throw new Error('文件为空');
    const headers=_parseCsvLine(lines[0]);
    const urlCol=headers.indexOf('视频链接');
    if(urlCol<0)throw new Error('未找到「视频链接」列，请确认 CSV 包含此列');
    const urls=[];
    for(let i=1;i<lines.length;i++){
      const f=_parseCsvLine(lines[i]);
      const u=f[urlCol]?.trim();
      if(u)urls.push(u);
    }
    if(!urls.length)throw new Error('表格里没找到有效链接');
    const overflow=urls.length>qty;
    const useUrls=urls.slice(0,qty);
    for(let i=0;i<qty;i++){
      const inp=document.getElementById('td-url-'+i);
      if(inp)inp.value=useUrls[i]||'';
    }
    await saveTaskUrl(id);
    let msg=`已导入 ${useUrls.length} 条`;
    if(overflow)msg+=`（表格共 ${urls.length} 条，超出 ${urls.length-qty} 条已丢弃）`;
    else if(useUrls.length<qty)msg+=`（任务有 ${qty} 个槽，剩 ${qty-useUrls.length} 个留空）`;
    showToast(msg);
  }catch(e){
    showToast('导入失败：'+(e?.message||e),'#EF4444');
  }finally{
    fileInput.value='';
  }
}
function importCfUrlsFromCsv(qty){
  const fileInput=document.getElementById('cf-url-csv');
  const file=fileInput?.files?.[0];
  if(!file){return;}
  file.arrayBuffer().then(buf=>{
    const text=new TextDecoder('gbk').decode(buf);
    const lines=text.split(/\r?\n/).filter(l=>l.trim());
    if(lines.length<2)throw new Error('文件为空');
    const headers=_parseCsvLine(lines[0]);
    const urlCol=headers.indexOf('视频链接');
    if(urlCol<0)throw new Error('未找到「视频链接」列，请确认 CSV 包含此列');
    const urls=[];
    for(let i=1;i<lines.length;i++){
      const f=_parseCsvLine(lines[i]);
      const u=f[urlCol]?.trim();
      if(u)urls.push(u);
    }
    if(!urls.length)throw new Error('表格里没找到有效链接');
    const useUrls=urls.slice(0,qty);
    for(let i=0;i<qty;i++){
      const inp=document.getElementById('cf-url-'+i);
      if(inp)inp.value=useUrls[i]||'';
    }
    let msg=`已填入 ${useUrls.length} 条`;
    if(urls.length>qty)msg+=`（表格共 ${urls.length} 条，超出 ${urls.length-qty} 条已忽略）`;
    else if(useUrls.length<qty)msg+=`（任务有 ${qty} 个槽，剩 ${qty-useUrls.length} 个留空）`;
    showToast(msg);
  }).catch(e=>{
    showToast('导入失败：'+(e?.message||e),'#EF4444');
  }).finally(()=>{
    fileInput.value='';
  });
}
async function saveTaskQty(id){
  const qty=Math.max(1,parseInt(document.getElementById('td-qty')?.value)||1);
  await sbRpc('task_update',{p_id:id,p_fields:{quantity:qty}});
  const t=cachedTasks.find(t=>t.id===id);
  if(t)t.quantity=qty;
  openTaskDetail(id);
}
// ════════════════════════════════════════════════════════════════
// §13 CSV IMPORT  —  成片批量导入
// ════════════════════════════════════════════════════════════════
let _csvImportRows=[];
let _csvImportType='成片';   // '成片' | '素材'
function openCsvImport(type='成片'){
  _csvImportType=type==='素材'?'素材':'成片';
  document.getElementById('ci-file').value='';
  document.getElementById('ci-preview').innerHTML='';
  document.getElementById('ci-err').textContent='';
  document.getElementById('ci-confirm').disabled=true;
  _csvImportRows=[];
  const titleEl=document.getElementById('ci-modal-title');
  if(titleEl)titleEl.textContent='批量导入'+_csvImportType;
  const labelEl=document.getElementById('ci-file-label');
  if(labelEl)labelEl.textContent='选择'+_csvImportType+'CSV文件（GBK编码）';
  document.getElementById('csv-import-overlay').classList.add('show');
}
function closeCsvImport(){document.getElementById('csv-import-overlay').classList.remove('show');}
function _parseCsvLine(line){
  const r=[];let inQ=false,cur='';
  for(let i=0;i<line.length;i++){
    const c=line[i];
    if(c==='"'){if(inQ&&line[i+1]==='"'){cur+='"';i++;}else{inQ=!inQ;}}
    else if(c===','&&!inQ){r.push(cur.trimEnd());cur='';}
    else{cur+=c;}
  }
  r.push(cur.trimEnd());
  return r;
}
async function previewCsvImport(){
  const file=document.getElementById('ci-file').files?.[0];
  if(!file)return;
  const preview=document.getElementById('ci-preview');
  const err=document.getElementById('ci-err');
  err.textContent='';preview.textContent='解析中...';
  try{
    const text=new TextDecoder('gbk').decode(await file.arrayBuffer());
    const lines=text.split(/\r?\n/).filter(l=>l.trim());
    if(lines.length<2){preview.textContent='文件为空';return;}
    const headers=_parseCsvLine(lines[0]);
    const idx=name=>headers.indexOf(name);
    const COL={title:idx('视频标题'),url:idx('视频链接'),author:idx('作者'),mtype:idx('二级分类'),pub:idx('发布时间')};
    if(COL.title<0||COL.url<0){preview.textContent=`未找到"视频标题"或"视频链接"列，请确认是${_csvImportType}导出CSV`;return;}
    _csvImportRows=[];
    const noMatch=[];
    const isMaterial=_csvImportType==='素材';
    for(let i=1;i<lines.length;i++){
      const f=_parseCsvLine(lines[i]);
      const name=f[COL.title]?.trim();
      if(!name)continue;
      const authorName=COL.author>=0?f[COL.author]?.trim():'';
      const user=authorName?cachedUsers.find(u=>u.display_name===authorName):null;
      if(authorName&&!user&&!noMatch.includes(authorName))noMatch.push(authorName);
      const pubRaw=COL.pub>=0?f[COL.pub]?.trim():'';
      const dueDate=pubRaw?pubRaw.split(' ')[0]:null;
      let completedAt=null;
      if(pubRaw){try{completedAt=new Date(pubRaw).toISOString();}catch(e){}}
      const rawUrl=COL.url>=0?f[COL.url]?.trim():'';
      // 成片/素材：二级分类 → product
      const mtypeRaw=COL.mtype>=0?(f[COL.mtype]?.trim()||null):null;
      _csvImportRows.push({
        name,
        _task_url:rawUrl?JSON.stringify([rawUrl]):null,
        _completed_at:completedAt,
        assignee_id:user?user.id:null,
        product:mtypeRaw,
        material_type:null,
        task_kind:_csvImportType,status:'done',
        due_date:dueDate,difficulty:'t2',credit_cost:0,
      });
    }
    let html=`共解析 <b>${_csvImportRows.length}</b> 条${_csvImportType}任务`;
    if(noMatch.length)html+=`<br><span style="color:var(--orange)">以下作者未找到匹配用户，将不分配：${noMatch.join('、')}</span>`;
    preview.innerHTML=html;
    document.getElementById('ci-confirm').disabled=_csvImportRows.length===0;
  }catch(e){preview.textContent='';err.textContent='解析失败：'+(e?.message||e);}
}
async function _importOneRow(row,teamId){
  const {_task_url,_completed_at,...createFields}=row;
  const created=await sbRpc('task_create',{p_fields:{...createFields,team_id:teamId}});
  if(!created?.id)throw new Error('no id');
  const upd={};
  if(_task_url)upd.task_url=_task_url;
  if(_completed_at){upd.completed_at=_completed_at;upd.created_at=_completed_at;}
  if(Object.keys(upd).length)await sbRpc('task_update',{p_id:created.id,p_fields:upd});
  const u=createFields.assignee_id?cachedUsers.find(u=>u.id===createFields.assignee_id):null;
  if(u)created.assignee={id:u.id,display_name:u.display_name,color:u.color};
  Object.assign(created,upd);
  cachedTasks.unshift(created);
  return created.id;
}
async function doCsvImport(){
  const reason=whyCannotEditCurrent();
  if(reason){document.getElementById('ci-err').textContent=reason;return;}
  const rows=[..._csvImportRows];
  _csvImportRows=[];
  closeCsvImport();
  const total=rows.length;
  const teamId=getEffectiveTeamId();
  const prog=document.getElementById('import-progress');
  prog.style.display='';
  let done=0,fail=0;
  const createdIds=[];
  const setProgress=()=>{prog.textContent=`↑ 导入中 ${done+fail}/${total}`;};
  setProgress();
  const BATCH=5;
  for(let i=0;i<rows.length;i+=BATCH){
    const batch=rows.slice(i,i+BATCH);
    const results=await Promise.allSettled(batch.map(r=>_importOneRow(r,teamId)));
    results.forEach((r,j)=>{
      if(r.status==='fulfilled'){done++;if(r.value)createdIds.push(r.value);}
      else{fail++;console.error('csv import row',i+j,r.reason);}
    });
    setProgress();
    renderAll();
  }
  if(done>0)opLog('批量导入'+_csvImportType,'task','',`${_csvImportType}×${done}`,{ids:createdIds});
  const failTxt=fail?`，失败 ${fail} 条`:'';
  prog.textContent=`✓ 导入完成 ${done} 条${failTxt}`;
  prog.style.background=fail?'var(--orange)':'var(--green,#22D47A)';
  setTimeout(()=>{prog.style.display='none';prog.style.background='';},3000);
}

// ════════════════════════════════════════════════════════════════
// §14  EXPORT  —  任务报表导出
// ════════════════════════════════════════════════════════════════
async function exportReportCsv(){
  setLoad(true);
  try{
    const freshLogs=await sbRpc('log_list',{p_limit:1000});
    const logs=Array.isArray(freshLogs)?freshLogs:cachedLogs;
    const header=['开始日期','截止日期','下单人','任务分类','素材类型','所属项目','下单条数','备注','状态','难度评估','制作人','制作条数','制作进度','素材名称','上传情况','优先顺序','制作消耗'];
    const rows=cachedTasks.map(t=>[
      fmtExportDate(t.created_at),
      fmtExportDate(t.due_date),
      t.orderer||'',
      t.task_kind||'',
      t.material_type||'',
      t.product||'',
      taskQty(t),
      t.notes||'',
      exportStatusLabel(t.status),
      t.difficulty||'',
      t.assignee?.display_name||'',
      t.status==='done'?taskQty(t):0,
      exportProgress(t.status),
      materialNameFromLogs(t,logs),
      t.status==='done'?'已上传云管家':'',
      '',
      t.credit_cost||0,
    ]);
    // 跟单子单作为独立行（沿用原单 task_kind/material_type/difficulty）
    const fuRows=cachedFollowUps.filter(f=>f.status!=='cancelled').map(f=>{
      const parent=cachedTasks.find(t=>t.id===f.parent_task_id);
      const orderer=followUpOrdererUser(f);
      const assignee=parent?.assignee;
      return [
        fmtExportDate(f.created_at),
        fmtExportDate(f.due_date),
        orderer?.display_name||'',
        parent?.task_kind||'',
        parent?.material_type||'',
        f.product||'',
        1,
        '[跟单] '+(f.notes||parent?.notes||''),
        f.status==='done'?'已完成':'制作中',
        parent?.difficulty||'',
        assignee?.display_name||'',
        f.status==='done'?1:0,
        f.status==='done'?'已完成':'制作中',
        parent?.name||'',
        f.status==='done'?'已上传云管家':'',
        '',
        f.credit_cost||0,
      ];
    });
    const csv='﻿'+[header,...rows,...fuRows].map(row=>row.map(csvCell).join(',')).join('\r\n');
    const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;
    a.download='任务报表-'+dateKey(new Date())+'.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }finally{
    setLoad(false);
  }
}


function exportTrainingJsonl(){
  const SYS='你是一个抖音电商AI内容创作助手，根据任务信息生成可直接用于 AI 生成工具的创作提示词。';
  const rows=cachedTasks.filter(t=>t.ai_prompt&&t.ai_prompt.trim().length>=10);
  if(!rows.length){alert('暂无含提示词的任务');return;}
  const lines=rows.map(t=>{
    const parts=[];
    if(t.product)parts.push('产品：'+t.product);
    if(t.material_type)parts.push('素材类型：'+t.material_type);
    if(t.task_kind)parts.push('任务类型：'+t.task_kind);
    if(t.name)parts.push('任务名称：'+t.name);
    return JSON.stringify({messages:[
      {role:'system',content:SYS},
      {role:'user',content:parts.join('\n')},
      {role:'assistant',content:t.ai_prompt.trim()},
    ]});
  });
  const blob=new Blob([lines.join('\n')],{type:'application/jsonl'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;
  a.download='提示词训练集-'+dateKey(new Date())+'.jsonl';
  document.body.appendChild(a);a.click();a.remove();
  URL.revokeObjectURL(url);
  showToast(`已导出 ${lines.length} 条训练数据`);
}


// ════════════════════════════════════════════════════════════════
// §15  COST SYNC  —  云管家消耗 / 成交同步
// ════════════════════════════════════════════════════════════════
function setYgjToken(){
  const cur=localStorage.getItem('ygj-token')||'';
  const t=prompt('粘贴云视频管家 Token\n（DevTools → Network → 任意请求 → Request Headers → token 字段的值）：',cur);
  if(t===null)return;
  if(t.trim()){localStorage.setItem('ygj-token',t.trim());alert('Token 已保存');}
  else{localStorage.removeItem('ygj-token');alert('Token 已清除');}
}
function updateCostCard(){
  const synced=filterTasksBase(tasksWithFollowUps()).filter(t=>t.status==='done'&&t.stat_cost!=null);
  let totalCost=0,totalPay=0;
  synced.forEach(t=>{const rs=getTaskStatForRange(t);totalCost+=rs.cost;totalPay+=rs.pay;});
  const roi=totalCost>0?(totalPay/totalCost).toFixed(2):null;
  const isMobile=window.matchMedia('(max-width:768px)').matches;
  const fmt=n=>{
    if(n<=0)return '—';
    if(isMobile)return n>=10000?(n/10000).toFixed(1)+'万':n.toFixed(0);
    return n.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
  };
  const ce=document.getElementById('ov-cost');if(ce)ce.textContent=fmt(totalCost);
  const pe=document.getElementById('ov-pay');if(pe)pe.textContent=fmt(totalPay);
  const re=document.getElementById('ov-roi');if(re)re.textContent=roi??'—';
  requestAnimationFrame(fitKpiNum);
}
function fitKpiNum(){
  document.querySelectorAll('.ov-kpi-num').forEach(el=>{
    if(!el.offsetParent)return;
    el.style.fontSize='';
    let fs=parseFloat(getComputedStyle(el).fontSize),guard=0;
    while(el.scrollWidth>el.clientWidth+1&&fs>10&&guard<60){fs-=0.5;el.style.fontSize=fs+'px';guard++;}
  });
}
function setCostDateRange(v){
  costDateRange=v;
  const s=document.getElementById('cost-date-start');
  const e=document.getElementById('cost-date-end');
  const sep=document.getElementById('cost-date-sep');
  const show=v==='specific';
  [s,e,sep].forEach(el=>{if(el)el.style.display=show?(el===sep?'inline':'inline-block'):'none';});
  if(!show){costDateStart='';costDateEnd='';if(s)s.value='';if(e)e.value='';}
  const csel=document.getElementById('cost-date-sel');if(csel)csel.value=v;
  const osel=document.getElementById('overview-cost-date-sel');if(osel)osel.value=v;
  const os=document.getElementById('overview-cost-date-start');
  const oe=document.getElementById('overview-cost-date-end');
  const osep=document.getElementById('overview-cost-date-sep');
  if(os){os.disabled=!show;if(!show)os.value='';}
  if(oe){oe.disabled=!show;if(!show)oe.value='';}
  if(osep)osep.classList.toggle('off',!show);
  taskPage=0;renderTasks();refreshCharts();
}
function setCostSpecificDate(){
  costDateStart=document.getElementById('cost-date-start')?.value||'';
  costDateEnd=document.getElementById('cost-date-end')?.value||'';
  costDateRange=(costDateStart||costDateEnd)?'specific':'all';
  const os=document.getElementById('overview-cost-date-start');if(os)os.value=costDateStart;
  const oe=document.getElementById('overview-cost-date-end');if(oe)oe.value=costDateEnd;
  taskPage=0;renderTasks();refreshCharts();
}
function setOverviewCostSpecificDate(){
  costDateStart=document.getElementById('overview-cost-date-start')?.value||'';
  costDateEnd=document.getElementById('overview-cost-date-end')?.value||'';
  costDateRange=(costDateStart||costDateEnd)?'specific':'all';
  const cs=document.getElementById('cost-date-start');if(cs)cs.value=costDateStart;
  const ce=document.getElementById('cost-date-end');if(ce)ce.value=costDateEnd;
  const sel=document.getElementById('cost-date-sel');if(sel)sel.value=costDateRange;
  renderTasks();refreshCharts();
}
async function fetchVideoStatCost(videoId){
  const token=localStorage.getItem('ygj-token');
  if(!token)throw new Error('NO_TOKEN');
  const todayStr=dateKey(new Date());
  const body=new URLSearchParams({type:1,videoId,startDate:'2020-01-01',endDate:todayStr});
  const res=await fetch('https://ygj-api.chicmax.net/api/video-material-relation/query-video-material-relation-report',{
    method:'POST',
    headers:{'Content-Type':'application/x-www-form-urlencoded','token':token},
    body:body.toString(),
  });
  if(!res.ok)throw new Error('HTTP '+res.status);
  const data=await res.json();
  if(!data.success)throw new Error(data.info||'查询失败');
  const d=data.data;
  if(d?.statCost==null)throw new Error('未找到消耗数据');
  const totalPay=(d.payOrderAmount??0)+(d.payOrderCouponAmount??0)+(d.ecomPlatformSubsidyAmount??0);
  const daily={};
  for(const [date,v] of Object.entries(d.dateMap||{})){
    daily[date]={cost:v.statCost??0,pay:(v.payOrderAmount??0)+(v.payOrderCouponAmount??0)+(v.ecomPlatformSubsidyAmount??0)};
  }
  return{statCost:d.statCost,payOrderAmount:totalPay,daily,vid:String(videoId)};
}
async function fetchVideoStatCostZP(videoId){
  const token=localStorage.getItem('ygj-token');
  if(!token)throw new Error('NO_TOKEN');
  const todayStr=dateKey(new Date());
  const body=new URLSearchParams({videoId,startDate:'2020-01-01',endDate:todayStr,isZyb:''});
  const res=await fetch('https://ygj-api.chicmax.net/api/dy/video-material-relation/query-video-relation-material-report',{
    method:'POST',
    headers:{'Content-Type':'application/x-www-form-urlencoded','token':token},
    body:body.toString(),
  });
  if(!res.ok)throw new Error('HTTP '+res.status);
  const data=await res.json();
  if(!data.success)throw new Error(data.info||'查询失败');
  const sum=data.data?.sum;
  if(sum?.statCost==null)throw new Error('未找到消耗数据');
  const totalPay=(sum.payOrderAmount??0)+(sum.payOrderCouponAmount??0)+(sum.ecomPlatformSubsidyAmount??0);
  const daily={};
  for(const [date,v] of Object.entries(sum.dateMap||{})){
    daily[date]={cost:v.statCost??0,pay:(v.payOrderAmount??0)+(v.payOrderCouponAmount??0)+(v.ecomPlatformSubsidyAmount??0)};
  }
  return{statCost:sum.statCost,payOrderAmount:totalPay,daily,vid:String(videoId)};
}
// 拉 /api/video/detail 拿封面 URL（成片和素材同接口）
async function fetchVideoCover(videoId){
  const token=localStorage.getItem('ygj-token');
  if(!token)return null;
  try{
    const body=new URLSearchParams({isZyb:'',id:String(videoId),isPubArea:'0'});
    const res=await fetch('https://ygj-api.chicmax.net/api/video/detail',{
      method:'POST',
      credentials:'include',
      headers:{'Content-Type':'application/x-www-form-urlencoded','token':token},
      body:body.toString(),
    });
    if(!res.ok){console.warn('[cover] HTTP',res.status);return null;}
    const data=await res.json();
    if(!data?.success){console.warn('[cover] not success',data);return null;}
    return data?.data?.coverUrl||data?.data?.videoUrl||null;
  }catch(e){console.warn('[cover] err',e);return null;}
}

// 抽取：根据 URL 列表 + task_kind 决定 fetcher，并合算到一个 {cost,pay,daily,byUrl,coverUrl} 结构
async function _aggregateStatFromUrls(urls,taskKind){
  const fetcher=taskKind==='成片'?fetchVideoStatCostZP:fetchVideoStatCost;
  const settled=await Promise.allSettled(
    urls.map(url=>{
      const match=url.match(/video-detail\/(\d+)/);
      return match?fetcher(parseInt(match[1])):Promise.reject('skip');
    })
  );
  let totalCost=0,totalPay=0,anyData=false;
  const daily={},byUrl={};
  const failReasons=[];
  const videoIds=[];
  for(const r of settled){
    if(r.status==='fulfilled'){
      totalCost+=r.value.statCost;totalPay+=r.value.payOrderAmount;anyData=true;
      const vid=r.value.vid;
      videoIds.push(vid);
      if(!byUrl[vid])byUrl[vid]={};
      for(const [date,d] of Object.entries(r.value.daily)){
        if(!daily[date])daily[date]={cost:0,pay:0};
        daily[date].cost+=d.cost;daily[date].pay+=d.pay;
        if(!byUrl[vid][date])byUrl[vid][date]={cost:0,pay:0};
        byUrl[vid][date].cost+=d.cost;byUrl[vid][date].pay+=d.pay;
      }
    } else {
      failReasons.push(String(r.reason?.message||r.reason));
    }
  }
  // 多链接：每个 videoId 都拉封面，按顺序排列
  const covers=videoIds.length?(await Promise.all(videoIds.map(fetchVideoCover))).filter(Boolean):[];
  const coverUrl=covers.length?JSON.stringify(covers):null;
  return {anyData,totalCost,totalPay,daily,byUrl,coverUrl,failReasons};
}

async function syncStatCost(taskId){
  // 跟单子单：taskId 形如 'fu-123'
  const isFu=typeof taskId==='string'&&taskId.startsWith('fu-');
  let fu=null,parent=null,task=null,urls=[],taskKind='';
  if(isFu){
    const fuId=parseInt(taskId.slice(3));
    fu=cachedFollowUps.find(f=>f.id===fuId);
    if(!fu)return;
    parent=cachedTasks.find(t=>t.id===fu.parent_task_id);
    urls=parseTaskUrls(fu.task_url);
    taskKind=parent?.task_kind||'';
  } else {
    task=cachedTasks.find(t=>t.id===taskId);
    urls=parseTaskUrls(task?.task_url);
    taskKind=task?.task_kind||'';
  }
  if(!urls.length)return;
  const errEl=document.getElementById('sync-err');
  setLoad(true);
  try{
    const {anyData,totalCost,totalPay,daily,byUrl,coverUrl,failReasons}=await _aggregateStatFromUrls(urls,taskKind);
    if(!anyData)throw new Error(failReasons.join(' | ')||'该素材暂无消耗数据');
    const statDateMap=JSON.stringify({daily,byUrl});
    if(isFu){
      await sbRpc('task_followup_update_stat',{p_id:fu.id,p_stat_cost:totalCost,p_pay_amount:totalPay,p_stat_date_map:statDateMap,p_cover_url:coverUrl});
      fu.stat_cost=totalCost;fu.pay_amount=totalPay;fu.stat_date_map=statDateMap;
      if(coverUrl)fu.cover_url=coverUrl;
      if(parent)_renderTaskDetailView(parent);
    } else {
      const patch={stat_cost:totalCost,pay_amount:totalPay,stat_date_map:statDateMap};
      if(coverUrl)patch.cover_url=coverUrl;
      await sbRpc('task_update',{p_id:taskId,p_fields:patch});
      Object.assign(task,patch);
      const rs=getTaskStatForRange(task);
      const el=document.getElementById('td-stat-cost');if(el)el.textContent=Number(rs.cost).toLocaleString();
      const pe=document.getElementById('td-pay-amount');if(pe)pe.textContent=Number(rs.pay).toLocaleString();
      const re=document.getElementById('td-roi');if(re)re.textContent=rs.cost>0?(rs.pay/rs.cost).toFixed(2):'—';
      if(urls.length>1&&document.getElementById('td-breakdown-rows'))loadUrlBreakdown(task);
    }
    if(errEl)errEl.textContent='';
    if('Notification' in window&&Notification.permission==='granted')new Notification('同步成功',{body:(isFu?'跟单「'+fu.product+'」':'任务「'+task.name+'」')+'消耗数据已更新'});
    refreshCharts();renderTasks();
  }catch(e){
    if(errEl)errEl.innerHTML=e.message==='NO_TOKEN'?'缺少Token &nbsp;<button onclick="setYgjToken()" style="padding:3px 10px;border-radius:6px;border:none;background:var(--blue-bg);color:var(--blue);font-size:11px;font-weight:600;cursor:pointer;font-family:inherit">去设置</button>':e.message;
    else showToast('同步失败：'+(e?.message||''),'var(--red)');
  }finally{setLoad(false);}
}
async function syncAllStatCost(){
  if(currentUser?.role!=='admin'){
    await loadAll();
    showToast('已拉取最新数据');
    return;
  }
  const token=localStorage.getItem('ygj-token');
  if(!token){setYgjToken();return;}
  // 原单任务 + 跟单子单（已交付且填了链接）一起批量同步
  const taskTargets=cachedTasks.filter(t=>t.status==='done'&&t.task_url).map(t=>({kind:'task',id:t.id,key:'t:'+t.id,task_url:t.task_url,task_kind:t.task_kind,name:t.name}));
  const fuTargets=cachedFollowUps.filter(f=>f.status==='done'&&f.task_url).map(f=>{
    const parent=cachedTasks.find(t=>t.id===f.parent_task_id);
    return {kind:'fu',id:f.id,key:'f:'+f.id,task_url:f.task_url,task_kind:parent?.task_kind||'',name:'[跟单]'+(parent?.name||'')+'·'+f.product};
  });
  const targets=[...taskTargets,...fuTargets];
  if(!targets.length){alert('没有已完成且有链接的任务');return;}
  setLoad(true);
  const LIMIT=5;
  const jobs=[];
  const taskAcc=new Map();
  for(const t of targets){
    taskAcc.set(t.key,{cost:0,pay:0,hasData:false,daily:{},byUrl:{},videoIds:[]});
    for(const url of parseTaskUrls(t.task_url)){
      const m=url.match(/video-detail\/(\d+)/);
      if(m)jobs.push({target:t,videoId:parseInt(m[1])});
    }
  }
  let ptr=0;
  async function worker(){
    while(ptr<jobs.length){
      const {target,videoId}=jobs[ptr++];
      try{
        const fetcher=target.task_kind==='成片'?fetchVideoStatCostZP:fetchVideoStatCost;
        const r=await fetcher(videoId);
        const a=taskAcc.get(target.key);
        a.cost+=r.statCost;a.pay+=r.payOrderAmount;a.hasData=true;
        a.videoIds.push(r.vid);
        const vid=r.vid;if(!a.byUrl[vid])a.byUrl[vid]={};
        for(const [date,d] of Object.entries(r.daily)){
          if(!a.daily[date])a.daily[date]={cost:0,pay:0};
          a.daily[date].cost+=d.cost;a.daily[date].pay+=d.pay;
          if(!a.byUrl[vid][date])a.byUrl[vid][date]={cost:0,pay:0};
          a.byUrl[vid][date].cost+=d.cost;a.byUrl[vid][date].pay+=d.pay;
        }
      }catch(e){}
    }
  }
  await Promise.all(Array.from({length:Math.min(LIMIT,jobs.length)},()=>worker()));
  let ok=0,fail=0;
  await Promise.allSettled(targets.map(async target=>{
    const a=taskAcc.get(target.key);
    if(!a?.hasData){fail++;return;}
    try{
      const statDateMap=JSON.stringify({daily:a.daily,byUrl:a.byUrl});
      const covers=a.videoIds.length?(await Promise.all(a.videoIds.map(fetchVideoCover))).filter(Boolean):[];
      const coverUrl=covers.length?JSON.stringify(covers):null;
      if(target.kind==='fu'){
        await sbRpc('task_followup_update_stat',{p_id:target.id,p_stat_cost:a.cost,p_pay_amount:a.pay,p_stat_date_map:statDateMap,p_cover_url:coverUrl});
        const fu=cachedFollowUps.find(f=>f.id===target.id);
        if(fu){fu.stat_cost=a.cost;fu.pay_amount=a.pay;fu.stat_date_map=statDateMap;if(coverUrl)fu.cover_url=coverUrl;}
      } else {
        const patch={stat_cost:a.cost,pay_amount:a.pay,stat_date_map:statDateMap};
        if(coverUrl)patch.cover_url=coverUrl;
        await sbRpc('task_update',{p_id:target.id,p_fields:patch});
        const task=cachedTasks.find(t=>t.id===target.id);
        if(task)Object.assign(task,patch);
      }
      ok++;
    }catch(e){fail++;}
  }));
  opLog('批量同步','stat','','消耗数据',{ok,failed:fail});
  setLoad(false);
  renderAll();
  if('Notification' in window&&Notification.permission==='granted')new Notification('批量同步完成',{body:`成功 ${ok} 条${fail?' / 失败 '+fail+' 条':''}`});
  showToast(`同步完成：成功 ${ok} 条${fail?' / 失败 '+fail+' 条':''}`);
}

// ════════════════════════════════════════════════════════════════
// §16 CREDITS  —  积分增减
// ════════════════════════════════════════════════════════════════
function renderCreditsSelects(){populateAdminProductFilter();populateAdminPersonFilter();}
function toggleQcAdd(id){
  const form=document.getElementById('qc-add-form-'+id);
  const btn=document.getElementById('qc-add-btn-'+id);
  if(!form)return;
  const show=form.style.display==='none';
  form.style.display=show?'block':'none';
  if(btn)btn.textContent=show?'✕ 取消':'＋ 增加积分';
  if(show)document.getElementById('qc-pts-'+id)?.focus();
}
async function addCreditsInline(id){
  const p=cachedAccounts.find(a=>a.id===id);
  if(!p)return;
  const pts=parseInt(document.getElementById('qc-pts-'+id)?.value);
  const note=document.getElementById('qc-note-'+id)?.value.trim();
  if(!pts||pts<=0)return;
  setLoad(true);
  try{
    await sbRpc('account_upsert',{p_id:p.id,p_quota:p.quota+pts,p_remain:p.remain+pts});
    const returned=await sbRpc('log_create',{p_name:p.name,p_type:'增加积分',p_delta:pts,p_remain:p.remain+pts,p_note:note||null,p_team_id:p.team_id});
    const logEntry=returned;
    p.quota+=pts;p.remain+=pts;
    opLog('添加积分','account',String(id),p.name,{delta:pts,note:note||''});
    if(logEntry)cachedLogs.unshift(logEntry);
  }finally{setLoad(false);}
  renderAll();
}
function togglePQEdit(){
  const form=document.getElementById('pq-edit-form');
  const show=form.style.display==='none';
  form.style.display=show?'block':'none';
  if(show){
    document.getElementById('platform-quota').value=cachedPlatformQuota||'';
    document.getElementById('platform-quota').focus();
  }
}
let quotaCostRange='all';
function setQuotaCostRange(range,btn){
  document.querySelectorAll('#quota-date-filter .chip').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  quotaCostRange=range;
  const spec=range==='specific';
  document.getElementById('quota-d-start').disabled=!spec;
  document.getElementById('quota-d-end').disabled=!spec;
  if(!spec)renderProdGrid();
}
function getPeriodCost(accountName){
  const now=new Date();
  let from=null,to=null;
  if(quotaCostRange==='today'){from=to=dateKey(now);}
  else if(quotaCostRange==='7d'){const d=new Date(now);d.setDate(d.getDate()-6);from=dateKey(d);to=dateKey(now);}
  else if(quotaCostRange==='30d'){const d=new Date(now);d.setDate(d.getDate()-29);from=dateKey(d);to=dateKey(now);}
  else if(quotaCostRange==='specific'){
    from=document.getElementById('quota-d-start')?.value;
    to=document.getElementById('quota-d-end')?.value;
    if(!from||!to)return null;
  } else return null;
  return cachedLogs.filter(l=>{
    if(l.name!==accountName||l.type!=='扣除')return false;
    const d=dateKey(new Date(l.created_at));
    return d>=from&&d<=to;
  }).reduce((s,l)=>s+l.delta,0);
}
async function savePlatformQuota(){
  const val=parseInt(document.getElementById('platform-quota').value);
  if(!val||val<=0)return;
  const reason=whyCannotEditCurrent();
  if(reason){showToast(reason,'#f59e0b');return;}
  const tid=getEffectiveTeamId();
  await sbRpc('team_update',{p_id:tid,p_platform_quota:val});
  const team=cachedTeams.find(t=>t.id===tid);
  if(team)team.platform_quota=val;
  cachedPlatformQuota=getCurrentTeamQuota();
  renderStats();
  runCounters();
}
async function undoLog(logId){
  const log=cachedLogs.find(l=>l.id===logId);
  if(!log)return;
  if(!confirm('确定撤销「'+log.type+'」操作？将恢复 '+log.delta+' 积分'))return;
  const acct=cachedAccounts.find(a=>a.name===log.name);
  if(!acct)return;
  let nr=acct.remain,nq=acct.quota;
  if(log.type==='扣除')nr=acct.remain+log.delta;
  else if(log.type==='增加积分'){nr=acct.remain-log.delta;nq=acct.quota-log.delta;}
  else return;
  setLoad(true);
  try{
    await sbRpc('account_upsert',{p_id:acct.id,p_remain:nr,p_quota:nq});
    await sbRpc('log_delete',{p_id:logId});
    acct.remain=nr;acct.quota=nq;
    cachedLogs=cachedLogs.filter(l=>l.id!==logId);
  }finally{setLoad(false);}
  renderAll();
}

// ════════════════════════════════════════════════════════════════
// §17 LOG TABLE  —  操作记录表
// ════════════════════════════════════════════════════════════════
function renderLogs(){
  const isAdmin=currentUser?.role==='admin';
  document.getElementById('log-undo-th').style.display=isAdmin?'':'none';
  const tbody=document.getElementById('log-body');
  const logs=filterLogsBase(cachedLogs);
  if(!logs.length){
    tbody.innerHTML='<tr><td colspan="7" class="empty-state" style="text-align:center;padding:24px;color:var(--t3)">暂无记录</td></tr>';
    return;
  }
  tbody.innerHTML=logs.map(log=>{
    const isD=log.type==='扣除';
    const timeStr=fmtDateTime(new Date(log.created_at));
    const undoCell=isAdmin?`<td class="log-op" data-label="操作"><button class="chip" style="font-size:11px;padding:3px 8px;color:var(--red);border-color:rgba(255,69,58,.25)" onclick="undoLog(${log.id})">撤销</button></td>`:'';
    return `<tr>
      <td class="log-time" data-label="时间" style="color:var(--t3)">${timeStr}</td>
      <td class="log-account" data-label="账号">${esc(log.name)}</td>
      <td data-label="类型"><span class="badge" style="background:${isD?'var(--red-bg)':'var(--green-bg)'};color:${isD?'var(--red)':'var(--green)'}">${esc(log.type)}</span></td>
      <td class="log-num" data-label="积分变动" style="color:${isD?'var(--red)':'var(--green)'};font-weight:700">${isD?'-':'+'} ${log.delta.toLocaleString()}</td>
      <td class="log-num" data-label="剩余积分" style="color:var(--t1)">${log.remain.toLocaleString()}</td>
      <td class="log-note" data-label="素材 / 备注" style="color:var(--t3)" title="${esc(log.note||'—')}"><span class="log-note-text">${esc(log.note||'—')}</span></td>
      ${undoCell}
    </tr>`;
  }).join('');
}

// ════════════════════════════════════════════════════════════════
// §18 AUTH  —  登录 / 登出 / 会话
// ════════════════════════════════════════════════════════════════
function restoreSession(){
  const s=sessionStorage.getItem('wb-user');
  const t=sessionStorage.getItem('wb-token');
  if(s&&t){
    try{
      const ud=JSON.parse(s);
      // 多团队升级后旧 session 没有 team_id 字段，强制重登
      if(!('team_id' in ud)){
        sessionStorage.removeItem('wb-user');
        sessionStorage.removeItem('wb-token');
        return;
      }
      applyUser(ud);
    }catch(e){}
  }
  else{sessionStorage.removeItem('wb-user');sessionStorage.removeItem('wb-token');}
}
function openLogin(){
  document.getElementById('l-user').value='';
  document.getElementById('l-pwd').value='';
  document.getElementById('l-err').textContent='';
  document.getElementById('login-overlay').classList.add('show');
  setTimeout(()=>document.getElementById('l-user').focus(),100);
}
function closeLogin(){document.getElementById('login-overlay').classList.remove('show');}
async function doLogin(){
  const u=document.getElementById('l-user').value.trim().toLowerCase();
  const p=document.getElementById('l-pwd').value;
  if(!u||!p){document.getElementById('l-err').textContent='请填写账号和密码';return;}
  document.getElementById('l-err').textContent='验证中...';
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
    closeLogin();
    await loadAll();
    renderLogs();
  }else{
    document.getElementById('l-err').textContent='账号或密码错误';
  }
}
async function doLogout(){
  try{if(getAuthToken())await sbRpc('logout',{});}catch(e){}
  sessionStorage.removeItem('wb-user');
  sessionStorage.removeItem('wb-token');
  location.reload();
}
// ════════════════════════════════════════════════════════════════
// §19 TEAM MGMT  —  团队管理（超管）
// ════════════════════════════════════════════════════════════════
function openTeamMgr(){
  if(!isSuperAdmin())return;
  switchTab('team',4);
}
function refreshTeamTab(){
  const nm=document.getElementById('tm-new-name');if(nm)nm.value='';
  const q=document.getElementById('tm-new-quota');if(q)q.value='';
  const c=document.getElementById('tm-new-color');if(c)c.value='#3B82F6';
  const err=document.getElementById('tm-err');if(err){err.style.color='';err.textContent='';}
  renderTeamMgrList();
}
function closeTeamMgr(){}
function renderTeamMgrList(){
  const box=document.getElementById('tm-list');
  if(!cachedTeams.length){box.innerHTML='<div style="color:var(--t3);font-size:12px;padding:8px">暂无团队</div>';return;}
  box.innerHTML=cachedTeams.map(t=>`
    <div style="display:grid;grid-template-columns:24px 1fr 96px 56px 60px;gap:8px;align-items:center;padding:8px 0;border-bottom:1px solid var(--sep2)">
      <span style="width:14px;height:14px;border-radius:50%;background:${esc(t.color||'#888')};box-shadow:0 0 0 2px var(--bg2),0 0 0 3px ${esc(t.color||'#888')}33"></span>
      <input class="fi" type="text" id="tm-name-${t.id}" value="${esc(t.name)}" style="font-size:13px;padding:6px 8px">
      <input class="fi" type="number" id="tm-quota-${t.id}" value="${t.platform_quota||0}" min="0" style="font-size:13px;padding:6px 8px" title="平台配额">
      <input class="fi" type="color" id="tm-color-${t.id}" value="${esc(t.color||'#3B82F6')}" style="padding:2px;height:32px">
      <button class="btn-p" style="margin:0;padding:6px 0;font-size:12px" onclick="saveTeam(${t.id})">保存</button>
    </div>`).join('');
}
async function saveTeam(id){
  const name=document.getElementById('tm-name-'+id)?.value.trim();
  const quota=parseInt(document.getElementById('tm-quota-'+id)?.value);
  const color=document.getElementById('tm-color-'+id)?.value;
  if(!name){showToast('团队名不能为空','#f59e0b');return;}
  setLoad(true);
  try{
    await sbRpc('team_update',{p_id:id,p_name:name,p_color:color,p_platform_quota:isNaN(quota)?null:quota});
    const t=cachedTeams.find(x=>x.id===id);
    if(t){t.name=name;t.color=color;if(!isNaN(quota))t.platform_quota=quota;}
    renderTeamSwitcher();
    renderStats();
    showToast('已保存「'+name+'」');
  }catch(e){alert('保存失败：'+(e?.message||e).split('：').pop());}
  finally{setLoad(false);}
}
async function saveNewTeam(){
  const err=document.getElementById('tm-err');err.style.color='';err.textContent='';
  const name=document.getElementById('tm-new-name').value.trim();
  const quota=parseInt(document.getElementById('tm-new-quota').value);
  const color=document.getElementById('tm-new-color').value;
  if(!name){err.textContent='团队名不能为空';return;}
  setLoad(true);
  try{
    const r=await sbRpc('team_create',{p_name:name,p_color:color,p_platform_quota:isNaN(quota)?0:quota});
    if(r&&r.id)cachedTeams.push(r);
    document.getElementById('tm-new-name').value='';
    document.getElementById('tm-new-quota').value='';
    renderTeamMgrList();
    renderTeamSwitcher();
    err.style.color='#16a34a';err.textContent='已创建「'+name+'」';
    setTimeout(()=>{err.style.color='';err.textContent='';},2000);
  }catch(e){err.textContent='创建失败：'+String(e.message||e).split('：').pop();}
  finally{setLoad(false);}
}

// ════════════════════════════════════════════════════════════════
// §20 USER MGMT  —  人员管理（管理员）
// ════════════════════════════════════════════════════════════════
const ROLE_CN={admin:'管理员',editor:'编导',member:'组员',viewer:'领导'};
function openUserMgr(){
  if(currentUser?.role!=='admin')return;
  switchTab('people',5);
}
function refreshPeopleTab(){
  if(currentUser?.role!=='admin')return;
  const setVal=(id,v)=>{const el=document.getElementById(id);if(el)el.value=v;};
  setVal('um-username','');
  setVal('um-pwd','');
  setVal('um-name','');
  setVal('um-role','member');
  setVal('um-color','#3B82F6');
  const teamSel=document.getElementById('um-team');
  if(teamSel){
    const isSuper=currentUser.team_id==null;
    if(isSuper){
      teamSel.disabled=false;
      teamSel.innerHTML='<option value="">超级管理员（跨组）</option>'+
        cachedTeams.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('');
      teamSel.value=currentTeamFilter==null?'':String(currentTeamFilter);
    }else{
      teamSel.disabled=true;
      teamSel.innerHTML=cachedTeams.filter(t=>t.id===currentUser.team_id)
        .map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('');
    }
  }
  const err=document.getElementById('um-err');if(err){err.style.color='';err.textContent='';}
  renderUserMgrList();
}
function closeUserMgr(){}
function teamNameById(id){
  if(id==null) return '超管';
  return cachedTeams.find(t=>t.id===id)?.name||'团队'+id;
}
function renderUserMgrList(){
  const box=document.getElementById('um-list');
  const users=[...cachedUsers].sort((a,b)=>a.id-b.id);
  if(!users.length){box.innerHTML='<div style="color:var(--t3);font-size:12px;padding:8px">暂无人员</div>';return;}
  box.innerHTML=users.map(u=>`
    <div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--sep2)">
      <span style="width:22px;height:22px;border-radius:50%;background:${esc(u.color||'#888')};color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;flex-shrink:0">${esc((u.display_name||'?')[0])}</span>
      <span style="flex:1;font-size:13px;color:var(--t1)">${esc(u.display_name||'')}</span>
      <span style="font-size:10px;color:var(--t3);padding:1px 6px;border:1px solid var(--sep2);border-radius:4px;white-space:nowrap">${esc(teamNameById(u.team_id))}</span>
      <select onchange="changeUserRole(${u.id},this.value)" style="border:1px solid var(--sep2);background:var(--bg2);color:var(--t1);font-size:11px;border-radius:6px;padding:3px 4px;cursor:pointer">
        <option value="member" ${u.role==='member'?'selected':''}>组员</option>
        <option value="editor" ${u.role==='editor'?'selected':''}>编导</option>
        <option value="admin" ${u.role==='admin'?'selected':''}>管理员</option>
        <option value="viewer" ${u.role==='viewer'?'selected':''}>领导</option>
      </select>
      <button class="btn-sec" style="padding:3px 8px;font-size:11px" onclick="resetUserPwd(${u.id})">改密</button>
      <button class="btn-sec" style="padding:3px 8px;font-size:11px" onclick="removeUser(${u.id})">删除</button>
    </div>`).join('');
}
async function saveNewUser(){
  const err=document.getElementById('um-err');err.style.color='';err.textContent='';
  const username=document.getElementById('um-username').value.trim().toLowerCase();
  const pwd=document.getElementById('um-pwd').value;
  const name=document.getElementById('um-name').value.trim();
  const role=document.getElementById('um-role').value;
  const color=document.getElementById('um-color').value;
  const teamVal=document.getElementById('um-team')?.value;
  const teamId=teamVal===''||teamVal==null?null:parseInt(teamVal);
  if(!username||!pwd){err.textContent='请填写账号和密码';return;}
  if(!name){err.textContent='请填写姓名';return;}
  setLoad(true);
  try{
    await sbRpc('user_create',{p_username:username,p_password:pwd,p_display_name:name,p_role:role,p_color:color,p_team_id:teamId});
    opLog('新建成员','user','',name,{role,username});
    await loadAll();
    renderUserMgrList();
    document.getElementById('um-username').value='';
    document.getElementById('um-pwd').value='';
    document.getElementById('um-name').value='';
    err.style.color='#16a34a';err.textContent='已添加 '+name;
    setTimeout(()=>{err.style.color='';err.textContent='';},2000);
  }catch(e){err.style.color='';err.textContent=String(e.message||e).split('：').pop();}
  finally{setLoad(false);}
}
async function changeUserRole(id,role){
  if(id===currentUser?.id){alert('不能修改自己的角色');renderUserMgrList();return;}
  setLoad(true);
  try{await sbRpc('user_update',{p_id:id,p_role:role});await loadAll();renderUserMgrList();}
  catch(e){alert('失败：'+(e.message||e));renderUserMgrList();}
  finally{setLoad(false);}
}
async function resetUserPwd(id){
  const u=cachedUsers.find(x=>x.id===id);if(!u)return;
  const np=prompt('为「'+(u.display_name||id)+'」设置新密码：');
  if(np===null)return;
  if(!np){alert('密码不能为空');return;}
  setLoad(true);
  try{await sbRpc('user_update',{p_id:id,p_password:np});alert('密码已更新');}
  catch(e){alert('失败：'+(e.message||e));}
  finally{setLoad(false);}
}
async function removeUser(id){
  const u=cachedUsers.find(x=>x.id===id);if(!u)return;
  if(id===currentUser?.id){alert('不能删除当前登录的自己');return;}
  if(!confirm('确定删除「'+(u.display_name||id)+'」？其名下任务将变为未分配。'))return;
  setLoad(true);
  try{await sbRpc('user_delete',{p_id:id});opLog('删除成员','user',String(id),u.display_name);await loadAll();renderUserMgrList();}
  catch(e){alert('失败：'+(e.message||e));}
  finally{setLoad(false);}
}
function applyUser(user){
  currentUser=user;
  askNotifyPermission();
  document.getElementById('guest-state').style.display='none';
  const pill=document.getElementById('user-pill');
  pill.style.display='flex';
  const av=document.getElementById('user-av');
  av.style.background=user.color;
  av.textContent=user.display_name[0];
  document.getElementById('user-name-disp').textContent=user.display_name;
  const rt=document.getElementById('user-role-tag');
  rt.textContent=ROLE_CN[user.role]||'组员';
  const roleCls={admin:'r-admin',editor:'r-editor',member:'r-member',viewer:'r-viewer'}[user.role]||'r-member';
  rt.className='role-tag '+roleCls;
  const mub=document.getElementById('mobile-user-btn');
  if(mub){mub.style.background=user.color;mub.style.color='#fff';mub.textContent=user.display_name[0];mub.title=user.display_name+' · 点击退出';mub.onclick=doLogout;}
  document.getElementById('guest-banner').style.display='none';
  document.getElementById('login-hint-credits').style.display='none';
  document.getElementById('new-task-btn').style.display='flex';
  document.getElementById('csv-import-btn').style.display='flex';
  document.getElementById('csv-import-material-btn').style.display='flex';
  document.getElementById('sync-group').style.display='inline-flex';
  // 成效分析（能力画像 + 人员评分）仅 admin 可见
  const _scoreVisible=user.role==='admin';
  document.getElementById('score-nav-btn').style.display=_scoreVisible?'':'none';
  // 提示词模板（实验功能）仅超级管理员（team_id 为 null + role admin）可见
  const _ptBtn=document.getElementById('prompts-nav-btn');
  if(_ptBtn)_ptBtn.style.display=(user.team_id==null&&user.role==='admin')?'':'none';
  const _mb3=document.getElementById('mbnav-3');if(_mb3)_mb3.style.display=_scoreVisible?'':'none';
  const _oplogBtn=document.getElementById('oplog-nav-btn');
  const _oplogVisible=(user.team_id==null&&user.role==='admin');
  if(_oplogBtn)_oplogBtn.style.display=_oplogVisible?'':'none';
  // 管理分区在 admin 及以上可见（团队/人员/日志至少一个会展示）
  const _navMgmt=document.getElementById('nav-mgmt-label');
  if(_navMgmt)_navMgmt.style.display=(user.role==='admin')?'':'none';
  if(user.role==='admin'){
    document.getElementById('export-report-btn').style.display='inline-flex';
    document.getElementById('export-training-btn').style.display='inline-flex';
    document.getElementById('pq-edit-btn').style.display='inline-block';
    document.getElementById('admin-product-filter').style.display='inline-block';
    document.getElementById('admin-person-filter').style.display='inline-block';
    document.getElementById('batch-mode-btn').style.display='inline-flex';
    document.getElementById('score-edit-btn').style.display='';
    document.getElementById('ab-api-btn').style.display='';
    document.getElementById('user-mgr-nav').style.display='';
  }
  if(user.role==='editor'){
    document.getElementById('my-orders-btn').style.display='inline-flex';
  }
  renderProdGrid();
  startNotificationPolling();
  updateGuestVeil();
}

// ════════════════════════════════════════════════════════════════
// §21 CHARTS  —  各图表绘制
// ════════════════════════════════════════════════════════════════
function isDark(){return document.documentElement.getAttribute('data-theme')==='dark';}
function cDef(){return{tc:isDark()?'rgba(180,200,240,0.65)':'rgba(50,75,130,0.6)',gc:isDark()?'rgba(255,255,255,0.07)':'rgba(50,70,120,0.1)',tt:{backgroundColor:isDark()?'#1E2636':'#fff',titleColor:isDark()?'#E8EEFF':'#0D1A33',bodyColor:isDark()?'rgba(180,200,240,.75)':'rgba(50,75,130,.7)',borderColor:isDark()?'rgba(255,255,255,.1)':'rgba(50,70,120,.15)',borderWidth:1,padding:12,cornerRadius:8}};}
function memberStats(list=cachedTasks){
  const md={};
  list.forEach(t=>{
    if(!t.assignee)return;
    const n=t.assignee.display_name;
    if(!md[n])md[n]={orders:0,made:0};
    md[n].orders+=taskQty(t);
    if(t.status==='done')md[n].made+=taskQty(t);
  });
  return md;
}
function productStats(list=cachedTasks){
  const pd={};
  list.forEach(t=>{
    const n=t.product||'未归类';
    if(!pd[n])pd[n]={orders:0,made:0};
    pd[n].orders+=taskQty(t);
    if(t.status==='done')pd[n].made+=taskQty(t);
  });
  return pd;
}
const DIFF_KEYS=['t0','t1','t2','t3'];
const DIFF_LABELS=['t0 困难','t1 高级','t2 中级','t3 初级'];
function difficultyDatasets(){
  const list=chartTaskList('difficulty');
  const counts=DIFF_KEYS.map(k=>list.filter(t=>t.difficulty===k).reduce((s,t)=>s+taskQty(t),0));
  return [{label:'制作条数',data:counts,backgroundColor:ACCT_COLORS.slice(0,4).map(c=>c+'CC'),borderRadius:6,borderSkipped:false,maxBarThickness:60}];
}
function openDifficultyDetail(idx){
  const key=DIFF_KEYS[idx];
  const label=DIFF_LABELS[idx];
  const list=chartTaskList('difficulty').filter(t=>t.difficulty===key);
  const total=list.reduce((s,t)=>s+taskQty(t),0);
  const byMember={},byProduct={};
  list.forEach(t=>{
    const m=t.assignee?.display_name||'未分配';
    const p=t.product||'未归类';
    byMember[m]=(byMember[m]||0)+taskQty(t);
    byProduct[p]=(byProduct[p]||0)+taskQty(t);
  });
  document.getElementById('diff-detail-title').textContent=label+' · 共 '+total+' 条';
  const rows=obj=>Object.entries(obj).sort((a,b)=>b[1]-a[1]).map(([n,v])=>'<div class="diff-detail-row"><span>'+n+'</span><span>'+v+' 条</span></div>').join('');
  const empty='<div class="diff-detail-row" style="color:var(--t3)">暂无数据</div>';
  document.getElementById('diff-detail-members').innerHTML=rows(byMember)||empty;
  document.getElementById('diff-detail-products').innerHTML=rows(byProduct)||empty;
  document.getElementById('diff-detail-overlay').classList.add('show');
}
function closeDifficultyDetail(){document.getElementById('diff-detail-overlay').classList.remove('show');}
function openWorkloadDetail(idx){
  const name=charts.workload?.data.labels[idx];
  if(!name)return;
  const list=workloadTaskList().filter(t=>t.assignee?.display_name===name);
  const total=list.reduce((s,t)=>s+taskQty(t),0);
  const byDiff={},byProduct={};
  list.forEach(t=>{
    const d=DL[t.difficulty]||t.difficulty||'未知';
    const p=t.product||'未归类';
    byDiff[d]=(byDiff[d]||0)+taskQty(t);
    byProduct[p]=(byProduct[p]||0)+taskQty(t);
  });
  document.getElementById('workload-detail-title').textContent=name+' · 共 '+total+' 条';
  const rows=obj=>Object.entries(obj).sort((a,b)=>b[1]-a[1]).map(([n,v])=>'<div class="diff-detail-row"><span>'+n+'</span><span>'+v+' 条</span></div>').join('');
  const empty='<div class="diff-detail-row" style="color:var(--t3)">暂无数据</div>';
  document.getElementById('workload-detail-diff').innerHTML=rows(byDiff)||empty;
  document.getElementById('workload-detail-product').innerHTML=rows(byProduct)||empty;
  document.getElementById('workload-detail-overlay').classList.add('show');
}
function closeWorkloadDetail(){document.getElementById('workload-detail-overlay').classList.remove('show');}
const barValuePlugin={
  id:'barValue',
  afterDatasetsDraw(chart){
    const {ctx,scales}=chart;
    chart.data.datasets.forEach((ds,di)=>{
      const meta=chart.getDatasetMeta(di);
      if(meta.hidden)return;
      ctx.save();
      ctx.font='700 12px '+(getComputedStyle(chart.canvas).fontFamily||'sans-serif');
      ctx.fillStyle=isDark()?'#E8EEFF':'#0D1A33';
      ctx.textAlign='center';ctx.textBaseline='bottom';
      meta.data.forEach((bar,i)=>{
        const v=Number(ds.data[i]||0);
        if(!v)return;
        ctx.fillText(v.toLocaleString(),bar.x,scales.y.getPixelForValue(v)-4);
      });
      ctx.restore();
    });
  }
};
const stackTotalPlugin={
  id:'stackTotal',
  afterDatasetsDraw(chart){
    if(!chart.options.plugins?.stackTotal?.display)return;
    const {ctx,scales}=chart;const meta0=chart.getDatasetMeta(0);
    if(!meta0||!meta0.data)return;
    ctx.save();
    ctx.font='700 12px '+(getComputedStyle(chart.canvas).fontFamily||'sans-serif');
    ctx.fillStyle=isDark()?'#E8EEFF':'#0D1A33';
    ctx.textAlign='center';ctx.textBaseline='bottom';
    chart.data.labels.forEach((_,i)=>{
      let total=0;
      chart.data.datasets.forEach((ds,di)=>{if(!chart.getDatasetMeta(di).hidden)total+=Number(ds.data[i]||0);});
      if(total<=0)return;
      const bar=meta0.data[i];if(!bar)return;
      ctx.fillText(total.toLocaleString(),bar.x,scales.y.getPixelForValue(total)-4);
    });
    ctx.restore();
  }
};
function updateStatusOverview(list){
  const totalOrders=list.reduce((s,t)=>s+taskQty(t),0);
  const madeOrders=list.filter(t=>t.status==='done').reduce((s,t)=>s+taskQty(t),0);
  const pendingOrders=list.filter(t=>t.status==='pending'&&!t.assignee).reduce((s,t)=>s+taskQty(t),0);
  const inprogressOrders=orderCountByStatus(list,'inprogress');
  const doneOrders=orderCountByStatus(list,'done');
  const setTxt=(id,val)=>{const el=document.getElementById(id);if(el)el.textContent=val;};
  setTxt('donut-total',totalOrders.toLocaleString());
  setTxt('dl-pending',pendingOrders.toLocaleString());
  setTxt('dl-inprog',inprogressOrders.toLocaleString());
  setTxt('dl-done',doneOrders.toLocaleString());
  setTxt('metric-total-orders',totalOrders.toLocaleString());
  setTxt('metric-total-tasks',list.length.toLocaleString());
  setTxt('metric-made-orders',madeOrders.toLocaleString());
  setTxt('ov-flow-total',totalOrders.toLocaleString());
  setTxt('ov-total-orders',totalOrders.toLocaleString());
  setTxt('ov-total-tasks',list.length.toLocaleString()+' 个任务');
  setTxt('ov-made-orders',madeOrders.toLocaleString());
  setTxt('ov-pending-orders',pendingOrders.toLocaleString());
  setTxt('ov-inprogress-orders',inprogressOrders.toLocaleString());
  setTxt('ov-done-orders',doneOrders.toLocaleString());
  const kindEl=document.getElementById('ov-kind-stat');
  if(kindEl){
    const zpOrders=list.filter(t=>t.task_kind==='成片').reduce((s,t)=>s+taskQty(t),0);
    const scOrders=list.filter(t=>t.task_kind==='素材').reduce((s,t)=>s+taskQty(t),0);
    const other=list.filter(t=>!t.task_kind).reduce((s,t)=>s+taskQty(t),0);
    const parts=[];
    if(zpOrders)parts.push(`<span style="color:var(--green);font-weight:700">成片</span> ${zpOrders} 单`);
    if(scOrders)parts.push(`<span style="color:var(--blue);font-weight:700">素材</span> ${scOrders} 单`);
    if(other)parts.push(`<span style="color:var(--t3)">未分类</span> ${other} 单`);
    kindEl.innerHTML=parts.join('<span style="color:var(--sep2);margin:0 4px">·</span>');
  }
}

function renderOverviewPanels(){
  const today=dateKey(new Date());
  // 渠道过滤：与看板 chip 联动；合并跟单子单一起进入总览统计
  const _allWithFu=tasksWithFollowUps();
  const _chSrc=channelFilter?_allWithFu.filter(t=>(t.channel||'douyin')===channelFilter):_allWithFu;
  const done=_chSrc.filter(t=>t.status==='done');
  const overdue=_chSrc.filter(t=>t.status!=='done'&&t.due_date&&t.due_date<today);
  const inprogressStale=_chSrc.filter(t=>{
    if(t.status!=='inprogress'||!t.created_at)return false;
    return (Date.now()-new Date(t.created_at).getTime())>3*86400000;
  });
  const lowQuota=cachedAccounts.filter(a=>a.quota>0&&a.remain/a.quota<=0.15);
  const setTxt=(id,val)=>{const el=document.getElementById(id);if(el)el.textContent=val;};
  setTxt('ov-overdue-count',overdue.length.toLocaleString());
  setTxt('overview-archive-count','共 '+done.length.toLocaleString()+' 条');

  const alertBox=document.getElementById('overview-alert-list');
  if(alertBox){
    const alerts=[];
    if(overdue.length)alerts.push({type:'逾期任务',body:`${taskBoardTitle(overdue[0])} 等 ${overdue.length} 个任务已逾期`,color:'var(--red)',icon:'!'});
    if(lowQuota.length)alerts.push({type:'低积分预警',body:`${lowQuota[0].name} 剩余 ${lowQuota[0].remain.toLocaleString()} 积分`,color:'var(--orange)',icon:'!'});
    if(inprogressStale.length)alerts.push({type:'长时间未更新',body:`${taskBoardTitle(inprogressStale[0])} 已超过 3 天未完成`,color:'var(--orange)',icon:'!'});
    if(!alerts.length)alerts.push({type:'流程正常',body:'暂无逾期、低积分或长时间未完成任务',color:'var(--green)',icon:'✓'});
    alertBox.innerHTML=alerts.slice(0,4).map(a=>`<div class="ov-alert">
      <span class="ov-alert-icon" style="background:${a.color}">${a.icon}</span>
      <div><h4>${esc(a.type)}</h4><p>${esc(a.body)}</p></div>
      <time>实时</time>
    </div>`).join('');
  }

  // 跟单 done 子单已经在 _chSrc 里（tasksWithFollowUps），给跟单条目加 [跟单] 前缀方便区分
  const doneSorted=[...done].sort((a,b)=>new Date(b.completed_at||b.updated_at||b.created_at||0)-new Date(a.completed_at||a.updated_at||a.created_at||0))
    .map(t=>t._isFollowUp?{...t,name:'[跟单] '+t.name+' · '+t.product}:t);
  const recentBox=document.getElementById('overview-recent-list');
  if(recentBox){
    if(!doneSorted.length){
      recentBox.innerHTML='<div class="empty-state" style="padding:22px 0">暂无完成记录</div>';
    }else{
      recentBox.innerHTML=doneSorted.slice(0,5).map(t=>{
        const urls=parseTaskUrls(t.task_url);
        const url=urls[0]||'';
        let thumb;
        if(t.attachment_type==='image'&&t.attachment_url)thumb=`<img class="ov-recent-thumb" src="${esc(t.attachment_url)}" alt="">`;
        else if(t.attachment_type==='video'&&t.attachment_url)thumb=`<div class="ov-recent-thumb ov-thumb-video"><video src="${esc(t.attachment_url)}" preload="metadata" muted playsinline></video></div>`;
        else if((t.notes||'').trim())thumb=`<div class="ov-recent-thumb ov-thumb-notes">${esc(t.notes.trim())}</div>`;
        else thumb=`<div class="ov-recent-thumb"></div>`;
        return `<div class="ov-recent ${OVERVIEW_ARCHIVE_COVER_ENABLED?'':'cover-off'}">
          ${OVERVIEW_ARCHIVE_COVER_ENABLED?thumb:''}
          <div><h4>${esc(taskBoardTitle(t))}</h4><p>平台：${esc(PF[t.platform]||t.platform||'未填写')}<br>上传人：${esc(t.assignee?.display_name||'未分配')}</p>${url?`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>`:''}</div>
          <time>${fmtTime(new Date(t.completed_at||t.updated_at||t.created_at))}</time>
        </div>`;
      }).join('');
    }
  }

  const body=document.getElementById('overview-archive-body');
  if(body){
    if(!doneSorted.length){
      body.innerHTML='<tr><td colspan="13" class="empty-state" style="text-align:center;padding:26px">暂无完成记录</td></tr>';
    }else{
      body.innerHTML=doneSorted.slice(0,8).map(t=>{
        const urls=parseTaskUrls(t.task_url);
        const url=urls[0]||'';
        let thumb;
        if(t.attachment_type==='image'&&t.attachment_url)thumb=`<img class="ov-archive-thumb" src="${esc(t.attachment_url)}" alt="">`;
        else if(t.attachment_type==='video'&&t.attachment_url)thumb=`<span class="ov-archive-thumb ov-thumb-video"><video src="${esc(t.attachment_url)}" preload="metadata" muted playsinline></video></span>`;
        else if((t.notes||'').trim())thumb=`<span class="ov-archive-thumb ov-thumb-notes">${esc(t.notes.trim().slice(0,12))}</span>`;
        else thumb=`<span class="ov-archive-thumb"></span>`;
        const creditCost=taskCreditCostFromLogs(t);
        return `<tr>
          <td class="${OVERVIEW_ARCHIVE_COVER_ENABLED?'':'ov-cover-disabled'}">${OVERVIEW_ARCHIVE_COVER_ENABLED?thumb:''}</td>
          <td>${esc(taskBoardTitle(t))}</td>
          <td>${esc(t.product||'—')}</td>
          <td>${t.task_kind?`<span style="font-size:11px;font-weight:700;color:${t.task_kind==='成片'?'var(--green)':'var(--blue)'}">${esc(t.task_kind)}</span>`:'—'}</td>
          <td>${esc(t.material_type||'—')}</td>
          <td>${taskQty(t)}</td>
          <td>${taskQty(t)}</td>
          <td>${esc(t.assignee?.display_name||'未分配')}</td>
          <td>${creditCost>0?'-'+creditCost.toLocaleString():'—'}</td>
          <td>${esc(PF[t.platform]||t.platform||'—')}</td>
          <td>${url?`<a class="ov-link" href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>`:'—'}</td>
          <td>${fmtDateTime(new Date(t.completed_at||t.updated_at||t.created_at))}</td>
          <td><span class="ov-pill">已完成</span></td>
        </tr>`;
      }).join('');
    }
  }
}

function updateMemberCostTable(){
  const mcf=chartDateFilters.memberCost;
  // 按截止日期过滤（与看板一致），统计完成任务（含跟单子单）
  const done=filterTasksBase(tasksWithFollowUps()).filter(t=>
    t.status==='done'&&dueDateMatches(t.due_date,mcf.range,mcf.start,mcf.end)
  );
  const byMember={};
  done.forEach(t=>{
    const name=t.assignee?.display_name||'未分配';
    const color=t.assignee?.color||'#94A3B8';
    if(!byMember[name])byMember[name]={cost:0,pay:0,count:0,color};
    byMember[name].count+=taskQty(t);
    byMember[name].cost+=Number(t.stat_cost??0);
    byMember[name].pay+=Number(t.pay_amount??0);
  });
  const filtered=Object.fromEntries(Object.entries(byMember).filter(([,d])=>d.cost>0||d.pay>0));
  const rows=Object.entries(filtered).sort((a,b)=>b[1].cost-a[1].cost);
  const el=document.getElementById('member-cost-table');
  if(!el)return;
  if(!rows.length){el.innerHTML='<div style="text-align:center;padding:32px;color:var(--t3);font-size:13px">暂无消耗数据</div>';return;}
  const maxCost=rows[0][1].cost;
  el.innerHTML=`<table style="width:100%;border-collapse:collapse">
    <thead><tr style="border-bottom:1px solid var(--sep2)">
      <th style="text-align:left;font-size:10.5px;font-weight:700;color:var(--t3);text-transform:uppercase;letter-spacing:.08em;padding:0 16px 8px 0;width:130px">组员</th>
      <th style="text-align:left;font-size:10.5px;font-weight:700;color:var(--t3);text-transform:uppercase;letter-spacing:.08em;padding:0 16px 8px 0">消耗占比</th>
      <th style="text-align:right;font-size:10.5px;font-weight:700;color:var(--t3);text-transform:uppercase;letter-spacing:.08em;padding:0 16px 8px 0;width:140px">消耗</th>
      <th style="text-align:right;font-size:10.5px;font-weight:700;color:var(--t3);text-transform:uppercase;letter-spacing:.08em;padding:0 16px 8px 0;width:140px">成交金额</th>
      <th style="text-align:right;font-size:10.5px;font-weight:700;color:var(--t3);text-transform:uppercase;letter-spacing:.08em;padding:0 16px 8px 0;width:60px">ROI</th>
      <th style="text-align:right;font-size:10.5px;font-weight:700;color:var(--t3);text-transform:uppercase;letter-spacing:.08em;padding:0 0 8px;width:50px">任务</th>
    </tr></thead>
    <tbody>${rows.map(([name,d])=>{
      const roi=d.cost>0?(d.pay/d.cost).toFixed(2):null;
      return`<tr style="border-bottom:1px solid var(--sep2)">
      <td style="padding:10px 16px 10px 0;vertical-align:middle">
        <div style="display:flex;align-items:center;gap:8px">
          <div class="av-sm" style="background:${d.color};flex-shrink:0">${esc(name[0])}</div>
          <span style="font-size:13px;font-weight:600;color:var(--t1)">${esc(name)}</span>
        </div>
      </td>
      <td style="padding:10px 16px 10px 0;vertical-align:middle">
        <div style="height:6px;background:var(--bg3);border-radius:3px;overflow:hidden">
          <div style="height:100%;width:${maxCost>0?Math.round(d.cost/maxCost*100):0}%;background:var(--orange);border-radius:3px;transition:width .4s ease"></div>
        </div>
      </td>
      <td style="padding:10px 16px 10px 0;text-align:right;font-size:13px;font-weight:700;color:var(--orange);font-variant-numeric:tabular-nums">${d.cost.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}</td>
      <td style="padding:10px 16px 10px 0;text-align:right;font-size:13px;font-weight:700;color:var(--green);font-variant-numeric:tabular-nums">${d.pay>0?d.pay.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2}):'—'}</td>
      <td style="padding:10px 16px 10px 0;text-align:right;font-size:13px;font-weight:700;color:var(--blue)">${roi??'—'}</td>
      <td style="padding:10px 0;text-align:right;font-size:12px;color:var(--t3);font-weight:500">${d.count}</td>
    </tr>`;}).join('')}</tbody>
  </table>`;
}
function refreshCharts(){
  if(!ci.tasks){initTaskCharts();}else{
    const statusList=chartTaskList('status');
    updateStatusOverview(statusList);
    const p=orderCountByStatus(statusList,'pending');
    const ing=orderCountByStatus(statusList,'inprogress');
    const d=orderCountByStatus(statusList,'done');
    if(charts.status){charts.status.data.datasets[0].data=[p,ing,d];charts.status.update('none');}
    if(charts.members){
      const md=memberStats(chartTaskList('members'));
      charts.members.data.labels=Object.keys(md);
      charts.members.data.datasets[0].data=Object.values(md).map(v=>v.made);
      charts.members.data.datasets[0].backgroundColor=Object.keys(md).map((_,i)=>ACCT_COLORS[i%ACCT_COLORS.length]+'BB');
      charts.members.update('none');
    }
    if(charts.products){
      const pd=productStats(chartTaskList('products'));
      charts.products.data.labels=Object.keys(pd);
      charts.products.data.datasets[0].data=Object.values(pd).map(v=>v.orders);
      charts.products.data.datasets[0].backgroundColor=Object.keys(pd).map((_,i)=>ACCT_COLORS[i%ACCT_COLORS.length]+'CC');
      charts.products.update('none');
    }
    if(charts.difficulty){
      charts.difficulty.data.datasets=difficultyDatasets();
      charts.difficulty.update('none');
    }
    if(charts.workload){
      const wl=memberWorkloadStats(workloadTaskList());
      const wKeys=Object.keys(wl);
      const wBox=document.getElementById('chart-workload')?.parentElement;
      if(wBox){const h=Math.max(230,wKeys.length*40);wBox.style.height=h+'px';wBox.style.minHeight=h+'px';}
      charts.workload.data.labels=wKeys;
      charts.workload.data.datasets[0].data=Object.values(wl);
      charts.workload.data.datasets[0].backgroundColor=wKeys.map((_,i)=>ACCT_COLORS[i%ACCT_COLORS.length]+'CC');
      charts.workload.update('none');
    }
    updateMemberCostTable();
    updateCostCard();
    renderOverviewPanels();
  }
  if(!ci.credits){initCreditsChart();}else if(charts.consumption){
    charts.consumption.data.labels=cachedAccounts.map(p=>p.name);
    charts.consumption.data.datasets[0].data=cachedAccounts.map(p=>p.quota-p.remain);
    if(charts.consumption.data.datasets[1])charts.consumption.data.datasets[1].data=cachedAccounts.map(p=>p.remain);
    charts.consumption.update('none');
  }
  if(!ci.trend){initTrendChart();}else{refreshTrendChart();}
}

const ACCT_COLORS=['#5E9BFF','#53E6A5','#FFC85E','#B58CFF','#54E2E0','#FF6B7A','#8CC7FF','#FFD96A'];
if(window.Chart){
  Chart.defaults.animation.duration=900;
  Chart.defaults.animation.easing='easeOutQuart';
  if(Chart.defaults.transitions?.active?.animation)Chart.defaults.transitions.active.animation.duration=140;
  if(Chart.defaults.transitions?.active?.animation)Chart.defaults.transitions.active.animation.easing='easeOutQuart';
  if(Chart.defaults.transitions?.resize?.animation)Chart.defaults.transitions.resize.animation.duration=450;
  if(Chart.defaults.elements?.arc)Chart.defaults.elements.arc.hoverOffset=8;
  if(Chart.defaults.elements?.bar){
    Chart.defaults.elements.bar.borderRadius=10;
    Chart.defaults.elements.bar.borderSkipped=false;
  }
}

let trendDim='day';
let trendStart='',trendEnd='';
function trendBucketKey(dateStr,dim){
  if(dim==='day')return dateStr;
  if(dim==='month')return dateStr.slice(0,7);
  const d=new Date(dateStr+'T00:00:00');
  d.setDate(d.getDate()-((d.getDay()+6)%7));
  return dateKey(d);
}
function trendBucketLabel(key,dim){return dim==='month'?key.slice(2):key.slice(5);}
function buildTrendData(){
  const dim=trendDim,costByDay={},madeByDay={},madeZp={},madeSc={};
  tasksWithFollowUps().filter(t=>(!adminKindFilter||t.task_kind===adminKindFilter)&&(!channelFilter||(t.channel||'douyin')===channelFilter)).forEach(t=>{
    if(t.status!=='done')return;
    if(t.due_date){
      const k=t.due_date.slice(0,10);
      const qty=taskQty(t);
      madeByDay[k]=(madeByDay[k]||0)+qty;
      if(t.task_kind==='成片')madeZp[k]=(madeZp[k]||0)+qty;
      else if(t.task_kind==='素材')madeSc[k]=(madeSc[k]||0)+qty;
    }
    if(t.stat_date_map){
      let dm;try{dm=JSON.parse(t.stat_date_map);}catch(e){dm=null;}
      if(dm&&dm.daily)for(const d in dm.daily)costByDay[d]=(costByDay[d]||0)+Number(dm.daily[d].cost||0);
    }
  });
  let startK=trendStart,endK=trendEnd;
  if(!startK||!endK){
    const today=new Date();
    endK=dateKey(today);
    const s=new Date(today);s.setFullYear(s.getFullYear()-1);s.setDate(s.getDate()+1);
    startK=dateKey(s);
  }
  if(startK>endK){const t=startK;startK=endK;endK=t;}
  const labels=[],cost=[],made=[],zp=[],sc=[],seen={};
  const cur=new Date(startK+'T00:00:00'),end=new Date(endK+'T00:00:00');
  let guard=0;
  while(cur<=end&&guard++<4000){
    const dk=dateKey(cur),bk=trendBucketKey(dk,dim);
    if(!(bk in seen)){seen[bk]=labels.length;labels.push(trendBucketLabel(bk,dim));cost.push(0);made.push(0);zp.push(0);sc.push(0);}
    const i=seen[bk];
    cost[i]+=costByDay[dk]||0;made[i]+=madeByDay[dk]||0;
    zp[i]+=madeZp[dk]||0;sc[i]+=madeSc[dk]||0;
    cur.setDate(cur.getDate()+1);
  }
  let lo=0,hi=labels.length-1;
  while(lo<=hi&&cost[lo]===0&&made[lo]===0)lo++;
  while(hi>=lo&&cost[hi]===0&&made[hi]===0)hi--;
  if(lo>hi)return {labels:[],cost:[],made:[],zp:[],sc:[]};
  return {labels:labels.slice(lo,hi+1),cost:cost.slice(lo,hi+1),made:made.slice(lo,hi+1),zp:zp.slice(lo,hi+1),sc:sc.slice(lo,hi+1)};
}
function initTrendChart(){
  const cv=document.getElementById('chart-trend');
  if(!cv){ci.trend=true;return;}
  ci.trend=true;
  const c=cDef();const d=buildTrendData();
  charts.trend=new Chart(cv,{
    type:'line',
    data:{labels:d.labels,datasets:[
      {label:'总消耗',data:d.cost,borderColor:'#F5A623',backgroundColor:'rgba(245,166,35,0.12)',borderWidth:2,tension:.32,fill:true,pointRadius:0,pointHoverRadius:4,yAxisID:'y'},
      {label:'成片(条)',data:d.zp,borderColor:'#22D47A',backgroundColor:'rgba(34,212,122,0.08)',borderWidth:2,tension:.32,fill:false,pointRadius:0,pointHoverRadius:4,yAxisID:'y1'},
      {label:'素材(条)',data:d.sc,borderColor:'#5E9BFF',backgroundColor:'rgba(94,155,255,0.08)',borderWidth:2,tension:.32,fill:false,pointRadius:0,pointHoverRadius:4,yAxisID:'y1'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true,position:'top',align:'end',labels:{color:c.tc,font:{size:11},boxWidth:10,boxHeight:10,borderRadius:3,useBorderRadius:true,padding:12}},
        tooltip:{...c.tt,callbacks:{label:ctx=>ctx.dataset.label+': '+ctx.parsed.y.toLocaleString()+(ctx.datasetIndex===1?' 条':'')}}},
      scales:{
        x:{grid:{display:false},ticks:{color:c.tc,font:{size:10},autoSkip:true,maxTicksLimit:13,maxRotation:0}},
        y:{position:'left',beginAtZero:true,grid:{color:c.gc},ticks:{color:c.tc,font:{size:10},callback:v=>v>=10000?(v/10000)+'万':v}},
        y1:{position:'right',beginAtZero:true,grid:{display:false},ticks:{color:c.tc,font:{size:10}}}
      }
    }
  });
}
function refreshTrendChart(){
  if(!charts.trend){initTrendChart();return;}
  const d=buildTrendData();
  charts.trend.data.labels=d.labels;
  charts.trend.data.datasets[0].data=d.cost;
  charts.trend.data.datasets[1].data=d.zp;
  charts.trend.data.datasets[2].data=d.sc;
  charts.trend.update('none');
}

// ════════════════════════════════════════════════════════════════
// §22 HEALTH CONFIG  —  健康度阈值配置
// ════════════════════════════════════════════════════════════════
function openHealthConfig(){
  const h=getHealthThresholds();
  document.getElementById('hc-high').value=h.high;
  document.getElementById('hc-mid').value=h.mid;
  document.getElementById('health-config-overlay').classList.add('show');
}
function closeHealthConfig(){document.getElementById('health-config-overlay').classList.remove('show');}
function saveHealthConfig(){
  const high=parseFloat(document.getElementById('hc-high')?.value);
  const mid=parseFloat(document.getElementById('hc-mid')?.value);
  if(!Number.isFinite(high)||!Number.isFinite(mid)||high<=mid){showToast('请填写正确阈值，健康阈值需要大于及格阈值');return;}
  localStorage.setItem(HEALTH_KEY,JSON.stringify({high,mid}));
  closeHealthConfig();
  renderTasks();
  if(document.getElementById('tab-ability')?.classList.contains('active'))renderAbilityTab();
  showToast('健康度阈值已保存');
}
// ════════════════════════════════════════════════════════════════
// §23 SCORE  —  工作量评分
// ════════════════════════════════════════════════════════════════
const SCORE_RULES_KEY='wb-score-rules';
const SCORE_RULES_VERSION_KEY='wb-score-rules-version';
const SCORE_RULES_VERSION='2026-05-26-v2';
const DEFAULT_SCORE_RULES={t0:5,t1:2,t2:1,t3:0.5};
const OLD_SCORE_RULES={t0:5,t1:3,t2:1,t3:0.25};
function getScoreRules(){
  try{
    const saved=JSON.parse(localStorage.getItem(SCORE_RULES_KEY)||'{}');
    if(localStorage.getItem(SCORE_RULES_VERSION_KEY)!==SCORE_RULES_VERSION){
      const keys=['t0','t1','t2','t3'];
      const isOldDefault=keys.every(k=>saved[k]==null||Number(saved[k])===OLD_SCORE_RULES[k]);
      if(isOldDefault){
        localStorage.setItem(SCORE_RULES_KEY,JSON.stringify(DEFAULT_SCORE_RULES));
        localStorage.setItem(SCORE_RULES_VERSION_KEY,SCORE_RULES_VERSION);
        return {...DEFAULT_SCORE_RULES};
      }
      localStorage.setItem(SCORE_RULES_VERSION_KEY,SCORE_RULES_VERSION);
    }
    return {...DEFAULT_SCORE_RULES,...saved};
  }catch(e){return {...DEFAULT_SCORE_RULES};}
}
let scoreDim='week';
function getWorkdays(period){
  if(scoreDim==='week')return 5;
  const [y,m]=String(period||'').split('-').map(Number);
  if(!y||!m)return 1;
  let count=0;
  for(let d=1;d<=new Date(y,m,0).getDate();d++){
    const day=new Date(y,m-1,d).getDay();
    if(day>=1&&day<=5)count++;
  }
  return count||1;
}
function setScoreDim(v,btn){
  scoreDim=v;
  selectedScorePeriod='';
  document.getElementById('score-chip-week').classList.toggle('on',v==='week');
  document.getElementById('score-chip-month').classList.toggle('on',v==='month');
  renderScoreTable();
}
function scoreWeekKey(ds){const d=new Date(ds+'T00:00:00');d.setDate(d.getDate()-((d.getDay()+6)%7));return dateKey(d);}
function scorePeriodLabel(period){return scoreDim==='week'?period.slice(5)+' 周':period.slice(2);}
let selectedScorePeriod='';
function selectScorePeriod(period){
  selectedScorePeriod=period;
  renderScoreTable();
}
function renderScoreTable(){
  const rules=getScoreRules();
  const done=tasksWithFollowUps().filter(t=>t.status==='done'&&(!adminKindFilter||t.task_kind===adminKindFilter)&&(!channelFilter||(t.channel||'douyin')===channelFilter));
  const map={};
  done.forEach(t=>{
    const rawDate=t.due_date||t.created_at||'';
    const ds=(rawDate?rawDate.slice(0,10):dateKey(new Date()));
    const ds2=ds.length>=10?ds:'2000-01-01';
    const period=scoreDim==='week'?scoreWeekKey(ds2):ds2.slice(0,7);
    const person=t.assignee?.display_name||'未分配';
    const k=period+'||'+person;
    if(!map[k])map[k]={period,person,qty:0,score:0,pay:0};
    const qty=taskQty(t);
    map[k].qty+=qty;
    map[k].score+=qty*(rules[t.difficulty]??0);
    map[k].pay+=Number(t.pay_amount||0);
  });
  const arpu=r=>r.score/getWorkdays(r.period);
  const periodMap={};
  Object.values(map).forEach(r=>{
    if(!periodMap[r.period])periodMap[r.period]={period:r.period,qty:0,score:0,pay:0,rows:[]};
    periodMap[r.period].qty+=r.qty;
    periodMap[r.period].score+=r.score;
    periodMap[r.period].pay+=r.pay;
    periodMap[r.period].rows.push(r);
  });
  const periods=Object.keys(periodMap).sort((a,b)=>b.localeCompare(a));
  periods.forEach(period=>{
    periodMap[period].rows.sort((a,b)=>arpu(b)-arpu(a)||b.score-a.score||b.qty-a.qty||a.person.localeCompare(b.person));
  });
  const latestPeriod=periods[0]||'';
  const activePeriod=(selectedScorePeriod&&periodMap[selectedScorePeriod])?selectedScorePeriod:latestPeriod;
  if(selectedScorePeriod&&selectedScorePeriod!==activePeriod)selectedScorePeriod='';
  const active=activePeriod?periodMap[activePeriod]:null;
  const sumQty=active?.qty||0;
  const sumScore=active?.score||0;
  const avgMake=activePeriod?sumScore/getWorkdays(activePeriod):0;
  const avgResult=sumQty>0?(active?.pay||0)/sumQty:0;
  const fmt2=v=>Number.isFinite(v)&&v>0?v.toFixed(2):'—';
  const fmtMoney=v=>v>=10000?(v/10000).toFixed(1)+'万':v>0?v.toLocaleString(undefined,{maximumFractionDigits:0}):'—';
  const setText=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=v;};
  setText('score-sum-qty',sumQty>0?sumQty.toLocaleString():'—');
  setText('score-sum-score',fmt2(sumScore));
  setText('score-avg-make',fmt2(avgMake));
  setText('score-avg-result',fmt2(avgResult));
  let html='';
  periods.forEach(period=>{
    const group=periodMap[period];
    const groupMake=group.score/getWorkdays(period);
    const groupResult=group.qty>0?group.pay/group.qty:0;
    const isActive=period===activePeriod;
    html+=`<tr class="score-summary-row${isActive?' on':''}" onclick="selectScorePeriod('${period}')">
      <td style="white-space:nowrap">${scorePeriodLabel(period)}</td>
      <td>汇总</td>
      <td>${group.qty.toLocaleString()}</td>
      <td style="font-variant-numeric:tabular-nums">${fmt2(group.score)}</td>
      <td style="color:var(--blue);font-weight:800;font-variant-numeric:tabular-nums">${fmt2(groupMake)}</td>
      <td style="font-variant-numeric:tabular-nums">${fmtMoney(group.pay)}</td>
      <td style="color:var(--green);font-weight:800;font-variant-numeric:tabular-nums">${fmt2(groupResult)}</td>
    </tr>`;
    group.rows.forEach(r=>{
    const makeARPU=r.score/getWorkdays(r.period);
    const resultARPU=r.qty>0?r.pay/r.qty:0;
    html+=`<tr class="score-detail-row"${isActive?' style="background:rgba(79,142,247,.025)"':''}>
      <td></td>
      <td style="font-weight:600"><span class="score-person-cell">${esc(r.person)}</span></td>
      <td>${r.qty.toLocaleString()}</td>
      <td style="font-variant-numeric:tabular-nums">${fmt2(r.score)}</td>
      <td style="color:var(--blue);font-weight:700;font-variant-numeric:tabular-nums">${fmt2(makeARPU)}</td>
      <td style="font-variant-numeric:tabular-nums">${fmtMoney(r.pay)}</td>
      <td style="color:var(--green);font-weight:700;font-variant-numeric:tabular-nums">${fmt2(resultARPU)}</td>
    </tr>`;
    });
  });
  document.getElementById('score-tbody').innerHTML=html||'<tr><td colspan="7" style="text-align:center;padding:28px;color:var(--t3)">暂无已完成任务数据</td></tr>';
}
function openScoreRules(){
  const rules=getScoreRules();
  ['t0','t1','t2','t3'].forEach(k=>{const el=document.getElementById('sr-'+k);if(el)el.value=rules[k];});
  document.getElementById('score-rules-overlay').classList.add('show');
}
function closeScoreRules(){document.getElementById('score-rules-overlay').classList.remove('show');}
function saveScoreRules(){
  const rules={};
  ['t0','t1','t2','t3'].forEach(k=>{const v=parseFloat(document.getElementById('sr-'+k)?.value);rules[k]=isNaN(v)?DEFAULT_SCORE_RULES[k]:v;});
  localStorage.setItem(SCORE_RULES_KEY,JSON.stringify(rules));
  localStorage.setItem(SCORE_RULES_VERSION_KEY,SCORE_RULES_VERSION);
  closeScoreRules();renderScoreTable();showToast('分值规则已保存');
}
function setTrendDim(v){trendDim=v;refreshTrendChart();}
function applyTrendRange(){
  const ts=document.getElementById('trend-start');
  const te=document.getElementById('trend-end');
  trendStart=ts?.value||'';
  trendEnd=te?.value||'';
  if(trendStart&&!trendEnd&&te)try{te.showPicker();}catch(_){te.focus();}
  refreshTrendChart();
}

function initTaskCharts(){
  ci.tasks=true;
  const c=cDef();
  const statusList=chartTaskList('status');
  updateStatusOverview(statusList);
  const p=orderCountByStatus(statusList,'pending');
  const ing=orderCountByStatus(statusList,'inprogress');
  const d=orderCountByStatus(statusList,'done');
  const statusCanvas=document.getElementById('chart-status');
  if(statusCanvas)charts.status=new Chart(statusCanvas,{type:'doughnut',data:{labels:['待分配','制作中','已完成'],datasets:[{data:[p,ing,d],backgroundColor:[isDark()?'rgba(148,163,184,0.18)':'rgba(50,70,120,0.12)','#5E9BFF','#53E6A5'],borderWidth:0,hoverOffset:8,spacing:2}]},options:{responsive:true,maintainAspectRatio:false,cutout:'72%',plugins:{legend:{display:false},tooltip:{...c.tt,callbacks:{label:ctx=>{const total=ctx.dataset.data.reduce((s,v)=>s+v,0);const pct=total>0?(ctx.parsed/total*100).toFixed(1):0;return `${ctx.label}: ${ctx.parsed.toLocaleString()} 单 (${pct}%)`;}}}}}});
  const membersCanvas=document.getElementById('chart-members');
  if(membersCanvas){
    const md=memberStats(chartTaskList('members'));
    charts.members=new Chart(membersCanvas,{type:'bar',data:{labels:Object.keys(md),datasets:[{label:'制作条数',data:Object.values(md).map(v=>v.made),backgroundColor:Object.keys(md).map((_,i)=>ACCT_COLORS[i%ACCT_COLORS.length]+'BB'),borderRadius:5,barThickness:22}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{...c.tt,callbacks:{label:ctx=>`制作条数: ${ctx.parsed.y.toLocaleString()} 单`}}},scales:{x:{grid:{display:false},ticks:{color:c.tc,font:{size:11}}},y:{grid:{color:c.gc},ticks:{color:c.tc,font:{size:11},stepSize:25},beginAtZero:true}}}});
  }
  const pd=productStats(chartTaskList('products'));
  charts.products=new Chart(document.getElementById('chart-products'),{type:'doughnut',data:{labels:Object.keys(pd),datasets:[{label:'下单条数',data:Object.values(pd).map(v=>v.orders),backgroundColor:Object.keys(pd).map((_,i)=>ACCT_COLORS[i%ACCT_COLORS.length]+'CC'),borderWidth:0,hoverOffset:8,spacing:2}]},options:{responsive:true,maintainAspectRatio:false,cutout:'56%',plugins:{legend:{display:false},tooltip:{...c.tt,callbacks:{label:ctx=>{const total=ctx.dataset.data.reduce((s,v)=>s+v,0);const pct=total>0?(ctx.parsed/total*100).toFixed(1):0;return `${ctx.label}: ${ctx.parsed.toLocaleString()} 单 (${pct}%)`;}}}}}});
  charts.difficulty=new Chart(document.getElementById('chart-difficulty'),{type:'bar',data:{labels:DIFF_LABELS,datasets:difficultyDatasets()},options:{responsive:true,maintainAspectRatio:false,onClick:(_,els)=>{if(els[0])openDifficultyDetail(els[0].index);},onHover:(e,els)=>{e.native.target.style.cursor=els.length?'pointer':'default';},plugins:{legend:{display:false},tooltip:{...c.tt,callbacks:{label:ctx=>`${ctx.parsed.y.toLocaleString()} 条`}}},scales:{x:{grid:{display:false},ticks:{color:c.tc,font:{size:11}}},y:{grid:{color:c.gc},ticks:{color:c.tc,font:{size:11}},beginAtZero:true,grace:'10%'}}},plugins:[barValuePlugin]});
  const wl=memberWorkloadStats(workloadTaskList());
  const wKeys=Object.keys(wl);
  const wBox=document.getElementById('chart-workload')?.parentElement;
  if(wBox){const h=Math.max(230,wKeys.length*40);wBox.style.height=h+'px';wBox.style.minHeight=h+'px';}
  charts.workload=new Chart(document.getElementById('chart-workload'),{type:'bar',data:{labels:wKeys,datasets:[{data:Object.values(wl),backgroundColor:wKeys.map((_,i)=>ACCT_COLORS[i%ACCT_COLORS.length]+'CC'),borderRadius:6,borderSkipped:false,barThickness:28}]},options:{responsive:true,maintainAspectRatio:false,indexAxis:'y',onClick:(_,els)=>{if(els[0])openWorkloadDetail(els[0].index);},onHover:(e,els)=>{e.native.target.style.cursor=els.length?'pointer':'default';},plugins:{legend:{display:false},tooltip:{...c.tt,callbacks:{label:ctx=>`制作条数: ${ctx.parsed.x.toLocaleString()} 条`}}},scales:{x:{grid:{color:c.gc},ticks:{color:c.tc,font:{size:11}},beginAtZero:true},y:{grid:{display:false},ticks:{color:c.tc,font:{size:11}}}}}});
  updateMemberCostTable();
  updateCostCard();
  renderOverviewPanels();
}

function initCreditsChart(){
  if(!document.getElementById('chart-consumption')){ci.credits=true;return;}
  ci.credits=true;
  const c=cDef();const colors=ACCT_COLORS;
  const isMobile=window.matchMedia('(max-width:768px)').matches;
  const datasets=[{label:'已消耗',data:cachedAccounts.map(p=>p.quota-p.remain),backgroundColor:colors.map(x=>x+'BB'),borderRadius:5,barThickness:isMobile?20:22}];
  if(!isMobile)datasets.push({label:'剩余',data:cachedAccounts.map(p=>p.remain),backgroundColor:colors.map(x=>x+'2A'),borderRadius:5,barThickness:22});
  charts.consumption=new Chart(document.getElementById('chart-consumption'),{type:'bar',data:{labels:cachedAccounts.map(p=>p.name),datasets},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:!isMobile,position:'top',align:'end',labels:{color:c.tc,font:{size:11},boxWidth:10,boxHeight:10,borderRadius:3,useBorderRadius:true,padding:12}},tooltip:{...c.tt,callbacks:{label:ctx=>`${ctx.dataset.label}: ${ctx.parsed.y.toLocaleString()} 积分`}}},scales:{x:{grid:{display:false},ticks:{color:c.tc,font:{size:isMobile?10:11},maxRotation:isMobile?40:0,minRotation:0}},y:{grid:{color:c.gc},ticks:{color:c.tc,font:{size:11},stepSize:25},beginAtZero:true}}}});
}

function updateChartThemes(){
  const c=cDef();
  Object.values(charts).forEach(ch=>{
    if(!ch)return;
    ['x','y','y1'].forEach(a=>{
      if(ch.options.scales?.[a]){
        if(ch.options.scales[a].grid?.color!==undefined)ch.options.scales[a].grid.color=c.gc;
        if(ch.options.scales[a].ticks?.color!==undefined)ch.options.scales[a].ticks.color=c.tc;
      }
    });
    if(ch.options.plugins?.tooltip)Object.assign(ch.options.plugins.tooltip,c.tt);
    if(ch.options.plugins?.legend?.labels?.color!==undefined)ch.options.plugins.legend.labels.color=c.tc;
    if(ch.canvas?.id==='chart-status'&&ch.data.datasets[0])ch.data.datasets[0].backgroundColor[0]=isDark()?'rgba(148,163,184,0.15)':'rgba(50,70,120,0.12)';
    ch.update('none');
  });
}

// ════════════════════════════════════════════════════════════════
// §24 ABILITY  —  能力画像
// ════════════════════════════════════════════════════════════════
function healthRate(d){return d&&d.total>0?(d.green/d.total*100):0;}
// 所有非 cancelled 的跟单子单 → task-like 顶层对象，用于 KPI / charts / 总览统计
// 与 followUpPendingToVirtualTask（仅 parent done 时用于 kanban）区分：这个 helper 含全部状态/全部 parent
function tasksWithFollowUps(){
  const fuTasks=[];
  cachedFollowUps.forEach(f=>{
    if(f.status==='cancelled')return;
    const parent=cachedTasks.find(t=>t.id===f.parent_task_id);
    if(!parent)return;
    const orderer=cachedUsers.find(u=>u.id===f.orderer_id);
    fuTasks.push({
      ...parent,
      id:'fu-'+f.id,
      _fuId:f.id,
      _isFollowUp:true,
      _parentId:parent.id,
      product:f.product,
      notes:f.notes||parent.notes,
      task_url:f.task_url,
      stat_cost:f.stat_cost,
      pay_amount:f.pay_amount,
      stat_date_map:f.stat_date_map,
      credit_cost:f.credit_cost||0,
      quantity:1,
      completed_at:f.done_at,
      created_at:f.created_at,
      due_date:f.due_date,
      status:f.status,
      cover_url:f.cover_url,
      orderer:orderer?.display_name||parent.orderer,
    });
  });
  return [...cachedTasks,...fuTasks];
}

// 把 pending 跟单子单（parent 已完成时）转成虚拟任务，用于在 kanban 显示
// id 用 'fu-<followup_id>' 形式；点击时识别并跳转到 parent 详情
function followUpPendingToVirtualTask(f){
  if(f.status!=='pending')return null;
  const parent=cachedTasks.find(t=>t.id===f.parent_task_id);
  if(!parent||parent.status!=='done')return null;
  const orderer=cachedUsers.find(u=>u.id===f.orderer_id);
  return {
    ...parent,
    id:'fu-'+f.id,
    _fuId:f.id,
    _parentId:parent.id,
    _isFollowUpVirtual:true,
    name:'[跟单] '+parent.name+' · '+f.product,
    product:f.product,
    notes:f.notes||parent.notes,
    task_url:null,
    stat_cost:null,
    pay_amount:null,
    stat_date_map:null,
    credit_cost:0,
    quantity:1,
    completed_at:null,
    created_at:f.created_at,
    due_date:f.due_date,
    status:'pending',
    orderer:orderer?.display_name||parent.orderer,
  };
}

// 把 done 状态的跟单子单转成 task-like 虚拟对象，用于合流到能力画像 / 总览
function followUpToVirtualTask(f){
  const parent=cachedTasks.find(t=>t.id===f.parent_task_id);
  if(!parent||!parent.assignee)return null;
  return {
    ...parent,
    id:'fu-'+f.id,
    product:f.product,
    notes:f.notes||parent.notes,
    task_url:f.task_url,
    stat_cost:f.stat_cost,
    pay_amount:f.pay_amount,
    stat_date_map:f.stat_date_map,
    credit_cost:f.credit_cost||0,
    quantity:1,
    completed_at:f.done_at,
    created_at:f.created_at,
    due_date:f.due_date,
    status:'done',
    cover_url:f.cover_url,
    _isFollowUp:true,
    _parentId:parent.id,
  };
}
function buildAbilityData(){
  let done=cachedTasks.filter(t=>t.status==='done'&&t.assignee&&(!adminKindFilter||t.task_kind===adminKindFilter)&&(!channelFilter||(t.channel||'douyin')===channelFilter));
  // 合流：done 跟单子单按虚拟任务计入制作工作量 / ROI
  const fuVirtual=cachedFollowUps
    .filter(f=>f.status==='done')
    .map(followUpToVirtualTask)
    .filter(t=>t&&(!adminKindFilter||t.task_kind===adminKindFilter)&&(!channelFilter||(t.channel||'douyin')===channelFilter));
  done=[...done,...fuVirtual];
  if(abTimeDim!=='all'&&abTimePeriod){
    done=done.filter(t=>{
      const ds=(t.due_date||t.created_at||'').slice(0,10)||'2000-01-01';
      const period=abTimeDim==='week'?scoreWeekKey(ds):ds.slice(0,7);
      return period===abTimePeriod;
    });
  }
  const byPerson={};const productAll={};const mtypeAll={};const prodByMtype={};const mtypeByProd={};
  done.forEach(t=>{
    const person=t.assignee.display_name;const color=t.assignee.color||'#94A3B8';
    if(!byPerson[person])byPerson[person]={color,total:0,green:0,mid:0,red:0,byProduct:{},byMtype:{},byProductMtype:{}};
    const p=byPerson[person];const qty=taskQty(t);
    const prod=t.product||'未知';const mtype=t.material_type||'未知';const pmKey=prod+'||'+mtype;
    if(!p.byProduct[prod])p.byProduct[prod]={total:0,green:0,mid:0,red:0};
    if(!p.byMtype[mtype])p.byMtype[mtype]={total:0,green:0,mid:0,red:0};
    if(!p.byProductMtype[pmKey])p.byProductMtype[pmKey]={prod,mtype,total:0,green:0,mid:0,red:0};
    if(!productAll[prod])productAll[prod]={total:0,green:0,mid:0,red:0};
    if(!mtypeAll[mtype])mtypeAll[mtype]={total:0,green:0,mid:0,red:0};
    if(!prodByMtype[prod])prodByMtype[prod]={};
    if(!prodByMtype[prod][mtype])prodByMtype[prod][mtype]={total:0,green:0,mid:0,red:0};
    if(!mtypeByProd[mtype])mtypeByProd[mtype]={};
    if(!mtypeByProd[mtype][prod])mtypeByProd[mtype][prod]={total:0,green:0,mid:0,red:0};
    p.total+=qty;p.byProduct[prod].total+=qty;p.byMtype[mtype].total+=qty;
    p.byProductMtype[pmKey].total+=qty;productAll[prod].total+=qty;mtypeAll[mtype].total+=qty;
    prodByMtype[prod][mtype].total+=qty;mtypeByProd[mtype][prod].total+=qty;
    const rs=getTaskStatForRange(t,'all');const roi=rs.cost>0?rs.pay/rs.cost:null;
    const status=roi!=null?getHealthStatus(roi):null;
    if(status){
      p[status]+=qty;p.byProduct[prod][status]+=qty;p.byMtype[mtype][status]+=qty;
      p.byProductMtype[pmKey][status]+=qty;productAll[prod][status]+=qty;mtypeAll[mtype][status]+=qty;
      prodByMtype[prod][mtype][status]+=qty;mtypeByProd[mtype][prod][status]+=qty;
    }
  });
  return{persons:byPerson,products:productAll,mtypes:mtypeAll,prodByMtype,mtypeByProd};
}
let _abLastData=null;
let _openAbDetailName=null;
function setAbTimeDim(dim){
  abTimeDim=dim;abTimePeriod='';
  ['all','week','month'].forEach(d=>{const b=document.getElementById('abtd-'+d);if(b)b.classList.toggle('on',d===dim);});
  renderAbTimePeriods();
  renderAbilityTab();
}
function renderAbTimePeriods(){
  const row=document.getElementById('ab-period-chips');
  if(!row)return;
  if(abTimeDim==='all'){row.style.display='none';row.innerHTML='';return;}
  const periods=new Set();
  cachedTasks.filter(t=>t.status==='done').forEach(t=>{
    const ds=(t.due_date||t.created_at||'').slice(0,10)||'2000-01-01';
    periods.add(abTimeDim==='week'?scoreWeekKey(ds):ds.slice(0,7));
  });
  const sorted=[...periods].sort((a,b)=>b.localeCompare(a));
  if(!abTimePeriod&&sorted.length){abTimePeriod=sorted[0];renderAbilityTab();}
  row.style.display='';
  row.innerHTML=sorted.map(p=>{
    const label=abTimeDim==='week'?p.slice(5)+' 周':p.slice(2);
    return`<button class="chip${p===abTimePeriod?' on':''}" onclick="setAbTimePeriod('${p}')" style="margin-right:6px;margin-bottom:0;flex-shrink:0">${label}</button>`;
  }).join('');
}
function setAbTimePeriod(period){
  abTimePeriod=period;
  renderAbTimePeriods();
  renderAbilityTab();
}
function setAbPersonFilter(name){
  abPersonFilter=name;
  renderAbilityTab();
}
function renderAbilityTab(){
  _abLastData=buildAbilityData();
  const persons=Object.entries(_abLastData.persons).sort((a,b)=>healthRate(b[1])-healthRate(a[1])||b[1].total-a[1].total);
  const chips=document.getElementById('ab-chips');
  if(chips){
    chips.innerHTML=`<button class="chip${abPersonFilter==='all'?' on':''}" onclick="setAbPersonFilter('all',this)">全部人员</button>`+
      persons.map(([name])=>`<button class="chip${abPersonFilter===name?' on':''}" data-person="${esc(name)}" onclick="setAbPersonFilter(this.dataset.person,this)">${esc(name)}</button>`).join('');
  }
  const el=document.getElementById('ability-content');if(!el)return;
  const filtered=abPersonFilter==='all'?persons:persons.filter(([n])=>n===abPersonFilter);
  if(!filtered.length){el.innerHTML='<div class="ab-empty">暂无已完成的素材</div>';}
  else{
    el.innerHTML=filtered.map(([name,d])=>renderAbPersonCard(name,d)).join('');
    requestAnimationFrame(()=>{
      el.querySelectorAll('.ab-ring-fill[data-pct]').forEach(ring=>{
        const pct=parseFloat(ring.dataset.pct)||0;
        ring.style.strokeDashoffset=163.4*(1-pct/100);
      });
    });
  }
  renderAbSummarySection('ab-product-section','产品健康度',_abLastData.products,'product');
  renderAbSummarySection('ab-mtype-section','素材类型健康度',_abLastData.mtypes,'mtype');
}
function renderAbPersonCard(name,d){
  const rate=healthRate(d);
  const ringColor=rate>=60?'var(--green)':rate>=30?'var(--yellow)':'var(--red)';
  const noData=Math.max(0,d.total-d.green-d.mid-d.red);
  return`<div class="ab-person-card" data-person-name="${esc(name)}" onclick="openAbDetail(this.dataset.personName)" style="cursor:pointer">
    <div class="ab-person-header">
      <div class="ab-avatar" style="background:${d.color}">${esc(name[0]||'?')}</div>
      <div class="ab-person-info">
        <div class="ab-person-name">${esc(name)}</div>
        <div class="ab-person-meta">共 ${d.total} 条制作记录</div>
      </div>
      <div class="ab-health-ring">
        <svg class="ab-ring-svg" viewBox="0 0 64 64">
          <circle class="ab-ring-bg" cx="32" cy="32" r="26"/>
          <circle class="ab-ring-fill" cx="32" cy="32" r="26" data-pct="${rate}" style="stroke:${ringColor};stroke-dashoffset:163.4"/>
        </svg>
        <div class="ab-ring-center"><div class="ab-ring-pct">${Math.round(rate)}%</div><div class="ab-ring-label">健康率</div></div>
      </div>
    </div>
    <div class="ab-stat-row">
      <div class="ab-stat-item"><span class="ab-stat-val" style="color:var(--green)">${d.green}</span><span class="ab-stat-lbl">健康</span></div>
      <div class="ab-stat-item"><span class="ab-stat-val" style="color:var(--yellow)">${d.mid}</span><span class="ab-stat-lbl">及格</span></div>
      <div class="ab-stat-item"><span class="ab-stat-val" style="color:var(--red)">${d.red}</span><span class="ab-stat-lbl">不健康</span></div>
      <div class="ab-stat-item"><span class="ab-stat-val" style="color:var(--t3)">${noData}</span><span class="ab-stat-lbl">无数据</span></div>
    </div>
  </div>`;
}
function closeAbDetail(){document.getElementById('ab-detail-overlay').classList.remove('show');_openAbDetailName=null;}
async function openAbDetail(name){
  _openAbDetailName=name;
  const d=_abLastData?.persons?.[name];if(!d)return;
  const av=document.getElementById('ab-detail-av');
  if(av){av.style.background=d.color;av.textContent=name[0]||'?';}
  document.getElementById('ab-detail-title').textContent=name;
  const groups={};
  Object.values(d.byProductMtype).forEach(item=>{
    if(!groups[item.prod])groups[item.prod]=[];
    groups[item.prod].push(item);
  });
  let html='';
  Object.entries(groups).sort((a,b)=>{
    const ta=a[1].reduce((s,x)=>s+x.total,0);const tb=b[1].reduce((s,x)=>s+x.total,0);return tb-ta;
  }).forEach(([prod,items])=>{
    const pt=items.reduce((s,x)=>s+x.total,0);
    const pg=items.reduce((s,x)=>s+x.green,0);
    const pr=pt>0?Math.round(pg/pt*100):0;
    const pc=pr>=60?'var(--green)':pr>=30?'var(--yellow)':'var(--red)';
    html+=`<div class="abd-group"><div class="abd-group-head"><span class="abd-prod-name">${esc(prod)}</span><span style="font-size:11px;color:${pc};font-weight:700">${pr}%</span><span style="font-size:10px;color:var(--t3)">${pt}条</span></div>`;
    items.sort((a,b)=>b.total-a.total).forEach(item=>{
      const r=item.total>0?Math.round(item.green/item.total*100):0;
      const bc=r>=60?'var(--green)':r>=30?'var(--yellow)':'var(--red)';
      const warn=item.total<5?'<span class="ab-warn">!</span>':'';
      html+=`<div class="abd-row"><span class="abd-mtype">${esc(item.mtype)}</span><div class="ab-dim-bar-wrap" style="width:56px"><div class="ab-dim-bar" style="width:${r}%;background:${bc}"></div></div><span style="font-size:11px;font-weight:700;min-width:32px;text-align:right">${r}%</span>${warn}<div class="abd-badges"><span class="health-badge hb-green" style="font-size:9px;padding:1px 5px">${item.green}</span><span class="health-badge hb-yellow" style="font-size:9px;padding:1px 5px">${item.mid}</span><span class="health-badge hb-red" style="font-size:9px;padding:1px 5px">${item.red}</span><span style="font-size:10px;color:var(--t3)">${item.total}条</span></div></div>`;
    });
    html+='</div>';
  });
  const insightPlaceholder=`<div id="ab-insight-box" style="margin-bottom:16px"><div style="font-size:12px;color:var(--t3)">加载洞察中...</div></div>`;
  document.getElementById('ab-detail-content').innerHTML=insightPlaceholder+(html||'<div class="ab-empty">暂无数据</div>');
  document.getElementById('ab-detail-overlay').classList.add('show');
  await renderInsightSection(name);
}
async function renderInsightSection(name){
  const box=document.getElementById('ab-insight-box');
  if(!box)return;
  let cached=_insightCache[name];
  if(!cached){
    if(getAuthToken()){
      try{
        const rows=await sbRpc('ai_insight_list',{});
        if(Array.isArray(rows)){
          const hit=rows.find(r=>r.member_name===name);
          if(hit){cached=hit;_insightCache[name]=cached;}
        }
      }catch(e){}
    }
    if(!cached){try{const ls=localStorage.getItem('personinsight:'+name);if(ls){cached=JSON.parse(ls);_insightCache[name]=cached;}}catch(le){}}
  }
  const isAdmin=currentUser?.role==='admin';
  const taskCount=_abLastData?.persons?.[name]?.total||0;
  const dataUpdated=cached&&taskCount>(cached.task_count||0)+5;
  if(cached){
    box.innerHTML=renderInsightCardHtml(name,cached,{dataUpdated,isAdmin});
  }else{
    box.innerHTML=`<div style="padding:10px 12px;background:var(--bg3);border-radius:8px;font-size:12px;color:var(--t2)">暂无 AI 洞察，请使用上方「AI 洞察」批量生成</div>`;
  }
}
function renderInsightCardHtml(name,cached,{dataUpdated,isAdmin}){
  let insight=normalizeInsight(cached.insight);
  const createdAt=new Date(cached.created_at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const safeN=esc(name);
  // 详情部分（默认折叠）
  let detail='';
  if(insight?.core_strengths?.length){
    detail+=`<div style="font-size:11px;font-weight:700;color:var(--green);margin-bottom:6px;margin-top:10px">💪 核心优势</div>`;
    insight.core_strengths.forEach(s=>{
      detail+=`<div style="margin-bottom:8px"><div style="font-size:12px;color:var(--t1)">${esc(s.dimension||'')}</div>${s.evidence?`<div style="font-size:11px;color:var(--t3);margin-top:2px">${esc(s.evidence)}</div>`:''}</div>`;
    });
  }
  if(insight?.weaknesses?.length){
    detail+=`<div style="font-size:11px;font-weight:700;color:var(--orange);margin-bottom:6px;margin-top:8px">⚠️ 需要关注</div>`;
    insight.weaknesses.forEach(w=>{
      detail+=`<div style="margin-bottom:8px"><div style="font-size:12px;color:var(--t1)">${esc(w.dimension||'')}</div>${w.suggestion?`<div style="font-size:11px;color:var(--t3);margin-top:2px">建议：${esc(w.suggestion)}</div>`:''}</div>`;
    });
  }
  if(insight?.dispatch_recommendation)detail+=`<div style="margin-top:10px;padding:8px 10px;background:var(--blue-bg);border-radius:6px"><div style="font-size:11px;font-weight:700;color:var(--blue);margin-bottom:3px">🎯 派单建议</div><div style="font-size:12px;color:var(--t1)">${esc(insight.dispatch_recommendation)}</div></div>`;
  if(insight?.data_gaps?.length)detail+=`<div style="margin-top:10px"><div style="font-size:11px;font-weight:700;color:var(--t3);margin-bottom:4px">📊 数据缺口</div>${insight.data_gaps.map(g=>`<div style="font-size:11px;color:var(--t3)">• ${esc(g)}</div>`).join('')}</div>`;
  detail+=`<div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--sep2);font-size:10px;color:var(--t3)">生成时间：${createdAt}</div>`;
  const hasStructured=insight&&typeof insight==='object'&&(insight.core_strengths?.length||insight.weaknesses?.length||insight.dispatch_recommendation||insight.data_gaps?.length);
  const fallbackBody=(!insight?.summary&&!hasStructured)?(flattenInsightHtml(insight)||'<span style="color:var(--t3)">本次结果不完整，请重新生成洞察</span>'):'';
  return `<div style="border:1px solid var(--sep2);border-radius:12px;overflow:hidden">
    <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:var(--bg3);border-bottom:1px solid var(--sep2)">
      <span style="font-size:12px;font-weight:700">🤖 AI 能力洞察</span>
      <div style="display:flex;gap:6px;align-items:center">
        ${dataUpdated?`<span style="font-size:10px;color:var(--orange);font-weight:600">数据已更新</span>`:''}
      </div>
    </div>
    <div style="padding:12px 14px">
      ${insight?.summary?`<div style="font-size:12px;color:var(--t1);line-height:1.6;padding:8px 10px;background:var(--bg3);border-radius:6px">${esc(insight.summary)}</div>`:''}
      ${fallbackBody?`<div style="font-size:12px;color:var(--t1);line-height:1.6">${fallbackBody}</div>`:''}
      ${hasStructured?`<div style="display:none">${detail}</div>
        <button onclick="toggleInsightDetail(this)" style="margin-top:8px;border:none;background:none;color:var(--blue);font-size:11px;font-weight:600;cursor:pointer;padding:0;font-family:inherit">查看详情 ▾</button>`:''}
    </div>
  </div>`;
}
function toggleInsightDetail(btn){
  const detail=btn.previousElementSibling;
  if(!detail)return;
  const expanded=detail.style.display!=='none';
  detail.style.display=expanded?'none':'';
  btn.textContent=expanded?'查看详情 ▾':'收起 ▴';
}
// ════════════════════════════════════════════════════════════════
// §25 INSIGHT FALLBACK  —  AI 洞察解析兜底
// ════════════════════════════════════════════════════════════════
function repairTruncatedJson(s){
  if(!s||s[0]!=='{')return null;
  let inStr=false,escp=false;const stack=[];
  for(let i=0;i<s.length;i++){const c=s[i];
    if(escp){escp=false;continue;}
    if(c==='\\'){escp=true;continue;}
    if(c==='"'){inStr=!inStr;continue;}
    if(inStr)continue;
    if(c==='{'||c==='[')stack.push(c);
    else if(c==='}'||c===']')stack.pop();
  }
  let r=s;
  if(inStr)r+='"';
  r=r.replace(/,\s*$/,'').replace(/"[^"]*"\s*:\s*$/,'').replace(/,\s*$/,'');
  for(let i=stack.length-1;i>=0;i--)r+=stack[i]==='{'?'}':']';
  return r;
}
function tryParseInsight(s){
  if(typeof s!=='string')return s;
  let t=s.replace(/^```json\s*/i,'').replace(/^```\s*/,'').replace(/```\s*$/,'').trim();
  try{return JSON.parse(t);}catch(e){}
  const fixed=repairTruncatedJson(t);
  if(fixed){try{return JSON.parse(fixed);}catch(e){}}
  return t;
}
function normalizeInsight(raw){
  let v=tryParseInsight(raw);
  if(v&&typeof v==='object'&&!Array.isArray(v)){
    for(const k of ['summary','overview','recommendation']){
      if(typeof v[k]==='string'&&v[k].trim().startsWith('{')){
        const inner=tryParseInsight(v[k].trim());
        if(inner&&typeof inner==='object'&&Object.keys(inner).length>1){v=inner;break;}
      }
    }
  }
  return v;
}
function flattenInsightHtml(obj){
  if(!obj||typeof obj!=='object')return '';
  const labels={recommendation:'核心建议',summary:'概览',overview:'概览',conclusion:'概览',dispatch_recommendation:'派单建议',prompt_patterns:'提示词特征',unhealthy_analysis:'不健康原因',no_consumption_analysis:'无消耗原因',next_test:'下一步',best_types:'表现好',weak_types:'待改善',product:'品类'};
  const parts=[];
  Object.entries(obj).forEach(([k,v])=>{
    if(v==null||v==='null'||v==='')return;
    const label=labels[k]||k;
    if(typeof v==='string'){
      parts.push(`<div style="margin-bottom:4px"><span style="color:var(--blue);font-weight:700">${esc(label)}：</span>${esc(v)}</div>`);
    }else if(Array.isArray(v)&&v.length){
      const items=v.map(it=>typeof it==='string'?it:(it&&typeof it==='object'?Object.values(it).filter(x=>typeof x==='string'&&x!=='null').join(' · '):'')).filter(Boolean);
      if(items.length)parts.push(`<div style="margin-bottom:4px"><span style="color:var(--blue);font-weight:700">${esc(label)}：</span>${items.map(esc).join('；')}</div>`);
    }
  });
  return parts.join('');
}
function renderDimInsightCard(insight){
  insight=normalizeInsight(insight);
  if(!insight)return '<span style="color:var(--t3)">暂无分析</span>';
  if(typeof insight!=='object')return '<span style="color:var(--t3)">本次结果解析失败，请点「刷新」重试</span>';
  const parts=[];
  if(insight.recommendation)parts.push(`<div style="color:var(--t1);font-weight:600;margin-bottom:6px">${esc(insight.recommendation)}</div>`);
  if(insight.prompt_patterns&&insight.prompt_patterns!=='null')parts.push(`<div style="margin-bottom:4px"><span style="color:var(--blue);font-weight:700">✦ 提示词特征：</span>${esc(insight.prompt_patterns)}</div>`);
  if(insight.unhealthy_analysis&&insight.unhealthy_analysis!=='null')parts.push(`<div style="margin-bottom:4px"><span style="color:var(--orange);font-weight:700">⚠ ROI不健康原因：</span>${esc(insight.unhealthy_analysis)}</div>`);
  if(insight.no_consumption_analysis&&insight.no_consumption_analysis!=='null')parts.push(`<div style="margin-bottom:4px"><span style="color:var(--t3);font-weight:700">○ 无消耗原因：</span>${esc(insight.no_consumption_analysis)}</div>`);
  if(parts.length)return parts.join('');
  return flattenInsightHtml(insight)||'<span style="color:var(--t3)">本次结果为空，请点「刷新」重试</span>';
}
function renderProductSectionInsight(insight){
  insight=normalizeInsight(insight);
  if(!insight)return '<span style="color:var(--t3)">暂无分析</span>';
  if(typeof insight!=='object')return '<span style="color:var(--t3)">本次结果解析失败，请点「刷新」重试</span>';
  let html='';
  const overview=insight.overview||insight.summary||insight.总结||insight.conclusion||
    Object.values(insight).find(v=>typeof v==='string'&&v.length>5)||'';
  if(overview)html+=`<div style="color:var(--t1);font-weight:600;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--sep2)">${esc(overview)}</div>`;
  const perProduct=insight.per_product||insight.products||insight.analysis||insight.categories||insight.品类||
    Object.values(insight).find(v=>Array.isArray(v))||[];
  if(perProduct?.length){
    perProduct.forEach(item=>{
      if(typeof item!=='object'||!item)return;
      const vals=Object.values(item).filter(v=>typeof v==='string');
      const prodName=item.product||item.name||item.product_name||item.品类||item.category||vals[0]||'';
      const bestTypes=item.best_types||item.good_types||item.strong_types||item.表现好||item.优势||'';
      const weakTypes=item.weak_types||item.bad_types||item.weak_areas||item.待改善||item.不足||'';
      const nextTest=item.next_test||item.next_steps||item.recommendation||item.下一步||item.建议||vals[vals.length-1]||'';
      html+=`<div style="margin-bottom:8px;padding:8px 10px;background:var(--bg2,var(--bg));border-radius:8px;border:1px solid var(--sep2)">
        <div style="font-size:12px;font-weight:700;color:var(--t1);margin-bottom:5px">${esc(prodName)}</div>`;
      if(bestTypes&&bestTypes!=='null')html+=`<div style="margin-bottom:3px;font-size:11px"><span style="color:var(--green);font-weight:700">✓ 表现好：</span>${esc(bestTypes)}</div>`;
      if(weakTypes&&weakTypes!=='null')html+=`<div style="margin-bottom:3px;font-size:11px"><span style="color:var(--orange);font-weight:700">△ 待改善：</span>${esc(weakTypes)}</div>`;
      if(nextTest&&nextTest!=='null'&&nextTest!==prodName)html+=`<div style="font-size:11px"><span style="color:var(--blue);font-weight:700">→ 下一步：</span>${esc(nextTest)}</div>`;
      html+='</div>';
    });
  }
  if(!html)return flattenInsightHtml(insight)||'<span style="color:var(--t3)">本次结果为空，请点「刷新」重试</span>';
  return html;
}
function renderSectionInsight(type,insight){
  return type==='product'?renderProductSectionInsight(insight):renderDimInsightCard(insight);
}
async function generateAllInsights(btn){
  const persons=Object.entries(_abLastData?.persons||{});
  if(!persons.length)return;
  const isAdmin=currentUser?.role==='admin';
  if(!isAdmin||!cachedDeepseekKey){showToast(!cachedDeepseekKey&&isAdmin?'请先配置 DeepSeek API Key':'无权限');return;}
  {
    const allTimeCounts={};
    cachedTasks.filter(t=>t.status==='done'&&t.assignee).forEach(t=>{
      const n=t.assignee.display_name;allTimeCounts[n]=(allTimeCounts[n]||0)+taskQty(t);
    });
    const needGen=persons.filter(([name])=>(allTimeCounts[name]||0)>=10);
    if(needGen.length>0){
      const prevTxt=btn.textContent;btn.disabled=true;btn.textContent='Thinking...';
      const sysP=`你是一名资深的广告投放数据分析师，专门分析千川（ByteDance 广告平台）的 AI 素材投放数据。\n\n你的任务是基于某个制作人员的历史素材数据，给出能力分析和派单建议。\n\n分析原则：\n1. ROI 健康度（≥1.5 为健康）是判断素材质量的核心指标，消耗高低反映账号体量，不参与质量评判\n2. 样本量 < 5 条的维度，结论需明确标注"样本不足，仅供参考"\n3. 输出要简洁、有数据支撑，避免空话\n4. 用客观、专业的语气，不要过度赞美或贬低\n5. weaknesses 字段聚焦"当前需要关注的问题"，严禁使用任何负面定性词（极差/很差/完全无效/建议放弃等），只描述客观现象与改进方向\n6. 仅返回纯 JSON，不允许包含代码块标记或任何额外文字\n\n输出格式必须为纯 JSON：\n{"core_strengths":[{"dimension":"维度描述","evidence":"数据支撑","confidence":"high/medium/low"}],"weaknesses":[{"dimension":"当前问题描述","evidence":"说明依据","suggestion":"下一步行动建议"}],"dispatch_recommendation":"派单建议（简洁的一句话）","data_gaps":["需要补充的数据方向"],"summary":"整体能力概览（2-3 句话）"}`;
      await Promise.all(needGen.map(async([name,d])=>{
        try{
          const userP=buildInsightPrompt(name,d);
          const resp=await fetch('https://api.deepseek.com/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+cachedDeepseekKey},body:JSON.stringify({model:'deepseek-v4-flash',messages:[{role:'system',content:sysP},{role:'user',content:userP}],temperature:0.3,max_tokens:2500,response_format:{type:'json_object'}})});
          if(!resp.ok)throw new Error('HTTP '+resp.status);
          const data=await resp.json();
          let content=data.choices?.[0]?.message?.content||'';
          content=content.replace(/^```json\n?/,'').replace(/\n?```$/,'').trim();
          let insight=tryParseInsight(content);if(!insight||typeof insight!=='object')insight={summary:content};
          const row={member_name:name,insight,task_count:d.total,created_at:new Date().toISOString()};
          _insightCache[name]=row;
          try{localStorage.setItem('personinsight:'+name,JSON.stringify(row));}catch(le){}
          await sbRpc('ai_insight_upsert',{p_member_name:name,p_insight:insight,p_task_count:d.total});
        }catch(e){console.error('bulk insight error:',name,e);}
      }));
      btn.disabled=false;btn.textContent=prevTxt;
      showToast('AI 洞察生成成功，点击人员卡片查看');
      if(_openAbDetailName&&needGen.some(([n])=>n===_openAbDetailName))await renderInsightSection(_openAbDetailName);
    }
  }
}
async function generateInsight(name,btn){
  if(!cachedDeepseekKey){showToast('请先配置 DeepSeek API Key');return;}
  const d=_abLastData?.persons?.[name];
  if(!d||d.total<10){showToast('数据不足，无法生成洞察');return;}
  const box=document.getElementById('ab-insight-box');
  if(btn){btn.disabled=true;btn.textContent='分析中...';}
  if(box)box.innerHTML='<div style="font-size:12px;color:var(--t3);padding:8px 0">🤖 AI 分析中，预计 10 秒...</div>';
  try{
    const sysP=`你是一名资深的广告投放数据分析师，专门分析千川（ByteDance 广告平台）的 AI 素材投放数据。\n\n你的任务是基于某个制作人员的历史素材数据，给出能力分析和派单建议。\n\n分析原则：\n1. ROI 健康度（≥1.5 为健康）是判断素材质量的核心指标，消耗高低反映账号体量，不参与质量评判\n2. 样本量 < 5 条的维度，结论需明确标注"样本不足，仅供参考"\n3. 输出要简洁、有数据支撑，避免空话\n4. 用客观、专业的语气，不要过度赞美或贬低\n5. weaknesses 字段聚焦"当前需要关注的问题"，例如：某品类数据反馈缺失无法评估、某类型样本不足尚未验证、制作产出效率有待提升等。严禁使用任何负面定性词（极差/很差/完全无效/建议放弃等），只描述客观现象与改进方向，不对能力或品类做负面定性\n6. 仅返回纯 JSON，不允许包含代码块标记或任何额外文字\n\n输出格式必须为纯 JSON，包含以下字段：\n{"core_strengths":[{"dimension":"维度描述","evidence":"数据支撑","confidence":"high/medium/low"}],"weaknesses":[{"dimension":"当前问题描述（聚焦问题本身，如数据缺失/待验证/效率瓶颈）","evidence":"说明依据","suggestion":"下一步行动建议"}],"dispatch_recommendation":"派单建议（简洁的一句话）","data_gaps":["需要补充的数据方向"],"summary":"整体能力概览（2-3 句话）"}`;
    const userP=buildInsightPrompt(name,d);
    const resp=await fetch('https://api.deepseek.com/v1/chat/completions',{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+cachedDeepseekKey},
      body:JSON.stringify({model:'deepseek-v4-flash',messages:[{role:'system',content:sysP},{role:'user',content:userP}],temperature:0.3,max_tokens:2500,response_format:{type:'json_object'}})
    });
    if(!resp.ok)throw new Error('HTTP '+resp.status);
    const data=await resp.json();
    let content=data.choices?.[0]?.message?.content||'';
    content=content.replace(/^```json\n?/,'').replace(/\n?```$/,'').trim();
    let insight=tryParseInsight(content);if(!insight||typeof insight!=='object')insight={summary:content};
    const row={member_name:name,insight,task_count:d.total,created_at:new Date().toISOString()};
    _insightCache[name]=row;
    try{localStorage.setItem('personinsight:'+name,JSON.stringify(row));}catch(le){}
    await sbRpc('ai_insight_upsert',{p_member_name:name,p_insight:insight,p_task_count:d.total});
    if(box)box.innerHTML=renderInsightCardHtml(name,row,{dataUpdated:false,isAdmin:currentUser?.role==='admin'});
  }catch(e){
    console.error('AI insight error',e);
    if(box)box.innerHTML=`<div style="padding:10px 12px;background:var(--red-bg);border-radius:8px;font-size:12px;color:var(--red)">AI 分析暂时不可用，请稍后重试</div>`;
    if(btn){btn.disabled=false;btn.textContent=btn.textContent.includes('刷新')?'刷新':'🤖 生成洞察';}
  }
}
function buildInsightPrompt(name,d){
  const tp=Object.values(_abLastData?.persons||{});
  const tt=tp.reduce((s,p)=>s+p.total,0);
  const tg=tp.reduce((s,p)=>s+p.green,0);
  const thr=tt>0?Math.round(tg/tt*100):0;
  const tavg=tp.length>0?Math.round(tt/tp.length):0;
  const periodLabel=abTimeDim==='all'?'全部时段':abTimeDim==='week'?abTimePeriod.slice(5)+' 周（'+abTimePeriod+' 起）':abTimePeriod.slice(2)+' 月';
  let p=`请分析以下制作人员的素材数据：\n\n【人员姓名】${name}\n【数据时间范围】${periodLabel}\n【总素材数】${d.total} 条\n\n`;
  const byProd=Object.entries(d.byProduct).sort((a,b)=>b[1].total-a[1].total);
  if(byProd.length){
    p+='【按品类分布】\n| 品类 | 素材数 | 健康率 | 及格率 | 不健康率 |\n|---|---|---|---|---|\n';
    byProd.forEach(([prod,s])=>{const g=s.total>0?Math.round(s.green/s.total*100):0;const m=s.total>0?Math.round(s.mid/s.total*100):0;const r=s.total>0?Math.round(s.red/s.total*100):0;p+=`| ${prod} | ${s.total} | ${g}% | ${m}% | ${r}% |\n`;});
    p+='\n';
  }
  const byMtype=Object.entries(d.byMtype).sort((a,b)=>b[1].total-a[1].total);
  if(byMtype.length){
    p+='【按素材类型分布】\n| 类型 | 素材数 | 健康率 | 及格率 | 不健康率 |\n|---|---|---|---|---|\n';
    byMtype.forEach(([mtype,s])=>{const g=s.total>0?Math.round(s.green/s.total*100):0;const m=s.total>0?Math.round(s.mid/s.total*100):0;const r=s.total>0?Math.round(s.red/s.total*100):0;p+=`| ${mtype} | ${s.total} | ${g}% | ${m}% | ${r}% |\n`;});
    p+='\n';
  }
  // 从 cachedTasks 中提取该人员有档案的已完成任务，按健康度分类
  let personTasks=cachedTasks.filter(t=>t.status==='done'&&t.assignee?.display_name===name&&t.ai_prompt);
  if(abTimeDim!=='all'&&abTimePeriod){
    personTasks=personTasks.filter(t=>{
      const ds=(t.due_date||t.created_at||'').slice(0,10)||'2000-01-01';
      const period=abTimeDim==='week'?scoreWeekKey(ds):ds.slice(0,7);
      return period===abTimePeriod;
    });
  }
  const greenTasks=[],redTasks=[];
  personTasks.forEach(t=>{
    const rs=getTaskStatForRange(t,'all');
    const roi=rs.cost>0?rs.pay/rs.cost:null;
    const status=roi!=null?getHealthStatus(roi):null;
    if(status==='green')greenTasks.push(t);
    else if(status==='red')redTasks.push(t);
  });
  const truncate=(s,n=200)=>s.length>n?s.slice(0,n)+'…':s;
  if(greenTasks.length){
    p+=`【健康素材的 AI 提示词样本】（ROI 达标，共 ${greenTasks.length} 条，展示前 5）\n`;
    greenTasks.slice(0,5).forEach((t,i)=>{p+=`${i+1}. ${truncate(t.ai_prompt)}\n`;});
    p+='\n';
  }
  if(redTasks.length){
    p+=`【不健康素材的 AI 提示词样本】（ROI 不达标，共 ${redTasks.length} 条，展示前 5）\n`;
    redTasks.slice(0,5).forEach((t,i)=>{p+=`${i+1}. ${truncate(t.ai_prompt)}\n`;});
    p+='\n';
  }
  const problems=personTasks.filter(t=>t.problems_and_issues&&t.problems_and_issues.trim()!=='无明显问题').map(t=>t.problems_and_issues.trim());
  if(problems.length){
    p+=`【遇到的问题汇总】（共 ${problems.length} 条记录，展示前 10）\n`;
    problems.slice(0,10).forEach((pr,i)=>{p+=`${i+1}. ${truncate(pr,150)}\n`;});
    p+='\n';
  }
  p+=`【团队平均水平参考】\n- 团队整体健康率：${thr}%\n- 团队平均素材数（全时段）：${tavg} 条\n\n请基于以上数据生成分析报告。`;
  return p;
}
function openApiConfig(){
  const inp=document.getElementById('api-key-input');
  if(inp)inp.value=cachedDeepseekKey||'';
  document.getElementById('api-config-overlay').classList.add('show');
}
function closeApiConfig(){document.getElementById('api-config-overlay').classList.remove('show');}
async function saveApiKey(){
  const val=(document.getElementById('api-key-input')?.value||'').trim();
  await sbRpc('settings_set',{p_key:'deepseek_api_key',p_value:val});
  cachedDeepseekKey=val;
  closeApiConfig();
  showToast(val?'API Key 已保存':'API Key 已清除');
}
function openAbSumDetail(type,name){
  const dataMap=type==='product'?_abLastData?.prodByMtype?.[name]:_abLastData?.mtypeByProd?.[name];
  if(!dataMap)return;
  const av=document.getElementById('ab-detail-av');
  if(av){av.style.background='var(--blue)';av.textContent=name[0]||'?';}
  document.getElementById('ab-detail-title').textContent=name;
  const rows=Object.entries(dataMap).sort((a,b)=>b[1].total-a[1].total);
  let html='';
  rows.forEach(([label,d])=>{
    const r=d.total>0?Math.round(d.green/d.total*100):0;
    const bc=r>=60?'var(--green)':r>=30?'var(--yellow)':'var(--red)';
    const warn=d.total<5?'<span class="ab-warn">!</span>':'';
    html+=`<div class="abd-row"><span class="abd-mtype" style="width:auto;flex:1;max-width:120px">${esc(label)}</span><div class="ab-dim-bar-wrap" style="width:56px"><div class="ab-dim-bar" style="width:${r}%;background:${bc}"></div></div><span style="font-size:11px;font-weight:700;min-width:32px;text-align:right">${r}%</span>${warn}<div class="abd-badges"><span class="health-badge hb-green" style="font-size:9px;padding:1px 5px">${d.green}</span><span class="health-badge hb-yellow" style="font-size:9px;padding:1px 5px">${d.mid}</span><span class="health-badge hb-red" style="font-size:9px;padding:1px 5px">${d.red}</span><span style="font-size:10px;color:var(--t3)">${d.total}条</span></div></div>`;
  });
  document.getElementById('ab-detail-content').innerHTML=html||'<div class="ab-empty">暂无数据</div>';
  document.getElementById('ab-detail-overlay').classList.add('show');
}
function sectionInsightKey(type){return 'section::'+type+'::'+abTimeDim+'::'+(abTimePeriod||'all');}
function renderAbSummarySection(id,title,data,type){
  const el=document.getElementById(id);if(!el)return;
  const rows=Object.entries(data||{}).sort((a,b)=>b[1].total-a[1].total);
  if(!rows.length){el.style.display='none';el.innerHTML='';return;}
  el.style.display='';
  const cacheKey=sectionInsightKey(type);
  if(!_insightCache[cacheKey]){const ls=localStorage.getItem('abinsight:'+cacheKey);if(ls){try{_insightCache[cacheKey]=JSON.parse(ls);}catch(e){}}}
  const cached=_insightCache[cacheKey];
  const isOwnTeam=currentUser?.team_id==null||currentTeamFilter===currentUser.team_id;
  const btnLabel=cached?'🔄 刷新':'💡 AI 汇总';
  el.innerHTML=`<div class="ab-section-title">${title}${isOwnTeam?`<button onclick="generateSectionInsight('${type}',this)" style="border:none;background:var(--blue-bg);color:var(--blue);font-size:11px;font-weight:600;cursor:pointer;padding:3px 10px;border-radius:6px;font-family:inherit">${btnLabel}</button>`:''}</div>
  ${isOwnTeam?`<div id="sec-insight-${type}" style="margin-bottom:14px;padding:12px 14px;background:var(--bg3);border-radius:10px;font-size:11px;color:var(--t2);line-height:1.7${cached?'':';display:none'}">${cached?renderSectionInsight(type,cached):''}</div>`:''}
  <div class="ab-summary-grid">${
    rows.map(([name,d])=>{
      const r=healthRate(d);
      const bc=r>=60?'var(--green)':r>=30?'var(--yellow)':'var(--red)';
      return`<div class="ab-sum-card" data-type="${type}" data-name="${esc(name)}" onclick="openAbSumDetail(this.dataset.type,this.dataset.name)">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px"><span class="ab-sum-name">${esc(name)}</span><span style="font-size:13px;font-weight:800;color:${bc}">${Math.round(r)}%</span></div>
        <div class="ab-dim-bar-wrap" style="width:100%;height:6px;margin-bottom:10px"><div class="ab-dim-bar" style="width:${Math.round(r)}%;background:${bc}"></div></div>
        <div style="display:flex;align-items:center;gap:6px;justify-content:space-between">
          <span style="font-size:11px;color:var(--t3)">${d.total}条</span>
          <span class="health-badge hb-green">${d.green}</span>
          <span class="health-badge hb-yellow">${d.mid}</span>
          <span class="health-badge hb-red">${d.red}</span>
        </div>
      </div>`;
    }).join('')
  }</div>`;
}
async function generateSectionInsight(type,btn){
  const panel=document.getElementById('sec-insight-'+type);
  if(!panel)return;
  const cacheKey=sectionInsightKey(type);
  const isAdmin=currentUser?.role==='admin';
  if(!isAdmin||!cachedDeepseekKey){showToast(!cachedDeepseekKey&&isAdmin?'请先配置 API Key':'无权限');return;}
  const prevTxt=btn.textContent;btn.textContent='Thinking...';btn.disabled=true;
  panel.style.display='';
  panel.innerHTML='<span style="color:var(--t3)">🤖 分析中...</span>';
  const sysP=type==='product'
    ?`你是千川广告素材数据分析师。基于全团队数据，分析每个品类（账号）在不同素材类型上的表现差异。\n\n分析要求：\n1. 忽略极端数据（ROI > 10 视为异常）\n2. 对每个品类，指出哪些素材类型健康率相对高（表现好），哪些健康率低或数据不足（待改善/待验证）\n3. 样本量 < 3 的类型标注"样本不足，仅供参考"\n4. 每个品类给出具体可执行的下一步测试或调整方向\n5. 禁止使用"极差""很差"等主观负面词\n6. 仅返回纯 JSON，不允许包含代码块标记或任何额外文字\n\n输出格式必须为纯 JSON：\n{"overview":"全局一句话总结","per_product":[{"product":"品类名","best_types":"表现好的素材类型（无则null）","weak_types":"待改善或待验证的类型（无则null）","next_test":"具体下一步测试/调整方向"}]}`
    :`你是千川广告素材数据分析师。基于全团队数据，对所有素材类型的整体健康度进行横向分析。\n\n分析重点：\n1. 忽略极端数据（ROI > 10 视为异常）\n2. 哪些类型整体值得持续投入，哪些需要关注（客观描述，禁止"极差""很差"等词）\n3. 如有提示词数据，提炼高健康率类型的共同特征\n4. ROI 不健康素材的整体失败规律\n5. 仅返回纯 JSON，不允许包含代码块标记或任何额外文字\n\n输出格式必须为纯 JSON：\n{"recommendation":"全局一句话核心建议","prompt_patterns":"提示词共同特征，无则null","unhealthy_analysis":"失败规律，无则null","no_consumption_analysis":"无消耗原因，无则null"}`;
  try{
    const userP=buildSectionInsightPrompt(type);
    const resp=await fetch('https://api.deepseek.com/v1/chat/completions',{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+cachedDeepseekKey},
      body:JSON.stringify({model:'deepseek-v4-flash',messages:[{role:'system',content:sysP},{role:'user',content:userP}],temperature:0.3,max_tokens:type==='product'?1800:1000,response_format:{type:'json_object'}})
    });
    if(!resp.ok)throw new Error('HTTP '+resp.status);
    const data=await resp.json();
    let content=data.choices?.[0]?.message?.content||'';
    content=content.replace(/^```json\n?/,'').replace(/\n?```$/,'').trim();
    let insight=tryParseInsight(content);if(!insight||typeof insight!=='object')insight=type==='product'?{overview:content}:{recommendation:content};
    console.log('[section insight]',type,insight);
    _insightCache[cacheKey]=insight;
    localStorage.setItem('abinsight:'+cacheKey,JSON.stringify(insight));
    const livePanel=document.getElementById('sec-insight-'+type);
    if(livePanel){livePanel.style.display='';livePanel.innerHTML=renderSectionInsight(type,insight);}
    btn.textContent='🔄 刷新';
  }catch(e){
    console.error('section insight error',e);
    const errPanel=document.getElementById('sec-insight-'+type);
    if(errPanel){errPanel.style.display='';errPanel.innerHTML='<span style="color:var(--red)">分析失败，请重试</span>';}
    if(!_insightCache[cacheKey]&&errPanel)errPanel.style.display='none';
  }finally{btn.disabled=false;if(btn.textContent==='Thinking...')btn.textContent=prevTxt;}
}
function buildSectionInsightPrompt(type){
  const h=getHealthThresholds();const roiGreen=h.high;
  let tasks=cachedTasks.filter(t=>t.status==='done');
  if(abTimeDim!=='all'&&abTimePeriod){
    tasks=tasks.filter(t=>{
      const ds=(t.due_date||t.created_at||'').slice(0,10)||'2000-01-01';
      const period=abTimeDim==='week'?scoreWeekKey(ds):ds.slice(0,7);
      return period===abTimePeriod;
    });
  }
  if(type==='product'){
    // 按品类 × 类型 明细
    const pbm={};
    tasks.forEach(t=>{
      const prod=t.product||'未知';const mtype=t.material_type||'未知';
      if(!pbm[prod])pbm[prod]={};
      if(!pbm[prod][mtype])pbm[prod][mtype]={total:0,green:0,red:0,noData:0};
      pbm[prod][mtype].total++;
      if(t.stat_cost>0){const roi=t.pay_amount/t.stat_cost;if(roi<=10){if(roi>=roiGreen)pbm[prod][mtype].green++;else pbm[prod][mtype].red++;}}
      else pbm[prod][mtype].noData++;
    });
    let p=`各品类（账号）按素材类型的健康度明细：\n\n`;
    Object.entries(pbm).sort((a,b)=>Object.values(b[1]).reduce((s,v)=>s+v.total,0)-Object.values(a[1]).reduce((s,v)=>s+v.total,0))
      .forEach(([prod,mtypes])=>{
        const tot=Object.values(mtypes).reduce((s,v)=>s+v.total,0);
        p+=`【${prod}】（共${tot}条）\n| 素材类型 | 数量 | 健康率 | 健康 | 不健康 | 无数据 |\n|---|---|---|---|---|---|\n`;
        Object.entries(mtypes).sort((a,b)=>b[1].total-a[1].total).forEach(([mtype,v])=>{
          const hr=v.total>0?Math.round(v.green/v.total*100):0;
          p+=`| ${mtype} | ${v.total}条 | ${hr}% | ${v.green} | ${v.red} | ${v.noData} |\n`;
        });
        p+='\n';
      });
    const gt=tasks.filter(t=>t.stat_cost>0&&(t.pay_amount/t.stat_cost)>=roiGreen&&(t.pay_amount/t.stat_cost)<=10&&t.ai_prompt);
    const rt=tasks.filter(t=>t.stat_cost>0&&(t.pay_amount/t.stat_cost)<roiGreen&&t.problems_and_issues);
    if(gt.length){
      p+=`【健康素材提示词示例（最多3条）】\n`;
      gt.slice(0,3).forEach((t,i)=>{p+=`${i+1}. [${t.product||'未知'} × ${t.material_type||'未知'}] ${(t.ai_prompt||'').slice(0,150)}\n`;});
      p+='\n';
    }
    if(rt.length){
      p+=`【不健康素材遇到的问题（最多5条）】\n`;
      rt.slice(0,5).forEach((t,i)=>{p+=`${i+1}. [${t.product||'未知'} × ${t.material_type||'未知'}] ${t.problems_and_issues.slice(0,100)}\n`;});
      p+='\n';
    }
    p+=`请基于以上数据，针对每个品类给出分析和具体的下一步测试方向。`;
    return p;
  }
  // mtype section
  const dimMap={};
  tasks.forEach(t=>{
    const k=t.material_type||'未知';
    if(!dimMap[k])dimMap[k]={total:0,green:0,red:0,noData:0};
    dimMap[k].total++;
    if(t.stat_cost>0){const roi=t.pay_amount/t.stat_cost;if(roi<=10){if(roi>=roiGreen)dimMap[k].green++;else dimMap[k].red++;}}
    else dimMap[k].noData++;
  });
  let p=`全团队素材类型健康度横向分析：\n\n| 素材类型 | 总量 | 健康率 | 健康 | 不健康 | 无数据 |\n|---|---|---|---|---|---|\n`;
  Object.entries(dimMap).sort((a,b)=>b[1].total-a[1].total).forEach(([k,v])=>{
    p+=`| ${k} | ${v.total}条 | ${v.total>0?Math.round(v.green/v.total*100):0}% | ${v.green} | ${v.red} | ${v.noData} |\n`;
  });
  p+='\n';
  const gt=tasks.filter(t=>t.stat_cost>0&&(t.pay_amount/t.stat_cost)>=roiGreen&&(t.pay_amount/t.stat_cost)<=10&&t.ai_prompt);
  const rt=tasks.filter(t=>t.stat_cost>0&&(t.pay_amount/t.stat_cost)<roiGreen);
  const nd=tasks.filter(t=>!t.stat_cost||t.stat_cost===0);
  if(gt.length){p+=`【健康素材提示词示例（最多3条）】\n`;gt.slice(0,3).forEach((t,i)=>{p+=`${i+1}. [${t.material_type||'未知'}] ${(t.ai_prompt||'').slice(0,180)}\n`;});p+='\n';}
  if(rt.length){
    p+=`【ROI不健康素材（最多5条）】\n`;
    rt.slice(0,5).forEach((t,i)=>{
      const roi=Math.round(t.pay_amount/t.stat_cost*100)/100;
      p+=`${i+1}. [${t.material_type||'未知'}] ROI=${roi}`;
      if(t.ai_prompt)p+=`，提示词：${t.ai_prompt.slice(0,130)}`;
      if(t.problems_and_issues)p+=`，问题：${t.problems_and_issues.slice(0,80)}`;
      p+='\n';
    });
    p+='\n';
  }
  if(nd.length){p+=`【无消耗素材（最多3条）】\n`;nd.slice(0,3).forEach((t,i)=>{p+=`${i+1}. [${t.material_type||'未知'}]`;if(t.ai_prompt)p+=` 提示词：${t.ai_prompt.slice(0,130)}`;if(!t.ai_prompt)p+=` 无档案信息`;p+='\n';});p+='\n';}
  p+=`请基于以上数据生成分析。`;
  return p;
}

// ════════════════════════════════════════════════════════════════
// §26 OP LOG  —  操作日志查看
// ════════════════════════════════════════════════════════════════
let cachedOpLogs=[];
async function loadOpLogs(){
  if(!isSuperAdmin())return;
  const tbody=document.getElementById('oplog-tbody');
  if(!tbody)return;
  const sel=document.getElementById('oplog-team-sel');
  if(sel&&cachedTeams.length&&sel.options.length<=1){
    cachedTeams.forEach(t=>{const o=document.createElement('option');o.value=t.id;o.textContent=t.name;sel.appendChild(o);});
  }
  const teamId=sel?.value;
  tbody.innerHTML='<tr><td colspan="6" style="text-align:center;padding:28px;color:var(--t3)">加载中…</td></tr>';
  try{
    const logs=await sbRpc('op_log_list',{p_limit:300,p_team_id:teamId?parseInt(teamId):null});
    cachedOpLogs=Array.isArray(logs)?logs:[];
  }catch(e){
    tbody.innerHTML=`<tr><td colspan="6" style="text-align:center;padding:28px;color:var(--red)">${esc(e?.message||'加载失败')}</td></tr>`;
    return;
  }
  renderOpLog();
}
function renderOpLog(){
  const tbody=document.getElementById('oplog-tbody');if(!tbody)return;
  if(!cachedOpLogs.length){
    tbody.innerHTML='<tr><td colspan="6" style="text-align:center;padding:28px;color:var(--t3)">暂无操作日志</td></tr>';
    return;
  }
  const AC={'新建任务':'var(--blue)','删除任务':'var(--red)','完成任务':'var(--green)','完成成片':'var(--green)',
    '新建成员':'var(--blue)','删除成员':'var(--red)','新建产品':'var(--blue)','删除产品':'var(--red)',
    '修改产品':'var(--orange)','添加积分':'var(--green)','批量同步':'var(--orange)','批量导入成片':'var(--blue)'};
  tbody.innerHTML=cachedOpLogs.map((log,idx)=>{
    const d=new Date(log.created_at);
    const ts=`${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
    const det=typeof log.detail==='string'?JSON.parse(log.detail||'{}'):(log.detail||{});
    const detStr=Object.entries(det).filter(([k,v])=>k!=='ids'&&v!==''&&v!=null).map(([k,v])=>`${k}:${v}`).join(' · ');
    const undoBtn=log.action==='批量导入成片'&&det.ids?.length
      ?`<button onclick="undoCsvImport(${idx})" style="margin-left:8px;padding:2px 8px;border-radius:6px;border:none;background:var(--orange-bg);color:var(--orange);font-size:11px;font-weight:600;cursor:pointer;font-family:inherit">一键撤销</button>`
      :'';
    return `<tr>
      <td style="white-space:nowrap;font-size:12px;color:var(--t3)">${ts}</td>
      <td style="font-weight:600;font-size:13px">${esc(log.display_name||'')}</td>
      <td style="font-size:12px;color:var(--t3)">${esc(log.team_name||'超管')}</td>
      <td><span style="font-size:12px;font-weight:700;color:${AC[log.action]||'var(--t2)'}">${esc(log.action)}</span></td>
      <td style="font-size:12px">${esc(log.target_name||'')}</td>
      <td style="font-size:11px;color:var(--t3)">${esc(detStr)}${undoBtn}</td>
    </tr>`;
  }).join('');
}
async function undoCsvImport(logIdx){
  const log=cachedOpLogs[logIdx];
  const det=typeof log?.detail==='string'?JSON.parse(log.detail||'{}'):(log?.detail||{});
  const ids=det.ids;
  if(!ids?.length)return;
  if(!confirm(`确定撤销本次导入？将删除 ${ids.length} 条成片任务，此操作不可恢复。`))return;
  const BATCH=10;
  let ok=0,fail=0;
  for(let i=0;i<ids.length;i+=BATCH){
    const batch=ids.slice(i,i+BATCH);
    const results=await Promise.allSettled(batch.map(id=>sbRpc('task_delete',{p_id:id})));
    results.forEach((r,j)=>{
      if(r.status==='fulfilled'){cachedTasks=cachedTasks.filter(t=>t.id!==batch[j]);ok++;}
      else{fail++;console.error('undo delete task',batch[j],r.reason);}
    });
  }
  opLog('撤销导入','task','',`删除成片×${ok}`);
  renderAll();
  await loadOpLogs();
  showToast(`撤销完成：已删除 ${ok} 条${fail?`，失败 ${fail} 条`:''}`);
}

// --- 桌面浮窗下载 ---
// 部署 widget .exe 到任意 HTTP 地址后，把下面的 URL 换成实际地址即可
const WIDGET_DOWNLOAD_URL = ''; // 例如：'https://你的域名/downloads/ai-zhongtai-widget.exe'
function downloadWidget(){
  if(!WIDGET_DOWNLOAD_URL){
    alert('桌面浮窗安装包尚未发布。\n\n管理员请：\n1. 进入 ai中台-widget 目录跑 npm install\n2. 跑 npm run build 生成 .exe\n3. 把 .exe 传到服务器/OSS\n4. 修改 app.js 里的 WIDGET_DOWNLOAD_URL');
    return;
  }
  const a=document.createElement('a');
  a.href=WIDGET_DOWNLOAD_URL;
  a.download='AI中台浮窗.exe';
  a.click();
}

// ════════════════════════════════════════════════════════════════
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
// §33 PROMPT TEMPLATES  —  提示词模板（实验功能，localStorage 存储）
// ════════════════════════════════════════════════════════════════
let _ptSelected=new Set(); // 'bucket:id' 格式

function _ptUpdateAIBtnState(){
  const btn=document.getElementById('pt-ai-run-btn');
  if(!btn)return;
  const has=!!(document.getElementById('pt-product')?.value||'');
  btn.disabled=!has;
  btn.style.opacity=has?'1':'0.45';
  btn.title=has?'':'请先选择产品';
}
function _ptToggleCard(key){
  if(_ptSelected.has(key))_ptSelected.delete(key);else _ptSelected.add(key);
  _ptUpdateBatchUI();
}
function _ptSelectAll(bucket){
  const store=_ptLoad();const {product,mtype}=_ptGetFilters();
  const list=(bucket==='ai'?store.ai:store.manual).filter(it=>_ptBucketMatch(it,product,mtype));
  const keys=list.map(it=>bucket+':'+it.id);
  const allOn=keys.length&&keys.every(k=>_ptSelected.has(k));
  if(allOn)keys.forEach(k=>_ptSelected.delete(k));else keys.forEach(k=>_ptSelected.add(k));
  document.querySelectorAll('[data-pt-key]').forEach(cb=>{cb.checked=_ptSelected.has(cb.dataset.ptKey);});
  _ptUpdateBatchUI();
}
function _ptUpdateBatchUI(){
  document.querySelectorAll('[data-pt-key]').forEach(cb=>{cb.checked=_ptSelected.has(cb.dataset.ptKey);});
  const n=_ptSelected.size;
  ['pt-ai-deletesel','pt-manual-deletesel'].forEach(id=>{
    const b=document.getElementById(id);if(!b)return;
    b.disabled=!n;b.style.opacity=n?'1':'0.4';
    b.textContent=n?`删除已选(${n})`:'删除已选';
  });
}
function _ptDeleteSelected(){
  if(!_ptSelected.size)return;
  if(!confirm(`确定删除选中的 ${_ptSelected.size} 个模板？`))return;
  const store=_ptLoad();
  _ptSelected.forEach(key=>{
    const sep=key.indexOf(':');const bucket=key.slice(0,sep);const id=key.slice(sep+1);
    if(bucket==='ai')store.ai=store.ai.filter(it=>it.id!==id);
    else store.manual=store.manual.filter(it=>it.id!==id);
  });
  _ptSelected.clear();
  _ptSave(store);renderPromptTemplatesTab();
}
const PT_STORE_KEY='wb-prompt-templates-v1';
function _ptLoad(){
  try{const s=localStorage.getItem(PT_STORE_KEY);if(!s)return {ai:[],manual:[],ngram:[]};
    const o=JSON.parse(s);return {ai:o.ai||[],manual:o.manual||[],ngram:o.ngram||[]};
  }catch(e){return {ai:[],manual:[],ngram:[]};}
}
function _ptSave(store){localStorage.setItem(PT_STORE_KEY,JSON.stringify(store));}
function _ptGetFilters(){
  const product=document.getElementById('pt-product')?.value||'';
  const mtype=document.getElementById('pt-mtype')?.value||'';
  return {product,mtype};
}
function _ptGetFilteredTasks(){
  const {product,mtype}=_ptGetFilters();
  return cachedTasks.filter(t=>{
    if(t.status!=='done')return false;
    if(!t.ai_prompt||t.ai_prompt.length<10)return false;
    if(product&&t.product!==product)return false;
    if(mtype&&t.material_type!==mtype)return false;
    return true;
  });
}
function _ptBucketMatch(item,product,mtype){
  const im=item.mtype||item.kind||''; // 兼容旧存储里的 kind 字段
  return (!product||item.product===product||item.product==='')&&(!mtype||im===mtype||im==='');
}
function renderPromptTemplatesTab(){
  // 填充产品下拉（去重，按出现频次降序）
  const products=[...new Set(cachedTasks.map(t=>t.product).filter(Boolean))];
  const psel=document.getElementById('pt-product');
  if(psel){
    const cur=psel.value;
    psel.innerHTML='<option value="">全部产品</option>'+products.map(p=>`<option value="${esc(p)}">${esc(p)}</option>`).join('');
    psel.value=cur;
  }
  // 同步 modal 内产品下拉
  const mpsel=document.getElementById('pt-modal-product');
  if(mpsel){
    const cur=mpsel.value;
    mpsel.innerHTML='<option value="">通用</option>'+products.map(p=>`<option value="${esc(p)}">${esc(p)}</option>`).join('');
    mpsel.value=cur;
  }
  const {product,mtype}=_ptGetFilters();
  const tasks=_ptGetFilteredTasks();
  const info=document.getElementById('pt-sample-info');
  if(info)info.textContent=`样本：${tasks.length} 条已完成任务`;
  const store=_ptLoad();
  // 渲染各区
  _ptRenderAI(store,product,mtype);
  _ptRenderNgram(store,product,mtype);
  _ptRenderManual(store,product,mtype);
  _ptUpdateAIBtnState();
  _ptUpdateBatchUI();
}
// 计算综合数据；传 taskIds 时按实际样本任务算，否则按 product×mtype 全量算
function _ptComputeStats(product,mtype,taskIds){
  let tasks;
  if(taskIds&&taskIds.length){
    const idSet=new Set(taskIds);
    tasks=cachedTasks.filter(t=>idSet.has(t.id)&&t.status==='done');
  }else{
    tasks=cachedTasks.filter(t=>t.status==='done');
    if(product)tasks=tasks.filter(t=>t.product===product);
    if(mtype)tasks=tasks.filter(t=>t.material_type===mtype);
  }
  const withData=tasks.filter(t=>t.stat_cost>0);
  if(!withData.length)return null;
  const h=getHealthThresholds();
  let totalCost=0,totalPay=0,healthy=0;
  withData.forEach(t=>{
    const rs=getTaskStatForRange(t);
    totalCost+=rs.cost;totalPay+=rs.pay;
    if(rs.cost>0&&(rs.pay/rs.cost)>=h.high&&(rs.pay/rs.cost)<=10)healthy++;
  });
  const roi=totalCost>0?totalPay/totalCost:null;
  const healthRate=withData.length>0?Math.round(healthy/withData.length*100):null;
  return {roi,healthRate,total:tasks.length,withData:withData.length};
}
function _ptCardHtml(bucket,item,stats){
  const tags=[];
  if(item.product)tags.push(`<span style="background:var(--bg3);color:var(--blue);padding:2px 8px;border-radius:10px;font-size:10px;font-weight:600">${esc(item.product)}</span>`);
  const _im=item.mtype||item.kind; // 兼容旧字段
  if(_im)tags.push(`<span style="background:var(--bg3);color:var(--purple);padding:2px 8px;border-radius:10px;font-size:10px;font-weight:600">${esc(_im)}</span>`);
  if(item.sample)tags.push(`<span style="color:var(--t3);font-size:10px">来源 ${item.sample} 条</span>`);
  const title=item.title||item.name||'未命名模板';
  const content=item.content||'';
  const scenario=item.scenario?`<div style="font-size:11px;color:var(--t3);margin-bottom:6px;line-height:1.5">💡 ${esc(item.scenario)}</div>`:'';
  // 综合数据条（仅 AI 模板传入 stats）
  let statsHtml='';
  if(stats){
    const roiVal=stats.roi!=null?stats.roi.toFixed(2):'—';
    const roiColor=stats.roi==null?'var(--t3)':stats.roi>=getHealthThresholds().high?'var(--green)':stats.roi>=getHealthThresholds().mid?'var(--orange)':'var(--red)';
    const hrVal=stats.healthRate!=null?stats.healthRate+'%':'—';
    const hrColor=stats.healthRate==null?'var(--t3)':stats.healthRate>=60?'var(--green)':stats.healthRate>=30?'var(--orange)':'var(--red)';
    statsHtml=`<div style="display:flex;gap:0;border:1px solid var(--sep2);border-radius:8px;overflow:hidden;margin-top:2px">
      <div style="flex:1;padding:6px 0;text-align:center;border-right:1px solid var(--sep2)">
        <div style="font-size:10px;color:var(--t3);margin-bottom:2px">综合ROI</div>
        <div style="font-size:13px;font-weight:700;color:${roiColor}">${roiVal}</div>
      </div>
      <div style="flex:1;padding:6px 0;text-align:center;border-right:1px solid var(--sep2)">
        <div style="font-size:10px;color:var(--t3);margin-bottom:2px">健康率</div>
        <div style="font-size:13px;font-weight:700;color:${hrColor}">${hrVal}</div>
      </div>
      <div style="flex:1;padding:6px 0;text-align:center">
        <div style="font-size:10px;color:var(--t3);margin-bottom:2px">有效样本</div>
        <div style="font-size:13px;font-weight:700;color:var(--t1)">${stats.withData}</div>
      </div>
    </div>`;
  }
  const ptKey=`${bucket}:${item.id}`;
  const chkStyle='cursor:pointer;width:15px;height:15px;flex-shrink:0;accent-color:var(--red)';
  return `<div style="background:var(--bg2);border:1px solid var(--sep2);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:6px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px">
      <strong style="font-size:13px;color:var(--t1);line-height:1.4">${esc(title)}</strong>
      <input type="checkbox" data-pt-key="${ptKey}" onchange="_ptToggleCard('${ptKey}')" style="${chkStyle}">
    </div>
    <div style="display:flex;gap:4px;flex-wrap:wrap">${tags.join('')}</div>
    ${scenario}
    ${statsHtml}
    <div style="font-size:12px;color:var(--t1);line-height:1.6;white-space:pre-wrap;background:var(--bg3);border-radius:6px;padding:8px 10px;max-height:140px;overflow-y:auto">${esc(content)}</div>
    <div style="display:flex;gap:6px;margin-top:4px">
      <button onclick="copyPromptTemplate('${bucket}','${item.id}',this)" style="flex:1;padding:5px 10px;border:none;border-radius:6px;background:var(--bg4);color:var(--t2);font-size:11px;font-weight:600;cursor:pointer;font-family:inherit">复制</button>
      <button onclick="editPromptTemplate('${bucket}','${item.id}')" style="padding:5px 10px;border:none;border-radius:6px;background:var(--bg4);color:var(--t2);font-size:11px;font-weight:600;cursor:pointer;font-family:inherit">编辑</button>
      <button onclick="deletePromptTemplate('${bucket}','${item.id}')" style="padding:5px 10px;border:none;border-radius:6px;background:var(--bg4);color:var(--red);font-size:11px;font-weight:600;cursor:pointer;font-family:inherit">删除</button>
    </div>
  </div>`;
}
function _ptRenderAI(store,product,mtype){
  const list=store.ai.filter(it=>_ptBucketMatch(it,product,mtype));
  const el=document.getElementById('pt-ai-list');
  const cnt=document.getElementById('pt-ai-count');
  if(cnt)cnt.textContent=list.length?`共 ${list.length} 个`:'';
  if(!el)return;
  if(!list.length){el.innerHTML='<div class="empty-state" style="padding:24px;font-size:12px;grid-column:1/-1">点击「🤖 AI 分析」生成模板</div>';return;}
  // 按 product+mtype 组合缓存 stats，避免每张卡重复计算
  const statsCache=new Map();
  el.innerHTML=list.map(it=>{
    if(!statsCache.has(it.id))statsCache.set(it.id,_ptComputeStats(it.product||'',it.mtype||it.kind||'',it.taskIds));
    return _ptCardHtml('ai',it,statsCache.get(it.id));
  }).join('');
}
function _ptRenderManual(store,product,mtype){
  const list=store.manual.filter(it=>_ptBucketMatch(it,product,mtype));
  const el=document.getElementById('pt-manual-list');
  const cnt=document.getElementById('pt-manual-count');
  if(cnt)cnt.textContent=list.length?`共 ${list.length} 个`:'';
  if(!el)return;
  if(!list.length){el.innerHTML='<div class="empty-state" style="padding:24px;font-size:12px;grid-column:1/-1">还没有手动模板</div>';return;}
  el.innerHTML=list.map(it=>_ptCardHtml('manual',it)).join('');
}
function _ptRenderNgram(store,product,mtype){
  const list=store.ngram.filter(it=>_ptBucketMatch(it,product,mtype));
  const el=document.getElementById('pt-ngram-list');
  const cnt=document.getElementById('pt-ngram-count');
  if(cnt)cnt.textContent=list.length?`共 ${list.length} 个`:'';
  if(!el)return;
  if(!list.length){el.innerHTML='<div class="empty-state" style="padding:24px;font-size:12px;width:100%">点击「📊 词频统计」生成片段</div>';return;}
  el.innerHTML=list.map(it=>{
    const phrase=esc(it.phrase);
    return `<button onclick="copyText('${phrase.replace(/'/g,"\\'")}',this)" title="点击复制" style="padding:6px 12px;border:1px solid var(--sep2);border-radius:14px;background:var(--bg2);color:var(--t1);font-size:12px;cursor:pointer;font-family:inherit;display:inline-flex;align-items:center;gap:6px">
      ${phrase}<span style="color:var(--t3);font-size:10px;font-weight:600">×${it.count}</span>
    </button>`;
  }).join('')+`<button onclick="clearPromptNgram()" style="padding:6px 12px;border:1px dashed var(--sep2);border-radius:14px;background:transparent;color:var(--t3);font-size:11px;cursor:pointer;font-family:inherit;margin-left:6px">清空</button>`;
}
function clearPromptNgram(){
  const store=_ptLoad();const {product,mtype}=_ptGetFilters();
  store.ngram=store.ngram.filter(it=>!_ptBucketMatch(it,product,mtype));
  _ptSave(store);renderPromptTemplatesTab();
}
// ── B 派：N-gram（抓 4-12 字短句级片段）─────────
function runPromptNgram(){
  const tasks=_ptGetFilteredTasks();
  if(!tasks.length){showToast('当前筛选下没有可分析的任务','#F05656');return;}
  const NS=[4,5,6,7,8,9,10,11,12];
  const counts={};NS.forEach(n=>counts[n]=new Map());
  tasks.forEach(t=>{
    // 按标点和换行切句，避免跨句拼接
    const chunks=String(t.ai_prompt).split(/[^一-龥a-zA-Z0-9]+/).filter(Boolean);
    for(const c of chunks){
      for(const n of NS){
        if(c.length<n)continue;
        for(let i=0;i<=c.length-n;i++){
          const g=c.slice(i,i+n);
          counts[n].set(g,(counts[n].get(g)||0)+1);
        }
      }
    }
  });
  // 阈值：越长越宽松（长片段只要出现 2 次就有提示价值）
  const minCount={4:3,5:3,6:2,7:2,8:2,9:2,10:2,11:2,12:2};
  let cand=[];
  for(const n of NS){
    counts[n].forEach((c,phrase)=>{if(c>=minCount[n])cand.push({phrase,count:c,n});});
  }
  // 优先长 × 高频：先按"覆盖力（count × n）"排，再按长度，再按频次
  cand.sort((a,b)=>(b.count*b.n)-(a.count*a.n)||b.n-a.n||b.count-a.count);
  // 去子串：如果某短片段被一个频次相近（>= 自身 70%）的更长片段包含，丢掉它
  const kept=[];
  for(const it of cand){
    const dup=kept.find(k=>k.phrase.length>it.phrase.length&&k.phrase.includes(it.phrase)&&k.count>=it.count*0.7);
    if(!dup)kept.push(it);
    if(kept.length>=30)break;
  }
  const {product,mtype}=_ptGetFilters();
  const store=_ptLoad();
  store.ngram=store.ngram.filter(it=>!_ptBucketMatch(it,product,mtype));
  const now=new Date().toISOString();
  kept.forEach((it,i)=>store.ngram.push({id:'ng-'+Date.now()+'-'+i,phrase:it.phrase,count:it.count,product,mtype,created_at:now}));
  _ptSave(store);
  showToast(`抓到 ${kept.length} 个高频片段`,'#22D47A');
  renderPromptTemplatesTab();
}
// 标题 bigram Jaccard 相似度（中文 2-gram）
function _ptTitleSim(a,b){
  const norm=s=>s.toLowerCase().replace(/\s/g,'');
  const na=norm(a),nb=norm(b);
  if(na===nb)return 1;
  const bigrams=s=>{const st=new Set();for(let i=0;i<s.length-1;i++)st.add(s.slice(i,i+2));return st;};
  const sa=bigrams(na),sb=bigrams(nb);
  const inter=[...sa].filter(x=>sb.has(x)).length;
  const union=new Set([...sa,...sb]).size;
  return union?inter/union:0;
}
// 对全部 AI 模板按标题相似度去重合并（阈值 0.6），taskIds 取并集，保留样本数多的一方
function _ptDedupeAI(list){
  const SIM=0.6;
  const kept=[];
  for(const item of list){
    const hit=kept.find(k=>_ptTitleSim(k.title||'',item.title||'')>=SIM);
    if(hit){
      const ids=new Set([...(hit.taskIds||[]),...(item.taskIds||[])]);
      if((item.sample||0)>(hit.sample||0)){
        Object.assign(hit,item);
      }
      hit.taskIds=[...ids];
    }else{
      kept.push({...item,taskIds:[...(item.taskIds||[])]});
    }
  }
  return kept;
}
// ── A 派：DeepSeek AI 总结 ───────────────────────
async function runPromptAITemplates(btn){
  if(!cachedDeepseekKey){showToast('请先在「成效分析」配置 DeepSeek API Key','#F05656');return;}
  const tasks=_ptGetFilteredTasks();
  if(tasks.length<3){showToast('样本太少（<3），换个筛选试试','#F05656');return;}
  const {product,mtype}=_ptGetFilters();
  // 优先 ROI 健康任务，最多取 30 条
  const h=getHealthThresholds();const roiGreen=h.high;
  const healthy=tasks.filter(t=>t.stat_cost>0&&(t.pay_amount/t.stat_cost)>=roiGreen&&(t.pay_amount/t.stat_cost)<=10);
  const pool=healthy.length>=3?healthy:tasks;
  const sample=pool.slice(0,30);
  const prevTxt=btn.textContent;btn.textContent='分析中...';btn.disabled=true;
  try{
    const sysP=`你是千川广告提示词分析师。根据用户提供的多条历史 AI 提示词，提炼可复用的模板。

要求：
1. 找出反复出现的结构模式（开头钩子、痛点描述、产品卖点、转场、结尾 CTA 等）
2. 每个模板包含：title（短标题，<=12字）、scenario（适用场景说明，<=30字）、content（模板正文，保留必要占位符如「[产品名]」「[人群]」）
3. 输出 3-8 个模板，按通用度降序
4. 模板正文应是可直接复用的结构化文本，不要罗列原句
5. 每个模板必须包含 taskIds 字段：填入主要启发了该模板的任务 ID 列表（从输入的 [id:xxx] 标签中取，可多选）
6. 仅返回纯 JSON，无代码块标记

输出格式：
{"templates":[{"title":"","scenario":"","content":"","taskIds":["id1","id2"]}]}`;
    const sampleIdSet=new Set(sample.map(t=>t.id));
    let userP=`筛选范围：产品=${product||'全部'} / 素材类型=${mtype||'全部'}\n样本数：${sample.length}（共筛出 ${tasks.length} 条，已优先 ROI 达标）\n\n以下是历史提示词样本：\n\n`;
    sample.forEach(t=>{userP+=`[id:${t.id}] ${(t.ai_prompt||'').slice(0,500)}\n\n`;});
    const resp=await fetch('https://api.deepseek.com/v1/chat/completions',{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+cachedDeepseekKey},
      body:JSON.stringify({model:'deepseek-v4-flash',messages:[{role:'system',content:sysP},{role:'user',content:userP}],temperature:0.4,max_tokens:3000,response_format:{type:'json_object'}})
    });
    if(!resp.ok)throw new Error('HTTP '+resp.status);
    const data=await resp.json();
    let content=data.choices?.[0]?.message?.content||'';
    content=content.replace(/^```json\n?/,'').replace(/\n?```$/,'').trim();
    const parsed=JSON.parse(content);
    const tpls=Array.isArray(parsed.templates)?parsed.templates:[];
    if(!tpls.length)throw new Error('模型未返回模板');
    const store=_ptLoad();
    // 覆盖同 product+mtype 组合的旧 AI 模板（兼容旧 .kind 字段）
    store.ai=store.ai.filter(it=>!(it.product===product&&(it.mtype||it.kind||'')===mtype));
    const now=new Date().toISOString();
    tpls.forEach((tp,i)=>{
      // 只保留模型回传中确实存在于本次 sample 的 id，过滤幻觉
      const rawIds=Array.isArray(tp.taskIds)?tp.taskIds:[];
      const validIds=rawIds.filter(id=>sampleIdSet.has(id));
      store.ai.push({
        id:'ai-'+Date.now()+'-'+i,
        product,mtype,
        title:String(tp.title||'').slice(0,40),
        scenario:String(tp.scenario||'').slice(0,80),
        content:String(tp.content||'').slice(0,2000),
        sample:sample.length,
        taskIds:validIds.length?validIds:sample.map(t=>t.id), // 模型没给就降级到全 sample
        created_at:now
      });
    });
    store.ai=_ptDedupeAI(store.ai);
    _ptSave(store);
    showToast(`生成 ${tpls.length} 个 AI 模板`,'#22D47A');
    renderPromptTemplatesTab();
  }catch(e){
    console.error('prompt AI templates error',e);
    showToast('AI 分析失败：'+(e.message||'未知错误'),'#F05656');
  }finally{btn.disabled=false;btn.textContent=prevTxt;}
}
// ── 手动模板增删改 ──────────────────────────────
function openManualTemplateModal(id,bucket='manual'){
  renderPromptTemplatesTab(); // 刷新产品下拉
  const ov=document.getElementById('pt-modal-overlay');
  document.getElementById('pt-modal-err').textContent='';
  document.getElementById('pt-modal-id').value=id||'';
  document.getElementById('pt-modal-bucket').value=bucket;
  if(id){
    const store=_ptLoad();
    const it=(bucket==='ai'?store.ai:store.manual).find(x=>x.id===id);
    if(!it){showToast('模板不存在','#F05656');return;}
    document.getElementById('pt-modal-title').textContent='编辑模板';
    document.getElementById('pt-modal-name').value=it.title||it.name||'';
    document.getElementById('pt-modal-scenario').value=it.scenario||'';
    document.getElementById('pt-modal-product').value=it.product||'';
    document.getElementById('pt-modal-mtype').value=it.mtype||it.kind||'';
    document.getElementById('pt-modal-content').value=it.content||'';
  }else{
    const {product,mtype}=_ptGetFilters();
    document.getElementById('pt-modal-title').textContent='新增模板';
    document.getElementById('pt-modal-name').value='';
    document.getElementById('pt-modal-scenario').value='';
    document.getElementById('pt-modal-product').value=product;
    document.getElementById('pt-modal-mtype').value=mtype;
    document.getElementById('pt-modal-content').value='';
  }
  ov.style.display='flex';
}
function closeManualTemplateModal(){
  const ov=document.getElementById('pt-modal-overlay');if(ov)ov.style.display='none';
}
function saveManualTemplate(){
  const id=document.getElementById('pt-modal-id').value;
  const bucket=document.getElementById('pt-modal-bucket').value||'manual';
  const name=document.getElementById('pt-modal-name').value.trim();
  const scenario=document.getElementById('pt-modal-scenario').value.trim();
  const product=document.getElementById('pt-modal-product').value;
  const mtype=document.getElementById('pt-modal-mtype').value;
  const content=document.getElementById('pt-modal-content').value.trim();
  const err=document.getElementById('pt-modal-err');
  if(!name){err.textContent='请填模板名称';return;}
  if(content.length<5){err.textContent='模板内容至少 5 字';return;}
  const store=_ptLoad();
  const now=new Date().toISOString();
  if(id){
    const list=bucket==='ai'?store.ai:store.manual;
    const it=list.find(x=>x.id===id);
    if(it){
      if(bucket==='ai'){it.title=name;it.scenario=scenario;}else{it.name=name;}
      it.product=product;it.mtype=mtype;delete it.kind;it.content=content;it.updated_at=now;
    }
  }else{
    store.manual.unshift({id:'mn-'+Date.now(),name,scenario,product,mtype,content,created_at:now});
  }
  _ptSave(store);
  closeManualTemplateModal();
  renderPromptTemplatesTab();
  showToast('已保存','#22D47A');
}
function editPromptTemplate(bucket,id){
  openManualTemplateModal(id,bucket);
}
function deletePromptTemplate(bucket,id){
  if(!confirm('确定删除该模板？'))return;
  const store=_ptLoad();
  if(bucket==='ai')store.ai=store.ai.filter(it=>it.id!==id);
  else if(bucket==='manual')store.manual=store.manual.filter(it=>it.id!==id);
  else if(bucket==='ngram')store.ngram=store.ngram.filter(it=>it.id!==id);
  _ptSave(store);renderPromptTemplatesTab();
}
function copyPromptTemplate(bucket,id,btn){
  const store=_ptLoad();
  const arr=store[bucket]||[];
  const it=arr.find(x=>x.id===id);
  if(!it)return;
  copyText(it.content||it.phrase||'',btn);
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