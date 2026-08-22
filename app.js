
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];

const todayKey=()=>{
  const d=new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};

function randomHex(bytes=24){
  const a=new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map(b=>b.toString(16).padStart(2,"0")).join("");
}

const defaults={
  goal:2000,
  glass:350,
  interval:120,
  start:"08:00",
  end:"22:00",
  remindersEnabled:false,
  backendUrl:"",
  day:todayKey(),
  entries:[],
  deviceId:"",
  deviceToken:""
};

let state={...defaults,...JSON.parse(localStorage.getItem("agua-state")||"{}")};
if(!state.deviceId) state.deviceId=crypto.randomUUID ? crypto.randomUUID() : randomHex(16);
if(!state.deviceToken) state.deviceToken=randomHex(32);
save();

const externalId=()=>`agua-${state.deviceId}`;
const timezone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";

function save(){localStorage.setItem("agua-state",JSON.stringify(state))}
function roll(){if(state.day!==todayKey()){state.day=todayKey();state.entries=[];save()}}
function total(){return state.entries.reduce((s,e)=>s+e.ml,0)}
function liters(ml){return ml>=1000?`${(ml/1000).toLocaleString("pt-BR",{maximumFractionDigits:2})} L`:`${ml} ml`}
function intervalText(m){if(m<60)return`${m} min`;if(m===60)return"1 hora";if(m===90)return"1h30";if(m%60===0)return`${m/60} horas`;return`${m} min`}
function timeToMin(t){const [h,m]=t.split(":").map(Number);return h*60+m}
function minToTime(m){m=((m%1440)+1440)%1440;return `${String(Math.floor(m/60)).padStart(2,"0")}:${String(m%60).padStart(2,"0")}`}
function toast(t){const e=$("#toast");e.textContent=t;e.classList.add("show");clearTimeout(window.tt);window.tt=setTimeout(()=>e.classList.remove("show"),1700)}

function nextReminderLabel(){
  if(!state.remindersEnabled) return "Desativado";
  const now=new Date();
  const nowMin=now.getHours()*60+now.getMinutes();
  const start=timeToMin(state.start), end=timeToMin(state.end), step=Number(state.interval);
  const maxSteps=Math.ceil(1440/Math.max(1,step))+2;

  // Procura o próximo slot de hoje/noite, ancorado no horário inicial.
  for(let i=0;i<maxSteps;i++){
    const raw=start+i*step;
    const candidate=raw%1440;
    const dayOffset=Math.floor(raw/1440);
    let allowed;
    if(start<=end) allowed=(candidate>=start && candidate<=end && dayOffset===0);
    else allowed=(candidate>=start || candidate<=end) && dayOffset<=1;
    if(!allowed) continue;

    let delta=candidate-nowMin;
    if(dayOffset>0) delta+=1440;
    if(delta>=0){
      if(delta===0) return `agora (${minToTime(candidate)})`;
      if(delta<60) return `${minToTime(candidate)} • em ${delta} min`;
      const h=Math.floor(delta/60), m=delta%60;
      return `${minToTime(candidate)} • em ${h}h${m?String(m).padStart(2,"0"):""}`;
    }
  }
  return `${state.start} • amanhã`;
}

function render(){
  roll();
  const t=total(), pct=Math.min(100,Math.round(t/state.goal*100)), C=2*Math.PI*50;
  $("#totalMl").textContent=t.toLocaleString("pt-BR");
  $("#goalMl").textContent=state.goal.toLocaleString("pt-BR");
  $("#percent").textContent=`${pct}%`;
  $("#glassMl").textContent=state.glass;
  $("#intervalLabel").textContent=intervalText(state.interval);
  $("#startLabel").textContent=state.start;
  $("#endLabel").textContent=state.end;
  $("#remindersToggle").checked=!!state.remindersEnabled;
  $("#nextReminder").textContent=nextReminderLabel();
  $("#remainingText").textContent=t>=state.goal?"Meta concluída ✓":`Faltam ${liters(state.goal-t)}`;
  $("#ringProgress").style.strokeDasharray=C;
  $("#ringProgress").style.strokeDashoffset=C*(1-pct/100);

  const h=$("#history");
  if(!state.entries.length) h.innerHTML='<div class="empty">Nenhum registro ainda.</div>';
  else{
    h.innerHTML=[...state.entries].reverse().map(e=>`<div class="history-row"><div class="history-main"><div class="history-dot">💧</div><div><div class="history-amount">${liters(e.ml)}</div><div class="history-time">${new Date(e.ts).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}</div></div></div><button class="delete-row" data-id="${e.id}">✕</button></div>`).join("");
    $$(".delete-row").forEach(b=>b.onclick=()=>{
      state.entries=state.entries.filter(e=>String(e.id)!==b.dataset.id);
      save();render();
    });
  }
  updateServerStatus();
}

function add(ml){
  ml=Number(ml);
  if(ml>0){
    state.entries.push({id:Date.now()+Math.random(),ml:Math.round(ml),ts:new Date().toISOString()});
    save();render();toast(`+ ${liters(ml)}`);
  }
}

function normalizedBackendUrl(){
  return (state.backendUrl||"").trim().replace(/\/+$/,"");
}

function updateServerStatus(message, kind){
  const el=$("#serverStatus");
  if(message){
    el.textContent=message;
    el.classList.remove("status-ok","status-error");
    if(kind) el.classList.add(kind);
    return;
  }
  if(!normalizedBackendUrl()){
    el.textContent="Servidor de lembretes ainda não conectado.";
    el.classList.remove("status-ok"); el.classList.add("status-error");
  }else{
    el.textContent="Servidor conectado. Alterações de horário são enviadas automaticamente.";
    el.classList.remove("status-error"); el.classList.add("status-ok");
  }
}

async function api(path, body){
  const base=normalizedBackendUrl();
  if(!base) throw new Error("Servidor não configurado");
  const r=await fetch(base+path,{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({
      token:state.deviceToken,
      externalId:externalId(),
      ...body
    })
  });
  const data=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(data.error||`Erro ${r.status}`);
  return data;
}

async function syncBackendConfig(showToast=false){
  if(!normalizedBackendUrl()){
    updateServerStatus("Configure o endereço do Worker na engrenagem.", "status-error");
    if(showToast) toast("Configure o servidor");
    return false;
  }
  try{
    updateServerStatus("Salvando configuração…");
    await api("/config",{
      enabled:!!state.remindersEnabled,
      start:state.start,
      end:state.end,
      interval:Number(state.interval),
      timezone:timezone()
    });
    updateServerStatus("✓ Agenda sincronizada com o servidor.", "status-ok");
    if(showToast) toast("Agenda sincronizada");
    return true;
  }catch(e){
    updateServerStatus(`Falha ao sincronizar: ${e.message}`, "status-error");
    if(showToast) toast("Falha ao sincronizar");
    return false;
  }
}

function withOneSignal(fn){
  window.OneSignalDeferred=window.OneSignalDeferred||[];
  window.OneSignalDeferred.push(fn);
}

async function identifyOneSignal(OneSignal){
  try{
    await OneSignal.login(externalId());
  }catch(e){}
}

function setPushStatus(OneSignal){
  try{
    const supported=OneSignal.Notifications.isPushSupported();
    if(!supported){
      $("#notifyStatus").textContent="Este aparelho não oferece Web Push.";
      return;
    }
    const permission=OneSignal.Notifications.permission;
    const optedIn=OneSignal.User.PushSubscription.optedIn;
    if(permission && optedIn){
      $("#notifyStatus").textContent="✓ Notificações ativas neste iPhone.";
      $("#notifyBtn").textContent="Notificações ativadas";
    }else if(permission){
      $("#notifyStatus").textContent="Permissão concedida. Toque em ativar para concluir.";
    }else{
      $("#notifyStatus").textContent="Toque em “Ativar notificações” para permitir os lembretes.";
    }
  }catch(e){
    $("#notifyStatus").textContent="Carregando serviço de notificações…";
  }
}

withOneSignal(async function(OneSignal){
  await identifyOneSignal(OneSignal);
  setPushStatus(OneSignal);
  try{
    OneSignal.User.PushSubscription.addEventListener("change",async function(){
      await identifyOneSignal(OneSignal);
      setPushStatus(OneSignal);
    });
  }catch(e){}
});

$("#notifyBtn").onclick=()=>{
  withOneSignal(async function(OneSignal){
    try{
      await identifyOneSignal(OneSignal);
      if(!OneSignal.Notifications.isPushSupported()){
        toast("Web Push não suportado");
        return;
      }
      if(!OneSignal.Notifications.permission){
        await OneSignal.Notifications.requestPermission();
      }
      await OneSignal.User.PushSubscription.optIn();
      await identifyOneSignal(OneSignal);
      setPushStatus(OneSignal);
      await syncBackendConfig(false);
      toast("Notificações ativadas");
    }catch(e){
      $("#notifyStatus").textContent="Não foi possível ativar. Confira Ajustes → Notificações → Água.";
      toast("Não foi possível ativar");
    }
  });
};

$("#serverTestBtn").onclick=async()=>{
  try{
    await syncBackendConfig(false);
    const data=await api("/test",{});
    toast("Push enviado");
    updateServerStatus("✓ Teste enviado pelo servidor.", "status-ok");
  }catch(e){
    updateServerStatus(`Teste falhou: ${e.message}`, "status-error");
    toast("Teste falhou");
  }
};

$("#remindersToggle").onchange=async e=>{
  state.remindersEnabled=e.target.checked;
  save();render();
  await syncBackendConfig(true);
};

$("#reminderSettingsBtn").onclick=()=>{
  $("#intervalInput").value=state.interval;
  $("#startInput").value=state.start;
  $("#endInput").value=state.end;
  $("#reminderDialog").showModal();
};

$("#saveReminderBtn").onclick=async e=>{
  e.preventDefault();
  state.interval=Number($("#intervalInput").value);
  state.start=$("#startInput").value||"08:00";
  state.end=$("#endInput").value||"22:00";
  save();render();
  $("#reminderDialog").close();
  await syncBackendConfig(true);
};

$("#settingsBtn").onclick=()=>{
  $("#goalInput").value=state.goal;
  $("#glassInput").value=state.glass;
  $("#backendUrlInput").value=state.backendUrl||"";
  $("#settingsDialog").showModal();
};

$("#saveSettingsBtn").onclick=async e=>{
  e.preventDefault();
  state.goal=Number($("#goalInput").value)||2000;
  state.glass=Number($("#glassInput").value)||350;
  state.backendUrl=($("#backendUrlInput").value||"").trim().replace(/\/+$/,"");
  save();render();
  $("#settingsDialog").close();
  if(state.backendUrl) await syncBackendConfig(true);
  else toast("Salvo");
};

$$(".quick[data-ml]").forEach(b=>b.onclick=()=>add(b.dataset.ml));
$("#glassBtn").onclick=()=>add(state.glass);
$("#customBtn").onclick=()=>$("#customDialog").showModal();
$("#addCustomBtn").onclick=e=>{e.preventDefault();add($("#customMl").value);$("#customDialog").close()};
$("#clearBtn").onclick=()=>{
  if(state.entries.length&&confirm("Limpar os registros de hoje?")){
    state.entries=[];save();render();
  }
};

render();
setInterval(()=>$("#nextReminder").textContent=nextReminderLabel(),30000);
