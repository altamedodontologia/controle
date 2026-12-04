// Controle da equipe — Altamed Odontologia
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot, getDoc }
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
  email: null, nome: null, admin: false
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

const VIEWS = [["t-painel","v-painel"],["t-lanc","v-lanc"],["t-listas","v-listas"],["t-equipe","v-equipe"]];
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
