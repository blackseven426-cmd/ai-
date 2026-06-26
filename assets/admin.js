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
