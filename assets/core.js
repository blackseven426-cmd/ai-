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
