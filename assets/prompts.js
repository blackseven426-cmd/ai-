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
