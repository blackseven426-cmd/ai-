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
  const res=await fetch('https://ygj-api-cp.sucaicloud.com/api/video-material-relation/query-video-material-relation-report',{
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
