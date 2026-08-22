
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const todayKey=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const defaults={goal:2000,glass:350,interval:120,start:"08:00",end:"22:00",day:todayKey(),entries:[]};
let state={...defaults,...JSON.parse(localStorage.getItem("agua-state")||"{}")};
function save(){localStorage.setItem("agua-state",JSON.stringify(state))}
function roll(){if(state.day!==todayKey()){state.day=todayKey();state.entries=[];save()}}
function total(){return state.entries.reduce((s,e)=>s+e.ml,0)}
function liters(ml){return ml>=1000?`${(ml/1000).toLocaleString("pt-BR",{maximumFractionDigits:2})} L`:`${ml} ml`}
function intervalText(m){if(m===60)return"1 hora";if(m===90)return"1h30";if(m%60===0)return`${m/60} horas`;return`${m} min`}
function toast(t){const e=$("#toast");e.textContent=t;e.classList.add("show");clearTimeout(window.tt);window.tt=setTimeout(()=>e.classList.remove("show"),1500)}
function render(){
  roll(); const t=total(), pct=Math.min(100,Math.round(t/state.goal*100)), C=2*Math.PI*50;
  $("#totalMl").textContent=t.toLocaleString("pt-BR"); $("#goalMl").textContent=state.goal.toLocaleString("pt-BR");
  $("#percent").textContent=`${pct}%`; $("#glassMl").textContent=state.glass;
  $("#intervalLabel").textContent=intervalText(state.interval); $("#startLabel").textContent=state.start; $("#endLabel").textContent=state.end;
  $("#remainingText").textContent=t>=state.goal?"Meta concluída ✓":`Faltam ${liters(state.goal-t)}`;
  $("#ringProgress").style.strokeDasharray=C; $("#ringProgress").style.strokeDashoffset=C*(1-pct/100);
  const h=$("#history");
  if(!state.entries.length)h.innerHTML='<div class="empty">Nenhum registro ainda.</div>';
  else{h.innerHTML=[...state.entries].reverse().map(e=>`<div class="history-row"><div class="history-main"><div class="history-dot">💧</div><div><div class="history-amount">${liters(e.ml)}</div><div class="history-time">${new Date(e.ts).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}</div></div></div><button class="delete-row" data-id="${e.id}">✕</button></div>`).join("");$$(".delete-row").forEach(b=>b.onclick=()=>{state.entries=state.entries.filter(e=>String(e.id)!==b.dataset.id);save();render()})}
}
function add(ml){ml=Number(ml);if(ml>0){state.entries.push({id:Date.now()+Math.random(),ml:Math.round(ml),ts:new Date().toISOString()});save();render();toast(`+ ${liters(ml)}`)}}
$$(".quick[data-ml]").forEach(b=>b.onclick=()=>add(b.dataset.ml)); $("#glassBtn").onclick=()=>add(state.glass);
$("#customBtn").onclick=()=>$("#customDialog").showModal(); $("#addCustomBtn").onclick=e=>{e.preventDefault();add($("#customMl").value);$("#customDialog").close()};
$("#settingsBtn").onclick=()=>{$("#goalInput").value=state.goal;$("#glassInput").value=state.glass;$("#settingsDialog").showModal()};
$("#saveSettingsBtn").onclick=e=>{e.preventDefault();state.goal=Number($("#goalInput").value)||2000;state.glass=Number($("#glassInput").value)||350;save();render();$("#settingsDialog").close();toast("Salvo")};
$("#reminderSettingsBtn").onclick=()=>{$("#intervalInput").value=state.interval;$("#startInput").value=state.start;$("#endInput").value=state.end;$("#reminderDialog").showModal()};
$("#saveReminderBtn").onclick=e=>{e.preventDefault();state.interval=Number($("#intervalInput").value);state.start=$("#startInput").value||"08:00";state.end=$("#endInput").value||"22:00";save();render();$("#reminderDialog").close();toast("Horários salvos")};
$("#clearBtn").onclick=()=>{if(state.entries.length&&confirm("Limpar os registros de hoje?")){state.entries=[];save();render()}};

async function registerSW(){
  if(!("serviceWorker" in navigator))return null;
  return navigator.serviceWorker.register("./service-worker.js");
}
$("#notifyBtn").onclick=async()=>{
  if(!("Notification" in window)){toast("Notificações não suportadas aqui");return}
  try{
    await registerSW();
    const p=await Notification.requestPermission();
    $("#notifyStatus").textContent=p==="granted"?"Notificações autorizadas. Falta apenas conectar o envio periódico em segundo plano.":"Permissão de notificação não concedida.";
    toast(p==="granted"?"Notificações ativadas":"Permissão não concedida");
  }catch{toast("Não foi possível ativar")}
};
$("#testBtn").onclick=async()=>{
  if(Notification.permission!=="granted"){toast("Ative as notificações primeiro");return}
  const reg=await navigator.serviceWorker.ready;
  reg.showNotification("💧 Hora de beber água",{body:"Que tal tomar um copo agora?",icon:"./icon.svg",badge:"./icon.svg",tag:"agua-teste"});
};
registerSW(); render();
