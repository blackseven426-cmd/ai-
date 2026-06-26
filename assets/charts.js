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
