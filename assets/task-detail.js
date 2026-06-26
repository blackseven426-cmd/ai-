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
