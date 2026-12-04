// Controle da equipe — Altamed Odontologia
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot, getDoc, writeBatch }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyB0bEvmLv38AnRjLG0EHPFjq-k174q5kcA",
  authDomain: "altamed-odontologia-f5fd9.firebaseapp.com",
  projectId: "altamed-odontologia-f5fd9",
  storageBucket: "altamed-odontologia-f5fd9.firebasestorage.app",
  messagingSenderId: "243492204897",
  appId: "1:243492204897:web:1fb8a76586f310e7e6d520"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const MESES = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const MESC  = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
const hoje = new Date();

const estado = {
  ano: hoje.getFullYear(), mes: hoje.getMonth() + 1,
  profs: [], agenda: {}, listas: [], acesso: [],
  email: null, nome: null, admin: false,
  precos: [], precosCarregado: false,
  leads: [], leadsCarregado: false
};

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "");
const slug = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase()
  .replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "");
const diasNoMes = (a, m) => new Date(a, m, 0).getDate();
const ehFds = (a, m, d) => [0, 6].includes(new Date(a, m - 1, d).getDay());
const nivel = p => p < 15 ? "ok" : (p <= 25 ? "warn" : "crit");
const pct = (f, a) => a > 0 ? (100 * f / a) : 0;
const fmtPct = (f, a) => a > 0 ? pct(f, a).toFixed(1).replace(".", ",") + "%" : "—";
const chave = (ano, mes, pid) => `${ano}-${String(mes).padStart(2, "0")}__${pid}`;

let toastT = null;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { el.hidden = true; }, 2400);
}

/* ===================== autenticação ===================== */
$("btnEntrar").onclick = async () => {
  $("avisoLogin").hidden = true;
  try {
    const p = new GoogleAuthProvider();
    p.setCustomParameters({ prompt: "select_account" });
    await signInWithPopup(auth, p);
  } catch (e) {
    if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return;
    $("avisoLogin").textContent = "Não consegui entrar: " + (e.code || e.message);
    $("avisoLogin").hidden = false;
  }
};
$("btnSair").onclick = () => signOut(auth);
$("btnSairBloqueio").onclick = () => signOut(auth);

onAuthStateChanged(auth, async user => {
  if (!user) {
    $("telaLogin").hidden = false; $("telaBloqueio").hidden = true; $("app").hidden = true;
    return;
  }
  estado.email = (user.email || "").toLowerCase();
  estado.nome = user.displayName || estado.email;
  estado.admin = false;

  let liberado = false;
  try {
    const d = await getDoc(doc(db, "equipe", estado.email));
    liberado = d.exists();
    estado.admin = liberado && d.data().admin === true;
  } catch (e) { liberado = false; }

  if (!liberado) {
    $("emailBloqueado").textContent = estado.email;
    $("telaLogin").hidden = true; $("telaBloqueio").hidden = false; $("app").hidden = true;
    return;
  }
  $("telaLogin").hidden = true; $("telaBloqueio").hidden = true; $("app").hidden = false;
  $("quem").textContent = (estado.nome || "").split(" ")[0];
  $("t-equipe").hidden = !estado.admin;
  $("t-importar").hidden = !estado.admin;
  iniciar();
});

/* ===================== período e abas ===================== */
function montaSeletores() {
  const sm = $("selMes"), sa = $("selAno");
  sm.innerHTML = ""; sa.innerHTML = "";
  MESES.forEach((n, i) => sm.add(new Option(n, i + 1)));
  for (let a = 2025; a <= hoje.getFullYear() + 1; a++) sa.add(new Option(a, a));
  sm.value = estado.mes; sa.value = estado.ano;
  sm.onchange = () => { estado.mes = +sm.value; render(); };
  sa.onchange = () => { estado.ano = +sa.value; render(); };
}

const VIEWS = [["t-painel","v-painel"],["t-lanc","v-lanc"],["t-listas","v-listas"],
  ["t-crm","v-crm"],["t-precos","v-precos"],["t-importar","v-importar"],["t-equipe","v-equipe"]];
function abre(id) {
  VIEWS.forEach(([t, v]) => {
    const sel = t === id;
    $(t).setAttribute("aria-selected", sel ? "true" : "false");
    $(v).hidden = !sel;
  });
  try { localStorage.setItem("altamed.aba", id); } catch (e) {}
  render();
}
VIEWS.forEach(([t]) => { $(t).onclick = () => abre(t); });

/* ===================== agregações ===================== */
function dadosDoMes(ano, mes) {
  const r = {};
  estado.profs.forEach(p => {
    const d = estado.agenda[chave(ano, mes, p.id)];
    r[p.id] = d?.dias || {};
  });
  return r;
}
function totalMes(ano, mes) {
  let a = 0, f = 0;
  const dm = dadosDoMes(ano, mes);
  Object.values(dm).forEach(d => Object.values(d).forEach(v => { a += +v.a || 0; f += +v.f || 0; }));
  return { a, f };
}

/* ===================== painel ===================== */
function tile(rot, num, pe, cls, nv) {
  return `<div class="tile ${cls || ""}"><div class="rot">${rot}</div>` +
    `<div class="num ${nv || ""}">${num}</div>${pe ? `<div class="pe">${pe}</div>` : ""}</div>`;
}
function renderPainel() {
  const t = totalMes(estado.ano, estado.mes);
  const pm = estado.mes === 1 ? { a: estado.ano - 1, m: 12 } : { a: estado.ano, m: estado.mes - 1 };
  const ant = totalMes(pm.a, pm.m);
  let ano = { a: 0, f: 0 };
  for (let m = 1; m <= 12; m++) { const x = totalMes(estado.ano, m); ano.a += x.a; ano.f += x.f; }
  let delta = "";
  if (ant.a > 0 && t.a > 0) {
    const d = pct(t.f, t.a) - pct(ant.f, ant.a);
    delta = (d > 0 ? "+" : "") + d.toFixed(1).replace(".", ",") + " p.p. vs " + MESC[pm.m - 1];
  } else if (t.a === 0) delta = "mês ainda sem lançamento";

  $("tiles").innerHTML =
    tile("Agendamentos no mês", t.a || "—", "", "destaque") +
    tile("Faltas e cancelamentos", t.f || "—", "") +
    tile("Taxa de falta", t.a ? fmtPct(t.f, t.a) : "—", delta, "", nivel(pct(t.f, t.a))) +
    tile("Acumulado " + estado.ano, ano.a ? ano.a.toLocaleString("pt-BR") : "—",
         ano.a ? fmtPct(ano.f, ano.a) + " de falta no ano" : "") +
    tile("Profissionais ativos", estado.profs.length || "—", "na grade de lançamento");

  desenhaGrafico();
  renderTabProf();
}

function desenhaGrafico() {
  const serie = [];
  for (let m = 1; m <= 12; m++) { const t = totalMes(estado.ano, m); serie.push({ ...t, p: pct(t.f, t.a) }); }
  const comDado = serie.filter(s => s.a > 0);
  if (!comDado.length) {
    $("graf").innerHTML = `<div class="vazio"><strong>Sem lançamento em ${estado.ano}</strong>` +
      `O gráfico aparece assim que o primeiro mês for preenchido na aba Lançamento.</div>`;
    $("grafSub").textContent = ""; return;
  }
  const W = 860, H = 240, ml = 36, mr = 14, mt = 20, mb = 36;
  const iw = W - ml - mr, ih = H - mt - mb;
  const maxP = Math.max(30, Math.ceil(Math.max(...serie.map(s => s.p)) / 10) * 10);
  const bw = iw / 12, bar = Math.min(40, bw * 0.56);
  let g = `<svg class="graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Taxa de falta por mês">`;
  [0, .25, .5, .75, 1].forEach(r => {
    const y = mt + ih - r * ih;
    g += `<line x1="${ml}" y1="${y}" x2="${W - mr}" y2="${y}" stroke="var(--line)" stroke-width="1"/>`;
    g += `<text x="${ml - 8}" y="${y + 3.5}" text-anchor="end">${(maxP * r).toFixed(0)}%</text>`;
  });
  serie.forEach((s, i) => {
    const cx = ml + bw * i + bw / 2;
    g += `<text x="${cx}" y="${H - 14}" text-anchor="middle">${MESC[i]}</text>`;
    if (s.a <= 0) return;
    const h = Math.max(2, (s.p / maxP) * ih), y = mt + ih - h;
    const cor = s.p < 15 ? "var(--ok)" : (s.p <= 25 ? "var(--warn)" : "var(--crit)");
    g += `<rect x="${cx - bar / 2}" y="${y}" width="${bar}" height="${h}" rx="3" fill="${cor}">` +
         `<title>${MESES[i]}: ${s.f} faltas em ${s.a} agendamentos</title></rect>`;
    g += `<text class="rotv" x="${cx}" y="${y - 6}" text-anchor="middle">${s.p.toFixed(0)}%</text>`;
  });
  g += `</svg>`;
  $("graf").innerHTML = g;
  const ta = comDado.reduce((x, s) => x + s.a, 0), tf = comDado.reduce((x, s) => x + s.f, 0);
  $("grafSub").textContent = `${comDado.length} ${comDado.length > 1 ? "meses lançados" : "mês lançado"} · média do ano ${fmtPct(tf, ta)}`;
}

function renderTabProf() {
  const dm = dadosDoMes(estado.ano, estado.mes);
  const linhas = estado.profs.map(p => {
    const d = dm[p.id] || {};
    let a = 0, f = 0, dias = 0;
    Object.values(d).forEach(v => { const va = +v.a || 0, vf = +v.f || 0; a += va; f += vf; if (va || vf) dias++; });
    return { p, a, f, dias };
  }).filter(l => l.a > 0).sort((x, y) => y.a - x.a);

  const t = $("tabProf");
  if (!linhas.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>${MESES[estado.mes - 1]} ainda não foi lançado</strong>` +
      `Abra a aba Lançamento e preencha os dias. Esta tabela se monta sozinha.</div></td></tr></tbody>`;
    $("profSub").textContent = ""; return;
  }
  t.innerHTML = `<thead><tr><th>Profissional</th><th class="n">Agend.</th><th class="n">Faltas</th>` +
    `<th class="n">Taxa</th><th class="n">Dias com atendimento</th></tr></thead><tbody>` +
    linhas.map(l => `<tr><td class="nome-prof">${esc(l.p.nome)}</td><td class="n">${l.a}</td>` +
      `<td class="n">${l.f}</td><td class="n"><span class="pill ${nivel(pct(l.f, l.a))}">${fmtPct(l.f, l.a)}</span></td>` +
      `<td class="n">${l.dias}</td></tr>`).join("") + `</tbody>`;
  $("profSub").textContent = `${linhas.length} com lançamento em ${MESES[estado.mes - 1]}`;
}

/* ===================== grade de lançamento ===================== */
const salvandoT = {};
function cel(pid, d, tipo, v) {
  const fds = ehFds(estado.ano, estado.mes, d) ? ' class="fds"' : "";
  return `<td${fds}><input type="number" min="0" max="999" inputmode="numeric" ` +
    `data-p="${pid}" data-d="${d}" data-t="${tipo}" ` +
    `aria-label="dia ${d} ${tipo === "a" ? "agendamentos" : "faltas"}" value="${v ?? ""}"></td>`;
}
function renderGrade() {
  const tb = $("grade"), nd = diasNoMes(estado.ano, estado.mes);
  $("lancTit").textContent = `Lançamento · ${MESES[estado.mes - 1]} de ${estado.ano}`;
  if (!estado.profs.length) {
    tb.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nenhum profissional cadastrado</strong>` +
      `A gestão precisa incluir a equipe na aba Equipe.</div></td></tr></tbody>`;
    $("lancSub").textContent = ""; return;
  }
  const dm = dadosDoMes(estado.ano, estado.mes);
  let h = `<thead><tr><th class="lado">Profissional</th>`;
  for (let d = 1; d <= nd; d++) h += `<th${ehFds(estado.ano, estado.mes, d) ? ' class="fds"' : ""}>${d}</th>`;
  h += `<th class="fim">Total</th></tr></thead><tbody>`;
  estado.profs.forEach(p => {
    const dd = dm[p.id] || {};
    let ta = 0, tf = 0;
    for (let d = 1; d <= nd; d++) { ta += +(dd[d]?.a || 0); tf += +(dd[d]?.f || 0); }
    h += `<tr><td class="lado" rowspan="2"><div class="pn">${esc(p.nome)}</div>` +
         `<div class="pl">${esc(p.unidade || "")}</div></td>`;
    for (let d = 1; d <= nd; d++) h += cel(p.id, d, "a", dd[d]?.a);
    h += `<td class="tot" id="ta-${p.id}">${ta || ""}</td></tr><tr class="linha-f sep">`;
    for (let d = 1; d <= nd; d++) h += cel(p.id, d, "f", dd[d]?.f);
    h += `<td class="tot" id="tf-${p.id}">${tf || ""}</td></tr>`;
  });
  tb.innerHTML = h + `</tbody>`;
  const t = totalMes(estado.ano, estado.mes);
  $("lancSub").textContent = t.a
    ? `${t.a} agendamentos · ${t.f} faltas · ${fmtPct(t.f, t.a)}`
    : "linha de cima agendamentos, linha de baixo faltas";
}
document.addEventListener("change", e => {
  const el = e.target;
  if (el.tagName !== "INPUT" || !el.dataset?.p) return;
  const pid = el.dataset.p, d = +el.dataset.d, tipo = el.dataset.t;
  const v = el.value === "" ? null : Math.max(0, Math.min(999, parseInt(el.value, 10) || 0));
  if (v !== null) el.value = v;
  const k = chave(estado.ano, estado.mes, pid);
  const dc = estado.agenda[k] || (estado.agenda[k] = { ano: estado.ano, mes: estado.mes, prof: pid, dias: {} });
  dc.dias[d] = dc.dias[d] || {};
  if (v === null) delete dc.dias[d][tipo]; else dc.dias[d][tipo] = v;
  if (!Object.keys(dc.dias[d]).length) delete dc.dias[d];
  atualizaTotais(pid);
  clearTimeout(salvandoT[k]);
  salvandoT[k] = setTimeout(() => persisteAgenda(k), 700);
});
function atualizaTotais(pid) {
  const nd = diasNoMes(estado.ano, estado.mes);
  const dd = estado.agenda[chave(estado.ano, estado.mes, pid)]?.dias || {};
  let ta = 0, tf = 0;
  for (let d = 1; d <= nd; d++) { ta += +(dd[d]?.a || 0); tf += +(dd[d]?.f || 0); }
  if ($("ta-" + pid)) $("ta-" + pid).textContent = ta || "";
  if ($("tf-" + pid)) $("tf-" + pid).textContent = tf || "";
  const t = totalMes(estado.ano, estado.mes);
  $("lancSub").textContent = t.a ? `${t.a} agendamentos · ${t.f} faltas · ${fmtPct(t.f, t.a)}` : "";
}
async function persisteAgenda(k) {
  const dc = estado.agenda[k];
  if (!dc) return;
  try {
    await setDoc(doc(db, "agenda", k),
      { ...dc, porUltimo: estado.email, em: new Date().toISOString() });
    toast("Salvo");
  } catch (e) {
    toast(e.code === "permission-denied" ? "Você não tem permissão para gravar" : "Não consegui salvar");
  }
}

/* ===================== listas ===================== */
const ROTULO = { abandono:"Abandono de tratamento", cancelamento:"Cancelamento ou falta",
  limpeza:"Limpeza anual Clube", semconsulta:"Paciente sem consulta" };
const SIT = { pendente:["A contatar","neutro"], tentado:["Tentativa sem retorno","warn"],
  agendado:["Agendado","ok"], recusou:["Recusou","crit"] };

function dataCurta(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}
function renderListas() {
  const f = $("fTipo").value, t = $("tabListas");
  const itens = estado.listas.filter(x => !f || x.tipo === f)
    .sort((a, b) => String(b.em || "").localeCompare(String(a.em || "")));
  if (!itens.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nenhuma entrada ainda</strong>` +
      `Use o formulário acima para registrar o primeiro contato.</div></td></tr></tbody>`;
    return;
  }
  t.innerHTML = `<thead><tr><th>Lista</th><th>Nº paciente</th><th>Profissional</th><th>Situação</th>` +
    `<th>Observação</th><th>Lançado por</th><th>${estado.admin ? "" : ""}</th></tr></thead><tbody>` +
    itens.map(x => {
      const s = SIT[x.status] || SIT.pendente;
      return `<tr><td>${esc(ROTULO[x.tipo] || x.tipo)}</td><td class="nome-prof">${esc(x.ref)}</td>` +
        `<td>${esc(x.prof || "—")}</td>` +
        `<td><select data-sid="${esc(x.id)}" aria-label="Situação">` +
        Object.keys(SIT).map(k => `<option value="${k}"${k === x.status ? " selected" : ""}>${SIT[k][0]}</option>`).join("") +
        `</select></td><td style="white-space:normal;max-width:300px">${esc(x.obs || "")}</td>` +
        `<td>${esc((x.porNome || x.por || "—").split(" ")[0])}<br><span class="pill neutro">${esc(dataCurta(x.em))}</span></td>` +
        `<td>${estado.admin ? `<button class="btn-icone" data-del="${esc(x.id)}">Remover</button>` : ""}</td></tr>`;
    }).join("") + `</tbody>`;
}
$("fTipo").onchange = renderListas;
$("lAdd").onclick = async () => {
  const ref = $("lRef").value.trim();
  if (!ref) { toast("Preencha o número do paciente"); $("lRef").focus(); return; }
  const id = Date.now() + "-" + Math.random().toString(36).slice(2, 7);
  try {
    await setDoc(doc(db, "listas", id), {
      id, tipo: $("lTipo").value, ref, prof: $("lProf").value || "",
      status: $("lStatus").value, obs: $("lObs").value.trim(),
      por: estado.email, porNome: estado.nome, em: new Date().toISOString()
    });
    $("lRef").value = ""; $("lObs").value = ""; toast("Entrada adicionada"); $("lRef").focus();
  } catch (e) { toast("Não consegui adicionar"); }
};
document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-del]");
  if (!b) return;
  const id = b.getAttribute("data-del");
  if (b.dataset.confirma === "1") {
    try { await deleteDoc(doc(db, "listas", id)); } catch (err) { toast("Não consegui remover"); }
    return;
  }
  b.dataset.confirma = "1"; b.textContent = "Confirmar";
  setTimeout(() => { if (b.isConnected) { b.dataset.confirma = ""; b.textContent = "Remover"; } }, 4000);
});
document.addEventListener("change", async e => {
  const s = e.target;
  if (!s.dataset?.sid) return;
  try { await updateDoc(doc(db, "listas", s.dataset.sid), { status: s.value }); toast("Situação atualizada"); }
  catch (err) { toast("Não consegui atualizar"); }
});

/* ===================== equipe e acesso ===================== */
function renderAcesso() {
  const t = $("tabAcesso");
  if (!estado.acesso.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Só a gestão tem acesso</strong>` +
      `Libere acima o e-mail de cada pessoa da equipe.</div></td></tr></tbody>`;
    $("acSub").textContent = ""; return;
  }
  t.innerHTML = `<thead><tr><th>E-mail</th><th>Nome</th><th>Nível</th><th></th></tr></thead><tbody>` +
    estado.acesso.map(a => `<tr><td class="nome-prof">${esc(a.id)}</td><td>${esc(a.nome || "—")}</td>` +
      `<td>${a.admin === true ? '<span class="pill azul">gestão</span>' : '<span class="pill neutro">lança dados</span>'}</td>` +
      `<td><button class="btn-icone" data-dela="${esc(a.id)}">Remover</button></td></tr>`).join("") + `</tbody>`;
  $("acSub").textContent = estado.acesso.length + " além da gestão";
}
$("aAdd").onclick = async () => {
  const email = $("aEmail").value.trim().toLowerCase();
  if (!email || !email.includes("@")) { toast("Digite um e-mail válido"); $("aEmail").focus(); return; }
  try {
    const gestao = $("aNivel").value === "gestao";
    await setDoc(doc(db, "equipe", email), {
      id: email, nome: $("aNome").value.trim(), admin: gestao, em: new Date().toISOString()
    });
    $("aEmail").value = ""; $("aNome").value = "";
    toast(gestao ? "Liberada como gestão" : "Liberada para lançar dados");
  } catch (e) { toast("Não consegui liberar"); }
};
document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-dela]");
  if (!b) return;
  const id = b.getAttribute("data-dela");
  if (b.dataset.confirma === "1") {
    try { await deleteDoc(doc(db, "equipe", id)); } catch (err) { toast("Não consegui remover"); }
    return;
  }
  b.dataset.confirma = "1"; b.textContent = "Confirmar";
  setTimeout(() => { if (b.isConnected) { b.dataset.confirma = ""; b.textContent = "Remover"; } }, 4000);
});

function renderEquipe() {
  renderAcesso();
  const t = $("tabEquipe");
  if (!estado.profs.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Grade vazia</strong>` +
      `Inclua os profissionais acima.</div></td></tr></tbody>`;
    $("eqSub").textContent = ""; return;
  }
  t.innerHTML = `<thead><tr><th>Profissional</th><th>Unidade</th><th class="n">Agend. no ano</th><th></th></tr></thead><tbody>` +
    estado.profs.map(p => {
      let a = 0;
      for (let m = 1; m <= 12; m++) {
        const d = estado.agenda[chave(estado.ano, m, p.id)]?.dias || {};
        Object.values(d).forEach(v => { a += +v.a || 0; });
      }
      return `<tr><td class="nome-prof">${esc(p.nome)}</td><td>${esc(p.unidade || "—")}</td>` +
        `<td class="n">${a || "—"}</td>` +
        `<td><button class="btn-icone" data-delp="${esc(p.id)}">Remover</button></td></tr>`;
    }).join("") + `</tbody>`;
  $("eqSub").textContent = estado.profs.length + " na grade";
}
$("pAdd").onclick = async () => {
  const nome = $("pNome").value.trim();
  if (!nome) { toast("Digite o nome"); $("pNome").focus(); return; }
  const id = slug(nome);
  try {
    await setDoc(doc(db, "profissionais", id),
      { id, nome: nome.toUpperCase(), unidade: $("pUnidade").value, ordem: estado.profs.length + 1 });
    $("pNome").value = ""; toast("Incluída na grade");
  } catch (e) { toast("Não consegui incluir"); }
};
document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-delp]");
  if (!b) return;
  const id = b.getAttribute("data-delp");
  if (b.dataset.confirma === "1") {
    try { await deleteDoc(doc(db, "profissionais", id)); } catch (err) { toast("Não consegui remover"); }
    return;
  }
  b.dataset.confirma = "1"; b.textContent = "Confirmar";
  setTimeout(() => { if (b.isConnected) { b.dataset.confirma = ""; b.textContent = "Remover"; } }, 4000);
});

/* ===================== render ===================== */
function preencheSelProf() {
  const s = $("lProf"), v = s.value;
  s.innerHTML = '<option value="">—</option>';
  estado.profs.forEach(p => s.add(new Option(p.nome, p.nome)));
  s.value = v;
}
function render() {
  if (!$("v-painel").hidden) renderPainel();
  if (!$("v-lanc").hidden) renderGrade();
  if (!$("v-listas").hidden) renderListas();
  if (!$("v-equipe").hidden) renderEquipe();
  if (!$("v-precos").hidden) { carregaPrecos(); renderPrecos(); }
  if (!$("v-crm").hidden) { carregaLeads(); renderCrm(); }
}

/* ===================== início ===================== */
let iniciado = false;
function iniciar() {
  if (iniciado) return;
  iniciado = true;
  montaSeletores();
  try {
    const salva = localStorage.getItem("altamed.aba");
    if (salva && VIEWS.some(([t]) => t === salva) && !$(salva).hidden) {
      VIEWS.forEach(([t, v]) => { const sel = t === salva; $(t).setAttribute("aria-selected", sel ? "true" : "false"); $(v).hidden = !sel; });
    }
  } catch (e) {}
  render();

  onSnapshot(collection(db, "profissionais"), snap => {
    estado.profs = snap.docs.map(d => d.data())
      .sort((a, b) => (a.ordem || 99) - (b.ordem || 99) || String(a.nome).localeCompare(String(b.nome)));
    preencheSelProf(); render();
  }, () => toast("Não consegui ler a equipe"));

  onSnapshot(collection(db, "agenda"), snap => {
    const m = {};
    snap.docs.forEach(d => { const o = d.data(); if (o?.prof) m[chave(o.ano, o.mes, o.prof)] = o; });
    estado.agenda = m; render();
  }, () => toast("Não consegui ler os lançamentos"));

  onSnapshot(collection(db, "listas"), snap => {
    estado.listas = snap.docs.map(d => d.data()); render();
  }, () => {});

  if (estado.admin) {
    onSnapshot(collection(db, "equipe"), snap => {
      estado.acesso = snap.docs.map(d => d.data());
      if (!$("v-equipe").hidden) renderEquipe();
    }, () => {});
  }
}

/* ===================== tabela de preços ===================== */
async function carregaPrecos() {
  if (estado.precosCarregado) return;
  estado.precosCarregado = true;
  onSnapshot(collection(db, "precos"), snap => {
    const todos = [];
    snap.docs.forEach(d => {
      const o = d.data();
      (o.itens || []).forEach(i => todos.push({ ...i, grupo: o.grupo }));
    });
    todos.sort((a, b) => String(a.desc).localeCompare(String(b.desc), "pt-BR"));
    estado.precos = todos;
    preencheFiltrosPreco();
    if (!$("v-precos").hidden) renderPrecos();
  }, () => {});
}
function preencheFiltrosPreco() {
  const g = $("pqGrupo"), c = $("pqConv");
  const vg = g.value, vc = c.value;
  const grupos = [...new Set(estado.precos.map(p => p.grupo))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const convs = [...new Set(estado.precos.flatMap(p => Object.keys(p.v || {})))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  g.innerHTML = '<option value="">Todos os grupos</option>';
  grupos.forEach(x => g.add(new Option(x, x)));
  c.innerHTML = '<option value="">Todos os convênios</option>';
  convs.forEach(x => c.add(new Option(x, x)));
  g.value = vg; c.value = vc;
  $("precoSub").textContent = estado.precos.length
    ? `${estado.precos.length.toLocaleString("pt-BR")} códigos · ${convs.length} convênios`
    : "";
}
function normaliza(x) {
  return String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
}
function brl(n) {
  return "R$ " + Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function renderPrecos() {
  const t = $("tabPrecos");
  if (!estado.precos.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Tabela de preços não importada</strong>` +
      `A gestão precisa subir a exportação do NexUP pela aba Importar.</div></td></tr></tbody>`;
    $("precoCount").textContent = ""; return;
  }
  const q = normaliza($("pqBusca").value.trim());
  const fg = $("pqGrupo").value, fc = $("pqConv").value;
  let itens = estado.precos;
  if (fg) itens = itens.filter(p => p.grupo === fg);
  if (fc) itens = itens.filter(p => (p.v || {})[fc] != null);
  if (q) itens = itens.filter(p => normaliza(p.desc).includes(q) || String(p.cod) === q);
  const total = itens.length;
  itens = itens.slice(0, 300);
  if (!total) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada encontrado</strong>` +
      `Tente outro trecho do nome, ou limpe os filtros.</div></td></tr></tbody>`;
    $("precoCount").textContent = ""; return;
  }
  t.innerHTML = `<thead><tr><th>Código</th><th>Serviço</th><th>Grupo</th><th>Convênio</th><th class="n">Valor</th></tr></thead><tbody>` +
    itens.map(p => {
      const pares = Object.entries(p.v || {}).filter(([k]) => !fc || k === fc)
        .sort((a, b) => b[1] - a[1]);
      if (!pares.length) return "";
      return pares.map(([conv, val], i) =>
        `<tr>${i === 0 ? `<td class="nome-prof" rowspan="${pares.length}">${esc(p.cod)}</td>` +
          `<td rowspan="${pares.length}" style="white-space:normal;max-width:360px">${esc(p.desc)}</td>` +
          `<td rowspan="${pares.length}">${esc(p.grupo)}</td>` : ""}` +
        `<td>${esc(conv)}</td><td class="n">${brl(val)}</td></tr>`).join("");
    }).join("") + `</tbody>`;
  $("precoCount").textContent = total > 300
    ? `mostrando 300 de ${total.toLocaleString("pt-BR")} · refine a busca`
    : `${total.toLocaleString("pt-BR")} ${total === 1 ? "serviço" : "serviços"}`;
}
["pqBusca", "pqGrupo", "pqConv"].forEach(id => {
  const el = $(id);
  if (el) el.addEventListener(id === "pqBusca" ? "input" : "change", renderPrecos);
});

/* ===================== importação ===================== */
const MESES_NORM = MESES.map(m => normaliza(m));

function lerArquivo(input) {
  return new Promise((ok, err) => {
    const f = input.files && input.files[0];
    if (!f) { err(new Error("nenhum arquivo")); return; }
    const r = new FileReader();
    r.onload = () => { try { ok(XLSX.read(r.result, { type: "array" })); } catch (e) { err(e); } };
    r.onerror = () => err(new Error("não consegui ler o arquivo"));
    r.readAsArrayBuffer(f);
  });
}
function canonProf(nome) {
  let t = normaliza(nome).replace(/^\s*DRA?\.?\s*/, "").replace(/\s+/g, " ").trim();
  if (t.startsWith("ANA PAULA") && t !== "ANA PAULA BRANCO" && t !== "ANA PAULA LIMA") t = "ANA PAULA LIMA";
  return t;
}
function celXL(ws, lin, col) {
  const c = ws[XLSX.utils.encode_cell({ r: lin, c: col })];
  return c ? c.v : null;
}

/* --- agendamentos --- */
function extraiAgenda(wb, ano) {
  const achado = {};
  wb.SheetNames.forEach(nome => {
    const mi = MESES_NORM.indexOf(normaliza(nome)) + 1;
    if (!mi) return;
    const ws = wb.Sheets[nome];
    const ref = XLSX.utils.decode_range(ws["!ref"] || "A1:A1");
    for (let r = 0; r <= ref.e.r; r++) {
      for (const colNome of [0, 1]) {
        const v = celXL(ws, r, colNome);
        if (typeof v !== "string" || !/^\s*(DRA?\.)/i.test(v)) continue;
        const dias = {};
        for (let c = 0; c <= Math.min(ref.e.c, 36); c++) {
          const d = celXL(ws, r + 1, c);
          if (Number.isInteger(d) && d >= 1 && d <= 31) dias[c] = d;
        }
        if (Object.keys(dias).length < 20) break;
        const rotulo = String(celXL(ws, r + 2, colNome) || "");
        if (!normaliza(rotulo).includes("AGEND")) break;
        const pid = canonProf(v);
        const alvo = achado[mi] || (achado[mi] = {});
        const reg = alvo[pid] || (alvo[pid] = { nome: pid, dias: {} });
        for (const c in dias) {
          const d = dias[c];
          const a = celXL(ws, r + 2, +c), f = celXL(ws, r + 3, +c);
          const e = reg.dias[d] || {};
          if (typeof a === "number") e.a = (e.a || 0) + Math.round(a);
          if (typeof f === "number") e.f = (e.f || 0) + Math.round(f);
          if (Object.keys(e).length) reg.dias[d] = e;
        }
        break;
      }
    }
  });
  return achado;
}
$("impAgArq") && ($("impAgArq").onchange = async () => {
  const alvo = $("impAgPreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const wb = await lerArquivo($("impAgArq"));
    const ano = +$("impAgAno").value || new Date().getFullYear();
    const dados = extraiAgenda(wb, ano);
    const meses = Object.keys(dados).map(Number).sort((a, b) => a - b);
    if (!meses.length) {
      alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não reconheci o formato. ` +
        `Esperava abas com nome de mês e, dentro delas, linhas de Agendamentos e Faltas por profissional.</p>`;
      return;
    }
    let ta = 0, tf = 0;
    const profs = new Set();
    const linhas = meses.map(m => {
      let a = 0, f = 0;
      Object.values(dados[m]).forEach(p => {
        profs.add(p.nome);
        Object.values(p.dias).forEach(d => { a += d.a || 0; f += d.f || 0; });
      });
      ta += a; tf += f;
      return `<tr><td class="nome-prof">${MESES[m - 1]}</td><td class="n">${a}</td><td class="n">${f}</td>` +
        `<td class="n">${a ? ((100 * f / a).toFixed(1).replace(".", ",") + "%") : "—"}</td>` +
        `<td class="n">${Object.keys(dados[m]).length}</td></tr>`;
    }).join("");
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>Mês</th><th class="n">Agend.</th><th class="n">Faltas</th><th class="n">Taxa</th>` +
      `<th class="n">Profissionais</th></tr></thead><tbody>${linhas}` +
      `<tr><td class="nome-prof">Total ${ano}</td><td class="n">${ta}</td><td class="n">${tf}</td>` +
      `<td class="n">${ta ? ((100 * tf / ta).toFixed(1).replace(".", ",") + "%") : "—"}</td>` +
      `<td class="n">${profs.size}</td></tr></tbody></table></div>` +
      `<p class="pe" style="margin:12px 0">Isto substitui o que já estiver gravado nesses meses de ${ano}.</p>` +
      `<button class="btn-primario" id="impAgOk">Gravar ${meses.length} ${meses.length === 1 ? "mês" : "meses"} de ${ano}</button>`;
    $("impAgOk").onclick = () => gravaAgenda(dados, ano, profs);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});
async function gravaAgenda(dados, ano, profs) {
  const btn = $("impAgOk");
  btn.disabled = true; btn.textContent = "Gravando...";
  try {
    const nomes = [...profs].sort();
    let lote = writeBatch(db), n = 0;
    const comitar = async () => { if (n) { await lote.commit(); lote = writeBatch(db); n = 0; } };
    for (let i = 0; i < nomes.length; i++) {
      const id = slug(nomes[i]);
      const ja = estado.profs.find(p => p.id === id);
      if (!ja) {
        lote.set(doc(db, "profissionais", id),
          { id, nome: nomes[i], unidade: "São Joaquim da Barra", ordem: i + 1 });
        if (++n >= 400) await comitar();
      }
    }
    await comitar();
    for (const m of Object.keys(dados)) {
      for (const pid in dados[m]) {
        const id = slug(pid);
        const k = `${ano}-${String(m).padStart(2, "0")}__${id}`;
        lote.set(doc(db, "agenda", k), {
          ano, mes: +m, prof: id, dias: dados[m][pid].dias,
          origem: "importado de planilha", porUltimo: estado.email, em: new Date().toISOString()
        });
        if (++n >= 400) await comitar();
      }
    }
    await comitar();
    btn.textContent = "Importado";
    toast("Histórico gravado no sistema");
  } catch (e) {
    btn.disabled = false; btn.textContent = "Tentar de novo";
    toast(e.code === "permission-denied" ? "Sem permissão para gravar" : "Falhou ao gravar");
  }
}

/* --- preços --- */
function extraiPrecos(wb) {
  const ws = wb.Sheets[wb.SheetNames[0]];
  const linhas = XLSX.utils.sheet_to_json(ws, { defval: null });
  const porGrupo = {};
  let lidas = 0;
  linhas.forEach(l => {
    const cod = l.PROD_CODIGO, desc = l.PROD_DESCRICAO, gp = l.GP_DESCRICAO,
      conv = l.CO_DESCRICAO, val = l.PRODC_VALOR;
    if (cod == null || !desc || !gp || !conv || val == null) return;
    lidas++;
    const g = porGrupo[gp] || (porGrupo[gp] = {});
    const it = g[cod] || (g[cod] = { cod, desc: String(desc).trim(), un: l.PROD_UNIDADE || "", v: {} });
    it.v[String(conv).trim()] = Math.round(Number(val) * 100) / 100;
  });
  return { porGrupo, lidas };
}
$("impPrArq") && ($("impPrArq").onchange = async () => {
  const alvo = $("impPrPreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const wb = await lerArquivo($("impPrArq"));
    const { porGrupo, lidas } = extraiPrecos(wb);
    const grupos = Object.keys(porGrupo).sort((a, b) => a.localeCompare(b, "pt-BR"));
    if (!grupos.length) {
      alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não reconheci o formato. ` +
        `Esperava as colunas PROD_CODIGO, PROD_DESCRICAO, GP_DESCRICAO, CO_DESCRICAO e PRODC_VALOR.</p>`;
      return;
    }
    const totCod = grupos.reduce((s, g) => s + Object.keys(porGrupo[g]).length, 0);
    const convs = new Set();
    grupos.forEach(g => Object.values(porGrupo[g]).forEach(i => Object.keys(i.v).forEach(c => convs.add(c))));
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>Grupo</th><th class="n">Códigos</th></tr></thead><tbody>` +
      grupos.map(g => `<tr><td class="nome-prof">${esc(g)}</td><td class="n">${Object.keys(porGrupo[g]).length}</td></tr>`).join("") +
      `<tr><td class="nome-prof">Total</td><td class="n">${totCod.toLocaleString("pt-BR")}</td></tr></tbody></table></div>` +
      `<p class="pe" style="margin:12px 0">${lidas.toLocaleString("pt-BR")} linhas de preço em ` +
      `${convs.size} convênios. Isto substitui a tabela que estiver no sistema.</p>` +
      `<button class="btn-primario" id="impPrOk">Gravar tabela de preços</button>`;
    $("impPrOk").onclick = () => gravaPrecos(porGrupo, grupos);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});
async function gravaPrecos(porGrupo, grupos) {
  const btn = $("impPrOk");
  btn.disabled = true;
  try {
    for (let i = 0; i < grupos.length; i++) {
      const g = grupos[i];
      btn.textContent = `Gravando ${i + 1} de ${grupos.length}...`;
      await setDoc(doc(db, "precos", slug(g)), {
        grupo: g, itens: Object.values(porGrupo[g]),
        em: new Date().toISOString(), por: estado.email
      });
    }
    btn.textContent = "Importado";
    toast("Tabela de preços gravada");
  } catch (e) {
    btn.disabled = false; btn.textContent = "Tentar de novo";
    toast(e.code === "permission-denied" ? "Sem permissão para gravar" : "Falhou ao gravar");
  }
}

/* ===================== prospecção (CRM) ===================== */
const SITUACOES = {
  novo:      ["A contatar",        "neutro"],
  contatado: ["Contatado",         "warn"],
  sim:       ["Respondeu sim",     "ok"],
  parceiro:  ["Parceiro ativo",    "azul"],
  nao:       ["Respondeu não",     "crit"]
};
const ORDEM_SIT = ["novo", "contatado", "sim", "parceiro", "nao"];

async function carregaLeads() {
  if (estado.leadsCarregado) return;
  estado.leadsCarregado = true;
  onSnapshot(collection(db, "leads"), snap => {
    estado.leads = snap.docs.map(d => d.data()).filter(Boolean);
    preencheFiltrosCrm();
    if (!$("v-crm").hidden) renderCrm();
  }, () => toast("Não consegui ler a base de prospecção"));
}
function preencheFiltrosCrm() {
  const c = $("cqCidade"), s = $("cqSit"), dl = $("listaCidades");
  const vc = c.value, vs = s.value;
  const cidades = [...new Set(estado.leads.map(l => l.cidade).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  c.innerHTML = '<option value="">Todas as cidades</option>';
  cidades.forEach(x => c.add(new Option(x, x)));
  s.innerHTML = '<option value="">Todas as situações</option>';
  ORDEM_SIT.forEach(k => s.add(new Option(SITUACOES[k][0], k)));
  c.value = vc; s.value = vs;
  dl.innerHTML = cidades.map(x => `<option value="${esc(x)}">`).join("");
}
function renderCrmTiles() {
  const cont = {};
  ORDEM_SIT.forEach(k => cont[k] = 0);
  estado.leads.forEach(l => { cont[l.situacao || "novo"] = (cont[l.situacao || "novo"] || 0) + 1; });
  const trabalhados = estado.leads.length - cont.novo;
  const conv = trabalhados > 0 ? (100 * (cont.sim + cont.parceiro) / trabalhados) : 0;
  $("crmTiles").innerHTML =
    tile("Na base", estado.leads.length || "—", "", "destaque") +
    tile("A contatar", cont.novo || "—", "ainda sem nenhum contato") +
    tile("Contatados", trabalhados || "—", "já receberam abordagem") +
    tile("Responderam sim", (cont.sim + cont.parceiro) || "—",
         trabalhados ? conv.toFixed(0) + "% de conversão" : "", "", conv >= 20 ? "ok" : "") +
    tile("Parceiros ativos", cont.parceiro || "—", "enviando pacientes");
}
function renderCrm() {
  renderCrmTiles();
  const t = $("tabLeads");
  if (!estado.leads.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Base de prospecção vazia</strong>` +
      `Inclua um contato acima, ou importe o diretório de dentistas pela aba Importar.</div></td></tr></tbody>`;
    return;
  }
  const q = normaliza($("cqBusca").value.trim());
  const fc = $("cqCidade").value, fs = $("cqSit").value;
  let itens = estado.leads;
  if (fc) itens = itens.filter(l => l.cidade === fc);
  if (fs) itens = itens.filter(l => (l.situacao || "novo") === fs);
  if (q) itens = itens.filter(l =>
    normaliza(l.clinica).includes(q) || normaliza(l.dentista).includes(q) ||
    String(l.telefone || "").replace(/\D/g, "").includes(q.replace(/\D/g, "")) && q.replace(/\D/g, ""));
  itens.sort((a, b) =>
    ORDEM_SIT.indexOf(a.situacao || "novo") - ORDEM_SIT.indexOf(b.situacao || "novo") ||
    String(a.clinica || a.dentista).localeCompare(String(b.clinica || b.dentista), "pt-BR"));
  if (!itens.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada encontrado</strong>` +
      `Ajuste a busca ou limpe os filtros.</div></td></tr></tbody>`;
    return;
  }
  t.innerHTML = `<thead><tr><th>Clínica e dentista</th><th>Cidade</th><th>Telefone</th><th>Situação</th>` +
    `<th>Último contato</th><th>Registrar</th></tr></thead><tbody>` +
    itens.slice(0, 400).map(l => {
      const h = (l.historico || []);
      const ult = h.length ? h[h.length - 1] : null;
      const sit = l.situacao || "novo";
      return `<tr><td style="white-space:normal;max-width:300px">` +
        `<div class="nome-prof">${esc(l.clinica || l.dentista || "—")}</div>` +
        (l.clinica && l.dentista ? `<div class="pe" style="color:var(--muted);font-size:12px">${esc(l.dentista)}</div>` : "") +
        `</td><td>${esc(l.cidade || "—")}</td><td>${esc(l.telefone || "—")}</td>` +
        `<td><select data-lsit="${esc(l.id)}" aria-label="Situação">` +
        ORDEM_SIT.map(k => `<option value="${k}"${k === sit ? " selected" : ""}>${SITUACOES[k][0]}</option>`).join("") +
        `</select></td>` +
        `<td>${ult ? `<span class="pill neutro">${esc(dataCurta(ult.em))}</span> ${esc((ult.porNome || "").split(" ")[0])}` +
          (ult.nota ? `<div class="pe" style="font-size:12px;max-width:220px;white-space:normal">${esc(ult.nota)}</div>` : "")
          : '<span class="pill neutro">nunca</span>'}</td>` +
        `<td><button class="btn-icone" data-lcont="${esc(l.id)}">Anotar contato</button></td></tr>`;
    }).join("") + `</tbody>`;
}
["cqBusca", "cqCidade", "cqSit"].forEach(id => {
  const el = $(id);
  if (el) el.addEventListener(id === "cqBusca" ? "input" : "change", renderCrm);
});
$("cAdd") && ($("cAdd").onclick = async () => {
  const clinica = $("cClinica").value.trim(), dentista = $("cDentista").value.trim();
  if (!clinica && !dentista) { toast("Informe ao menos a clínica ou o dentista"); $("cClinica").focus(); return; }
  const id = slug((clinica || dentista) + "-" + ($("cCidade").value.trim() || "")).slice(0, 180) ||
    String(Date.now());
  try {
    await setDoc(doc(db, "leads", id), {
      id, clinica, dentista, cidade: $("cCidade").value.trim(),
      telefone: $("cTelefone").value.trim(), situacao: "novo", historico: [],
      criadoPor: estado.email, criadoEm: new Date().toISOString()
    });
    ["cClinica", "cDentista", "cTelefone"].forEach(x => $(x).value = "");
    toast("Incluído na base"); $("cClinica").focus();
  } catch (e) { toast("Não consegui incluir"); }
});
document.addEventListener("change", async e => {
  const s = e.target;
  if (!s.dataset?.lsit) return;
  const l = estado.leads.find(x => x.id === s.dataset.lsit);
  if (!l) return;
  try {
    await updateDoc(doc(db, "leads", l.id), {
      situacao: s.value, atualizadoPor: estado.email, atualizadoEm: new Date().toISOString()
    });
    toast("Situação atualizada");
  } catch (err) { toast("Não consegui atualizar"); }
});
document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-lcont]");
  if (!b) return;
  const l = estado.leads.find(x => x.id === b.getAttribute("data-lcont"));
  if (!l) return;
  const linha = b.closest("tr");
  if (linha.nextElementSibling?.dataset?.form === l.id) { linha.nextElementSibling.remove(); return; }
  const tr = document.createElement("tr");
  tr.dataset.form = l.id;
  tr.innerHTML = `<td colspan="6" style="background:var(--surface-2);white-space:normal">
    <div class="linha-form" style="padding:4px 0">
      <div class="campo"><label>Como foi o contato</label>
        <input class="cNota" placeholder="o que foi conversado, o que ficou combinado" autocomplete="off"></div>
      <div class="campo"><label>Nova situação</label><select class="cNovaSit">` +
      ORDEM_SIT.map(k => `<option value="${k}"${k === (l.situacao || "novo") ? " selected" : ""}>${SITUACOES[k][0]}</option>`).join("") +
      `</select></div>
      <div class="campo"><label>&nbsp;</label><button class="btn-primario cSalvar">Salvar contato</button></div>
    </div></td>`;
  linha.after(tr);
  const inp = tr.querySelector(".cNota");
  inp.focus();
  const salvar = async () => {
    const hist = (l.historico || []).concat([{
      em: new Date().toISOString(), por: estado.email, porNome: estado.nome,
      nota: inp.value.trim()
    }]);
    try {
      await updateDoc(doc(db, "leads", l.id), {
        historico: hist, situacao: tr.querySelector(".cNovaSit").value,
        atualizadoPor: estado.email, atualizadoEm: new Date().toISOString()
      });
      tr.remove(); toast("Contato registrado");
    } catch (err) { toast("Não consegui registrar"); }
  };
  tr.querySelector(".cSalvar").onclick = salvar;
  inp.onkeydown = ev => { if (ev.key === "Enter") salvar(); };
});

/* --- importação da base de dentistas --- */
function extraiLeads(wb) {
  const achados = {};
  wb.SheetNames.forEach(nome => {
    const ws = wb.Sheets[nome];
    const linhas = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, blankrows: false });
    let hi = -1;
    for (let i = 0; i < Math.min(linhas.length, 20); i++) {
      const txt = normaliza((linhas[i] || []).join("|"));
      if (txt.includes("ESTABELECIMENTO") || txt.includes("NOME DO DENTISTA")) { hi = i; break; }
    }
    if (hi < 0) return;
    const cab = (linhas[hi] || []).map(x => normaliza(x));
    const ix = alvo => cab.findIndex(c => c && c.includes(alvo));
    const iCid = ix("CIDADE"), iEst = ix("ESTABELECIMENTO"), iCli = ix("NOME DA CLINICA"),
      iDen = ix("NOME DO DENTISTA"), iEnd = ix("ENDERECO"), iTel = ix("TELEFONE"),
      iMail = ix("MAIL"), iCro = ix("CRO"), iNota = ix("NOTA"), iAval = ix("AVALIAC"),
      iObs = ix("OBSERVAC"), iResp = ix("RESPONDEU"), iJa = ix("JA ESTA");
    const cidadeAba = /SAO JOAQUIM|GUARA|ORLANDIA/.test(normaliza(nome)) ? nome.trim() : "";
    for (let i = hi + 1; i < linhas.length; i++) {
      const L = linhas[i] || [];
      const pega = j => (j >= 0 && L[j] != null) ? String(L[j]).trim() : "";
      const clinica = pega(iCli) || pega(iEst);
      const dentista = pega(iDen);
      if (!clinica && !dentista) continue;
      const cidade = pega(iCid) || cidadeAba;
      const id = slug((clinica || dentista) + "-" + cidade).slice(0, 180);
      if (!id) continue;
      const ja = achados[id] || (achados[id] = {
        id, clinica, dentista, cidade, endereco: "", telefone: "", email: "", cro: "",
        notaGoogle: null, avaliacoes: null, obs: "", situacao: "novo", historico: []
      });
      if (!ja.dentista && dentista) ja.dentista = dentista;
      if (!ja.clinica && clinica) ja.clinica = clinica;
      if (!ja.endereco) ja.endereco = pega(iEnd);
      if (!ja.telefone) ja.telefone = pega(iTel);
      if (!ja.email) ja.email = pega(iMail);
      if (!ja.cro) ja.cro = pega(iCro);
      if (!ja.obs) ja.obs = pega(iObs);
      if (ja.notaGoogle == null && iNota >= 0 && typeof L[iNota] === "number") ja.notaGoogle = L[iNota];
      if (ja.avaliacoes == null && iAval >= 0 && typeof L[iAval] === "number") ja.avaliacoes = L[iAval];
      const resp = normaliza(pega(iResp));
      if (resp.startsWith("SIM")) ja.situacao = "sim";
      else if (resp.startsWith("NAO")) ja.situacao = "nao";
      else if (normaliza(pega(iJa)).startsWith("SIM") && ja.situacao === "novo") ja.situacao = "contatado";
    }
  });
  return achados;
}
$("impLeArq") && ($("impLeArq").onchange = async () => {
  const alvo = $("impLePreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const wb = await lerArquivo($("impLeArq"));
    const achados = extraiLeads(wb);
    const lista = Object.values(achados);
    if (!lista.length) {
      alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não reconheci o formato. ` +
        `Esperava uma coluna ESTABELECIMENTO / PROFISSIONAL ou NOME DO DENTISTA.</p>`;
      return;
    }
    const porCidade = {};
    lista.forEach(l => porCidade[l.cidade || "sem cidade"] = (porCidade[l.cidade || "sem cidade"] || 0) + 1);
    const jaTem = new Set(estado.leads.map(l => l.id));
    const novos = lista.filter(l => !jaTem.has(l.id)).length;
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>Cidade</th><th class="n">Contatos</th></tr></thead><tbody>` +
      Object.keys(porCidade).sort().map(c => `<tr><td class="nome-prof">${esc(c)}</td><td class="n">${porCidade[c]}</td></tr>`).join("") +
      `<tr><td class="nome-prof">Total</td><td class="n">${lista.length}</td></tr></tbody></table></div>` +
      `<p class="pe" style="margin:12px 0">${novos} novos e ${lista.length - novos} já existentes. ` +
      `Os que já existem têm os dados de cadastro atualizados, mas a situação e o histórico são preservados.</p>` +
      `<button class="btn-primario" id="impLeOk">Gravar ${lista.length} contatos</button>`;
    $("impLeOk").onclick = () => gravaLeads(lista);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});
async function gravaLeads(lista) {
  const btn = $("impLeOk");
  btn.disabled = true;
  const atuais = {};
  estado.leads.forEach(l => atuais[l.id] = l);
  try {
    let lote = writeBatch(db), n = 0, feitos = 0;
    for (const l of lista) {
      const ja = atuais[l.id];
      const dados = ja
        ? { ...l, situacao: ja.situacao || "novo", historico: ja.historico || [] }
        : { ...l, criadoPor: estado.email, criadoEm: new Date().toISOString() };
      lote.set(doc(db, "leads", l.id), dados);
      feitos++;
      if (++n >= 400) { await lote.commit(); lote = writeBatch(db); n = 0; btn.textContent = `Gravando ${feitos}...`; }
    }
    if (n) await lote.commit();
    btn.textContent = "Importado";
    toast(`${feitos} contatos na base de prospecção`);
  } catch (e) {
    btn.disabled = false; btn.textContent = "Tentar de novo";
    toast(e.code === "permission-denied" ? "Sem permissão para gravar" : "Falhou ao gravar");
  }
}
