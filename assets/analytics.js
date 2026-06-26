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
