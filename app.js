
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];

const todayKey=(d=new Date())=>{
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
  pastDays:{},
  deviceId:"",
  deviceToken:""
};

let storedState;
try {
  storedState=JSON.parse(localStorage.getItem("agua-state") || "{}");
} catch {
  storedState={};
}
const state={...defaults,...storedState};
if(!state.deviceId) state.deviceId=crypto.randomUUID ? crypto.randomUUID() : randomHex(16);
if(!state.deviceToken) state.deviceToken=randomHex(32);
save();

const externalId=()=>`agua-${state.deviceId}`;
const timezone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";

function save(){localStorage.setItem("agua-state",JSON.stringify(state))}
function roll(){
  const today=todayKey();
  if(state.day===today) return false;
  if(state.entries.length) {
    state.pastDays[state.day]={entries:state.entries, goal:state.goal};
  }
  state.day=today;
  state.entries=state.pastDays[today]?.entries ?? [];
  delete state.pastDays[today];
  save();
  return true;
}
function total(){return state.entries.reduce((s,e)=>s+e.ml,0)}
function liters(ml){return ml>=1000?`${(ml/1000).toLocaleString("pt-BR",{maximumFractionDigits:2})} L`:`${ml} ml`}
function intervalText(m){if(m<60)return`${m} min`;if(m===60)return"1 hora";if(m===90)return"1h30";if(m%60===0)return`${m/60} horas`;return`${m} min`}
function timeToMin(t){const [h,m]=t.split(":").map(Number);return h*60+m}
function minToTime(m){m=((m%1440)+1440)%1440;return `${String(Math.floor(m/60)).padStart(2,"0")}:${String(m%60).padStart(2,"0")}`}
function toast(message){
  const el=$("#toast");
  el.textContent=message;
  if(el.showPopover && !el.matches(":popover-open")) el.showPopover();
  el.classList.add("show");
  clearTimeout(window.tt);
  window.tt=setTimeout(()=>{
    el.classList.remove("show");
    el.hidePopover?.();
  },1700);
}

function nextReminderLabel(now=new Date()){
  if(!state.remindersEnabled) return "Desativado";
  const nowMinutes=now.getHours()*60+now.getMinutes();
  const start=timeToMin(state.start);
  const end=timeToMin(state.end);
  const step=Number(state.interval);
  if(!Number.isFinite(step) || step<1) return "Horário indisponível";
  const windowEnd=end<start ? end+1440 : end;
  for(const offset of [-1440,0,1440]){
    const first=start+offset;
    const slot=first+Math.max(0,Math.ceil((nowMinutes-first)/step))*step;
    if(slot<=windowEnd+offset){
      const time=minToTime(slot);
      return slot>=1440 ? `${time} · amanhã` : time;
    }
  }
  return "Horário indisponível";
}

const clockFormat=new Intl.DateTimeFormat("pt-BR",{hour:"2-digit",minute:"2-digit"});
const dateFormat=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short"});
const weekdayFormat=new Intl.DateTimeFormat("pt-BR",{weekday:"short"});
const monthFormat=new Intl.DateTimeFormat("pt-BR",{month:"long",year:"numeric"});
let visibleMonth=new Date();

function dayAt(offset){
  const day=new Date();
  day.setHours(12,0,0,0);
  day.setDate(day.getDate()+offset);
  return day;
}

function dailyRecord(date){
  const key=todayKey(date);
  const record=key===state.day ? state : state.pastDays[key];
  if(!record?.entries.length) return null;
  return {...record, ml:record.entries.reduce((sum,entry)=>sum+entry.ml,0)};
}

function recentDays(length){
  return Array.from({length},(_,index)=>dayAt(index-length+1));
}

function renderCalendar(){
  const year=visibleMonth.getFullYear();
  const month=visibleMonth.getMonth();
  const first=new Date(year,month,1);
  const calendar=$("#calendar");
  $("#calendarMonth").textContent=monthFormat.format(first);
  const latest=new Date();
  $("#nextMonth").disabled=year===latest.getFullYear() && month===latest.getMonth();
  calendar.replaceChildren();
  for(const label of ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"]){
    const heading=document.createElement("span");
    heading.className="calendar-weekday";
    heading.textContent=label;
    calendar.append(heading);
  }
  for(let i=0;i<first.getDay();i++) calendar.append(document.createElement("span"));
  const numberOfDays=new Date(year,month+1,0).getDate();
  for(let number=1;number<=numberOfDays;number++){
    const date=new Date(year,month,number);
    const record=dailyRecord(date);
    const reached=record && record.ml>=record.goal;
    const cell=document.createElement("span");
    cell.className=reached ? "calendar-day reached" : "calendar-day";
    cell.textContent=reached ? `${number} ✓` : number;
    cell.title=record ? `${number}: ${liters(record.ml)} de ${liters(record.goal)}` : `${number}: sem registro`;
    if(todayKey(date)===state.day) cell.setAttribute("aria-current","date");
    calendar.append(cell);
  }
}

function renderTrends(){
  const days=recentDays(30);
  const records=days.map(dailyRecord);
  for(const size of [7,30]){
    const included=records.slice(-size).filter(Boolean);
    const ml=included.reduce((sum,day)=>sum+day.ml,0);
    $(`#average${size}`).textContent=included.length ? liters(Math.round(ml/included.length)) : "—";
  }
  let offset=total()>=state.goal ? 0 : -1;
  let streak=0;
  for(let record=dailyRecord(dayAt(offset));record && record.ml>=record.goal;record=dailyRecord(dayAt(--offset))){
    streak++;
  }
  $("#streak").textContent=streak ? `${streak} ${streak===1 ? "dia seguido" : "dias seguidos"} batendo sua meta` : "";
  const chart=$("#weekChart");
  chart.replaceChildren();
  const week=records.slice(-7);
  const highest=Math.max(1,...week.map(record=>record?.ml ?? 0));
  days.slice(-7).forEach((date,index)=>{
    const record=week[index];
    const day=document.createElement("li");
    const track=document.createElement("span");
    const bar=document.createElement("span");
    const label=document.createElement("span");
    track.className="chart-track";
    bar.className="chart-fill";
    bar.style.height=`${record ? Math.max(4,record.ml/highest*100) : 0}%`;
    track.setAttribute("aria-hidden","true");
    label.textContent=weekdayFormat.format(date).replace(".","");
    day.title=`${date.toLocaleDateString("pt-BR")}: ${record ? liters(record.ml) : "sem registro"}`;
    const value=document.createElement("span");
    value.className="chart-value";
    value.textContent=record ? liters(record.ml) : "—";
    track.append(bar);
    day.append(track,label,value);
    chart.append(day);
  });
  const included=records.filter(Boolean);
  const periods=["madrugada (00h–06h)","manhã (06h–12h)","tarde (12h–18h)","noite (18h–00h)"];
  const volumes=[0,0,0,0];
  for(const entry of included.flatMap(record=>record.entries)){
    volumes[Math.floor(new Date(entry.ts).getHours()/6)]+=entry.ml;
  }
  const highestVolume=Math.max(...volumes);
  const lowestVolume=Math.min(...volumes);
  $("#patterns").textContent=included.length>=3 && highestVolume!==lowestVolume
    ? `Últimos 30 dias: maior consumo em ${periods.filter((_,i)=>volumes[i]===highestVolume).join(" / ")}. Menor consumo em ${periods.filter((_,i)=>volumes[i]===lowestVolume).join(" / ")}.`
    : "Os padrões de horário aparecem após alguns dias com registros.";
  renderCalendar();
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
  $("#progressCard").classList.toggle("goal-reached",t>=state.goal);
  const latest=state.entries.at(-1);
  $("#lastEntry").textContent=latest ? `Último: ${liters(latest.ml)} às ${clockFormat.format(new Date(latest.ts))}` : "Nenhum registro hoje";

  const h=$("#history");
  if(!state.entries.length) h.innerHTML='<div class="empty">Nenhum registro ainda.</div>';
  else{
    h.innerHTML=[...state.entries].reverse().map(e=>`<div class="history-row"><div class="history-main"><div class="history-dot">💧</div><div><div class="history-amount">${liters(e.ml)}</div><div class="history-time">${new Date(e.ts).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}</div></div></div><button class="delete-row" data-id="${e.id}">✕</button></div>`).join("");
    $$(".delete-row").forEach(b=>b.onclick=()=>{
      roll();
      state.entries=state.entries.filter(e=>String(e.id)!==b.dataset.id);
      save();render();
    });
  }
  renderTrends();
}

function add(ml){
  ml=Number(ml);
  if(Number.isFinite(ml) && ml>=1){
    roll();
    const wasReached=total()>=state.goal;
    state.entries.push({id:Date.now()+Math.random(),ml:Math.round(ml),ts:new Date().toISOString()});
    save();render();toast(`+ ${liters(ml)}`);
    const card=$("#progressCard");
    if(!wasReached && total()>=state.goal){
      card.classList.remove("celebrate");
      requestAnimationFrame(()=>card.classList.add("celebrate"));
    }
  }
}

function normalizedBackendUrl(){
  return (state.backendUrl||"").trim().replace(/\/+$/,"");
}

function agenda(){
  return {
    enabled:!!state.remindersEnabled,
    start:state.start,
    end:state.end,
    interval:Number(state.interval),
    timezone:timezone()
  };
}

const agendaKey=(base,config)=>JSON.stringify([base,config]);
let syncInProgress;
let syncError="";

function updateServerStatus(){
  const el=$("#serverStatus");
  const base=normalizedBackendUrl();
  const synced=base && state.syncedAgenda?.key===agendaKey(base,agenda());
  const lastSync=$("#lastSync");
  const sameServer=state.syncedAgenda?.base===base;
  lastSync.hidden=!sameServer;
  lastSync.textContent=sameServer ? `Última sincronização em ${dateFormat.format(new Date(state.syncedAgenda.at))}` : "";
  el.classList.toggle("status-ok",!!synced && navigator.onLine && !syncInProgress);
  el.classList.toggle("status-error",!!syncError && navigator.onLine);
  if(!base) el.textContent="Informe o endereço do Worker em Configurações.";
  else if(!navigator.onLine) el.textContent=synced ? "Sem internet. Agenda já salva no servidor." : "Sem internet. Agenda aguardando sincronização.";
  else if(syncInProgress) el.textContent="Sincronizando agenda…";
  else if(synced) el.textContent="Agenda sincronizada ✓";
  else if(syncError) el.textContent=`Falha ao sincronizar. ${syncError}`;
  else el.textContent="Agenda aguardando sincronização.";
}

async function api(path, body, base=normalizedBackendUrl()){
  if(!base) throw new Error("Servidor não configurado");
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),12000);
  try{
    const r=await fetch(base+path,{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      signal:controller.signal,
      body:JSON.stringify({token:state.deviceToken,externalId:externalId(),...body})
    });
    const data=await r.json().catch(()=>null);
    if(!r.ok || data?.error) throw new Error(data?.error||`Erro do servidor (${r.status}).`);
    return data;
  }finally{
    clearTimeout(timeout);
  }
}

async function drainAgenda(){
  while(navigator.onLine){
    const base=normalizedBackendUrl();
    if(!base) return false;
    const config=agenda();
    const key=agendaKey(base,config);
    if(state.syncedAgenda?.key===key) return true;
    try{
      await api("/config",config,base);
      state.syncedAgenda={base,key,at:Date.now()};
      save();
    }catch(error){
      if(key!==agendaKey(normalizedBackendUrl(),agenda())) continue;
      syncError=error.name==="AbortError" ? "O servidor demorou a responder." : error.message;
      return false;
    }
  }
  return false;
}

async function syncBackendConfig(showToast=false){
  if(!syncInProgress){
    syncError="";
    syncInProgress=drainAgenda().finally(()=>{
      syncInProgress=null;
      updateServerStatus();
    });
    updateServerStatus();
  }
  const synced=await syncInProgress;
  if(showToast) toast(synced ? "Agenda sincronizada" : "Agenda pendente");
  return synced;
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
    $("#notifyBtn").disabled=!!(permission && optedIn);
    if(permission && optedIn){
      $("#notifyStatus").textContent="Notificações ativas neste aparelho ✓";
      $("#notifyBtn").textContent="Notificações ativadas";
      return;
    }
    $("#notifyBtn").textContent="Ativar notificações";
    if(window.Notification?.permission==="denied"){
      $("#notifyStatus").textContent="Notificações bloqueadas. Confira as permissões do aparelho ou navegador.";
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
  OneSignal.Notifications.addEventListener?.("permissionChange",()=>setPushStatus(OneSignal));
  window.addEventListener("focus",()=>setPushStatus(OneSignal));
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
      if(OneSignal.Notifications.permission && OneSignal.User.PushSubscription.optedIn){
        await syncBackendConfig(false);
        toast("Notificações ativadas");
      }
    }catch(e){
      $("#notifyStatus").textContent="Não foi possível ativar. Confira Ajustes → Notificações → Água.";
      toast("Não foi possível ativar");
    }
  });
};

$("#serverTestBtn").onclick=async()=>{
  const button=$("#serverTestBtn");
  const status=$("#serverTestStatus");
  const draft=$("#backendUrlInput").value.trim().replace(/\/+$/,"");
  if(draft!==normalizedBackendUrl()){
    status.textContent="Salve o endereço do Worker antes de testar.";
    return;
  }
  button.disabled=true;
  status.textContent="Solicitando notificação de teste…";
  try{
    if(!await syncBackendConfig(false)) throw new Error("Sincronize a agenda e tente novamente.");
    await api("/test",{});
    status.textContent="Teste aceito pelo servidor. Confira se o push chegou ao aparelho.";
  }catch(e){
    status.textContent=`Teste falhou. ${e.message}`;
  }finally{
    button.disabled=false;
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
  $("#serverTestStatus").textContent="";
  $("#settingsDialog").showModal();
};

$("#saveSettingsBtn").onclick=async e=>{
  e.preventDefault();
  roll();
  state.goal=Number($("#goalInput").value)||2000;
  state.glass=Number($("#glassInput").value)||350;
  state.backendUrl=($("#backendUrlInput").value||"").trim().replace(/\/+$/,"");
  save();render();
  $("#settingsDialog").close();
  if(state.backendUrl) await syncBackendConfig(true);
  else{
    syncError="";
    updateServerStatus();
    toast("Salvo");
  }
};

$$(".quick[data-ml]").forEach(b=>b.onclick=()=>add(b.dataset.ml));
$("#glassBtn").onclick=()=>add(state.glass);
$("#customBtn").onclick=()=>$("#customDialog").showModal();
$("#addCustomBtn").onclick=e=>{e.preventDefault();add($("#customMl").value);$("#customDialog").close()};
$("#clearBtn").onclick=()=>{
  if(roll()) render();
  if(state.entries.length&&confirm("Limpar os registros de hoje?")){
    state.entries=[];save();render();
  }
};

$("#previousMonth").onclick=()=>changeMonth(-1);
$("#nextMonth").onclick=()=>changeMonth(1);

function changeMonth(direction){
  visibleMonth=new Date(visibleMonth.getFullYear(),visibleMonth.getMonth()+direction,1);
  renderCalendar();
}

function refreshDay(){
  if(roll()) render();
  else $("#nextReminder").textContent=nextReminderLabel();
}

window.addEventListener("online",()=>{ void syncBackendConfig(); });
window.addEventListener("offline",updateServerStatus);
document.addEventListener("visibilitychange",()=>{
  if(document.hidden) return;
  refreshDay();
  void syncBackendConfig();
});

render();
updateServerStatus();
if(normalizedBackendUrl()) void syncBackendConfig();
setInterval(refreshDay,30000);

// Cache the app before push permission is granted, using the same worker as OneSignal.
if("serviceWorker" in navigator){
  const scope=new URL("./",location.href).href;
  navigator.serviceWorker.getRegistration(scope).then(registration=>{
    if(registration?.scope===scope) return;
    return navigator.serviceWorker.register("./service-worker.js",{scope});
  }).catch(error=>{
    console.warn("Não foi possível preparar o Água para uso offline.",error);
  });
}
