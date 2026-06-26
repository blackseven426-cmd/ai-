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
