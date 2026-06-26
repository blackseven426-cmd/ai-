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
