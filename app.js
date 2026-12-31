// Controle da equipe — Altamed Odontologia
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  setPersistence, browserLocalPersistence, signOut, onAuthStateChanged,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail,
  sendEmailVerification }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot, getDoc, getDocs,
  writeBatch, query, where, runTransaction }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyB0bEvmLv38AnRjLG0EHPFjq-k174q5kcA",
  /* Tem de ser este domínio. O cliente OAuth do projeto só tem o handler
     do firebaseapp.com registrado como URI de redirecionamento autorizada;
     apontar para o web.app devolve redirect_uri_mismatch no login do Google.
     Quando o sistema for servido pelo Firebase Hosting, use o endereço
     https://altamed-odontologia-f5fd9.firebaseapp.com/ para que o login
     fique no mesmo domínio da página. */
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
/* ===== OS DONOS DO SISTEMA MORAM NO BANCO =====
   A lista de e-mails saiu daqui. Ela fica em `config/donos`, que a equipe lê e
   só a conta dona escreve. Dois motivos:

   1. este arquivo é servido em endereço público, nos dois canais, então a
      lista de endereços pessoais estava à vista de qualquer pessoa que abrisse
      o código da página;
   2. trocar, incluir ou tirar um dono virou uma edição no banco, sem publicar
      versão nova do sistema.

   A AUTORIDADE DE VERDADE CONTINUA NAS REGRAS DO FIRESTORE, onde `dona()` tem
   a sua própria lista. O que está aqui decide o que a TELA mostra, nada mais:
   mesmo que alguém altere esta lista no navegador, o banco recusa o que a
   pessoa não pode fazer. As duas precisam combinar, como antes.

   A leitura acontece no login, antes de decidir quem entra, porque a conta
   dona entra mesmo sem registro na coleção `equipe`. */
let DONOS = [];
let CONTA_ORIGINAL = "";
const ehDonoAgora = email => DONOS.includes(String(email || "").toLowerCase());

/* devolve false quando não deu para ler a lista. Quem chama precisa saber a
   diferença entre "não é dono" e "não consegui descobrir", senão um erro de
   leitura tranca a dona para fora do próprio sistema sem explicar por quê. */
async function carregaDonos() {
  try {
    const d = await getDoc(doc(db, "config", "donos"));
    if (!d.exists()) return false;
    const x = d.data() || {};
    const lista = Array.isArray(x.emails) ? x.emails : [];
    DONOS = lista.map(e => String(e || "").trim().toLowerCase()).filter(Boolean);
    CONTA_ORIGINAL = String(x.original || DONOS[0] || "").trim().toLowerCase();
    return DONOS.length > 0;
  } catch (e) { return false; }
}
/* Alterar usuários é uma permissão à parte, gravada na ficha de cada
   pessoa. Ter senha de gestão libera o resto do sistema, não a criação
   e a remoção de usuários. Só a conta dona concede essa permissão. */
const podeEquipe = () => estado.dono === true || estado.gerencia === true;

const estado = {
  ano: hoje.getFullYear(), mes: hoje.getMonth() + 1,
  profs: [], agenda: {}, listas: [], acesso: [],
  email: null, nome: null, admin: false,
  precos: [], precosCarregado: false,
  leads: [], leadsCarregado: false,
  recup: [], recupCarregado: false, recupResolvidos: false,
  pacientes: [], pacientesCarregado: false,
  contratos: [], contratosCarregado: false, contratoEditando: null,
  fin: [], finCarregado: false, financeiro: false, dono: false,
  lim: [], limCarregado: false,
  aud: [], audCarregado: false, equipeAdmin: false, gerencia: false,
  sd: null, sdCarregado: false,
  orc: [], orcCarregado: false, prot: [], protCarregado: false, est: [], estCarregado: false, ret2: [], ret2Carregado: false, esAba: "est",
  tar: [], tarCarregado: false, agd: [], ret: [], retCarregado: false,
  base: [], baseCarregado: false, baseEdit: null,
  /* decisões sobre o histórico antigo: vínculo por registro de origem e
     recusa por par de origem e paciente */
  vinculos: {}, descartes: {}, vincCarregado: false, legadoAberto: null,
  /* basePronta: a lista do cadastro JÁ CHEGOU do banco, mesmo que venha vazia.
     Sem esta bandeira o app usava "base.length === 0" como se fosse "ainda
     está carregando", e numa clínica com o cadastro realmente vazio a recepção
     nunca conseguia cadastrar pelo cartão. Medido no navegador. */
  basePronta: false, baseErro: "",
  retRegras: {},
  com: [], comCarregado: false, pctCom: {}, pctCarregado: false,
  aprov: {}, aprovCarregado: false,
  cat: [], catCarregado: false,
  planos: [], planosCarregado: false, plAberto: null, plEsp: "", plPadrao: null,
  consultas: {}, consultasCarregado: false,
  /* evol: o histórico ANTIGO, por chave de CPF ou de nome, só leitura.
     evolNova: um documento por evolução, identificado por pid. */
  evol: {}, evolNova: [], evolCarregado: false,
  procs: [], procsCarregado: false,
  odo: {}, odoCarregado: false,
  compromissos: [], agCarregado: false,
  contatos: [], contatosCarregado: false,
  marca: null, marcaCarregada: false,
  exames: [], examesCarregado: false
};

const $ = id => document.getElementById(id);

/* ===================== registro de auditoria =====================
   Grava o que foi feito de relevante no sistema: remoções, mudanças de
   usuário e importações. Só a conta dona lê. Ninguém edita nem apaga,
   nem a dona: as regras do Firestore recusam update e delete. */
async function registra(acao, alvo, detalhe) {
  try {
    const id = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
    await setDoc(doc(db, "auditoria", id), {
      id, acao, alvo: String(alvo || ""), detalhe: String(detalhe || ""),
      por: estado.email || "", porNome: estado.nome || "",
      em: new Date().toISOString()
    });
  } catch (e) { /* o registro nunca pode travar a operação */ }
}
/* tudo que vem de importação ou de digitação passa por aqui antes de virar HTML:
   um nome com < ou aspas quebraria a tela, ou pior */
const esc = s => String(s ?? "").replace(/[&<>"']/g,
  c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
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
const ehCelular = () =>
  /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(navigator.userAgent || "");
const ehNavegadorDeApp = () =>
  /FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat|Twitter|LinkedInApp|MicroMessenger/i.test(navigator.userAgent || "");

function provedorGoogle() {
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: "select_account" });
  return p;
}

const CHAVE_RED = "altamed:voltando-do-google";
/* A persistência é definida na carga da página, nunca dentro do clique.
   Qualquer await antes de abrir a janela do Google encerra o gesto do toque,
   e o Safari do iPhone bloqueia a janela. Foi o que derrubou o login no celular. */
setPersistence(auth, browserLocalPersistence).catch(() => {});

$("btnEntrar").onclick = async () => {
  if (travado) return;
  $("avisoLogin").hidden = true;
  if (ehNavegadorDeApp()) {
    $("avisoLogin").innerHTML = "O Google não permite login dentro do navegador do WhatsApp " +
      "ou do Instagram. Toque nos três pontinhos e escolha <strong>Abrir no Chrome</strong> " +
      "ou <strong>Abrir no Safari</strong>, e entre por lá.";
    $("avisoLogin").hidden = false;
    return;
  }
  const btn = $("btnEntrar");
  /* A janela do Google precisa abrir no mesmo instante do toque. Nada de await
     antes desta linha. O redirect fica como último recurso: no Safari do iPhone
     e no Chrome do Android com cookies de terceiros bloqueados ele volta para cá
     sem sessão, porque o endereço do sistema e o authDomain são domínios diferentes. */
  const indo = signInWithPopup(auth, provedorGoogle());
  btn.disabled = true;
  try {
    await indo;
    return;
  } catch (e) {
    const cod = e && e.code || "";
    if (cod === "auth/popup-closed-by-user" || cod === "auth/cancelled-popup-request" ||
        cod === "auth/user-cancelled") return;
    /* No celular o redirect NÃO é saída. O endereço do sistema e o authDomain do
       Firebase são domínios diferentes, e o Safari e o Chrome do celular separam o
       armazenamento entre domínios: a volta do Google cai numa tela de erro em
       inglês, "missing initial state". Em vez disso, explicamos o que destravar. */
    if (ehCelular()) { avisaPopup(); return; }
    try {
      sessionStorage.setItem(CHAVE_RED, "1");
      await signInWithRedirect(auth, provedorGoogle());
    } catch (e2) {
      try { sessionStorage.removeItem(CHAVE_RED); } catch (e3) {}
      $("avisoLogin").textContent = "Não consegui entrar: " + (cod || e.message);
      $("avisoLogin").hidden = false;
    }
  } finally {
    /* mesmo motivo do botão de senha */
    btn.disabled = false;
  }
};

function avisaPopup() {
  $("avisoLogin").innerHTML = "Este navegador bloqueou a janela do Google. " +
    "<strong>No iPhone:</strong> Ajustes, Safari, desligue <strong>Bloquear Pop-ups</strong>. " +
    "<strong>No Android:</strong> menu do Chrome, Configurações do site, " +
    "libere <strong>Pop-ups e redirecionamentos</strong>. " +
    "Depois volte aqui e toque de novo em Entrar com a conta Google.";
  $("avisoLogin").hidden = false;
  $("btnEntrar").disabled = false;
}

getRedirectResult(auth).then(res => {
  let voltando = null;
  try { voltando = sessionStorage.getItem(CHAVE_RED); sessionStorage.removeItem(CHAVE_RED); } catch (e) {}
  if (res && res.user) return;
  if (!voltando) return;
  avisaPopup();
}).catch(e => {
  try { sessionStorage.removeItem(CHAVE_RED); } catch (e2) {}
  if (!e || !e.code) return;
  $("avisoLogin").textContent = "Não consegui entrar: " + e.code;
  $("avisoLogin").hidden = false;
  $("btnEntrar").disabled = false;
});
/* ---------- entrada por e-mail e senha ----------
   O login do Google depende de uma janela pop-up, e o Safari e o Chrome do
   celular bloqueiam ela. Esta entrada não depende de pop-up nem de outro
   domínio, então funciona em qualquer aparelho. Criar a senha só cria a conta:
   ver qualquer dado continua dependendo do e-mail estar liberado em Equipe. */

const ERROS_SENHA = {
  "auth/invalid-email": "Esse e-mail não parece válido.",
  "auth/invalid-credential": "E-mail ou senha não conferem. Se ainda não tem senha, toque em Criar minha senha.",
  "auth/wrong-password": "Senha incorreta.",
  "auth/user-not-found": "Ainda não existe senha para esse e-mail. Toque em Criar minha senha.",
  "auth/too-many-requests": "Muitas tentativas seguidas. Espere alguns minutos e tente de novo.",
  "auth/email-already-in-use": "Esse e-mail já tem senha. Toque em Entrar, ou em Esqueci a senha.",
  "auth/weak-password": "A senha precisa de pelo menos 6 caracteres.",
  "auth/network-request-failed": "Sem conexão. Confira a internet e tente de novo.",
};
const diz = (txt, html) => {
  const a = $("avisoLogin");
  a[html ? "innerHTML" : "textContent"] = txt;
  a.hidden = false;
};
const erroSenha = e => ERROS_SENHA[e && e.code] || ("Não consegui entrar: " + (e?.code || e?.message || ""));

function camposLogin() {
  const email = $("loginEmail").value.trim();
  const senha = $("loginSenha").value;
  if (!email) { diz("Escreva o seu e-mail."); return null; }
  if (senha.length < 6) { diz("A senha precisa de pelo menos 6 caracteres."); return null; }
  return { email, senha };
}

$("formSenha").onsubmit = async ev => {
  ev.preventDefault();
  if (travado) return;
  $("avisoLogin").hidden = true;
  const c = camposLogin();
  if (!c) return;
  const b = $("btnSenha");
  b.disabled = true;
  /* O botão volta a funcionar nos DOIS caminhos. Reabilitar só no erro deixava
     o botão travado para sempre quando o login dava certo: ninguém percebia,
     porque a tela de login some em seguida, até a pessoa clicar em Sair. Aí a
     tela voltava com o botão Entrar morto, e só recarregar resolvia. */
  try { await signInWithEmailAndPassword(auth, c.email, c.senha); }
  catch (e) { diz(erroSenha(e)); }
  finally { b.disabled = false; }
};

$("btnCriar").onclick = async () => {
  if (travado) return;
  $("avisoLogin").hidden = true;
  const c = camposLogin();
  if (!c) return;
  const b = $("btnCriar"); b.disabled = true;
  try {
    const cred = await createUserWithEmailAndPassword(auth, c.email, c.senha);
    /* Sem este envio a conta nasce com o e-mail nao verificado, e a regra do
       banco exige verificado para qualquer leitura. A pessoa entrava e nao
       conseguia ler nem o proprio registro na equipe. */
    await sendEmailVerification(cred.user);
  } catch (e) { diz(erroSenha(e)); }
  b.disabled = false;
};

/* Mostrar e ocultar a senha. Ajuda principalmente no celular, onde o erro de
   digitacao e comum e a pessoa nao tem como conferir o que escreveu. */
function mostraSenha(mostrar) {
  const i = $("loginSenha"), b = $("verSenha");
  if (!i || !b) return;
  i.type = mostrar ? "text" : "password";
  b.setAttribute("aria-pressed", String(mostrar));
  b.setAttribute("aria-label", mostrar ? "Ocultar senha" : "Mostrar senha");
  b.title = mostrar ? "Ocultar senha" : "Mostrar senha";
}
if ($("verSenha")) $("verSenha").onclick = () => {
  const i = $("loginSenha");
  mostraSenha(i.type === "password");
  i.focus();
  /* trocar o tipo joga o cursor para o comeco; devolve para o fim */
  try { const n = i.value.length; i.setSelectionRange(n, n); } catch (e) {}
};

$("btnSairVerifica").onclick = ev => sai(ev.currentTarget);

$("btnReenviar").onclick = async () => {
  const u = auth.currentUser;
  const av = $("avisoVerifica");
  av.hidden = false;
  if (!u) { av.textContent = "Entre de novo para eu reenviar."; return; }
  try { await sendEmailVerification(u); av.textContent = "Mandei de novo. Confira a caixa de entrada e o lixo eletrônico."; }
  catch (e) { av.textContent = e?.code === "auth/too-many-requests"
    ? "Muitos envios seguidos. Espere alguns minutos."
    : "Não consegui reenviar agora."; }
};

$("btnJaVerifiquei").onclick = async () => {
  const u = auth.currentUser;
  const av = $("avisoVerifica");
  av.hidden = false; av.textContent = "Conferindo...";
  if (!u) { av.textContent = "Entre de novo."; return; }
  try {
    await u.reload();
    if (auth.currentUser && auth.currentUser.emailVerified) {
      await auth.currentUser.getIdToken(true);
      location.reload();
    } else av.textContent = "Ainda não vejo a confirmação. Abra o link do e-mail e toque aqui de novo.";
  } catch (e) { av.textContent = "Não consegui conferir agora. Tente daqui a pouco."; }
};

$("btnEsqueci").onclick = async () => {
  if (travado) return;
  $("avisoLogin").hidden = true;
  const email = $("loginEmail").value.trim();
  if (!email) { diz("Escreva o seu e-mail primeiro, aí eu mando o link de nova senha."); return; }
  try {
    await sendPasswordResetEmail(auth, email);
    diz("Mandei um link para <strong>" + esc(email) + "</strong>. Confira a caixa de entrada e o lixo eletrônico.", true);
  } catch (e) { diz(erroSenha(e)); }
};

/* Sair da conta. A página só recarrega DEPOIS que o signOut der certo. Se ele
   falhar, a pessoa continua conectada: o aviso diz isso e o botão volta a
   funcionar. Recarregar numa falha seria pior do que não sair, porque a tela
   voltaria para dentro do sistema e a pessoa iria embora achando que saiu. */
function avisaSaida(texto, acao) {
  const a = document.getElementById("avisoSaida");
  if (!a) return;
  a.textContent = "";
  const p = document.createElement("div");
  p.textContent = texto;
  a.appendChild(p);
  if (acao) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = acao.rotulo;
    b.style.cssText = "margin-top:10px;padding:8px 14px;border:0;border-radius:8px;"
      + "background:#fff;color:#B3261E;font:600 14px/1 Poppins,system-ui,sans-serif;cursor:pointer";
    b.onclick = acao.aoClicar;
    a.appendChild(b);
  }
  a.hidden = false;
}
/* Trava a página: nada de entrar de novo aqui até recarregar. Usada quando o
   aviso entre abas E o recado falharam, ou seja, quando não há como registrar
   nem comunicar o que aconteceu. Entrar de novo nesta mesma página deixaria a
   pessoa dentro do sistema com os ouvintes mortos da sessão anterior. */
function trancaPagina(motivo) {
  travado = true;
  ["btnSenha", "btnEntrar", "btnCriar", "btnEsqueci"].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.disabled = true;
  });
  escondeClinico();
  avisaSaida(motivo, { rotulo: "Recarregar a página", aoClicar: () => location.reload() });
}
/* Confirma, de fato, que esta aba saiu. Não basta o signOut não dar erro: o que
   vale é auth.currentUser ter ficado nulo. */
async function confirmaSaidaLocal() {
  try { await signOut(auth); } catch (e) {}
  return !auth.currentUser;
}
async function tentaSairDeNovo() {
  avisaSaida("Tentando encerrar a sessão nesta aba...");
  saindo = true;
  if (await confirmaSaidaLocal()) { encerrou(false); return; }
  saindo = false;
  avisaSaida("Ainda NÃO consegui confirmar a saída nesta aba. Os dados continuam ocultos.",
    { rotulo: "Tentar sair de novo", aoClicar: tentaSairDeNovo });
}
/* Tira da tela o que é de paciente. Roda ANTES de qualquer espera, para não
   existir janela nenhuma com prontuário na tela depois que a sessão caiu. */
function escondeClinico() {
  const app = document.getElementById("app");
  if (app) app.hidden = true;
  const cx = document.getElementById("fiAberta");
  if (cx) { cx.innerHTML = ""; cx.hidden = true; }
  const busca = document.getElementById("fqBusca");
  if (busca) busca.value = "";
}
/* Recado que precisa sobreviver à recarga. */
function guardaRecado(texto) {
  try { sessionStorage.setItem("altamed:recado", texto); return true; }
  catch (e) { return false; }
}
function mostraRecadoGuardado() {
  try {
    const t = sessionStorage.getItem("altamed:recado");
    if (!t) return;
    sessionStorage.removeItem("altamed:recado");
    avisaSaida(t);
  } catch (e) {}
}
async function sai(botao) {
  const a = document.getElementById("avisoSaida");
  if (a) a.hidden = true;
  if (botao) botao.disabled = true;
  /* Enquanto isto estiver de pé, o observador não recarrega nem avisa: quem
     cuida deste caminho é o próprio sai(), depois do await. Sem a trava, o
     observador disparava com usuário nulo e recarregava ANTES de o signOut
     resolver, e o aviso para as outras abas acabava escrito depois do
     location.reload(), no desmonte da página. */
  saindo = true;
  try {
    await signOut(auth);
  } catch (e) {
    saindo = false;
    avisaSaida("Não consegui encerrar a sessão (" + (e && e.code || "falha de conexão")
      + "). Você CONTINUA conectado. Toque em Sair de novo.");
    if (botao) botao.disabled = false;
    return;
  }
  /* Aqui o Firebase já apagou a sessão guardada, então é seguro avisar as
     outras abas e recarregar. */
  encerrou(true);
}
/* Chega só nas OUTRAS abas da mesma origem. A ordem aqui importa: esconder
   antes de esperar, confirmar que esta aba saiu de verdade, e só então
   recarregar, sem avisar de volta. */
window.addEventListener("storage", async ev => {
  if (ev.key !== "altamed:saiu" || !teveUsuario || recarregando) return;
  escondeClinico();
  saindo = true;
  if (!(await confirmaSaidaLocal())) {
    /* A sessão desta aba NÃO caiu. Recarregar aqui seria tratar falha como
       sucesso: a página voltaria, leria a sessão guardada e, se ela ainda
       estivesse de pé por qualquer motivo, a pessoa voltaria para dentro do
       sistema achando que tinha saído. Então os dados ficam ocultos, o aviso
       diz que a saída não foi confirmada, e fica o botão de tentar de novo. */
    saindo = false;
    avisaSaida("Você saiu em outra aba, mas NÃO consegui confirmar a saída nesta. "
      + "Os dados foram ocultados por segurança.",
      { rotulo: "Tentar sair de novo", aoClicar: tentaSairDeNovo });
    return;
  }
  encerrou(false);
});
$("btnSair").onclick = ev => sai(ev.currentTarget);
$("btnSairBloqueio").onclick = ev => sai(ev.currentTarget);

/* ===== RECOLHER O MENU LATERAL =====
   Vale em todas as telas do sistema. Recolhido, o menu passa de 238px para
   60px e devolve a largura ao conteúdo, que é o que falta para as tabelas
   largas caberem sem rolagem. A escolha fica no navegador de quem usa, então
   cada pessoa e cada aparelho guardam a sua, e nada disso vai para o banco.
   Se o navegador recusar o armazenamento, em aba anônima por exemplo, o menu
   simplesmente volta aberto na próxima visita: nada quebra. */
const CHAVE_MENU = "altamed:menu-recolhido";
function aplicaMenu(recolhido) {
  const app = $("app"), b = $("btnMenu");
  if (app) app.classList.toggle("menu-recolhido", !!recolhido);
  if (b) {
    b.setAttribute("aria-expanded", recolhido ? "false" : "true");
    const t = recolhido ? "Abrir o menu" : "Recolher o menu";
    b.title = t;
    const s = b.querySelector(".sr");
    if (s) s.textContent = t;
  }
}
function leMenuGuardado() {
  try { return localStorage.getItem(CHAVE_MENU) === "1"; } catch (e) { return false; }
}
/* com o menu recolhido sobra só o ícone, então cada aba ganha o próprio nome
   no title: lido do rótulo que já existe, para não haver duas fontes do mesmo
   texto e uma delas envelhecer */
document.querySelectorAll(".abas .aba").forEach(b => {
  const s = b.querySelector("span");
  const t = s ? (s.textContent || "").trim() : "";
  if (t && !b.title) b.title = t;
});
aplicaMenu(leMenuGuardado());
if ($("btnMenu")) $("btnMenu").onclick = () => {
  const novo = !$("app").classList.contains("menu-recolhido");
  aplicaMenu(novo);
  try { localStorage.setItem(CHAVE_MENU, novo ? "1" : "0"); } catch (e) { }
};

/* Uma sessão que existiu e terminou recarrega a página, e avisa as outras
   abas. A recarga mora aqui, e não só no botão, porque a sessão também cai sem
   clique nenhum: token revogado, token expirado, ou saída feita noutra aba.
   Medido no emulador: sair numa aba NÃO derruba sozinho a sessão das outras
   abas abertas, nem depois de 25 segundos, e a outra aba continuava dentro do
   sistema, com o prontuário na tela e com o banco ainda aceitando leitura em
   nome dela. Daí o aviso pelo localStorage.
   teveUsuario impede o laço: no primeiro carregamento, sem ninguém logado, o
   observador dispara com usuário nulo e aqui não recarrega nada.
   saindo evita que o observador atropele uma saída em andamento. */
let teveUsuario = false;
let recarregando = false;
let saindo = false;
let travado = false;
function encerrou(avisarOutrasAbas) {
  if (recarregando) return;
  recarregando = true;
  let sinalizou = true;
  if (avisarOutrasAbas) {
    /* O aviso é gravado AGORA, de forma síncrona, enquanto esta página ainda
       está viva. Depois do location.reload() não há garantia de que o resto
       deste trecho chegue a rodar. */
    try { localStorage.setItem("altamed:saiu", String(Date.now())); }
    catch (e) { sinalizou = false; }
  }
  if (!sinalizou) {
    /* Não dá para afirmar que as outras abas saíram, então não se afirma. */
    const recado = "Você saiu nesta aba, mas NÃO consegui avisar as outras abas abertas. "
      + "Saia nelas também, ou feche-as.";
    if (!guardaRecado(recado)) {
      /* Nem o recado dá para guardar: os dois armazenamentos falharam. Não dá
         para avisar as outras abas nem para a mensagem sobreviver a uma
         recarga. Então a página não recarrega E não aceita login novo até ser
         recarregada à mão: entrar de novo aqui deixaria a pessoa dentro do
         sistema com os ouvintes mortos da sessão anterior. */
      recarregando = false;
      trancaPagina(recado + " Esta página fica travada até você recarregar.");
      return;
    }
  }
  location.reload();
}

onAuthStateChanged(auth, async user => {
  if (!user) {
    $("telaLogin").hidden = false; $("telaBloqueio").hidden = true;
    $("telaVerifica").hidden = true; $("app").hidden = true;
    mostraSenha(false);
    mostraRecadoGuardado();
    if (teveUsuario && !saindo) encerrou(true);
    return;
  }
  teveUsuario = true;
  estado.email = (user.email || "").toLowerCase();
  estado.nome = user.displayName || estado.email;
  estado.admin = false;

  /* Conta de senha nasce com o e-mail nao verificado, e logado() nas regras do
     banco exige verificado. Antes deste portao a pessoa entrava e caia na tela
     de acesso nao liberado, porque nem o proprio registro em equipe ela
     conseguia ler. */
  const temSenha = (user.providerData || []).some(p => p.providerId === "password");
  if (temSenha && !user.emailVerified) { try { await user.reload(); } catch (e) {} }
  if (temSenha && !(auth.currentUser && auth.currentUser.emailVerified)) {
    $("emailVerifica").textContent = estado.email;
    $("telaLogin").hidden = true; $("telaBloqueio").hidden = true;
    $("telaVerifica").hidden = false; $("app").hidden = true;
    return;
  }
  /* O email_verified viaja dentro do token, que fica em cache por ate uma
     hora. Quem acabou de confirmar continua carregando o token antigo, que diz
     que nao confirmou, e o banco recusa tudo. Renovar a forca resolve. */
  if (temSenha) { try { await user.getIdToken(true); } catch (e) {} }

  let liberado = false;
  /* A conta dona nunca pode ficar de fora. Ela entra mesmo sem registro na
     lista da equipe, senao um cadastro apagado por engano, ou um e-mail novo
     que ainda nao foi incluido, tranca a dona para fora do proprio sistema.
     As regras do Firestore ja tratam a fundadora da mesma forma. */
  /* a lista vem do banco antes de decidir quem entra. `temLista` separa "não é
     dono" de "não consegui ler": sem essa diferença, uma falha de leitura
     tranca a conta dona para fora e a tela diz que ela não tem acesso. */
  const temLista = await carregaDonos();
  const ehDono = ehDonoAgora(estado.email);
  try {
    const d = await getDoc(doc(db, "equipe", estado.email));
    /* Desativado perde o acesso pelas regras do banco. Sem conferir aqui, a
       pessoa entraria num sistema que nao carrega nada e pareceria defeito. */
    /* d.data() e undefined quando o cadastro nao existe, e a conta dona nao
       esta na colecao equipe: ler .desativado direto dele lancava excecao,
       caia no catch e deixava estado.gerencia falso para ela. */
    const ficha = d.exists() ? (d.data() || {}) : null;
    liberado = !!ficha && ficha.desativado !== true;
    estado.admin = liberado && ficha.admin === true;
    estado.financeiro = liberado && ficha.financeiro === true;
    estado.gerencia = liberado && ficha.gerencia === true;
    /* O nome da pessoa vem do cadastro da equipe quando a conta não tem nome
       próprio. Quem entra com e-mail e senha costuma não ter: aí o sistema
       escrevia o endereço inteiro em todo campo de responsável, que no celular
       não cabe na caixa e, em relatório, fica estranho de ler. O endereço
       continua sendo a identidade; isto é só o nome que aparece. */
    if (liberado && !((auth.currentUser || {}).displayName || "").trim()) {
      const n = String((ficha && ficha.nome) || "").trim();
      if (n) estado.nome = n;
    }
  } catch (e) { liberado = false; }
  if (ehDono) liberado = true;

  if (!liberado) {
    $("emailBloqueado").textContent = estado.email +
      /* a pessoa precisa saber se foi recusada ou se o sistema não conseguiu
         descobrir quem ela é: são problemas diferentes, com saídas diferentes */
      (temLista ? "" : " — e não consegui ler a lista de donos em config/donos");
    $("telaLogin").hidden = true; $("telaBloqueio").hidden = false;
    $("telaVerifica").hidden = true; $("app").hidden = true;
    return;
  }
  $("telaLogin").hidden = true; $("telaBloqueio").hidden = true;
  $("telaVerifica").hidden = true; $("app").hidden = false;
  $("quem").textContent = (estado.nome || "").split(" ")[0];
  $("blocoNovoContrato").hidden = !estado.admin;
  estado.dono = ehDonoAgora(estado.email);
  estado.contaOriginal = !!CONTA_ORIGINAL && estado.email === CONTA_ORIGINAL;
  estado.equipeAdmin = podeEquipe();
  ligaPonte();
  if (estado.dono) { estado.admin = true; estado.financeiro = true; }
  /* A aba Equipe aparece só para quem tem gestão, nunca para o nível de
     lançamento. Mas ver não é alterar: criar, mudar e remover usuários
     fica restrito às contas em GESTORES_EQUIPE, e para os demais a aba
     abre em modo leitura. */
  $("s-equipe").hidden = !estado.admin;
  $("s-fin").hidden = !estado.financeiro;
  $("s-rel").hidden = !(estado.admin || estado.financeiro);
  $("s-aud").hidden = !estado.contaOriginal;
  $("s-planos").hidden = !estado.admin;
  $("s-bkp").hidden = !estado.contaOriginal;
  $("s-imp").hidden = !estado.dono;
  /* o mapa do Simples Dental fala de permissoes e de estrutura, entao fica
     com quem tem senha de gestao, igual a aba Equipe */
  $("s-sd").hidden = !estado.admin;
  /* A aba Percentuais depende de uma lista que mora no banco e so chega depois
     do login, entao a visibilidade e aplicada aqui e de novo quando a lista
     carrega. Sem isso o Leandro e o Rubens so veriam a aba depois de passar
     pela aba Clinica, que e o que dispara o carregamento. */
  carregaAprov();
  aplicaAbaPercentuais();
  if ($("blocoNovoUsuario")) $("blocoNovoUsuario").hidden = !estado.equipeAdmin;
  if ($("avisoEquipeLeitura")) $("avisoEquipeLeitura").hidden = estado.equipeAdmin;

  /* apagar uma base inteira de uma vez é só da conta dona */
  document.querySelectorAll("button.zerar, #limZerar").forEach(b => { b.hidden = !estado.dono; });
  if ($("avisoLimZerar")) $("avisoLimZerar").hidden = !estado.dono;
  $("blocoImpFin").hidden = !estado.financeiro;
  if (!estado.admin) ["impAgArq","impPrArq","impLeArq","impRcArq"].forEach(x => {
    const el = $(x); if (el) el.closest(".bloco").hidden = true;
  });
  if (!estado.financeiro && !$("v-fin").hidden) abre("t-painel");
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

const VIEWS = [["t-painel","v-painel"],["t-lanc","v-lanc"],["t-pac","v-pac"],
  ["t-agenda","v-agenda"],["t-listas","v-listas"],
  ["t-crm","v-dent"],["t-clinica","v-clinica"],["t-estoque","v-estoque"],
  ["t-contratos","v-contratos"],["t-precos","v-precos"],
  ["t-config","v-config"]];

/* Duas abas guardam várias telas dentro de si. Pacientes junta tudo que é
   da pessoa e Configurações junta o que é de gestão. São subabas da mesma
   tela, não abas soltas na barra de cima, que é por onde a equipe
   trabalha o dia todo e por isso precisa ficar curta. */
const GRUPOS = {
  "v-pac": [["s-ficha", "v-ficha"], ["s-perdidos", "v-recup"],
            ["s-novos", "v-pacientes"], ["s-limp", "v-limpezas"],
            ["s-base", "v-base"], ["s-ret", "v-ret"]],
  "v-agenda": [["s-agEq", "v-agd-eq"], ["s-agDent", "v-agd-dent"], ["s-agTar", "v-agd-tar"]],
  "v-dent": [["s-prosp", "v-crm"], ["s-exames", "v-exames"]],
  "v-clinica": [["s-vendas", "v-vendas"], ["s-com", "v-com"], ["s-tab", "v-tab"],
               ["s-orc", "v-orc"], ["s-prot", "v-prot"]],
  "v-config": [["s-aud", "v-auditoria"], ["s-equipe", "v-equipe"], ["s-fin", "v-fin"],
               ["s-rel", "v-rel"], ["s-planos", "v-planos"], ["s-pct", "v-pct"], ["s-bkp", "v-bkp"],
               ["s-imp", "v-importar"], ["s-sd", "v-sd"]],
};
const grupoDoBotao = b => Object.keys(GRUPOS).find(g => GRUPOS[g].some(([x]) => x === b));
function abreSub(b) {
  const g = grupoDoBotao(b);
  if (!g) return;
  GRUPOS[g].forEach(([bt, v]) => {
    const sel = bt === b;
    $(bt).setAttribute("aria-selected", sel ? "true" : "false");
    $(v).hidden = !sel;
  });
  try { localStorage.setItem("altamed.sub." + g, b); } catch (e) {}
  render();
}
/* qual subaba abrir: a última usada, se a conta ainda tem acesso a ela,
   senão a primeira liberada do grupo */
function primeiraSub(g) {
  const salva = (() => { try { return localStorage.getItem("altamed.sub." + g); } catch (e) { return null; } })();
  if (salva && GRUPOS[g].some(([b]) => b === salva) && !$(salva).hidden) return salva;
  const livre = GRUPOS[g].find(([b]) => !$(b).hidden);
  return livre ? livre[0] : null;
}
Object.values(GRUPOS).flat().forEach(([b]) => { $(b) && ($(b).onclick = () => abreSub(b)); });
function abre(id) {
  VIEWS.forEach(([t, v]) => {
    const sel = t === id;
    $(t).setAttribute("aria-selected", sel ? "true" : "false");
    $(v).hidden = !sel;
  });
  try { localStorage.setItem("altamed.aba", id); } catch (e) {}
  const grupo = VIEWS.find(([t]) => t === id)?.[1];
  if (grupo && GRUPOS[grupo]) {
    const sub = primeiraSub(grupo);
    if (sub) { abreSub(sub); return; }
  }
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
    const cor = s.p < 15 ? "var(--graf-ok)" : (s.p <= 25 ? "var(--graf-warn)" : "var(--graf-crit)");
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
  $("lancTit").textContent = `Resumo atendimentos mensal · ${MESES[estado.mes - 1]} de ${estado.ano}`;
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
        `<td style="white-space:normal;max-width:200px"><div class="nome-prof" style="font-size:12.5px">` +
        `${esc(x.porNome || x.por || "—")}</div>` +
        `<span class="pill neutro">${esc(dataCurta(x.em))}</span></td>` +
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
    try { await deleteDoc(doc(db, "listas", id)); registra("Removeu lista de trabalho", id, ""); } catch (err) { toast("Não consegui remover"); }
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

/* ===== FUNÇÃO DE ACESSO =====
   O cadastro da equipe sabia o que cada pessoa pode apagar, nao o que ela
   faz. Sem "dentista" como funcao, dar um poder pequeno a alguem virou
   marcar gestao, que da todos os outros junto.
   A regra aqui: a funcao sugere, quem concede confirma, o banco le a
   permissao. Nada le a funcao para decidir acesso, nem aqui nem nas regras,
   entao trocar um rotulo nunca muda sozinho o que alguem alcanca.
   Nesta rodada a funcao, o profissional ligado e as unidades sao gravados e
   mostrados, e as tres permissoes de prontuario sao gravadas sem efeito: so
   passam a valer quando as regras novas estiverem publicadas. Por isso admin,
   gerencia e financeiro ficam de fora deste editor: esses tres a regra ja le
   hoje, e mexer neles aqui mudaria acesso de verdade, o que esta rodada nao
   faz. Eles continuam nos seletores da tabela, com a conta dona. */
const FUNCOES = [
  ["", "— sem função definida —"],
  ["dentista", "Dentista"],
  ["dentista_gestao", "Dentista administrador"],
  ["auxiliar", "Auxiliar"],
  ["radiologia", "Radiologia"],
  ["recepcao", "Recepção"],
  ["financeiro", "Financeiro"],
  ["marketing", "Marketing"],
  ["gestao", "Gestão"],
];
const ROTULO_FUNCAO = Object.fromEntries(FUNCOES);
/* Decisao da clinica, 31/12/2026: escreve no prontuario a administracao, a
   gestao e os dentistas. Auxiliar, radiologia, recepcao e financeiro so
   consultam. Radiologia anexa imagem e laudo sem escrever evolucao, e quem
   escreve evolucao anexa junto. Conferir historico antigo fica com dentistas e
   gestao. */
const SUGERE_FUNCAO = {
  dentista: { clinicoEscrever: true, clinicoAnexa: true, decideLegado: true },
  dentista_gestao: { clinicoEscrever: true, clinicoAnexa: true, decideLegado: true },
  auxiliar: { clinicoEscrever: false, clinicoAnexa: false, decideLegado: false },
  radiologia: { clinicoEscrever: false, clinicoAnexa: true, decideLegado: false },
  recepcao: { clinicoEscrever: false, clinicoAnexa: false, decideLegado: false },
  financeiro: { clinicoEscrever: false, clinicoAnexa: false, decideLegado: false },
  marketing: { clinicoEscrever: false, clinicoAnexa: false, decideLegado: false },
  gestao: { clinicoEscrever: true, clinicoAnexa: true, decideLegado: true },
};
const ROTULO_PERM = {
  clinicoEscrever: "escrever no prontuário",
  clinicoAnexa: "anexar imagem e laudo",
  decideLegado: "conferir histórico antigo",
};
const UNI_EQUIPE = [
  ["", "— não definida —", []],
  ["sjb", "São Joaquim da Barra", ["São Joaquim da Barra"]],
  ["guara", "Guará", ["Guará"]],
  ["ambas", "As duas", ["São Joaquim da Barra", "Guará"]],
];
const chaveUnidades = u => {
  const l = Array.isArray(u) ? u.filter(Boolean) : [];
  if (l.length >= 2) return "ambas";
  if (l.length === 1) return String(l[0]).startsWith("Gua") ? "guara" : "sjb";
  return "";
};
const unidadesDaChave = k => (UNI_EQUIPE.find(u => u[0] === k) || UNI_EQUIPE[0])[2];
const rotuloUnidades = u => {
  const k = chaveUnidades(u);
  return k ? (UNI_EQUIPE.find(x => x[0] === k) || [])[1] : "";
};
/* Sete permissoes, como no desenho: ler, escrever e anexar prontuario,
   conferir historico antigo, financeiro, alterar usuarios e sistema. A conta
   so e contada enquanto nao estiver desativada, porque desativado corta tudo.
   Antes de a funcao estar preenchida nao da para dizer quantas a pessoa tem:
   o sistema de hoje nao guarda as tres de prontuario, e dizer "nao tem" seria
   descrever errado o que acontece hoje, em que qualquer um escreve. Por isso
   a coluna so mostra o numero depois que a funcao foi definida. */
const PERMS_CONTADAS = ["clinicoEscrever", "clinicoAnexa", "decideLegado",
  "financeiro", "gerencia", "admin"];
function contaPermissoes(a) {
  if (!a || a.desativado === true) return 0;
  return 1 + PERMS_CONTADAS.reduce((n, k) => n + (a[k] === true ? 1 : 0), 0);
}
const profPorId = id => estado.profs.find(p => p.id === id) || null;

/* ===================== equipe e acesso ===================== */
function renderAcesso() {
  const t = $("tabAcesso");
  if (!estado.acesso.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Só a gestão tem acesso</strong>` +
      `Libere acima o e-mail de cada pessoa da equipe.</div></td></tr></tbody>`;
    $("acSub").textContent = ""; return;
  }
  t.innerHTML = `<thead><tr><th class="col-nome">E-mail</th><th>Nome</th><th>Função</th><th>Nível</th>` +
    `<th>Altera usuários</th><th>Financeiro</th><th></th></tr></thead><tbody>` +
    estado.acesso.map(a => `<tr><td class="nome-prof col-nome">${esc(a.id)}` +
    (a.desativado === true ? ` <span class="pill crit">desativado</span>` : "") +
    `</td><td>${esc(a.nome || "—")}</td>` +
      /* o controle da funcao fica na coluna da funcao, e nao junto de Desativar
         e Remover: naquela ponta, com a coluna do nome fixa no celular, um
         terceiro botao empurrava o primeiro para debaixo do nome e ele ficava
         fora do alcance do dedo mesmo rolando a tabela ate o fim */
      `<td><div class="cel-funcao">` +
      (estado.dono
        ? `<button class="btn-icone" data-afun="${esc(a.id)}">` +
          (a.funcao && ROTULO_FUNCAO[a.funcao] ? esc(ROTULO_FUNCAO[a.funcao]) : "Definir função") +
          `</button>`
        : (a.funcao && ROTULO_FUNCAO[a.funcao]
            ? `<span class="pill azul">${esc(ROTULO_FUNCAO[a.funcao])}</span>`
            : `<span class="pill neutro">a definir</span>`)) +
      (a.funcao && ROTULO_FUNCAO[a.funcao]
        ? `<span class="conta-perm">${contaPermissoes(a)} de 7 permissões</span>` +
          (profPorId(a.profissionalId)
            ? `<span class="conta-perm">${esc(profPorId(a.profissionalId).nome)}</span>` : "") +
          (rotuloUnidades(a.unidades)
            ? `<span class="conta-perm">${esc(rotuloUnidades(a.unidades))}</span>` : "")
        : "") +
      `</div></td>` +
      `<td>${a.admin === true ? '<span class="pill azul">gestão</span>' : '<span class="pill neutro">lança dados</span>'}</td>` +
      `<td>${estado.dono
          ? `<select data-ager="${esc(a.id)}" aria-label="Pode alterar usuários">` +
            `<option value="nao"${a.gerencia === true ? "" : " selected"}>não</option>` +
            `<option value="sim"${a.gerencia === true ? " selected" : ""}>sim</option></select>`
          : (a.gerencia === true ? '<span class="pill ok">sim</span>' : '<span class="pill neutro">não</span>')}</td>` +
      `<td>${estado.dono
          ? `<select data-afin="${esc(a.id)}" aria-label="Acesso ao financeiro">` +
            `<option value="nao"${a.financeiro === true ? "" : " selected"}>não vê</option>` +
            `<option value="sim"${a.financeiro === true ? " selected" : ""}>vê</option></select>`
          : (a.financeiro === true ? '<span class="pill ok">vê</span>' : '<span class="pill neutro">não vê</span>')}</td>` +
      `<td class="acoes">${podeEquipe()
        ? `<button class="btn-icone" data-adesat="${esc(a.id)}" data-para="${a.desativado === true ? "0" : "1"}">` +
          `${a.desativado === true ? "Reativar" : "Desativar"}</button>` +
          (estado.dono ? ` <button class="btn-icone" data-dela="${esc(a.id)}">Remover</button>` : "")
        : ""}</td></tr>`)
      .join("") + `</tbody>`;
  $("acSub").textContent = estado.acesso.length + " além da gestão";
}
/* ===== editor da funcao =====
   Um painel por pessoa, como na tela que a clinica ja conhece, em vez de mais
   tres colunas numa tabela que ja rolava de lado. Antes de gravar, mostra lado
   a lado o que a pessoa tem hoje e o que a funcao sugere: a escolha precisa
   ser consciente, nao um clique no escuro. */
let acEditando = "";
const achaAcesso = id => estado.acesso.find(x => x.id === id) || null;

function enchePermSelects(reg) {
  const sf = $("acEdFuncao");
  if (sf) {
    sf.innerHTML = "";
    FUNCOES.forEach(([v, r]) => sf.add(new Option(r, v)));
    sf.value = ROTULO_FUNCAO[reg.funcao] ? reg.funcao : "";
  }
  const sp = $("acEdProf");
  if (sp) {
    sp.innerHTML = "";
    sp.add(new Option("— nenhum —", ""));
    estado.profs.forEach(p => sp.add(new Option(p.nome, p.id)));
    sp.value = profPorId(reg.profissionalId) ? reg.profissionalId : "";
  }
  const su = $("acEdUni");
  if (su) {
    su.innerHTML = "";
    UNI_EQUIPE.forEach(([v, r]) => su.add(new Option(r, v)));
    su.value = chaveUnidades(reg.unidades);
  }
}

function mostraSugestaoFuncao() {
  const cx = $("acEdSugestao"), reg = achaAcesso(acEditando);
  if (!cx || !reg) return;
  const f = $("acEdFuncao") ? $("acEdFuncao").value : "";
  if (!f) {
    cx.hidden = false;
    cx.className = "nota-funcao";
    cx.innerHTML = "Sem função definida as permissões do prontuário ficam como " +
      "estão. Escolha uma função para ver o que ela sugere.";
    return;
  }
  const s = SUGERE_FUNCAO[f] || {};
  const linhas = Object.keys(ROTULO_PERM).map(k => {
    const tem = reg[k] === true, vai = s[k] === true;
    const guardado = reg[k] === true || reg[k] === false;
    const hoje = guardado ? (tem ? "tem" : "não tem") : "ainda não registrado";
    return `<li>${esc(ROTULO_PERM[k])}: <strong>${vai ? "sim" : "não"}</strong>` +
      ` <span class="${guardado && tem !== vai ? "muda" : ""}">(hoje: ${hoje})</span></li>`;
  }).join("");
  const prof = $("acEdProf") ? $("acEdProf").value : "";
  const pedeProf = f === "dentista" || f === "dentista_gestao" || f === "radiologia";
  cx.hidden = false;
  cx.className = "nota-funcao";
  cx.innerHTML = `<strong>${esc(ROTULO_FUNCAO[f])}</strong> deixa as permissões ` +
    `do prontuário assim:<ul>${linhas}</ul>` +
    (pedeProf && !prof
      ? `<p class="muda" style="margin:8px 0 0">Esta função atende pacientes. ` +
        `Sem um profissional ligado, a evolução clínica continua pedindo o CRO digitado.</p>`
      : "") +
    `<p style="margin:8px 0 0">Nível de acesso, alteração de usuários e financeiro ` +
    `não mudam aqui. As três acima ficam gravadas e passam a valer quando as ` +
    `regras novas forem publicadas.</p>`;
}

function abreEditorFuncao(id) {
  if (!estado.dono) { toast("Só a conta dona define a função"); return; }
  const reg = achaAcesso(id);
  if (!reg) { toast("Cadastro não encontrado"); return; }
  acEditando = id;
  if ($("acEdQuem")) $("acEdQuem").textContent = reg.nome || reg.id;
  enchePermSelects(reg);
  if ($("acEditor")) {
    $("acEditor").hidden = false;
    $("acEditor").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  mostraSugestaoFuncao();
}

function fechaEditorFuncao() {
  acEditando = "";
  if ($("acEditor")) $("acEditor").hidden = true;
}

document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-afun]");
  if (b) abreEditorFuncao(b.getAttribute("data-afun"));
});
document.addEventListener("change", e => {
  if (acEditando && (e.target === $("acEdFuncao") || e.target === $("acEdProf")))
    mostraSugestaoFuncao();
});
if ($("acEdCancelar")) $("acEdCancelar").onclick = () => fechaEditorFuncao();
if ($("acEdSalvar")) $("acEdSalvar").onclick = async () => {
  if (!estado.dono) { toast("Só a conta dona define a função"); return; }
  const id = acEditando, reg = achaAcesso(id);
  if (!id || !reg) { toast("Cadastro não encontrado"); return; }
  const trava = travaDe("funcao", id);
  if (SALVANDO.has(trava)) return;
  SALVANDO.add(trava);
  if ($("acEdSalvar")) $("acEdSalvar").disabled = true;
  try {
    const f = $("acEdFuncao").value;
    const s = SUGERE_FUNCAO[f] || {};
    const prof = $("acEdProf").value;
    const dados = {
      funcao: f,
      profissionalId: prof,
      unidades: unidadesDaChave($("acEdUni").value),
    };
    /* Sem funcao nao se inventa permissao: o que ja estava gravado fica como
       estava, para limpar o rotulo nunca ser o mesmo que tirar acesso. */
    if (f) Object.keys(ROTULO_PERM).forEach(k => { dados[k] = s[k] === true; });
    await updateDoc(doc(db, "equipe", id), dados);
    await registra("Definiu função", id,
      (f ? ROTULO_FUNCAO[f] : "sem função") +
      (prof && profPorId(prof) ? ", ligada a " + profPorId(prof).nome : "") +
      (rotuloUnidades(dados.unidades) ? ", " + rotuloUnidades(dados.unidades) : ""));
    toast(f ? "Função definida: " + ROTULO_FUNCAO[f] : "Função removida");
    fechaEditorFuncao();
  } catch (err) {
    toast(String(err.code || "").includes("permission")
      ? "O banco recusou. Só a conta dona define a função."
      : "Não consegui salvar: " + err.message);
  } finally {
    SALVANDO.delete(trava);
    if ($("acEdSalvar")) $("acEdSalvar").disabled = false;
  }
};

$("aAdd").onclick = async () => {
  if (!podeEquipe()) { toast("Só as contas autorizadas alteram os usuários"); return; }
  const email = $("aEmail").value.trim().toLowerCase();
  if (!email || !email.includes("@")) { toast("Digite um e-mail válido"); $("aEmail").focus(); return; }
  try {
    const gestao = $("aNivel").value === "gestao";
    const verFin = estado.dono && $("aFin").value === "sim";
    if (!estado.dono && $("aFin").value === "sim") toast("Só a conta dona libera o financeiro");
    await setDoc(doc(db, "equipe", email), {
      id: email, nome: $("aNome").value.trim(), admin: gestao, financeiro: verFin, em: new Date().toISOString()
    });
    $("aEmail").value = ""; $("aNome").value = "";
    registra("Liberou usuário", email,
      (gestao ? "nível gestão" : "nível lançamento") + (verFin ? ", com financeiro" : ""));
    toast(gestao ? "Liberada como gestão" : "Liberada para lançar dados");
  } catch (e) { toast("Não consegui liberar"); }
};
document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-dela]");
  if (!b) return;
  const id = b.getAttribute("data-dela");
  if (b.dataset.confirma === "1") {
    if (!estado.dono) { toast("Só a conta dona apaga cadastro. Use Desativar."); return; }
    try { await deleteDoc(doc(db, "equipe", id)); registra("Removeu usuário", id, ""); }
    catch (err) {
      toast(String(err.code || "").includes("permission")
        ? "O banco recusou. Só a conta dona apaga cadastro."
        : "Não consegui remover");
    }
    return;
  }
  b.dataset.confirma = "1"; b.textContent = "Confirmar";
  setTimeout(() => { if (b.isConnected) { b.dataset.confirma = ""; b.textContent = "Remover"; } }, 4000);
});

/* Desativar corta o acesso na hora e guarda o registro de quem era, que apagar
   jogava fora. A gerencia desliga quem nao tem gerencia; mexer em outra conta
   com gerencia fica com a dona, senao desativar seria a mesma sabotagem que
   apagar era. */
document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-adesat]");
  if (!b) return;
  if (!podeEquipe()) { toast("Só as contas autorizadas alteram os usuários"); return; }
  const id = b.getAttribute("data-adesat"), desligar = b.getAttribute("data-para") === "1";
  try {
    await updateDoc(doc(db, "equipe", id), { desativado: desligar });
    await registra(desligar ? "Desativou usuário" : "Reativou usuário", id, "");
    toast(desligar ? "Acesso cortado" : "Acesso devolvido");
  } catch (err) {
    toast(String(err.code || "").includes("permission")
      ? "O banco recusou. Conta com gerência só a dona desativa."
      : "Não consegui alterar");
  }
});

function renderEquipe() {
  renderAcesso();
  const t = $("tabEquipe");
  if (!estado.profs.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Grade vazia</strong>` +
      `Inclua os profissionais acima.</div></td></tr></tbody>`;
    $("eqSub").textContent = ""; return;
  }
  t.innerHTML = `<thead><tr><th class="col-nome">Profissional</th><th>CRO</th>` +
    `<th>Especialidade</th><th>Unidade</th><th class="n">Agend. no ano</th><th></th></tr></thead><tbody>` +
    estado.profs.map(p => {
      let a = 0;
      for (let m = 1; m <= 12; m++) {
        const d = estado.agenda[chave(estado.ano, m, p.id)]?.dias || {};
        Object.values(d).forEach(v => { a += +v.a || 0; });
      }
      return `<tr><td class="nome-prof col-nome">${esc(p.nome)}</td>` +
        `<td>${p.cro ? esc(p.cro) : '<span class="pill neutro">a preencher</span>'}</td>` +
        `<td>${esc(p.especialidade || "—")}</td><td>${esc(p.unidade || "—")}</td>` +
        `<td class="n">${a || "—"}</td>` +
        `<td class="acoes"><button class="btn-icone" data-editp="${esc(p.id)}">Editar</button> ` +
        `<button class="btn-icone" data-delp="${esc(p.id)}">Remover</button></td></tr>`;
    }).join("") + `</tbody>`;
  $("eqSub").textContent = estado.profs.length + " na grade";
}
/* ===== cadastro do profissional =====
   Acrescentar CRO e especialidade num formulario que so incluia deixaria os
   profissionais que ja existem sem jeito de ganhar um CRO, entao o mesmo
   formulario passou a editar. Em edicao a gravacao e com merge: trocar o CRO
   nao pode apagar a ordem da grade nem a unidade que nao foi tocada. */
let profEditando = "";
function limpaFormProf() {
  profEditando = "";
  ["pNome", "pCro", "pEspec"].forEach(k => { if ($(k)) $(k).value = ""; });
  if ($("pFormTit")) $("pFormTit").textContent = "Incluir profissional na grade";
  if ($("pAdd")) $("pAdd").textContent = "Incluir";
  if ($("pCampoCancelar")) $("pCampoCancelar").hidden = true;
  if ($("pNome")) $("pNome").disabled = false;
}
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-editp]");
  if (!b) return;
  const p = profPorId(b.getAttribute("data-editp"));
  if (!p) { toast("Profissional não encontrado"); return; }
  profEditando = p.id;
  if ($("pNome")) { $("pNome").value = p.nome || ""; $("pNome").disabled = true; }
  if ($("pCro")) $("pCro").value = p.cro || "";
  if ($("pEspec")) $("pEspec").value = p.especialidade || "";
  if ($("pUnidade")) $("pUnidade").value = p.unidade || "São Joaquim da Barra";
  if ($("pFormTit")) $("pFormTit").textContent = "Editar profissional";
  if ($("pAdd")) $("pAdd").textContent = "Salvar";
  if ($("pCampoCancelar")) $("pCampoCancelar").hidden = false;
  if ($("pCro")) { $("pCro").focus(); $("pCro").scrollIntoView({ behavior: "smooth", block: "center" }); }
});
if ($("pCancelar")) $("pCancelar").onclick = () => limpaFormProf();
$("pAdd").onclick = async () => {
  const nome = $("pNome").value.trim();
  if (!nome) { toast("Digite o nome"); $("pNome").focus(); return; }
  if (profEditando && !profPorId(profEditando)) {
    limpaFormProf();
    toast("Esse profissional saiu da grade. O formulário voltou para inclusão.");
    return;
  }
  const editando = profEditando && profPorId(profEditando);
  const id = editando ? profEditando : slug(nome);
  const campos = {
    cro: $("pCro") ? $("pCro").value.trim() : "",
    especialidade: $("pEspec") ? $("pEspec").value.trim() : "",
    unidade: $("pUnidade").value,
  };
  try {
    if (editando) {
      await setDoc(doc(db, "profissionais", id), campos, { merge: true });
      registra("Editou profissional", id,
        (campos.cro ? "CRO " + campos.cro : "sem CRO") +
        (campos.especialidade ? ", " + campos.especialidade : ""));
      toast("Cadastro atualizado");
    } else {
      await setDoc(doc(db, "profissionais", id),
        { id, nome: nome.toUpperCase(), ordem: estado.profs.length + 1, ...campos });
      toast("Incluída na grade");
    }
    limpaFormProf();
  } catch (e) {
    toast(String(e.code || "").includes("permission")
      ? "O banco recusou: seu acesso não altera a grade"
      : (editando ? "Não consegui salvar" : "Não consegui incluir"));
  }
};
document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-delp]");
  if (!b) return;
  const id = b.getAttribute("data-delp");
  if (b.dataset.confirma === "1") {
    try { await deleteDoc(doc(db, "profissionais", id)); registra("Removeu profissional", id, ""); } catch (err) { toast("Não consegui remover"); }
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
  if (!$("v-painel").hidden) { carregaAgenda(); carregaLeads(); renderDiaDeHoje(); renderPainel();
    carregaSD(); renderSD(); }
  if (!$("v-lanc").hidden) renderGrade();
  if (!$("v-listas").hidden) renderListas();
  if (!$("v-precos").hidden) { carregaPrecos(); renderPrecos(); }
  const emDent = !$("v-dent").hidden;
  if (emDent && !$("v-crm").hidden) { carregaLeads(); renderCrm(); }
  if (emDent && !$("v-exames").hidden) { carregaExames(); renderExames(); }
  const emPac = !$("v-pac").hidden;
  if (emPac && !$("v-recup").hidden) { carregaRecup(); renderRecup(); }
  if (emPac && !$("v-limpezas").hidden) { carregaLimpezas(); renderLimpezas(); }
  if (emPac && !$("v-ret").hidden) { carregaRet(); renderRet(); }
  if (emPac && !$("v-base").hidden) { carregaBase(); carregaLimpezas(); renderBase(); }
  const emAg = !$("v-agenda").hidden;
  if (emAg && !$("v-agd-eq").hidden) { carregaLeads(); carregaAgenda(); renderAgenda(); }
  if (emAg && !$("v-agd-dent").hidden) { renderAgd(); }
  if (emAg && !$("v-agd-tar").hidden) { carregaTarefas(); renderTarefas(); }
  if (emPac && !$("v-ficha").hidden) { carregaBase(); carregaConsultas(); carregaEvol(); carregaProcs(); carregaOdo(); carregaLimpezas(); carregaRecup(); carregaContatos(); carregaAlertas(); carregaVinculosLegado();
    if (estado.financeiro) carregaFin(); renderFicha(); }
  if (emPac && !$("v-pacientes").hidden) { carregaPacientes(); renderPacientes(); }
  const emClin = !$("v-clinica").hidden;
  if (emClin && !$("v-vendas").hidden) { carregaOrc(); renderVendas(); }
  if (emClin && !$("v-orc").hidden) { carregaPct(); carregaAprov(); renderAnalise(); }
  if (emClin && !$("v-com").hidden) { carregaCom(); carregaPct(); renderCom(); previaCom(); }
  if (emClin && !$("v-tab").hidden) { carregaCat(); carregaPct(); carregaAprov(); renderCat(); renderAprovadores(); }
  if (!$("v-pct").hidden) { carregaPct(); renderPct(); }
  if (!$("v-planos").hidden) { carregaPlanos(); renderPlanos(); }
  if (!$("v-bkp").hidden) { carregaBkp(); renderBkp(); }
  if (emClin && !$("v-orc").hidden) { carregaOrc(); renderOrc(); }
  if (emClin && !$("v-prot").hidden) { carregaProt(); renderProt(); }
  if (!$("v-estoque").hidden) { carregaEst(); carregaRetiradas(); renderEst(); }
  if (!$("v-contratos").hidden) { carregaContratos(); renderContratos(); }
  const emConfig = !$("v-config").hidden;
  if (emConfig && !$("v-equipe").hidden) renderEquipe();
  if (emConfig && !$("v-fin").hidden && estado.financeiro) { carregaFin(); renderFin(); }
  if (emConfig && !$("v-auditoria").hidden && estado.contaOriginal) { carregaAuditoria(); renderAuditoria(); }
  if (emConfig && !$("v-importar").hidden) carregaExames();
  if (emConfig && !$("v-rel").hidden) { carregaMarca(); carregaExames(); montaSeletoresRel(); montaRelEscolhas(); }
}

/* ===================== início ===================== */
let iniciado = false;
function iniciar() {
  if (iniciado) return;
  iniciado = true;
  montaSeletores();
  ligaClinica();
  ligaVendas();
  ligaCom(); ligaPct(); ligaCat(); carregaCat(); ligaEstoque(); ligaPlanos();
  if ($("bkpGerar")) $("bkpGerar").onclick = () => geraBackup(false);
  if ($("bkpPlan")) $("bkpPlan").onclick = () => geraBackup(true);
  ligaExtras();
  ligaAgenda();
  setTimeout(leHash, 600);
  try {
    const salva = localStorage.getItem("altamed.aba");
    if (salva && VIEWS.some(([t]) => t === salva) && !$(salva).hidden) {
      VIEWS.forEach(([t, v]) => { const sel = t === salva; $(t).setAttribute("aria-selected", sel ? "true" : "false"); $(v).hidden = !sel; });
    }
  } catch (e) {}
  render();

  onSnapshot(collection(db, "profissionais"), snap => {
    estado.profs = snap.docs.map(d => d.data()).filter(p => !ehOculto(p.nome))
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

  /* a lista da equipe serve para todo mundo: é dela que saem os nomes da
     agenda, do responsável da ficha e do resumo do dia no painel. Ver quem
     é da equipe não é o mesmo que poder alterar, e as regras do Firestore
     já separam as duas coisas. */
  onSnapshot(collection(db, "equipe"), snap => {
    /* o id do documento E o e-mail, por construcao, mas a lista lia so o campo
       id de dentro do documento. Cadastro criado fora do formulario do sistema,
       pela importacao ou a mao no Console, nao tem esse campo: a linha aparecia
       com o e-mail em branco e com Remover, Desativar e os seletores de
       gerencia e financeiro todos apontando para lugar nenhum, entao a conta
       existia, dava acesso e nao dava para administrar. */
    estado.acesso = snap.docs.map(d => {
      const x = d.data() || {};
      return { ...x, id: String(x.id || d.id || "") };
    });
    if (!$("v-equipe").hidden) renderEquipe();
    if (!$("v-painel").hidden) renderDiaDeHoje();
  }, () => {});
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
/* Acha a coluna de uma planilha por qualquer um dos nomes aceitos.
   normaliza() devolve MAIUSCULAS, entao os nomes candidatos tambem precisam
   subir antes de comparar. Sem isso a comparacao nunca casa, e foi assim que
   os importadores de estoque, planos, catalogo e orcamentos nasceram
   quebrados: rejeitavam todo arquivo dizendo que faltava uma coluna que
   estava la. */
/* Monta um id curto a partir do nome. Cortar o slug no limite faz dois nomes
   longos que so diferem no final virarem o mesmo id, e na importacao um apaga
   o outro em silencio: foi assim que o Filtek cor A1, A2 e A3 sumiram do
   estoque e so o A4 ficou, e que o catalogo entrou com 310 de 312. Quando
   precisa cortar, entra um sufixo tirado do nome inteiro. O sufixo e estavel,
   entao reimportar o mesmo arquivo nao duplica nada. */
function idCurto(prefixo, nome, max) {
  const s = slug(nome);
  if (s.length <= max) return prefixo + s;
  let h = 5381;
  for (let i = 0; i < nome.length; i++) h = (((h << 5) + h) + nome.charCodeAt(i)) >>> 0;
  return prefixo + s.slice(0, max - 8) + "-" + h.toString(36);
}
function colDe(amostra, nomes) {
  const alvo = nomes.map(n => normaliza(n));
  return Object.keys(amostra || {}).find(k => alvo.includes(normaliza(k)));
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
  const q = normaliza($("prBusca").value.trim());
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
["prBusca", "pqGrupo", "pqConv"].forEach(id => {
  const el = $(id);
  if (el) el.addEventListener(id === "prBusca" ? "input" : "change", renderPrecos);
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

/* Dentistas que nao aparecem em nenhuma aba do sistema.
   Pedido da gestao: nomes antigos e unidades que nao fazem parte da operacao atual.
   Os trechos abaixo sao comparados sem acento e em maiusculo. */
const DENTISTAS_OCULTOS = ["ANDRE VITOR", "FILIPI", "LUAN FERREIRA", "ADILSON",
  "ELEONICE", "IPUA", "LUCAS FERREIRA DA SILVA"];
function ehOculto(nome) {
  const t = canonProf(nome);
  if (!t) return false;
  return DENTISTAS_OCULTOS.some(x => t.includes(x));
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
        if (ehOculto(pid)) break;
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

/* ===================== ficha do paciente, o CRM =====================
   As outras abas são listas: limpezas, dívidas, faltas, prospecção. Cada
   uma enxerga um pedaço da mesma pessoa. Esta aba inverte: parte da
   pessoa e junta o que as listas sabem dela, mais o que a equipe
   registrou de conversa. É isso que transforma controle em CRM.

   A ficha só é gravada quando alguém trabalha a pessoa, nunca em massa:
   são 7 mil vidas no Vida Mais e o plano gratuito do Firebase tem
   limite de leitura por dia. A busca roda na memória, sobre o que já
   foi carregado, e só a ficha aberta vira documento. */
const ETAPAS = [
  ["novo",       "Ainda não falamos",       "neutro"],
  ["contato",    "Tentando contato",        "warn"],
  ["agendado",   "Avaliação agendada",      "azul"],
  ["compareceu", "Compareceu, orçou",       "azul"],
  ["negociando", "Orçamento em aberto",     "warn"],
  ["fechado",    "Em tratamento",           "ok"],
  ["concluido",  "Concluído, manutenção",   "ok"],
  ["perdido",    "Perdido",                 "crit"],
];
const ROT_ETAPA = Object.fromEntries(ETAPAS.map(e => [e[0], e[1]]));
const COR_ETAPA = Object.fromEntries(ETAPAS.map(e => [e[0], e[2]]));
const CANAIS = ["WhatsApp", "Ligação", "Presencial", "Instagram", "E-mail", "Outro"];
let fiAtual = null;

async function carregaContatos() {
  if (estado.contatosCarregado) return;
  estado.contatosCarregado = true;
  onSnapshot(collection(db, "contatos"), snap => {
    estado.contatos = snap.docs.map(d => d.data()).filter(Boolean);
    if (!$("v-ficha").hidden) renderFicha();
  }, () => toast("Não consegui ler as fichas"));
}

/* chave da pessoa: CPF quando existe, senão o nome normalizado. É o que
   permite reconhecer a mesma pessoa vinda de planilhas diferentes. */
const chaveDe = (cpf, nome) => soDigitos(cpf) || "n:" + slug(nome || "");

/* junta, só na memória, todo mundo que já está em alguma lista */
/* ===== QUEM É ESTA PESSOA =====
   Esta função junta as listas todas por `chaveDe`, que é o CPF quando existe e
   a chave de NOME quando não existe. Dois pacientes homônimos sem CPF caem na
   mesma chave e viravam UMA pessoa só na tela, com um prontuário só. O nome
   serve para buscar, nunca para dizer que duas linhas são a mesma pessoa.

   Agora cada entrada carrega os ids do CADASTRO que caíram nela (`pids`), e
   quando são dois ou mais a entrada é PARTIDA em uma por id. Cada metade fica
   com os dados do seu próprio cadastro e com `pid` próprio, que é a identidade
   usada por tudo que é clínico. A `chave` antiga continua junto, porque a ficha
   de CRM (coleção `contatos`) ainda é gravada por ela. */
function pessoasConhecidas() {
  const mapa = new Map();
  const põe = (cpf, nome, tel, fonte, pid) => {
    if (!nome) return;
    const k = chaveDe(cpf, nome);
    const p = mapa.get(k) || { chave: k, cpf: soDigitos(cpf), nome, telefone: "",
      fontes: new Set(), pids: [] };
    if (!p.cpf && soDigitos(cpf)) p.cpf = soDigitos(cpf);
    if (!p.telefone && tel) p.telefone = tel;
    if (nome.length > p.nome.length) p.nome = nome;
    if (pid && !p.pids.includes(pid)) p.pids.push(pid);
    p.fontes.add(fonte);
    mapa.set(k, p);
  };
  (estado.lim || []).forEach(c => (c.membros || []).forEach(m =>
    põe(m.cpf, m.nome, m.tel, "Vida Mais")));
  (estado.fin || []).forEach(f => põe(f.cpf, f.nome, f.telefone, "Financeiro"));
  (estado.recup || []).forEach(r => põe(r.cpf, r.nome, r.telefone, "Recuperação"));
  (estado.pacientes || []).forEach(x => põe(x.cpf, x.nome, x.telefone, "Prospecção"));
  (estado.base || []).forEach(x => põe(x.cpf, x.nome, x.telefone, "Cadastro", x.id));
  (estado.contatos || []).forEach(c => põe(c.cpf, c.nome, c.telefone, "Ficha"));

  const saida = new Map();
  for (const [k, p] of mapa) {
    const pids = p.pids || [];
    if (pids.length <= 1) {
      const c = pids[0] ? (estado.base || []).find(x => x.id === pids[0]) || {} : null;
      saida.set(k, { ...p, ref: k, pid: pids[0] || "", homonimos: 1,
        /* com cadastro próprio, o telefone é o do cadastro, não o agregado */
        telefone: c ? String(c.telefone || "").trim() : p.telefone });
      continue;
    }
    /* dois ou mais cadastros na mesma chave: são pessoas diferentes */
    pids.forEach(pid => {
      const c = (estado.base || []).find(x => x.id === pid) || {};
      saida.set("pid:" + pid, { ...p, ref: "pid:" + pid, chave: k, pid, homonimos: pids.length,
        nome: c.nome || p.nome,
        cpf: soDigitos(c.cpf) || p.cpf,
        /* telefone do PRÓPRIO cadastro. O agregado é do grupo de homônimos e
           podia ser o telefone do outro paciente. */
        telefone: String(c.telefone || "").trim(),
        idade: Number.isFinite(c.idade) ? c.idade : undefined });
    });
  }
  return saida;
}

/* O id ESTÁVEL do cadastro desta pessoa, ou "" quando não dá para saber qual é.
   Tudo que é clínico passa por aqui: sem id, não se lê nem se grava nada. */
const pidClinico = p => {
  if (!p) return "";
  if (p.pid) return p.pid;
  const pids = p.pids || [];
  return pids.length === 1 ? pids[0] : "";
};
const chaveClinica = p => { const id = pidClinico(p); return id ? "pid:" + id : ""; };

/* Quantos cadastros SEM CPF dividem a chave de nome desta pessoa. Serve para
   dizer se um registro antigo guardado nessa chave pode ou não ser atribuído. */
const cadastrosNaChaveDeNome = p => {
  const k = "n:" + slug(p && p.nome || "");
  return (estado.base || []).filter(x => chaveDe(x.cpf, x.nome) === k).length;
};
/* o mesmo, para uma chave avulsa vinda de um link antigo */
const cadastrosNaChave = chave =>
  (estado.base || []).filter(x => chaveDe(x.cpf, x.nome) === String(chave)).length;

/* Acha a pessoa por referência. `pid:<id>` vale para QUALQUER cadastro, tenha
   ele homônimo ou não: quando a pessoa é única, a entrada continua guardada
   pela chave antiga, então procurar só pela chave `pid:` não a encontrava e o
   link da lista de Cadastro não abria nada. */
function achaPessoa(ref) {
  const m = pessoasConhecidas();
  const direto = m.get(ref);
  if (direto) return direto;
  if (/^pid:/.test(String(ref))) {
    const id = String(ref).slice(4);
    for (const v of m.values()) if (v.pid === id || (v.pids || []).length === 1 && v.pids[0] === id) return v;
  }
  return null;
}

/* ===== HISTÓRICO ANTIGO, NÃO MIGRADO =====
   Antes desta rodada o prontuário e o odontograma moravam em chaves que não
   identificam a pessoa: o CPF, quando havia, e "n:<nome>" quando não havia.
   O CPF identifica. A chave de nome é a MESMA para todos os homônimos.
   Por isso nada é atribuído, mesclado nem apagado aqui: o que existe aparece
   como aviso, com a chave onde está guardado, e a conferência é humana.
   Esta rodada NÃO migra nada. */
function legadoDe(mapa, p) {
  if (!mapa || !p) return null;
  const cpf = soDigitos(p.cpf);
  const kNome = "n:" + slug(p.nome || "");
  const kMin = chaveMinuscula(p.nome);
  const doCpf = cpf ? mapa[cpf] || null : null;
  const doNome = mapa[kNome] || mapa[kMin] || null;
  if (!doCpf && !doNome) return null;
  return { doCpf, doNome,
    chaveNome: mapa[kNome] ? kNome : (mapa[kMin] ? kMin : kNome),
    chaveCpf: cpf, cadastrosNaChave: cadastrosNaChaveDeNome(p) };
}
const odoLegadoDe = p => legadoDe(estado.odo, p);

const quandoDe = x => x && x.em ? " · última alteração em " + dataBr(String(x.em).slice(0, 10)) : "";
const tamanhoLegado = (tipo, x) => {
  if (!x) return "";
  if (tipo === "odontograma")
    return Object.values(x.dentes || {}).reduce((s, t) => s + Object.keys(t || {}).length, 0) + " faces marcadas";
  return (x.itens || []).length + " registro" + ((x.itens || []).length === 1 ? "" : "s");
};

/* ===== VÍNCULO DO HISTÓRICO ANTIGO =====
   O histórico que veio do Simples Dental está guardado em chaves que nem
   sempre identificam a pessoa. O CPF identifica. A chave de nome NÃO: ela é a
   mesma para todos os homônimos, e um mesmo documento pode reunir o histórico
   de mais de uma pessoa.

   Por isso a unidade de decisão NÃO é o documento: é o REGISTRO.

   Um documento de prontuário antigo traz uma lista de evoluções, e um de
   consultas traz uma lista de atendimentos. Numa chave dividida por homônimos,
   essa lista é de duas pessoas ao mesmo tempo. Confirmar o documento inteiro
   para uma delas levaria junto o atendimento da outra, e isso é erro de
   prontuário, não de tela. Então cada evolução e cada atendimento é decidido
   por si. Odontograma e procedimento são um registro só, e aí a unidade é o
   próprio documento.

   O que ninguém decidir continua pendente, e continua aparecendo para os dois.

     vinculosLegado/<coleção>|<id da origem>|<unidade>
       diz de quem é AQUELE registro. O id do documento é o identificador
       completo da unidade, então o banco aceita uma decisão por registro: duas
       decisões ao mesmo tempo para pacientes diferentes não passam as duas, e
       quem recusa é o banco, não o botão.

     descartesLegado/<coleção>|<id da origem>|<unidade>|<pid>
       recusa SÓ aquela associação. O registro original não é alterado, não é
       copiado e não é apagado, e continua inteiro para os outros pacientes. */
const ORIGENS_LEGADO = ["evolucoes", "odontograma", "consultas", "procedimentos"];
const ROTULO_ORIGEM = { evolucoes: "Prontuário antigo", odontograma: "Odontograma antigo",
  consultas: "Consultas antigas", procedimentos: "Procedimento antigo" };
/* coleções cujo documento guarda uma LISTA de registros */
const ORIGEM_COM_LISTA = { evolucoes: true, consultas: true };
const UNIDADE_TODA = "*";

const limpaId = s => String(s == null ? "" : s).replace(/\|/g, "-");
const idUnidadeLegado = (colecao, doc, unidade) =>
  limpaId(colecao) + "|" + limpaId(doc) + "|" + limpaId(unidade);
const idDescarteLegado = (colecao, doc, unidade, pid) =>
  idUnidadeLegado(colecao, doc, unidade) + "|" + limpaId(pid);

/* A chave de um registro dentro da lista. Usa o id que a importação deixou
   quando existe; quando não existe, monta uma a partir da posição e da data,
   que é estável porque a regra do banco só deixa ACRESCENTAR itens a um
   documento antigo, nunca reordenar nem remover. */
const chaveItemLegado = (it, i) => limpaId(
  (it && it.id) ? it.id : ("i" + i + ":" + ((it && it.data) || "") + ":" + ((it && it.hora) || ""))
).slice(0, 90);

/* As unidades de decisão de uma origem. */
function unidadesDe(e) {
  const d = (e && e.dado) || {};
  if (ORIGEM_COM_LISTA[e.colecao]) {
    return (d.itens || []).map((it, i) => ({ chave: chaveItemLegado(it, i), item: it, indice: i }));
  }
  return [{ chave: UNIDADE_TODA, item: d, indice: 0 }];
}

const vinculoDe = (colecao, doc, unidade) =>
  (estado.vinculos || {})[idUnidadeLegado(colecao, doc, unidade)] || null;
const descarteDe = (colecao, doc, unidade, pid) =>
  (estado.descartes || {})[idDescarteLegado(colecao, doc, unidade, pid)] || null;

/* Quem decide. Nesta primeira entrega, só ADM e donos. A regra do banco exige
   o mesmo; isto aqui só evita oferecer um botão que seria recusado. */
const podeDecidirLegado = () => estado.admin === true || estado.dono === true;

/* Os cadastros que PODEM ser o dono de um registro guardado nesta chave. Para
   uma chave de nome, é todo mundo que tem aquele nome, inclusive quem já ganhou
   CPF depois da migração: o registro antigo continua onde sempre esteve. */
function candidatosDaChave(chave) {
  const k = String(chave || "");
  const base = estado.base || [];
  if (/^n:/.test(k)) {
    const alvo = k.toUpperCase();
    return base.filter(x => ("n:" + slug(x.nome || "")).toUpperCase() === alvo ||
      String(chaveMinuscula(x.nome) || "").toUpperCase() === alvo);
  }
  const d = soDigitos(k);
  return d ? base.filter(x => soDigitos(x.cpf) === d) : [];
}

async function carregaVinculosLegado() {
  if (estado.vincCarregado) return;
  estado.vincCarregado = true;
  const redesenha = () => { if (!$("v-ficha").hidden) renderFichaAberta(); };
  onSnapshot(collection(db, "vinculosLegado"), snap => {
    const m = {};
    snap.docs.forEach(d => {
      const x = d.data();
      if (x && x.pid && x.colecao && x.docOrigem) m[d.id] = { ...x, id: d.id };
    });
    estado.vinculos = m;
    redesenha();
  }, () => { estado.vinculos = estado.vinculos || {}; });
  onSnapshot(collection(db, "descartesLegado"), snap => {
    const m = {};
    snap.docs.forEach(d => { m[d.id] = { ...(d.data() || {}), id: d.id }; });
    estado.descartes = m;
    redesenha();
  }, () => { estado.descartes = estado.descartes || {}; });
}

/* Os registros antigos que PODEM ser desta pessoa, cada um com o id do
   documento onde está guardado. Procura pela chave de CPF e pelas formas da
   chave de nome que a migração deixou. */
function candidatosLegado(p) {
  if (!p) return [];
  const cpf = soDigitos(p && p.cpf);
  const kNome = "n:" + slug((p && p.nome) || "");
  const kMin = chaveMinuscula(p && p.nome);
  const fora = [], vistos = new Set();
  const junta = (colecao, chave, via, dado) => {
    if (!dado || !dado.id) return;
    const k = colecao + "|" + dado.id;
    if (vistos.has(k)) return;
    vistos.add(k);
    fora.push({ colecao, doc: dado.id, chave, via, dado });
  };
  const porMapa = (colecao, mapa) => {
    if (!mapa) return;
    if (cpf) junta(colecao, cpf, "cpf", mapa[cpf]);
    junta(colecao, kNome, "nome", mapa[kNome]);
    junta(colecao, kMin, "nome", mapa[kMin]);
  };
  porMapa("evolucoes", estado.evol);
  porMapa("odontograma", estado.odo);
  porMapa("consultas", estado.consultas);
  /* procedimento é um documento por procedimento, então o registro de origem é
     o próprio documento. O que já tem pid é prontuário atual, não legado. */
  (estado.procs || []).forEach(x => {
    if (!x || !x.idDoc || x.pid) return;
    const ch = String(x.chave || "");
    if (!ch) return;
    if (cpf && ch === cpf) junta("procedimentos", ch, "cpf", { ...x, id: x.idDoc });
    else if (ch === kNome || ch === kMin) junta("procedimentos", ch, "nome", { ...x, id: x.idDoc });
  });
  return fora;
}

/* Três estados, e só três, agora contados por REGISTRO:
     confirmado  este registro é desta pessoa. Ou porque está na chave de CPF e
                 o CPF identifica um cadastro só, ou porque alguém decidiu.
     pendente    o registro pode ser desta pessoa e ninguém decidiu.
     nada        não existe registro nenhum. Ter homônimo, sozinho, não é
                 pendência: pendência precisa de registro.
   Um registro decidido para OUTRO pid não é desta ficha e não aparece nela.
   Um registro descartado para esta ficha também não, e continua inteiro para
   as outras. */
function legadoDoPaciente(p) {
  const pid = pidClinico(p);
  if (!p || !pid) return { origens: [], confirmados: 0, pendentes: 0, pid };
  const comCpf = cadastrosComOCpf(p);
  const origens = [];
  let nConf = 0, nPend = 0;
  candidatosLegado(p).forEach(e => {
    const candidatos = candidatosDaChave(e.chave);
    const confirmados = [], pendentes = [];
    unidadesDe(e).forEach(u => {
      const v = vinculoDe(e.colecao, e.doc, u.chave);
      if (v) { if (String(v.pid) === String(pid)) confirmados.push({ ...u, decisao: v }); return; }
      if (e.via === "cpf" && comCpf === 1) { confirmados.push({ ...u, porCpf: true }); return; }
      if (descarteDe(e.colecao, e.doc, u.chave, pid)) return;
      pendentes.push(u);
    });
    if (!confirmados.length && !pendentes.length) return;
    nConf += confirmados.length; nPend += pendentes.length;
    origens.push({ ...e, candidatos, confirmados, pendentes,
      dividida: candidatos.length > 1 });
  });
  return { origens, confirmados: nConf, pendentes: nPend, pid };
}

/* ===== AS DUAS DECISÕES =====
   Decidir grava o vínculo NO ID DA UNIDADE. Se aquele registro já foi decidido,
   o documento existe e o banco recusa: é isso, e não o botão, que impede duas
   decisões simultâneas apontarem o mesmo registro para pessoas diferentes.
   Descartar recusa SÓ a associação com esta ficha. */
async function gravaDecisaoLegado(tipo, e, unidade, pid, p) {
  if (!podeDecidirLegado()) { toast("Só a gestão e os donos decidem vínculo"); return; }
  if (!pid) { toast("Sem cadastro não há vínculo a gravar"); return; }
  const colecao = e.colecao, docOrigem = e.doc;
  const id = tipo === "vinculo"
    ? idUnidadeLegado(colecao, docOrigem, unidade)
    : idDescarteLegado(colecao, docOrigem, unidade, pid);
  const trava = travaDe("legado", id);
  if (SALVANDO.has(trava)) return;
  SALVANDO.add(trava);
  try {
    await setDoc(doc(db, tipo === "vinculo" ? "vinculosLegado" : "descartesLegado", id), {
      esquema: 2, colecao, docOrigem, unidade, pid,
      paciente: String((p && p.nome) || ""),
      por: estado.email, porNome: estado.nome || estado.email,
      em: new Date().toISOString(),
    });
    try { await registra(tipo === "vinculo" ? "vinculo-legado" : "descarte-legado",
      pid, colecao + "/" + docOrigem + "/" + unidade); } catch (err) { }
    toast(tipo === "vinculo" ? "Registro vinculado" :
      "Descartado para esta ficha. O registro antigo continua onde está.");
  } catch (err) {
    toast(/permission|insufficient/i.test(String(err.message))
      ? "o banco recusou: ou este registro já foi decidido, ou seu acesso não decide vínculo"
      : "não deu para gravar: " + err.message);
  } finally { SALVANDO.delete(trava); marcaBotoesSalvando(); }
}

/* O conteúdo de UM registro antigo, sempre em leitura. */
function unidadeLegadoHTML(e, u) {
  const x = u.item || {};
  if (e.colecao === "consultas") {
    return `<div class="sub">${esc(x.data ? dataBr(x.data) : "sem data")}` +
      `${x.hora ? " · " + esc(x.hora) : ""}${x.prof ? " · " + esc(x.prof) : ""}</div>` +
      `<div>${esc(x.proc || "atendimento")}${x.situacao ? " · " + esc(x.situacao) : ""}</div>`;
  }
  if (e.colecao === "evolucoes") {
    return `<div class="sub">${esc(x.data ? dataBr(x.data) : "sem data")}` +
      `${x.hora ? " · " + esc(x.hora) : ""}${x.prof ? " · " + esc(x.prof) : ""}` +
      `${x.origem ? " · " + esc(x.origem) : ""}</div>` +
      `<div>${esc(x.texto || "")}</div>`;
  }
  if (e.colecao === "odontograma") {
    const dentes = x.dentes || {};
    const linhas = [];
    Object.keys(dentes).sort().forEach(n => {
      const faces = dentes[n] || {};
      Object.keys(faces).sort().forEach(f => {
        const est = ODO_ESTADOS[faces[f]];
        linhas.push(`<tr><td>${esc(n)}</td>` +
          `<td>${esc((FACES.find(y => y[0] === f) || [f, f])[1])}</td>` +
          `<td>${esc(est ? est[0] : faces[f])}</td></tr>`);
      });
    });
    if (!linhas.length) return `<p class="sub" style="margin:0">Nenhuma face marcada.</p>`;
    return `<div class="rolagem"><table><thead><tr><th>Dente</th><th>Face</th>` +
      `<th>Estado</th></tr></thead><tbody>` + linhas.join("") + `</tbody></table></div>`;
  }
  if (e.colecao === "procedimentos") {
    const foto = qual => fotoValida(x[qual])
      ? `<figure style="margin:0"><img class="foto-proc" data-foto="${esc(x.id || x.idDoc || "")}:${qual}" ` +
        `alt="${qual === "antes" ? "Antes" : "Depois"} do procedimento">` +
        `<figcaption class="sub">${qual === "antes" ? "Antes" : "Depois"}</figcaption></figure>`
      : "";
    const v = Number(x.valor);
    return `<div><strong>${esc(x.nome || "Procedimento sem nome")}</strong></div>` +
      `<div class="sub" style="margin:0 0 8px">${esc(x.data ? dataBr(x.data) : "sem data")}` +
      `${x.prof ? " · " + esc(x.prof) : ""}` +
      `${v ? " · " + esc(v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })) : ""}</div>` +
      `<div class="fotos-proc">${foto("antes")}${foto("depois")}</div>`;
  }
  return "";
}

/* De onde o registro veio. */
function cabecalhoLegadoHTML(e) {
  return `<p class="sub" style="margin:0 0 6px">` +
    `${esc(ROTULO_ORIGEM[e.colecao] || e.colecao)} · guardado em <code>${esc(e.chave || "")}</code>` +
    `${e.via === "cpf" ? ", que é a chave de CPF desta pessoa" : ", que é uma chave de nome"}` +
    `${quandoDe(e.dado)}</p>`;
}

/* ===== A SEÇÃO DA FICHA =====
   Sem registro confirmado e sem pendência real, não aparece nada: nem seção,
   nem botão. Ter homônimo, sozinho, não é pendência. Quando existem os dois,
   aparecem os dois, separados: um homônimo não esconde o que já foi
   confirmado. */
function blocoLegado(p) {
  const L = legadoDoPaciente(p);
  if (!L.confirmados && !L.pendentes) return "";
  const comConf = L.origens.filter(o => o.confirmados.length);
  const conf = comConf.length
    ? `<p class="sub" style="margin:0 0 10px">Veio do Simples Dental e está vinculado a este ` +
      `paciente. Somente leitura: não se escreve aqui, e o registro antigo não é alterado.</p>` +
      comConf.map(o => `<div class="cartao-legado">` + cabecalhoLegadoHTML(o) +
        o.confirmados.map(u => `<div class="reg-legado">` + unidadeLegadoHTML(o, u) +
          (u.decisao
            ? `<div class="sub" style="margin-top:4px">Vinculado por ` +
              `${esc(u.decisao.porNome || u.decisao.por || "")}` +
              `${u.decisao.em ? " em " + esc(dataBr(String(u.decisao.em).slice(0, 10))) : ""}.</div>`
            : "") + `</div>`).join("") + `</div>`).join("")
    : "";
  const n = L.pendentes;
  const pend = n
    ? `<div class="aviso-legado"><p style="margin:0 0 8px">` +
      `<strong>${n} registro${n === 1 ? "" : "s"} antigo${n === 1 ? "" : "s"} ainda não ` +
      `vinculado${n === 1 ? "" : "s"} a este paciente.</strong> ` +
      `Não entra${n === 1 ? "" : "m"} no prontuário antes da conferência, porque a chave onde ` +
      `está${n === 1 ? "" : "ão"} guardado${n === 1 ? "" : "s"} não identifica a pessoa.</p>` +
      `<button type="button" class="btn" id="legConferir">Conferir histórico legado</button></div>`
    : "";
  return `<h4 style="margin:18px 0 8px">Histórico legado</h4>` + conf + pend;
}

/* ===== A TELA DE CONFERÊNCIA =====
   Ocupa o lugar da ficha, com título próprio e volta explícita, para que o
   material pendente não fique misturado ao prontuário. Toda a equipe ativa
   consulta aqui; decidir é outra coisa, e nesta entrega só ADM e donos
   decidem — o seletor some para os outros e o banco recusa de qualquer jeito.
   A decisão é POR REGISTRO: numa chave dividida por homônimos, cada evolução e
   cada atendimento recebe o seu dono, e o que ficar sem escolha continua
   pendente para os dois. */
function descreveCandidato(c) {
  const partes = [String(c.nome || "sem nome")];
  if (c.idade) partes.push(c.idade + " anos");
  const t = soDigitos(c.telefone);
  if (t) partes.push(telBr ? telBr(c.telefone) : c.telefone);
  const cp = soDigitos(c.cpf);
  partes.push(cp ? "CPF " + cpfBr(c.cpf) : "sem CPF");
  return partes.join(" · ");
}

function telaLegadoHTML(p) {
  const L = legadoDoPaciente(p);
  const decide = podeDecidirLegado();
  const topo =
    `<div class="bloco-topo"><h3>Conferir histórico legado</h3>` +
    `<button class="btn-icone" id="legVoltar" style="margin-left:auto">Voltar para a ficha</button></div>` +
    `<div class="bloco-corpo">` +
    `<div class="aviso-legado"><p style="margin:0"><strong>Ainda não vinculado a este paciente.</strong> ` +
    `O que está abaixo veio do Simples Dental e está guardado numa chave que não identifica a ` +
    `pessoa. Pode ser consultado aqui, mas não faz parte do prontuário enquanto o vínculo não ` +
    `for confirmado.</p></div>` +
    `<div class="cartao-legado"><p class="sub" style="margin:0 0 4px">Ficha de destino</p>` +
    `<p style="margin:0"><strong>${esc(p.nome)}</strong> · ${esc(cpfBr(p.cpf) || "sem CPF")} · ` +
    `cadastro <code>${esc(L.pid || "")}</code></p></div>`;

  const comPend = L.origens.filter(o => o.pendentes.length);
  if (!comPend.length) {
    return topo + `<div class="vazio"><strong>Nada pendente de conferência</strong>` +
      `Nenhum registro antigo em aberto para esta ficha.</div></div>`;
  }

  /* o aviso da chave dividida vale para a tela inteira e aparece UMA vez: */
  const divididas = comPend.filter(o => o.dividida);
  const avisoGeral = divididas.length
    ? `<div class="aviso-login"><strong>Esta chave é dividida por ` +
      `${Math.max(...divididas.map(o => o.candidatos.length))} cadastros com o mesmo nome.</strong> ` +
      `O material abaixo pode reunir o histórico de mais de uma pessoa, por isso a escolha é ` +
      `registro por registro, e não de uma vez. O que ficar sem escolha continua pendente para ` +
      `todos eles.</div>`
    : "";

  const cartoes = comPend.map(o => {
    const aviso = "";
    const regs = o.pendentes.map(u => {
      const id = idUnidadeLegado(o.colecao, o.doc, u.chave);
      const escolha = !decide
        ? `<p class="sub" style="margin:8px 0 0">Decidir é de ADM e donos. Você pode consultar.</p>`
        : `<div class="linha-escolha">` +
          `<label class="sr" for="sel-${esc(id)}">De quem é este registro</label>` +
          `<select id="sel-${esc(id)}" data-legsel="${esc(id)}">` +
          `<option value="">ainda não decidido</option>` +
          o.candidatos.map(c => `<option value="${esc(c.id)}"` +
            `${String(c.id) === String(L.pid) ? " data-este=\"1\"" : ""}>` +
            `${esc(descreveCandidato(c))}${String(c.id) === String(L.pid) ? " (esta ficha)" : ""}` +
            `</option>`).join("") +
          `<option value="__nenhum">não é de nenhum destes</option>` +
          `</select></div>`;
      return `<div class="reg-legado">` + unidadeLegadoHTML(o, u) + escolha + `</div>`;
    }).join("");
    return `<div class="cartao-legado">` + cabecalhoLegadoHTML(o) +
      `<p class="sub" style="margin:0 0 10px">Registro de origem: ` +
      `<code>${esc(o.colecao)}/${esc(o.doc)}</code> · ` +
      `${o.pendentes.length} registro${o.pendentes.length === 1 ? "" : "s"} em aberto</p>` +
      aviso + regs + `</div>`;
  }).join("");

  return topo + avisoGeral + cartoes + `</div>`;
}

function ligaTelaLegado(p) {
  const cx = $("fiAberta");
  if (!cx) return;
  if ($("legVoltar")) $("legVoltar").onclick = () => { estado.legadoAberto = null; renderFichaAberta(); };
  const L = legadoDoPaciente(p);
  const acha = id => {
    for (const o of L.origens) {
      for (const u of o.pendentes) {
        if (idUnidadeLegado(o.colecao, o.doc, u.chave) === id) return { o, u };
      }
    }
    return null;
  };
  cx.querySelectorAll("[data-legsel]").forEach(sel => {
    sel.onchange = () => {
      const alvo = acha(sel.getAttribute("data-legsel"));
      if (!alvo) return;
      const v = sel.value;
      if (!v) return;                                   /* voltou para indeciso */
      if (v === "__nenhum") gravaDecisaoLegado("descarte", alvo.o, alvo.u.chave, L.pid, p);
      else gravaDecisaoLegado("vinculo", alvo.o, alvo.u.chave, v, p);
    };
  });
  /* as fotos entram pelo DOM, nunca interpoladas no HTML */
  const procs = [];
  L.origens.forEach(o => { if (o.colecao === "procedimentos")
    o.pendentes.forEach(u => procs.push(u.item)); });
  ligaFotos(procs);
}


/* UM AVISO, UMA LINHA.
   Este aviso aparecia quatro vezes na mesma ficha, uma por bloco, com dois
   parágrafos cada: quase quatrocentos pixels de altura repetindo o mesmo
   recado e empurrando o prontuário para baixo. O que a equipe precisa saber
   cabe numa frase: o que existe, onde está, e por que não foi atribuído. O
   "por quê" detalhado está no título do aviso, para quem parar o mouse. */
const POR_QUE_LEGADO = "Chave antiga do Simples Dental. O sistema não atribui " +
  "histórico por nome, porque o mesmo nome pode ser de mais de uma pessoa. " +
  "Nada foi copiado, mesclado ou apagado: a conferência é humana.";

function avisoLegado(tipo, l) {
  const rot = tipo === "odontograma" ? "Odontograma" : "Prontuário";
  const partes = [];
  if (l.doCpf) partes.push(
    `<p style="margin:0"><strong>${rot} antigo na chave de CPF</strong> ` +
    `(<code>${esc(l.chaveCpf)}</code>, ${esc(tamanhoLegado(tipo, l.doCpf))}). Não foi copiado para cá.</p>`);
  if (l.doNome) partes.push(
    `<p style="margin:0"><strong>${rot} antigo na chave de nome</strong> ` +
    `(<code>${esc(l.chaveNome)}</code>, ${esc(tamanhoLegado(tipo, l.doNome))})` +
    (l.cadastrosNaChave > 1
      ? `, dividida por ${l.cadastrosNaChave} cadastros com este nome. Não dá para dizer de quem é.`
      : `. A chave de nome não identifica a pessoa.`) + `</p>`);
  if (!partes.length) return "";
  return `<div class="aviso-legado" title="${esc(POR_QUE_LEGADO)}">` + partes.join("") + `</div>`;
}

function blocoSemIdentidade(titulo, p) {
  const quantos = cadastrosNaChaveDeNome(p);
  return `<h4 style="margin:18px 0 8px">${esc(titulo)}</h4>` +
    `<div class="aviso-login" style="margin:0"><strong>Identidade do paciente não resolvida.</strong> ` +
    (quantos > 1
      ? `Existem ${quantos} cadastros com este mesmo nome e nenhum CPF para separá-los. `
      : `Esta pessoa ainda não tem um cadastro próprio no sistema. `) +
    `Nada clínico é lido nem gravado sem um cadastro único, porque o risco é o registro ` +
    `de uma pessoa aparecer na ficha de outra. Abra a aba Cadastro, escolha o cadastro ` +
    `certo e volte por ele.</div>`;
}

/* o que as outras abas sabem desta pessoa, calculado na hora */
function fatosDe(p) {
  const d = soDigitos(p.cpf), n = normaliza(p.nome);
  const f = { plano: "", titular: "", tipo: "", adesao: "", limpezas: [], veio: false,
    trecho: "", divida: 0, procedimentos: "", vencimento: "", perdido: null };
  for (const c of (estado.lim || [])) {
    const m = (c.membros || []).find(x => (d && soDigitos(x.cpf) === d) ||
      (!d && normaliza(x.nome) === n));
    if (!m) continue;
    f.plano = c.plano || ""; f.titular = c.titular || ""; f.adesao = c.adesao || "";
    f.tipo = m.tipo || ""; f.veio = !!m.veio; f.trecho = m.oque || m.trecho || "";
    Object.entries(m.limpezas || {}).forEach(([a, data]) => f.limpezas.push({ ano: a, data }));
    Object.entries(m.extras || {}).forEach(([a, lista]) =>
      (lista || []).forEach(data => f.limpezas.push({ ano: a, data, extra: true })));
    break;
  }
  f.limpezas.sort((a, b) => String(b.data).localeCompare(String(a.data)));
  for (const x of (estado.fin || [])) {
    if ((d && soDigitos(x.cpf) === d) || (!d && normaliza(x.nome) === n)) {
      f.divida += +x.valor || 0;
      if (x.procedimentos && !f.procedimentos) f.procedimentos = x.procedimentos;
      if (x.vencimento && !f.vencimento) f.vencimento = x.vencimento;
    }
  }
  const r = (estado.recup || []).find(x => normaliza(x.nome) === n ||
    (p.telefone && soDigitos(x.telefone) && soDigitos(x.telefone) === soDigitos(p.telefone)));
  if (r) f.perdido = r;
  return f;
}

function fichaDe(chave) { return (estado.contatos || []).find(c => c.chave === chave) || null; }

/* ===== ALERTA CLÍNICO =====
   Alergia, gestação, anticoagulante. É a informação que, estando na pessoa
   errada, machuca. Ela morava em `contatos/<chave>.alerta`, uma string por
   CHAVE: todos os homônimos sem CPF liam e gravavam o mesmo campo.

   Agora o alerta que vale mora em `contatos/<chave>.alertasPorPid[<pid>]`, no
   mesmo documento, para não reestruturar o funil, mas endereçado pelo id
   estável do cadastro. O campo antigo fica onde está, sem ser alterado nem
   apagado, e só aparece como pendência de conferência. */
function alertaDe(p, f) {
  const pid = pidClinico(p);
  /* ALERTA CLÍNICO EM DOCUMENTO PRÓPRIO.
     O alerta morava dentro do documento de CRM (`contatos/<chave>`), primeiro
     como um campo só e depois como o mapa `alertasPorPid`. Os dois ficavam
     presos à chave: ao preencher o CPF de um cadastro que estava sem CPF, a
     chave muda, a ficha passa a ser outro documento e o alerta sumia da tela,
     embora ainda existisse no documento velho. Agora ele mora em
     `alertas/<pid>`, endereçado pelo id do cadastro, que não muda quando o
     nome é corrigido nem quando o CPF é preenchido.
     O mapa antigo continua sendo LIDO e não é apagado. */
  const doPid = pid
    ? (estado.alertas || {})[pid] || (f && f.alertasPorPid || {})[pid] || null
    : null;
  /* O alerta ANTIGO pode estar em três chaves diferentes, porque os
     importadores de épocas diferentes gravaram de jeitos diferentes: o CPF, a
     chave de nome em maiúsculas e a mesma em minúsculas. Procurar só em
     `p.chave` deixava um alerta de alergia invisível. Aqui a procura é nas
     três, SÓ PARA LEITURA: a gravação continua indo para `p.chave`. */
  const cpf = soDigitos(p && p.cpf);
  const achaFicha = k => k ? (estado.contatos || []).find(c => c.chave === k) || null : null;
  const fCpf = cpf ? achaFicha(cpf) : null;
  const txt = x => (x && typeof x.alerta === "string" ? x.alerta : "").trim();
  /* vale o primeiro texto NÃO VAZIO entre as chaves de nome, não o primeiro
     documento achado: depois que esta rodada grava a ficha na chave em
     maiúsculas, o alerta antigo da minúscula ficava invisível de novo. */
  const legadoNome = [achaFicha("n:" + slug(p && p.nome || "")),
    achaFicha(chaveMinuscula(p && p.nome)), f].map(txt).find(Boolean) || "";
  /* o vínculo do legado só é confirmado quando a chave identifica a pessoa:
     chave de CPF. Chave de nome é a mesma para todos os homônimos. */
  const legadoCpf = txt(fCpf);
  const confirmado = !!legadoCpf && cadastrosComOCpf(p) === 1;
  return {
    pid,
    texto: doPid && typeof doPid.texto === "string" ? doPid.texto.trim() : "",
    porNome: doPid && doPid.porNome || "", em: doPid && doPid.em || "",
    legado: legadoCpf || legadoNome,
    legadoConfirmado: confirmado,
    legadoPendente: !!legadoNome && !confirmado,
    cadastrosNaChave: cadastrosNaChaveDeNome(p),
  };
}
const cadastrosComOCpf = p => {
  const c = soDigitos(p && p.cpf);
  return c ? (estado.base || []).filter(x => soDigitos(x.cpf) === c).length : 0;
};

function faixaAlerta(al) {
  const partes = [];
  if (al.texto) partes.push(`<div class="faixa-alerta" role="alert"><strong>Atenção</strong>` +
    `${esc(al.texto)}` + (al.porNome ? ` <span class="sub">anotado por ${esc(al.porNome)}` +
      (al.em ? " em " + esc(quandoFoi(al.em)) : "") + `</span>` : "") + `</div>`);
  if (al.legadoPendente) partes.push(`<div class="faixa-alerta faixa-alerta-pend" role="alert">` +
    `<strong>Alerta legado pendente de conferência</strong>` +
    `Existe um alerta clínico antigo guardado na chave compartilhada ` +
    (al.cadastrosNaChave > 1 ? `por ${al.cadastrosNaChave} cadastros com este mesmo nome` : `deste nome`) +
    `. O conteúdo não é mostrado aqui porque não dá para dizer de quem é. ` +
    `Confira com a responsável clínica e anote no campo de alerta desta pessoa.</div>`);
  else if (al.legadoConfirmado && !al.texto) partes.push(
    `<div class="faixa-alerta faixa-alerta-pend" role="alert">` +
    `<strong>Alerta legado, ainda não transferido</strong>` +
    `Há um alerta antigo na chave de CPF desta pessoa: ${esc(al.legado)}. ` +
    `Ele não foi copiado sozinho. Confira e, se ainda valer, copie para o campo de alerta.</div>`);
  return partes.join("");
}

function campoAlerta(p, al) {
  if (!al.pid) return `<div class="campo" style="min-width:min(260px,100%)"><label>Alerta clínico</label>` +
    `<p class="sub" style="margin:6px 0 0">Sem cadastro único, o alerta não é gravado: ` +
    `ele iria para a chave de nome e apareceria na ficha do homônimo.</p></div>`;
  return `<div class="campo" style="min-width:min(260px,100%)"><label for="fiAlerta">Alerta clínico</label>` +
    `<input id="fiAlerta" placeholder="alergia, gestante, uso de anticoagulante" ` +
    `value="${esc(al.texto).replace(/"/g, "&quot;")}">` +
    (al.legadoConfirmado ? `<button type="button" class="btn-icone" id="fiAlertaCopia" ` +
      `style="margin-top:6px">Copiar o alerta antigo para cá</button>` : "") + `</div>`;
}

/* grava o alerta no documento próprio da pessoa. Devolve "" quando deu certo
   ou não havia o que fazer, e o motivo quando falhou, para a tela avisar em
   vez de dar a ficha por salva com o alerta perdido. */
async function salvaAlerta(p, digitado) {
  const pid = pidClinico(p);
  if (!pid) return "";                  /* sem id estável, não grava alerta */
  /* o texto vem de quem chamou, lido ANTES de qualquer gravação: salvar a
     ficha dispara o onSnapshot, a ficha se redesenha e o campo volta vazio
     antes daqui. Lendo o campo neste ponto, o alerta era perdido em silêncio. */
  if (typeof digitado !== "string") return "";
  const texto = digitado.trim().slice(0, 300);
  /* O QUE ESTAVA NA TELA, não o que estava na coleção nova.
     Um paciente pode ter alerta só no mapa antigo `alertasPorPid`, sem
     documento próprio. Comparando só com a coleção nova, apagar esse texto e
     salvar dava "nada mudou": nada era gravado e o texto antigo voltava ao
     reabrir a ficha. Agora a comparação é com o alerta EFETIVO, o mesmo que a
     ficha mostrou, então apagar grava um documento de texto vazio e registra a
     limpeza. O mapa antigo não é tocado: ele é histórico. */
  const f = fichaDe(p.chave);
  const doNovo = (estado.alertas || {})[pid];
  const doLegado = (f && f.alertasPorPid || {})[pid];
  const efetivo = String((doNovo ? doNovo.texto : (doLegado ? doLegado.texto : "")) || "").trim();
  if (texto === efetivo) return "";     /* nada mudou, não grava à toa */
  /* e se não havia nada e continua não havendo, não nasce documento vazio */
  if (!texto && !doNovo && !efetivo) return "";
  try {
    if (!texto) await setDoc(doc(db, "alertas", pid), {
      pid, texto: "", limpadoPor: estado.email, em: new Date().toISOString() });
    else await setDoc(doc(db, "alertas", pid), {
      pid, esquema: 2, texto, paciente: p.nome,
      por: estado.email, porNome: estado.nome || estado.email, em: new Date().toISOString() });
    return "";
  } catch (e) {
    return /permission|insufficient/i.test(String(e.message))
      ? "o alerta clínico não foi salvo: o banco ainda não tem a regra da coleção de alertas"
      : "o alerta clínico não foi salvo: " + e.message;
  }
}

/* ===== TELEFONE =====
   Para quem tem cadastro próprio, o telefone é o DO CADASTRO. O telefone
   agregado vinha da junção das listas por chave de nome e podia ser o do
   homônimo. Vazio é vazio, e a tela diz isso. */
function telefoneDe(p) {
  const pid = pidClinico(p);
  if (pid) {
    const c = (estado.base || []).find(x => x.id === pid) || {};
    const t = String(c.telefone || "").trim();
    return { numero: t, rotulo: t || "Sem telefone cadastrado", doCadastro: true };
  }
  const t = String((p && p.telefone) || "").trim();
  return { numero: t, rotulo: t || "Sem telefone cadastrado", doCadastro: false };
}

function preencheFiltrosFi() {
  const e = $("fqEtapa"), r = $("fqResp");
  if (!e || e.dataset.pronto) { } else {
    e.innerHTML = '<option value="">Todas as etapas</option>' +
      ETAPAS.map(x => `<option value="${x[0]}">${x[1]}</option>`).join("");
    e.dataset.pronto = "1";
  }
  const nomes = [...new Set((estado.acesso || []).map(a => a.nome).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  const v = r.value;
  r.innerHTML = '<option value="">Qualquer responsável</option><option value="__eu">Só os meus</option>';
  nomes.forEach(n => r.add(new Option(n, n)));
  r.value = v;
}

function renderFiTiles() {
  const fs = estado.contatos || [];
  const hoje = new Date().toISOString().slice(0, 10);
  const ativos = fs.filter(c => !["perdido", "concluido"].includes(c.etapa));
  const vencidos = fs.filter(c => c.passoData && c.passoData < hoje &&
    !["perdido", "concluido"].includes(c.etapa));
  const meus = fs.filter(c => normaliza(c.responsavel) === normaliza(estado.nome) &&
    !["perdido", "concluido"].includes(c.etapa));
  const fechados = fs.filter(c => ["fechado", "concluido"].includes(c.etapa));
  $("fiTiles").innerHTML =
    tile("No funil", ativos.length || "—", "fichas em andamento") +
    tile("Próximo passo vencido", vencidos.length || "—", "precisa de contato hoje",
      "destaque", vencidos.length ? "crit" : "ok") +
    tile("Meus", meus.length || "—", "no seu nome") +
    tile("Fecharam", fechados.length || "—", "em tratamento ou concluído", "", "ok");
}

function renderFicha() {
  preencheFiltrosFi();
  renderFiTiles();
  if (fiAtual) renderFichaAberta();

  const q = normaliza($("fqBusca").value || "").trim();
  const qd = soDigitos($("fqBusca").value || "");
  const fe = $("fqEtapa").value, fr = $("fqResp").value, fp = $("fqPasso").value;
  const hoje = new Date().toISOString().slice(0, 10);
  const filtrando = fe || fr || fp;
  const t = $("tabFicha");

  let lista;
  if (filtrando) {
    /* filtrar por funil só faz sentido sobre quem já tem ficha */
    lista = (estado.contatos || []).map(c => ({ chave: c.chave, cpf: c.cpf, nome: c.nome,
      telefone: c.telefone, fontes: new Set(["Ficha"]) }));
  } else if (q.length >= 3 || qd.length >= 3) {
    lista = [...pessoasConhecidas().values()];
  } else {
    $("fiSub").textContent = `${(estado.contatos || []).length} fichas abertas`;
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Procure uma pessoa</strong>` +
      `Digite três letras do nome, ou o CPF ou telefone. A busca passa pelo Vida Mais, ` +
      `pelo financeiro, pela recuperação de perdidos e pela prospecção de uma vez só.</div></td></tr></tbody>`;
    return;
  }

  if (q.length >= 3 || qd.length >= 3) {
    lista = lista.filter(p => normaliza(p.nome).includes(q) ||
      (qd.length >= 3 && (p.cpf.includes(qd) || soDigitos(p.telefone).includes(qd))));
  }
  lista = lista.map(p => ({ p, f: fichaDe(p.chave) }));
  if (fe) lista = lista.filter(x => (x.f?.etapa || "novo") === fe);
  if (fr === "__eu") lista = lista.filter(x => normaliza(x.f?.responsavel) === normaliza(estado.nome));
  else if (fr) lista = lista.filter(x => x.f?.responsavel === fr);
  if (fp === "vencido") lista = lista.filter(x => x.f?.passoData && x.f.passoData < hoje);
  else if (fp === "hoje") lista = lista.filter(x => x.f?.passoData && x.f.passoData <= hoje);
  else if (fp === "sem") lista = lista.filter(x => !x.f?.passoData);
  lista.sort((a, b) => a.p.nome.localeCompare(b.p.nome, "pt-BR"));

  $("fiSub").textContent = `${lista.length} ${lista.length === 1 ? "pessoa" : "pessoas"}`;
  if (!lista.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Ninguém com esse filtro</strong>` +
      `Troque a busca ou limpe os filtros do funil.</div></td></tr></tbody>`;
    return;
  }
  t.innerHTML = `<thead><tr><th>Pessoa</th><th>Onde aparece</th><th>Etapa</th>` +
    `<th>Responsável</th><th>Próximo passo</th><th></th></tr></thead><tbody>` +
    lista.slice(0, 300).map(({ p, f }) => {
      const et = f?.etapa || "novo";
      const atraso = f?.passoData && f.passoData < hoje;
      return `<tr><td style="white-space:normal;max-width:240px">` +
        `<div class="nome-prof">${esc(p.nome)}</div>` +
        `<div class="pe" style="font-size:11.5px;color:var(--muted)">${esc(cpfBr(p.cpf))}` +
        ` · ${esc(telefoneDe(p).rotulo)}` +
        (Number.isFinite(p.idade) ? ` · ${p.idade} anos` : "") + `</div>` +
        /* homônimos aparecem como linhas separadas, uma por cadastro, para a
           recepção escolher a pessoa certa em vez de ver as duas como uma */
        (p.homonimos > 1
          ? `<span class="pill warn" title="Há ${p.homonimos} cadastros com este mesmo nome">` +
            `1 de ${p.homonimos} com este nome</span>` : "") + `</td>` +
        `<td style="white-space:normal;max-width:190px">` +
        [...p.fontes].map(x => `<span class="pill neutro" style="margin:1px 2px 1px 0">${esc(x)}</span>`).join("") + `</td>` +
        `<td><span class="pill ${COR_ETAPA[et]}">${esc(ROT_ETAPA[et])}</span></td>` +
        `<td style="white-space:normal;max-width:150px">${esc(f?.responsavel || "—")}</td>` +
        `<td style="white-space:normal;max-width:200px">` +
        (f?.passoData
          ? `<span class="pill ${atraso ? "crit" : "neutro"}">${esc(dataBr(f.passoData))}</span>` +
            (f.passoOque ? `<div class="pe" style="font-size:11.5px">${esc(f.passoOque)}</div>` : "")
          : `<span style="color:var(--muted)">—</span>`) + `</td>` +
        `<td><button class="btn-icone" data-fiabre="${esc(p.ref || p.chave)}">Abrir ficha</button></td></tr>`;
    }).join("") + `</tbody>` +
    (lista.length > 300 ? `<tfoot><tr><td colspan="6" class="pe">Mostrando as 300 primeiras. Refine a busca.</td></tr></tfoot>` : "");
}

/* Campos de texto da ficha que a pessoa pode estar preenchendo. A ficha é
   redesenhada inteira a cada atualização do banco, e qualquer atualização de
   qualquer um dos onSnapshot derrubava o que estava escrito e ainda não tinha
   sido salvo: a evolução que o dentista estava digitando, o alerta, o motivo
   do lembrete, o texto do adendo. Agora o conteúdo é guardado antes de
   redesenhar e devolvido depois, preso ao paciente aberto. */
const CAMPOS_EM_EDICAO = ["fiAlerta", "evTexto", "fiTexto", "lembMotivo", "pcNome", "fiPassoOque"];
/* de quem é a ficha que está DESENHADA agora. Não dá para usar `fiAtual`: ao
   trocar de paciente, `fiAtual` já é o novo quando o redesenho começa, e o que
   está escrito na tela ainda é do anterior. Usando `fiAtual` o texto do
   homônimo passava para a ficha do outro, que é justamente o que não pode. */
let fichaNaTela = "";

/* ===== O CLIQUE QUE SE PERDIA =====
   A ficha é redesenhada inteira a cada atualização que chega do Firestore. O
   navegador só cria o evento `click` quando o apertar e o soltar caem no MESMO
   elemento. Se um redesenho acontecia entre apertar e soltar, o botão era
   substituído e o clique simplesmente não nascia: a pessoa apertava Salvar,
   nenhum aviso aparecia e nada era gravado. Medido com ouvinte no próprio
   botão: zero cliques recebidos.

   A correção é na causa, não no botão: enquanto alguém está apertando algo
   dentro da ficha, o redesenho ESPERA. A atualização não é descartada — fica
   marcada e acontece assim que a interação termina. Assim o acionamento
   continua sendo o nativo, por mouse, toque ou teclado (Enter e Espaço), e
   nada é gravado ao pressionar: só no clique, como sempre foi. */
let apertandoNaFicha = false, redesenhoAdiado = false, apertoTimer = 0;

const dentroDaFicha = el => !!(el && el.closest && el.closest("#fiAberta"));

function comecaAperto() {
  apertandoNaFicha = true;
  clearTimeout(apertoTimer);
  /* válvula de segurança: se o soltar se perder (o ponteiro saiu da janela, a
     aba mudou), o redesenho não pode ficar parado para sempre */
  apertoTimer = setTimeout(terminaAperto, 2500);
}
function terminaAperto() {
  if (!apertandoNaFicha) return;
  apertandoNaFicha = false;
  clearTimeout(apertoTimer);
  if (redesenhoAdiado) { redesenhoAdiado = false; renderFichaAberta(); }
}

document.addEventListener("pointerdown", e => { if (dentroDaFicha(e.target)) comecaAperto(); }, true);
/* o `click` nasce depois do `pointerup`; soltar só libera no próximo ciclo
   para o clique chegar ao botão antes de qualquer redesenho */
document.addEventListener("pointerup", () => { if (apertandoNaFicha) setTimeout(terminaAperto, 0); }, true);
document.addEventListener("pointercancel", terminaAperto, true);
/* na bolha: roda depois do manipulador do próprio botão */
document.addEventListener("click", () => { if (apertandoNaFicha) terminaAperto(); });
document.addEventListener("keydown", e => {
  if ((e.key === "Enter" || e.key === " " || e.key === "Spacebar") && dentroDaFicha(e.target)) comecaAperto();
}, true);
document.addEventListener("keyup", () => { if (apertandoNaFicha) setTimeout(terminaAperto, 0); }, true);
window.addEventListener("blur", terminaAperto);

/* ===== UMA GRAVAÇÃO POR VEZ =====
   Toque duplo, ou um redesenho que recria o botão habilitado no meio do
   salvamento, não podem virar dois registros. A trava é por ação E por
   paciente, então salvar a ficha de A não bloqueia a de B. */
const SALVANDO = new Set();
const travaDe = (acao, pid) => acao + "|" + (pid || "");
const estaSalvando = (acao, pid) => SALVANDO.has(travaDe(acao, pid));

/* botões que precisam nascer desabilitados quando a ação já está em andamento,
   porque o redesenho os recria do zero */
const BOTOES_DE_SALVAR = {
  fiSalvar: "ficha", evSalvar: "evolucao", evRascunho: "evolucao",
  pcSalvar: "procedimento", lembSalvar: "lembrete", odoSalvar: "odontograma",
};
function marcaBotoesSalvando() {
  const pid = pidClinico(fiAtual);
  Object.entries(BOTOES_DE_SALVAR).forEach(([id, acao]) => {
    const el = $(id);
    if (el && estaSalvando(acao, pid)) el.disabled = true;
  });
  document.querySelectorAll("[data-evadendo]").forEach(el => {
    if (estaSalvando("adendo:" + el.getAttribute("data-evadendo"), pid)) el.disabled = true;
  });
}
function guardaDigitado() {
  const g = { pid: fichaNaTela, valores: {} };
  /* guarda TAMBÉM o campo vazio. Guardando só o preenchido, apagar não
     sobrevivia ao redesenho: o alerta que vem do mapa antigo era reposto no
     campo a cada atualização do banco, e no salvamento o texto apagado já
     tinha voltado. Resultado: não dava para apagar um alerta legado. */
  CAMPOS_EM_EDICAO.forEach(id => { const el = $(id); if (el) g.valores[id] = el.value; });
  document.querySelectorAll('[id^="evAd-"]').forEach(el => { g.valores[el.id] = el.value; });
  return g;
}
function devolveDigitado(g) {
  if (!g || !g.pid || g.pid !== pidClinico(fiAtual)) return;   /* nunca para outra pessoa */
  Object.entries(g.valores).forEach(([id, v]) => {
    const el = $(id);
    /* o que está na tela vale mais que o que o redesenho trouxe: enquanto a
       ficha está aberta, quem manda no campo é quem está escrevendo nele */
    if (el && el.value !== v) el.value = v;
  });
}

function renderFichaAberta() {
  const cx = $("fiAberta");
  /* alguém está apertando algo aqui dentro: a atualização não é descartada,
     fica marcada e o desenho acontece assim que a pessoa soltar */
  if (apertandoNaFicha) { redesenhoAdiado = true; return; }
  if (!fiAtual) { cx.hidden = true; fichaNaTela = ""; estado.legadoAberto = null; return; }
  /* a conferência do histórico antigo é uma tela à parte: ocupa o lugar da
     ficha, com título próprio e volta explícita, para que o material pendente
     não apareça misturado ao prontuário */
  if (estado.legadoAberto && estado.legadoAberto === pidClinico(fiAtual)) {
    cx.hidden = false;
    fichaNaTela = pidClinico(fiAtual);
    cx.innerHTML = telaLegadoHTML(fiAtual);
    ligaTelaLegado(fiAtual);
    return;
  }
  const digitado = guardaDigitado();
  const p = fiAtual, f = fichaDe(p.chave), ft = fatosDe(p);
  const et = f?.etapa || "novo";
  const hist = [...(f?.interacoes || [])].sort((a, b) => String(b.em).localeCompare(String(a.em)));
  cx.hidden = false;
  const al = alertaDe(p, f);
  cx.innerHTML =
    faixaAlerta(al) +
    `<div class="bloco-topo"><h3>${esc(p.nome)}</h3>` +
    `<span class="sub">${esc(cpfBr(p.cpf) || "sem CPF")} · ${esc(telefoneDe(p).rotulo)}</span>` +
    `<button class="btn-icone" id="fiFechar" style="margin-left:auto">Fechar ficha</button></div>` +
    `<div class="bloco-corpo">` +

    /* o que o sistema já sabe */
    `<div class="tiles" style="margin-bottom:14px">` +
    tile("Plano Vida Mais", ft.plano || "—",
      ft.titular ? (ft.tipo || "") + (ft.titular ? " de " + ft.titular : "") : "não é associado") +
    tile("Limpeza do ano", ft.limpezas.find(l => l.ano == new Date().getFullYear())
      ? dataBr(ft.limpezas.find(l => l.ano == new Date().getFullYear()).data) : "não fez",
      ft.veio ? "já esteve na clínica" : "", "",
      ft.limpezas.find(l => l.ano == new Date().getFullYear()) ? "ok" : (ft.veio ? "crit" : "warn")) +
    tile("Débito em aberto", ft.divida ? brl2(ft.divida) : "—",
      ft.procedimentos ? ft.procedimentos.slice(0, 80) : "", "", ft.divida ? "crit" : "ok") +
    tile("Faltas e perdidos", ft.perdido ? (ft.perdido.status || "pendente") : "—",
      ft.perdido?.ultima ? "última consulta " + dataBr(ft.perdido.ultima) : "") +
    `</div>` +

    /* ===== O CLÍNICO VEM PRIMEIRO =====
       Odontograma, evoluções recentes e o botão de registrar nova evolução
       ficam no alto da ficha, visíveis juntos. Antes estavam depois do funil,
       do registro de contato e da linha do tempo: o dentista precisava rolar
       a ficha inteira de CRM para chegar no prontuário. No monitor as duas
       colunas aparecem lado a lado; abaixo de 1100px empilham em sequência,
       sem aba nenhuma. */
    `<div class="ficha-clinica">` +
    `<div>` + blocoOdontograma(p) + `</div>` +
    `<div>` + blocoEvolucao(p) + blocoLembrete(p) + `</div>` +
    `</div>` +
    blocoProcedimentos(p) +

    /* funil */
    `<h4 style="margin:22px 0 8px">Relacionamento e contato</h4>` +
    `<div class="linha-form">` +
    `<div class="campo"><label for="fiEtapa">Etapa do funil</label><select id="fiEtapa">` +
    ETAPAS.map(x => `<option value="${x[0]}"${x[0] === et ? " selected" : ""}>${x[1]}</option>`).join("") +
    `</select></div>` +
    /* guarda endereço de e-mail: pede o dobro da coluna, senão aparece cortado */
    `<div class="campo largo"><label for="fiResp">Responsável</label>` +
    `<input id="fiResp" list="listaEquipe" value="${esc(f?.responsavel || estado.nome || "")}"></div>` +
    campoAlerta(p, al) +
    `<div class="campo"><label for="fiOrigem">Como chegou</label>` +
    `<input id="fiOrigem" list="listaOrigens" value="${esc(f?.origem || "")}" placeholder="Instagram, indicação, Vida Mais..."></div>` +
    `<div class="campo"><label for="fiPassoData">Próximo passo em</label>` +
    `<input type="date" id="fiPassoData" value="${esc(f?.passoData || "")}"></div>` +
    `<div class="campo" style="min-width:min(220px,100%)"><label for="fiPassoOque">Qual é o próximo passo</label>` +
    `<input id="fiPassoOque" value="${esc(f?.passoOque || "")}" placeholder="ligar, mandar orçamento..."></div>` +
    `<div class="campo" style="align-self:end"><button class="btn" id="fiSalvar">Salvar</button></div>` +
    `</div>` +

    /* nova interação */
    `<div class="linha-form" style="margin-top:4px">` +
    `<div class="campo"><label for="fiCanal">Registrar contato por</label><select id="fiCanal">` +
    CANAIS.map(c => `<option>${c}</option>`).join("") + `</select></div>` +
    `<div class="campo" style="min-width:min(300px,100%)"><label for="fiTexto">O que aconteceu</label>` +
    `<input id="fiTexto" placeholder="atendeu, pediu para ligar na segunda..."></div>` +
    `<div class="campo" style="align-self:end"><button class="btn" id="fiAddInt">Registrar contato</button></div>` +
    `</div>` +

    /* linha do tempo */
    `<h4 style="margin:16px 0 8px;font-size:14px">Linha do tempo</h4>` +
    (hist.length || ft.limpezas.length || ft.perdido
      ? `<div class="rolagem"><table><tbody>` +
        hist.map(i => `<tr><td style="white-space:nowrap;width:1%"><span class="pill azul">${esc(dataBr(String(i.em).slice(0, 10)))}</span></td>` +
          `<td style="white-space:normal"><strong>${esc(i.canal)}</strong> — ${esc(i.texto)}` +
          `<div class="pe" style="font-size:11.5px;color:var(--muted)">${esc(i.porNome || i.por || "")}</div></td></tr>`).join("") +
        ft.limpezas.map(l => `<tr><td style="white-space:nowrap;width:1%"><span class="pill ok">${esc(dataBr(l.data))}</span></td>` +
          `<td style="white-space:normal">Limpeza${l.extra ? " extra" : " do plano"} de ${esc(l.ano)}</td></tr>`).join("") +
        (ft.perdido?.ultima ? `<tr><td style="white-space:nowrap;width:1%"><span class="pill warn">${esc(dataBr(ft.perdido.ultima))}</span></td>` +
          `<td style="white-space:normal">Última consulta registrada${ft.perdido.prof ? " com " + esc(ft.perdido.prof) : ""}</td></tr>` : "") +
        `</tbody></table></div>`
      : `<div class="vazio"><strong>Nada registrado ainda</strong>Todo contato que a equipe registrar aparece aqui, com data e nome de quem fez.</div>`) +

    /* odontograma, procedimentos com antes e depois, e consultas */
    blocoConsultas(p) +
    /* o histórico antigo vem por último, depois do histórico atual, e só
       aparece quando há o que mostrar ou o que conferir */
    blocoLegado(p) +
    `</div>`;

  if ($("legConferir")) $("legConferir").onclick = () => {
    estado.legadoAberto = pidClinico(p);
    renderFichaAberta();
    const c = $("fiAberta");
    if (c && c.scrollIntoView) c.scrollIntoView({ block: "start" });
  };
  if ($("pcSalvar")) $("pcSalvar").onclick = () => salvaProcedimento(p);
  /* evolução: rascunho, finalização e adendo */
  const novoTexto = () => ($("evTexto")?.value || "").trim();
  const novoCro = () => $("evCro")?.value || "";
  if ($("evRascunho")) $("evRascunho").onclick = e =>
    gravaEvolucao(p, { texto: novoTexto(), cro: novoCro(), finalizar: false, botao: e.target });
  if ($("evSalvar")) $("evSalvar").onclick = e =>
    gravaEvolucao(p, { texto: novoTexto(), cro: novoCro(), finalizar: true, botao: e.target });
  cx.querySelectorAll("[data-evrasc]").forEach(b => b.onclick = () => {
    const id = b.getAttribute("data-evrasc");
    gravaEvolucao(p, { id, texto: ($("evEd-" + id)?.value || "").trim(),
      cro: $("evEdCro-" + id)?.value || "", finalizar: false, botao: b });
  });
  cx.querySelectorAll("[data-evfim]").forEach(b => b.onclick = () => {
    const id = b.getAttribute("data-evfim");
    gravaEvolucao(p, { id, texto: ($("evEd-" + id)?.value || "").trim(),
      cro: $("evEdCro-" + id)?.value || "", finalizar: true, botao: b });
  });
  cx.querySelectorAll("[data-evadendo]").forEach(b => b.onclick = () => {
    const id = b.getAttribute("data-evadendo");
    gravaAdendo(p, id, ($("evAd-" + id)?.value || "").trim(), $("evAdCro-" + id)?.value || "", b);
  });
  /* abre e fecha o formulário de adendo por pedido */
  /* abrir e fechar o adendo é tratado no ouvinte delegado de `ligaExtras`,
     como o resto do sistema. Medido: um `onclick` posto aqui não chegava a
     rodar no clique de verdade, porque a ficha se redesenha e troca o botão. */
  /* lembrete de contato: o atalho só PREENCHE a data, para ela aparecer na
     tela antes de salvar. Quem grava é o botão de criar. */
  cx.querySelectorAll("[data-lembprazo]").forEach(b => b.onclick = () => {
    const k = b.getAttribute("data-lembprazo");
    const meses = (PRAZOS_LEMBRETE.find(x => x[0] === k) || [])[2] || 0;
    if (!meses || !$("lembData")) return;
    $("lembData").value = dataEmMeses(meses);
    cx.querySelectorAll("[data-lembprazo]").forEach(x => x.classList.toggle("ativo", x === b));
    if ($("lembAviso")) $("lembAviso").textContent =
      "Vai ficar para " + dataBr($("lembData").value) + ". Confira e clique em criar lembrete.";
  });
  if ($("lembData")) $("lembData").oninput = () => {
    cx.querySelectorAll("[data-lembprazo]").forEach(x => x.classList.remove("ativo"));
    if ($("lembAviso") && $("lembData").value) $("lembAviso").textContent =
      "Vai ficar para " + dataBr($("lembData").value) + ". Confira e clique em criar lembrete.";
  };
  if ($("lembSalvar")) $("lembSalvar").onclick = e => criaLembrete(p, e.target);
  /* copiar o alerta antigo para esta pessoa é um CLIQUE, nunca automático */
  if ($("fiAlertaCopia")) $("fiAlertaCopia").onclick = () => {
    const al = alertaDe(p, fichaDe(p.chave));
    if ($("fiAlerta") && al.legado) {
      $("fiAlerta").value = al.legado;
      $("fiAlerta").focus();
      toast("Confira o texto e salve a ficha");
    }
  };
  /* desenho em andamento não pode ficar escondido: quem volta à ficha precisa
     saber que aquilo ainda não foi para o prontuário */
  if ($("odoAviso") && rascunhoOdoDe(pidClinico(p)))
    $("odoAviso").textContent = "Há marcações ainda não salvas neste odontograma. Clique em Salvar odontograma.";
  if ($("odoMapa")) {
    /* toque reconhecido por apertar e soltar na mesma face, sem depender do
       evento `click`, que não nasce quando a ficha se redesenha no meio */
    $("odoMapa").onpointerdown = odoPressiona;
    $("odoMapa").onpointerup = odoSolta;
    $("odoMapa").onpointercancel = () => { odoApertado = null; };
    $("odoMapa").onpointerleave = () => { odoApertado = null; };
    $("odoSalvar").onclick = () => salvaOdo(p);
    $("odoLimpar").onclick = () => {
      /* limpar também é edição: pertence a um pid, não ao sistema */
      const pid = pidClinico(p);
      if (!pid) { $("odoAviso").textContent =
        "Não dá para editar: este paciente não tem um cadastro único para identificar o odontograma."; return; }
      odoRascunhos[pid] = { pid, dentes: {} };
      odoRascunho = odoRascunhos[pid];
      desenhaOdo({});
      $("odoAviso").textContent = "Marcações apagadas na tela. Clique em Salvar para valer."; };
    cx.querySelectorAll("[data-tinta]").forEach(b => b.onclick = () => {
      odoPincel = b.getAttribute("data-tinta");
      cx.querySelectorAll("[data-tinta]").forEach(x => x.classList.toggle("ativo", x === b));
    });
  }
  /* fechar a ficha não joga fora o desenho em andamento: ele fica guardado
     para quando a pessoa voltar */
  $("fiFechar").onclick = () => { fiAtual = null; odoRascunho = null; renderFichaAberta(); };
  $("fiSalvar").onclick = () => salvaFicha(p);
  $("fiAddInt").onclick = () => addInteracao(p);
  /* por último: registra de quem é a ficha agora na tela, devolve o que a
     pessoa já tinha escrito e este redesenho acabou de apagar, e mantém
     desabilitado o botão de uma gravação que ainda está em andamento */
  fichaNaTela = pidClinico(p);
  devolveDigitado(digitado);
  marcaBotoesSalvando();
  /* as fotos entram agora, pela API do DOM, e não pelo HTML */
  /* as fotos do que já está vinculado entram junto com as do prontuário
     atual, sempre pelo DOM e nunca interpoladas no HTML */
  ligaFotos(procsDe(p).concat(
    legadoDoPaciente(p).origens
      .filter(o => o.colecao === "procedimentos")
      .flatMap(o => o.confirmados.map(u => u.item))));
}

function baseFicha(p) {
  /* o telefone guardado na ficha é o do cadastro desta pessoa, quando ela tem
     cadastro próprio: o agregado podia ser o do homônimo */
  return { chave: p.chave, cpf: soDigitos(p.cpf), nome: p.nome, telefone: telefoneDe(p).numero };
}
async function salvaFicha(p) {
  const trava = travaDe("ficha", pidClinico(p));
  if (SALVANDO.has(trava)) return;
  SALVANDO.add(trava);
  const bt = $("fiSalvar");
  if (bt) bt.disabled = true;
  const f = fichaDe(p.chave);
  /* lido ANTES de gravar: a gravação redesenha a ficha e esvazia o campo */
  const alertaDigitado = $("fiAlerta") ? String($("fiAlerta").value || "") : null;
  const dados = { ...baseFicha(p), ...(f || {}),
    etapa: $("fiEtapa").value,
    responsavel: $("fiResp").value.trim(),
    origem: $("fiOrigem").value.trim(),
    passoData: $("fiPassoData").value || "",
    passoOque: $("fiPassoOque").value.trim(),
    /* ALERTA CLÍNICO: SAIU DAQUI.
       O campo `alerta` (uma string só, vista e gravada por todos os homônimos
       sem CPF) e o mapa `alertasPorPid` continuam no documento, intocados,
       como histórico. O alerta que vale mora em `alertas/<pid>`, gravado
       separadamente por `salvaAlerta`, porque este documento de CRM é
       endereçado por uma chave que muda quando o CPF é preenchido. */
    alerta: f?.alerta || "",
    ...(f?.alertasPorPid ? { alertasPorPid: f.alertasPorPid } : {}),
    interacoes: f?.interacoes || [],
    criadoPor: f?.criadoPor || estado.email, criadoEm: f?.criadoEm || new Date().toISOString(),
    porNome: estado.nome, por: estado.email, em: new Date().toISOString() };
  try {
    await setDoc(doc(db, "contatos", p.chave), dados);
    if (!f) registra("Abriu ficha de paciente", p.nome, "");
    else if (f.etapa !== dados.etapa)
      registra("Mudou etapa do funil", p.nome, (ROT_ETAPA[f.etapa] || f.etapa || "novo") + " para " + ROT_ETAPA[dados.etapa]);
    /* o alerta é outro documento: se ele falhar, a pessoa precisa saber, senão
       sai daqui achando que a alergia ficou registrada */
    const erroAlerta = await salvaAlerta(p, alertaDigitado);
    const mesma = pidClinico(fiAtual) === pidClinico(p);
    const quem = mesma ? "" : " de " + p.nome;
    toast(erroAlerta ? "Ficha" + quem + " salva, mas " + erroAlerta : "Ficha" + quem + " salva");
  } catch (e) {
    toast("Não consegui salvar a ficha: " + e.message);
  } finally { SALVANDO.delete(trava); const b = $("fiSalvar"); if (b) b.disabled = false; }
}
async function addInteracao(p) {
  const texto = $("fiTexto").value.trim();
  if (!texto) { toast("Escreva o que aconteceu"); $("fiTexto").focus(); return; }
  const f = fichaDe(p.chave);
  const nova = { em: new Date().toISOString(), canal: $("fiCanal").value, texto,
    por: estado.email, porNome: estado.nome };
  /* a ficha guarda os 80 contatos mais recentes: o documento tem limite
     de tamanho no Firestore e ninguém trabalha um histórico maior */
  const hist = [...(f?.interacoes || []), nova].slice(-80);
  const dados = { ...baseFicha(p), ...(f || {}), interacoes: hist,
    etapa: f?.etapa || $("fiEtapa").value || "contato",
    responsavel: f?.responsavel || estado.nome || "",
    ultimoContato: nova.em, ultimoContatoPor: estado.nome,
    criadoPor: f?.criadoPor || estado.email, criadoEm: f?.criadoEm || new Date().toISOString(),
    por: estado.email, porNome: estado.nome, em: nova.em };
  try {
    await setDoc(doc(db, "contatos", p.chave), dados);
    $("fiTexto").value = "";
    toast("Contato registrado");
  } catch (e) { toast("Não consegui registrar"); }
}

["fqBusca", "fqEtapa", "fqResp", "fqPasso"].forEach(id => {
  const el = $(id); if (!el) return;
  el.oninput = el.onchange = renderFicha;
});
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-fiabre]");
  if (!b) return;
  const k = b.getAttribute("data-fiabre");
  fiAtual = achaPessoa(k);
  /* retoma o desenho em andamento DESTE paciente, se houver; o dos outros
     continua guardado e não aparece aqui */
  retomaRascunhoOdo(pidClinico(fiAtual));
  renderFichaAberta();
  $("fiAberta").scrollIntoView({ behavior: "smooth", block: "start" });
});

/* ===================== agenda da equipe =====================
   Dois tipos de item no mesmo calendário: o que a equipe lança à mão,
   guardado na coleção compromissos, e o que o próprio sistema calcula,
   como o retorno vencido da prospecção, que não é gravado e sim
   derivado na hora a partir da rotina de contato de cada clínica. */
const TIPOAG = {
  reuniao:     ["Reunião", "azul"],
  compromisso: ["Compromisso pessoal", "neutro"],
  folga:       ["Folga", "warn"],
  ferias:      ["Férias", "warn"],
  tarefa:      ["Tarefa do sistema", "ok"],
  outro:       ["Outro", "neutro"],
};
const DIASEM = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
let agMes = new Date().toISOString().slice(0, 7);

async function carregaAgenda() {
  if (estado.agCarregado) return;
  estado.agCarregado = true;
  if (!$("gData").value) $("gData").value = new Date().toISOString().slice(0, 10);
  onSnapshot(collection(db, "compromissos"), snap => {
    estado.compromissos = snap.docs.map(d => d.data()).filter(Boolean);
    preencheFiltrosAg();
    if (!$("v-agenda").hidden) renderAgenda();
    if (!$("v-painel").hidden) renderDiaDeHoje();
  }, () => toast("Não consegui ler a agenda"));
}
/* retornos de prospecção vencidos, derivados e não gravados */
function itensDoSistema() {
  return (estado.leads || [])
    .filter(l => (l.situacao || "novo") !== "nao" && cadenciaDe(l))
    .map(l => {
      const p = proximoContato(l);
      if (!p) return null;
      return { id: "sis-" + l.id, sistema: true, tipo: "tarefa", data: p,
        titulo: "Retornar contato: " + (l.clinica || l.dentista || "clínica"),
        quem: "", obs: (l.cidade || "") + " · " + (l.telefone || ""),
        atraso: atrasoContato(l) };
    }).filter(Boolean);
}
function todosItensAg() {
  return [...(estado.compromissos || []), ...itensDoSistema()];
}
function preencheFiltrosAg() {
  const dl = $("listaEquipe"), sq = $("gqQuem");
  if (!dl || !sq) return;
  const nomes = [...new Set([
    ...(estado.acesso || []).map(a => a.nome).filter(Boolean),
    ...(estado.compromissos || []).map(c => c.quem).filter(Boolean),
  ])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  dl.innerHTML = nomes.map(n => `<option value="${esc(n)}">`).join("");
  const v = sq.value;
  sq.innerHTML = '<option value="">De todo mundo</option><option value="__eu">Só os meus</option>';
  nomes.forEach(n => sq.add(new Option(n, n)));
  sq.value = v;
}
function renderAgTiles(itens) {
  const hoje = new Date().toISOString().slice(0, 10);
  const d7 = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const noDia = itens.filter(i => i.data === hoje).length;
  const semana = itens.filter(i => i.data >= hoje && i.data <= d7).length;
  const atrasados = itens.filter(i => i.sistema && i.atraso > 0).length;
  const meus = itens.filter(i => !i.sistema && normaliza(i.quem) === normaliza(estado.nome)).length;
  $("agTiles").innerHTML =
    tile("Hoje", noDia || "—", "compromissos de hoje", "destaque", noDia ? "warn" : "") +
    tile("Próximos 7 dias", semana || "—") +
    tile("Retornos vencidos", atrasados || "—", "prospecção fora do prazo", "", atrasados ? "crit" : "ok") +
    tile("Meus compromissos", meus || "—", "lançados no seu nome");
}
function renderAgenda() {
  const itens = todosItensAg();
  renderAgTiles(itens);

  /* ---- calendário do mês ---- */
  const [ano, mes] = agMes.split("-").map(Number);
  const prim = new Date(Date.UTC(ano, mes - 1, 1));
  const nDias = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const vazio = prim.getUTCDay();
  const hoje = new Date().toISOString().slice(0, 10);
  $("agMesTit").textContent = MESES[mes - 1] + " de " + ano;
  const porDia = {};
  itens.filter(i => String(i.data).slice(0, 7) === agMes)
       .forEach(i => (porDia[i.data] = porDia[i.data] || []).push(i));
  let cal = `<div class="cal">` + DIASEM.map(d => `<div class="cal-cab">${d}</div>`).join("");
  for (let i = 0; i < vazio; i++) cal += `<div class="cal-dia fora"></div>`;
  for (let d = 1; d <= nDias; d++) {
    const iso = `${ano}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const lista = porDia[iso] || [];
    cal += `<div class="cal-dia${iso === hoje ? " hoje" : ""}">` +
      `<div class="cal-num">${d}</div>` +
      lista.slice(0, 4).map(i =>
        `<div class="cal-item ${i.sistema ? "sis" : esc(i.tipo)}" title="${esc(i.titulo)}">` +
        (i.hora ? `<b>${esc(i.hora)}</b> ` : "") + esc(i.titulo) + `</div>`).join("") +
      (lista.length > 4 ? `<div class="cal-mais">+${lista.length - 4}</div>` : "") +
      `</div>`;
  }
  cal += `</div>`;
  $("agCal").innerHTML = cal;

  /* ---- lista do mês ---- */
  const t = $("tabAgenda");
  const fq = $("gqQuem").value, ft = $("gqTipo").value;
  let lista = itens.filter(i => String(i.data).slice(0, 7) === agMes);
  if (fq === "__eu") lista = lista.filter(i => normaliza(i.quem) === normaliza(estado.nome));
  else if (fq) lista = lista.filter(i => i.quem === fq);
  if (ft === "__sis") lista = lista.filter(i => i.sistema);
  else if (ft) lista = lista.filter(i => !i.sistema && i.tipo === ft);
  lista.sort((a, b) => String(a.data).localeCompare(String(b.data)) ||
    String(a.hora || "").localeCompare(String(b.hora || "")));
  if (!lista.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada neste mês</strong>` +
      `Lance um compromisso acima ou troque o mês.</div></td></tr></tbody>`;
    return;
  }
  t.innerHTML = `<thead><tr><th>Data</th><th>O que é</th><th>Tipo</th><th>De quem</th>` +
    `<th>Observação</th><th>Lançado por</th><th></th></tr></thead><tbody>` +
    lista.map(i => {
      const [rot, cor] = i.sistema ? ["Retorno do sistema", "crit"] : (TIPOAG[i.tipo] || TIPOAG.outro);
      return `<tr><td style="white-space:nowrap"><span class="pill ${i.data === hoje ? "warn" : "neutro"}">` +
        `${esc(dataBr(i.data))}</span>` +
        (i.hora ? `<div class="pe" style="font-size:11.5px;color:var(--muted)">${esc(i.hora)}</div>` : "") +
        (i.ate && i.ate !== i.data ? `<div class="pe" style="font-size:11.5px;color:var(--muted)">até ${esc(dataBr(i.ate))}</div>` : "") +
        `</td>` +
        `<td style="white-space:normal;max-width:260px"><div class="nome-prof">${esc(i.titulo)}</div></td>` +
        `<td><span class="pill ${cor}">${rot}</span>` +
        (i.sistema && i.atraso > 0 ? `<div class="pe" style="font-size:11.5px;color:var(--crit)">${i.atraso} d em atraso</div>` : "") + `</td>` +
        `<td style="white-space:normal;max-width:180px">${esc(i.quem || "Equipe toda")}</td>` +
        `<td style="white-space:normal;max-width:240px">${esc(i.obs || "—")}</td>` +
        `<td style="white-space:normal;max-width:170px">${i.sistema ? '<span style="color:var(--muted)">calculado</span>'
            : `<div class="nome-prof" style="font-size:12px">${esc(i.criadoPorNome || i.criadoPor || "—")}</div>`}</td>` +
        `<td>${!i.sistema && (estado.admin || i.criadoPor === estado.email)
            ? `<button class="btn-icone" data-gdel="${esc(i.id)}">Remover</button>` : ""}</td></tr>`;
    }).join("") + `</tbody>`;
}
["gqQuem", "gqTipo"].forEach(id => { const el = $(id); if (el) el.onchange = renderAgenda; });
$("agAnt") && ($("agAnt").onclick = () => {
  const [a, m] = agMes.split("-").map(Number);
  agMes = new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7); renderAgenda();
});
$("agProx") && ($("agProx").onclick = () => {
  const [a, m] = agMes.split("-").map(Number);
  agMes = new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 7); renderAgenda();
});
$("agHoje") && ($("agHoje").onclick = () => { agMes = new Date().toISOString().slice(0, 7); renderAgenda(); });

$("gAdd") && ($("gAdd").onclick = async () => {
  const titulo = $("gTitulo").value.trim(), data = $("gData").value;
  if (!titulo) { toast("Escreva o que é"); $("gTitulo").focus(); return; }
  if (!data) { toast("Escolha a data"); $("gData").focus(); return; }
  const id = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
  try {
    await setDoc(doc(db, "compromissos", id), {
      id, titulo, tipo: $("gTipo").value, data, ate: $("gAte").value || "",
      hora: $("gHora").value || "", quem: $("gQuem").value.trim(), obs: $("gObs").value.trim(),
      criadoPor: estado.email, criadoPorNome: estado.nome, criadoEm: new Date().toISOString()
    });
    ["gTitulo", "gHora", "gObs", "gAte"].forEach(x => $(x).value = "");
    agMes = data.slice(0, 7);
    toast("Compromisso lançado");
  } catch (e) { toast("Não consegui lançar"); }
});
document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-gdel]");
  if (!b) return;
  const id = b.getAttribute("data-gdel");
  if (b.dataset.confirma === "1") {
    try { await deleteDoc(doc(db, "compromissos", id)); registra("Removeu compromisso", id, ""); }
    catch (err) { toast("Não consegui remover"); }
    return;
  }
  b.dataset.confirma = "1"; b.textContent = "Confirmar";
  setTimeout(() => { if (b.isConnected) { b.dataset.confirma = ""; b.textContent = "Remover"; } }, 4000);
});

/* ===================== auditoria =====================
   Só a conta dona enxerga. As regras do Firestore recusam update e
   delete nesta coleção, então um registro gravado não some nem é
   alterado por ninguém, inclusive pela própria conta dona. */
async function carregaAuditoria() {
  if (estado.audCarregado || !estado.contaOriginal) return;
  estado.audCarregado = true;
  onSnapshot(collection(db, "auditoria"), snap => {
    estado.aud = snap.docs.map(d => d.data()).filter(Boolean)
      .sort((a, b) => String(b.em).localeCompare(String(a.em)));
    preencheFiltrosAud();
    if (!$("v-auditoria").hidden) renderAuditoria();
  }, () => toast("Não consegui ler a auditoria"));
}
function preencheFiltrosAud() {
  const sq = $("xqQuem"), sa = $("xqAcao");
  if (!sq || !sa) return;
  const vq = sq.value, va = sa.value;
  const quem = [...new Set(estado.aud.map(x => x.por).filter(Boolean))].sort();
  const acoes = [...new Set(estado.aud.map(x => x.acao).filter(Boolean))].sort();
  sq.innerHTML = '<option value="">Todo mundo</option>';
  quem.forEach(x => sq.add(new Option(x, x)));
  sa.innerHTML = '<option value="">Todas as ações</option>';
  acoes.forEach(x => sa.add(new Option(x, x)));
  sq.value = vq; sa.value = va;
}
function quandoCurto(iso) {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return "—";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit",
    hour: "2-digit", minute: "2-digit" });
}
function renderAuditoria() {
  const t = $("tabAuditoria");
  if (!estado.aud.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada registrado ainda</strong>` +
      `O registro vale daqui para a frente, nas próximas remoções, liberações e importações.</div></td></tr></tbody>`;
    $("audSub").textContent = ""; $("audTiles").innerHTML = ""; return;
  }
  const agora = Date.now();
  const dias = x => (agora - new Date(x.em).getTime()) / 86400000;
  const d7 = estado.aud.filter(x => dias(x) <= 7).length;
  const rem = estado.aud.filter(x => String(x.acao).startsWith("Removeu")).length;
  const pessoas = new Set(estado.aud.map(x => x.por)).size;
  $("audTiles").innerHTML =
    tile("Registros", estado.aud.length.toLocaleString("pt-BR")) +
    tile("Nos últimos 7 dias", d7 || "—", "", "destaque", d7 ? "warn" : "") +
    tile("Remoções", rem || "—", "exclusões de registros", "", rem ? "crit" : "") +
    tile("Pessoas que mexeram", pessoas);

  const q = normaliza($("xqBusca").value.trim());
  const fq = $("xqQuem").value, fa = $("xqAcao").value, fd = +$("xqDias").value;
  let itens = estado.aud;
  if (fd) itens = itens.filter(x => dias(x) <= fd);
  if (fq) itens = itens.filter(x => x.por === fq);
  if (fa) itens = itens.filter(x => x.acao === fa);
  if (q) itens = itens.filter(x => normaliza(`${x.acao} ${x.alvo} ${x.detalhe} ${x.por} ${x.porNome}`).includes(q));

  $("audSub").textContent = `${itens.length.toLocaleString("pt-BR")} de ${estado.aud.length.toLocaleString("pt-BR")} registros`;
  if (!itens.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada com esses filtros</strong>` +
      `Aumente o período ou limpe a busca.</div></td></tr></tbody>`;
    return;
  }
  t.innerHTML = `<thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Registro</th><th>Detalhe</th></tr></thead><tbody>` +
    itens.slice(0, 500).map(x => {
      const crit = String(x.acao).startsWith("Removeu");
      return `<tr><td style="white-space:nowrap">${esc(quandoCurto(x.em))}</td>` +
        `<td style="white-space:normal;max-width:230px"><div class="nome-prof">${esc(x.porNome || "—")}</div>` +
        `<div class="pe" style="font-size:11.5px;color:var(--muted)">${esc(x.por)}</div></td>` +
        `<td><span class="pill ${crit ? "crit" : "neutro"}">${esc(x.acao)}</span></td>` +
        `<td style="white-space:normal;max-width:260px">${esc(x.alvo || "—")}</td>` +
        `<td style="white-space:normal;max-width:260px">${esc(x.detalhe || "—")}</td></tr>`;
    }).join("") + `</tbody>`;
}
["xqBusca", "xqQuem", "xqAcao", "xqDias"].forEach(id => {
  const el = $(id);
  if (el) el.addEventListener(id === "xqBusca" ? "input" : "change", renderAuditoria);
});

/* ===================== limpezas V+B (Vida Mais Benefícios) ===================== */
/* Um documento por contrato, com os membros dentro. São 1.940 contratos para
   7.126 vidas: guardar vida por vida estouraria a cota gratuita de leitura do
   Firestore toda vez que alguém abrisse a aba. */
const ANO_DIREITO = () => +($("lqAno")?.value) || new Date().getFullYear();

async function carregaLimpezas() {
  if (estado.limCarregado) return;
  estado.limCarregado = true;
  onSnapshot(collection(db, "limpezas"), snap => {
    estado.lim = snap.docs.map(d => d.data()).filter(Boolean);
    preencheFiltrosLim();
    if (!$("v-limpezas").hidden) renderLimpezas();
  }, () => toast("Não consegui ler as limpezas V+B"));
}

/* achata contratos em pessoas, que é como a recepção trabalha */
function vidasLim(ano) {
  const out = [];
  for (const c of estado.lim) {
    for (const m of (c.membros || [])) {
      const feita = (m.limpezas || {})[ano] || "";
      const origem = (m.origens || {})[ano] || "";
      const extras = ((m.extras || {})[ano]) || [];
      out.push({
        ...m, contrato: c.id, titular: c.titular, plano: c.plano || "",
        adesao: c.adesao || "", feita, origem, extras,
        sit: feita ? "fez" : (m.veio ? "veio" : "naoveio")
      });
    }
  }
  return out;
}

function preencheFiltrosLim() {
  const sp = $("lqPlano"), sa = $("lqAno");
  if (!sp || !sa) return;
  const vp = sp.value;
  const planos = [...new Set(estado.lim.map(c => c.plano).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
  sp.innerHTML = '<option value="">Todos os planos</option>';
  planos.forEach(x => sp.add(new Option(x, x)));
  sp.value = vp;
  if (!sa.options.length) {
    const atual = new Date().getFullYear();
    for (let a = atual + 1; a >= atual - 3; a--) sa.add(new Option(a, a));
    sa.value = atual;
  }
}

function renderLimTiles(vidas) {
  const fez = vidas.filter(v => v.sit === "fez").length;
  const veio = vidas.filter(v => v.sit === "veio").length;
  const naoveio = vidas.filter(v => v.sit === "naoveio").length;
  const tot = vidas.length;
  const pct = tot ? (100 * fez / tot) : 0;
  const fim = new Date(ANO_DIREITO(), 11, 31);
  const faltam = Math.max(0, Math.ceil((fim - new Date()) / 86400000));
  $("limTiles").innerHTML =
    tile("Direito no ano", tot.toLocaleString("pt-BR") || "—", "uma limpeza por pessoa") +
    tile("Já usaram", fez.toLocaleString("pt-BR") || "—", tot ? pct.toFixed(1) + "% dos associados" : "", "",
         pct >= 30 ? "ok" : pct >= 15 ? "warn" : "crit") +
    tile("Veio e não fez", veio.toLocaleString("pt-BR") || "—", "esteve na clínica este ano", "destaque", veio ? "warn" : "") +
    tile("Não veio", naoveio.toLocaleString("pt-BR") || "—", "nenhum atendimento no ano") +
    tile("Mais de uma limpeza", vidas.filter(v => (v.extras||[]).length).length || "—",
         "conferir contra o faturamento", "", vidas.some(v => (v.extras||[]).length) ? "warn" : "") +
    tile("Dias até vencer", faltam, "o direito renova em 1º de janeiro", "", faltam <= 60 ? "crit" : "");
}

const ROTSIT = { fez: ["Fez a limpeza","ok"], veio: ["Veio e não fez","warn"], naoveio: ["Não veio","crit"] };

function renderLimpezas() {
  const t = $("tabLimpezas");
  if (!estado.lim.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nenhum associado importado</strong>` +
      `Suba a planilha de limpezas V+B pela aba Importar.</div></td></tr></tbody>`;
    $("limSub").textContent = ""; $("limTiles").innerHTML = ""; return;
  }
  const ano = ANO_DIREITO();
  const todas = vidasLim(ano);
  renderLimTiles(todas);

  const q = normaliza($("lqBusca").value.trim());
  const qd = soDigitos($("lqBusca").value);
  const fs = $("lqSit").value, fp = $("lqPlano").value, ft = $("lqTipo").value;

  let itens = todas;
  if (fs === "naofez") itens = itens.filter(v => v.sit !== "fez");
  else if (fs) itens = itens.filter(v => v.sit === fs);
  if (fp) itens = itens.filter(v => v.plano === fp);
  if (ft) itens = itens.filter(v => v.tipo === ft);
  if (q || qd) itens = itens.filter(v => normaliza(v.nome).includes(q) ||
    normaliza(v.titular).includes(q) || (qd && (soDigitos(v.cpf).includes(qd) || soDigitos(v.tel).includes(qd))));

  /* ordem alfabética por titular, com a família junta: o titular abre o bloco
     e os dependentes vêm em seguida. A prioridade continua acessível pelo
     filtro de situação, que já abre em "Veio e não fez". */
  itens.sort((a,b) =>
    String(a.titular).localeCompare(String(b.titular),"pt-BR") ||
    (a.tipo === "Titular" ? 0 : 1) - (b.tipo === "Titular" ? 0 : 1) ||
    String(a.nome).localeCompare(String(b.nome),"pt-BR"));

  $("limSub").textContent = `${itens.length.toLocaleString("pt-BR")} de ${todas.length.toLocaleString("pt-BR")} associados · direito de ${ano}`;
  if (!itens.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada com esses filtros</strong>` +
      `Limpe a busca ou troque a situação.</div></td></tr></tbody>`;
    return;
  }
  let titAnt = null;
  /* Menos colunas, mais informação em cada uma: o CPF entra embaixo do
     nome e o plano embaixo do titular. Era isso que esticava a tabela
     para fora da tela e abria aqueles vãos entre as colunas. */
  t.innerHTML = `<thead><tr><th>Situação</th><th>Pessoa</th><th>Titular e plano</th>` +
    `<th>Adesão</th><th>Telefone</th><th>Limpeza de ${ano}</th>` +
    `<th>O que fez na clínica</th><th></th></tr></thead><tbody>` +
    itens.slice(0, 600).map(v => {
      const [rot, nv] = ROTSIT[v.sit];
      const zap = linkZap(v.tel);
      const novoTit = v.titular !== titAnt; titAnt = v.titular;
      return `<tr><td><span class="pill ${nv}">${rot}</span></td>` +
        `<td style="white-space:normal;max-width:210px"><div class="nome-prof">${esc(v.nome)}</div>` +
        `<div class="pe" style="font-size:11.5px;color:var(--muted)">${esc(v.tipo)} · ${esc(cpfBr(v.cpf))}</div></td>` +
        `<td style="white-space:normal;max-width:190px">` +
        (novoTit ? esc(v.titular) : '<span style="color:var(--muted)">idem</span>') +
        `<div class="pe" style="font-size:11.5px;color:var(--muted)">${esc(v.plano || "—")}</div></td>` +
        `<td><input class="ades" data-lad="${esc(v.contrato)}" value="${esc(v.adesao)}" placeholder="dd/mm/aaaa" style="width:98px"></td>` +
        `<td>${esc(telBr(v.tel))}` +
        (zap ? `<div><a class="zap" href="${zap}" target="_blank" rel="noopener">abrir no WhatsApp</a></div>` : "") + `</td>` +
        `<td>${v.feita ? `<span class="pill ok">${esc(dataBr(v.feita))}</span>` : "—"}` +
        ((v.extras || []).length ? `<div class="pe" style="font-size:11px;color:var(--warn,#B9770E)">` +
          `mais ${v.extras.length}: ${v.extras.map(x => esc(dataBr(x))).join(", ")}</div>` : "") +
        (v.feita && v.origem ? `<div class="pe" style="font-size:11px;color:var(--muted)">${esc(v.origem)}</div>` : "") +
        (v.feita && v.trecho ? `<div class="pe" style="font-size:11px;color:var(--muted);white-space:normal;max-width:200px">${esc(v.trecho)}</div>` : "") + `</td>` +
        `<td style="white-space:normal;max-width:210px">${v.oque
            ? (v.oque === "Sem anotação no prontuário"
                ? `<span style="color:var(--crit,#C0392B);font-style:italic">${esc(v.oque)}</span>`
                : esc(v.oque))
            : "—"}</td>` +
        `<td>${v.feita
            ? `<button class="btn-icone" data-ldesf="${esc(v.contrato)}|${esc(v.cpf)}">Desfazer</button>`
            : `<button class="btn-icone" data-lfeita="${esc(v.contrato)}|${esc(v.cpf)}">Marcar feita</button>`}</td>` +
        `</tr>`;
    }).join("") + `</tbody>`;
}
["lqBusca","lqSit","lqPlano","lqTipo","lqAno"].forEach(id => {
  const el = $(id);
  if (el) el.addEventListener(id === "lqBusca" ? "input" : "change", renderLimpezas);
});

/* marcar e desfazer a limpeza do ano */
async function gravaLimpeza(contrato, cpf, dataIso) {
  const c = estado.lim.find(x => x.id === contrato);
  if (!c) return;
  const ano = ANO_DIREITO();
  const membros = (c.membros || []).map(m => {
    if (soDigitos(m.cpf) !== soDigitos(cpf)) return m;
    const lz = { ...(m.limpezas || {}) };
    const og = { ...(m.origens || {}) };
    if (dataIso) { lz[ano] = dataIso; og[ano] = "marcado na recepção"; }
    else { delete lz[ano]; delete og[ano]; }
    return { ...m, limpezas: lz, origens: og };
  });
  try {
    await updateDoc(doc(db, "limpezas", contrato),
      { membros, atualizadoPor: estado.email, atualizadoEm: new Date().toISOString() });
    toast(dataIso ? "Limpeza registrada" : "Registro desfeito");
  } catch (e) { toast("Não consegui gravar"); }
}
document.addEventListener("click", e => {
  const bf = e.target.closest?.("[data-lfeita]");
  if (bf) { const [c, cpf] = bf.getAttribute("data-lfeita").split("|");
    gravaLimpeza(c, cpf, new Date().toISOString().slice(0,10)); return; }
  const bd = e.target.closest?.("[data-ldesf]");
  if (bd) { const [c, cpf] = bd.getAttribute("data-ldesf").split("|");
    gravaLimpeza(c, cpf, ""); return; }
});
/* data de adesão, preenchida à mão pelo NexUP */
document.addEventListener("change", async e => {
  const el = e.target;
  if (!el.dataset?.lad) return;
  const v = el.value.trim();
  if (v && !/^\d{2}\/\d{2}\/\d{4}$/.test(v)) { toast("Use o formato dd/mm/aaaa"); return; }
  try {
    await updateDoc(doc(db, "limpezas", el.dataset.lad),
      { adesao: v, atualizadoPor: estado.email, atualizadoEm: new Date().toISOString() });
    toast("Adesão salva");
  } catch (err) { toast("Não consegui salvar a adesão"); }
});

/* ===== apagar tudo de uma importação =====
   Dois cliques, só para a conta dona, e sempre com registro na auditoria.
   Apaga em lotes porque o Firestore não aceita uma remoção em massa. */
const ZERAR = {
  limZerar: { col: "limpezas",    rot: "limpezas V+B",              ids: () => estado.lim.map(x => x.id) },
  /* a chave do estado.agenda é o próprio id do documento */
  zerAg:    { col: "agenda",      rot: "agendamentos e faltas",     ids: () => Object.keys(estado.agenda) },
  /* precos guarda um documento por grupo, com os itens dentro */
  zerPr:    { col: "precos",      rot: "tabela de preços",          ids: () => [...new Set(estado.precos.map(x => slug(x.grupo)))] },
  zerRc:    { col: "recuperacao", rot: "prospecção de perdidos",   ids: () => estado.recup.map(x => String(x.id)) },
  zerFi:    { col: "financeiro",  rot: "contas a receber",          ids: () => estado.fin.map(x => String(x.id)) },
  zerEx:    { col: "exames",      rot: "exames por dentista",      ids: () => estado.exames.map(x => String(x.id)) },
  zerEx2:   { col: "exames",      rot: "exames por dentista",      ids: () => estado.exames.map(x => String(x.id)) },
  zerLe:    { col: "leads",       rot: "dentistas da prospecção",   ids: () => estado.leads.map(x => String(x.id)) },
  zerBa:    { col: "cadastro",    rot: "cadastro de pacientes",     ids: () => estado.base.map(x => String(x.id)) },
  zerCo:    { col: "consultas",   rot: "histórico de consultas",    ids: () => Object.keys(estado.consultas || {}) },
  zerPc:    { col: "procedimentos", rot: "procedimentos com foto",   ids: () => estado.procs.map(x => String(x.id)) },
  zerOr:    { col: "orcamentos",  rot: "orçamentos",               ids: () => estado.orc.map(x => String(x.id)) },
  zerTp:    { col: "catalogo",    rot: "a tabela de procedimentos", ids: () => estado.cat.map(x => String(x.id)) },
  zerEs:    { col: "estoque",     rot: "o estoque",                ids: () => estado.est.map(x => String(x.id)) },
  zerPl:    { col: "planos",      rot: "os planos",                 ids: () => estado.planos.map(x => String(x.id)) },
};
async function apagaTudo(b) {
  const cfg = ZERAR[b.id];
  if (!cfg) return;
  if (!estado.dono) { toast("Só a conta dona apaga tudo de uma vez"); return; }
  let ids = [];
  try { ids = [...new Set(cfg.ids().filter(Boolean))]; } catch (e) { ids = []; }
  if (!ids.length) { toast("Não há nada para apagar aqui"); return; }
  if (b.dataset.confirma !== "1") {
    b.dataset.confirma = "1";
    b.textContent = `Confirmar: apagar ${ids.length.toLocaleString("pt-BR")} registros`;
    setTimeout(() => { if (b.isConnected) { b.dataset.confirma = ""; b.textContent = "Selecionar todos e apagar"; } }, 6000);
    return;
  }
  b.disabled = true;
  const total = ids.length;
  try {
    let lote = writeBatch(db), n = 0, feitos = 0;
    for (const id of ids) {
      lote.delete(doc(db, cfg.col, id));
      feitos++;
      if (++n >= 300) { await lote.commit(); lote = writeBatch(db); n = 0; b.textContent = `Apagando ${feitos} de ${total}...`; }
    }
    if (n) await lote.commit();
    registra("Apagou tudo: " + cfg.rot, cfg.col, `${total} registros`);
    b.textContent = "Apagado"; toast(`${total} registros apagados`);
  } catch (e) {
    b.disabled = false; b.dataset.confirma = ""; b.textContent = "Tentar de novo";
    toast(e.code === "permission-denied" ? "Sem permissão para apagar" : "Falhou ao apagar");
  }
}
document.addEventListener("click", e => {
  const b = e.target.closest?.("button.zerar, #limZerar");
  if (b && ZERAR[b.id]) apagaTudo(b);
});

/* --- importação da planilha de limpezas --- */
function extraiLimpezas(wb, ano) {
  let aba = null;
  wb.SheetNames.forEach(n => { if (normaliza(n).includes("LIMPEZAS POR FAMILIA")) aba = n; });
  if (!aba) aba = wb.SheetNames[0];
  const linhas = XLSX.utils.sheet_to_json(wb.Sheets[aba], { header: 1, defval: null, blankrows: false, raw: false });
  const h = achaCabecalho(linhas, ["PESSOA", "CPF", "TELEFONE", "PLANO"]);
  if (h < 0) return null;
  const c = mapaColunas(linhas[h] || []);
  const iTit = c.ix("TITULAR", "TITULAR DO PLANO"), iPlano = c.ix("PLANO"), iAde = c.ix("ADESAO"),
    iNome = c.ix("PESSOA"), iTipo = c.ix("TITULAR OU DEPENDENTE"), iCpf = c.ix("CPF"),
    iTel = c.ix("TELEFONE"), iVeio = c.ix("ESTEVE NA CLINICA"), iLimp = c.ix("LIMPEZA EM"),
    iOut = c.ix("OUTRAS LIMPEZAS NO ANO", "OUTRAS LIMPEZAS"),
    iOque = c.ix("O QUE FEZ NA CLINICA"),
    iTre = c.ix("O QUE O PRONTUARIO REGISTROU", "PRONTUARIO");
  const contratos = {};
  let tit = "", plano = "", ade = "";
  for (let i = h + 1; i < linhas.length; i++) {
    const L = linhas[i] || [];
    const g = j => (j >= 0 && L[j] != null) ? String(L[j]).trim() : "";
    if (g(iTit)) { tit = g(iTit); plano = g(iPlano); ade = g(iAde); }
    const nome = g(iNome);
    if (!nome || !tit) continue;
    const id = slug(tit).slice(0, 180);
    const ct = contratos[id] || (contratos[id] = { id, titular: tit, plano, adesao: ade, membros: [] });
    const d = isoDe(g(iLimp));
    /* a data tem barra dentro, entao nao da para quebrar por separador:
       extrai todas as datas no formato dd/mm/aaaa ou aaaa-mm-dd */
    const extras = (g(iOut).match(/\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2}/g) || [])
      .map(x => isoDe(x)).filter(Boolean);
    const m = { nome, tipo: g(iTipo) || "Dependente", cpf: soDigitos(g(iCpf)), tel: g(iTel),
      veio: normaliza(g(iVeio)) === "SIM", trecho: g(iTre), oque: g(iOque), limpezas: {}, extras: {} };
    if (d) { m.limpezas[ano] = d; m.origens = { [ano]: "prontuário do Simples Dental" }; }
    if (extras.length) m.extras[ano] = extras;
    ct.membros.push(m);
  }
  return Object.values(contratos);
}
$("impLiArq") && ($("impLiArq").onchange = async () => {
  const alvo = $("impLiPreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const wb = await lerArquivo($("impLiArq"));
    const ano = +$("impLiAno").value || new Date().getFullYear();
    const lista = extraiLimpezas(wb, ano);
    if (!lista) {
      alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não reconheci o formato. ` +
        `Esperava a aba Limpezas por família, com as colunas Titular, Pessoa, CPF e Limpeza em ${ano}.</p>`;
      return;
    }
    const vidas = lista.reduce((n, c) => n + c.membros.length, 0);
    const fez = lista.reduce((n, c) => n + c.membros.filter(m => m.limpezas[ano]).length, 0);
    const veio = lista.reduce((n, c) => n + c.membros.filter(m => m.veio && !m.limpezas[ano]).length, 0);
    alvo.innerHTML = `<div class="rolagem" style="margin-top:12px"><table><thead><tr><th>O que foi lido</th>` +
      `<th class="n">Quantidade</th></tr></thead><tbody>` +
      `<tr><td class="nome-prof">Contratos</td><td class="n">${lista.length.toLocaleString("pt-BR")}</td></tr>` +
      `<tr><td class="nome-prof">Vidas</td><td class="n">${vidas.toLocaleString("pt-BR")}</td></tr>` +
      `<tr><td class="nome-prof">Já fizeram a limpeza de ${ano}</td><td class="n">${fez.toLocaleString("pt-BR")}</td></tr>` +
      `<tr><td class="nome-prof">Vieram à clínica e não fizeram</td><td class="n">${veio.toLocaleString("pt-BR")}</td></tr>` +
      `</tbody></table></div>` +
      `<p class="pe" style="margin-top:10px">Gravar substitui os contratos de mesmo titular e preserva as limpezas de outros anos.</p>` +
      `<div style="margin-top:10px"><button class="btn" id="impLiOk">Gravar ${lista.length} contratos</button></div>`;
    $("impLiOk").onclick = () => gravaLimpezas(lista, ano);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});
async function gravaLimpezas(lista, ano) {
  const btn = $("impLiOk");
  btn.disabled = true;
  const antes = {}; estado.lim.forEach(c => antes[c.id] = c);
  try {
    let lote = writeBatch(db), n = 0;
    for (let i = 0; i < lista.length; i++) {
      const c = lista[i];
      const velho = antes[c.id];
      /* preserva limpezas de outros anos e marcações feitas na recepção */
      if (velho) {
        const porCpf = {}; (velho.membros || []).forEach(m => porCpf[soDigitos(m.cpf)] = m);
        c.membros = c.membros.map(m => {
          const v = porCpf[soDigitos(m.cpf)];
          if (!v) return m;
          const lz = { ...(v.limpezas || {}), ...m.limpezas };
          const og = { ...(v.origens || {}), ...(m.origens || {}) };
          if (!m.limpezas[ano] && (v.limpezas || {})[ano]) {
            lz[ano] = v.limpezas[ano];
            og[ano] = (v.origens || {})[ano] || "marcado na recepção";
          }
          const ex = { ...(v.extras || {}), ...(m.extras || {}) };
          return { ...m, limpezas: lz, origens: og, extras: ex };
        });
        if (!c.adesao && velho.adesao) c.adesao = velho.adesao;
      }
      lote.set(doc(db, "limpezas", c.id), { ...c, em: new Date().toISOString(), por: estado.email });
      if (++n >= 300) { btn.textContent = `Gravando ${i + 1} de ${lista.length}...`; await lote.commit(); lote = writeBatch(db); n = 0; }
    }
    if (n) await lote.commit();
    btn.textContent = "Importado";
    toast(`${lista.length} contratos gravados`);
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

/* ---- prospecção: ordem das cidades e cadência de contato ----
   A gestão trabalha Guará primeiro, depois Orlândia, depois São Joaquim
   da Barra. O resto vem no fim, em ordem alfabética. */
const ORDEM_CIDADE = ["GUARA", "ORLANDIA", "SAO JOAQUIM DA BARRA"];
const posCidade = c => {
  const i = ORDEM_CIDADE.indexOf(normaliza(c).trim());
  return i < 0 ? ORDEM_CIDADE.length : i;
};
/* o contato se repete a cada 7 ou 15 dias, conforme o cadastro */
const CADENCIA = { 7: "Semanal", 15: "Quinzenal", 30: "Mensal", 0: "Sem rotina" };
const cadenciaDe = l => (l.cadencia === 0 || l.cadencia) ? +l.cadencia : 15;
function ultimoContato(l) {
  const h = l.historico || [];
  if (!h.length) return null;
  /* a data é a que a funcionária digitou, não a do clique */
  return h.reduce((a, b) => (String(b.data || b.em) > String(a.data || a.em) ? b : a));
}
function diasDoUltimo(l) {
  const u = ultimoContato(l);
  if (!u) return null;
  const d = new Date(String(u.data || u.em).slice(0, 10) + "T12:00:00");
  return Math.floor((Date.now() - d.getTime()) / 86400000);
}
function proximoContato(l) {
  const cad = cadenciaDe(l);
  const u = ultimoContato(l);
  if (!cad || !u) return null;
  const d = new Date(String(u.data || u.em).slice(0, 10) + "T12:00:00");
  d.setDate(d.getDate() + cad);
  return d.toISOString().slice(0, 10);
}
function atrasoContato(l) {
  const p = proximoContato(l);
  if (!p) return cadenciaDe(l) && !(l.historico || []).length ? 9999 : null;
  return Math.floor((Date.now() - new Date(p + "T12:00:00").getTime()) / 86400000);
}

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
  const ativos = estado.leads.filter(l => (l.situacao || "novo") !== "nao");
  const vencidos = ativos.filter(l => { const a = atrasoContato(l); return a !== null && a > 0; }).length;
  const hoje = new Date().toISOString().slice(0, 10);
  const semana = ativos.filter(l => {
    const u = ultimoContato(l);
    return u && (Date.now() - new Date(String(u.data || u.em).slice(0, 10) + "T12:00:00")) / 86400000 <= 7;
  }).length;
  $("crmTiles").innerHTML =
    tile("Na base", estado.leads.length || "—", "", "destaque") +
    tile("Contato vencido", vencidos || "—", "passou da data de retornar", "", vencidos ? "crit" : "ok") +
    tile("Contatados na semana", semana || "—", "nos últimos 7 dias", "", semana ? "ok" : "") +
    tile("A contatar", cont.novo || "—", "nunca receberam abordagem") +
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
  /* cidade na ordem de trabalho da gestão; dentro da cidade, quem está
     com o contato mais vencido aparece primeiro */
  itens.sort((a, b) =>
    posCidade(a.cidade) - posCidade(b.cidade) ||
    String(a.cidade || "").localeCompare(String(b.cidade || ""), "pt-BR") ||
    (atrasoContato(b) ?? -1e9) - (atrasoContato(a) ?? -1e9) ||
    String(a.clinica || a.dentista).localeCompare(String(b.clinica || b.dentista), "pt-BR"));
  if (!itens.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada encontrado</strong>` +
      `Ajuste a busca ou limpe os filtros.</div></td></tr></tbody>`;
    return;
  }
  let cidAnt = null;
  t.innerHTML = `<thead><tr><th>Clínica e dentista</th><th>Cidade</th><th>Telefone</th><th>Situação</th>` +
    `<th>Rotina</th><th>Último contato</th><th>Próximo contato</th>` +
    `<th class="n">Contatos</th><th></th></tr></thead><tbody>` +
    itens.slice(0, 400).map(l => {
      const h = (l.historico || []);
      const ult = ultimoContato(l);
      const sit = l.situacao || "novo";
      const cad = cadenciaDe(l);
      const prox = proximoContato(l);
      const atr = atrasoContato(l);
      const vencido = atr !== null && atr > 0;
      const dias = diasDoUltimo(l);
      const novaCid = normaliza(l.cidade) !== cidAnt; cidAnt = normaliza(l.cidade);
      const zap = linkZap(l.telefone);
      return `<tr>${novaCid ? ' ' : ''}<td style="white-space:normal;max-width:250px">` +
        `<div class="nome-prof">${esc(l.clinica || l.dentista || "—")}</div>` +
        (l.clinica && l.dentista ? `<div class="pe" style="color:var(--muted);font-size:12px">${esc(l.dentista)}</div>` : "") +
        `</td><td>${esc(l.cidade || "—")}</td>` +
        `<td>${esc(l.telefone || "—")}` +
        (zap ? `<div><a class="zap" href="${zap}" target="_blank" rel="noopener">WhatsApp</a></div>` : "") + `</td>` +
        `<td><select data-lsit="${esc(l.id)}" aria-label="Situação">` +
        ORDEM_SIT.map(k => `<option value="${k}"${k === sit ? " selected" : ""}>${SITUACOES[k][0]}</option>`).join("") +
        `</select></td>` +
        `<td><select data-lcad="${esc(l.id)}" aria-label="Rotina de contato">` +
        Object.keys(CADENCIA).map(k => `<option value="${k}"${+k === cad ? " selected" : ""}>${CADENCIA[k]}</option>`).join("") +
        `</select></td>` +
        `<td style="white-space:normal;max-width:230px">${ult
            ? `<span class="pill neutro">${esc(dataBr(String(ult.data || ult.em).slice(0, 10)))}</span>` +
              (dias !== null ? `<span class="pe" style="font-size:11.5px;color:var(--muted)"> há ${dias} d</span>` : "") +
              /* nome inteiro de quem registrou, não só o primeiro nome */
              `<div class="nome-prof" style="font-size:12.5px;margin-top:2px">${esc(ult.porNome || ult.por || "—")}</div>` +
              (ult.nota ? `<div class="pe" style="font-size:12px;white-space:normal">${esc(ult.nota)}</div>` : "")
            : '<span class="pill crit">nunca</span>'}</td>` +
        `<td>${!cad ? '<span style="color:var(--muted)">sem rotina</span>'
            : (prox ? `<span class="pill ${vencido ? "crit" : "ok"}">${esc(dataBr(prox))}</span>` +
                      (vencido ? `<div class="pe" style="font-size:11.5px;color:var(--crit)">${atr} d em atraso</div>` : "")
                    : '<span class="pill crit">a fazer</span>')}</td>` +
        `<td class="n">${h.length || "—"}</td>` +
        `<td><button class="btn-icone" data-lcont="${esc(l.id)}">Anotar contato</button>` +
        (h.length ? ` <button class="btn-icone" data-lhist="${esc(l.id)}">Histórico</button>` : "") +
        `</td></tr>`;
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
  /* A data vem preenchida com hoje mas é editável, porque o contato
     costuma ser anotado depois. Quem registrou é sempre a conta logada,
     o sistema não pergunta e não deixa escolher. */
  const hojeIso = new Date().toISOString().slice(0, 10);
  tr.innerHTML = `<td colspan="9" style="background:var(--surface-2);white-space:normal">
    <div class="linha-form" style="padding:4px 0">
      <div class="campo"><label>Data do contato</label>
        <input type="date" class="cData" value="${hojeIso}" max="${hojeIso}"></div>
      <div class="campo"><label>Como foi o contato</label>
        <input class="cNota" placeholder="o que foi conversado, o que ficou combinado" autocomplete="off"></div>
      <div class="campo"><label>Nova situação</label><select class="cNovaSit">` +
      ORDEM_SIT.map(k => `<option value="${k}"${k === (l.situacao || "novo") ? " selected" : ""}>${SITUACOES[k][0]}</option>`).join("") +
      `</select></div>
      <div class="campo"><label>Rotina de contato</label><select class="cCad">` +
      Object.keys(CADENCIA).map(k => `<option value="${k}"${+k === cadenciaDe(l) ? " selected" : ""}>${CADENCIA[k]}</option>`).join("") +
      `</select></div>
      <div class="campo"><label>&nbsp;</label><button class="btn-primario cSalvar">Salvar contato</button></div>
    </div>
    <p class="pe" style="margin:2px 0 0">Vai ficar registrado no seu nome: ${esc(estado.nome || estado.email)}</p></td>`;
  linha.after(tr);
  const inp = tr.querySelector(".cNota");
  inp.focus();
  const salvar = async () => {
    const data = tr.querySelector(".cData").value || hojeIso;
    const hist = (l.historico || []).concat([{
      data, em: new Date().toISOString(), por: estado.email, porNome: estado.nome,
      nota: inp.value.trim()
    }]);
    try {
      await updateDoc(doc(db, "leads", l.id), {
        historico: hist, situacao: tr.querySelector(".cNovaSit").value,
        cadencia: +tr.querySelector(".cCad").value,
        atualizadoPor: estado.email, atualizadoEm: new Date().toISOString()
      });
      tr.remove(); toast("Contato registrado");
    } catch (err) { toast("Não consegui registrar"); }
  };
  tr.querySelector(".cSalvar").onclick = salvar;
  inp.onkeydown = ev => { if (ev.key === "Enter") salvar(); };
});

/* rotina de contato, alterada direto na linha */
document.addEventListener("change", async e => {
  const s = e.target;
  if (!s.dataset?.lcad) return;
  try {
    await updateDoc(doc(db, "leads", s.dataset.lcad), {
      cadencia: +s.value, atualizadoPor: estado.email, atualizadoEm: new Date().toISOString()
    });
    toast("Rotina de contato atualizada");
  } catch (err) { toast("Não consegui atualizar"); }
});

/* histórico completo, para a supervisão conferir a frequência */
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-lhist]");
  if (!b) return;
  const l = estado.leads.find(x => x.id === b.getAttribute("data-lhist"));
  if (!l) return;
  const linha = b.closest("tr");
  if (linha.nextElementSibling?.dataset?.hist === l.id) { linha.nextElementSibling.remove(); return; }
  const h = [...(l.historico || [])].sort((a, b2) =>
    String(b2.data || b2.em).localeCompare(String(a.data || a.em)));
  const tr = document.createElement("tr");
  tr.className = "detalhe"; tr.dataset.hist = l.id;
  tr.innerHTML = `<td colspan="9"><b>Contatos com ${esc(l.clinica || l.dentista)}</b>` +
    `<table class="hist"><thead><tr><th>Data</th><th>Quem registrou</th><th>O que foi conversado</th></tr></thead><tbody>` +
    h.map(x => `<tr><td>${esc(dataBr(String(x.data || x.em).slice(0, 10)))}</td>` +
      `<td>${esc(x.porNome || x.por || "—")}</td>` +
      `<td style="white-space:normal">${esc(x.nota || "—")}</td></tr>`).join("") +
    `</tbody></table></td>`;
  linha.after(tr);
});

/* --- importação dos exames solicitados por dentista ---
   Aceita a planilha consolidada, uma linha por dentista e período, com a
   quantidade de solicitações. É assim que o histórico do iDoc entra sem
   virar milhares de documentos. O identificador vem do nome mais o
   período, então reimportar corrige em vez de duplicar. */
function extraiExames(wb) {
  const achados = {};
  wb.SheetNames.forEach(nome => {
    const linhas = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, defval: null, blankrows: false });
    let hi = -1;
    for (let i = 0; i < Math.min(linhas.length, 20); i++) {
      const txt = normaliza((linhas[i] || []).join("|"));
      if (txt.includes("DENTISTA") && (txt.includes("QUANTIDADE") || txt.includes("EXAMES") ||
          txt.includes("ANO") || txt.includes("DATA"))) { hi = i; break; }
    }
    if (hi < 0) return;
    const cab = (linhas[hi] || []).map(x => normaliza(x));
    const ix = a => cab.findIndex(c => c && c.includes(a));
    const iDen = ix("DENTISTA"), iQtd = ix("QUANTIDADE") >= 0 ? ix("QUANTIDADE") : ix("EXAMES"),
      iAno = ix("ANO"), iData = ix("DATA"), iTipo = ix("EXAME SOLICITADO") >= 0 ? ix("EXAME SOLICITADO") : ix("TIPO"),
      iCro = ix("CRO"), iTel = ix("TELEFONE"), iEnd = ix("ENDERECO"), iObs = ix("OBSERVAC");
    if (iDen < 0) return;
    for (let i = hi + 1; i < linhas.length; i++) {
      const L = linhas[i] || [];
      const pega = j => (j >= 0 && L[j] != null) ? String(L[j]).trim() : "";
      const dentista = pega(iDen);
      if (!dentista || normaliza(dentista) === "TOTAL") continue;
      const qtd = Math.max(1, parseInt(String(pega(iQtd)).replace(/\D/g, ""), 10) || 1);
      let data = "";
      if (iData >= 0 && L[iData] != null) {
        const v = L[iData];
        if (typeof v === "number") {
          const d = new Date(Date.UTC(1899, 11, 30) - 0 + v * 86400000);
          data = d.toISOString().slice(0, 10);
        } else {
          const m = String(v).match(/(\d{2})\/(\d{2})\/(\d{4})/);
          if (m) data = `${m[3]}-${m[2]}-${m[1]}`;
          else if (/^\d{4}-\d{2}-\d{2}$/.test(String(v).trim())) data = String(v).trim();
        }
      }
      if (!data) {
        const ano = String(pega(iAno)).match(/\d{4}/);
        if (!ano) continue;
        data = ano[0] + "-12-31";
      }
      const id = ("imp-" + slug(dentista) + "-" + data.replace(/-/g, "")).slice(0, 180);
      const ja = achados[id];
      if (ja) { ja.quantidade += qtd; continue; }
      achados[id] = { id, dentista, data, quantidade: qtd,
        exame: pega(iTipo) || "Documentação", cro: pega(iCro), telefone: pega(iTel),
        endereco: pega(iEnd), obs: pega(iObs) || "importado de planilha" };
    }
  });
  return achados;
}
$("impExArq") && ($("impExArq").onchange = async () => {
  const alvo = $("impExPreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const wb = await lerArquivo($("impExArq"));
    const lista = Object.values(extraiExames(wb));
    if (!lista.length) {
      alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não reconheci o formato. ` +
        `Esperava uma coluna DENTISTA junto de QUANTIDADE, e mais ANO ou DATA.</p>`;
      return;
    }
    const total = lista.reduce((s, x) => s + x.quantidade, 0);
    const porAno = {};
    lista.forEach(l => { const a = l.data.slice(0, 4); porAno[a] = (porAno[a] || 0) + l.quantidade; });
    const nomes = new Set(lista.map(l => normaliza(l.dentista))).size;
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>Ano</th><th class="n">Exames</th></tr></thead><tbody>` +
      Object.keys(porAno).sort().map(a => `<tr><td class="nome-prof">${esc(a)}</td><td class="n">${porAno[a]}</td></tr>`).join("") +
      `<tr><td class="nome-prof">Total</td><td class="n">${total}</td></tr></tbody></table></div>` +
      `<p class="pe" style="margin:12px 0">${lista.length} lançamentos, ${nomes} dentistas, ${total} exames no total. ` +
      `Reimportar o mesmo arquivo corrige os valores em vez de somar de novo.</p>` +
      `<button class="btn-primario" id="impExOk">Gravar ${lista.length} lançamentos</button>`;
    $("impExOk").onclick = () => gravaExames(lista);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});
async function gravaExames(lista) {
  const btn = $("impExOk");
  btn.disabled = true;
  try {
    let lote = writeBatch(db), n = 0, feitos = 0;
    for (const l of lista) {
      lote.set(doc(db, "exames", l.id), { ...l,
        por: estado.email, porNome: estado.nome, em: new Date().toISOString() });
      feitos++;
      if (++n >= 400) { await lote.commit(); lote = writeBatch(db); n = 0; btn.textContent = `Gravando ${feitos}...`; }
    }
    if (n) await lote.commit();
    btn.textContent = "Importado";
    registra("Importou exames por dentista", String(feitos) + " lançamentos", "");
    toast(`${feitos} lançamentos gravados`);
  } catch (e) { btn.disabled = false; toast("Não consegui gravar"); }
}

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

/* ===================== recuperação de perdidos ===================== */
const SITR = {
  pendente: ["A contatar", "neutro"],
  tent1:    ["Tentativa 1", "warn"],
  tent2:    ["Tentativa 2", "warn"],
  tent3:    ["Tentativa 3", "warn"],
  agendado: ["Agendado", "ok"],
  recusou:  ["Recusou", "crit"],
  semint:   ["Sem interesse", "crit"],
  errado:   ["Telefone errado", "crit"]
};
const ORDEM_R = ["pendente", "tent1", "tent2", "tent3", "agendado", "recusou", "semint", "errado"];
const RESOLVIDO = new Set(["agendado", "recusou", "semint", "errado"]);

function diasDesde(iso) {
  if (!iso) return 0;
  const [a, m, d] = String(iso).split("-").map(Number);
  if (!a) return 0;
  const h = new Date(); h.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((h - new Date(a, m - 1, d)) / 86400000));
}
function prioridade(dias) { return dias <= 30 ? 1 : dias <= 90 ? 2 : dias <= 180 ? 3 : 4; }
const ROTPRIO = { 1: "Urgente", 2: "Alta", 3: "Média", 4: "Baixa" };
function dataBr(iso) {
  if (!iso) return "—";
  const p = String(iso).split("-");
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(iso);
}
function soDigitos(t) { return String(t || "").replace(/\D/g, ""); }
function telBr(t) {
  const d = soDigitos(t);
  return d.length >= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : (t || "—");
}
function linkZap(t) {
  const d = soDigitos(t);
  return d.length >= 10 ? `https://wa.me/55${d}` : "";
}

async function carregaRecup() {
  if (estado.recupCarregado) return;
  estado.recupCarregado = true;
  preencheFiltrosRecup();
  onSnapshot(collection(db, "recuperacao"), snap => {
    estado.recup = snap.docs.map(d => d.data()).filter(Boolean);
    preencheFiltrosRecup();
    if (!$("v-recup").hidden) renderRecup();
  }, () => toast("Não consegui ler a fila de recuperação"));
}
function preencheFiltrosRecup() {
  const sp = $("rqProf"), su = $("rqUni"), ss = $("rqSit");
  const vp = sp.value, vu = su.value, vs = ss.value;
  const profs = [...new Set(estado.recup.map(r => r.prof).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const unis = [...new Set(estado.recup.map(r => r.unidade).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  sp.innerHTML = '<option value="">Todos os profissionais</option>';
  profs.forEach(x => sp.add(new Option(x, x)));
  su.innerHTML = '<option value="">Todas as unidades</option>';
  unis.forEach(x => su.add(new Option(x, x)));
  ss.innerHTML = '<option value="">Na fila, ainda sem resultado</option><option value="__todos">Todos, inclusive resolvidos</option>';
  ORDEM_R.forEach(k => ss.add(new Option(SITR[k][0], k)));
  sp.value = vp; su.value = vu; ss.value = vs;
}
function renderRecupTiles() {
  const r = estado.recup;
  const fila = r.filter(x => !RESOLVIDO.has(x.status || "pendente"));
  const urg = fila.filter(x => prioridade(diasDesde(x.ultima)) === 1).length;
  const trabalhados = r.filter(x => (x.status || "pendente") !== "pendente");
  const recuperados = r.filter(x => x.status === "agendado");
  const mes = new Date().toISOString().slice(0, 7);
  const noMes = recuperados.filter(x => String(x.atualizadoEm || "").slice(0, 7) === mes).length;
  const taxa = trabalhados.length ? (100 * recuperados.length / trabalhados.length) : 0;
  $("recTiles").innerHTML =
    tile("Na fila", fila.length || "—", "ainda sem resultado de contato", "destaque") +
    tile("Urgentes", urg || "—", "faltaram há 30 dias ou menos", "", urg ? "crit" : "") +
    tile("Recuperados no mês", noMes || "—", "voltaram a agendar", "", noMes ? "ok" : "") +
    tile("Já contatados", trabalhados.length || "—", trabalhados.length ? `${recuperados.length} agendaram` : "") +
    tile("Taxa de recuperação", trabalhados.length ? taxa.toFixed(0) + "%" : "—",
         "sobre quem já recebeu ligação", "", taxa >= 30 ? "ok" : taxa >= 15 ? "warn" : "");
}
function renderRecup() {
  renderRecupTiles();
  const t = $("tabRecup");
  if (!estado.recup.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Fila vazia</strong>` +
      `Importe a planilha de faltas, cancelamentos e abandono pela aba Importar.</div></td></tr></tbody>`;
    $("recSub").textContent = "";
    return;
  }
  const q = normaliza($("rqBusca").value.trim());
  const qd = soDigitos($("rqBusca").value);
  const fp = $("rqPrio").value, fpr = $("rqProf").value, fu = $("rqUni").value, fs = $("rqSit").value;

  let itens = estado.recup.map(r => ({ ...r, _dias: diasDesde(r.ultima) }));
  itens.forEach(r => r._prio = prioridade(r._dias));
  if (!fs) itens = itens.filter(r => !RESOLVIDO.has(r.status || "pendente"));
  else if (fs !== "__todos") itens = itens.filter(r => (r.status || "pendente") === fs);
  if (fp) itens = itens.filter(r => String(r._prio) === fp);
  if (fpr) itens = itens.filter(r => r.prof === fpr);
  if (fu) itens = itens.filter(r => r.unidade === fu);
  if (q) itens = itens.filter(r => normaliza(r.nome).includes(q) ||
    (qd && soDigitos(r.telefone).includes(qd)) || String(r.id).includes(qd));
  itens.sort((a, b) => a._dias - b._dias || String(a.nome).localeCompare(String(b.nome), "pt-BR"));

  $("recSub").textContent = `${itens.length.toLocaleString("pt-BR")} de ${estado.recup.length.toLocaleString("pt-BR")} pacientes`;
  if (!itens.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada com esses filtros</strong>` +
      `Limpe a busca ou troque a situação para ver os resolvidos.</div></td></tr></tbody>`;
    return;
  }
  /* títulos curtos nas colunas que guardam um número ou uma data: escritos por
     extenso, eram eles que definiam a largura da coluna, não o conteúdo.
     "Compareceu" ocupava 110px para mostrar um dígito. O termo inteiro fica no
     title, para quem parar o mouse. */
  t.innerHTML = `<thead><tr><th>Prioridade</th><th class="col-nome">Paciente</th><th>Telefone</th>` +
    `<th title="Data da última consulta">Última</th>` +
    `<th>Profissional</th><th class="n">Faltas</th>` +
    `<th class="n" title="Quantas vezes compareceu">Compar.</th><th>Situação</th>` +
    /* a coluna de ações gruda na direita: numa tabela de dez colunas ela era a
       primeira a sair da tela, e quem rolava para ler o profissional perdia os
       botões de registrar e de histórico */
    `<th title="Agendado para">Agendado</th><th class="acoes"></th></tr></thead><tbody>` +
    itens.slice(0, 500).map(r => {
      const st = r.status || "pendente";
      const zap = linkZap(r.telefone);
      const ult = (r.contatos || []).slice(-1)[0];
      return `<tr><td><span class="prio p${r._prio}">${ROTPRIO[r._prio]}</span>` +
        `<div class="pe" style="font-size:11.5px;color:var(--muted)">${r._dias} dias</div></td>` +
        /* o limite vai no bloco de dentro, não na célula: numa tabela de
           largura automática o navegador trata max-width na célula como
           sugestão e a coluna cresce do mesmo jeito */
        /* nome precisa de um piso, não só de um teto: espremido em 120px ele
           quebrava em quatro linhas e a linha da tabela virava um parágrafo */
        `<td class="col-nome" style="white-space:normal"><div class="nome-prof" style="min-width:165px;max-width:190px">${esc(r.nome)}</div>` +
        `<div class="pe" style="font-size:11.5px;color:var(--muted)">nº ${esc(r.id)}` +
        (r.unidade ? ` · ${esc(r.unidade)}` : "") + `</div></td>` +
        `<td>${esc(telBr(r.telefone))}` +
        (zap ? `<div><a class="zap" href="${zap}" target="_blank" rel="noopener">WhatsApp</a></div>` : "") +
        `</td>` +
        `<td>${esc(dataBr(r.ultima))}<div class="pe" style="font-size:11.5px;color:var(--muted)">${esc(r.situacaoUlt || "")}</div></td>` +
        `<td style="white-space:normal"><div style="min-width:125px;max-width:145px">${esc(r.prof || "—")}</div></td>` +
        `<td class="n">${r.faltas ?? "—"}</td><td class="n">${r.compareceu ?? "—"}</td>` +
        `<td><select data-rsit="${esc(r.id)}" aria-label="Situação">` +
        ORDEM_R.map(k => `<option value="${k}"${k === st ? " selected" : ""}>${SITR[k][0]}</option>`).join("") +
        `</select>` +
        (ult ? `<div class="pe" style="font-size:11.5px;color:var(--muted)">${esc(dataCurta(ult.em))}</div>` +
          `<div class="nome-prof" style="font-size:12px">${esc(ult.porNome || ult.por || "—")}</div>` : "") +
        `</td>` +
        `<td>${r.dataAgendada ? `<span class="pill ok">${esc(dataBr(r.dataAgendada))}</span>` : "—"}</td>` +
        `<td class="acoes"><button class="btn-icone" data-rcont="${esc(r.id)}">Registrar</button>` +
        ((r.eventos || []).length ? ` <button class="btn-icone" data-rhist="${esc(r.id)}">Histórico</button>` : "") +
        `</td></tr>`;
    }).join("") + `</tbody>`;
}
["rqBusca", "rqPrio", "rqProf", "rqUni", "rqSit"].forEach(id => {
  const el = $(id);
  if (el) el.addEventListener(id === "rqBusca" ? "input" : "change", renderRecup);
});

/* troca rápida de situação */
document.addEventListener("change", async e => {
  const s = e.target;
  if (!s.dataset?.rsit) return;
  const r = estado.recup.find(x => String(x.id) === s.dataset.rsit);
  if (!r) return;
  try {
    await updateDoc(doc(db, "recuperacao", String(r.id)), {
      status: s.value, atualizadoPor: estado.email, atualizadoEm: new Date().toISOString()
    });
    toast("Situação atualizada");
  } catch (err) { toast("Não consegui atualizar"); }
});

/* histórico de faltas e reagendamentos */
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-rhist]");
  if (!b) return;
  const r = estado.recup.find(x => String(x.id) === b.getAttribute("data-rhist"));
  if (!r) return;
  const linha = b.closest("tr");
  if (linha.nextElementSibling?.dataset?.hist === String(r.id)) { linha.nextElementSibling.remove(); return; }
  if (linha.nextElementSibling?.classList.contains("detalhe")) linha.nextElementSibling.remove();
  const ev = (r.eventos || []).slice().sort((a, b2) => String(a.data).localeCompare(String(b2.data)));
  const tr = document.createElement("tr");
  tr.className = "detalhe"; tr.dataset.hist = String(r.id);
  tr.innerHTML = `<td colspan="10"><b>Histórico de ${esc(r.nome)}</b>` +
    `<table class="hist"><thead><tr><th>Data</th><th>Hora</th><th>O que foi</th>` +
    `<th>Reagendou?</th><th>Data do reagendamento</th><th>O que aconteceu</th></tr></thead><tbody>` +
    ev.map(x => `<tr><td>${esc(dataBr(x.data))}</td><td>${esc(x.hora || "—")}</td>` +
      `<td>${esc(x.sit || "—")}</td>` +
      `<td class="${x.retorno ? "sim" : "nao"}">${x.retorno ? "sim" : "não"}</td>` +
      `<td>${esc(x.retorno ? dataBr(x.retorno) : "—")}</td>` +
      `<td>${esc(x.desfecho || "—")}</td></tr>`).join("") +
    `</tbody></table>` +
    `<p class="pe" style="margin:8px 0 0">${(r.faltas ?? 0)} faltas ou cancelamentos em ${(r.total ?? 0)} consultas no ano. ` +
    `Compareceu ${(r.compareceu ?? 0)} ${(r.compareceu === 1 ? "vez" : "vezes")}.</p></td>`;
  linha.after(tr);
});

/* registrar contato */
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-rcont]");
  if (!b) return;
  const r = estado.recup.find(x => String(x.id) === b.getAttribute("data-rcont"));
  if (!r) return;
  const linha = b.closest("tr");
  if (linha.nextElementSibling?.dataset?.form === String(r.id)) { linha.nextElementSibling.remove(); return; }
  if (linha.nextElementSibling?.classList.contains("detalhe")) linha.nextElementSibling.remove();
  const st = r.status || "pendente";
  const prox = st === "pendente" ? "tent1" : st === "tent1" ? "tent2" : st === "tent2" ? "tent3" : st;
  const tr = document.createElement("tr");
  tr.className = "detalhe"; tr.dataset.form = String(r.id);
  tr.innerHTML = `<td colspan="10"><div class="linha-form" style="padding:4px 0">
      <div class="campo"><label>Como foi a ligação</label>
        <input class="rNota" placeholder="não atendeu, pediu para ligar depois, vai pensar..." autocomplete="off"></div>
      <div class="campo"><label>Resultado</label><select class="rNovaSit">` +
    ORDEM_R.map(k => `<option value="${k}"${k === prox ? " selected" : ""}>${SITR[k][0]}</option>`).join("") +
    `</select></div>
      <div class="campo"><label>Agendado para</label><input type="date" class="rData" value="${esc(r.dataAgendada || "")}"></div>
      <div class="campo"><label>&nbsp;</label><button class="btn-primario rSalvar">Salvar</button></div>
    </div></td>`;
  linha.after(tr);
  const inp = tr.querySelector(".rNota");
  inp.focus();
  const salvar = async () => {
    const novaSit = tr.querySelector(".rNovaSit").value;
    const dataAg = tr.querySelector(".rData").value;
    const hist = (r.contatos || []).concat([{
      em: new Date().toISOString(), por: estado.email, porNome: estado.nome,
      nota: inp.value.trim(), status: novaSit
    }]);
    try {
      await updateDoc(doc(db, "recuperacao", String(r.id)), {
        contatos: hist, status: novaSit, dataAgendada: dataAg || "",
        atualizadoPor: estado.email, atualizadoEm: new Date().toISOString()
      });
      tr.remove(); toast("Contato registrado");
    } catch (err) { toast("Não consegui registrar"); }
  };
  tr.querySelector(".rSalvar").onclick = salvar;
  inp.onkeydown = ev => { if (ev.key === "Enter") salvar(); };
});

/* ===================== contratos e termos ===================== */
const TIPOC = { tratamento: "Contrato de tratamento", imagem: "Termo de uso de imagem", outro: "Outro documento" };
const RE_MARC = /\{\{([^{}]+)\}\}/g;

function marcadoresDe(txt) {
  const achados = [];
  String(txt || "").replace(RE_MARC, (_, m) => { const k = m.trim(); if (k && !achados.includes(k)) achados.push(k); return _; });
  return achados;
}
async function carregaContratos() {
  if (estado.contratosCarregado) return;
  estado.contratosCarregado = true;
  onSnapshot(collection(db, "contratos"), snap => {
    estado.contratos = snap.docs.map(d => d.data()).filter(Boolean);
    if (!$("v-contratos").hidden) renderContratos();
  }, () => toast("Não consegui ler os modelos de contrato"));
}
function renderContratos() {
  const t = $("tabContratos");
  const lista = estado.contratos.slice().sort((a, b) =>
    String(a.tipo).localeCompare(String(b.tipo)) || String(a.titulo).localeCompare(String(b.titulo), "pt-BR"));
  $("ctSub").textContent = lista.length ? `${lista.length} ${lista.length === 1 ? "modelo" : "modelos"}` : "";
  if (!lista.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nenhum modelo cadastrado</strong>` +
      (estado.admin ? `Use o bloco acima para cadastrar o primeiro.`
                    : `Pede para a gestão cadastrar os modelos.`) + `</div></td></tr></tbody>`;
    return;
  }
  t.innerHTML = `<thead><tr><th>Documento</th><th>Tipo</th><th class="n">Campos</th>` +
    `<th>Atualizado</th><th></th></tr></thead><tbody>` +
    lista.map(c => {
      const m = marcadoresDe(c.corpo);
      return `<tr><td style="white-space:normal;max-width:340px"><div class="nome-prof">${esc(c.titulo)}</div></td>` +
        `<td>${esc(TIPOC[c.tipo] || c.tipo)}</td><td class="n">${m.length}</td>` +
        `<td>${esc(c.atualizadoEm ? dataCurta(c.atualizadoEm) : (c.criadoEm ? dataCurta(c.criadoEm) : "—"))}</td>` +
        `<td><button class="btn-primario" data-cger="${esc(c.id)}">Preencher</button>` +
        (estado.admin ? ` <button class="btn-icone" data-ced="${esc(c.id)}">Editar</button>` +
                        ` <button class="btn-icone" data-cdel="${esc(c.id)}">Remover</button>` : "") +
        `</td></tr>`;
    }).join("") + `</tbody>`;
}
$("ctCorpo") && ($("ctCorpo").addEventListener("input", () => {
  const m = marcadoresDe($("ctCorpo").value);
  $("ctMarcadores").innerHTML = m.length
    ? `Campos que vão aparecer para preencher: ` + m.map(x => `<span class="marc">${esc(x)}</span>`).join("")
    : `Nenhum marcador ainda. Escreva, por exemplo, <code>{{NOME DO PACIENTE}}</code>, <code>{{CPF}}</code>, <code>{{DATA}}</code>.`;
}));
$("ctSalvar") && ($("ctSalvar").onclick = async () => {
  const titulo = $("ctTitulo").value.trim(), corpo = $("ctCorpo").value;
  if (!titulo) { toast("Dê um título ao modelo"); $("ctTitulo").focus(); return; }
  if (!corpo.trim()) { toast("Cole o texto do documento"); $("ctCorpo").focus(); return; }
  const id = estado.contratoEditando || (slug(titulo).slice(0, 180) || String(Date.now()));
  const base = { id, titulo, tipo: $("ctTipo").value, corpo };
  try {
    if (estado.contratoEditando) {
      await updateDoc(doc(db, "contratos", id), { ...base, atualizadoPor: estado.email, atualizadoEm: new Date().toISOString() });
      toast("Modelo atualizado");
    } else {
      await setDoc(doc(db, "contratos", id), { ...base, criadoPor: estado.email, criadoEm: new Date().toISOString() });
      toast("Modelo salvo");
    }
    limpaFormContrato();
  } catch (e) { toast(e.code === "permission-denied" ? "Só a gestão pode cadastrar modelos" : "Não consegui salvar"); }
});
function limpaFormContrato() {
  estado.contratoEditando = null;
  $("ctTitulo").value = ""; $("ctCorpo").value = ""; $("ctTipo").value = "tratamento";
  $("ctMarcadores").innerHTML = "";
  $("ctTituloBloco").textContent = "Novo modelo";
  $("ctCancelar").hidden = true;
}
$("ctCancelar") && ($("ctCancelar").onclick = limpaFormContrato);

document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-ced]");
  if (!b) return;
  const c = estado.contratos.find(x => x.id === b.getAttribute("data-ced"));
  if (!c) return;
  estado.contratoEditando = c.id;
  $("ctTitulo").value = c.titulo || ""; $("ctTipo").value = c.tipo || "outro"; $("ctCorpo").value = c.corpo || "";
  $("ctCorpo").dispatchEvent(new Event("input"));
  $("ctTituloBloco").textContent = "Editando: " + (c.titulo || "");
  $("ctCancelar").hidden = false;
  $("blocoNovoContrato").scrollIntoView({ behavior: "smooth", block: "start" });
});
document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-cdel]");
  if (!b) return;
  const id = b.getAttribute("data-cdel");
  if (b.dataset.confirma !== "1") {
    b.dataset.confirma = "1"; b.textContent = "Confirmar";
    setTimeout(() => { if (b.isConnected) { b.dataset.confirma = ""; b.textContent = "Remover"; } }, 4000);
    return;
  }
  try { await deleteDoc(doc(db, "contratos", id)); registra("Removeu modelo de contrato", id, ""); toast("Modelo removido"); }
  catch (err) { toast("Não consegui remover"); }
});

/* preencher e gerar o documento */
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-cger]");
  if (!b) return;
  const c = estado.contratos.find(x => x.id === b.getAttribute("data-cger"));
  if (!c) return;
  const linha = b.closest("tr");
  if (linha.nextElementSibling?.dataset?.form === c.id) { linha.nextElementSibling.remove(); return; }
  if (linha.nextElementSibling?.classList.contains("detalhe")) linha.nextElementSibling.remove();
  const marc = marcadoresDe(c.corpo);
  const hoje8 = new Date().toISOString().slice(0, 10);
  const tr = document.createElement("tr");
  tr.className = "detalhe"; tr.dataset.form = c.id;
  tr.innerHTML = `<td colspan="5"><div class="linha-form" style="padding:4px 0">` +
    (marc.length ? marc.map((m, i) => {
      const dt = /DATA|NASCIMENTO|VENCIMENTO/.test(normaliza(m));
      return `<div class="campo"><label>${esc(m)}</label>` +
        `<input class="cmpM" data-m="${esc(m)}" type="${dt ? "date" : "text"}"` +
        (dt && /^DATA$/.test(normaliza(m)) ? ` value="${hoje8}"` : "") + `></div>`;
    }).join("") : `<div class="campo"><label>&nbsp;</label><span class="pe">Este modelo não tem campos para preencher.</span></div>`) +
    `<div class="campo"><label>&nbsp;</label><button class="btn-primario cMontar">Montar documento</button></div>
    </div></td>`;
  linha.after(tr);
  const primeiro = tr.querySelector(".cmpM");
  if (primeiro) primeiro.focus();
  tr.querySelector(".cMontar").onclick = () => {
    const vals = {};
    tr.querySelectorAll(".cmpM").forEach(i => {
      const v = i.value.trim();
      vals[i.dataset.m] = i.type === "date" && v ? dataBr(v) : v;
    });
    const faltando = Object.keys(vals).filter(k => !vals[k]);
    const texto = String(c.corpo).replace(RE_MARC, (_, m) => {
      const v = vals[m.trim()];
      return v ? v : "____________________";
    });
    $("gerTitulo").textContent = c.titulo;
    $("gerCorpo").textContent = texto;
    $("blocoGerado").hidden = false;
    $("blocoGerado").dataset.titulo = c.titulo;
    $("blocoGerado").scrollIntoView({ behavior: "smooth", block: "start" });
    if (faltando.length) toast(`${faltando.length} ${faltando.length === 1 ? "campo ficou" : "campos ficaram"} em branco`);
  };
});
$("gerCopiar") && ($("gerCopiar").onclick = async () => {
  try { await navigator.clipboard.writeText($("gerCorpo").textContent); toast("Texto copiado"); }
  catch (e) {
    const r = document.createRange(); r.selectNodeContents($("gerCorpo"));
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    toast("Selecionei o texto, use Ctrl+C");
  }
});
$("gerImprimir") && ($("gerImprimir").onclick = () => {
  $("areaImpressao").textContent = $("gerCorpo").textContent;
  document.body.classList.add("imprimindo");
  const limpa = () => { document.body.classList.remove("imprimindo"); $("areaImpressao").textContent = ""; };
  window.addEventListener("afterprint", limpa, { once: true });
  setTimeout(() => { window.print(); setTimeout(limpa, 1500); }, 60);
});

/* --- importação da planilha de faltas, cancelamentos e abandono --- */
function isoDe(v) {
  if (v == null || v === "") return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const t = String(v).trim();
  let m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  if (typeof v === "number" && v > 20000 && v < 60000) {
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return d.toISOString().slice(0, 10);
  }
  return "";
}
function achaCabecalho(linhas, alvo) {
  for (let i = 0; i < Math.min(linhas.length, 12); i++) {
    const txt = normaliza((linhas[i] || []).join("|"));
    if (alvo.every(a => txt.includes(a))) return i;
  }
  return -1;
}
function mapaColunas(cab) {
  const n = cab.map(x => normaliza(x).trim());
  return {
    ix(...nomes) {
      for (const nome of nomes) { const i = n.indexOf(nome); if (i >= 0) return i; }
      for (const nome of nomes) { const i = n.findIndex(c => c && c.includes(nome)); if (i >= 0) return i; }
      return -1;
    }
  };
}
function extraiRecup(wb) {
  let abaFila = null, abaEventos = null;
  wb.SheetNames.forEach(nome => {
    const nn = normaliza(nome);
    if (nn.includes("PARA CONTATAR")) abaFila = nome;
    else if (nn.includes("FALTAS") && nn.includes("CANCELAMENTO")) abaEventos = nome;
  });
  if (!abaFila) throw new Error('não encontrei a aba "Para contatar"');

  const lf = XLSX.utils.sheet_to_json(wb.Sheets[abaFila], { header: 1, defval: null, blankrows: false, raw: false });
  const hf = achaCabecalho(lf, ["PACIENTE", "TELEFONE"]);
  if (hf < 0) throw new Error("não reconheci o cabeçalho da aba Para contatar");
  const cf = mapaColunas(lf[hf] || []);
  const iNum = cf.ix("N PACIENTE", "Nº PACIENTE", "NO PACIENTE"), iNome = cf.ix("PACIENTE"),
    iTel = cf.ix("TELEFONE"), iUlt = cf.ix("ULTIMA CONSULTA"), iSit = cf.ix("SITUACAO"),
    iProf = cf.ix("PROFISSIONAL"), iUni = cf.ix("UNIDADE"), iFal = cf.ix("FALTAS NO ANO", "FALTAS"),
    iComp = cf.ix("VEZES QUE COMPARECEU", "COMPARECEU"), iTot = cf.ix("TOTAL DE CONSULTAS", "TOTAL");

  const fila = {};
  for (let i = hf + 1; i < lf.length; i++) {
    const L = lf[i] || [];
    const pega = j => (j >= 0 && L[j] != null) ? String(L[j]).trim() : "";
    const num = pega(iNum).replace(/\D/g, "");
    const nome = pega(iNome);
    if (!num || !nome) continue;
    if (ehOculto(pega(iProf))) continue;
    fila[num] = {
      id: num, nome, telefone: pega(iTel) === "não cadastrado" ? "" : pega(iTel),
      ultima: isoDe(L[iUlt]), situacaoUlt: pega(iSit),
      prof: pega(iProf), unidade: pega(iUni),
      faltas: +pega(iFal) || 0, compareceu: +pega(iComp) || 0, total: +pega(iTot) || 0,
      eventos: []
    };
  }

  if (abaEventos) {
    const le = XLSX.utils.sheet_to_json(wb.Sheets[abaEventos], { header: 1, defval: null, blankrows: false, raw: false });
    const he = achaCabecalho(le, ["PACIENTE", "DESFECHO"]);
    if (he >= 0) {
      const ce = mapaColunas(le[he] || []);
      const jNum = ce.ix("N PACIENTE", "Nº PACIENTE", "NO PACIENTE"), jData = ce.ix("DATA"),
        jHora = ce.ix("HORA"), jSit = ce.ix("SITUACAO"), jDesf = ce.ix("DESFECHO"),
        jRet = ce.ix("DATA DO RETORNO", "RETORNO");
      for (let i = he + 1; i < le.length; i++) {
        const L = le[i] || [];
        const pega = j => (j >= 0 && L[j] != null) ? String(L[j]).trim() : "";
        const num = pega(jNum).replace(/\D/g, "");
        if (!num || !fila[num]) continue;
        fila[num].eventos.push({
          data: isoDe(L[jData]), hora: pega(jHora), sit: pega(jSit),
          desfecho: pega(jDesf), retorno: isoDe(L[jRet])
        });
      }
    }
  }
  return fila;
}
$("impRcArq") && ($("impRcArq").onchange = async () => {
  const alvo = $("impRcPreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const wb = await lerArquivo($("impRcArq"));
    const achados = extraiRecup(wb);
    const limite = Math.max(1, +$("impRcLimite").value || 180);
    let lista = Object.values(achados);
    const antes = lista.length;
    lista = lista.filter(r => diasDesde(r.ultima) <= limite);
    if (!lista.length) {
      alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Li ${antes} pacientes, ` +
        `mas nenhum dentro de ${limite} dias. Aumente o limite.</p>`;
      return;
    }
    const porPrio = { 1: 0, 2: 0, 3: 0, 4: 0 };
    let comEvento = 0, comTel = 0;
    lista.forEach(r => {
      porPrio[prioridade(diasDesde(r.ultima))]++;
      if ((r.eventos || []).length) comEvento++;
      if (soDigitos(r.telefone).length >= 10) comTel++;
    });
    const jaTem = new Set(estado.recup.map(r => String(r.id)));
    const novos = lista.filter(r => !jaTem.has(String(r.id))).length;
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>Prioridade</th><th class="n">Pacientes</th></tr></thead><tbody>` +
      [1, 2, 3, 4].map(k => `<tr><td class="nome-prof">${ROTPRIO[k]}</td><td class="n">${porPrio[k]}</td></tr>`).join("") +
      `<tr><td class="nome-prof">Total</td><td class="n">${lista.length}</td></tr></tbody></table></div>` +
      `<p class="pe" style="margin:12px 0">${novos} novos e ${lista.length - novos} já na fila. ` +
      `${comTel} com telefone válido, ${comEvento} com histórico de reagendamento. ` +
      `${antes - lista.length} ficaram fora por passar de ${limite} dias. ` +
      `Quem já está na fila mantém situação, data agendada e registros de contato.</p>` +
      `<button class="btn-primario" id="impRcOk">Gravar ${lista.length} pacientes</button>`;
    $("impRcOk").onclick = () => gravaRecup(lista);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});
async function gravaRecup(lista) {
  const btn = $("impRcOk");
  btn.disabled = true;
  const atuais = {};
  estado.recup.forEach(r => atuais[String(r.id)] = r);
  try {
    let lote = writeBatch(db), n = 0, feitos = 0;
    for (const r of lista) {
      const ja = atuais[String(r.id)];
      const dados = ja
        ? { ...r, status: ja.status || "pendente", contatos: ja.contatos || [],
            dataAgendada: ja.dataAgendada || "", atualizadoPor: ja.atualizadoPor || null,
            atualizadoEm: ja.atualizadoEm || null }
        : { ...r, status: "pendente", contatos: [], dataAgendada: "",
            criadoPor: estado.email, criadoEm: new Date().toISOString() };
      lote.set(doc(db, "recuperacao", String(r.id)), dados);
      feitos++;
      if (++n >= 300) { await lote.commit(); lote = writeBatch(db); n = 0; btn.textContent = `Gravando ${feitos}...`; }
    }
    if (n) await lote.commit();
    btn.textContent = "Importado";
    toast(`${feitos} pacientes na fila de recuperação`);
  } catch (e) {
    btn.disabled = false; btn.textContent = "Tentar de novo";
    toast(e.code === "permission-denied" ? "Sem permissão para gravar" : "Falhou ao gravar");
  }
}

/* ===================== prospecção de novos pacientes ===================== */
const ORIGENS = ["Instagram", "WhatsApp", "Indicação de paciente", "Indicação de dentista",
  "Anúncio pago", "Google", "Passou na clínica", "Telefone", "Convênio", "Outro"];
const SITP = {
  novo:      ["Novo lead", "neutro"],
  contatado: ["Contatado", "warn"],
  avaliacao: ["Avaliação agendada", "warn"],
  orcamento: ["Orçamento enviado", "warn"],
  fechou:    ["Virou paciente", "ok"],
  naoquis:   ["Não quis", "crit"],
  semretorno:["Sem retorno", "crit"]
};
const ORDEM_P = ["novo", "contatado", "avaliacao", "orcamento", "fechou", "naoquis", "semretorno"];
const PERDIDO_P = new Set(["naoquis", "semretorno"]);

async function carregaPacientes() {
  if (estado.pacientesCarregado) return;
  estado.pacientesCarregado = true;
  preencheFiltrosPac();
  onSnapshot(collection(db, "prospeccao"), snap => {
    estado.pacientes = snap.docs.map(d => d.data()).filter(Boolean);
    preencheFiltrosPac();
    if (!$("v-pacientes").hidden) renderPacientes();
  }, () => toast("Não consegui ler a prospecção de pacientes"));
}
function preencheFiltrosPac() {
  const so = $("pcOrigem"), fo = $("pqOrigem"), fs = $("pqSit"), fu = $("pqUni");
  if (so && !so.options.length) ORIGENS.forEach(x => so.add(new Option(x, x)));
  const vo = fo.value, vs = fs.value, vu = fu.value;
  fo.innerHTML = '<option value="">Todas as origens</option>';
  ORIGENS.forEach(x => fo.add(new Option(x, x)));
  fs.innerHTML = '<option value="">Em aberto, ainda sem desfecho</option><option value="__todos">Todos</option>';
  ORDEM_P.forEach(k => fs.add(new Option(SITP[k][0], k)));
  fu.innerHTML = '<option value="">Todas as unidades</option>' +
    '<option>São Joaquim da Barra</option><option>Guará</option>';
  fo.value = vo; fs.value = vs; fu.value = vu;
}
function renderPacTiles() {
  const l = estado.pacientes;
  const mes = new Date().toISOString().slice(0, 7);
  const noMes = l.filter(x => String(x.criadoEm || "").slice(0, 7) === mes).length;
  const aContatar = l.filter(x => (x.situacao || "novo") === "novo").length;
  const aval = l.filter(x => x.situacao === "avaliacao").length;
  const fechou = l.filter(x => x.situacao === "fechou").length;
  const desfecho = l.filter(x => ["fechou", "naoquis", "semretorno"].includes(x.situacao)).length;
  const taxa = desfecho ? (100 * fechou / desfecho) : 0;
  $("pacTiles").innerHTML =
    tile("Leads no mês", noMes || "—", "chegaram em " + MESES[new Date().getMonth()].toLowerCase(), "destaque") +
    tile("A contatar", aContatar || "—", "ainda sem nenhuma resposta", "", aContatar ? "warn" : "") +
    tile("Avaliações agendadas", aval || "—", "marcadas e ainda não atendidas") +
    tile("Viraram pacientes", fechou || "—", "fecharam tratamento", "", fechou ? "ok" : "") +
    tile("Taxa de conversão", desfecho ? taxa.toFixed(0) + "%" : "—",
         "sobre os leads com desfecho", "", taxa >= 40 ? "ok" : taxa >= 20 ? "warn" : "");
}
function renderPacientes() {
  renderPacTiles();
  const t = $("tabPacientes");
  if (!estado.pacientes.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nenhum lead registrado</strong>` +
      `Assim que alguém chamar no direct ou no WhatsApp, registre aqui no bloco de cima.</div></td></tr></tbody>`;
    $("pacSub").textContent = "";
    return;
  }
  const q = normaliza($("pqBusca").value.trim()), qd = soDigitos($("pqBusca").value);
  const fo = $("pqOrigem").value, fs = $("pqSit").value, fu = $("pqUni").value;
  let itens = estado.pacientes.slice();
  if (!fs) itens = itens.filter(x => !["fechou", "naoquis", "semretorno"].includes(x.situacao));
  else if (fs !== "__todos") itens = itens.filter(x => (x.situacao || "novo") === fs);
  if (fo) itens = itens.filter(x => x.origem === fo);
  if (fu) itens = itens.filter(x => x.unidade === fu);
  if (q) itens = itens.filter(x => normaliza(x.nome).includes(q) ||
    normaliza(x.interesse).includes(q) || (qd && soDigitos(x.telefone).includes(qd)));
  itens.sort((a, b) =>
    ORDEM_P.indexOf(a.situacao || "novo") - ORDEM_P.indexOf(b.situacao || "novo") ||
    String(b.criadoEm || "").localeCompare(String(a.criadoEm || "")));
  $("pacSub").textContent = `${itens.length} de ${estado.pacientes.length} leads`;
  if (!itens.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada com esses filtros</strong>` +
      `Troque a situação para Todos e veja os que já tiveram desfecho.</div></td></tr></tbody>`;
    return;
  }
  t.innerHTML = `<thead><tr><th>Lead</th><th>Telefone</th><th>Veio de</th><th>O que procura</th>` +
    `<th>Unidade</th><th>Situação</th><th>Último contato</th><th></th></tr></thead><tbody>` +
    itens.slice(0, 500).map(l => {
      const sit = l.situacao || "novo";
      const zap = linkZap(l.telefone);
      const h = l.historico || [];
      const ult = h.length ? h[h.length - 1] : null;
      const perdido = PERDIDO_P.has(sit);
      return `<tr${perdido ? ' style="opacity:.6"' : ""}><td style="white-space:normal;max-width:220px">` +
        `<div class="nome-prof">${esc(l.nome)}</div>` +
        `<div class="pe" style="font-size:11.5px;color:var(--muted)">entrou em ${esc(l.criadoEm ? dataCurta(l.criadoEm) : "—")}</div></td>` +
        `<td>${esc(telBr(l.telefone))}` +
        (zap ? `<div><a class="zap" href="${zap}" target="_blank" rel="noopener">abrir no WhatsApp</a></div>` : "") + `</td>` +
        `<td>${esc(l.origem || "—")}</td>` +
        `<td style="white-space:normal;max-width:200px">${esc(l.interesse || "—")}</td>` +
        `<td>${esc(l.unidade || "—")}</td>` +
        `<td><select data-psit="${esc(l.id)}" aria-label="Situação">` +
        ORDEM_P.map(k => `<option value="${k}"${k === sit ? " selected" : ""}>${SITP[k][0]}</option>`).join("") +
        `</select></td>` +
        `<td style="white-space:normal;max-width:200px">${ult ? `<span class="pill neutro">${esc(dataCurta(ult.em))}</span>` +
          `<div class="nome-prof" style="font-size:12px">${esc(ult.porNome || ult.por || "—")}</div>` +
          (ult.nota ? `<div class="pe" style="font-size:12px;max-width:220px;white-space:normal">${esc(ult.nota)}</div>` : "")
          : '<span class="pill neutro">nunca</span>'}</td>` +
        `<td><button class="btn-icone" data-pcont="${esc(l.id)}">Registrar</button>` +
        (estado.admin ? ` <button class="btn-icone" data-pdel="${esc(l.id)}">Remover</button>` : "") +
        `</td></tr>`;
    }).join("") + `</tbody>`;
}
["pqBusca", "pqOrigem", "pqSit", "pqUni"].forEach(id => {
  const el = $(id);
  if (el) el.addEventListener(id === "pqBusca" ? "input" : "change", renderPacientes);
});
$("pcAdd") && ($("pcAdd").onclick = async () => {
  const nome = $("pcNome").value.trim(), tel = $("pcTel").value.trim();
  if (!nome) { toast("Digite ao menos o nome"); $("pcNome").focus(); return; }
  const id = (slug(nome).slice(0, 90) + "-" + (soDigitos(tel) || String(Date.now()).slice(-6))).replace(/^-/, "");
  try {
    await setDoc(doc(db, "prospeccao", id), {
      id, nome, telefone: tel, origem: $("pcOrigem").value || "Outro",
      interesse: $("pcInteresse").value.trim(), unidade: $("pcUnidade").value,
      situacao: "novo", historico: [],
      criadoPor: estado.email, criadoEm: new Date().toISOString()
    });
    ["pcNome", "pcTel", "pcInteresse"].forEach(x => $(x).value = "");
    toast("Lead registrado"); $("pcNome").focus();
  } catch (e) { toast("Não consegui registrar"); }
});
document.addEventListener("change", async e => {
  const s = e.target;
  if (!s.dataset?.psit) return;
  const l = estado.pacientes.find(x => x.id === s.dataset.psit);
  if (!l) return;
  try {
    await updateDoc(doc(db, "prospeccao", l.id), {
      situacao: s.value, atualizadoPor: estado.email, atualizadoEm: new Date().toISOString()
    });
    toast("Situação atualizada");
  } catch (err) { toast("Não consegui atualizar"); }
});
document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-pdel]");
  if (!b) return;
  const id = b.getAttribute("data-pdel");
  if (b.dataset.confirma !== "1") {
    b.dataset.confirma = "1"; b.textContent = "Confirmar";
    setTimeout(() => { if (b.isConnected) { b.dataset.confirma = ""; b.textContent = "Remover"; } }, 4000);
    return;
  }
  try { await deleteDoc(doc(db, "prospeccao", id)); registra("Removeu lead de dentista", id, ""); toast("Lead removido"); }
  catch (err) { toast("Não consegui remover"); }
});
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-pcont]");
  if (!b) return;
  const l = estado.pacientes.find(x => x.id === b.getAttribute("data-pcont"));
  if (!l) return;
  const linha = b.closest("tr");
  if (linha.nextElementSibling?.dataset?.form === l.id) { linha.nextElementSibling.remove(); return; }
  if (linha.nextElementSibling?.classList.contains("detalhe")) linha.nextElementSibling.remove();
  const sit = l.situacao || "novo";
  const prox = sit === "novo" ? "contatado" : sit;
  const tr = document.createElement("tr");
  tr.className = "detalhe"; tr.dataset.form = l.id;
  tr.innerHTML = `<td colspan="8"><div class="linha-form" style="padding:4px 0">
      <div class="campo"><label>Como foi o contato</label>
        <input class="pNota" placeholder="o que perguntou, o que ficou combinado" autocomplete="off"></div>
      <div class="campo"><label>Nova situação</label><select class="pNovaSit">` +
    ORDEM_P.map(k => `<option value="${k}"${k === prox ? " selected" : ""}>${SITP[k][0]}</option>`).join("") +
    `</select></div>
      <div class="campo"><label>&nbsp;</label><button class="btn-primario pSalvar">Salvar contato</button></div>
    </div></td>`;
  linha.after(tr);
  const inp = tr.querySelector(".pNota");
  inp.focus();
  const salvar = async () => {
    const hist = (l.historico || []).concat([{
      em: new Date().toISOString(), por: estado.email, porNome: estado.nome, nota: inp.value.trim()
    }]);
    try {
      await updateDoc(doc(db, "prospeccao", l.id), {
        historico: hist, situacao: tr.querySelector(".pNovaSit").value,
        atualizadoPor: estado.email, atualizadoEm: new Date().toISOString()
      });
      tr.remove(); toast("Contato registrado");
    } catch (err) { toast("Não consegui registrar"); }
  };
  tr.querySelector(".pSalvar").onclick = salvar;
  inp.onkeydown = ev => { if (ev.key === "Enter") salvar(); };
});

/* ===================== financeiro ===================== */
const COB = {
  aberto:    ["Em aberto", "neutro"],
  tent1:     ["Tentativa 1", "warn"],
  tent2:     ["Tentativa 2", "warn"],
  negociando:["Negociando", "warn"],
  acordo:    ["Acordo fechado", "ok"],
  pago:      ["Quitado", "ok"],
  perdido:   ["Considerado perdido", "crit"],
  prescrito: ["Prescrito", "crit"]
};
const ORDEM_C = ["aberto","tent1","tent2","negociando","acordo","pago","perdido","prescrito"];
const FECHADO = new Set(["pago","perdido","prescrito"]);
const PERFIS = ["Nunca pagou nada","Pagou em parte","Parcial e vencido há mais de 1 ano"];

function brl2(n) { return "R$ " + Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function cpfBr(c) {
  const d = String(c || "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0,3)}.${d.slice(3,6)}.${d.slice(6,9)}-${d.slice(9)}` : (c || "—");
}

/* só o dono altera o acesso ao financeiro */
document.addEventListener("change", async e => {
  const s = e.target;
  if (!s.dataset?.afin) return;
  if (!estado.dono) { toast("Só a conta dona altera isso"); return; }
  try {
    await updateDoc(doc(db, "equipe", s.dataset.afin), {
      financeiro: s.value === "sim", financeiroPor: estado.email, financeiroEm: new Date().toISOString()
    });
    registra(s.value === "sim" ? "Liberou o financeiro" : "Tirou o financeiro", s.dataset.afin, "");
    toast(s.value === "sim" ? "Liberado para ver o financeiro" : "Acesso ao financeiro retirado");
  } catch (err) { toast("Não consegui alterar"); }
});

/* só a conta dona concede a permissão de alterar usuários */
document.addEventListener("change", async e => {
  const s = e.target;
  if (!s.dataset?.ager) return;
  if (!estado.dono) { toast("Só a conta dona altera isso"); return; }
  try {
    await updateDoc(doc(db, "equipe", s.dataset.ager), {
      gerencia: s.value === "sim", gerenciaPor: estado.email, gerenciaEm: new Date().toISOString()
    });
    registra(s.value === "sim" ? "Liberou alteração de usuários" : "Tirou alteração de usuários",
      s.dataset.ager, "");
    toast(s.value === "sim" ? "Pode alterar usuários" : "Não altera mais usuários");
  } catch (err) { toast("Não consegui alterar"); }
});

async function carregaFin() {
  if (estado.finCarregado) return;
  estado.finCarregado = true;
  preencheFiltrosFin();
  onSnapshot(collection(db, "financeiro"), snap => {
    estado.fin = snap.docs.map(d => d.data()).filter(Boolean);
    preencheFiltrosFin();
    if (!$("v-fin").hidden) renderFin();
  }, () => toast("Não consegui ler o financeiro"));
}
function preencheFiltrosFin() {
  const pf = $("fqPerfil"), pr = $("fqProf"), cb = $("fqCob");
  const a = pf.value, b = pr.value, c = cb.value;
  pf.innerHTML = '<option value="">Todos os perfis</option>';
  PERFIS.forEach(x => pf.add(new Option(x, x)));
  const profs = [...new Set(estado.fin.map(f => f.prof).filter(Boolean))].sort((x, y) => x.localeCompare(y, "pt-BR"));
  pr.innerHTML = '<option value="">Todos os dentistas</option>';
  profs.forEach(x => pr.add(new Option(x, x)));
  cb.innerHTML = '<option value="">Em aberto, ainda sem desfecho</option><option value="__todos">Todos</option>';
  ORDEM_C.forEach(k => cb.add(new Option(COB[k][0], k)));
  pf.value = a; pr.value = b; cb.value = c;
}
function renderFinTiles() {
  const F = estado.fin;
  const vivos = F.filter(f => !FECHADO.has(f.cobranca || "aberto"));
  const total = vivos.reduce((s, f) => s + (+f.valor || 0), 0);
  const mes = new Date().toISOString().slice(0, 7);
  const recup = F.filter(f => (f.cobranca === "pago" || f.cobranca === "acordo") &&
    String(f.atualizadoEm || "").slice(0, 7) === mes);
  const vRecup = recup.reduce((s, f) => s + (+f.valor || 0), 0);
  const trabalhados = F.filter(f => (f.cobranca || "aberto") !== "aberto");
  const fechados = F.filter(f => f.cobranca === "pago" || f.cobranca === "acordo");
  const taxa = trabalhados.length ? (100 * fechados.length / trabalhados.length) : 0;
  $("finTiles").innerHTML =
    tile("Em aberto", total ? brl2(total) : "—", `${vivos.length} pacientes`, "destaque", total ? "crit" : "") +
    tile("Vencido há mais de 1 ano", (() => {
      const v = vivos.filter(f => (+f.atraso || 0) > 365);
      return v.length ? brl2(v.reduce((s, f) => s + (+f.valor || 0), 0)) : "—";
    })(), "cobrança mais difícil", "", "warn") +
    tile("Recuperado no mês", vRecup ? brl2(vRecup) : "—", `${recup.length} acordos ou quitações`, "", vRecup ? "ok" : "") +
    tile("Já contatados", trabalhados.length || "—", "receberam alguma tentativa") +
    tile("Taxa de acordo", trabalhados.length ? taxa.toFixed(0) + "%" : "—", "sobre quem foi contatado", "", taxa >= 30 ? "ok" : "");
}
function renderFin() {
  renderFinTiles();
  const t = $("tabFin");
  if (!estado.fin.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Financeiro vazio</strong>` +
      `Importe a planilha de contas a receber pela aba Importar.</div></td></tr></tbody>`;
    $("finSub").textContent = "";
    return;
  }
  const q = normaliza($("finBusca").value.trim()), qd = soDigitos($("finBusca").value);
  const fp = $("fqPerfil").value, fpr = $("fqProf").value, fa = $("fqAtraso").value, fc = $("fqCob").value;
  let itens = estado.fin.slice();
  if (!fc) itens = itens.filter(f => !FECHADO.has(f.cobranca || "aberto"));
  else if (fc !== "__todos") itens = itens.filter(f => (f.cobranca || "aberto") === fc);
  if (fp) itens = itens.filter(f => f.perfil === fp);
  if (fpr) itens = itens.filter(f => f.prof === fpr);
  if (fa) {
    const lim = +fa, faixas = { 90: [0,90], 365: [91,365], 1095: [366,1095], 9999: [1096,99999] };
    const [lo, hi] = faixas[lim];
    itens = itens.filter(f => (+f.atraso || 0) >= lo && (+f.atraso || 0) <= hi);
  }
  if (q) itens = itens.filter(f => normaliza(f.nome).includes(q) ||
    (qd && (soDigitos(f.telefone).includes(qd) || soDigitos(f.cpf).includes(qd))));
  itens.sort((a, b) => (+b.valor || 0) - (+a.valor || 0));
  window.__finFiltrado = itens;
  const soma = itens.reduce((s, f) => s + (+f.valor || 0), 0);
  $("finSub").textContent = `${itens.length} pacientes · ${brl2(soma)}`;
  if (!itens.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada com esses filtros</strong>` +
      `Troque a cobrança para Todos e veja os já resolvidos.</div></td></tr></tbody>`;
    return;
  }
  /* O procedimento é a primeira pergunta de qualquer cobrança, então vem
     logo depois do valor, e não escondido no detalhe dos pagamentos.
     O CPF desce para baixo do nome para a tabela não esticar. */
  t.innerHTML = `<thead><tr><th>Paciente</th><th class="n">Em aberto</th>` +
    `<th>Do que é a dívida</th><th>Telefone</th><th>Dentista</th>` +
    `<th class="n">Parcelas</th><th>Vencimento</th><th class="n">Atraso</th>` +
    `<th class="n">Já pagou</th><th>Perfil</th><th>Cobrança</th><th></th></tr></thead><tbody>` +
    itens.slice(0, 500).map(f => {
      const cb = f.cobranca || "aberto";
      const zap = linkZap(f.telefone);
      const ult = (f.contatos || []).slice(-1)[0];
      const velho = (+f.atraso || 0) > 1095;
      return `<tr><td style="white-space:normal;max-width:215px"><div class="nome-prof">${esc(f.nome)}</div>` +
        `<div class="pe" style="font-size:11.5px;color:var(--muted)">${esc(cpfBr(f.cpf))}` +
        (f.agenda ? ` · ${esc(f.agenda)}` : "") + `</div></td>` +
        `<td class="n"><b>${esc(brl2(f.valor))}</b></td>` +
        `<td style="white-space:normal;max-width:260px">${f.procedimentos
            ? esc(String(f.procedimentos).replace(/;\s*/g, " · "))
            : '<span style="color:var(--muted)">não informado</span>'}</td>` +
        `<td>${esc(f.telefone || "—")}` +
        (zap ? `<div><a class="zap" href="${zap}" target="_blank" rel="noopener">WhatsApp</a></div>` : "") + `</td>` +
        `<td style="white-space:normal;max-width:180px">${esc(f.prof || "—")}</td>` +
        `<td class="n">${f.parcelas || "—"}</td>` +
        `<td>${esc(f.vencimento || "—")}</td>` +
        `<td class="n"${velho ? ' style="color:var(--crit);font-weight:700"' : ""}>${f.atraso ? f.atraso + " d" : "—"}</td>` +
        `<td class="n">${esc(brl2(f.pago))}</td>` +
        `<td style="white-space:normal;max-width:150px">${esc(f.perfil || "—")}</td>` +
        `<td><select data-fcob="${esc(f.id)}" aria-label="Cobrança">` +
        ORDEM_C.map(k => `<option value="${k}"${k === cb ? " selected" : ""}>${COB[k][0]}</option>`).join("") +
        `</select>` +
        (ult ? `<div class="pe" style="font-size:11.5px;color:var(--muted)">${esc(dataCurta(ult.em))}</div>` +
          `<div class="nome-prof" style="font-size:12px">${esc(ult.porNome || ult.por || "—")}</div>` : "") +
        `</td>` +
        `<td><button class="btn-icone" data-fcont="${esc(f.id)}">Registrar</button>` +
        ((f.pagamentos || "").trim() ? ` <button class="btn-icone" data-fhist="${esc(f.id)}">Pagamentos</button>` : "") +
        ((estado.admin || estado.dono) ? ` <button class="btn-icone" data-fdel="${esc(f.id)}">Remover</button>` : "") +
        `</td></tr>`;
    }).join("") + `</tbody>`;
}
["finBusca","fqPerfil","fqProf","fqAtraso","fqCob"].forEach(id => {
  const el = $(id);
  if (el) el.addEventListener(id === "finBusca" ? "input" : "change", renderFin);
});
document.addEventListener("change", async e => {
  const s = e.target;
  if (!s.dataset?.fcob) return;
  const f = estado.fin.find(x => String(x.id) === s.dataset.fcob);
  if (!f) return;
  try {
    await updateDoc(doc(db, "financeiro", String(f.id)), {
      cobranca: s.value, atualizadoPor: estado.email, atualizadoEm: new Date().toISOString()
    });
    toast("Cobrança atualizada");
  } catch (err) { toast("Não consegui atualizar"); }
});
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-fhist]");
  if (!b) return;
  const f = estado.fin.find(x => String(x.id) === b.getAttribute("data-fhist"));
  if (!f) return;
  const linha = b.closest("tr");
  if (linha.nextElementSibling?.dataset?.hist === String(f.id)) { linha.nextElementSibling.remove(); return; }
  if (linha.nextElementSibling?.classList.contains("detalhe")) linha.nextElementSibling.remove();
  const tr = document.createElement("tr");
  tr.className = "detalhe"; tr.dataset.hist = String(f.id);
  tr.innerHTML = `<td colspan="12"><b>Pagamentos de ${esc(f.nome)}</b>` +
    `<div style="margin-top:6px;font-size:13px;white-space:pre-wrap">${esc(f.pagamentos || "sem pagamento registrado")}</div>` +
    `<p class="pe" style="margin:8px 0 0">Total já pago ${esc(brl2(f.pago))} · em aberto ${esc(brl2(f.valor))}</p></td>`;
  linha.after(tr);
});
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-fcont]");
  if (!b) return;
  const f = estado.fin.find(x => String(x.id) === b.getAttribute("data-fcont"));
  if (!f) return;
  const linha = b.closest("tr");
  if (linha.nextElementSibling?.dataset?.form === String(f.id)) { linha.nextElementSibling.remove(); return; }
  if (linha.nextElementSibling?.classList.contains("detalhe")) linha.nextElementSibling.remove();
  const cb = f.cobranca || "aberto";
  const prox = cb === "aberto" ? "tent1" : cb === "tent1" ? "tent2" : cb;
  const tr = document.createElement("tr");
  tr.className = "detalhe"; tr.dataset.form = String(f.id);
  tr.innerHTML = `<td colspan="12"><div class="linha-form" style="padding:4px 0">
      <div class="campo"><label>Como foi a cobrança</label>
        <input class="fNota" placeholder="o que o paciente respondeu, o que ficou combinado" autocomplete="off"></div>
      <div class="campo"><label>Resultado</label><select class="fNovo">` +
    ORDEM_C.map(k => `<option value="${k}"${k === prox ? " selected" : ""}>${COB[k][0]}</option>`).join("") +
    `</select></div>
      <div class="campo"><label>Valor acordado</label><input type="number" step="0.01" min="0" class="fVal" placeholder="opcional"></div>
      <div class="campo"><label>Data combinada</label><input type="date" class="fData" value="${esc(f.dataAcordo || "")}"></div>
      <div class="campo"><label>&nbsp;</label><button class="btn-primario fSalvar">Salvar</button></div>
    </div></td>`;
  linha.after(tr);
  const inp = tr.querySelector(".fNota");
  inp.focus();
  const salvar = async () => {
    const hist = (f.contatos || []).concat([{
      em: new Date().toISOString(), por: estado.email, porNome: estado.nome,
      nota: inp.value.trim(), cobranca: tr.querySelector(".fNovo").value,
      acordado: tr.querySelector(".fVal").value || ""
    }]);
    try {
      await updateDoc(doc(db, "financeiro", String(f.id)), {
        contatos: hist, cobranca: tr.querySelector(".fNovo").value,
        valorAcordado: tr.querySelector(".fVal").value || "",
        dataAcordo: tr.querySelector(".fData").value || "",
        atualizadoPor: estado.email, atualizadoEm: new Date().toISOString()
      });
      tr.remove(); toast("Cobrança registrada");
    } catch (err) { toast("Não consegui registrar"); }
  };
  tr.querySelector(".fSalvar").onclick = salvar;
  inp.onkeydown = ev => { if (ev.key === "Enter") salvar(); };
});

/* remover registro do financeiro, só gestão com acesso ou a conta dona */
document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-fdel]");
  if (!b) return;
  if (!(estado.admin || estado.dono)) { toast("Só a gestão remove"); return; }
  const id = b.getAttribute("data-fdel");
  if (b.dataset.confirma !== "1") {
    b.dataset.confirma = "1"; b.textContent = "Confirmar";
    setTimeout(() => { if (b.isConnected) { b.dataset.confirma = ""; b.textContent = "Remover"; } }, 4000);
    return;
  }
  try { await deleteDoc(doc(db, "financeiro", String(id))); registra("Removeu registro do financeiro", id, ""); toast("Removido do financeiro"); }
  catch (err) { toast("Não consegui remover"); }
});

/* limpeza em lote do que está filtrado na tela */
$("finLimpar") && ($("finLimpar").onclick = async () => {
  if (!(estado.admin || estado.dono)) { toast("Só a gestão remove"); return; }
  const btn = $("finLimpar");
  const alvo = window.__finFiltrado || [];
  if (!alvo.length) { toast("Nada na tela para remover"); return; }
  if (btn.dataset.confirma !== "1") {
    btn.dataset.confirma = "1";
    btn.textContent = `Confirmar remoção de ${alvo.length}`;
    setTimeout(() => { if (btn.isConnected) { btn.dataset.confirma = ""; btn.textContent = "Remover os da tela"; } }, 6000);
    return;
  }
  btn.disabled = true;
  try {
    let lote = writeBatch(db), n = 0, feitos = 0;
    for (const f of alvo) {
      lote.delete(doc(db, "financeiro", String(f.id)));
      feitos++;
      if (++n >= 300) { await lote.commit(); lote = writeBatch(db); n = 0; }
    }
    if (n) await lote.commit();
    toast(`${feitos} registros removidos`);
  } catch (e) { toast("Falhou ao remover"); }
  btn.disabled = false; btn.dataset.confirma = ""; btn.textContent = "Remover os da tela";
});

/* --- importação das contas a receber --- */
function extraiFin(wb) {
  let aba = null;
  wb.SheetNames.forEach(n => { if (normaliza(n).includes("VALORES EM ABERTO")) aba = n; });
  if (!aba) wb.SheetNames.forEach(n => { if (normaliza(n).includes("ABERTO")) aba = n; });
  if (!aba) throw new Error('não encontrei a aba "Valores em aberto"');
  const linhas = XLSX.utils.sheet_to_json(wb.Sheets[aba], { header: 1, defval: null, blankrows: false, raw: false });
  const hi = achaCabecalho(linhas, ["PACIENTE", "CPF"]);
  if (hi < 0) throw new Error("não reconheci o cabeçalho");
  const c = mapaColunas(linhas[hi] || []);
  const iPerf = c.ix("SITUACAO FINANCEIRA"), iAg = c.ix("SITUACAO NA AGENDA"), iNome = c.ix("PACIENTE"),
    iCpf = c.ix("CPF"), iTel = c.ix("TELEFONE"), iProf = c.ix("DENTISTA"),
    iPar = c.ix("PARCELAS EM ABERTO"), iVal = c.ix("VALOR EM ABERTO"),
    iVenc = c.ix("VENCIMENTO MAIS ANTIGO"), iAtr = c.ix("DIAS DE ATRASO"),
    iPago = c.ix("TOTAL JA PAGO", "TOTAL JÁ PAGO"), iDatas = c.ix("DATAS DOS PAGAMENTOS"),
    iProc = c.ix("PROCEDIMENTOS EM ABERTO", "PROCEDIMENTOS"),
    iId = c.ix("N INTERNO", "Nº INTERNO", "NO INTERNO");
  const num = v => {
    if (v == null) return 0;
    const t = String(v).replace(/[R$\s.]/g, "").replace(",", ".");
    return parseFloat(t) || 0;
  };
  const out = [];
  for (let i = hi + 1; i < linhas.length; i++) {
    const L = linhas[i] || [];
    const g = j => (j >= 0 && L[j] != null) ? String(L[j]).trim() : "";
    const nome = g(iNome);
    if (!nome) continue;
    if (ehOculto(g(iProf))) continue;
    const id = g(iId).replace(/\D/g, "") || slug(nome + "-" + g(iCpf)).slice(0, 180);
    if (!id) continue;
    out.push({
      id, nome, cpf: g(iCpf).replace(/\D/g, ""), telefone: g(iTel),
      prof: g(iProf), perfil: g(iPerf), agenda: g(iAg),
      parcelas: parseInt(g(iPar), 10) || 0, valor: num(L[iVal]), pago: num(L[iPago]),
      vencimento: g(iVenc), atraso: parseInt(g(iAtr).replace(/\D/g, ""), 10) || 0,
      pagamentos: g(iDatas), procedimentos: g(iProc).replace(/\n/g, "; ")
    });
  }
  return out;
}
$("impFiArq") && ($("impFiArq").onchange = async () => {
  const alvo = $("impFiPreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const wb = await lerArquivo($("impFiArq"));
    const lista = extraiFin(wb);
    if (!lista.length) { alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não li nenhuma linha.</p>`; return; }
    const total = lista.reduce((s, f) => s + f.valor, 0);
    const porPerfil = {};
    lista.forEach(f => porPerfil[f.perfil || "sem perfil"] = (porPerfil[f.perfil || "sem perfil"] || 0) + 1);
    const jaTem = new Set(estado.fin.map(f => String(f.id)));
    const novos = lista.filter(f => !jaTem.has(String(f.id))).length;
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>Perfil</th><th class="n">Pacientes</th></tr></thead><tbody>` +
      Object.keys(porPerfil).sort().map(k => `<tr><td class="nome-prof">${esc(k)}</td><td class="n">${porPerfil[k]}</td></tr>`).join("") +
      `<tr><td class="nome-prof">Total</td><td class="n">${lista.length}</td></tr>` +
      `<tr><td class="nome-prof">Valor em aberto</td><td class="n">${esc(brl2(total))}</td></tr></tbody></table></div>` +
      `<p class="pe" style="margin:12px 0">${novos} novos e ${lista.length - novos} já na base. ` +
      `A situação da cobrança e os registros de contato dos que já existem são preservados.</p>` +
      `<button class="btn-primario" id="impFiOk">Gravar ${lista.length} pacientes</button>`;
    $("impFiOk").onclick = () => gravaFin(lista);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});
async function gravaFin(lista) {
  const btn = $("impFiOk");
  btn.disabled = true;
  const atuais = {};
  estado.fin.forEach(f => atuais[String(f.id)] = f);
  try {
    let lote = writeBatch(db), n = 0, feitos = 0;
    for (const f of lista) {
      const ja = atuais[String(f.id)];
      const dados = ja
        ? { ...f, cobranca: ja.cobranca || "aberto", contatos: ja.contatos || [],
            valorAcordado: ja.valorAcordado || "", dataAcordo: ja.dataAcordo || "",
            atualizadoPor: ja.atualizadoPor || null, atualizadoEm: ja.atualizadoEm || null }
        : { ...f, cobranca: "aberto", contatos: [], valorAcordado: "", dataAcordo: "",
            criadoPor: estado.email, criadoEm: new Date().toISOString() };
      lote.set(doc(db, "financeiro", String(f.id)), dados);
      feitos++;
      if (++n >= 300) { await lote.commit(); lote = writeBatch(db); n = 0; btn.textContent = `Gravando ${feitos}...`; }
    }
    if (n) await lote.commit();
    btn.textContent = "Importado";
    toast(`${feitos} pacientes no financeiro`);
  } catch (e) {
    btn.disabled = false; btn.textContent = "Tentar de novo";
    toast(e.code === "permission-denied" ? "Sem permissão para gravar no financeiro" : "Falhou ao gravar");
  }
}

/* ===================== exames solicitados por dentista =====================
   Quem encaminha exame para a radiologia é parceiro, não paciente. O
   lançamento guarda os dados do profissional junto com cada pedido, em
   vez de ligar a um cadastro à parte: assim o histórico continua
   correto mesmo que o dentista mude de clínica, de telefone ou de
   endereço no meio do ano, e o ranking nunca depende de alguém ter
   escolhido o cadastro certo na hora da pressa. */
async function carregaExames() {
  if (estado.examesCarregado) return;
  estado.examesCarregado = true;
  if ($("exData") && !$("exData").value) $("exData").value = new Date().toISOString().slice(0, 10);
  onSnapshot(collection(db, "exames"), snap => {
    estado.exames = snap.docs.map(d => d.data()).filter(Boolean);
    if (!$("v-exames").hidden) renderExames();
  }, () => toast("Não consegui ler os exames solicitados"));
}
/* Alguns solicitantes chegam do iDoc em sigla ou abreviados, e a gestão
   já sabe quem são. A tabela abaixo diz o nome por extenso na tela e no
   relatório, sem mexer no que foi lançado: o histórico continua igual ao
   que está no iDoc, e grafias diferentes da mesma pessoa passam a contar
   como uma só no ranking. */
const APELIDOS = [
  [/^ceo$/i, "Centro de Odontologia de Guará (CEO)"],
];
function nomeDentista(n) {
  const t = String(n || "").trim();
  for (const [re, nome] of APELIDOS) if (re.test(t)) return nome;
  return t;
}
const chaveDent = (nome, cro) => soDigitos(cro) ? "c:" + soDigitos(cro) : "n:" + slug(nomeDentista(nome) || "");
/* Uma linha pode valer por várias solicitações. É o que permite trazer o
   histórico do iDoc sem criar milhares de documentos, e o lançamento do
   dia a dia continua valendo 1 sem ninguém precisar pensar nisso. */
const qtdDe = e => Math.max(1, parseInt(e.quantidade, 10) || 1);
/* a ficha mais recente de cada dentista, para autocompletar e para o ranking */
function dentistasConhecidos() {
  const m = new Map();
  [...(estado.exames || [])].sort((a, b) => String(a.data).localeCompare(String(b.data)))
    .forEach(e => {
      const k = chaveDent(e.dentista, e.cro);
      const nome = nomeDentista(e.dentista);
      const d = m.get(k) || { chave: k, nome, cro: "", telefone: "", endereco: "", pedidos: [] };
      d.nome = nome || d.nome;
      if (e.cro) d.cro = e.cro;
      if (e.telefone) d.telefone = e.telefone;
      if (e.endereco) d.endereco = e.endereco;
      d.pedidos.push(e);
      m.set(k, d);
    });
  return m;
}
function preencheFiltrosEx() {
  const dl = $("listaDentistas");
  if (dl) dl.innerHTML = [...dentistasConhecidos().values()]
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    .map(d => `<option value="${esc(d.nome)}">`).join("");
  const sa = $("exqAno");
  if (sa) {
    const anos = [...new Set((estado.exames || []).map(e => String(e.data).slice(0, 4)).filter(Boolean))];
    const atual = String(new Date().getFullYear());
    if (!anos.includes(atual)) anos.push(atual);
    anos.sort().reverse();
    const v = sa.value || atual;
    sa.innerHTML = anos.map(a => `<option value="${a}">${a}</option>`).join("");
    sa.value = anos.includes(v) ? v : anos[0];
  }
  const st = $("exqTipo");
  if (st) {
    const tipos = [...new Set((estado.exames || []).map(e => e.exame).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "pt-BR"));
    const v = st.value;
    st.innerHTML = '<option value="">Todos os exames</option>' +
      tipos.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
    st.value = v;
  }
}
/* Medalhas de pódio desenhadas em SVG, não em imagem: ficam nítidas em
   qualquer tela, acompanham o tema e saem limpas na impressão do
   relatório. Da quarta posição em diante volta a ser só o número, senão
   o pódio perde o sentido. */
const CORES_MEDALHA = {
  1: ["#FFF0B8", "#F7CE4B", "#C9941A", "#7A5405", "ouro"],
  2: ["#FAFCFD", "#D5DDE4", "#9AA6B1", "#5A666F", "prata"],
  3: ["#FBD9BE", "#E0A271", "#B06A33", "#6F3F17", "bronze"],
};
/* O volume vem de gradientes e de um brilho especular, não de imagem.
   Cada medalha carrega os próprios gradientes com id único, senão a
   segunda do mesmo tipo na página herda o preenchimento da primeira. */
let seqMedalha = 0;
function medalha(pos, tam) {
  const c = CORES_MEDALHA[pos];
  if (!c) return `<span class="pos-num">${pos}</span>`;
  const [luz, claro, medio, escuro, nome] = c;
  const g = "md" + (++seqMedalha);
  const a = tam || 30;
  return `<svg class="medalha" viewBox="0 0 26 33" width="${Math.round(a * 26 / 33)}" height="${a}" ` +
    `role="img" aria-label="${pos}º lugar, medalha de ${nome}">` +
    `<defs>` +
      `<radialGradient id="${g}d" cx="36%" cy="30%" r="78%">` +
        `<stop offset="0" stop-color="${luz}"/><stop offset=".52" stop-color="${claro}"/>` +
        `<stop offset="1" stop-color="${medio}"/></radialGradient>` +
      `<linearGradient id="${g}a" x1="0" y1="0" x2="1" y2="1">` +
        `<stop offset="0" stop-color="${medio}"/><stop offset="1" stop-color="${escuro}"/></linearGradient>` +
    `</defs>` +
    `<path d="M5.6 0 L11 0 L14.6 13.4 L8.6 15.4 Z" fill="#2E86C8"/>` +
    `<path d="M20.4 0 L15 0 L11.4 13.4 L17.4 15.4 Z" fill="#1B5D93"/>` +
    `<path d="M11 0 L15 0 L14 4.6 L12 4.6 Z" fill="#164C77" opacity=".55"/>` +
    `<ellipse cx="13" cy="32" rx="7.4" ry="1.1" fill="${escuro}" opacity=".20"/>` +
    `<circle cx="13" cy="21.6" r="10.1" fill="url(#${g}a)"/>` +
    `<circle cx="13" cy="21.3" r="9.3" fill="url(#${g}d)"/>` +
    `<circle cx="13" cy="21.3" r="7.1" fill="none" stroke="${medio}" stroke-width=".7" opacity=".55"/>` +
    `<path d="M6.4 16.2 A9.3 9.3 0 0 1 17.6 14.6" fill="none" stroke="${luz}" ` +
      `stroke-width="1.7" stroke-linecap="round" opacity=".75"/>` +
    `<text x="13" y="22" text-anchor="middle" dominant-baseline="central" ` +
      `font-family="system-ui,sans-serif" font-size="9.5" font-weight="700" fill="${escuro}">${pos}</text>` +
    `</svg>`;
}
window.__med = medalha;
function renderPodio(rank, ano) {
  const cx = $("exPodio");
  if (!cx) return;
  if (rank.length < 2) { cx.innerHTML = ""; cx.hidden = true; return; }
  cx.hidden = false;
  const tres = rank.slice(0, 3);
  const ordem = tres.length === 3 ? [tres[1], tres[0], tres[2]] : [tres[1], tres[0]];
  cx.innerHTML = ordem.map(d => {
    const pos = rank.indexOf(d) + 1;
    return `<div class="podio-lugar p${pos}">` +
      medalha(pos, pos === 1 ? 46 : 38) +
      `<div class="podio-nome">${esc(d.nome)}</div>` +
      `<div class="podio-n">${d.n} ${d.n === 1 ? "exame" : "exames"}</div>` +
      (d.cro ? `<div class="podio-pe">${esc(d.cro)}</div>` : "") +
      `<div class="podio-base"><span>${pos}º</span></div></div>`;
  }).join("");
}
function renderExames() {
  preencheFiltrosEx();
  const ano = $("exqAno").value || String(new Date().getFullYear());
  const q = normaliza($("exqBusca").value || "").trim();
  const ft = $("exqTipo").value;
  const noAno = (estado.exames || []).filter(e => String(e.data).slice(0, 4) === ano);

  /* tiles */
  const dentes = new Set(noAno.map(e => chaveDent(e.dentista, e.cro)));
  const noAnoQtd = noAno.reduce((s, e) => s + qtdDe(e), 0);
  const porTipo = {};
  noAno.forEach(e => { porTipo[e.exame || "sem tipo"] = (porTipo[e.exame || "sem tipo"] || 0) + qtdDe(e); });
  const maisPedido = Object.entries(porTipo).sort((a, b) => b[1] - a[1])[0];
  const rankTodos = [...dentistasConhecidos().values()]
    .map(d => ({ ...d, n: d.pedidos.filter(p => String(p.data).slice(0, 4) === ano)
      .reduce((s, p) => s + qtdDe(p), 0) }))
    .filter(d => d.n > 0).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, "pt-BR"));
  const topo = rankTodos[0];
  $("exTiles").innerHTML =
    tile("Exames solicitados", noAnoQtd || "—", "em " + ano) +
    tile("Dentistas que encaminharam", dentes.size || "—") +
    tile("Exame mais pedido", maisPedido ? maisPedido[0] : "—", maisPedido ? maisPedido[1] + " pedidos" : "") +
    tile("Quem mais encaminhou", topo ? topo.nome : "—", topo ? topo.n + " exames" : "", "destaque", topo ? "ok" : "");

  /* ranking */
  let rank = rankTodos;
  if (ft) rank = [...dentistasConhecidos().values()]
    .map(d => ({ ...d, n: d.pedidos.filter(p => String(p.data).slice(0, 4) === ano && p.exame === ft)
      .reduce((s, p) => s + qtdDe(p), 0) }))
    .filter(d => d.n > 0).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, "pt-BR"));
  if (q) rank = rank.filter(d => normaliza(d.nome).includes(q) || normaliza(d.cro).includes(q));
  renderPodio(rank, ano);
  $("exSub").textContent = rank.length
    ? `${rank.length} ${rank.length === 1 ? "dentista" : "dentistas"} em ${ano}` : "nada em " + ano;
  const t = $("tabExRank");
  if (!rank.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nenhum exame lançado em ${esc(ano)}</strong>` +
      `Lance a primeira solicitação no bloco acima.</div></td></tr></tbody>`;
  } else {
    const maior = rank[0].n;
    t.innerHTML = `<thead><tr><th>#</th><th>Dentista</th><th>CRO</th><th>Contato</th>` +
      `<th>Exames em ${esc(ano)}</th><th>Participação</th><th>Último pedido</th></tr></thead><tbody>` +
      rank.map((d, i) => {
        const ult = d.pedidos.filter(p => String(p.data).slice(0, 4) === ano)
          .map(p => p.data).sort().slice(-1)[0];
        const soma = rank.reduce((s, x) => s + x.n, 0);
        return `<tr><td style="width:1%" class="col-pos">${medalha(i + 1)}</td>` +
          `<td style="white-space:normal;max-width:220px"><div class="nome-prof">${esc(d.nome)}</div>` +
          (d.endereco ? `<div class="pe" style="font-size:11.5px;color:var(--muted)">${esc(d.endereco)}</div>` : "") + `</td>` +
          `<td style="white-space:nowrap">${esc(d.cro || "—")}</td>` +
          `<td style="white-space:nowrap">${esc(d.telefone || "—")}</td>` +
          `<td><strong>${d.n}</strong></td>` +
          `<td style="min-width:120px"><div class="barra"><span style="width:${Math.round(100 * d.n / maior)}%"></span></div>` +
          `<div class="pe" style="font-size:11.5px">${soma ? Math.round(100 * d.n / soma) : 0}% do total</div></td>` +
          `<td style="white-space:nowrap">${esc(ult ? dataBr(ult) : "—")}</td></tr>`;
      }).join("") + `</tbody>`;
  }

  /* lista crua */
  let lista = noAno.slice();
  if (ft) lista = lista.filter(e => e.exame === ft);
  if (q) lista = lista.filter(e => normaliza(nomeDentista(e.dentista)).includes(q) || normaliza(e.cro).includes(q));
  lista.sort((a, b) => String(b.data).localeCompare(String(a.data)));
  $("exSub2").textContent = `${lista.length} ${lista.length === 1 ? "solicitação" : "solicitações"}`;
  const t2 = $("tabExames");
  t2.innerHTML = !lista.length
    ? `<tbody><tr><td><div class="vazio"><strong>Nada lançado</strong>Troque o ano ou limpe os filtros.</div></td></tr></tbody>`
    : `<thead><tr><th>Data</th><th>Dentista</th><th>CRO</th><th>Exame</th><th>Observação</th>` +
      `<th>Lançado por</th><th></th></tr></thead><tbody>` +
      lista.slice(0, 400).map(e =>
        `<tr><td style="white-space:nowrap">${esc(dataBr(e.data))}</td>` +
        `<td style="white-space:normal;max-width:200px">${esc(nomeDentista(e.dentista))}</td>` +
        `<td style="white-space:nowrap">${esc(e.cro || "—")}</td>` +
        `<td style="white-space:normal;max-width:210px">${esc(e.exame || "—")}` +
        (qtdDe(e) > 1 ? `<div class="pe" style="font-size:11.5px;color:var(--muted)">${qtdDe(e)} solicitações neste lançamento</div>` : "") + `</td>` +
        `<td style="white-space:normal;max-width:220px">${esc(e.obs || "—")}</td>` +
        `<td style="white-space:normal;max-width:150px"><div class="pe" style="font-size:12px">${esc(e.porNome || e.por || "—")}</div></td>` +
        `<td>${estado.admin || e.por === estado.email
          ? `<button class="btn-icone" data-exdel="${esc(e.id)}">Remover</button>` : ""}</td></tr>`).join("") +
      `</tbody>` + (lista.length > 400 ? `<tfoot><tr><td colspan="7" class="pe">Mostrando as 400 mais recentes.</td></tr></tfoot>` : "");
}
/* escolher um dentista já lançado preenche o resto */
$("exDent") && ($("exDent").oninput = () => {
  const d = [...dentistasConhecidos().values()].find(x => normaliza(x.nome) === normaliza($("exDent").value));
  if (!d) return;
  if (!$("exCro").value) $("exCro").value = d.cro || "";
  if (!$("exTel").value) $("exTel").value = d.telefone || "";
  if (!$("exEnd").value) $("exEnd").value = d.endereco || "";
});
["exqAno", "exqTipo", "exqBusca"].forEach(id => {
  const el = $(id); if (el) el.oninput = el.onchange = renderExames;
});
$("exAdd") && ($("exAdd").onclick = async () => {
  const dentista = $("exDent").value.trim(), exame = $("exTipo").value.trim(), data = $("exData").value;
  if (!dentista) { toast("Escreva o nome do dentista"); $("exDent").focus(); return; }
  if (!exame) { toast("Escreva qual exame foi solicitado"); $("exTipo").focus(); return; }
  if (!data) { toast("Escolha a data"); $("exData").focus(); return; }
  const id = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
  try {
    await setDoc(doc(db, "exames", id), { id, dentista, exame, data,
      quantidade: Math.max(1, parseInt($("exQtd").value, 10) || 1),
      cro: $("exCro").value.trim(), telefone: $("exTel").value.trim(),
      endereco: $("exEnd").value.trim(), obs: $("exObs").value.trim(),
      por: estado.email, porNome: estado.nome, em: new Date().toISOString() });
    $("exTipo").value = ""; $("exObs").value = ""; $("exQtd").value = "1";
    if ($("exqAno")) $("exqAno").value = data.slice(0, 4);
    toast("Solicitação lançada");
  } catch (e) { toast("Não consegui lançar"); }
});
document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-exdel]");
  if (!b) return;
  const id = b.getAttribute("data-exdel");
  if (b.dataset.confirma === "1") {
    try { await deleteDoc(doc(db, "exames", id)); registra("Removeu solicitação de exame", id, ""); }
    catch (err) { toast("Não consegui remover"); }
    return;
  }
  b.dataset.confirma = "1"; b.textContent = "Confirmar";
  setTimeout(() => { if (b.isConnected) { b.dataset.confirma = ""; b.textContent = "Remover"; } }, 4000);
});

/* ===================== saudação e o dia de hoje =====================
   O painel abre pelo que a pessoa precisa saber agora: como está o dia
   dela e o da equipe. Os compromissos vêm da Agenda da equipe e os
   retornos vencidos são calculados na hora pela rotina de contato de
   cada clínica da prospecção. */
const DIAS_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira",
                     "quinta-feira", "sexta-feira", "sábado"];
function saudacaoDaHora(h) {
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}
function renderSaudacao() {
  const ag = new Date();
  const nome = (estado.nome || "").trim().split(/\s+/)[0] || "";
  $("olaTit").textContent = saudacaoDaHora(ag.getHours()) + (nome ? ", " + nome : "") + "!";
  $("olaData").textContent = DIAS_SEMANA[ag.getDay()] + ", " + ag.getDate() + " de " +
    MESES[ag.getMonth()].toLowerCase() + " de " + ag.getFullYear();
}
/* a saudação acompanha o relógio sem recarregar a página nem ler o banco:
   quem deixa o sistema aberto de manhã não vê bom dia à tarde */
setInterval(() => { if (!$("v-painel")?.hidden && estado.email) renderSaudacao(); }, 60000);
function renderDiaDeHoje() {
  renderSaudacao();
  const cx = $("diaGrade");
  if (!cx) return;
  const hoje = new Date().toISOString().slice(0, 10);
  const noDia = c => c.data === hoje || (c.ate && c.data <= hoje && c.ate >= hoje);

  /* Compromisso de pessoa é da pessoa. No painel cada um vê só o que é
     dele, qualquer que seja o nível de senha, mais o que foi lançado
     para a equipe toda, que é de todos por definição. */
  const souEu = c => normaliza(c.quem) === normaliza(estado.nome);
  const meus = (estado.compromissos || []).filter(c => noDia(c) && souEu(c));
  const geral = (estado.compromissos || []).filter(c => noDia(c) && !String(c.quem || "").trim());

  const cartao = (titulo, itens, destaque, pe, vazio) =>
    `<div class="dia-cartao${destaque ? " eu" : ""}">` +
    `<div class="dia-nome">${esc(titulo)}${pe ? `<span>${esc(pe)}</span>` : ""}</div>` +
    (itens.length
      ? `<ul class="dia-itens">` + itens.sort((a, b) =>
          String(a.hora || "~").localeCompare(String(b.hora || "~"))).map(c =>
          `<li class="dia-item ${esc(c.tipo || "outro")}">` +
          (c.hora ? `<b>${esc(c.hora)}</b>` : `<b class="semhora">dia todo</b>`) +
          `<span>${esc(c.titulo)}` +
          (c.ate && c.ate !== c.data ? ` <i>até ${esc(dataBr(c.ate))}</i>` : "") +
          `</span></li>`).join("") + `</ul>`
      : `<p class="dia-livre">${esc(vazio)}</p>`) +
    `</div>`;

  cx.innerHTML =
    cartao(estado.nome || "Você", meus, true, "seus compromissos",
      "Você não tem compromisso lançado para hoje.") +
    cartao("Equipe toda", geral, false, "vale para todos",
      "Nenhum compromisso da equipe para hoje.");

  const vencidos = itensDoSistema().filter(i => i.atraso > 0).length;
  const n = meus.length + geral.length;
  $("diaSub").innerHTML = (n ? `${n} ${n === 1 ? "compromisso hoje" : "compromissos hoje"}` : "nenhum compromisso hoje") +
    (vencidos ? ` · <span class="pill crit">${vencidos} ${vencidos === 1 ? "retorno de prospecção vencido" : "retornos de prospecção vencidos"}</span>` : "");
}

/* ===================== relatórios =====================
   O fechamento mensal sai daqui em PDF, pela impressão do próprio
   navegador: é o caminho que não precisa de servidor, não depende de
   biblioteca externa e respeita a identidade da clínica na hora de
   imprimir. A identidade não vem escrita no código, vem de um registro
   que a gestão preenche uma vez, para o relatório sair com o nome, as
   cores, a tipografia e o responsável técnico oficiais. */
const BLOCOS = [
  ["atend",   "Atendimentos e faltas por profissional", "Do Resumo atendimentos mensal, com total do mês e comparação com o mês anterior.", () => true],
  ["limp",    "Limpezas Vida Mais Benefícios",          "Quantos associados usaram o direito do ano, quem veio e não usou e quem nunca veio.", () => true],
  ["perd",    "Prospecção de perdidos",                 "Fila de recuperação, o que já foi contatado e o que virou agendamento.", () => true],
  ["novos",   "Prospecção de novos pacientes",          "Campanha em andamento, contatos feitos e retorno.", () => true],
  ["dent",    "Prospecção de dentistas",                "Clínicas por cidade, último contato e quem está com retorno vencido.", () => true],
  ["funil",   "Funil de pacientes",                     "Fichas por etapa, responsável e próximos passos vencidos.", () => true],
  ["agenda",  "Agenda da equipe",                       "Compromissos, reuniões, folgas e férias lançados no mês.", () => true],
  ["exames",  "Exames por dentista solicitante",        "Ranking anual de quem encaminha exames para a radiologia, com contato e participação.", () => true],
  ["fin",     "Contas a receber",                       "Total em aberto, maiores débitos e procedimentos. Só sai para quem tem acesso ao financeiro.", () => estado.financeiro],
];
const FONTES = {
  system: "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
  serif:  "Georgia, 'Times New Roman', serif",
  mono:   "ui-monospace, 'Cascadia Mono', Consolas, monospace",
};
const MARCA_PADRAO = { nome: "Altamed Odontologia", linha: "", cor: "#226EAA", cor2: "#19E7D7",
  fonte: "system", unidade: "", rt: "", cro: "", logo: "" };

async function carregaMarca() {
  if (estado.marcaCarregada) return;
  estado.marcaCarregada = true;
  onSnapshot(doc(db, "config", "relatorio"), d => {
    estado.marca = { ...MARCA_PADRAO, ...(d.exists() ? d.data() : {}) };
    preencheMarca();
  }, () => { estado.marca = { ...MARCA_PADRAO }; preencheMarca(); });
}
function preencheMarca() {
  const m = estado.marca || MARCA_PADRAO;
  const pares = [["mcNome","nome"],["mcLinha","linha"],["mcCor","cor"],["mcCor2","cor2"],
    ["mcFonte","fonte"],["mcUnidade","unidade"],["mcRt","rt"],["mcCro","cro"]];
  pares.forEach(([id, k]) => { const el = $(id); if (el && document.activeElement !== el) el.value = m[k] || MARCA_PADRAO[k] || ""; });
  const pv = $("mcPreview");
  if (pv) pv.innerHTML = m.logo
    ? `<img src="${esc(m.logo)}" alt="Logo da clínica"><span class="pe">Logo salva. Escolher outro arquivo substitui.</span>`
    : `<span class="pe">Sem logo. O cabeçalho sai só com o nome.</span>`;
  const trava = !(estado.admin || estado.dono);
  pares.forEach(([id]) => { const el = $(id); if (el) el.disabled = trava; });
  if ($("mcLogo")) $("mcLogo").disabled = trava;
  if ($("mcSalvar")) $("mcSalvar").hidden = trava;
  if ($("mcAviso")) $("mcAviso").hidden = !trava;
}
function montaRelEscolhas() {
  const cx = $("relEscolhas");
  if (!cx || cx.dataset.pronto) { if (cx) atualizaEscolhas(); return; }
  cx.dataset.pronto = "1";
  cx.innerHTML = BLOCOS.map(([id, tit, pe]) =>
    `<label class="rel-escolha" data-bloco="${id}"><input type="checkbox" id="rb-${id}" checked>` +
    `<span><strong>${esc(tit)}</strong><em>${esc(pe)}</em></span></label>`).join("");
  cx.querySelectorAll("input").forEach(i => i.onchange = contaEscolhas);
  atualizaEscolhas();
}
function atualizaEscolhas() {
  BLOCOS.forEach(([id, , , pode]) => {
    const l = document.querySelector(`.rel-escolha[data-bloco="${id}"]`);
    if (!l) return;
    const ok = pode();
    l.hidden = !ok;
    if (!ok) $("rb-" + id).checked = false;
  });
  contaEscolhas();
}
function contaEscolhas() {
  const n = BLOCOS.filter(([id, , , pode]) => pode() && $("rb-" + id)?.checked).length;
  if ($("relSub")) $("relSub").textContent = n ? `${n} ${n === 1 ? "bloco marcado" : "blocos marcados"}` : "nenhum bloco marcado";
  if ($("relGerar")) $("relGerar").disabled = !n;
}
function montaSeletoresRel() {
  const sm = $("relMes"), sa = $("relAno");
  if (!sm || sm.dataset.pronto) return;
  sm.dataset.pronto = "1";
  const ref = new Date(); ref.setDate(1); ref.setMonth(ref.getMonth() - 1);
  MESES.forEach((m, i) => sm.add(new Option(m, i + 1)));
  const an = new Date().getFullYear();
  for (let a = an - 3; a <= an + 1; a++) sa.add(new Option(a, a));
  sm.value = ref.getMonth() + 1; sa.value = ref.getFullYear();
  if ($("relQuem") && !$("relQuem").value) $("relQuem").value = estado.nome || "";
}
function carregaTudoDoRelatorio() {
  carregaLimpezas(); carregaRecup(); carregaPacientes(); carregaLeads();
  carregaContatos(); carregaAgenda();
  if (estado.financeiro) carregaFin();
  carregaExames();
}

/* ---- montagem do documento ---- */
const n0 = n => (n || 0).toLocaleString("pt-BR");
const relPct = (a, b) => b ? Math.round(100 * a / b) + "%" : "—";
function relKpis(lista) {
  return `<div class="r-kpis">` + lista.map(([rot, val, pe]) =>
    `<div class="r-kpi"><span class="r-kpi-n">${esc(String(val))}</span>` +
    `<span class="r-kpi-r">${esc(rot)}</span>` +
    (pe ? `<span class="r-kpi-p">${esc(pe)}</span>` : "") + `</div>`).join("") + `</div>`;
}
function relTabela(cols, linhas, nota) {
  if (!linhas.length) return `<p class="r-vazio">Sem registros no período.</p>`;
  return `<table class="r-tab"><thead><tr>` +
    cols.map((c, i) => `<th${i ? ' class="r-n"' : ""}>${esc(c)}</th>`).join("") +
    `</tr></thead><tbody>` +
    linhas.map(l => `<tr>` + l.map((v, i) =>
      `<td${i ? ' class="r-n"' : ""}>${esc(String(v))}</td>`).join("") + `</tr>`).join("") +
    `</tbody></table>` + (nota ? `<p class="r-nota">${esc(nota)}</p>` : "");
}
function secao(tit, corpo) { return `<section class="r-sec"><h2>${esc(tit)}</h2>${corpo}</section>`; }

function blocoAtend(ano, mes) {
  const t = totalMes(ano, mes);
  const pm = mes === 1 ? { a: ano - 1, m: 12 } : { a: ano, m: mes - 1 };
  const ant = totalMes(pm.a, pm.m);
  const dm = dadosDoMes(ano, mes);
  const linhas = estado.profs.filter(p => !ehOculto(p.nome)).map(p => {
    let a = 0, f = 0;
    Object.values(dm[p.id] || {}).forEach(v => { a += +v.a || 0; f += +v.f || 0; });
    return [p.nome, n0(a), n0(f), relPct(f, a + f)];
  }).filter(l => l[1] !== "0" || l[2] !== "0")
    .sort((x, y) => (+String(y[1]).replace(/\D/g, "")) - (+String(x[1]).replace(/\D/g, "")));
  const dif = t.a - ant.a;
  return secao("Atendimentos e faltas por profissional",
    relKpis([
      ["Atendimentos", n0(t.a), (dif >= 0 ? "+" : "") + n0(dif) + " sobre o mês anterior"],
      ["Faltas", n0(t.f), relPct(t.f, t.a + t.f) + " do total agendado"],
      ["Profissionais com movimento", n0(linhas.length)],
    ]) +
    relTabela(["Profissional", "Atendimentos", "Faltas", "Taxa de falta"], linhas));
}
function blocoLimp(ano) {
  let vidas = 0, fez = 0, veioNaoFez = 0, naoVeio = 0;
  const porPlano = {};
  (estado.lim || []).forEach(c => (c.membros || []).forEach(m => {
    vidas++;
    const temp = !!(m.limpezas || {})[ano];
    if (temp) fez++; else if (m.veio) veioNaoFez++; else naoVeio++;
    const k = c.plano || "sem plano";
    const g = porPlano[k] || (porPlano[k] = { v: 0, f: 0 });
    g.v++; if (temp) g.f++;
  }));
  const linhas = Object.entries(porPlano).sort((a, b) => b[1].v - a[1].v)
    .map(([k, g]) => [k, n0(g.v), n0(g.f), relPct(g.f, g.v)]);
  return secao(`Limpezas Vida Mais Benefícios, direito de ${ano}`,
    relKpis([
      ["Vidas ativas", n0(vidas)],
      ["Usaram a limpeza", n0(fez), relPct(fez, vidas) + " das vidas"],
      ["Vieram e não usaram", n0(veioNaoFez), "prioridade de contato"],
      ["Nunca vieram", n0(naoVeio)],
    ]) +
    relTabela(["Plano", "Vidas", "Fizeram", "Aproveitamento"], linhas));
}
function blocoPerd() {
  const r = estado.recup || [];
  const fila = r.filter(x => !RESOLVIDO.has(x.status || "pendente"));
  const trabalhados = r.filter(x => (x.status || "pendente") !== "pendente");
  const agendados = r.filter(x => x.status === "agendado");
  const porStatus = {};
  r.forEach(x => { const k = (x.status || "pendente"); porStatus[k] = (porStatus[k] || 0) + 1; });
  const linhas = Object.entries(porStatus).sort((a, b) => b[1] - a[1])
    .map(([k, v]) => [(SITR[k]?.[0] || k), n0(v), relPct(v, r.length)]);
  return secao("Prospecção de perdidos",
    relKpis([
      ["Na fila", n0(fila.length)],
      ["Já contatados", n0(trabalhados.length)],
      ["Voltaram a agendar", n0(agendados.length)],
      ["Taxa de recuperação", relPct(agendados.length, trabalhados.length)],
    ]) +
    relTabela(["Situação", "Pessoas", "Do total"], linhas));
}
function blocoNovos(mesIso) {
  const l = estado.pacientes || [];
  const noMes = l.filter(x => String(x.criadoEm || "").slice(0, 7) === mesIso);
  const fechou = l.filter(x => x.situacao === "fechou").length;
  const desfecho = l.filter(x => ["fechou", "naoquis", "semretorno"].includes(x.situacao)).length;
  const porOrigem = {};
  l.forEach(x => { const k = x.origem || "sem origem"; porOrigem[k] = (porOrigem[k] || 0) + 1; });
  const linhas = Object.entries(porOrigem).sort((a, b) => b[1] - a[1]).slice(0, 12)
    .map(([k, v]) => [k, n0(v), relPct(v, l.length)]);
  return secao("Prospecção de novos pacientes",
    relKpis([
      ["Leads no mês", n0(noMes.length)],
      ["Base total", n0(l.length)],
      ["Viraram pacientes", n0(fechou)],
      ["Taxa de conversão", relPct(fechou, desfecho)],
    ]) +
    relTabela(["Como chegou", "Leads", "Do total"], linhas));
}
function blocoDent() {
  const l = (estado.leads || []).filter(x => (x.situacao || "novo") !== "nao");
  const hoje = new Date().toISOString().slice(0, 10);
  const vencidos = l.filter(x => { const p = proximoContato(x); return p && p < hoje; });
  const semContato = l.filter(x => !ultimoContato(x));
  const porCidade = {};
  l.forEach(x => { const k = x.cidade || "sem cidade"; const g = porCidade[k] || (porCidade[k] = { n: 0, c: 0 });
    g.n++; if (ultimoContato(x)) g.c++; });
  const linhas = Object.entries(porCidade)
    .sort((a, b) => posCidade(a[0]) - posCidade(b[0]) || b[1].n - a[1].n)
    .map(([k, g]) => [k, n0(g.n), n0(g.c), relPct(g.c, g.n)]);
  return secao("Prospecção de dentistas",
    relKpis([
      ["Clínicas na base", n0(l.length)],
      ["Nunca contatadas", n0(semContato.length)],
      ["Retorno vencido", n0(vencidos.length), "fora do prazo da rotina"],
    ]) +
    relTabela(["Cidade", "Clínicas", "Já contatadas", "Cobertura"], linhas));
}
function blocoFunil() {
  const f = estado.contatos || [];
  const hoje = new Date().toISOString().slice(0, 10);
  const vencidos = f.filter(x => x.passoData && x.passoData < hoje &&
    !["perdido", "concluido"].includes(x.etapa));
  const linhas = ETAPAS.map(([k, rot]) => {
    const n = f.filter(x => (x.etapa || "novo") === k).length;
    return n ? [rot, n0(n), relPct(n, f.length)] : null;
  }).filter(Boolean);
  const porResp = {};
  f.forEach(x => { const k = x.responsavel || "sem responsável"; porResp[k] = (porResp[k] || 0) + 1; });
  const resp = Object.entries(porResp).sort((a, b) => b[1] - a[1]).slice(0, 10)
    .map(([k, v]) => [k, n0(v)]);
  return secao("Funil de pacientes",
    relKpis([
      ["Fichas abertas", n0(f.length)],
      ["Em tratamento ou concluído", n0(f.filter(x => ["fechado", "concluido"].includes(x.etapa)).length)],
      ["Próximo passo vencido", n0(vencidos.length)],
    ]) +
    relTabela(["Etapa", "Fichas", "Do total"], linhas) +
    `<h3 class="r-h3">Por responsável</h3>` + relTabela(["Responsável", "Fichas"], resp));
}
function blocoAgenda(mesIso) {
  const itens = (estado.compromissos || []).filter(c => String(c.data).slice(0, 7) === mesIso);
  const porTipo = {};
  itens.forEach(c => { const k = TIPOAG[c.tipo]?.[0] || "Outro"; porTipo[k] = (porTipo[k] || 0) + 1; });
  const linhas = itens.sort((a, b) => String(a.data).localeCompare(String(b.data)))
    .slice(0, 30).map(c => [dataBr(c.data), c.titulo, TIPOAG[c.tipo]?.[0] || "Outro", c.quem || "Equipe toda"]);
  return secao("Agenda da equipe",
    relKpis(Object.entries(porTipo).map(([k, v]) => [k, n0(v)]).slice(0, 5)) +
    relTabela(["Data", "Compromisso", "Tipo", "De quem"], linhas,
      itens.length > 30 ? `Mostrando os 30 primeiros de ${itens.length}.` : ""));
}
function blocoExames(ano) {
  const noAno = (estado.exames || []).filter(e => String(e.data).slice(0, 4) === String(ano));
  const noAnoQtd = noAno.reduce((s, e) => s + qtdDe(e), 0);
  const rank = [...dentistasConhecidos().values()]
    .map(d => ({ ...d, n: d.pedidos.filter(p => String(p.data).slice(0, 4) === String(ano))
      .reduce((s, p) => s + qtdDe(p), 0) }))
    .filter(d => d.n > 0).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, "pt-BR"));
  const soma = rank.reduce((s, d) => s + d.n, 0);
  const porTipo = {};
  noAno.forEach(e => { porTipo[e.exame || "sem tipo"] = (porTipo[e.exame || "sem tipo"] || 0) + qtdDe(e); });
  const linhas = rank.slice(0, 20).map((d, i) => [
    (i + 1) + "º", d.nome, d.cro || "—", d.telefone || "—", n0(d.n), relPct(d.n, soma)]);
  const tipos = Object.entries(porTipo).sort((a, b) => b[1] - a[1]).slice(0, 10)
    .map(([k, v]) => [k, n0(v), relPct(v, noAnoQtd)]);
  return secao(`Exames por dentista solicitante, ${ano}`,
    relKpis([
      ["Exames encaminhados", n0(noAnoQtd)],
      ["Dentistas encaminhando", n0(rank.length)],
      ["Quem mais encaminhou", rank[0] ? rank[0].nome : "—", rank[0] ? rank[0].n + " exames" : ""],
      ["Peso do primeiro", rank[0] ? relPct(rank[0].n, soma) : "—", "do total do ano"],
    ]) +
    relTabela(["#", "Dentista", "CRO", "Telefone", "Exames", "Participação"], linhas,
      rank.length > 20 ? `Mostrando os 20 primeiros de ${rank.length} dentistas.` : "") +
    `<h3 class="r-h3">Por tipo de exame</h3>` +
    relTabela(["Exame", "Pedidos", "Do total"], tipos));
}
function blocoFin() {
  const f = (estado.fin || []).filter(x => !ehOculto(x.prof || ""));
  const total = f.reduce((s, x) => s + (+x.valor || 0), 0);
  const maiores = f.slice().sort((a, b) => (+b.valor || 0) - (+a.valor || 0)).slice(0, 12)
    .map(x => [x.nome, brl2(+x.valor || 0), String(x.procedimentos || "").slice(0, 70)]);
  return secao("Contas a receber",
    relKpis([
      ["Pacientes com débito", n0(f.length)],
      ["Total em aberto", brl2(total)],
      ["Débito médio", f.length ? brl2(total / f.length) : "—"],
    ]) +
    `<h3 class="r-h3">Maiores débitos</h3>` +
    relTabela(["Paciente", "Em aberto", "Procedimentos"], maiores,
      f.length > 12 ? `Mostrando os 12 maiores de ${f.length} pacientes.` : ""));
}

function geraRelatorio() {
  const ano = +$("relAno").value, mes = +$("relMes").value;
  const mesIso = `${ano}-${String(mes).padStart(2, "0")}`;
  const m = estado.marca || MARCA_PADRAO;
  const marcados = BLOCOS.filter(([id, , , pode]) => pode() && $("rb-" + id)?.checked).map(([id]) => id);
  const feito = {
    atend: () => blocoAtend(ano, mes), limp: () => blocoLimp(ano), perd: blocoPerd,
    novos: () => blocoNovos(mesIso), dent: blocoDent, funil: blocoFunil,
    agenda: () => blocoAgenda(mesIso), exames: () => blocoExames(ano), fin: blocoFin,
  };
  let corpo = "";
  marcados.forEach(id => { try { corpo += feito[id](); } catch (e) {
    corpo += secao(BLOCOS.find(b => b[0] === id)[1], `<p class="r-vazio">Não consegui montar este bloco.</p>`); } });

  const emissao = new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  const saida = $("relSaida");
  saida.hidden = false;
  saida.style.setProperty("--r-cor", m.cor || MARCA_PADRAO.cor);
  saida.style.setProperty("--r-cor2", m.cor2 || MARCA_PADRAO.cor2);
  saida.style.setProperty("--r-fonte", FONTES[m.fonte] || FONTES.system);
  saida.innerHTML =
    `<header class="r-cabeca">` +
      (m.logo ? `<img class="r-logo" src="${esc(m.logo)}" alt="">` : "") +
      `<div class="r-ident"><strong>${esc(m.nome || MARCA_PADRAO.nome)}</strong>` +
      (m.linha ? `<span>${esc(m.linha)}</span>` : "") +
      (m.unidade ? `<span>${esc(m.unidade)}</span>` : "") + `</div>` +
      `<div class="r-ref"><span>Fechamento mensal</span><strong>${MESES[mes - 1]} de ${ano}</strong></div>` +
    `</header>` +
    ($("relNota").value.trim() ? `<p class="r-obs">${esc($("relNota").value.trim())}</p>` : "") +
    corpo +
    `<footer class="r-rodape">` +
      `<div>Documento interno de gestão, emitido em ${esc(emissao)}` +
      ($("relQuem").value.trim() ? ` por ${esc($("relQuem").value.trim())}` : "") + `.</div>` +
      (m.rt || m.cro ? `<div>Responsável técnico: ${esc(m.rt)}${m.cro ? " · " + esc(m.cro) : ""}</div>` : "") +
      `<div>Contém dados de pacientes. Circulação restrita à equipe da clínica.</div>` +
    `</footer>`;
  $("relPdf").disabled = false;
  saida.scrollIntoView({ behavior: "smooth", block: "start" });
  toast(`Relatório de ${MESES[mes - 1].toLowerCase()} montado`);
}

$("relGerar") && ($("relGerar").onclick = () => { carregaTudoDoRelatorio(); geraRelatorio(); });
$("relPdf") && ($("relPdf").onclick = () => window.print());
["relMes", "relAno"].forEach(id => { const el = $(id); if (el) el.onchange = () => {
  $("relPdf").disabled = true; $("relSaida").hidden = true; }; });

$("mcLogo") && ($("mcLogo").onchange = () => {
  const f = $("mcLogo").files?.[0];
  if (!f) return;
  if (f.size > 180 * 1024) { toast("A logo precisa ter menos de 180 KB"); $("mcLogo").value = ""; return; }
  const fr = new FileReader();
  fr.onload = () => { estado.marca = { ...(estado.marca || MARCA_PADRAO), logo: fr.result }; preencheMarca();
    toast("Logo carregada. Clique em Salvar identidade"); };
  fr.readAsDataURL(f);
});
$("mcSalvar") && ($("mcSalvar").onclick = async () => {
  if (!(estado.admin || estado.dono)) { toast("Sem permissão"); return; }
  const dados = { nome: $("mcNome").value.trim() || MARCA_PADRAO.nome, linha: $("mcLinha").value.trim(),
    cor: $("mcCor").value, cor2: $("mcCor2").value, fonte: $("mcFonte").value,
    unidade: $("mcUnidade").value.trim(), rt: $("mcRt").value.trim(), cro: $("mcCro").value.trim(),
    logo: (estado.marca || {}).logo || "", por: estado.email, em: new Date().toISOString() };
  try {
    await setDoc(doc(db, "config", "relatorio"), dados);
    registra("Alterou a identidade dos relatórios", dados.nome, "");
    toast("Identidade salva");
  } catch (e) { toast("Não consegui salvar"); }
});

/* ===================== ponte de sincronização =====================
   O sistema roda inteiro no navegador e por isso não consegue falar
   direto com a API do Simples Dental: o próprio Chrome bloqueia
   chamada entre domínios diferentes. Enquanto a clínica não tiver um
   token oficial de integração, a ponte é esta sessão já autenticada:
   ela expõe, só para a conta dona e para quem tem senha de gestão, as
   funções de gravação que a rotina de sincronização chama.

   Nada aqui lê nem escreve no Simples Dental. A ponte só grava no
   Firestore o que a sincronização trouxe de lá, e cada gravação passa
   pelas mesmas regras de permissão do resto do sistema. */
function esperaCarregar(teste, limiteMs) {
  return new Promise(ok => {
    const t0 = Date.now();
    const olha = () => {
      if (teste() || Date.now() - t0 > (limiteMs || 15000)) return ok(teste());
      setTimeout(olha, 250);
    };
    olha();
  });
}
function ligaPonte() {
  if (!(estado.dono || estado.admin)) { delete window.__altamed; return; }
  window.__altamed = {
    quem: () => ({ email: estado.email, nome: estado.nome, dono: estado.dono }),

    /* deixa as bases na memória antes de qualquer gravação */
    async prepara() {
      carregaLimpezas(); carregaContatos();
      const ok = await esperaCarregar(() => (estado.lim || []).length > 0, 20000);
      return { limpezas: (estado.lim || []).length, fichas: (estado.contatos || []).length, pronto: ok };
    },

    /* marca a limpeza do Vida Mais de um CPF, achando o contrato sozinho.
       Não sobrescreve uma limpeza já registrada no mesmo ano: a primeira
       é a que vale para o direito anual. */
    async marcaLimpeza(cpf, dataIso, origem) {
      const d = soDigitos(cpf);
      const ano = new Date(dataIso + "T12:00:00").getFullYear();
      for (const c of (estado.lim || [])) {
        const m = (c.membros || []).find(x => soDigitos(x.cpf) === d);
        if (!m) continue;
        if ((m.limpezas || {})[ano]) return { ok: false, motivo: "já tinha limpeza em " + ano };
        const membros = c.membros.map(x => soDigitos(x.cpf) !== d ? x : {
          ...x,
          limpezas: { ...(x.limpezas || {}), [ano]: dataIso },
          origens: { ...(x.origens || {}), [ano]: origem || "sincronização do Simples Dental" }
        });
        await updateDoc(doc(db, "limpezas", c.id), { membros,
          atualizadoPor: estado.email, atualizadoEm: new Date().toISOString() });
        return { ok: true, contrato: c.id, titular: c.titular, nome: m.nome };
      }
      return { ok: false, motivo: "CPF não está em nenhum contrato do Vida Mais" };
    },

    /* acrescenta um contato na linha do tempo da ficha. Se a pessoa
       ainda não tem ficha e esteve na clínica, abre uma, porque é
       justamente quem a equipe vai trabalhar depois. */
    async registraNaFicha(cpf, nome, canal, texto, quando) {
      if (!nome) return { ok: false, motivo: "sem nome" };
      const chave = soDigitos(cpf) || "n:" + slug(nome);
      const f = (estado.contatos || []).find(x => x.chave === chave);
      const em = (quando || new Date().toISOString().slice(0, 10)) + "T12:00:00.000Z";
      const nova = { em, canal: canal || "Presencial", texto: String(texto || "").slice(0, 400),
        por: estado.email, porNome: "Sincronização do Simples Dental" };
      /* não repete o mesmo fato se a rotina rodar duas vezes no dia */
      if ((f?.interacoes || []).some(i => i.em === em && i.texto === nova.texto))
        return { ok: false, motivo: "já registrado" };
      const base = { chave, cpf: soDigitos(cpf), nome, telefone: f?.telefone || "" };
      const dados = { ...base, ...(f || {}),
        interacoes: [...(f?.interacoes || []), nova].slice(-80),
        etapa: f?.etapa || "compareceu",
        responsavel: f?.responsavel || "",
        origem: f?.origem || "Simples Dental",
        ultimoContato: em,
        criadoPor: f?.criadoPor || estado.email,
        criadoEm: f?.criadoEm || new Date().toISOString(),
        por: estado.email, porNome: estado.nome, em: new Date().toISOString() };
      await setDoc(doc(db, "contatos", chave), dados);
      return { ok: true, nova: !f, chave };
    },

    /* carga do histórico de exames vindo do iDoc. Cada linha pode valer
       por várias solicitações do mesmo dentista no mesmo mês: é assim que
       o ano inteiro entra sem virar milhares de documentos. O id é
       derivado do conteúdo, então rodar duas vezes substitui em vez de
       duplicar. */
    async importaExames(lista, origem) {
      let ok = 0, erro = 0;
      for (const e of lista) {
        const id = "idoc-" + slug(e.dentista) + "-" + String(e.data).replace(/-/g, "");
        try {
          await setDoc(doc(db, "exames", id), { id,
            dentista: e.dentista, exame: e.exame || "Documentação", data: e.data,
            quantidade: Math.max(1, parseInt(e.quantidade, 10) || 1),
            cro: "", telefone: "", endereco: "",
            obs: origem || "importado do iDoc",
            por: estado.email, porNome: estado.nome, em: new Date().toISOString() });
          ok++;
        } catch (x) { erro++; }
      }
      registra("Importou exames do iDoc", String(ok) + " lançamentos", origem || "");
      return { ok, erro };
    },

    /* a rotina chama isto no fim para deixar rastro na auditoria */
    /* guarda o panorama do Simples Dental que aparece no Painel. Recebe os
       números já somados, nunca a lista de pacientes: aqui fica só o total.
       Gravar de novo substitui o anterior, então o Painel mostra sempre a
       leitura mais recente, com a data em que ela foi feita. */
    async gravaIndicadores(dados) {
      const n = v => { const x = Number(v); return Number.isFinite(x) ? x : null; };
      const corpo = {
        debitos: n(dados && dados.debitos),
        orcamentos: n(dados && dados.orcamentos),
        aniversariantes: n(dados && dados.aniversariantes),
        ortoSemAgenda: n(dados && dados.ortoSemAgenda),
        semConsulta: n(dados && dados.semConsulta),
        em: new Date().toISOString(),
        por: estado.email,
        porNome: estado.nome || estado.email,
        fonte: String((dados && dados.fonte) || "sincronização diária")
      };
      await setDoc(doc(db, "indicadores", "simplesdental"), corpo);
      await registra("Panorama do Simples Dental atualizado", "", corpo.fonte);
      return { ok: true };
    },

    /* espelho da agenda de atendimento. Recebe o dia inteiro de uma vez e
       substitui o que havia daquele dia, para nao sobrar horario cancelado. */
    async gravaAgendaDia(data, lista) {
      const dia = String(data || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return { ok: false, motivo: "data inválida" };
      let lote = writeBatch(db), n = 0, gravados = 0;
      for (const x of (lista || [])) {
        const id = "ag-" + dia.replace(/-/g, "") + "-" + slug(String(x.hora || "") + "-" + String(x.nome || "")).slice(0, 60);
        lote.set(doc(db, "agendaClinica", id), {
          id, data: dia, hora: String(x.hora || ""), nome: String(x.nome || ""),
          prof: String(x.prof || ""), cadeira: String(x.cadeira || ""),
          proc: String(x.proc || ""), situacao: String(x.situacao || "agendado"),
          em: new Date().toISOString(), por: estado.email
        });
        n++; gravados++;
        if (n >= 400) { await lote.commit(); lote = writeBatch(db); n = 0; }
      }
      if (n) await lote.commit();
      return { ok: true, gravados };
    },

    /* listas de retorno. tipo: aniversario, orto ou aberto. */
    async gravaRetornos(tipo, lista) {
      if (!TIPO_RET[tipo]) return { ok: false, motivo: "tipo desconhecido" };
      const jaFeito = new Map((estado.ret || []).map(x => [x.id, x]));
      let lote = writeBatch(db), n = 0, novos = 0;
      for (const x of (lista || [])) {
        const id = "ret-" + tipo + "-" + (soDigitos(x.cpf) || slug(String(x.nome || "")).slice(0, 40));
        /* quem ja foi contatado continua contatado: a lista nova nao apaga
           o trabalho que a equipe ja fez */
        const antes = jaFeito.get(id);
        lote.set(doc(db, "retornos", id), {
          id, tipo, nome: String(x.nome || ""), cpf: soDigitos(x.cpf),
          telefone: String(x.telefone || ""), referencia: String(x.referencia || ""),
          situacao: antes ? (antes.situacao || "pendente") : "pendente",
          contatoEm: antes ? (antes.contatoEm || "") : "",
          contatoPor: antes ? (antes.contatoPor || "") : "",
          em: new Date().toISOString()
        });
        n++; if (!antes) novos++;
        if (n >= 400) { await lote.commit(); lote = writeBatch(db); n = 0; }
      }
      if (n) await lote.commit();
      return { ok: true, novos, total: (lista || []).length };
    },

    async fecha(resumo) { await registra("Sincronização do Simples Dental", "", String(resumo || "")); },

    /* ---------- canal de recebimento ----------
       Baixar planilha do Simples Dental é frágil: o navegador cancela,
       bloqueia ou esconde o arquivo. Este canal deixa a aba do Simples
       Dental entregar os registros direto aqui, sem passar por arquivo.
       Ele não fica ligado: só abre quando alguém pede, só aceita mensagem
       vinda do endereço do Simples Dental, só com o código sorteado na
       hora, e se fecha sozinho em 20 minutos. */
    abreCanal(colecoes) {
      if (canalPonte) canalPonte.fecha();
      const codigo = novoId("cnl") + "-" + Math.random().toString(36).slice(2, 12);
      /* O canal grava so nas colecoes de dado de paciente que a migracao do
         Simples Dental usa. Antes aceitava qualquer nome que a outra aba
         mandasse, equipe, config e auditoria inclusive: bastava um script na
         pagina do Simples Dental descobrir o codigo dentro dos 40 minutos para
         escrever em qualquer lugar do banco. Quem abre o canal pode estreitar
         ainda mais a lista, passando as colecoes que vai usar. */
      const permitidas = (Array.isArray(colecoes) && colecoes.length
        ? colecoes.map(String).filter(x => COLECOES_PONTE.includes(x))
        : COLECOES_PONTE.slice());
      const c = { codigo, permitidas, recebidos: 0, gravados: 0, erros: 0, fila: 0,
        fim: false, aviso: "", recusadas: 0 };
      /* Os lotes entram numa fila e são gravados um de cada vez. Mandar vários
         de uma vez faz o Firestore enfileirar por conta própria, e o que ficou
         na fila se perde se a aba recarregar: foi assim que 2.846 orçamentos
         sumiram sem erro nenhum. Aqui só sai do ar o que já foi confirmado. */
      let corrente = Promise.resolve();
      const ouve = ev => {
        if (ev.origin !== "https://app.simplesdental.com") return;
        const d = ev.data || {};
        if (d.codigo !== codigo) return;
        if (d.tipo === "fim") { c.fim = true; return; }
        if (d.tipo !== "lote" || !Array.isArray(d.linhas)) return;
        if (!permitidas.includes(String(d.colecao))) {
          c.recusadas++;
          c.aviso = "coleção fora da lista: " + String(d.colecao).slice(0, 40);
          /* registra uma vez por canal, para uma tentativa repetida nao encher
             a auditoria nem a cota de gravacao */
          if (c.recusadas === 1) registra("Canal de importação recusou coleção", "",
            String(d.colecao).slice(0, 60));
          try { ev.source.postMessage({ tipo: "erro", lote: d.seq, motivo: c.aviso },
            "https://app.simplesdental.com"); } catch (e2) {}
          return;
        }
        c.recebidos += d.linhas.length;
        c.fila++;
        corrente = corrente.then(async () => {
          try {
            let lote = writeBatch(db), k = 0, n = 0;
            for (const x of d.linhas) {
              if (!x || !x.id) continue;
              lote.set(doc(db, String(d.colecao), String(x.id)), { ...x, ...assina() });
              n++;
              if (++k >= 200) { await lote.commit(); lote = writeBatch(db); k = 0; }
            }
            if (k) await lote.commit();
            c.gravados += n;
            /* avisa quem mandou que este lote já está no servidor, para ele
               só então mandar o próximo. É o que impede a fila de crescer. */
            try { ev.source.postMessage({ tipo: "ok", lote: d.seq, gravados: c.gravados },
              "https://app.simplesdental.com"); } catch (e2) {}
          } catch (e) {
            c.erros++; c.aviso = e.code || e.message;
            try { ev.source.postMessage({ tipo: "erro", lote: d.seq, motivo: c.aviso },
              "https://app.simplesdental.com"); } catch (e2) {}
          }
          c.fila--;
        });
      };
      window.addEventListener("message", ouve);
      const corta = setTimeout(() => c.fecha(), 40 * 60 * 1000);
      c.fecha = () => { window.removeEventListener("message", ouve); clearTimeout(corta);
        if (canalPonte === c) canalPonte = null; };
      canalPonte = c;
      return codigo;
    },
    /* some com a ficha de teste que a verificação técnica criou */
    async apagaTeste() {
      try { await deleteDoc(doc(db, "contatos", "n:TESTE-DE-GRAVACAO-ALTAMED")); return { ok: true }; }
      catch (e) { return { ok: false, erro: e.code || e.message }; }
    },
    /* conferência: quantos documentos existem mesmo numa coleção. Serve para
       não confundir o que o navegador mostra de cache com o que foi gravado. */
    async confere(colecao) {
      try {
        const snap = await getDocs(collection(db, String(colecao)));
        let itens = 0;
        snap.docs.forEach(d => { const x = d.data(); if (Array.isArray(x.itens)) itens += x.itens.length; });
        return { ok: true, documentos: snap.size, itens };
      } catch (e) { return { ok: false, erro: e.code || e.message }; }
    },
    statusCanal() {
      if (!canalPonte) return { aberto: false };
      const { codigo, fecha, ...resto } = canalPonte;
      return { aberto: true, ...resto };
    },
    async fechaCanal(resumo) {
      const n = canalPonte ? canalPonte.gravados : 0;
      if (canalPonte) canalPonte.fecha();
      await registra("Recebimento do Simples Dental", "", String(resumo || "") + " · " + n + " registros");
      return { gravados: n };
    },
  };
}

let canalPonte = null;

/* ===================== Simples Dental, panorama ===================== */
/* Os números abaixo são os do levantamento feito à mão em 13/12/2026.
   Ficam no código só para o Painel não nascer vazio. Assim que a
   sincronização gravar em indicadores/simplesdental, o que vale é o que
   veio de lá, e o rodapé do bloco diz de quando é a leitura. */
const SD_INICIAL = {
  debitos: 357343.94,
  orcamentos: 2670151.29,
  aniversariantes: 329,
  ortoSemAgenda: 36,
  em: "2026-12-13T12:00:00.000Z",
  fonte: "levantamento manual de 13 de dezembro de 2026"
};

async function carregaSD() {
  if (estado.sdCarregado) return;
  estado.sdCarregado = true;
  onSnapshot(doc(db, "indicadores", "simplesdental"), d => {
    estado.sd = d.exists() ? d.data() : null;
    if (!$("v-painel").hidden) renderSD();
  }, () => { estado.sd = null; });
}

function quandoFoi(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const dias = Math.floor((Date.now() - d.getTime()) / 86400000);
  const data = d.toLocaleDateString("pt-BR");
  if (dias <= 0) return "lido hoje";
  if (dias === 1) return "lido ontem";
  if (dias < 30) return "lido há " + dias + " dias";
  return "lido em " + data;
}

function renderSD() {
  const bloco = $("blocoSD");
  if (!bloco) return;
  /* o panorama é da clínica inteira, então aparece para quem tem senha de
     gestão. Os dois valores em dinheiro ficam só para quem enxerga o
     financeiro, igual ao resto do sistema. */
  if (!estado.admin) { bloco.hidden = true; return; }
  bloco.hidden = false;

  const d = estado.sd || SD_INICIAL;
  const num = v => (v === null || v === undefined || v === "") ? "—"
    : Number(v).toLocaleString("pt-BR");
  let html = "";
  if (estado.financeiro || estado.dono) {
    html += tile("Débitos em atraso", d.debitos == null ? "—" : brl(d.debitos),
                 "pacientes com saldo vencido", "", "crit valor");
    html += tile("Orçamentos parados", d.orcamentos == null ? "—" : brl(d.orcamentos),
                 "em aberto e reprovados", "", "valor");
  }
  html += tile("Aniversariantes", num(d.aniversariantes), "nos próximos 30 dias", "destaque");
  html += tile("Ortodontia sem retorno", num(d.ortoSemAgenda), "manutenção não agendada", "", "warn");
  if (d.semConsulta != null)
    html += tile("Tratamento aberto sem consulta", num(d.semConsulta), "fila de recuperação");
  $("sdTiles").innerHTML = html;

  const sub = $("sdSub");
  if (sub) sub.textContent = quandoFoi(d.em);
  const nota = $("sdNota");
  if (nota) nota.textContent = estado.sd
    ? "Fonte: " + (d.fonte || "sincronização") + "."
    : "Ainda sem leitura automática. Estes são os números do " + (d.fonte || "levantamento inicial")
      + ", e eles só mudam quando a sincronização com o Simples Dental gravar uma leitura nova.";
}

/* ===================== Clínica: orçamentos, próteses e estoque =====================
   Três controles que a clínica faz hoje no papel. Ficam aqui, e não no
   Simples Dental, porque é aqui que a gestão acompanha o que está parado:
   proposta sem resposta, peça atrasada no laboratório e produto acabando.
   A entrada é manual ou por planilha. Quando o token oficial de integração
   sair, a sincronização grava nas mesmas coleções, sem mudar as telas. */

const SIT_ORC = {
  aberto: ["Em aberto", "warn"], andamento: ["Em andamento", "warn"],
  ganha: ["Ganha", "ok"], perdida: ["Perdida", "crit"],
};
/* os primeiros orcamentos foram gravados com aprovado/recusado */
const ETAPA_ANTIGA = { aprovado: "ganha", recusado: "perdida" };
const etapa = x => ETAPA_ANTIGA[x.situacao] || x.situacao || "aberto";
const COR_VENDA = { aberto: "#5BAEE8", andamento: "#F0A33C", ganha: "#4FB783", perdida: "#A8B2BD" };
const ROTULOS_VD = ["#2E86C8", "#8E6BD1", "#4FB783", "#F0A33C", "#E3514B", "#20B2AA"];
const SIT_PROT = {
  laboratorio: ["No laboratório", "warn"], prova: ["Em prova", "warn"],
  pronta: ["Pronta", "ok"], instalada: ["Instalada", "ok"]
};
const PROT_ABERTAS = new Set(["laboratorio", "prova", "pronta"]);

const novoId = p => p + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
function valorNum(t) {
  const s = String(t || "").replace(/[R$\s.]/g, "").replace(",", ".");
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}
const hojeIso = () => new Date().toISOString().slice(0, 10);
function assina() {
  return { por: estado.email, porNome: estado.nome || estado.email, em: new Date().toISOString() };
}
function selo(mapa, chave) {
  const [rot, cor] = mapa[chave] || [chave || "—", ""];
  return `<span class="selo ${cor}">${esc(rot)}</span>`;
}

/* ---------- orçamentos ---------- */
async function carregaOrc() {
  if (estado.orcCarregado) return;
  estado.orcCarregado = true;
  onSnapshot(collection(db, "orcamentos"), snap => {
    estado.orc = snap.docs.map(d => d.data()).filter(Boolean);
    preencheProfs();
    if (!$("v-orc").hidden) renderOrc();
    if (!$("v-vendas").hidden) renderVendas();
    if (!$("v-painel").hidden) renderPainel();
  }, () => toast("Não consegui ler os orçamentos"));
}

function renderOrcTiles() {
  const o = estado.orc || [];
  const abertos = o.filter(x => etapa(x) === "aberto" || etapa(x) === "andamento");
  const soma = abertos.reduce((s, x) => s + (Number(x.valor) || 0), 0);
  const parados = abertos.filter(x => diasDesde(x.data) > 30);
  const aprov = o.filter(x => etapa(x) === "ganha");
  const decididos = o.filter(x => etapa(x) === "ganha" || etapa(x) === "perdida");
  const taxa = decididos.length ? (100 * aprov.length / decididos.length) : 0;
  $("orcTiles").innerHTML =
    tile("Em aberto", abertos.length || "—", "propostas sem resposta", "destaque") +
    tile("Valor parado", soma ? brl(soma) : "—", "soma do que está em aberto", "", "valor") +
    tile("Parados +30 dias", parados.length || "—", "prioridade de contato", "",
         parados.length ? "crit" : "") +
    tile("Aprovados", aprov.length || "—", aprov.length ? brl(aprov.reduce((s, x) => s + (Number(x.valor) || 0), 0)) : "", "", "ok") +
    tile("Taxa de aprovação", decididos.length ? taxa.toFixed(0) + "%" : "—", "sobre os já decididos", "",
         taxa >= 50 ? "ok" : taxa >= 30 ? "warn" : "");
}

function renderOrc() {
  renderOrcTiles();
  const t = $("tabOrc");
  const todos = estado.orc || [];
  if (!todos.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nenhum orçamento ainda</strong>` +
      `Cadastre o primeiro no formulário acima, ou importe a planilha de orçamentos pela aba Configurações.</div></td></tr></tbody>`;
    $("orcSub").textContent = "";
    return;
  }
  const q = normaliza($("oqBusca").value.trim());
  const qd = soDigitos($("oqBusca").value);
  const fs = $("oqSit").value, fp = $("oqProf").value, fd = +$("oqDias").value || 0;

  let itens = todos.map(x => ({ ...x, _dias: diasDesde(x.data) }));
  if (fs !== "__todos") itens = itens.filter(x => etapa(x) === fs);
  if (fp) itens = itens.filter(x => x.prof === fp);
  if (fd) itens = itens.filter(x => x._dias > fd);
  if (q) itens = itens.filter(x => normaliza(x.nome).includes(q) ||
    normaliza(x.tratamento).includes(q) || (qd && soDigitos(x.cpf).includes(qd)));
  itens.sort((a, b) => b._dias - a._dias || String(a.nome).localeCompare(String(b.nome), "pt-BR"));

  const soma = itens.reduce((s, x) => s + (Number(x.valor) || 0), 0);
  $("orcSub").textContent = `${itens.length.toLocaleString("pt-BR")} de ${todos.length.toLocaleString("pt-BR")} propostas` +
    (soma ? ` · ${brl(soma)}` : "");
  if (!itens.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada com esses filtros</strong>` +
      `Troque a situação ou o tempo de parada.</div></td></tr></tbody>`;
    return;
  }
  t.innerHTML = `<thead><tr><th>Paciente</th><th>Tratamento</th><th>Valor</th><th>Profissional</th>` +
    `<th>Proposta</th><th>Parado</th><th>Situação</th>${estado.admin ? "<th></th>" : ""}</tr></thead><tbody>` +
    itens.map(x => {
      const alerta = etapa(x) === "aberto" && x._dias > 30 ? "crit" : "";
      const an = x.aprovacao === "analise" ? `<span class="selo warn">em análise</span>`
        : x.aprovacao === "aprovado" ? `<span class="selo ok">valor aprovado</span>`
        : x.aprovacao === "reprovado" ? `<span class="selo crit">valor reprovado</span>` : "";
      return `<tr><td><strong>${esc(x.nome)}</strong>${x.telefone ? `<br><span class="sub">${esc(x.telefone)}</span>` : ""}</td>` +
        `<td style="white-space:normal">${esc(x.tratamento) || "—"}${an ? " " + an : ""}</td>` +
        `<td>${x.valor == null ? "—" : brl(x.valor)}` +
        (x.valorTabela ? `<br><span class="sub">tabela ${brl(x.valorTabela)}</span>` : "") + `</td>` +
        `<td>${esc(x.prof) || "—"}</td>` +
        `<td>${dataBr(x.data)}</td>` +
        `<td class="${alerta}">${x._dias} dias</td>` +
        `<td><select class="mini" data-orcsit="${esc(x.id)}">` +
        Object.keys(SIT_ORC).map(k => `<option value="${k}"${etapa(x) === k ? " selected" : ""}>${SIT_ORC[k][0]}</option>`).join("") +
        `</select></td>` +
        (estado.admin ? `<td><button class="btn-icone" data-orcdel="${esc(x.id)}">Remover</button></td>` : "") +
        `</tr>`;
    }).join("") + "</tbody>";
}

async function salvaOrc() {
  const nome = $("ocNome").value.trim();
  if (!nome) { $("ocAviso").textContent = "Falta o nome do paciente."; return; }
  const trat = $("ocTrat").value.trim();
  const valor = valorNum($("ocValor").value);
  const d = desvioDe(trat, valor);
  if (d && !$("ocJust").value.trim()) {
    $("ocLinhaJust").hidden = false;
    $("ocAviso").innerHTML = `O valor está <strong>${d.pct > 0 ? "acima" : "abaixo"}</strong> ` +
      `da tabela, que é ${brl(d.tabela)}. Escreva a justificativa para os donos avaliarem.`;
    $("ocJust").focus();
    return;
  }
  const id = novoId("orc");
  const reg = {
    id, nome, cpf: soDigitos($("ocCpf").value), telefone: $("ocTel").value.trim(),
    prof: $("ocProf").value.trim(), tratamento: trat,
    valor, data: $("ocData").value || hojeIso(),
    situacao: $("ocSit").value, origem: "cadastro manual", ...assina(),
    ...(d ? { valorTabela: d.tabela, desvioPct: d.pct, deTabela: d.de,
      justificativa: $("ocJust").value.trim(), aprovacao: "analise" } : {})
  };
  try {
    await setDoc(doc(db, "orcamentos", id), reg);
    if (d) await registra("Valor fora da tabela lançado", nome,
      trat + " · " + brl(valor) + " contra " + brl(d.tabela) + " da tabela");
    ["ocNome", "ocCpf", "ocTel", "ocTrat", "ocValor", "ocJust"].forEach(x => $(x).value = "");
    $("ocLinhaJust").hidden = true;
    $("ocAviso").textContent = d
      ? "Orçamento de " + nome + " salvo e enviado para análise dos donos."
      : "Orçamento de " + nome + " salvo.";
    toast(d ? "Salvo, em análise" : "Orçamento salvo");
  } catch (e) { $("ocAviso").textContent = "Não consegui gravar. Confira as regras do banco."; }
}

/* ---------- supervisão de valor fora da tabela ----------
   Qualquer diferença entra em análise, para cima ou para baixo. Cobrar menos
   é desconto que sai do caixa, cobrar mais é risco de perder o paciente, e os
   donos querem enxergar os dois. Quem decide são as contas cadastradas em
   Clínica, Tabela de procedimentos. */

function avisaDesvio() {
  const d = desvioDe($("ocTrat").value.trim(), valorNum($("ocValor").value));
  const linha = $("ocLinhaJust");
  if (!linha) return;
  linha.hidden = !d;
  if (d) $("ocAviso").innerHTML = `Tabela: ${brl(d.tabela)} pela ${esc(d.de)}. ` +
    `Este valor está <strong>${d.pct > 0 ? "+" : ""}${d.pct}%</strong>, então vai para análise dos donos.`;
}

function desvioDe(tratamento, valor) {
  if (!tratamento || !valor) return null;
  const p = achaProc(tratamento);
  const ref = p ? Number(p.sugerido) || 0 : 0;
  if (!ref) return null;
  const dif = valor - ref;
  if (Math.abs(dif) < 0.01) return null;
  return { tabela: ref, pct: Math.round((dif / ref) * 1000) / 10,
    de: p._dePlano ? "plano " + p._dePlano : "tabela de procedimentos" };
}

/* A lista de quem decide valor fora da tabela mora em config/aprovadores, um
   documento que so a conta dona escreve. Ficava dentro de config/comissoes, que
   a gestao escreve, e por isso qualquer conta de gestao podia se nomear
   aprovadora. A regra do banco le a mesma lista, entao a tela e o banco
   concordam e a trava que vale esta no banco. */
const aprovadores = () => (estado.aprov?.pessoas) || [];
/* Lista separada: decidir valor fora da tabela nao e o mesmo que definir
   quanto cada dentista recebe. Os aprovadores entram nas duas. */
const comissaoPessoas = () => (estado.aprov?.comissoesPessoas) || [];
const souComissao = () => souAprovador()
  || comissaoPessoas().some(p => normaliza(p.email || "") === normaliza(estado.email || ""));
const souAprovador = () => estado.dono ||
  aprovadores().some(a => normaliza(a.email || "") === normaliza(estado.email || ""));

function aplicaAbaPercentuais() {
  if (!$("s-pct") || !$("t-config")) return;
  $("s-pct").hidden = !souComissao();
  $("t-config").hidden = $("s-equipe").hidden && $("s-fin").hidden
    && $("s-rel").hidden && $("s-aud").hidden && $("s-imp").hidden && $("s-bkp").hidden
    && $("s-pct").hidden && $("s-planos").hidden && $("s-sd").hidden;
}

async function carregaAprov() {
  if (estado.aprovCarregado) return;
  estado.aprovCarregado = true;
  onSnapshot(doc(db, "config", "aprovadores"), d => {
    estado.aprov = d.exists() ? (d.data() || {}) : {};
    aplicaAbaPercentuais();
    if (!$("v-orc").hidden) renderAnalise();
    if (!$("v-tab").hidden) renderAprovadores();
  }, () => { estado.aprov = {}; aplicaAbaPercentuais(); });
}

/* Grava a lista nos dois formatos: pessoas para a tela, e-mails em minusculo
   para a regra do banco, que compara com o e-mail de quem esta gravando. */
async function gravaAprov(pessoas) {
  const limpa = pessoas.filter(p => p && p.email);
  try {
    await setDoc(doc(db, "config", "aprovadores"), {
      pessoas: limpa,
      emails: limpa.map(p => String(p.email).trim().toLowerCase()),
      em: new Date().toISOString(), por: estado.email });
    await registra("Lista de aprovadores de valor alterada", "",
      limpa.map(p => p.nome).join(", ") || "lista esvaziada");
    if ($("apAviso")) $("apAviso").textContent = "Guardado.";
  } catch (e) {
    if ($("apAviso")) $("apAviso").textContent =
      "O banco recusou. Essa lista só a conta dona altera.";
  }
}

function renderAnalise() {
  const l = (estado.orc || []).filter(x => x.aprovacao === "analise")
    .sort((a, b) => String(b.data).localeCompare(String(a.data)));
  const bl = $("blocoAnalise");
  if (!bl) return;
  bl.hidden = !l.length;
  if (!l.length) return;
  const soma = l.reduce((s, x) => s + ((Number(x.valor) || 0) - (Number(x.valorTabela) || 0)), 0);
  $("anaSub").textContent = `${l.length} proposta${l.length > 1 ? "s" : ""} · ` +
    (soma >= 0 ? "+" : "") + brl(soma) + " de diferença sobre a tabela";
  const pode = souAprovador();
  $("tabAnalise").innerHTML = `<thead><tr><th>Data</th><th>Paciente</th><th>Dentista</th>` +
    `<th>Tratamento</th><th class="n">Tabela</th><th class="n">Cobrado</th><th class="n">Diferença</th>` +
    `<th>Justificativa</th><th></th></tr></thead><tbody>` +
    l.map(x => {
      const dif = (Number(x.valor) || 0) - (Number(x.valorTabela) || 0);
      return `<tr><td style="white-space:nowrap">${dataBr(x.data)}</td>` +
        `<td><strong>${esc(x.nome)}</strong></td><td>${esc(x.prof) || "—"}</td>` +
        `<td style="white-space:normal">${esc(x.tratamento)}</td>` +
        `<td class="n">${brl(x.valorTabela)}</td><td class="n"><strong>${brl(x.valor)}</strong></td>` +
        `<td class="n ${dif < 0 ? "crit" : ""}">${dif >= 0 ? "+" : ""}${brl(dif)}` +
        `<br><span class="sub">${x.desvioPct >= 0 ? "+" : ""}${x.desvioPct}%</span></td>` +
        `<td style="white-space:normal"><span class="sub">${esc(x.justificativa) || "sem justificativa"}</span></td>` +
        `<td class="acoes">${pode
          ? `<button class="est-link" data-apsim="${esc(x.id)}">Aprovar</button> ` +
            `<button class="btn-icone" data-apnao="${esc(x.id)}">Reprovar</button>`
          : `<span class="selo warn">em análise</span>`}</td></tr>`;
    }).join("") + `</tbody>`;
}

async function decideValor(id, aprovado) {
  const x = (estado.orc || []).find(a => a.id === id);
  if (!x) return;
  if (!souAprovador()) { toast("Só os donos decidem isso"); return; }
  try {
    await updateDoc(doc(db, "orcamentos", id), {
      aprovacao: aprovado ? "aprovado" : "reprovado",
      decididoPor: estado.email, decididoPorNome: estado.nome || estado.email,
      decididoEm: new Date().toISOString() });
    await registra(aprovado ? "Valor fora da tabela aprovado" : "Valor fora da tabela reprovado",
      x.nome, x.tratamento + " · " + brl(x.valor) + " contra " + brl(x.valorTabela));
    toast(aprovado ? "Aprovado" : "Reprovado");
  } catch (e) {
    toast(String(e.code || "").includes("permission")
      ? "O banco recusou: sua conta não está na lista de aprovadores"
      : "Não consegui registrar: " + e.message);
  }
}

function renderAprovadores() {
  const bl = $("blocoAprov");
  if (!bl) return;
  bl.hidden = !(estado.dono);
  const l = aprovadores();
  $("tabAprov").innerHTML = l.length
    ? `<thead><tr><th>Nome</th><th>E-mail</th><th></th></tr></thead><tbody>` +
      l.map((a, i) => `<tr><td><strong>${esc(a.nome)}</strong></td><td>${esc(a.email)}</td>` +
        `<td class="acoes"><button class="btn-icone" data-apdel="${i}">Remover</button></td></tr>`).join("") +
      `</tbody>`
    : `<tbody><tr><td><div class="vazio"><strong>Ninguém cadastrado</strong>` +
      `Enquanto estiver vazio, só a conta dona vê o botão de aprovar. ` +
      `Acrescente o Leandro e o Rubens com o e-mail que eles usam para entrar.</div></td></tr></tbody>`;
}



/* ---------- vendas: o funil dos orçamentos em colunas ---------- */

let vdArrastando = null;

function orcFiltrados() {
  let itens = (estado.orc || []).map(x => ({ ...x, _dias: diasDesde(x.data), _et: etapa(x) }));
  const q = normaliza($("vdBusca").value.trim()), qd = soDigitos($("vdBusca").value);
  const fp = $("vdProf").value, fd = +$("vdPeriodo").value || 0;
  if (fp) itens = itens.filter(x => x.prof === fp);
  if (fd) itens = itens.filter(x => x._dias <= fd);
  if (q || qd.length >= 3) itens = itens.filter(x => (q && (normaliza(x.nome).includes(q) ||
    normaliza(x.tratamento).includes(q))) || (qd.length >= 3 && soDigitos(x.cpf).includes(qd)));
  return itens;
}

function renderVendas() {
  const itens = orcFiltrados();
  const soma = l => l.reduce((t, x) => t + (Number(x.valor) || 0), 0);
  const porEtapa = k => itens.filter(x => x._et === k);
  const ganhas = porEtapa("ganha"), perdidas = porEtapa("perdida");
  const decididas = ganhas.length + perdidas.length;

  $("vdTiles").innerHTML =
    tile("Em negociação", porEtapa("aberto").length + porEtapa("andamento").length || "—",
      "propostas ainda sem decisão", "destaque") +
    tile("Valor em jogo", brl(soma(porEtapa("aberto")) + soma(porEtapa("andamento"))),
      "soma do que está em negociação", "", "valor") +
    tile("Ganhas", ganhas.length || "—", ganhas.length ? brl(soma(ganhas)) : "", "", "ok") +
    tile("Taxa de fechamento", decididas ? Math.round(100 * ganhas.length / decididas) + "%" : "—",
      "sobre as já decididas", "", decididas && ganhas.length / decididas >= 0.5 ? "ok" : "warn");

  $("vdSub").textContent = `${itens.length.toLocaleString("pt-BR")} propostas · ${brl(soma(itens))}`;

  if (!(estado.orc || []).length) {
    $("vdFunil").innerHTML = `<div class="vazio"><strong>Nenhum orçamento ainda</strong>` +
      `Cadastre o primeiro na aba Orçamentos, ao lado, e ele aparece aqui no funil.</div>`;
    return;
  }

  $("vdFunil").innerHTML = Object.keys(SIT_ORC).map(k => {
    const col = porEtapa(k).sort((a, b) => b._dias - a._dias);
    return `<div class="kb-col" data-col="${k}">` +
      `<div class="kb-topo" style="border-top-color:${COR_VENDA[k]}">` +
      `<strong>${SIT_ORC[k][0]}</strong>` +
      `<span class="kb-conta">${col.length}</span>` +
      `<span class="kb-soma">${col.length ? brl(soma(col)) : "—"}</span></div>` +
      `<div class="kb-lista" data-alvo="${k}">` +
      (col.length ? col.map(x => cartaoVenda(x, k)).join("")
        : `<p class="kb-vazia">Nada aqui</p>`) +
      `</div></div>`;
  }).join("");
}

function cartaoVenda(x, k) {
  const parado = k === "aberto" || k === "andamento";
  return `<article class="kb-card" draggable="true" data-vd="${esc(x.id)}"` +
    (x.rotulo ? ` style="border-left-color:${esc(x.rotulo)}"` : "") + `>` +
    `<h4>${esc(x.nome)}</h4>` +
    `<p class="kb-trat">${esc(x.tratamento) || "sem tratamento descrito"}</p>` +
    `<p class="kb-val">${x.valor == null ? "—" : brl(x.valor)}</p>` +
    (x.aprovacao === "analise" ? `<p class="kb-an">em análise dos donos</p>` : "") +
    `<p class="kb-pe">${esc(x.prof) || "sem profissional"} · ` +
    `<span class="${parado && x._dias > 30 ? "crit" : ""}">${x._dias} dias</span>` +
    ((x.comentarios || []).length ? ` · ${x.comentarios.length} nota${x.comentarios.length > 1 ? "s" : ""}` : "") +
    `</p></article>`;
}

/* ---------- cartão aberto ---------- */
function abreCartaoVenda(id) {
  const x = (estado.orc || []).find(a => a.id === id);
  const pop = $("vdPop");
  if (!x) { pop.hidden = true; return; }
  const et = etapa(x);
  const zap = soDigitos(x.telefone);
  const notas = (x.comentarios || []).slice().reverse();
  const modelo = `Oi, ${String(x.nome || "").split(" ")[0]}! Aqui é da Altamed Odontologia. ` +
    `Passando para saber se ficou alguma dúvida sobre o orçamento` +
    (x.tratamento ? ` de ${x.tratamento}` : "") + `. Posso ajudar?`;

  pop.hidden = false;
  pop.innerHTML =
    `<div class="ag-pop-topo" style="background:${COR_VENDA[et]}">` +
    `<div><h3>${esc(x.nome)}</h3>` +
    `<p>${esc(x.tratamento) || "sem tratamento descrito"}</p>` +
    `<p>${x.valor == null ? "sem valor" : brl(x.valor)} · proposta de ${dataBr(x.data)}</p></div>` +
    `<button class="ag-x" id="vdFechar" aria-label="Fechar">✕</button></div>` +
    `<div class="ag-pop-corpo">` +
    `<div class="linha-form">` +
    `<div class="campo"><label for="vdEtapa">Etapa</label><select id="vdEtapa">` +
    Object.keys(SIT_ORC).map(k => `<option value="${k}"${et === k ? " selected" : ""}>${SIT_ORC[k][0]}</option>`).join("") +
    `</select></div>` +
    `<div class="campo"><label for="vdValor">Valor</label>` +
    `<input id="vdValor" inputmode="decimal" value="${x.valor == null ? "" : String(x.valor).replace(".", ",")}"></div>` +
    `</div>` +
    `<div class="campo"><label>Rótulo</label><div class="odo-paleta">` +
    ROTULOS_VD.map(c => `<button class="odo-tinta${x.rotulo === c ? " on" : ""}" data-vdrot="${c}" ` +
      `style="background:${c}" aria-label="Rótulo"></button>`).join("") +
    `<button class="odo-tinta${x.rotulo ? "" : " on"}" data-vdrot="" style="background:#FFFFFF" aria-label="Sem rótulo"></button>` +
    `</div></div>` +
    (zap ? `<a class="btn-zap" href="https://wa.me/55${zap.replace(/^55/, "")}?text=${encodeURIComponent(modelo)}" ` +
      `target="_blank" rel="noopener">Chamar no WhatsApp</a>`
      : `<p class="sub">Sem telefone nesta proposta.</p>`) +
    `<div class="campo"><label for="vdNota">Anotar o que foi conversado</label>` +
    `<textarea id="vdNota" rows="2" placeholder="paciente pediu para retomar em janeiro..."></textarea></div>` +
    `<div class="linha-form"><button class="btn" id="vdAddNota">Guardar anotação</button>` +
    `<a class="btn-icone" href="#p-${encodeURIComponent(soDigitos(x.cpf) || normaliza(x.nome))}" ` +
    `data-abrepessoa="${esc(soDigitos(x.cpf) || normaliza(x.nome))}">Abrir ficha</a></div>` +
    (notas.length ? `<ul class="vd-notas">` + notas.map(c =>
      `<li><p>${esc(c.texto)}</p><span class="sub">${esc(c.porNome) || esc(c.por)} · ${quandoFoi(c.em)}</span></li>`).join("") + `</ul>` : "") +
    `</div>`;

  const grava = async campos => {
    try { await updateDoc(doc(db, "orcamentos", id), campos); }
    catch (e) { toast("Não consegui gravar"); }
  };
  $("vdFechar").onclick = () => { pop.hidden = true; };
  $("vdEtapa").onchange = async () => {
    await grava({ situacao: $("vdEtapa").value, ...assina() });
    await registra("Etapa do orçamento alterada", x.nome, SIT_ORC[$("vdEtapa").value][0]);
    abreCartaoVenda(id);
  };
  $("vdValor").onchange = () => grava({ valor: valorNum($("vdValor").value), ...assina() });
  pop.querySelectorAll("[data-vdrot]").forEach(b => b.onclick = async () => {
    await grava({ rotulo: b.getAttribute("data-vdrot"), ...assina() });
    abreCartaoVenda(id);
  });
  $("vdAddNota").onclick = async () => {
    const txt = $("vdNota").value.trim();
    if (!txt) return;
    const lista = [...(x.comentarios || []), { texto: txt.slice(0, 500), em: new Date().toISOString(),
      por: estado.email, porNome: estado.nome || estado.email }].slice(-60);
    await grava({ comentarios: lista, ...assina() });
    toast("Anotação guardada");
    abreCartaoVenda(id);
  };
}

function ligaVendas() {
  ["vdBusca", "vdProf", "vdPeriodo"].forEach(id => {
    const e = $(id); if (e) e.oninput = e.onchange = renderVendas;
  });
  const f = $("vdFunil");
  if (!f) return;
  f.addEventListener("click", e => {
    const c = e.target.closest("[data-vd]");
    if (c) abreCartaoVenda(c.getAttribute("data-vd"));
  });
  /* arrastar o cartão de uma coluna para a outra */
  f.addEventListener("dragstart", e => {
    const c = e.target.closest("[data-vd]");
    if (!c) return;
    vdArrastando = c.getAttribute("data-vd");
    c.classList.add("arrastando");
  });
  f.addEventListener("dragend", e => {
    const c = e.target.closest("[data-vd]");
    if (c) c.classList.remove("arrastando");
    f.querySelectorAll(".kb-lista.sobre").forEach(l => l.classList.remove("sobre"));
    vdArrastando = null;
  });
  f.addEventListener("dragover", e => {
    const l = e.target.closest("[data-alvo]");
    if (!l || !vdArrastando) return;
    e.preventDefault();
    f.querySelectorAll(".kb-lista.sobre").forEach(o => o.classList.remove("sobre"));
    l.classList.add("sobre");
  });
  f.addEventListener("drop", async e => {
    const l = e.target.closest("[data-alvo]");
    if (!l || !vdArrastando) return;
    e.preventDefault();
    const id = vdArrastando, nova = l.getAttribute("data-alvo");
    vdArrastando = null;
    f.querySelectorAll(".kb-lista.sobre").forEach(o => o.classList.remove("sobre"));
    const x = (estado.orc || []).find(a => a.id === id);
    if (!x || etapa(x) === nova) return;
    try {
      await updateDoc(doc(db, "orcamentos", id), { situacao: nova, ...assina() });
      await registra("Etapa do orçamento alterada", x.nome, SIT_ORC[nova][0]);
      toast(x.nome + " → " + SIT_ORC[nova][0]);
    } catch (err) { toast("Não consegui mover"); }
  });
}

/* ---------- próteses ---------- */
async function carregaProt() {
  if (estado.protCarregado) return;
  estado.protCarregado = true;
  onSnapshot(collection(db, "proteses"), snap => {
    estado.prot = snap.docs.map(d => d.data()).filter(Boolean);
    preencheLabs();
    if (!$("v-prot").hidden) renderProt();
    if (!$("v-painel").hidden) renderPainel();
  }, () => toast("Não consegui ler o controle de prótese"));
}

const atrasada = x => PROT_ABERTAS.has(x.situacao || "laboratorio") && x.prazo && x.prazo < hojeIso();

function renderProtTiles() {
  const p = estado.prot || [];
  const andamento = p.filter(x => PROT_ABERTAS.has(x.situacao || "laboratorio"));
  const atraso = andamento.filter(atrasada);
  const prontas = p.filter(x => x.situacao === "pronta");
  const mes = hojeIso().slice(0, 7);
  const instaladas = p.filter(x => x.situacao === "instalada" && String(x.em || "").slice(0, 7) === mes);
  $("protTiles").innerHTML =
    tile("Em andamento", andamento.length || "—", "peças fora da clínica ou aguardando", "destaque") +
    tile("Atrasadas", atraso.length || "—", "prazo venceu e não voltou", "", atraso.length ? "crit" : "ok") +
    tile("Prontas", prontas.length || "—", "aguardando o paciente", "", prontas.length ? "warn" : "") +
    tile("Instaladas no mês", instaladas.length || "—", "concluídas");
}

function renderProt() {
  renderProtTiles();
  const t = $("tabProt");
  const todos = estado.prot || [];
  if (!todos.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nenhuma peça registrada</strong>` +
      `Cadastre a primeira no formulário acima, no momento em que ela for para o laboratório.</div></td></tr></tbody>`;
    $("protSub").textContent = "";
    return;
  }
  const q = normaliza($("ptBusca").value.trim());
  const fs = $("ptFiltroSit").value, fl = $("pqLab").value;
  let itens = todos.slice();
  if (fs === "__abertas") itens = itens.filter(x => PROT_ABERTAS.has(x.situacao || "laboratorio"));
  else if (fs !== "__todos") itens = itens.filter(x => (x.situacao || "laboratorio") === fs);
  if (fl) itens = itens.filter(x => x.lab === fl);
  if (q) itens = itens.filter(x => normaliza(x.nome).includes(q) ||
    normaliza(x.peca).includes(q) || normaliza(x.lab).includes(q));
  itens.sort((a, b) => (atrasada(b) ? 1 : 0) - (atrasada(a) ? 1 : 0) ||
    String(a.prazo || "9999").localeCompare(String(b.prazo || "9999")));

  $("protSub").textContent = `${itens.length.toLocaleString("pt-BR")} de ${todos.length.toLocaleString("pt-BR")} peças`;
  if (!itens.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada com esses filtros</strong>Troque a situação ou o laboratório.</div></td></tr></tbody>`;
    return;
  }
  t.innerHTML = `<thead><tr><th>Paciente</th><th>Peça</th><th>Dente</th><th>Dentista</th>` +
    `<th>Laboratório</th><th>Enviada</th><th>Prazo</th><th>Situação</th>${estado.admin ? "<th></th>" : ""}</tr></thead><tbody>` +
    itens.map(x => {
      const atr = atrasada(x);
      const dias = atr ? diasDesde(x.prazo) : 0;
      return `<tr><td><strong>${esc(x.nome)}</strong></td>` +
        `<td>${esc(x.peca) || "—"}</td><td>${esc(x.dente) || "—"}</td><td>${esc(x.prof) || "—"}</td>` +
        `<td>${esc(x.lab) || "—"}</td><td>${dataBr(x.envio)}</td>` +
        `<td class="${atr ? "crit" : ""}">${dataBr(x.prazo)}${atr ? `<br><span class="sub">${dias} dias de atraso</span>` : ""}</td>` +
        `<td><select class="mini" data-protsit="${esc(x.id)}">` +
        Object.keys(SIT_PROT).map(k => `<option value="${k}"${(x.situacao || "laboratorio") === k ? " selected" : ""}>${SIT_PROT[k][0]}</option>`).join("") +
        `</select></td>` +
        (estado.admin ? `<td><button class="btn-icone" data-protdel="${esc(x.id)}">Remover</button></td>` : "") +
        `</tr>`;
    }).join("") + "</tbody>";
}

async function salvaProt() {
  const nome = $("ptNome").value.trim();
  if (!nome) { $("ptAviso").textContent = "Falta o nome do paciente."; return; }
  const id = novoId("prot");
  const reg = {
    id, nome, prof: $("ptProf").value.trim(), peca: $("ptPeca").value.trim(),
    dente: $("ptDente").value.trim(), lab: $("ptLab").value.trim(),
    envio: $("ptEnvio").value || hojeIso(), prazo: $("ptPrazo").value || "",
    situacao: $("ptSit").value, ...assina()
  };
  try {
    await setDoc(doc(db, "proteses", id), reg);
    ["ptNome", "ptPeca", "ptDente"].forEach(x => $(x).value = "");
    $("ptAviso").textContent = "Peça de " + nome + " registrada.";
    toast("Peça registrada");
  } catch (e) { $("ptAviso").textContent = "Não consegui gravar. Confira as regras do banco."; }
}

/* ---------- estoque ---------- */
async function carregaEst() {
  if (estado.estCarregado) return;
  estado.estCarregado = true;
  onSnapshot(collection(db, "estoque"), snap => {
    estado.est = snap.docs.map(d => d.data()).filter(Boolean);
    if (!$("v-estoque").hidden) renderEst();
    if (!$("v-painel").hidden) renderPainel();
  }, () => toast("Não consegui ler o estoque"));
}

const noMinimo = x => Number(x.qtd || 0) <= Number(x.min || 0);

/* ===================== estoque =====================
   Mesma lógica da tela que a clínica já usa: lista do que tem, aviso em cima
   quando algum produto está no nível crítico, e um histórico de retiradas que
   registra quem tirou, quem autorizou e quando. A retirada não apaga nada,
   ela desconta do saldo e deixa a linha no histórico. */

async function carregaRetiradas() {
  if (estado.ret2Carregado) return;
  estado.ret2Carregado = true;
  onSnapshot(collection(db, "retiradas"), snap => {
    estado.ret2 = snap.docs.map(d => d.data()).filter(Boolean);
    if (!$("v-estoque").hidden) renderEst();
  }, () => { estado.ret2 = []; });
}

const faltando = x => Math.max(0, (Number(x.min) || 0) - (Number(x.qtd) || 0));

function renderEst() {
  const p = estado.est || [];
  const criticos = p.filter(noMinimo);

  const al = $("esAlerta");
  if (criticos.length) {
    al.hidden = false;
    const falta = criticos.reduce((s2, x) => s2 + faltando(x), 0);
    $("esAlertaTxt").innerHTML = `Há <strong>${criticos.length} produto${criticos.length > 1 ? "s" : ""} ` +
      `com nível crítico</strong> no estoque. Confira na lista a <strong>quantidade faltante</strong> ` +
      `para a reposição` + (falta ? `, são ${falta} unidades no total` : "") + `.`;
  } else al.hidden = true;

  $("esAbaEst").setAttribute("aria-selected", String(estado.esAba === "est"));
  $("esAbaHist").setAttribute("aria-selected", String(estado.esAba === "hist"));
  $("esBlocoLista").hidden = estado.esAba !== "est";
  $("esBlocoHist").hidden = estado.esAba !== "hist";

  let dl = $("listaProdutos");
  if (dl) dl.innerHTML = p.map(x => `<option value="${esc(x.nome)}">`).join("");

  if (estado.esAba === "hist") { renderHist(); return; }

  const t = $("tabEst");
  if (!p.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Estoque vazio</strong>` +
      `Clique em Nova entrada para cadastrar um produto, ou suba o relatório do Simples Dental ` +
      `em Configurações, Importar dados.</div></td></tr></tbody>`;
    return;
  }
  const q = normaliza($("eqBusca").value.trim());
  let itens = p.slice();
  if (estado.esSoCriticos) itens = itens.filter(noMinimo);
  if (q) itens = itens.filter(x => normaliza(x.nome).includes(q));
  itens.sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));

  t.innerHTML = `<thead><tr><th>Produto</th><th class="n">Em estoque</th>` +
    `<th class="n">Mínimo</th><th class="n">Falta</th><th></th>${estado.admin ? "<th></th>" : ""}</tr></thead><tbody>` +
    itens.map(x => {
      const zero = (Number(x.qtd) || 0) <= 0;
      const f = faltando(x);
      return `<tr${noMinimo(x) ? ' class="critico"' : ""}><td><strong>${esc(x.nome)}</strong>` +
        (x.unidade ? ` <span class="sub">${esc(x.unidade)}</span>` : "") + `</td>` +
        `<td class="n ${zero ? "crit" : ""}">${Number(x.qtd || 0).toLocaleString("pt-BR")}</td>` +
        `<td class="n">${Number(x.min || 0).toLocaleString("pt-BR")}</td>` +
        `<td class="n ${f ? "crit" : ""}">${f || "—"}</td>` +
        `<td class="acoes">${zero
          ? `<span class="est-link off">Fazer retirada</span>`
          : `<button class="est-link" data-esret="${esc(x.id)}">Fazer retirada</button>`}</td>` +
        (estado.admin ? `<td class="acoes"><button class="btn-icone" data-estdel="${esc(x.id)}">Remover</button></td>` : "") +
        `</tr>`;
    }).join("") + "</tbody>";
}

function renderHist() {
  const t = $("tabHist");
  let l = (estado.ret2 || []).slice().sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
  const q = normaliza($("ehBusca")?.value.trim() || "");
  if (q) l = l.filter(x => normaliza(x.produto).includes(q) || normaliza(x.porNome || "").includes(q));
  if (!l.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nenhuma retirada registrada</strong>` +
      `Toda vez que alguém usar Fazer retirada na aba Em estoque, a linha aparece aqui com ` +
      `quem tirou, quem autorizou e a data.</div></td></tr></tbody>`;
    return;
  }
  t.innerHTML = `<thead><tr><th>Produto</th><th class="n">Quantidade retirada</th>` +
    `<th>Retirado por</th><th>Autorizado por</th><th>Data</th></tr></thead><tbody>` +
    l.slice(0, 400).map(x => `<tr><td><strong>${esc(x.produto)}</strong></td>` +
      `<td class="n">${Number(x.qtd || 0).toLocaleString("pt-BR")}</td>` +
      `<td>${esc(x.porNome) || esc(x.por)}</td><td>${esc(x.autorizadoPor) || "—"}</td>` +
      `<td style="white-space:nowrap">${dataBr(x.data)}</td></tr>`).join("") +
    (l.length > 400 ? `<tr><td colspan="5"><span class="sub">Mostrando as 400 mais recentes de ${l.length}.</span></td></tr>` : "") +
    `</tbody>`;
}

function abreRetirada(id) {
  const x = (estado.est || []).find(a => a.id === id);
  const pop = $("esPop");
  if (!x) { pop.hidden = true; return; }
  pop.hidden = false;
  pop.innerHTML =
    `<div class="ag-pop-topo" style="background:#2E86C8"><div><h3>${esc(x.nome)}</h3>` +
    `<p>Em estoque: ${Number(x.qtd || 0)}${x.unidade ? " " + esc(x.unidade) : ""}</p></div>` +
    `<button class="ag-x" id="erFechar" aria-label="Fechar">✕</button></div>` +
    `<div class="ag-pop-corpo">` +
    `<div class="campo"><label for="erQtd">Quantidade retirada</label>` +
    `<input id="erQtd" inputmode="numeric" value="1"></div>` +
    `<div class="campo"><label for="erAut">Autorizado por</label>` +
    `<input id="erAut" list="listaEquipe" placeholder="quem autorizou" autocomplete="off"></div>` +
    `<p class="sub">Vai ficar registrado que foi ${esc(estado.nome || estado.email)} quem retirou, ` +
    `com a data de hoje. Retirada não se apaga.</p>` +
    `<button class="btn" id="erOk">Confirmar retirada</button></div>`;
  $("erFechar").onclick = () => { pop.hidden = true; };
  $("erOk").onclick = async () => {
    const n = Math.max(1, Math.round(Number(String($("erQtd").value).replace(/\D/g, "")) || 0));
    if (n > (Number(x.qtd) || 0)) { toast("Não tem essa quantidade em estoque"); return; }
    const rid = novoId("rt");
    try {
      const lote = writeBatch(db);
      lote.set(doc(db, "retiradas", rid), { id: rid, produtoId: x.id, produto: x.nome,
        qtd: n, data: hojeIso(), por: estado.email, porNome: estado.nome || estado.email,
        autorizadoPor: $("erAut").value.trim(), em: new Date().toISOString() });
      lote.update(doc(db, "estoque", x.id), { qtd: (Number(x.qtd) || 0) - n, ...assina() });
      await lote.commit();
      await registra("Retirada de estoque", x.nome, n + " unidade" + (n > 1 ? "s" : ""));
      pop.hidden = true;
      toast("Retirada registrada");
    } catch (e) { toast("Não consegui registrar: " + e.message); }
  };
}

async function salvaEst() {
  const nome = $("esNome").value.trim();
  if (!nome) { $("esAviso").textContent = "Escreva o nome do produto."; return; }
  const entrou = Math.round(Number(String($("esQtd").value).replace(/\D/g, "")) || 0);
  const min = Math.round(Number(String($("esMin").value).replace(/\D/g, "")) || 0);
  const antigo = (estado.est || []).find(x => normaliza(x.nome) === normaliza(nome));
  const id = antigo ? antigo.id : novoId("es");
  try {
    await setDoc(doc(db, "estoque", id), { id, nome,
      unidade: $("esUni").value.trim() || (antigo?.unidade || ""),
      qtd: (antigo ? Number(antigo.qtd) || 0 : 0) + entrou,
      min: min || (antigo ? Number(antigo.min) || 0 : 1), ...assina() });
    await registra(antigo ? "Entrada no estoque" : "Produto cadastrado no estoque", nome,
      entrou ? "+" + entrou : "");
    ["esNome","esUni","esQtd","esMin"].forEach(i => { if ($(i)) $(i).value = ""; });
    $("esAviso").textContent = antigo ? "Entrada registrada em " + nome + "." : "Produto cadastrado.";
  } catch (e) { $("esAviso").textContent = "Não consegui guardar: " + e.message; }
}

function exportaEstoque() {
  const l = (estado.est || []).slice().sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  if (!l.length) { toast("Nada para exportar"); return; }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(l.map(x => ({
    "Produto": x.nome, "Nível crítico": noMinimo(x) ? "Sim" : "Não",
    "Em estoque": Number(x.qtd) || 0, "Quantidade mínima": Number(x.min) || 0,
    "Falta": faltando(x), "Unidade": x.unidade || "",
  }))), "Estoque");
  const ret = (estado.ret2 || []).slice().sort((a, b) => String(b.data).localeCompare(String(a.data)));
  if (ret.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ret.map(x => ({
    "Produto": x.produto, "Quantidade retirada": x.qtd,
    "Retirado por": x.porNome || x.por, "Autorizado por": x.autorizadoPor || "",
    "Data": dataBr(x.data),
  }))), "Histórico de retiradas");
  XLSX.writeFile(wb, `estoque-altamed-${hojeIso()}.xlsx`);
  toast("Planilha baixada");
}

function ligaEstoque() {
  $("v-estoque").addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const r = b.getAttribute("data-esret");
    if (r) { abreRetirada(r); return; }
    const d = b.getAttribute("data-estdel");
    if (d) {
      if (!estado.admin) { toast("Só quem tem senha de gestão remove"); return; }
      await deleteDoc(doc(db, "estoque", d));
      await registra("Produto do estoque removido", d, "");
      toast("Produto removido");
    }
  });
  if ($("esNova")) $("esNova").onclick = () => {
    const b = $("esBlocoNovo"); b.hidden = !b.hidden;
    if (!b.hidden) $("esNome").focus();
  };
  if ($("esSalvar")) $("esSalvar").onclick = salvaEst;
  if ($("esExportar")) $("esExportar").onclick = exportaEstoque;
  if ($("esVer")) $("esVer").onclick = () => {
    estado.esSoCriticos = !estado.esSoCriticos;
    $("esVer").textContent = estado.esSoCriticos ? "Ver todos" : "Visualizar";
    estado.esAba = "est"; renderEst();
  };
  if ($("esAbaEst")) $("esAbaEst").onclick = () => { estado.esAba = "est"; renderEst(); };
  if ($("esAbaHist")) $("esAbaHist").onclick = () => { estado.esAba = "hist"; carregaRetiradas(); renderEst(); };
  ["eqBusca", "ehBusca"].forEach(id => { const e = $(id); if (e) e.oninput = renderEst; });
}

function ligaClinica() {
  $("ocSalvar").onclick = salvaOrc;
  $("ptSalvar").onclick = salvaProt;
  ["oqBusca", "oqSit", "oqProf", "oqDias"].forEach(id => {
    const e = $(id); if (e) e.oninput = e.onchange = renderOrc;
  });
  ["ptBusca", "ptFiltroSit", "pqLab"].forEach(id => {
    const e = $(id); if (e) e.oninput = e.onchange = renderProt;
  });

  $("v-clinica").addEventListener("change", async ev => {
    const o = ev.target.getAttribute("data-orcsit");
    if (o) { await updateDoc(doc(db, "orcamentos", o), { situacao: ev.target.value, ...assina() }); return; }
    const p = ev.target.getAttribute("data-protsit");
    if (p) { await updateDoc(doc(db, "proteses", p), { situacao: ev.target.value, ...assina() }); }
  });

  $("v-clinica").addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const alvo = [["data-orcdel", "orcamentos", "Orçamento"],
                  ["data-protdel", "proteses", "Peça de prótese"]]
      .map(([at, col, rot]) => [b.getAttribute(at), col, rot]).find(([id]) => id);
    if (!alvo) return;
    const [id, col, rot] = alvo;
    if (!estado.admin) { toast("Só quem tem senha de gestão remove"); return; }
    await deleteDoc(doc(db, col, id));
    await registra(rot + " removido", id, "");
    toast(rot + " removido");
  });
}

/* ===================== Tarefas, agenda espelho e listas de retorno ===================== */

/* ---------- tarefas ---------- */
const PRIO_TAR = { alta: ["Alta", "crit"], normal: ["Normal", ""], baixa: ["Baixa", ""] };

async function carregaTarefas() {
  if (estado.tarCarregado) return;
  estado.tarCarregado = true;
  onSnapshot(collection(db, "tarefas"), snap => {
    estado.tar = snap.docs.map(d => d.data()).filter(Boolean);
    preencheQuemTarefa();
    if (!$("v-agd-tar").hidden) renderTarefas();
    if (!$("v-painel").hidden) renderDiaDeHoje();
  }, () => toast("Não consegui ler as tarefas"));
}

function preencheQuemTarefa() {
  const nomes = [...new Set((estado.tar || []).map(x => x.quem).filter(Boolean))]
    .sort((a, b) => String(a).localeCompare(String(b), "pt-BR"));
  const sel = $("tqQuem");
  if (!sel) return;
  const atual = sel.value;
  sel.innerHTML = `<option value="">Todos</option><option value="__minhas">Só as minhas</option>` +
    nomes.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
  sel.value = atual;
}

/* ===== LEMBRETES DE CONTATO =====
   É um lembrete para a secretaria LIGAR, não uma consulta. Mora em `tarefas`,
   que já tem dono, prazo e situação, e por isso não ocupa cadeira na grade, não
   dispara WhatsApp e não entra nas listas de retorno, que são calculadas por
   outra conta. O vínculo com o paciente é o `pid`, nunca o nome. */
const ehLembrete = x => x && x.tipo === "lembrete-contato";
const lembretesDe = p => {
  const pid = pidClinico(p);
  if (!pid) return [];
  return (estado.tar || []).filter(x => ehLembrete(x) && x.pid === pid)
    .sort((a, b) => String(a.prazo || "9999").localeCompare(String(b.prazo || "9999")));
};
const PRAZOS_LEMBRETE = [["4m", "4 meses", 4], ["6m", "6 meses", 6], ["12m", "1 ano", 12]];
const dataEmMeses = m => {
  const d = new Date();
  d.setMonth(d.getMonth() + m);
  return d.toISOString().slice(0, 10);
};

function blocoLembrete(p) {
  if (!chaveClinica(p)) return "";
  const meus = lembretesDe(p);
  const hj = hojeIso();
  return `<h4 style="margin:18px 0 8px">Lembrar de contatar</h4>` +
    (meus.length
      ? `<ul class="evol" style="margin:0 0 10px">` + meus.map(x => {
          const venceu = x.situacao !== "feita" && x.prazo && x.prazo < hj;
          return `<li><div class="evol-topo"><strong>${esc(dataBr(x.prazo))}</strong>` +
            `<span class="sub">${esc(x.quem) || "sem responsável"}</span>` +
            (x.situacao === "feita"
              ? `<span class="pill ok">contato feito</span>`
              : venceu ? `<span class="pill crit">vencido</span>` : `<span class="pill neutro">agendado</span>`) +
            `</div>` + (x.motivo ? `<p>${esc(x.motivo)}</p>` : "") +
            (x.situacao === "feita" ? "" :
              `<div class="linha-form" style="margin-top:4px">` +
              `<button class="btn-icone" data-lembok="${esc(x.id)}">Marcar como contatado</button>` +
              `<button class="btn-icone" data-lembadia="${esc(x.id)}">Adiar 30 dias</button></div>`) +
            `</li>`;
        }).join("") + `</ul>`
      : "") +
    `<div class="bloco-form">` +
    `<div class="linha-form" style="align-items:end">` +
    `<div class="campo"><label>Quando contatar</label>` +
    `<div class="ag-cores" role="group" aria-label="Quando contatar">` +
    PRAZOS_LEMBRETE.map(([k, rot]) =>
      `<button type="button" class="btn-icone" data-lembprazo="${k}">${rot}</button>`).join("") +
    `</div></div>` +
    `<div class="campo"><label for="lembData">Data escolhida</label>` +
    `<input type="date" id="lembData" value=""></div>` +
    `<div class="campo largo"><label for="lembQuem">Responsável</label>` +
    `<input id="lembQuem" list="listaEquipe" value="${esc(estado.nome || "")}"></div>` +
    /* min() em vez de min-width fixo: dentro da coluna estreita da ficha, um
       campo de 240px fixos empurrava a linha para fora da tela no tablet */
    `<div class="campo" style="min-width:min(240px,100%)"><label for="lembMotivo">Motivo, opcional</label>` +
    `<input id="lembMotivo" placeholder="retorno de canal, avaliar prótese..."></div>` +
    `<div class="campo campo-botao"><button class="btn" id="lembSalvar">Criar lembrete</button></div>` +
    `</div>` +
    `<p class="sub" id="lembAviso">Escolha um atalho ou uma data. A data aparece no campo antes de salvar. ` +
    `O lembrete <strong>não marca consulta</strong>: não ocupa cadeira na agenda e não manda mensagem sozinho.</p>` +
    `</div>`;
}

async function criaLembrete(p, botao) {
  const pid = pidClinico(p);
  const av = $("lembAviso");
  if (!pid) { if (av) av.textContent = "Sem cadastro único, não dá para vincular o lembrete ao paciente."; return; }
  const data = $("lembData")?.value || "";
  if (!data) { if (av) av.textContent = "Escolha quando contatar: um dos atalhos ou uma data."; return; }
  if (data < hojeIso()) { if (av) av.textContent = "Essa data já passou. Escolha uma data de hoje em diante."; return; }
  const trava = travaDe("lembrete", pid);
  if (SALVANDO.has(trava)) return;
  SALVANDO.add(trava);
  /* lido da tela AGORA, antes de qualquer espera */
  const motivo = ($("lembMotivo")?.value || "").trim().slice(0, 300);
  const quem = ($("lembQuem")?.value || "").trim();
  if (botao) botao.disabled = true;
  const id = novoId("lemb");
  try {
    await setDoc(doc(db, "tarefas", id), {
      id, tipo: "lembrete-contato", pid, paciente: p.nome,
      /* telefone do cadastro desta pessoa. Vazio fica vazio: a secretaria vê
         "Sem telefone cadastrado" em vez do número de um homônimo. */
      telefone: telefoneDe(p).numero,
      titulo: "Contatar " + p.nome,
      motivo, quem,
      prazo: data, prio: "normal", situacao: "aberta", ...assina(),
    });
    await registra("Lembrete de contato criado", p.nome, dataBr(data));
    /* o aviso e a limpeza são da ficha que gravou. Se a pessoa já trocou de
       paciente, não se mexe no formulário do outro */
    const mesma = pidClinico(fiAtual) === pid;
    if (mesma && $("lembAviso")) $("lembAviso").textContent = "Lembrete criado para " + dataBr(data) + ".";
    if (mesma && $("lembMotivo") && $("lembMotivo").value.trim() === motivo) $("lembMotivo").value = "";
    toast(mesma ? "Lembrete criado" : "Lembrete criado para " + p.nome);
  } catch (e) {
    const msg = "Não consegui criar o lembrete: " + e.message;
    if (pidClinico(fiAtual) === pid && $("lembAviso")) $("lembAviso").textContent = msg;
    else toast(msg);
  } finally { SALVANDO.delete(trava); if (botao) botao.disabled = false; }
}

async function mexeLembrete(id, acao) {
  const x = (estado.tar || []).find(t => t.id === id);
  if (!x) return;
  try {
    if (acao === "feito") {
      await updateDoc(doc(db, "tarefas", id), { situacao: "feita", ...assina() });
      toast("Contato marcado como feito");
    } else {
      const base = x.prazo && x.prazo > hojeIso() ? new Date(x.prazo + "T12:00:00") : new Date();
      base.setDate(base.getDate() + 30);
      await updateDoc(doc(db, "tarefas", id),
        { prazo: base.toISOString().slice(0, 10), ...assina() });
      toast("Lembrete adiado 30 dias");
    }
  } catch (e) { toast("Não consegui: " + e.message); }
}

/* a visão da secretaria: para hoje e vencidos */
function renderLembretes() {
  const cx = $("corpoLembretes");
  if (!cx) return;
  const hj = hojeIso();
  const todos = (estado.tar || []).filter(ehLembrete);
  const abertos = todos.filter(x => x.situacao !== "feita");
  const vencidos = abertos.filter(x => x.prazo && x.prazo < hj)
    .sort((a, b) => String(a.prazo).localeCompare(String(b.prazo)));
  const hoje = abertos.filter(x => x.prazo === hj);
  const depois = abertos.filter(x => x.prazo && x.prazo > hj)
    .sort((a, b) => String(a.prazo).localeCompare(String(b.prazo)));

  const lista = (titulo, itens, cor) => !itens.length ? "" :
    `<h4 style="margin:10px 0 6px">${esc(titulo)} <span class="pill ${cor}">${itens.length}</span></h4>` +
    `<div class="rolagem"><table><tbody>` + itens.map(x =>
      `<tr><td style="white-space:nowrap;width:1%"><span class="pill ${cor}">${esc(dataBr(x.prazo))}</span></td>` +
      `<td style="white-space:normal"><strong>${esc(x.paciente || x.titulo)}</strong>` +
      ` · <span class="sub">${esc(x.telefone || "Sem telefone cadastrado")}</span>` +
      (x.motivo ? `<div class="pe" style="font-size:11.5px">${esc(x.motivo)}</div>` : "") +
      `<div class="pe" style="font-size:11.5px;color:var(--muted)">${esc(x.quem) || "sem responsável"}</div></td>` +
      `<td style="white-space:nowrap"><button class="btn-icone" data-lembok="${esc(x.id)}">Contatado</button> ` +
      `<button class="btn-icone" data-lembadia="${esc(x.id)}">Adiar 30 dias</button></td></tr>`).join("") +
      `</tbody></table></div>`;

  if (!abertos.length) {
    cx.innerHTML = `<div class="vazio"><strong>Nenhum lembrete em aberto</strong>` +
      `Os lembretes são criados na ficha do paciente, em "Lembrar de contatar". ` +
      `Eles não ocupam a grade de atendimentos.</div>`;
    return;
  }
  /* os de frente também entram na lista, com os mesmos botões: adiar um
     vencido jogava o lembrete para o futuro e tirava dele o botão de marcar
     como contatado, deixando a secretaria sem como concluir. Medido. */
  cx.innerHTML = lista("Vencidos", vencidos, "crit") + lista("Para hoje", hoje, "warn") +
    lista("Mais para a frente", depois.slice(0, 50), "neutro") +
    (depois.length > 50 ? `<p class="sub" style="margin:10px 0 0">Mostrando os 50 primeiros de ${depois.length}.</p>` : "");
}

function renderTarefas() {
  renderLembretes();
  /* o lembrete de contato tem bloco próprio, acima; a tabela abaixo é das
     tarefas de trabalho, para os dois não se misturarem na mesma lista */
  const todas = (estado.tar || []).filter(x => !ehLembrete(x));
  const abertas = todas.filter(x => x.situacao !== "feita");
  const hj = hojeIso();
  const vencidas = abertas.filter(x => x.prazo && x.prazo < hj);
  const minhas = abertas.filter(x => normaliza(x.quem || "") === normaliza(estado.nome || ""));
  $("tarTiles").innerHTML =
    tile("Em aberto", abertas.length || "—", "ainda não concluídas", "destaque") +
    tile("Vencidas", vencidas.length || "—", "passaram do prazo", "", vencidas.length ? "crit" : "ok") +
    tile("Minhas", minhas.length || "—", "no seu nome");

  const t = $("tabTar");
  if (!todas.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nenhuma tarefa</strong>` +
      `Lance a primeira acima. Tarefa é o que não tem hora marcada, mas tem dono e prazo.</div></td></tr></tbody>`;
    $("tarSub").textContent = "";
    return;
  }
  const fq = $("tqQuem").value, fs = $("tqSit").value;
  let itens = todas.slice();
  if (fs === "aberta") itens = itens.filter(x => x.situacao !== "feita");
  else if (fs === "feita") itens = itens.filter(x => x.situacao === "feita");
  if (fq === "__minhas") itens = itens.filter(x => normaliza(x.quem || "") === normaliza(estado.nome || ""));
  else if (fq) itens = itens.filter(x => x.quem === fq);
  itens.sort((a, b) => String(a.prazo || "9999").localeCompare(String(b.prazo || "9999")));

  $("tarSub").textContent = `${itens.length.toLocaleString("pt-BR")} de ${todas.length.toLocaleString("pt-BR")} tarefas`;
  if (!itens.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada com esses filtros</strong>Troque o responsável ou a situação.</div></td></tr></tbody>`;
    return;
  }
  t.innerHTML = `<thead><tr><th>Tarefa</th><th>Responsável</th><th>Até</th><th>Prioridade</th><th>Situação</th><th></th></tr></thead><tbody>` +
    itens.map(x => {
      const venceu = x.situacao !== "feita" && x.prazo && x.prazo < hj;
      return `<tr><td><strong>${esc(x.titulo)}</strong>${x.porNome ? `<br><span class="sub">lançada por ${esc(x.porNome)}</span>` : ""}</td>` +
        `<td>${esc(x.quem) || "Equipe toda"}</td>` +
        `<td class="${venceu ? "crit" : ""}">${dataBr(x.prazo)}</td>` +
        `<td>${selo(PRIO_TAR, x.prio || "normal")}</td>` +
        `<td>${x.situacao === "feita" ? `<span class="selo ok">Concluída</span>` : `<span class="selo warn">Em aberto</span>`}</td>` +
        `<td><button class="btn-icone" data-tarok="${esc(x.id)}">${x.situacao === "feita" ? "Reabrir" : "Concluir"}</button>` +
        (estado.admin ? ` <button class="btn-icone" data-tardel="${esc(x.id)}">Remover</button>` : "") + `</td></tr>`;
    }).join("") + "</tbody>";
}

async function salvaTarefa() {
  const titulo = $("trTitulo").value.trim();
  if (!titulo) { $("trAviso").textContent = "Falta dizer o que precisa ser feito."; return; }
  const id = novoId("tar");
  try {
    await setDoc(doc(db, "tarefas", id), {
      id, titulo, quem: $("trQuem").value.trim(), prazo: $("trPrazo").value || "",
      prio: $("trPrio").value, situacao: "aberta", ...assina()
    });
    $("trTitulo").value = "";
    $("trAviso").textContent = "Tarefa lançada.";
    toast("Tarefa lançada");
  } catch (e) { $("trAviso").textContent = "Não consegui gravar. Confira as regras do banco."; }
}

/* ---------- agenda de atendimento ----------
   A grade da clínica. Cada atendimento é um documento em agendaClinica,
   com dia, hora, duração, paciente, profissional, cadeira e situação.
   A cor do bloco vem do rótulo da consulta, não da situação, porque é
   assim que a recepção lê a grade de longe: o rótulo diz o que é. */

const AG_INI = 7, AG_FIM = 20, AG_PASSO = 15;       /* das 7h às 20h, de 15 em 15 */
/* altura de cada faixa de 15 minutos. 26px deixa a hora com 104px, que é o
   espaço que um atendimento de meia hora precisa para mostrar horário e nome
   em duas linhas sem apertar, como na agenda que a clínica já usa. */
const AG_ALT = 26;                                   /* altura de cada 15 minutos */

const SIT_AG = {
  agendada:      ["Agendada", ""],
  confirmada:    ["Confirmada", "ok"],
  aguardando:    ["Paciente aguardando", "warn"],
  atendimento:   ["Em atendimento", "warn"],
  finalizada:    ["Finalizada", "ok"],
  falta:         ["Falta", "crit"],
  cancPaciente:  ["Cancelada pelo paciente", "crit"],
  cancProf:      ["Cancelada pelo profissional", "crit"],
  cancelada:     ["Cancelada", "crit"],          /* histórico: sem dizer quem cancelou */
  outra:         ["Situação não conferida", ""], /* código antigo que não confirmamos */
};
const AG_CORES = ["#5BAEE8","#8E6BD1","#4FB783","#F0A33C","#E3736B","#4C6EF5","#20B2AA","#B0BAC5"];
/* Sem rótulo, o bloco se pinta pela situação. É o caso de todo o histórico
   importado, que veio sem rótulo: assim a grade continua legível de longe. */
const COR_SIT = {
  agendada: "#5BAEE8", confirmada: "#2E86C8", aguardando: "#F0A33C",
  atendimento: "#8E6BD1", finalizada: "#4FB783", falta: "#E3514B",
  cancPaciente: "#A8B2BD", cancProf: "#A8B2BD", cancelada: "#A8B2BD", outra: "#9AA6B1",
};
const corDoBloco = x => (x.rotulo && x.cor) ? x.cor : (COR_SIT[x.situacao] || x.cor || AG_CORES[0]);

let agSel = null;        /* id do atendimento aberto no cartão */
let agBase = hojeIso();  /* dia de referência da visão */

const hhmm = m => String(Math.floor(m / 60)).padStart(2, "0") + "h" + String(m % 60).padStart(2, "0");
const minDe = h => { const [a, b] = String(h || "0:0").split(":"); return (+a || 0) * 60 + (+b || 0); };
const DIAS_CURTO = ["Dom.","Seg.","Ter.","Qua.","Qui.","Sex.","Sáb."];

function semanaDe(iso) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));     /* volta para segunda */
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d); x.setDate(d.getDate() + i);
    return x.toISOString().slice(0, 10);
  });
}

/* A agenda tem o histórico inteiro da clínica, dezenas de milhares de
   atendimentos. Carregar tudo a cada abertura queimaria a cota diária de
   leitura em três telas, então o sistema busca só o período visível e
   troca a escuta quando você anda na grade. */
let agParar = null, agFaixa = "";

function carregaAgd(ini, fim) {
  if (!ini) { const d = semanaDe(agBase); ini = d[0]; fim = d[6]; }
  const faixa = ini + ".." + fim;
  if (faixa === agFaixa) return;
  agFaixa = faixa;
  if (agParar) { agParar(); agParar = null; }
  agParar = onSnapshot(
    query(collection(db, "agendaClinica"), where("data", ">=", ini), where("data", "<=", fim)),
    snap => {
      estado.agd = snap.docs.map(d => d.data()).filter(Boolean);
      preencheProfAgd();
      if (!$("v-agd-dent").hidden) renderAgd();
    }, () => { estado.agd = []; });
}

function preencheProfAgd() {
  const nomes = new Set((estado.profs || []).map(p => p.nome || p).filter(Boolean));
  (estado.agd || []).forEach(x => x.prof && nomes.add(x.prof));
  const lista = [...nomes].sort((a, b) => String(a).localeCompare(String(b), "pt-BR"));
  const sel = $("agProf");
  if (sel) { const at = sel.value;
    sel.innerHTML = `<option value="">Todos os profissionais</option>` +
      lista.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
    sel.value = at; }
  const cad = [...new Set((estado.agd || []).map(x => x.cadeira).filter(Boolean))].sort();
  const sc = $("agCadeira");
  if (sc) { const at = sc.value;
    sc.innerHTML = `<option value="">Todas as cadeiras</option>` +
      cad.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
    sc.value = at; }
}

function agFiltrados() {
  const fp = $("agProf")?.value || "", fc = $("agCadeira")?.value || "";
  return (estado.agd || []).filter(x =>
    (!fp || x.prof === fp) && (!fc || x.cadeira === fc));
}

/* coloca lado a lado os atendimentos que se sobrepõem no mesmo horário */
function distribui(itens) {
  const ord = itens.slice().sort((a, b) => minDe(a.hora) - minDe(b.hora));
  const col = [];
  ord.forEach(x => {
    x._ini = minDe(x.hora);
    x._fim = x._ini + (parseInt(x.duracao, 10) || 30);
    let i = 0;
    while (col[i] && col[i] > x._ini) i++;
    col[i] = x._fim; x._col = i;
  });
  const total = Math.max(1, col.length);
  ord.forEach(x => { x._de = total; });
  return ord;
}

function blocoAtendimento(x) {
  const topo = ((x._ini - AG_INI * 60) / AG_PASSO) * AG_ALT;
  const alt = Math.max(AG_ALT - 2, ((x._fim - x._ini) / AG_PASSO) * AG_ALT - 2);
  const larg = 100 / x._de, esq = x._col * larg;
  const cor = corDoBloco(x);
  const risco = /^canc/.test(x.situacao || "") || x.situacao === "falta";
  /* bloco curto mostra só o nome: horário e nome juntos não cabem */
  const curto = alt < 42;
  const passada = (x.data || "") < hojeIso();
  return `<button class="ag-bloco${risco ? " riscado" : ""}${curto ? " curto" : ""}` +
    `${passada ? " passada" : ""}" data-ag="${esc(x.id)}" ` +
    `style="top:${topo}px;height:${alt}px;left:${esq}%;width:calc(${larg}% - 3px);background:${cor}" ` +
    `title="${esc(x.nome)} · ${hhmm(x._ini)} - ${hhmm(x._fim)}${x.prof ? " · " + esc(x.prof) : ""}" ` +
    `aria-label="${esc(x.nome)}, ${hhmm(x._ini)} às ${hhmm(x._fim)}, ${SIT_AG[x.situacao]?.[0] || "agendada"}">` +
    `<span class="ag-ponto" style="background:${COR_SIT[x.situacao] || "#B0BAC5"}"></span>` +
    (curto ? "" : `<span class="ag-hora">${hhmm(x._ini)} - ${hhmm(x._fim)}</span>`) +
    `<span class="ag-nome">${esc(x.nome)}</span></button>`;
}

function colunaAgd(titulo, sub, itens, chaveVaga, dia) {
  const linhas = ((AG_FIM - AG_INI) * 60) / AG_PASSO;
  const ehHoje = dia === hojeIso();
  const diaInteiro = itens.filter(x => x._diaInteiro);
  const normais = itens.filter(x => !x._diaInteiro);
  return `<div class="ag-col${ehHoje ? " hoje" : ""}">` +
    `<div class="ag-cabe">${sub
      ? `<span class="ag-sem">${esc(titulo)}</span><strong>${esc(sub.split("/")[0])}</strong>` +
        `<span class="ag-mes">/${esc(sub.split("/")[1] || "")}</span>`
      : `<strong>${esc(titulo)}</strong>`}</div>` +
    `<div class="ag-inteiro">` + diaInteiro.map(x =>
      `<button class="ag-todo" data-ag="${esc(x.id)}" style="background:${corDoBloco(x)}22;` +
      `border-left:3px solid ${corDoBloco(x)}">${esc(x.nome)}</button>`).join("") + `</div>` +
    `<div class="ag-pista" data-vaga="${esc(chaveVaga)}" style="height:${linhas * AG_ALT}px">` +
    Array.from({ length: linhas }, (_, i) =>
      `<div class="ag-slot${(i % 4 === 0) ? " cheia" : ""}" style="top:${i * AG_ALT}px" ` +
      `data-min="${AG_INI * 60 + i * AG_PASSO}"></div>`).join("") +
    distribui(normais).map(blocoAtendimento).join("") +
    `</div></div>`;
}

/* preferências de visualização, como no menu da agenda do Simples Dental.
   Ficam no navegador de cada pessoa: é escolha de quem olha, não da clínica. */
const AG_PREF_PADRAO = { compacta: false, semSabado: false, semDomingo: true,
  apagarPassadas: true, semCanceladas: false };
let agPref = { ...AG_PREF_PADRAO };
try { agPref = { ...AG_PREF_PADRAO, ...JSON.parse(localStorage.getItem("altamed_agenda") || "{}") }; }
catch (e) { }
const salvaPref = () => { try { localStorage.setItem("altamed_agenda", JSON.stringify(agPref)); } catch (e) {} };

function renderAgd() {
  const visao = $("agVisao")?.value || "semana";
  if ($("agData") && !$("agData").value) $("agData").value = agBase;
  let dias = visao === "semana" ? semanaDe(agBase) : [agBase];
  if (visao === "semana") dias = dias.filter(d => {
    const w = new Date(d + "T12:00:00").getDay();
    return !(agPref.semSabado && w === 6) && !(agPref.semDomingo && w === 0);
  });
  $("agGrade").classList.toggle("compacta", !!agPref.compacta);
  $("agGrade").classList.toggle("apaga-passadas", !!agPref.apagarPassadas);
  carregaAgd(dias[0], dias[dias.length - 1]);
  let todos = agFiltrados();
  if (agPref.semCanceladas) todos = todos.filter(x => !/^canc/.test(x.situacao || ""));

  /* bloqueio que cobre o expediente inteiro vira faixa de dia inteiro, como
     o "Não disponível" e o "NÃO AGENDAR" da agenda que a clínica já usa */
  todos.forEach(x => {
    const dur = (x._fim || 0) - (x._ini || 0);
    x._diaInteiro = dur >= (AG_FIM - AG_INI) * 60 * 0.9;
  });
  const doPeriodo = todos.filter(x => dias.includes(x.data));
  const fin = doPeriodo.filter(x => x.situacao === "finalizada").length;
  const faltou = doPeriodo.filter(x => x.situacao === "falta").length;
  const canc = doPeriodo.filter(x => /^canc/.test(x.situacao || "")).length;
  $("agdTiles").innerHTML =
    tile("Atendimentos", doPeriodo.length || "—", visao === "semana" ? "na semana" : "no dia", "destaque") +
    tile("Finalizados", fin || "—", "", "", fin ? "ok" : "") +
    tile("Faltas", faltou || "—", "", "", faltou ? "crit" : "") +
    tile("Cancelados", canc || "—", "", "", canc ? "warn" : "");

  const p1 = new Date(dias[0] + "T12:00:00"), p2 = new Date(dias[dias.length - 1] + "T12:00:00");
  $("agPeriodo").textContent = visao === "semana"
    ? `${p1.getDate()} a ${p2.getDate()} de ${p2.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}`
    : p1.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  $("agdSub").textContent = `${doPeriodo.length} atendimento${doPeriodo.length === 1 ? "" : "s"}`;

  const linhas = ((AG_FIM - AG_INI) * 60) / AG_PASSO;
  const horas = `<div class="ag-horas" style="height:${linhas * AG_ALT}px">` +
    Array.from({ length: AG_FIM - AG_INI }, (_, i) =>
      `<span style="top:${i * 4 * AG_ALT}px">${String(AG_INI + i).padStart(2, "0")}h00</span>`).join("") +
    `</div>`;

  let cols;
  if (visao === "semana") {
    cols = dias.map(d => {
      const dt = new Date(d + "T12:00:00");
      return colunaAgd(DIAS_CURTO[dt.getDay()], dt.getDate() + "/" + String(dt.getMonth() + 1).padStart(2, "0"),
        todos.filter(x => x.data === d), d, d);
    }).join("");
  } else {
    const profs = [...new Set(todos.filter(x => x.data === agBase).map(x => x.prof || "Sem profissional"))].sort();
    const lista = profs.length ? profs : ["Sem profissional"];
    cols = lista.map(pr => colunaAgd(pr, "",
      todos.filter(x => x.data === agBase && (x.prof || "Sem profissional") === pr),
      agBase + "|" + pr, agBase)).join("");
  }
  $("agGrade").innerHTML =
    `<div class="ag-lado"><div class="ag-lado-topo"></div>` +
    `<div class="ag-lado-inteiro">Dia inteiro</div>${horas}</div>` +
    `<div class="ag-cols">${cols}</div>`;
}

/* ---------- cartão do atendimento ---------- */
function abreCartaoAg(id) {
  const x = (estado.agd || []).find(a => a.id === id);
  const pop = $("agPop");
  if (!x) { pop.hidden = true; return; }
  agSel = id;
  const cor = corDoBloco(x);
  const zap = soDigitos(x.telefone);
  const dt = new Date(x.data + "T12:00:00");
  pop.hidden = false;
  pop.innerHTML =
    `<div class="ag-pop-topo" style="background:${cor}">` +
    `<div><h3>${esc(x.nome)}</h3>` +
    (x.telefone ? `<p>${esc(x.telefone)}</p>` : "") +
    `<p>${dt.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "short" })} · ` +
    `${hhmm(minDe(x.hora))} - ${hhmm(minDe(x.hora) + (parseInt(x.duracao, 10) || 30))}</p></div>` +
    `<button class="ag-x" id="agFechar" aria-label="Fechar">✕</button></div>` +
    `<div class="ag-pop-corpo">` +
    `<div class="campo"><label for="agSit">Situação</label><select id="agSit">` +
    Object.entries(SIT_AG).map(([k, v]) =>
      `<option value="${k}"${(x.situacao || "agendada") === k ? " selected" : ""}>${v[0]}</option>`).join("") +
    `</select></div>` +
    (zap ? `<a class="btn-zap" href="https://wa.me/55${zap.replace(/^55/, "")}" target="_blank" rel="noopener">` +
      `Conversar por WhatsApp</a>` : `<p class="sub">Sem telefone no cadastro.</p>`) +
    `<p class="sub">${esc(x.prof) || "Sem profissional"}${x.cadeira ? " · " + esc(x.cadeira) : ""}</p>` +
    `<div class="campo"><label for="agRotulo">Rótulo da consulta</label>` +
    `<input id="agRotulo" value="${esc(x.rotulo || "").replace(/"/g, "&quot;")}" placeholder="avaliação, faceta, retorno..."></div>` +
    `<div class="ag-cores" role="group" aria-label="Cor do rótulo">` +
    AG_CORES.map(c => `<button class="ag-cor${c === cor ? " ativo" : ""}" data-cor="${c}" ` +
      `style="background:${c}" aria-label="Cor ${c}"></button>`).join("") + `</div>` +
    `<div class="linha-form" style="margin-top:10px">` +
    `<button class="btn" id="agSalvar">Salvar</button>` +
    /* NENHUM dos dois botões abre o prontuário, e isto é consequência de uma
       medição, não de cautela genérica.

       Medido no emulador, com este patch sozinho: dois homônimos sem CPF, o
       histórico clínico do primeiro guardado na chave de nome, e a ficha do
       SEGUNDO aberta pelo `pid`. O texto clínico do primeiro apareceu na ficha
       do segundo, e a evolução escrita ali foi gravada na MESMA chave de nome,
       virando o segundo item do prontuário do primeiro. Ou seja: o `pid` chega
       certo, mas a ficha ainda lê e grava pela chave antiga, e isso só se
       conserta no patch do Prontuário, que está bloqueado.

       Enquanto isso: com `pid`, "Abrir cadastro" mostra SÓ dados cadastrais,
       buscados pelo próprio `pid`, sem passar pela ficha. Sem `pid`, não existe
       nada seguro para abrir, então o botão é "Conferir vínculo". */
    (x.pid
      ? `<button class="btn-icone" data-agcad="${esc(x.pid)}">Abrir cadastro</button>`
      : `<button class="btn-icone" data-agvinculo="${esc(x.id)}">Conferir vínculo</button>` +
        `<span class="pill warn" title="Agendamento antigo, sem vínculo com uma ficha">sem vínculo</span>`) +
    ((estado.admin || estado.dono) ? `<button class="btn-icone" id="agApagar" style="margin-left:auto">Apagar</button>` : "") +
    `</div><div id="agPainel" style="margin-top:10px"></div></div>`;

  $("agFechar").onclick = () => { pop.hidden = true; agSel = null; };
  pop.querySelectorAll("[data-cor]").forEach(b => b.onclick = () => {
    pop.querySelectorAll("[data-cor]").forEach(y => y.classList.toggle("ativo", y === b));
  });

  /* ===== painel de dados cadastrais, pelo pid, SEM prontuário =====
     Lê um único documento, `cadastro/<pid>`, e mostra só o que é cadastral.
     Não toca em evolucoes, procedimentos, consultas nem em chave de nome. */
  const btnCad = pop.querySelector("[data-agcad]");
  if (btnCad) btnCad.onclick = async () => {
    const alvo = btnCad.getAttribute("data-agcad");
    const painel = $("agPainel");
    if (!painel) return;
    btnCad.disabled = true;
    painel.innerHTML = `<p class="sub">Buscando o cadastro...</p>`;
    try {
      const snap = await getDoc(doc(db, "cadastro", alvo));
      if (!painel.isConnected || pop.hidden) return;        /* resposta atrasada */
      if (!snap.exists()) {
        painel.innerHTML = `<p class="aviso-login" style="margin:0">` +
          `<strong>Esse cadastro não existe mais.</strong> O atendimento continua aqui, ` +
          `mas o cadastro apontado foi removido. Encaminhe para conferência.</p>`;
        return;
      }
      const d = snap.data() || {};
      const linha = (r, v) => v ? `<p class="sub" style="margin:2px 0"><strong>${esc(r)}:</strong> ${esc(String(v))}</p>` : "";
      painel.innerHTML = `<div class="bloco-form" style="margin:0">` +
        `<p class="sub" style="margin:0 0 6px"><strong>Dados cadastrais</strong> · identificação interna ${esc(alvo)}</p>` +
        linha("Nome", d.nome) +
        linha("CPF", soDigitos(d.cpf) || "ainda sem CPF") +
        linha("Telefone", d.telefone) +
        linha("Idade", d.idade) +
        linha("Origem", d.origem) +
        linha("Cadastrado em", d.criadoEm ? dataBr(String(d.criadoEm).slice(0, 10)) : "") +
        `<p class="sub" style="margin:8px 0 0">Aqui aparecem só dados cadastrais. ` +
        `O prontuário não abre por este botão enquanto a leitura clínica ainda for ` +
        `por nome, para não mostrar histórico de outra pessoa com o mesmo nome.</p></div>`;
    } catch (e) {
      if (painel.isConnected && !pop.hidden)
        painel.innerHTML = `<p class="sub">Não consegui ler o cadastro: ${esc(e.message)}</p>`;
    } finally { if (btnCad.isConnected) btnCad.disabled = false; }
  };

  /* ===== conferência de vínculo do agendamento legado =====
     Sem pid não há ficha segura para abrir. Mostra o que o agendamento guardou e
     deixa a pessoa ESCOLHER o cadastro, uma escolha humana e explícita. Nome
     serve para procurar o candidato, nunca para vincular sozinho. */
  const btnVin = pop.querySelector("[data-agvinculo]");
  if (btnVin) btnVin.onclick = async () => {
    const painel = $("agPainel");
    if (!painel) return;
    /* na tela da Agenda o cadastro pode ainda não ter sido lido. Sem isto o
       painel diria "nenhum cadastro com este nome" só porque a lista está vazia,
       e a recepção acabaria cadastrando a mesma pessoa de novo. */
    btnVin.disabled = true;
    painel.innerHTML = `<p class="sub">Lendo o cadastro de pacientes...</p>`;
    carregaBase();
    const ate = Date.now() + 8000;
    while (!estado.basePronta && Date.now() < ate) await new Promise(r => setTimeout(r, 250));
    if (btnVin.isConnected) btnVin.disabled = false;
    if (!painel.isConnected || pop.hidden) return;
    if (!estado.basePronta) {
      painel.innerHTML = `<p class="aviso-login" style="margin:0"><strong>Não consegui ler o ` +
        `cadastro de pacientes agora.</strong> Sem essa lista eu não sei dizer se já existe ` +
        `cadastro com este nome, e não vou afirmar que não existe. Abra a aba Cadastro e ` +
        `tente de novo.</p>`;
      return;
    }
    const r = resolvePaciente(x.nome);
    const cab = `<p class="sub" style="margin:0 0 6px"><strong>Este atendimento é antigo e não aponta para nenhum cadastro.</strong></p>` +
      `<p class="sub" style="margin:0 0 6px">Guardado no atendimento: ` +
      `${esc(x.nome || "sem nome")}${x.telefone ? " · " + esc(x.telefone) : ""}` +
      `${soDigitos(x.cpf) ? " · CPF " + esc(soDigitos(x.cpf)) : " · sem CPF"}</p>`;
    const lista = r.candidatos.length
      ? `<p class="sub" style="margin:6px 0 4px">Cadastros com este mesmo nome ` +
        `(${r.candidatos.length}). Confira o telefone antes de escolher:</p>` +
        r.candidatos.map(c => `<div class="linha-form" style="margin:2px 0">` +
          `<span class="sub">${esc(c.nome)}${c.telefone ? " · " + esc(c.telefone) : " · sem telefone"}` +
          `${c.cpf ? " · CPF " + esc(c.cpf) : " · sem CPF"}</span>` +
          `<button class="btn-icone" data-agliga="${esc(c.pid)}">Usar este cadastro</button></div>`).join("")
      : `<p class="sub" style="margin:6px 0 0">Nenhum cadastro com este nome. ` +
        `Cadastre a pessoa na aba Cadastro e volte aqui para ligar o atendimento.</p>`;
    painel.innerHTML = `<div class="bloco-form" style="margin:0">` + cab + lista +
      `<p class="sub" style="margin:8px 0 0">Nada é ligado automaticamente pelo nome. ` +
      `A escolha fica registrada na auditoria com o seu login.</p></div>`;
    painel.querySelectorAll("[data-agliga]").forEach(b => b.onclick = async () => {
      const pidEscolhido = b.getAttribute("data-agliga");
      painel.querySelectorAll("[data-agliga]").forEach(y => y.disabled = true);
      /* A gravação é CONDICIONAL: só vale se o atendimento ainda estiver sem
         vínculo. Duas recepcionistas podem abrir o mesmo cartão ao mesmo tempo
         e escolher cadastros diferentes; a segunda não pode sobrescrever a
         escolha da primeira em silêncio. A conferência e a gravação acontecem
         na MESMA transação, então não há intervalo entre conferir e gravar. */
      let jaTinha = null;
      try {
        await runTransaction(db, async tx => {
          jaTinha = null;
          const refAg = doc(db, "agendaClinica", x.id);
          const sAg = await tx.get(refAg);
          if (!sAg.exists()) { jaTinha = { sumiu: true }; throw new Error("vinculo"); }
          const dAg = sAg.data() || {};
          if (dAg.pid) { jaTinha = { pid: String(dAg.pid) }; throw new Error("vinculo"); }
          const sPac = await tx.get(doc(db, "cadastro", pidEscolhido));
          if (!sPac.exists()) { jaTinha = { semCadastro: true }; throw new Error("vinculo"); }
          tx.update(refAg, { pid: pidEscolhido, ...assina() });
        });
        await registra("Vínculo de atendimento conferido", x.id + " · " + pidEscolhido, x.nome || "");
        toast("Atendimento ligado ao cadastro escolhido");
        painel.innerHTML = `<p class="sub"><strong>Pronto.</strong> Este atendimento agora aponta ` +
          `para o cadastro escolhido. Feche e abra o cartão para ver.</p>`;
      } catch (e) {
        painel.querySelectorAll("[data-agliga]").forEach(y => y.disabled = false);
        if (jaTinha && jaTinha.pid) {
          painel.innerHTML = `<p class="aviso-login" style="margin:0"><strong>Outra pessoa já ` +
            `conferiu este atendimento.</strong> Ele agora aponta para o cadastro ` +
            `${esc(jaTinha.pid)}. Nada foi trocado. Feche e abra o cartão para ver como ficou, ` +
            `e, se o vínculo estiver errado, encaminhe para conferência em vez de trocar por cima.</p>`;
          return;
        }
        if (jaTinha && jaTinha.sumiu) {
          painel.innerHTML = `<p class="sub">Este atendimento não existe mais. Atualize a tela.</p>`;
          return;
        }
        if (jaTinha && jaTinha.semCadastro) {
          painel.insertAdjacentHTML("beforeend",
            `<p class="sub">Esse cadastro não existe mais. Atualize a tela e tente de novo.</p>`);
          return;
        }
        painel.insertAdjacentHTML("beforeend", `<p class="sub">Não consegui ligar: ${esc(e.message)}</p>`);
      }
    });
  };

  $("agSalvar").onclick = async () => {
    const corNova = pop.querySelector(".ag-cor.ativo")?.getAttribute("data-cor") || cor;
    await updateDoc(doc(db, "agendaClinica", id), {
      situacao: $("agSit").value, rotulo: $("agRotulo").value.trim(), cor: corNova, ...assina() });
    await registra("Atendimento alterado", id, x.nome + " · " + (SIT_AG[$("agSit").value]?.[0] || ""));
    toast("Atendimento atualizado");
    pop.hidden = true; agSel = null;
  };
  if ($("agApagar")) $("agApagar").onclick = async () => {
    const b = $("agApagar");
    if (b.dataset.confirmar !== "1") { b.dataset.confirmar = "1"; b.textContent = "Confirmar";
      b.classList.add("perigo"); return; }
    await deleteDoc(doc(db, "agendaClinica", id));
    await registra("Atendimento apagado", id, x.nome);
    toast("Atendimento apagado"); pop.hidden = true; agSel = null;
  };
}

/* ===== ENTREGA 1: cadastro inicial e vínculo do agendamento pelo pid =====

   O que havia antes: o agendamento guardava `nome` e `cpf` como texto solto e
   casava com o cadastro PELO NOME:
       const pes = conhecidos.find(x => normaliza(x.nome) === normaliza(nome));
   Com isso, agendamento sem CPF nascia com cpf vazio e só o nome, preencher o
   CPF depois não atualizava nada, porque não havia vínculo, e o casamento por
   nome é o que a política da casa proíbe.

   Agora o agendamento guarda `pid`, que é o id do documento de cadastro do
   paciente. Nome e telefone continuam gravados, mas como retrato para exibição,
   nunca como chave. Preencher o CPF depois altera o mesmo documento de cadastro
   e o agendamento continua apontando para ele, sem precisar de nada.

   Agendamento antigo NÃO é vinculado automaticamente: fica com pid vazio e
   aparece marcado como sem vínculo, para conferência humana. */

/* Conta quantas vezes o cartão de agendamento foi aberto. Fica fora da função
   de propósito: é o que permite descartar resposta atrasada de uma abertura
   anterior. */
const AG_ABERTURA = { n: 0 };
/* quantas escolhas de cadastro foram feitas à mão no cartão. Serve para a
   resposta atrasada do cadastro não passar por cima de uma escolha manual. */
const ESCOLHAS_DO_CARTAO = { n: 0 };

/* Procura no CADASTRO, não no conjunto de seis coleções: só o cadastro tem
   documento próprio por paciente, que é o que dá um pid. Devolve o que achou,
   sem escolher por conta própria quando há mais de um. */
function resolvePaciente(nome) {
  const alvo = normaliza(nome);
  if (!alvo) return { situacao: "vazio", candidatos: [] };
  const candidatos = (estado.base || [])
    .filter(p => normaliza(p.nome) === alvo)
    .map(p => ({ pid: p.id, nome: p.nome, cpf: soDigitos(p.cpf), telefone: p.telefone || "", idade: p.idade }));
  if (!candidatos.length) return { situacao: "nenhum", candidatos: [] };
  if (candidatos.length === 1) return { situacao: "um", candidatos };
  return { situacao: "varios", candidatos };
}

/* Cadastro inicial: só o nome é obrigatório. CPF, telefone e idade entram
   depois, no mesmo documento, pela tela do Cadastro base. */
async function criaPacienteInicial({ nome, telefone = "", cpf = "", idade = null }) {
  const limpo = String(nome || "").trim();
  if (!limpo) return { ok: false, motivo: "o nome é obrigatório" };
  const pid = novoId("pac");
  const n = parseInt(idade, 10);
  await setDoc(doc(db, "cadastro", pid), {
    id: pid, nome: limpo, cpf: soDigitos(cpf), telefone: String(telefone || "").trim(),
    idade: Number.isFinite(n) ? n : null,
    origem: "cadastro inicial na recepção",
    criadoPor: estado.email, criadoEm: new Date().toISOString()
  });
  await registra("Paciente cadastrado", pid, limpo + (soDigitos(cpf) ? "" : " · sem CPF"));
  return { ok: true, pid };
}

/* ---------- marcar num horário vago ----------
   Abre o mesmo cartão em modo de cadastro, em vez de uma caixa do
   navegador, para a recepção preencher sem sair da grade. */
function abreNovoAg(dia, prof, min) {
  const pop = $("agPop");
  pop.hidden = false;
  const fim = min + 30;
  pop.innerHTML =
    `<div class="ag-pop-topo" style="background:${AG_CORES[0]}">` +
    `<div><h3>Novo atendimento</h3>` +
    `<p>${dataBr(dia)} · ${hhmm(min)} - ${hhmm(fim)}</p></div>` +
    `<button class="ag-x" id="agFechar" aria-label="Fechar">✕</button></div>` +
    `<div class="ag-pop-corpo">` +
    `<div class="campo"><label for="agNome">Paciente</label>` +
    `<input id="agNome" list="listaPacientes" placeholder="nome do paciente" autocomplete="off"></div>` +
    `<div class="campo"><label for="agTel">Telefone</label><input id="agTel" placeholder="com DDD" autocomplete="off"></div>` +
    `<div class="linha-form">` +
    `<div class="campo"><label for="agDur">Duração</label>` +
    `<select id="agDur"><option value="15">15 min</option><option value="30" selected>30 min</option>` +
    `<option value="45">45 min</option><option value="60">1 hora</option><option value="90">1h30</option>` +
    `<option value="120">2 horas</option></select></div>` +
    `<div class="campo"><label for="agProfNovo">Profissional</label>` +
    `<input id="agProfNovo" list="listaProfs" value="${esc(prof && prof !== "undefined" ? prof : ($("agProf")?.value || ""))}" autocomplete="off"></div>` +
    `</div>` +
    `<div class="campo"><label for="agRotuloNovo">Rótulo da consulta</label>` +
    `<input id="agRotuloNovo" placeholder="avaliação, faceta, retorno..." autocomplete="off"></div>` +
    `<div class="ag-cores" role="group" aria-label="Cor do rótulo">` +
    AG_CORES.map((c, i) => `<button class="ag-cor${i === 0 ? " ativo" : ""}" data-cor="${c}" ` +
      `style="background:${c}" aria-label="Cor ${i + 1}"></button>`).join("") + `</div>` +
    `<p class="sub" id="agAviso"></p>` +
    `<button class="btn" id="agCriar">Marcar atendimento</button></div>`;

  /* lista de quem o sistema já conhece, para preencher telefone sozinho */
  let dl = $("listaPacientes");
  if (!dl) { dl = document.createElement("datalist"); dl.id = "listaPacientes"; document.body.appendChild(dl); }
  /* ENTREGA 1: a lista de sugestões passa a vir do CADASTRO, porque só o
     cadastro tem documento próprio por paciente, que é o que dá um pid. Sugerir
     nome vindo das outras coleções levaria a recepção a marcar para alguém que
     não tem ficha, e o agendamento nasceria sem vínculo. */
  const doCadastro = (estado.base || []).slice(0, 1200);
  dl.innerHTML = doCadastro.map(x => `<option value="${esc(x.nome)}">`).join("");
  $("agFechar").onclick = () => { pop.hidden = true; };
  pop.querySelectorAll("[data-cor]").forEach(b => b.onclick = () => {
    pop.querySelectorAll("[data-cor]").forEach(y => y.classList.toggle("ativo", y === b));
  });
  /* ENTREGA 1: o pid escolhido para este agendamento. Fica guardado aqui e não
     é adivinhado na hora de gravar. */
  let pidEscolhido = "";
  /* trava de gravação: enquanto estiver gravando, a seleção não muda e o botão
     não aceita um segundo clique. Sem isso, um clique duplo criaria dois
     agendamentos, e trocar de homônimo no meio da espera gravaria o paciente
     errado com o nome do outro. */
  let gravando = false;
  /* Cada abertura do cartão recebe um número. Uma resposta atrasada só é aceita
     se ainda for a abertura dela: assim um cadastro pedido num cartão não
     seleciona paciente em outro cartão aberto depois, nem depois de o nome ter
     mudado no mesmo cartão. */
  const minhaAbertura = ++AG_ABERTURA.n;
  const aindaEMinhaVez = () => minhaAbertura === AG_ABERTURA.n && !pop.hidden;
  const avisa = t => { if (aindaEMinhaVez()) $("agAviso").innerHTML = t; };

  /* RECEPÇÃO — CADASTRO E AGENDA: NENHUMA escolha automática, nem quando há um
     único resultado. Um nome igual não prova que é a mesma pessoa, e com um
     resultado só o risco é o mesmo de quando há dois: a recepção aceita sem
     olhar e o agendamento vai para a ficha errada. Então o candidato é sempre
     mostrado e a escolha é sempre um clique explícito, em "Usar este cadastro"
     ou em "Cadastrar outro paciente". CPF não é exigido em nenhum dos dois. */
  const linhaCandidato = c =>
    `<button type="button" class="btn-icone" data-agpid="${esc(c.pid)}"` +
    ` aria-pressed="${c.pid === pidEscolhido ? "true" : "false"}">Usar este cadastro: ` +
    `${esc(c.nome)} · ${c.cpf ? esc(cpfBr(c.cpf)) : "sem CPF"}` +
    `${c.telefone ? " · " + esc(telBr(c.telefone)) : ""}` +
    `${Number.isFinite(c.idade) ? " · " + c.idade + " anos" : ""}</button>`;

  /* TELEFONE: NENHUM NÚMERO MUDA DE PESSOA SEM ALGUÉM MANDAR.
     Três estados, porque o campo é um só e as pessoas são várias:
       telAutomatico  — o número que o SISTEMA preencheu, para reconhecê-lo
                        depois e poder trocá-lo sem passar por cima de ninguém;
       telDigitadoPara— para QUEM o número do campo foi digitado à mão: um pid,
                        ou "" para a pessoa nova deste cartão, ou null se não
                        houve digitação;
       telGuardado    — o número digitado que foi posto de lado ao mudar a
                        pessoa, esperando uma confirmação explícita.
     Medido como lacuna, em três rodadas: a regra antiga só preenchia com o
     campo vazio, então trocar de homônimo levava o telefone do primeiro; depois,
     preservar o digitado à mão levava para a pessoa nova um número que tinha
     sido digitado para a anterior. */
  let telAutomatico = "";
  let telDigitadoPara = null;
  let telGuardado = "";

  if ($("agTel")) $("agTel").oninput = () => {
    const v = $("agTel").value.trim();
    if (v === telAutomatico) return;      /* não foi a recepção que escreveu */
    telAutomatico = "";
    telDigitadoPara = pidEscolhido || "";  /* "" = digitado para a pessoa nova */
    telGuardado = "";
  };

  /* chamada quando a IDENTIDADE do cartão muda. destino: o cadastro escolhido,
     ou null para pessoa nova. Devolve o que aconteceu com o campo:
       ""         nada mudou, o número já era desta pessoa
       "sistema"  trocou um número que o próprio sistema tinha preenchido
       "guardado" pôs de lado um número digitado para OUTRA pessoa           */
  const aplicaTelefone = destino => {
    const campo = $("agTel");
    if (!campo) return "";
    const novoPid = (destino && destino.pid) || "";
    const doCadastro = String((destino && destino.telefone) || "").trim();
    const atual = campo.value.trim();
    const digitadoAMao = !!atual && atual !== telAutomatico;
    /* digitado para esta mesma pessoa: fica como está, sem perguntar nada */
    if (digitadoAMao && telDigitadoPara === novoPid) return "";
    const efeito = !atual ? "" : (digitadoAMao ? "guardado" : "sistema");
    telGuardado = digitadoAMao ? atual : "";
    campo.value = doCadastro;
    telAutomatico = doCadastro;
    telDigitadoPara = null;
    return efeito;
  };

  /* pedido de telefone para a pessoa NOVA. Fica ligado entre o primeiro clique
     em cadastrar, que descobriu um telefone herdado, e o clique seguinte. */
  let pedeTelefoneNovo = false;

  /* uma espera só, não uma por tecla: cada digitação com a base ainda não lida
     abria outra espera, e todas elas mexiam na tela quando terminavam */
  let esperandoBase = false;
  function pedeBaseEEspera() {
    if (esperandoBase) return;
    esperandoBase = true;
    carregaBase();
    const aberturaPedido = minhaAbertura;
    const ate = Date.now() + 8000;
    (async () => {
      while (!estado.basePronta && Date.now() < ate) await new Promise(r => setTimeout(r, 250));
      esperandoBase = false;
      if (aberturaPedido !== AG_ABERTURA.n || pop.hidden) return;
      if (!estado.basePronta) {
        avisa("Não consegui ler o cadastro de pacientes agora. Sem essa lista eu não sei dizer " +
          "se este nome já existe, e não vou afirmar que não existe. Abra a aba Cadastro e volte.");
        return;
      }
      /* ATUALIZA O RESULTADO, sem fingir que a pessoa digitou de novo.
         Medido como lacuna: a conclusão da leitura disparava um evento de
         digitação, e o próprio oninput limpa a seleção. Uma escolha feita à mão
         assim que a lista apareceu era apagada quando a espera terminava, e o
         atendimento ia para o banco sem pid. */
      atualizaResultado();
    })();
  }

  /* desenha o resultado do nome que está na tela. NÃO limpa a seleção: quem
     limpa é a digitação, que é o único gesto que diz que o nome mudou. */
  function atualizaResultado() {
    if (gravando) return;
    if (!aindaEMinhaVez()) return;
    /* o pedido de telefone vem antes de tudo, porque é o que trava o cadastro */
    const pedido = pedeTelefoneNovo
      ? `<p><strong>Informe o telefone desta pessoa.</strong> O número que estava no campo era ` +
        `do cadastro que você tinha escolhido, e não vale para uma pessoa nova. Preencha e ` +
        `clique de novo em cadastrar. Se não tiver o número agora, clique de novo com o ` +
        `campo vazio.</p>`
      : "";
    /* número digitado que foi posto de lado ao mudar a pessoa: só volta por
       clique, nunca sozinho */
    const guardado = telGuardado
      ? `<p><strong>O telefone que você digitou era da pessoa anterior.</strong> ` +
        (($("agTel") && $("agTel").value.trim())
          ? `Deixei no campo o telefone do cadastro escolhido agora.`
          : `Este cadastro não tem telefone, então deixei o campo vazio.`) +
        ` Se ${esc(telBr(telGuardado))} for mesmo o número desta pessoa, ` +
        `<button type="button" class="btn-icone" id="agReusaTel">usar ` +
        `${esc(telBr(telGuardado))} assim mesmo</button></p>`
      : "";
    const r = resolvePaciente($("agNome").value);
    if (r.situacao === "um" || r.situacao === "varios") {
      const escolhido = r.candidatos.find(c => c.pid === pidEscolhido);
      const cabeca = escolhido
        ? `Escolhido: ${esc(escolhido.nome)}` +
          `${escolhido.cpf ? " · " + esc(cpfBr(escolhido.cpf)) : " · sem CPF"}.` +
          ` Pode trocar, se não for essa pessoa:`
        : r.situacao === "um"
          ? `Existe um cadastro com esse nome. Confira se é a mesma pessoa:`
          : `Existem ${r.candidatos.length} cadastros com esse mesmo nome. Escolha qual é:`;
      avisa(pedido + guardado + cabeca +
        `<div class="ag-homonimos">` + r.candidatos.map(linhaCandidato).join("") +
        `<button type="button" class="btn-icone" id="agCadastrar">Cadastrar outro paciente</button>` +
        `</div>`);
    } else if (r.situacao === "nenhum") {
      /* CADASTRO AINDA CARREGANDO: entrar direto na Agenda, por aba lembrada ou
         por link, chega aqui com a lista ainda não lida. Dizer "este nome não
         está no cadastro" nessa hora é afirmar o que não se sabe, e leva a
         recepção a cadastrar de novo quem já existe. */
      if (!estado.basePronta) {
        avisa("Carregando o cadastro de pacientes... aguarde para ver se este nome já existe.");
        pedeBaseEEspera();
        return;
      }
      avisa(pedido + guardado + `Este nome não está no cadastro. ` +
        `<button type="button" class="btn-icone" id="agCadastrar">Cadastrar paciente</button>`);
    } else {
      avisa("");
    }
  }

  $("agNome").oninput = () => {
    if (gravando) return;   /* não troca a seleção no meio de uma gravação */
    if (!aindaEMinhaVez()) return;
    /* digitar muda o nome, e o pid escolhido era do nome anterior */
    pidEscolhido = "";
    pedeTelefoneNovo = false;
    aplicaTelefone(null);   /* tira o telefone que o sistema tinha preenchido */
    telGuardado = "";       /* outro nome, outra história: nada a reaproveitar */
    atualizaResultado();
  };

  /* escolha entre homônimos: o pid vem do botão, nunca do nome */
  /* propriedade, não addEventListener: reabrir o cartão substitui o handler em
     vez de empilhar mais um. Com addEventListener, cada abertura acrescentava
     um listener e o mesmo clique passava a ser tratado várias vezes. */
  pop.onclick = e => {
    if (gravando) return;   /* nem escolher outro, nem cadastrar, durante a gravação */
    const b = e.target.closest?.("[data-agpid]");
    if (b) {
      pidEscolhido = b.getAttribute("data-agpid");
      ESCOLHAS_DO_CARTAO.n++;          /* a escolha à mão vence resposta atrasada */
      pedeTelefoneNovo = false;        /* escolheu um cadastro, não é pessoa nova */
      const c = resolvePaciente($("agNome").value).candidatos.find(x => x.pid === pidEscolhido);
      aplicaTelefone(c);               /* o telefone acompanha a escolha */
      atualizaResultado();             /* redesenha marcando quem foi escolhido */
      return;
    }
    /* reaproveitar, POR CLIQUE, o número que foi posto de lado */
    if (e.target.id === "agReusaTel") {
      const campo = $("agTel");
      if (campo && telGuardado) {
        campo.value = telGuardado;
        telAutomatico = "";                 /* passa a valer como digitado à mão */
        telDigitadoPara = pidEscolhido || "";  /* agora é o número DESTA pessoa */
        telGuardado = "";
        atualizaResultado();
      }
      return;
    }
    if (e.target.id === "agCadastrar") {
      /* TELEFONE NÃO SE HERDA, nem o que o sistema preencheu nem o que a
         recepção digitou para OUTRA pessoa. Medido como lacuna nas duas formas:
         com um homônimo escolhido, o campo trazia o telefone dele; e, depois de
         corrigido à mão, aquele número digitado para o homônimo seguia para a
         pessoa nova. Agora pedir um cadastro novo é uma troca de identidade
         como qualquer outra: o número sai do campo e volta só por clique.
         Um número digitado para ESTA pessoa nova passa direto, num clique só. */
      const campoTel = $("agTel");
      const tinhaNumero = campoTel ? campoTel.value.trim() : "";
      /* pedir um cadastro NOVO desfaz a escolha do cadastro antigo: enquanto a
         criação não volta, nenhum paciente está escolhido neste cartão */
      pidEscolhido = "";
      const efeito = aplicaTelefone(null);
      if (tinhaNumero && efeito) {
        pedeTelefoneNovo = true;
        atualizaResultado();           /* mantém a lista, sem ninguém marcado */
        if (campoTel) campoTel.focus();
        return;                        /* não cria ainda: falta o telefone desta pessoa */
      }
      pedeTelefoneNovo = false;
      e.target.disabled = true;
      /* o nome do pedido é capturado agora: se ele mudar, ou se outro cartão for
         aberto, a resposta que chegar depois é descartada em vez de selecionar
         um paciente que não é mais o da tela */
      const nomePedido = $("agNome").value.trim();
      const aberturaPedido = minhaAbertura;
      /* ESCOLHA MANUAL VENCE A RESPOSTA ATRASADA.
         Medido como lacuna: se a pessoa pedia o cadastro, cansava de esperar e
         clicava em "Usar este cadastro" de um homônimo, a resposta que chegava
         depois SOBRESCREVIA essa escolha e o atendimento ia para o paciente
         recém-criado, não para o que ela escolheu com a mão. Agora a resposta
         atrasada só vale se ninguém tiver escolhido nada nesse intervalo. */
      const escolhasAteAqui = ESCOLHAS_DO_CARTAO.n;
      criaPacienteInicial({ nome: nomePedido, telefone: $("agTel").value })
        .then(r => {
          const mesmaAbertura = aberturaPedido === AG_ABERTURA.n && !pop.hidden;
          const mesmoNome = mesmaAbertura && $("agNome").value.trim() === nomePedido;
          if (!mesmaAbertura || !mesmoNome) {
            /* chegou tarde: não seleciona ninguém e não escreve na tela de
               outro cartão. O paciente foi criado e aparece na busca. */
            console.warn("cadastro do cartão chegou tarde e foi ignorado:", r && r.pid);
            return;
          }
          if (ESCOLHAS_DO_CARTAO.n !== escolhasAteAqui) {
            console.warn("cadastro chegou depois de uma escolha manual e foi ignorado:", r && r.pid);
            avisa("O paciente foi cadastrado, mas como você já escolheu um cadastro à mão, " +
              "a marcação continua com o que você escolheu. O novo aparece na busca do Cadastro.");
            return;
          }
          if (!r.ok) { avisa("Não consegui cadastrar: " + esc(r.motivo)); return; }
          pidEscolhido = r.pid;
          /* o número que estava no campo foi digitado para ESTA pessoa, que
             agora tem pid: sair dela e voltar não precisa perguntar de novo */
          if (telDigitadoPara === "") telDigitadoPara = r.pid;
          avisa("Paciente cadastrado sem CPF. O CPF pode ser preenchido depois, no Cadastro, no mesmo paciente.");
        })
        .catch(err => {
          if (aberturaPedido !== AG_ABERTURA.n) return;
          avisa("Não consegui cadastrar: " + esc(err.message));
        });
    }
  };

  $("agCriar").onclick = async () => {
    if (gravando) return;                       /* segundo clique não entra */
    const nome = $("agNome").value.trim();
    if (!nome) { avisa("Falta o nome do paciente."); return; }
    /* O pid é capturado AQUI, antes de qualquer espera, e é ele que vai para o
       banco. Depois deste ponto, trocar a seleção na tela não muda mais nada:
       a trava impede, e mesmo que passasse, a gravação usa o valor capturado. */
    const pidAlvo = pidEscolhido;
    const telDigitado = $("agTel").value.trim();
    const duracao = parseInt($("agDur").value, 10) || 30;
    const profDigitado = $("agProfNovo").value.trim();
    const rotuloDigitado = $("agRotuloNovo").value.trim();
    const cadeiraEscolhida = $("agCadeira")?.value || "";
    const corEscolhida = pop.querySelector(".ag-cor.ativo")?.getAttribute("data-cor") || AG_CORES[0];
    if (!pidAlvo) {
      avisa("Escolha o cadastro do paciente antes de marcar, ou cadastre, para o agendamento ficar ligado à ficha certa.");
      return;
    }
    gravando = true;
    $("agCriar").disabled = true;
    const antesDoTexto = $("agCriar").textContent;
    $("agCriar").textContent = "Marcando...";
    try {
      /* confere que o pid capturado ainda existe: ele pode ter sido apagado em
         outra aba entre a escolha e o clique em marcar */
      let pes = null;
      const snapPac = await getDoc(doc(db, "cadastro", pidAlvo));
      if (!snapPac.exists()) {
        if (pidEscolhido === pidAlvo) pidEscolhido = "";
        avisa("Esse cadastro não existe mais. Escolha outro ou cadastre o paciente de novo.");
        return;
      }
      const dp = snapPac.data() || {};
      pes = { pid: pidAlvo, nome: dp.nome || nome, cpf: soDigitos(dp.cpf), telefone: dp.telefone || "" };

      const id = novoId("ag");
      await setDoc(doc(db, "agendaClinica", id), {
        id, data: dia,
        hora: String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0"),
        duracao,
        /* o vínculo é o pid capturado; nome, cpf e telefone são retrato */
        pid: pidAlvo,
        nome, cpf: pes.cpf,
        telefone: telDigitado || pes.telefone || "",
        prof: profDigitado, cadeira: cadeiraEscolhida,
        situacao: "agendada", rotulo: rotuloDigitado,
        cor: corEscolhida,
        ...assina()
      });
      await registra("Atendimento marcado", id, nome + " · " + dataBr(dia) + " " + hhmm(min));
      toast("Atendimento marcado");
      pop.hidden = true;
    } catch (e) {
      avisa("Não consegui marcar: " + esc(e.message));
    } finally {
      gravando = false;
      if ($("agCriar")) { $("agCriar").disabled = false; $("agCriar").textContent = antesDoTexto; }
    }
  };
}

function ligaVisualizacao() {
  const pares = [["agpCompacta", "compacta"], ["agpSab", "semSabado"], ["agpDom", "semDomingo"],
    ["agpPassadas", "apagarPassadas"], ["agpCanc", "semCanceladas"]];
  pares.forEach(([id, k]) => {
    const e = $(id); if (!e) return;
    e.checked = !!agPref[k];
    e.onchange = () => { agPref[k] = e.checked; salvaPref(); renderAgd(); };
  });
  const bt = $("agVer"), menu = $("agMenu");
  if (bt && menu) {
    bt.onclick = ev => { ev.stopPropagation();
      menu.hidden = !menu.hidden; bt.setAttribute("aria-expanded", String(!menu.hidden)); };
    document.addEventListener("click", ev => {
      if (menu.hidden) return;
      if (menu.contains(ev.target) || bt.contains(ev.target)) return;
      menu.hidden = true; bt.setAttribute("aria-expanded", "false");
    });
  }
  if ($("agNovo")) $("agNovo").onclick = () => {
    const d = ($("agVisao")?.value || "semana") === "dia" ? agBase : hojeIso();
    abreNovoAg(dias0(d), $("agProf")?.value || "", 9 * 60);
  };
}
const dias0 = d => (d && d >= (semanaDe(agBase)[0] || d)) ? d : agBase;

function ligaAgenda() {
  ligaVisualizacao();
  ["agProf", "agCadeira", "agVisao"].forEach(id => { const e = $(id); if (e) e.onchange = renderAgd; });
  if ($("agData")) $("agData").onchange = () => { agBase = $("agData").value || hojeIso(); renderAgd(); };
  if ($("agdHoje")) $("agdHoje").onclick = () => { agBase = hojeIso(); $("agData").value = agBase; renderAgd(); };
  const anda = n => {
    const passo = ($("agVisao").value === "semana") ? 7 * n : n;
    const d = new Date(agBase + "T12:00:00"); d.setDate(d.getDate() + passo);
    agBase = d.toISOString().slice(0, 10); $("agData").value = agBase; renderAgd();
  };
  if ($("agdAnt")) $("agdAnt").onclick = () => anda(-1);
  if ($("agdProx")) $("agdProx").onclick = () => anda(1);

  if ($("agGrade")) $("agGrade").addEventListener("click", ev => {
    const bloco = ev.target.closest("[data-ag]");
    if (bloco) { abreCartaoAg(bloco.getAttribute("data-ag")); return; }
    const slot = ev.target.closest(".ag-slot");
    if (!slot) return;
    const pista = slot.closest(".ag-pista");
    const [dia, prof] = String(pista.getAttribute("data-vaga")).split("|");
    abreNovoAg(dia, prof, +slot.getAttribute("data-min"));
  });
}

/* ---------- listas de retorno ----------
   A fila sai de uma conta simples: pega o último atendimento de cada
   paciente, soma o intervalo do procedimento e compara com hoje. O cálculo
   roda só quando alguém manda recalcular, e o resultado fica guardado,
   porque varrer o histórico inteiro a cada abertura de tela gastaria a
   cota de leitura do banco à toa. */

const RET_PADRAO = 6;
let retAba = "venc";

async function carregaRet() {
  if (estado.retCarregado) return;
  estado.retCarregado = true;
  onSnapshot(collection(db, "retornos"), snap => {
    estado.ret = snap.docs.map(d => d.data()).filter(Boolean);
    if (!$("v-ret").hidden) renderRet();
  }, () => { estado.ret = []; });
  onSnapshot(doc(db, "config", "retornos"), d => {
    estado.retRegras = d.exists() ? (d.data() || {}) : {};
    if (!$("v-ret").hidden) renderRet();
  }, () => { estado.retRegras = {}; });
}

const regrasRet = () => (estado.retRegras?.regras) || {};
const padraoRet = () => Number(estado.retRegras?.padrao) || RET_PADRAO;

function mesesDoProc(proc) {
  const n = normaliza(proc || "");
  const r = regrasRet();
  for (const k of Object.keys(r)) if (n && n.includes(normaliza(k))) return Number(r[k]) || padraoRet();
  return padraoRet();
}

function venceEm(dataIso, proc) {
  const d = new Date(dataIso + "T12:00:00");
  d.setMonth(d.getMonth() + mesesDoProc(proc));
  return d.toISOString().slice(0, 10);
}

/* varre o histórico e remonta a fila */
async function recalculaRetornos() {
  const av = $("rcAviso");
  av.textContent = "Lendo o histórico...";
  try {
    const snap = await getDocs(collection(db, "consultas"));
    const hoje = hojeIso();
    const novos = [];
    snap.forEach(dd => {
      const c = dd.data();
      const feitos = (c.itens || []).filter(x =>
        x.situacao === "finalizada" || x.situacao === "atendida" || x.situacao === "compareceu");
      if (!feitos.length) return;
      feitos.sort((a, b) => String(b.data).localeCompare(String(a.data)));
      const ult = feitos[0];
      if (ult.data > hoje) return;                     /* ainda vai acontecer */
      const vence = venceEm(ult.data, ult.proc);
      novos.push({
        id: "ret-" + c.chave, chave: c.chave, nome: c.nome, cpf: soDigitos(c.cpf),
        telefone: "", ultima: ult.data, proc: ult.proc || "",
        meses: mesesDoProc(ult.proc), vence,
        atrasoDias: Math.round((new Date(hoje) - new Date(vence)) / 86400000),
      });
    });
    av.textContent = `Gravando ${novos.length} pacientes na fila...`;
    const antes = new Map((estado.ret || []).map(x => [x.id, x]));
    let lote = writeBatch(db), n = 0;
    for (const x of novos) {
      const a = antes.get(x.id);
      /* quem já foi contatado depois do vencimento continua contatado */
      const manter = a && a.contatoEm && String(a.contatoEm).slice(0, 10) >= x.vence;
      lote.set(doc(db, "retornos", x.id), { ...x,
        situacao: manter ? "contatado" : "pendente",
        contatoEm: manter ? a.contatoEm : "", contatoPor: manter ? a.contatoPor : "",
        em: new Date().toISOString() });
      if (++n >= 400) { await lote.commit(); lote = writeBatch(db); n = 0; }
    }
    if (n) await lote.commit();
    await registra("Fila de retorno recalculada", "", `${novos.length} pacientes`);
    av.textContent = `Fila refeita: ${novos.length} pacientes.`;
    toast("Fila de retorno atualizada");
  } catch (e) { av.textContent = "Não consegui recalcular: " + e.message; }
}

function renderRet() {
  const todos = estado.ret || [];
  const hoje = hojeIso();
  const emTrinta = new Date(); emTrinta.setDate(emTrinta.getDate() + 30);
  const lim30 = emTrinta.toISOString().slice(0, 10);

  const venc = todos.filter(x => (x.situacao || "pendente") === "pendente" && x.vence <= hoje);
  const prox = todos.filter(x => (x.situacao || "pendente") === "pendente" && x.vence > hoje && x.vence <= lim30);
  const feitos = todos.filter(x => x.situacao === "contatado");

  $("retConfig").hidden = !(estado.admin || estado.dono);
  $("retTiles").innerHTML =
    tile("Vencidos", venc.length || "—", "passaram do prazo de voltar", "destaque", venc.length ? "crit" : "ok") +
    tile("Próximos 30 dias", prox.length || "—", "vencem este mês", "", prox.length ? "warn" : "") +
    tile("Já contatados", feitos.length || "—", "fila trabalhada", "", feitos.length ? "ok" : "") +
    tile("Atraso médio", venc.length ? Math.round(venc.reduce((s, x) => s + (x.atrasoDias || 0), 0) / venc.length) + " dias" : "—",
      "entre os vencidos");

  if ($("rcPadrao")) $("rcPadrao").value = String(padraoRet());
  const r = regrasRet();
  $("tabRcRegras").innerHTML = Object.keys(r).length
    ? `<thead><tr><th>Procedimento</th><th>Volta a cada</th><th></th></tr></thead><tbody>` +
      Object.entries(r).map(([k, v]) => `<tr><td><strong>${esc(k)}</strong></td>` +
        `<td>${v} ${v == 1 ? "mês" : "meses"}</td>` +
        `<td class="acoes"><button class="btn-icone" data-rcdel="${esc(k)}">Remover</button></td></tr>`).join("") +
      `</tbody>`
    : `<tbody><tr><td><div class="vazio"><strong>Nenhuma regra por procedimento</strong>` +
      `Sem regra, todo mundo segue o padrão. Acrescente abaixo as que a clínica usa, como limpeza a cada 6 meses e manutenção de aparelho a cada mês.</div></td></tr></tbody>`;

  const procs = [...new Set(todos.map(x => x.proc).filter(Boolean))].sort();
  const sp = $("rtProc");
  if (sp) { const at = sp.value;
    sp.innerHTML = `<option value="">Todos os procedimentos</option>` +
      procs.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join("");
    sp.value = at; }

  ["rtVenc","rtProx","rtFeitos"].forEach(id => {
    const b = $(id); if (b) b.setAttribute("aria-selected",
      String(id === (retAba === "venc" ? "rtVenc" : retAba === "prox" ? "rtProx" : "rtFeitos")));
  });

  let itens = retAba === "venc" ? venc : retAba === "prox" ? prox : feitos;
  const q = normaliza($("rtBusca").value.trim()), qd = soDigitos($("rtBusca").value);
  const fp = $("rtProc").value;
  if (fp) itens = itens.filter(x => x.proc === fp);
  if (q || qd.length >= 3) itens = itens.filter(x =>
    (q && normaliza(x.nome).includes(q)) || (qd.length >= 3 && soDigitos(x.telefone).includes(qd)));
  itens.sort((a, b) => (b.atrasoDias || 0) - (a.atrasoDias || 0));

  $("retSub").textContent = `${itens.length.toLocaleString("pt-BR")} pacientes`;
  const t = $("tabRet");
  if (!todos.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Fila ainda não calculada</strong>` +
      `Ajuste os intervalos acima e clique em Recalcular a fila. O sistema varre o histórico de atendimentos e monta a lista.</div></td></tr></tbody>`;
    return;
  }
  if (!itens.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada nesta aba</strong>Troque de aba ou tire os filtros.</div></td></tr></tbody>`;
    return;
  }
  const mostra = itens.slice(0, 250);
  t.innerHTML = `<thead><tr><th>Paciente</th><th>Último atendimento</th><th>Procedimento</th>` +
    `<th>Prazo</th><th>Contato</th><th></th></tr></thead><tbody>` +
    mostra.map(x => `<tr><td><a class="nome-link" href="#p-${encodeURIComponent(x.chave)}" ` +
      `data-abrepessoa="${esc(x.chave)}">${esc(x.nome)}</a></td>` +
      `<td>${dataBr(x.ultima)}</td><td>${esc(x.proc) || "—"}</td>` +
      `<td class="${x.atrasoDias > 0 ? "crit" : ""}">` +
      (x.atrasoDias > 0 ? `vencido há ${x.atrasoDias} dias` : `vence em ${dataBr(x.vence)}`) + `</td>` +
      `<td>${x.situacao === "contatado"
        ? `<span class="selo ok">${dataBr(String(x.contatoEm).slice(0, 10))}</span><br><span class="sub">${esc(x.contatoPor) || ""}</span>`
        : `<span class="selo warn">a contatar</span>`}</td>` +
      `<td class="acoes"><button class="btn-icone" data-retmsg="${esc(x.id)}">Mensagem</button></td></tr>`).join("") +
    (itens.length > mostra.length
      ? `<tr><td colspan="6"><span class="sub">Mostrando os 250 mais atrasados de ${itens.length}.</span></td></tr>` : "") +
    `</tbody>`;
}

/* ---------- painel de mensagem ---------- */
const MODELOS_RET = {
  retorno: ["Retorno de manutenção",
    "Oi, {nome}! Aqui é da Altamed Odontologia. Vi que sua última consulta foi em {ultima} e já passou do tempo de retorno. Quer que eu reserve um horário para você esta semana?"],
  limpeza: ["Limpeza do ano",
    "Oi, {nome}! Aqui é da Altamed Odontologia. Sua limpeza deste ano ainda está disponível. Quer agendar? Tenho horário esta semana."],
  orcamento: ["Orçamento parado",
    "Oi, {nome}! Aqui é da Altamed Odontologia. Seu orçamento continua guardado aqui. Quer conversar sobre ele ou tirar alguma dúvida?"],
};

function abrePainelMsg(id) {
  const x = (estado.ret || []).find(a => a.id === id);
  const pop = $("retPop");
  if (!x) { pop.hidden = true; return; }
  const zap = soDigitos(x.telefone) || soDigitos((pessoasConhecidas().get(x.chave) || {}).telefone);
  const monta = chave => MODELOS_RET[chave][1]
    .replace("{nome}", String(x.nome || "").split(" ")[0])
    .replace("{ultima}", dataBr(x.ultima));
  pop.hidden = false;
  pop.innerHTML =
    `<div class="ag-pop-topo" style="background:#2E86C8">` +
    `<div><h3>${esc(x.nome)}</h3>` +
    `<p>Último atendimento em ${dataBr(x.ultima)}${x.proc ? " · " + esc(x.proc) : ""}</p>` +
    `<p>${x.atrasoDias > 0 ? "Vencido há " + x.atrasoDias + " dias" : "Vence em " + dataBr(x.vence)}</p></div>` +
    `<button class="ag-x" id="retFechar" aria-label="Fechar">✕</button></div>` +
    `<div class="ag-pop-corpo">` +
    `<div class="campo"><label for="rpModelo">Modelo</label><select id="rpModelo">` +
    Object.entries(MODELOS_RET).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("") +
    `</select></div>` +
    `<div class="campo"><label for="rpTexto">Mensagem</label>` +
    `<textarea id="rpTexto" rows="5">${esc(monta("retorno"))}</textarea></div>` +
    (zap
      ? `<a class="btn-zap" id="rpAbrir" href="https://wa.me/55${zap.replace(/^55/, "")}?text=${encodeURIComponent(monta("retorno"))}" ` +
        `target="_blank" rel="noopener">Abrir no WhatsApp</a>`
      : `<p class="sub">Sem telefone no cadastro. Complete em Pacientes, Cadastro.</p>`) +
    `<div class="linha-form" style="margin-top:4px">` +
    `<button class="btn" id="rpMarcar">${x.situacao === "contatado" ? "Desfazer contato" : "Marcar como contatada"}</button>` +
    `<a class="btn-icone" href="#p-${encodeURIComponent(x.chave)}" data-abrepessoa="${esc(x.chave)}">Abrir ficha</a>` +
    `</div></div>`;

  const atualiza = () => {
    const txt = monta($("rpModelo").value);
    $("rpTexto").value = txt;
    if ($("rpAbrir")) $("rpAbrir").href =
      `https://wa.me/55${zap.replace(/^55/, "")}?text=${encodeURIComponent(txt)}`;
  };
  $("rpModelo").onchange = atualiza;
  $("rpTexto").oninput = () => { if ($("rpAbrir")) $("rpAbrir").href =
    `https://wa.me/55${zap.replace(/^55/, "")}?text=${encodeURIComponent($("rpTexto").value)}`; };
  $("retFechar").onclick = () => { pop.hidden = true; };
  $("rpMarcar").onclick = async () => {
    const feito = x.situacao === "contatado";
    await updateDoc(doc(db, "retornos", id), feito
      ? { situacao: "pendente", contatoEm: "", contatoPor: "" }
      : { situacao: "contatado", contatoEm: new Date().toISOString(), contatoPor: estado.nome || estado.email });
    if (!feito) await registraFicha(x, $("rpTexto").value);
    toast(feito ? "Contato desfeito" : "Contato registrado");
    pop.hidden = true;
  };
}

/* guarda o contato também na ficha da pessoa, para o histórico não ficar
   só na fila, que é refeita a cada recálculo */
async function registraFicha(x, texto) {
  try {
    const f = fichaDe(x.chave) || {};
    const inter = [...(f.interacoes || []), {
      canal: "WhatsApp", texto: String(texto || "").slice(0, 400),
      em: new Date().toISOString(), por: estado.email, porNome: estado.nome || estado.email }].slice(-80);
    await setDoc(doc(db, "contatos", x.chave), {
      chave: x.chave, cpf: soDigitos(x.cpf), nome: x.nome, telefone: x.telefone || "",
      ...f, interacoes: inter, em: new Date().toISOString(), por: estado.email, porNome: estado.nome });
  } catch (e) { /* o contato já foi marcado na fila; a ficha é um extra */ }
}

function ligaExtras() {
  $("trSalvar").onclick = salvaTarefa;
  ["tqQuem", "tqSit"].forEach(id => { const e = $(id); if (e) e.onchange = renderTarefas; });
  ["adData", "adProf", "adBusca"].forEach(id => { const e = $(id); if (e) e.oninput = e.onchange = renderAgd; });
  ["rtBusca", "rtProc"].forEach(id => { const e = $(id); if (e) e.oninput = e.onchange = renderRet; });
  const abas = { rtVenc: "venc", rtProx: "prox", rtFeitos: "feitos" };
  Object.entries(abas).forEach(([id, v]) => { const b = $(id); if (b) b.onclick = () => { retAba = v; renderRet(); }; });
  if ($("rcRecalc")) $("rcRecalc").onclick = recalculaRetornos;
  if ($("rcPadrao")) $("rcPadrao").onchange = async () => {
    await setDoc(doc(db, "config", "retornos"),
      { padrao: +$("rcPadrao").value, regras: regrasRet(), em: new Date().toISOString() });
    $("rcAviso").textContent = "Padrão alterado. Recalcule a fila para valer.";
  };
  if ($("rcAdd")) $("rcAdd").onclick = async () => {
    const nome = $("rcProc").value.trim();
    if (!nome) { $("rcAviso").textContent = "Escreva o nome do procedimento."; return; }
    const r = { ...regrasRet(), [nome]: +$("rcMeses").value };
    await setDoc(doc(db, "config", "retornos"), { padrao: padraoRet(), regras: r, em: new Date().toISOString() });
    $("rcProc").value = "";
    $("rcAviso").textContent = "Regra guardada. Recalcule a fila para valer.";
  };

  document.body.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    /* adendo: abre e fecha pelo estado guardado, e redesenha a ficha. Assim o
       formulário continua aberto quando o banco manda uma atualização. */
    const abread = b.getAttribute("data-evabread");
    if (abread) {
      ADENDO_ABERTO.id = ADENDO_ABERTO.id === abread ? "" : abread;
      renderFichaAberta();
      if (ADENDO_ABERTO.id) $("evAd-" + ADENDO_ABERTO.id)?.focus();
      return;
    }
    const adfecha = b.getAttribute("data-evadfecha");
    if (adfecha) {
      if (ADENDO_ABERTO.id === adfecha) ADENDO_ABERTO.id = "";
      renderFichaAberta();
      document.querySelector(`[data-evabread="${adfecha}"]`)?.focus();
      return;
    }
    const lok = b.getAttribute("data-lembok");
    if (lok) { await mexeLembrete(lok, "feito"); return; }
    const lad = b.getAttribute("data-lembadia");
    if (lad) { await mexeLembrete(lad, "adiar"); return; }
    const tk = b.getAttribute("data-tarok");
    if (tk) {
      const x = (estado.tar || []).find(t => t.id === tk);
      if (!x) return;
      await updateDoc(doc(db, "tarefas", tk),
        { situacao: x.situacao === "feita" ? "aberta" : "feita", ...assina() });
      return;
    }
    const asim = b.getAttribute("data-apsim");
    if (asim) { await decideValor(asim, true); return; }
    const anao = b.getAttribute("data-apnao");
    if (anao) { await decideValor(anao, false); return; }
    const apd = b.getAttribute("data-apdel");
    if (apd !== null && apd !== undefined) {
      await gravaAprov(aprovadores().filter((_, i) => i !== +apd)); return; }
    const td = b.getAttribute("data-tardel");
    if (td) {
      if (!estado.admin) { toast("Só quem tem senha de gestão remove"); return; }
      await deleteDoc(doc(db, "tarefas", td));
      await registra("Tarefa removida", td, "");
      return;
    }
    const be = b.getAttribute("data-baseedit");
    if (be) {
      if (!(estado.admin || estado.dono)) { toast("Só quem tem senha de gestão edita cadastro"); return; }
      estado.baseEdit = be; renderBase();
      const campo = document.querySelector('tr.editando input[data-campo="nome"]');
      if (campo) campo.focus();
      return;
    }
    if (b.getAttribute("data-basecancela")) { estado.baseEdit = null; renderBase(); return; }
    const bs = b.getAttribute("data-basesalva");
    if (bs) {
      const linha = b.closest("tr");
      const peg = c => (linha.querySelector(`input[data-campo="${c}"]`) || {}).value || "";
      const nome = peg("nome").trim();
      if (!nome) { toast("O nome não pode ficar vazio"); return; }
      const idade = parseInt(peg("idade"), 10);
      await updateDoc(doc(db, "cadastro", bs), {
        nome, cpf: soDigitos(peg("cpf")), telefone: peg("telefone").trim(),
        idade: Number.isFinite(idade) ? idade : null,
        editadoPor: estado.email, editadoEm: new Date().toISOString()
      });
      await registra("Cadastro de paciente editado", bs, nome);
      estado.baseEdit = null;
      toast("Cadastro atualizado");
      return;
    }
    const bd = b.getAttribute("data-basedel");
    if (bd) {
      if (!(estado.admin || estado.dono)) { toast("Só quem tem senha de gestão apaga cadastro"); return; }
      /* dois toques: o primeiro pergunta, o segundo apaga. Evita sumir com
         um paciente por um clique errado na lista. */
      if (b.dataset.confirmar !== "1") {
        b.dataset.confirmar = "1";
        b.textContent = "Confirmar";
        b.classList.add("perigo");
        setTimeout(() => { if (b.isConnected && b.dataset.confirmar === "1") {
          b.dataset.confirmar = ""; b.textContent = "Apagar"; b.classList.remove("perigo"); } }, 5000);
        return;
      }
      const alvo = (estado.base || []).find(x => x.id === bd);
      await deleteDoc(doc(db, "cadastro", bd));
      await registra("Cadastro de paciente apagado", bd, alvo ? alvo.nome : "");
      toast("Cadastro apagado");
      return;
    }
    const pd = b.getAttribute("data-procdel");
    if (pd) {
      if (!(estado.admin || estado.dono)) { toast("Só quem tem senha de gestão apaga procedimento"); return; }
      if (b.dataset.confirmar !== "1") {
        b.dataset.confirmar = "1"; b.textContent = "Confirmar"; b.classList.add("perigo");
        setTimeout(() => { if (b.isConnected && b.dataset.confirmar === "1") {
          b.dataset.confirmar = ""; b.textContent = "Apagar"; b.classList.remove("perigo"); } }, 5000);
        return;
      }
      await deleteDoc(doc(db, "procedimentos", pd));
      await registra("Procedimento apagado", pd, "");
      toast("Procedimento apagado");
      return;
    }
    const rm = b.getAttribute("data-retmsg");
    if (rm) { abrePainelMsg(rm); return; }
    const tpd = b.getAttribute("data-tpdel");
    if (tpd) { await deleteDoc(doc(db, "catalogo", tpd));
      await registra("Procedimento removido da tabela", "", tpd); return; }
    const cd = b.getAttribute("data-cmdel");
    if (cd) { await deleteDoc(doc(db, "comissoes", cd));
      await registra("Comissão apagada", "", cd); return; }
    const pcd = b.getAttribute("data-pcdel");
    if (pcd) { const pd = { ...(cfgCom().porDentista || {}) }; delete pd[pcd];
      await gravaPct({ porDentista: pd }); return; }
    const ped = b.getAttribute("data-pcexdel");
    if (ped !== null && ped !== undefined) {
      const ex = (cfgCom().excecoes || []).filter((_, i) => i !== +ped);
      await gravaPct({ excecoes: ex }); return; }
    const rd = b.getAttribute("data-rcdel");
    if (rd) {
      const r = { ...regrasRet() }; delete r[rd];
      await setDoc(doc(db, "config", "retornos"), { padrao: padraoRet(), regras: r, em: new Date().toISOString() });
      $("rcAviso").textContent = "Regra removida. Recalcule a fila para valer.";
    }
  });
}

/* ===================== cadastro de pacientes =====================
   A base inteira exportada do Simples Dental. Antes, a Ficha do paciente
   só conhecia quem tivesse aparecido numa planilha de limpeza, de débito
   ou de recuperação. Com a base carregada ela reconhece qualquer pessoa
   da clínica, e o CPF vira a chave que liga tudo o mais. */

async function carregaBase() {
  if (estado.baseCarregado) return;
  estado.baseCarregado = true;
  carregaLimpezas();
  onSnapshot(collection(db, "cadastro"), snap => {
    /* o id do DOCUMENTO é a verdade. Medido: um cadastro gravado sem o campo
       "id" virava candidato com pid vazio, e clicar em "Usar este cadastro"
       não ligava o atendimento a ninguém. Os dois caminhos de escrita de hoje
       gravam esse campo; isto é defesa para qualquer documento que não grave. */
    estado.base = snap.docs.map(d => ({ ...d.data(), id: d.id })).filter(Boolean);
    estado.basePronta = true;   /* chegou, ainda que venha vazia */
    estado.baseErro = "";
    if (!$("v-base").hidden) renderBase();
    if (!$("v-ficha").hidden) renderFicha();
  }, e => {
    estado.baseErro = (e && e.message) || "erro ao ler o cadastro";
    toast("Não consegui ler o cadastro de pacientes");
  });
}

/* quem é associado do Vida Mais. Casa primeiro por CPF, que é a chave boa,
   e cai para o nome normalizado quando o cadastro não tem CPF. É o mesmo
   critério do controle de limpezas, para os dois números baterem. */
function conjuntoVMB() {
  const porCpf = new Set(), porNome = new Set();
  (estado.lim || []).forEach(c => (c.membros || []).forEach(m => {
    const d = soDigitos(m.cpf); if (d) porCpf.add(d);
    const n = normaliza(m.nome); if (n) porNome.add(n);
  }));
  return { porCpf, porNome };
}
const ehVMB = (v, x) => {
  const d = soDigitos(x.cpf);
  return (d && v.porCpf.has(d)) || v.porNome.has(normaliza(x.nome));
};

function renderBase() {
  const b = estado.base || [];
  const vmb = conjuntoVMB();
  const noPlano = b.filter(x => ehVMB(vmb, x)).length;
  const semCpf = b.filter(x => !soDigitos(x.cpf)).length;
  const semCel = b.filter(x => !soDigitos(x.telefone)).length;
  const semIdade = b.filter(x => !x.idade).length;
  $("baseTiles").innerHTML =
    tile("Pacientes", b.length ? b.length.toLocaleString("pt-BR") : "—", "cadastrados na clínica", "destaque") +
    tile("Vida Mais Benefícios", noPlano ? noPlano.toLocaleString("pt-BR") : "—",
         b.length ? (100 * noPlano / b.length).toFixed(0) + "% da base" : "", "", noPlano ? "ok" : "") +
    tile("Sem CPF", semCpf ? semCpf.toLocaleString("pt-BR") : "—",
         b.length ? (100 * semCpf / b.length).toFixed(0) + "% da base" : "", "", semCpf ? "crit" : "") +
    tile("Sem celular", semCel ? semCel.toLocaleString("pt-BR") : "—", "não dá para contatar", "", semCel ? "warn" : "") +
    tile("Sem idade", semIdade ? semIdade.toLocaleString("pt-BR") : "—", "cadastro incompleto");

  /* ENTREGA 1: cadastro inicial, com o nome como único campo obrigatório.
     É o que permite a recepção CADASTRAR na hora, sem CPF em mãos, e completar
     depois no mesmo paciente. Não abre prontuário: nesta versão o cartão do
     atendimento mostra só dados cadastrais, porque a leitura clínica ainda é por
     nome e abriria o histórico de outra pessoa com o mesmo nome. */
  const cx = $("baseNovoBox");
  if (cx) {
    cx.innerHTML =
      `<div class="linha-form">` +
      `<div class="campo"><label for="bnNome">Nome do paciente</label>` +
      `<input id="bnNome" placeholder="obrigatório" autocomplete="off"></div>` +
      `<div class="campo"><label for="bnTel">Telefone</label><input id="bnTel" placeholder="com DDD" autocomplete="off"></div>` +
      `<div class="campo"><label for="bnCpf">CPF</label><input id="bnCpf" placeholder="pode ficar em branco" autocomplete="off"></div>` +
      `<div class="campo"><label for="bnIdade">Idade</label><input id="bnIdade" placeholder="opcional" autocomplete="off"></div>` +
      `<div class="campo campo-botao"><button class="btn" id="bnSalvar">Cadastrar paciente</button></div></div>` +
      `<p class="sub" id="bnAviso">Só o nome é obrigatório. CPF, telefone e idade podem ser preenchidos depois, no mesmo cadastro.</p>`;
    $("bnSalvar").onclick = async () => {
      const bt = $("bnSalvar"); bt.disabled = true;
      const r = await criaPacienteInicial({
        nome: $("bnNome").value, telefone: $("bnTel").value,
        cpf: $("bnCpf").value, idade: $("bnIdade").value
      }).catch(e => ({ ok: false, motivo: e.message }));
      bt.disabled = false;
      if (!r.ok) { $("bnAviso").textContent = "Não consegui cadastrar: " + r.motivo; return; }
      ["bnNome", "bnTel", "bnCpf", "bnIdade"].forEach(i => { if ($(i)) $(i).value = ""; });
      $("bnAviso").textContent = "Paciente cadastrado. Ele já pode ser agendado.";
      toast("Paciente cadastrado");
    };
  }

  const t = $("tabBase");
  if (!b.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Cadastro vazio</strong>` +
      `Use o cadastro inicial acima para cadastrar um paciente, ou importe a listagem do Simples Dental pela aba Configurações, em Importar dados.</div></td></tr></tbody>`;
    $("baseSub").textContent = "";
    return;
  }
  const q = normaliza($("bqBusca").value.trim());
  const qd = soDigitos($("bqBusca").value);
  const ff = $("bqFalta").value;
  let itens = b.slice();
  if (ff === "vmb") itens = itens.filter(x => ehVMB(vmb, x));
  else if (ff === "fora") itens = itens.filter(x => !ehVMB(vmb, x));
  else if (ff === "semcpf") itens = itens.filter(x => !soDigitos(x.cpf));
  else if (ff === "semcel") itens = itens.filter(x => !soDigitos(x.telefone));
  else if (ff === "semidade") itens = itens.filter(x => !x.idade);
  if (q || qd.length >= 3) itens = itens.filter(x => (q && normaliza(x.nome).includes(q)) ||
    (qd.length >= 3 && (soDigitos(x.cpf).includes(qd) || soDigitos(x.telefone).includes(qd))));
  itens.sort((a, c) => String(a.nome).localeCompare(String(c.nome), "pt-BR"));

  $("baseSub").textContent = `${itens.length.toLocaleString("pt-BR")} de ${b.length.toLocaleString("pt-BR")} pacientes`;
  const mostra = itens.slice(0, 300);
  /* a base vem do Simples Dental como está lá, e lá entram linhas que não
     são paciente: recado de agenda, aviso de horário, teste. Por isso a
     gestão apaga registro a registro aqui, com confirmação em dois toques. */
  const podeMexer = estado.admin || estado.dono;
  /* a linha em edição vira formulário no lugar, sem abrir janela: a pessoa
     corrige o CPF que falta, o nome escrito errado e segue para a próxima */
  const linhaEdicao = x => `<tr class="editando">` +
    `<td><input class="ed" data-campo="nome" value="${esc(x.nome).replace(/"/g, "&quot;")}" aria-label="Nome do paciente"></td>` +
    `<td><input class="ed curta" data-campo="idade" inputmode="numeric" value="${x.idade || ""}" aria-label="Idade"></td>` +
    `<td><input class="ed" data-campo="cpf" inputmode="numeric" value="${soDigitos(x.cpf)}" aria-label="CPF"></td>` +
    `<td><input class="ed" data-campo="telefone" value="${esc(x.telefone).replace(/"/g, "&quot;")}" aria-label="Celular"></td>` +
    `<td><button class="btn-icone ok" data-basesalva="${esc(x.id)}">Salvar</button> ` +
    `<button class="btn-icone" data-basecancela="1">Cancelar</button></td></tr>`;

  const ICO_ZAP = `<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.7 15l-1.2 4.3 4.4-1.2A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-2.6.7.7-2.5-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.1-.2 0-.4.1-.5l.4-.5c.1-.2.2-.3.3-.5v-.5l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4 5.3 5.3 0 0 0 3.2.7 2.6 2.6 0 0 0 1.7-1.2 2.1 2.1 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3Z"/></svg>`;
  const ICO_LAPIS = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M3 17.2V21h3.8L17.9 9.9l-3.8-3.8L3 17.2ZM20.7 7.1a1 1 0 0 0 0-1.4l-2.4-2.4a1 1 0 0 0-1.4 0l-1.8 1.8 3.8 3.8 1.8-1.8Z"/></svg>`;
  const ICO_ABRIR = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M14 3v2h3.6l-7.8 7.8 1.4 1.4L19 6.4V10h2V3h-7ZM5 5h5V3H3v18h18v-7h-2v5H5V5Z"/></svg>`;
  const zapDe = t => { const d = soDigitos(t); return d ? "https://wa.me/55" + d.replace(/^55/, "") : ""; };

  const linhaNormal = x => {
    /* IDENTIDADE: cada linha desta lista É um cadastro, com id próprio, então
       o link abre ESSE cadastro. Antes o link usava a chave antiga (CPF ou
       nome): duas pessoas com o mesmo nome e sem CPF tinham linhas diferentes
       apontando para o mesmo lugar. */
    const ch = x.id ? "pid:" + x.id : chaveDe(x.cpf, x.nome);
    const zap = zapDe(x.telefone);
    /* a coluna do nome fica presa à esquerda na tela estreita: é o que
       identifica a linha, e sem ela os botões de WhatsApp e de editar ficam
       visíveis sobre uma linha que a pessoa não sabe de quem é */
    return `<tr><td class="col-nome">` +
      `<a class="nome-link" href="#p-${encodeURIComponent(ch)}" data-abrepessoa="${esc(ch)}">${esc(x.nome)}</a>` +
      (ehVMB(vmb, x) ? ` <span class="selo vmb" title="Associado do Vida Mais Benefícios">V+B</span>` : "") +
      `</td>` +
      `<td>${x.idade ? x.idade + " anos" : "—"}</td>` +
      `<td class="${soDigitos(x.cpf) ? "" : "crit"}">${soDigitos(x.cpf) || "sem CPF"}</td>` +
      `<td>${esc(x.telefone) || "—"}</td>` +
      `<td class="acoes">` +
      (zap ? `<a class="btn-icone zap" href="${zap}" target="_blank" rel="noopener" title="Abrir conversa no WhatsApp" aria-label="WhatsApp de ${esc(x.nome)}">${ICO_ZAP}</a> ` : "") +
      (podeMexer ? `<button class="btn-icone" data-baseedit="${esc(x.id)}" title="Editar cadastro" aria-label="Editar ${esc(x.nome)}">${ICO_LAPIS}</button> ` : "") +
      `<a class="btn-icone" href="#p-${encodeURIComponent(ch)}" target="_blank" rel="noopener" title="Abrir a ficha numa guia nova" aria-label="Abrir ficha de ${esc(x.nome)} em nova guia">${ICO_ABRIR}</a>` +
      (podeMexer ? ` <button class="btn-icone" data-basedel="${esc(x.id)}" title="Apagar cadastro" aria-label="Apagar ${esc(x.nome)}">Apagar</button>` : "") +
      `</td></tr>`;
  };

  t.innerHTML = `<thead><tr><th class="col-nome">Paciente</th><th>Idade</th><th>CPF</th><th>Celular</th><th></th></tr></thead><tbody>` +
    mostra.map(x => (podeMexer && estado.baseEdit === x.id) ? linhaEdicao(x) : linhaNormal(x)).join("") +
    (itens.length > mostra.length
      ? `<tr><td colspan="5"><span class="sub">Mostrando os primeiros ${mostra.length}. Refine a busca para ver o resto.</span></td></tr>`
      : "") + "</tbody>";
}

/* lê a listagem exportada do Simples Dental. Aceita a planilha como ela
   sai de lá, com Paciente, Prontuário, Idade, Documento e Celular, e
   também uma planilha só com NOME e CPF. */
/* marca curta e estável do próprio registro, para separar homônimos sem CPF.
   Não é identidade: é só o que distingue duas linhas do mesmo nome. */
function marcaDoRegistro(nome, telefone, idade) {
  const base = slug(nome) + "|" + soDigitos(telefone) + "|" + String(idade || "");
  let h = 2166136261;
  for (let i = 0; i < base.length; i++) { h ^= base.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36).slice(0, 7);
}

function extraiBase(wb) {
  const achados = {};
  const colisoes = [];
  wb.SheetNames.forEach(nome => {
    const linhas = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, defval: null, blankrows: false });
    let hi = -1;
    for (let i = 0; i < Math.min(linhas.length, 20); i++) {
      const txt = normaliza((linhas[i] || []).join("|"));
      if (txt.includes("PACIENTE") || txt.includes("NOME")) { hi = i; break; }
    }
    if (hi < 0) return;
    const cab = (linhas[hi] || []).map(x => normaliza(x));
    const ix = (...chaves) => cab.findIndex(c => c && chaves.some(k => c.includes(k)));
    const iNome = ix("PACIENTE", "NOME");
    const iDoc = ix("DOCUMENTO", "CPF");
    const iCel = ix("CELULAR", "TELEFONE", "FONE");
    const iIdade = ix("IDADE");
    const iPront = ix("PRONTUARIO");
    if (iNome < 0) return;
    for (let i = hi + 1; i < linhas.length; i++) {
      const L = linhas[i] || [];
      const nm = String(L[iNome] ?? "").trim();
      if (!nm) continue;
      const cpf = iDoc >= 0 ? soDigitos(L[iDoc]) : "";
      const m = iIdade >= 0 ? String(L[iIdade] ?? "").match(/(\d+)/) : null;
      const tel = iCel >= 0 ? soDigitos(L[iCel]) : "";
      const pront = iPront >= 0 ? String(L[iPront] ?? "").trim() : "";
      /* IDENTIDADE NA IMPORTAÇÃO.
         O id saía de `"n-" + slug(nome)` quando não havia CPF. Como `achados` é
         indexado por esse id, duas pessoas de mesmo nome sem CPF colidiam
         DENTRO DO PRÓPRIO ARQUIVO: a segunda linha substituía a primeira antes
         de qualquer gravação, e no banco as duas viravam um cadastro só. Agora
         que o `pid` é a espinha do prontuário, isso não duplicaria linha, e sim
         FUNDIRIA dois pacientes e o histórico clínico dos dois.
         Ordem de escolha do id, da chave mais estável para a menos estável:
           1. CPF, que identifica a pessoa;
           2. o número de prontuário do Simples Dental, que é o id de lá e se
              mantém igual quando o mesmo arquivo é importado de novo;
           3. nome mais uma marca do próprio registro (telefone e idade), que
              separa homônimos e continua estável entre importações.
         Se ainda assim duas linhas caírem no mesmo id, a segunda ganha sufixo
         próprio: nenhuma linha é descartada em silêncio. */
      let id = cpf ? "cpf-" + cpf
        : pront ? "sd-" + slug(pront).slice(0, 40)
        : "n-" + slug(nm).slice(0, 48) + "-" + marcaDoRegistro(nm, tel, m ? m[1] : "");
      if (achados[id]) {
        colisoes.push({ id, nome: nm, antes: achados[id].nome });
        let k = 2;
        while (achados[id + "-" + k]) k++;
        id = id + "-" + k;
      }
      achados[id] = {
        id, nome: nm, cpf,
        telefone: tel,
        idade: m ? parseInt(m[1], 10) : null,
        prontuario: pront,
        origem: "listagem do Simples Dental"
      };
    }
  });
  if (colisoes.length) {
    console.warn("importação: " + colisoes.length +
      " linha(s) de mesmo nome caíram na mesma chave e receberam id próprio");
    /* não enumerável, para não virar um registro falso em Object.values */
    Object.defineProperty(achados, "__colisoes", { value: colisoes.length });
  }
  return achados;
}

/* enquanto for `true`, a importação de cadastro lê e confere, mas não grava.
   A chave fica aqui, num lugar só, para a correção definitiva desligá-la junto
   com o casamento por correspondência confiável. */
const IMPORTACAO_CADASTRO_SUSPENSA = true;

async function gravaBase(lista) {
  const btn = $("impBaOk");
  if (IMPORTACAO_CADASTRO_SUSPENSA) {
    toast("A gravação da importação de cadastro está suspensa nesta versão. Nada foi gravado.");
    if (btn) { btn.disabled = true; btn.textContent = "Suspenso nesta versão"; }
    return;
  }
  if (btn) { btn.disabled = true; btn.textContent = "Gravando..."; }
  /* A proteção abaixo compara cada linha com o cadastro que já existe. Esse
     cadastro é carregado sob demanda, e a tela de importação pode ser aberta
     sem ter passado por Pacientes: sem ele, a comparação não acontece e a
     importação grava por cima de quem já está lá. Então: carrega primeiro e,
     se não conseguir ler, NÃO importa. Recusar é o único lado seguro quando o
     erro possível é fundir dois pacientes. */
  carregaBase();
  const t0 = Date.now();
  while (!estado.basePronta && Date.now() - t0 < 12000) await new Promise(r => setTimeout(r, 200));
  if (!estado.basePronta) {
    toast("Não consegui ler o cadastro atual. A importação foi cancelada para não gravar por cima de ninguém.");
    if (btn) { btn.disabled = false; btn.textContent = "Tentar de novo"; }
    return;
  }
  try {
    let lote = writeBatch(db), n = 0, feitos = 0;
    const recusados = [];
    for (const x of lista) {
      /* NÃO SOBRESCREVER OUTRA PESSOA.
         Se já existe um cadastro com este id e o CPF gravado é diferente do
         CPF que está chegando, não é a mesma pessoa: gravar por cima
         trocaria o dono de todo o prontuário preso a este `pid`. A linha é
         recusada e aparece no aviso, para conferência humana. */
      const atual = (estado.base || []).find(b => b.id === x.id);
      const cpfAtual = soDigitos(atual && atual.cpf), cpfNovo = soDigitos(x.cpf);
      const outroCpf = !!cpfAtual && !!cpfNovo && cpfAtual !== cpfNovo;
      const outroNome = !!atual && slug(atual.nome || "") !== slug(x.nome || "");
      if (atual && (outroCpf || outroNome)) {
        recusados.push(x.nome + " (id " + x.id + ")");
        continue;
      }
      /* merge: o cadastro ganha campos fora da importação (etiquetas, ajustes
         feitos na tela) e um set inteiro os apagaria */
      lote.set(doc(db, "cadastro", x.id),
        { ...x, em: new Date().toISOString(), por: estado.email }, { merge: true });
      n++; feitos++;
      if (n >= 400) {
        await lote.commit(); lote = writeBatch(db); n = 0;
        if (btn) btn.textContent = `Gravando... ${feitos} de ${lista.length}`;
      }
    }
    if (n) await lote.commit();
    await registra("Cadastro de pacientes importado", "",
      `${feitos} pacientes` + (recusados.length ? `, ${recusados.length} recusados por conflito de CPF` : ""));
    toast(recusados.length
      ? `${feitos} pacientes gravados. ` + (recusados.length === 1
          ? "1 linha recusada: o cadastro com esse id é de outra pessoa."
          : `${recusados.length} linhas recusadas: o cadastro com esses ids é de outra pessoa.`) +
        " Confira antes de insistir."
      : `${feitos} pacientes no cadastro`);
    if (recusados.length) console.warn("importação recusou: " + recusados.join("; "));
    if (btn) { btn.textContent = "Gravado"; }
  } catch (e) {
    toast("Não consegui gravar o cadastro");
    if (btn) { btn.disabled = false; btn.textContent = "Tentar de novo"; }
  }
}

$("impBaArq") && ($("impBaArq").onchange = async () => {
  const alvo = $("impBaPreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const wb = await lerArquivo($("impBaArq"));
    const lista = Object.values(extraiBase(wb));
    if (!lista.length) {
      alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não reconheci o formato. ` +
        `Esperava uma coluna Paciente ou Nome, e de preferência Documento e Celular ao lado.</p>`;
      return;
    }
    const semCpf = lista.filter(x => !x.cpf).length;
    const semCel = lista.filter(x => !x.telefone).length;
    const semIdade = lista.filter(x => !x.idade).length;
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>Conferência</th><th class="n">Pacientes</th></tr></thead><tbody>` +
      `<tr><td class="nome-prof">Total na planilha</td><td class="n">${lista.length}</td></tr>` +
      `<tr><td class="nome-prof">Sem CPF</td><td class="n">${semCpf}</td></tr>` +
      `<tr><td class="nome-prof">Sem celular</td><td class="n">${semCel}</td></tr>` +
      `<tr><td class="nome-prof">Sem idade</td><td class="n">${semIdade}</td></tr>` +
      `</tbody></table></div>` +
      /* IMPORTAÇÃO DE CADASTRO SUSPENSA NESTA VERSÃO.
         A leitura e a conferência continuam, porque são úteis e não escrevem
         nada. A GRAVAÇÃO está desligada até existir o casamento por
         correspondência confiável: enquanto a identificação depender de nome,
         telefone, idade ou ordem da planilha, uma linha pode cair no cadastro
         de outra pessoa, e hoje é o `pid` desse cadastro que amarra prontuário,
         odontograma, alerta e lembretes. */
      `<p class="aviso-login" style="margin:12px 0"><strong>A gravação da ` +
      `importação está suspensa nesta versão.</strong> A conferência acima vale, ` +
      `e o arquivo não foi alterado. Nada será gravado porque a identificação de ` +
      `quem já tem cadastro ainda não é confiável o bastante: nome, telefone, ` +
      `idade e ordem da planilha não identificam uma pessoa, e gravar por ` +
      `suposição pode juntar o prontuário de dois pacientes. O cadastro manual e ` +
      `a Agenda continuam normais.</p>` +
      `<button class="btn-primario" id="impBaOk" disabled ` +
      `title="Suspenso nesta versão">Gravar ${lista.length} pacientes</button>`;
    /* o manipulador fica, e recusa, para o caso de alguém reativar o botão
       pelo inspetor do navegador */
    $("impBaOk").onclick = () => gravaBase(lista);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});

/* ===================== consultas do Simples Dental =====================
   Um documento por paciente, com a lista de atendimentos dele. Guardar
   assim, e não um documento por consulta, mantém a importação dentro do
   plano gratuito do Firebase: são 5 mil gravações em vez de 21 mil. */

const SIT_CONS = {
  agendada: ["Agendada", ""], confirmada: ["Confirmada", "ok"], finalizada: ["Finalizada", "ok"],
  atendida: ["Atendida", "ok"], compareceu: ["Compareceu", "ok"],
  faltou: ["Falta", "crit"], cancelada: ["Cancelada", "warn"], outra: ["Outra", ""]
};

async function carregaConsultas() {
  if (estado.consultasCarregado) return;
  estado.consultasCarregado = true;
  onSnapshot(collection(db, "consultas"), snap => {
    const m = {};
    /* o id do documento entra junto: é ele, e não a chave, que identifica o
       registro de origem na hora de conferir o vínculo do histórico antigo */
    snap.docs.forEach(d => { const x = d.data(); if (x && x.chave) m[x.chave] = { ...x, id: d.id }; });
    estado.consultas = m;
    if (!$("v-ficha").hidden) renderFichaAberta();
  }, () => { estado.consultas = {}; });
}

/* HISTÓRICO DE CONSULTAS — IDENTIDADE
   O histórico importado do Simples Dental está em chave de CPF ou de nome.
   O CPF identifica a pessoa quando um único cadastro o tem. A chave de nome
   é a mesma para todos os homônimos, então o que está nela NÃO é apresentado
   como sendo desta pessoa: vira pendência de conferência. Nada é copiado,
   mesclado ou apagado. */
/* O histórico ATUAL é o que está preso ao pid. O que veio do Simples Dental,
   inclusive o que está na chave de CPF, passou a aparecer na seção "Histórico
   legado", no fim da ficha, em leitura: assim o mesmo conteúdo não fica em
   dois lugares da mesma ficha com dois significados diferentes. */
function consultasDe(p) {
  const pid = pidClinico(p);
  if (pid && estado.consultas["pid:" + pid]) return estado.consultas["pid:" + pid];
  return null;
}
function consultasPendentes(p) {
  const n = "n:" + slug(p.nome || ""), nMin = chaveMinuscula(p.nome);
  const d = soDigitos(p.cpf);
  const x = estado.consultas[n] || estado.consultas[nMin] ||
    (d && cadastrosComOCpf(p) > 1 ? estado.consultas[d] : null);
  if (!x) return null;
  return { quantos: (x.itens || []).length, cadastros: cadastrosNaChaveDeNome(p) };
}

/* ---------- evolução clínica ----------
   É o prontuário: o texto que o profissional escreve depois de cada
   atendimento. O Código de Ética Odontológica, no Art. 17, obriga a manter e
   conservar o prontuário em arquivo próprio, físico ou digital, com registro
   cronológico identificando data, hora, nome e CRO de quem atendeu. Por isso
   aqui nada é editável nem apagável pela equipe: entra e fica. */

async function carregaEvol() {
  if (estado.evolCarregado) return;
  estado.evolCarregado = true;
  onSnapshot(collection(db, "evolucoes"), snap => {
    /* Duas formas convivem na mesma coleção, de propósito:
       ANTIGA  — um documento por CHAVE (CPF ou nome) com uma lista `itens`.
                 É o que veio do Simples Dental. Fica intocado.
       NOVA    — um documento por EVOLUÇÃO, identificado por `pid`, com
                 `esquema: 2`. Um registro por documento é o que permite ao
                 banco recusar a alteração de uma evolução já finalizada. */
    const antigos = {}, novos = [];
    snap.docs.forEach(d => {
      const x = d.data();
      if (!x) return;
      if (x.esquema === 2 && x.pid) novos.push({ ...x, id: d.id });
      else if (x.chave) antigos[x.chave] = { ...x, id: d.id };
    });
    estado.evol = antigos;
    estado.evolNova = novos;
    if (!$("v-ficha").hidden) renderFichaAberta();
  }, () => { estado.evol = {}; estado.evolNova = []; });
}

/* A migracao do Simples Dental gravou as chaves em minusculas e sem CPF, e o
   slug() do sistema devolve MAIUSCULAS. Identificador no Firestore diferencia
   caixa, entao os 6.041 registros importados ficavam invisiveis na ficha: a
   busca pela chave nao casava e o socorro pelo CPF tambem nao, porque o CPF
   veio vazio. Agora procura pelos dois formatos de chave, pelo CPF e, por
   ultimo, pelo nome normalizado. */
const chaveMinuscula = nome => "n:" + String(nome || "").normalize("NFD")
  .replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");
/* NOME NÃO VINCULA. A busca por nome normalizado saiu daqui: ela fazia o
   prontuário de um homônimo aparecer na ficha do outro, e a evolução escrita
   ali ia para a mesma chave compartilhada. O que esta ficha mostra como
   prontuário são os registros com o `pid` desta pessoa, e mais nada. O
   histórico antigo vira aviso, em `avisoLegado`. */
const evolucoesDe = p => {
  const pid = pidClinico(p);
  if (!pid) return [];
  return (estado.evolNova || []).filter(x => x.pid === pid)
    .sort((a, b) => String(b.criadoEm || b.data || "").localeCompare(String(a.criadoEm || a.data || "")));
};
const evolLegadoDe = p => legadoDe(estado.evol, p);

/* um registro por documento, e por isso o banco consegue recusar a alteração
   de uma evolução já finalizada. `tipo: "adendo"` são correções posteriores,
   que não tocam no texto original. */
/* qual formulário de adendo está aberto. Fica fora do HTML porque a ficha se
   redesenha a cada chegada do banco: guardar só no atributo `hidden` fazia o
   formulário fechar sozinho no meio da digitação. */
const ADENDO_ABERTO = { id: "" };

const soEvolucoes = lista => lista.filter(x => x.tipo !== "adendo");
const adendosDe = (p, idEvol) => (estado.evolNova || [])
  /* o pid entra no filtro junto com a referência: um adendo só aparece na
     ficha de quem ele é, mesmo que alguém grave uma referência cruzada */
  .filter(x => x.tipo === "adendo" && x.refEvolucao === idEvol && x.pid === pidClinico(p))
  .sort((a, b) => String(a.criadoEm || "").localeCompare(String(b.criadoEm || "")));

function blocoEvolucao(p) {
  if (!chaveClinica(p)) return blocoSemIdentidade("Evolução clínica", p);
  const todos = soEvolucoes(evolucoesDe(p));
  const rascunhos = todos.filter(x => x.status === "rascunho");
  const finais = todos.filter(x => x.status !== "rascunho");
  const legado = evolLegadoDe(p);

  return `<h4 style="margin:18px 0 8px">Evolução clínica</h4>` +
    /* o histórico antigo não é mais só anunciado aqui: tem seção própria no
       fim da ficha, onde dá para conferir e decidir */
    (rascunhos.length
      ? `<h5 class="sub" style="margin:10px 0 6px;text-transform:uppercase;letter-spacing:.04em">` +
        `Rascunho${rascunhos.length > 1 ? "s" : ""}, ainda não finalizado${rascunhos.length > 1 ? "s" : ""}</h5>` +
        `<ul class="evol">` + rascunhos.map(x => linhaEvolucao(x, p, true)).join("") + `</ul>`
      : "") +
    (finais.length
      ? `<p class="sub" style="margin:10px 0 6px">${finais.length} evolução${finais.length > 1 ? "ões" : ""} finalizada${finais.length > 1 ? "s" : ""}</p>` +
        `<ul class="evol">` + finais.slice(0, 30).map(x => linhaEvolucao(x, p, false)).join("") + `</ul>` +
        (finais.length > 30 ? `<p class="sub">Mostrando as 30 mais recentes de ${finais.length}.</p>` : "")
      : (rascunhos.length ? "" : `<div class="vazio"><strong>Sem evolução registrada</strong>` +
          `A evolução é o prontuário do paciente. Escreva abaixo e salve como rascunho enquanto ` +
          `o atendimento não acabou, ou finalize quando o texto estiver pronto.</div>`)) +
    formEvol(p);
}

function linhaEvolucao(x, p, rascunho) {
  const ad = adendosDe(p, x.id);
  const meu = x.por === estado.email;
  return `<li data-evol="${esc(x.id)}">` +
    `<div class="evol-topo"><strong>${esc(dataBr(x.data || String(x.criadoEm || "").slice(0, 10)))}</strong>` +
    (x.hora ? `<span class="sub">${esc(x.hora)}</span>` : "") +
    `<span class="sub">${esc(x.prof) || "profissional não identificado"}</span>` +
    (x.cro ? `<span class="sub">CRO ${esc(x.cro)}</span>` : "") +
    (rascunho
      ? `<span class="pill warn">rascunho</span>`
      : `<span class="pill ok" title="Finalizada em ${esc(quandoFoi(x.finalizadoEm))}">finalizada</span>`) +
    `</div>` +
    `<p>${esc(x.texto || "").replace(/\n/g, "<br>")}</p>` +
    (rascunho
      ? (meu
        ? `<div class="linha-form" style="margin-top:6px">` +
          `<div class="campo" style="flex:1 1 100%"><label for="evEd-${esc(x.id)}">Continuar escrevendo</label>` +
          `<textarea id="evEd-${esc(x.id)}" rows="3">${esc(x.texto || "")}</textarea></div>` +
          `<div class="campo"><label for="evEdCro-${esc(x.id)}">CRO de quem atendeu</label>` +
          `<input id="evEdCro-${esc(x.id)}" value="${esc(x.cro || "")}" placeholder="só números"></div>` +
          `<div class="campo campo-botao"><button class="btn-icone" data-evrasc="${esc(x.id)}">Salvar rascunho</button></div>` +
          `<div class="campo campo-botao"><button class="btn" data-evfim="${esc(x.id)}">Finalizar evolução</button></div>` +
          `</div><p class="sub" style="margin:4px 0 0">Ao finalizar, este texto <strong>não poderá mais ser ` +
          `editado</strong>. Ficam registrados o nome, o CRO e a data e hora da finalização.</p>`
        : `<p class="sub" style="margin:4px 0 0">Rascunho de ${esc(x.prof || x.por || "outro profissional")}. ` +
          `Só quem escreveu pode continuar ou finalizar.</p>`)
      : "") +
    (ad.length
      ? `<ul class="evol" style="margin:8px 0 0;padding-left:14px;border-left:2px solid var(--linha)">` +
        ad.map(a => `<li><div class="evol-topo"><span class="pill neutro">adendo</span>` +
          `<strong>${esc(dataBr(String(a.criadoEm || "").slice(0, 10)))}</strong>` +
          `<span class="sub">${esc(a.prof) || esc(a.por)}</span>` +
          (a.cro ? `<span class="sub">CRO ${esc(a.cro)}</span>` : "") + `</div>` +
          `<p>${esc(a.texto || "").replace(/\n/g, "<br>")}</p></li>`).join("") + `</ul>`
      : "") +
    /* o formulário de adendo fica FECHADO. Abrir um em cada evolução enchia a
       ficha de campos que quase nunca são usados. */
    (rascunho ? "" :
      `<p style="margin:6px 0 0"><button type="button" class="btn-icone" ` +
      `data-evabread="${esc(x.id)}" aria-expanded="${ADENDO_ABERTO.id === x.id ? "true" : "false"}" ` +
      `aria-controls="evAdBox-${esc(x.id)}">` +
      `Acrescentar adendo</button></p>` +
      `<div class="linha-form" id="evAdBox-${esc(x.id)}"${ADENDO_ABERTO.id === x.id ? "" : " hidden"} style="margin-top:6px">` +
      `<div class="campo" style="flex:1 1 100%"><label for="evAd-${esc(x.id)}">Adendo</label>` +
      `<textarea id="evAd-${esc(x.id)}" rows="2" placeholder="correção ou complemento; o texto original não muda"></textarea></div>` +
      `<div class="campo"><label for="evAdCro-${esc(x.id)}">CRO</label>` +
      `<input id="evAdCro-${esc(x.id)}" placeholder="só números" inputmode="numeric"></div>` +
      `<div class="campo campo-botao"><button class="btn" data-evadendo="${esc(x.id)}">Guardar adendo</button></div>` +
      `<div class="campo campo-botao"><button type="button" class="btn-icone" data-evadfecha="${esc(x.id)}">Cancelar</button></div>` +
      `</div>`) +
    `</li>`;
}

function formEvol(p) {
  return `<div class="bloco-form">` +
    `<div class="campo"><label for="evTexto">Nova evolução</label>` +
    `<textarea id="evTexto" rows="3" placeholder="o que foi feito no atendimento de hoje"></textarea></div>` +
    `<div class="linha-form">` +
    `<div class="campo"><label for="evCro">CRO de quem atendeu</label>` +
    `<input id="evCro" placeholder="só números" autocomplete="off"></div>` +
    `<div class="campo campo-botao"><button class="btn-icone" id="evRascunho">Salvar rascunho</button></div>` +
    `<div class="campo campo-botao"><button class="btn" id="evSalvar">Finalizar evolução</button></div></div>` +
    `<p class="sub" id="evAviso">O rascunho pode ser retomado depois, por quem escreveu. ` +
    `A evolução <strong>finalizada não pode mais ser editada nem apagada</strong>: para corrigir, ` +
    `use um adendo. A assinatura do paciente não é exigida para finalizar.</p></div>`;
}

/* ===== gravação da evolução =====
   Um documento por evolução, em "evolucoes", com `esquema: 2` e `pid`. O id do
   documento começa com "pid:<id do paciente>:" para o registro nunca cair na
   chave de nome, que é compartilhada por homônimos. */
function baseEvolucao(p) {
  const pid = pidClinico(p);
  return { esquema: 2, pid, paciente: p.nome, cpf: soDigitos(p.cpf) };
}

async function gravaEvolucao(p, { id, texto, cro, finalizar, botao }) {
  const pid = pidClinico(p);
  if (!pid) { toast("Sem cadastro único, não dá para gravar no prontuário"); return; }
  if (!texto) { toast("Escreva a evolução antes de guardar"); return; }
  const agora = new Date();
  const ref = id || ("pid:" + pid + ":" + novoId("ev"));
  const jaExiste = (estado.evolNova || []).find(x => x.id === ref) || null;
  if (jaExiste && jaExiste.status !== "rascunho") {
    toast("Essa evolução já foi finalizada e não pode ser alterada");
    return;
  }
  if (jaExiste && jaExiste.por !== estado.email) {
    toast("Só quem escreveu o rascunho pode continuar ou finalizar");
    return;
  }
  const trava = travaDe("evolucao", pid);
  if (SALVANDO.has(trava)) return;          /* toque duplo não vira dois registros */
  SALVANDO.add(trava);
  if (botao) botao.disabled = true;
  const reg = {
    ...baseEvolucao(p),
    id: ref,
    status: finalizar ? "final" : "rascunho",
    texto: texto.slice(0, 4000),
    cro: soDigitos(cro),
    prof: jaExiste?.prof || estado.nome || estado.email,
    por: jaExiste?.por || estado.email,
    data: jaExiste?.data || hojeIso(),
    hora: jaExiste?.hora || agora.toTimeString().slice(0, 5),
    criadoEm: jaExiste?.criadoEm || agora.toISOString(),
    atualizadoEm: agora.toISOString(),
    ...(finalizar ? {
      finalizadoEm: agora.toISOString(),
      finalizadoPor: estado.email,
      finalizadoPorNome: estado.nome || estado.email,
      finalizadoCro: soDigitos(cro),
    } : {}),
  };
  try {
    await setDoc(doc(db, "evolucoes", ref), reg);
    await registra(finalizar ? "Evolução clínica finalizada" : "Rascunho de evolução salvo", p.nome, "");
    toast(finalizar ? "Evolução finalizada" : "Rascunho salvo");
    /* limpar o campo é para QUEM GRAVOU, não para quem estiver na tela agora.
       Começar a salvar a evolução de A e abrir B apagava o que estava sendo
       escrito em B. E se a pessoa continuou escrevendo na mesma ficha durante
       a gravação, o texto novo fica: só sai o que foi gravado. */
    if (!id && pidClinico(fiAtual) === pid) {
      const campo = $("evTexto");
      if (campo && campo.value.trim() === texto.trim()) campo.value = "";
    }
  } catch (err) {
    toast("Não consegui guardar: " + err.message);
  } finally { SALVANDO.delete(trava); if (botao) botao.disabled = false; }
}

async function gravaAdendo(p, idEvol, texto, cro, botao) {
  const pid = pidClinico(p);
  if (!pid) { toast("Sem cadastro único, não dá para gravar no prontuário"); return; }
  if (!texto) { toast("Escreva o adendo antes de guardar"); return; }
  const original = (estado.evolNova || []).find(x => x.id === idEvol);
  if (!original || original.status === "rascunho") {
    toast("O adendo é para evolução já finalizada");
    return;
  }
  const trava = travaDe("adendo:" + idEvol, pid);
  if (SALVANDO.has(trava)) return;
  SALVANDO.add(trava);
  if (botao) botao.disabled = true;
  const agora = new Date();
  const ref = idEvol + ":ad" + novoId("a");
  try {
    /* o adendo é um documento NOVO. O texto original não é tocado. */
    await setDoc(doc(db, "evolucoes", ref), {
      ...baseEvolucao(p), id: ref, tipo: "adendo", refEvolucao: idEvol,
      status: "final", texto: texto.slice(0, 4000), cro: soDigitos(cro),
      prof: estado.nome || estado.email, por: estado.email,
      data: hojeIso(), hora: agora.toTimeString().slice(0, 5),
      criadoEm: agora.toISOString(),
    });
    await registra("Adendo de evolução registrado", p.nome, "");
    /* fecha o formulário só se a ficha na tela ainda for a mesma: fechar o
       adendo que outra pessoa abriu em outra ficha não faz sentido */
    if (ADENDO_ABERTO.id === idEvol && pidClinico(fiAtual) === pid) ADENDO_ABERTO.id = "";
    toast("Adendo guardado");
  } catch (err) {
    toast("Não consegui guardar o adendo: " + err.message);
  } finally { SALVANDO.delete(trava); if (botao) botao.disabled = false; }
}

function extraiEvolucoes(wb) {
  const porPessoa = {};
  wb.SheetNames.forEach(nome => {
    const linhas = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, defval: null, blankrows: false });
    let hi = -1;
    for (let i = 0; i < Math.min(linhas.length, 25); i++) {
      const txt = normaliza((linhas[i] || []).join("|"));
      if ((txt.includes("PACIENTE") || txt.includes("NOME")) &&
          (txt.includes("EVOLUCAO") || txt.includes("TEXTO") || txt.includes("DESCRICAO"))) { hi = i; break; }
    }
    if (hi < 0) return;
    const cab = (linhas[hi] || []).map(x => normaliza(x));
    const ix = (...ks) => cab.findIndex(c => c && ks.some(k => c.includes(k)));
    const iNome = ix("PACIENTE", "NOME DO"), iTexto = ix("EVOLUCAO", "TEXTO", "DESCRICAO");
    const iData = ix("DATA"), iHora = ix("HORA"), iProf = ix("PROFISSIONAL", "DENTISTA");
    const iCpf = ix("CPF", "DOCUMENTO"), iCro = ix("CRO");
    if (iNome < 0 || iTexto < 0) return;
    for (let i = hi + 1; i < linhas.length; i++) {
      const L = linhas[i] || [];
      const nm = String(L[iNome] ?? "").trim();
      const txt = String(L[iTexto] ?? "").trim();
      if (!nm || !txt) continue;
      const cpf = iCpf >= 0 ? soDigitos(L[iCpf]) : "";
      const chave = chaveDe(cpf, nm);
      porPessoa[chave] = porPessoa[chave] || { chave, cpf, nome: nm, itens: [] };
      porPessoa[chave].itens.push({
        id: "sd-" + chave + "-" + i, data: dataIso(iData >= 0 ? L[iData] : ""),
        hora: iHora >= 0 ? String(L[iHora] ?? "").trim().slice(0, 5) : "",
        texto: txt.slice(0, 4000), prof: iProf >= 0 ? String(L[iProf] ?? "").trim() : "",
        cro: iCro >= 0 ? soDigitos(L[iCro]) : "", origem: "Simples Dental",
      });
    }
  });
  return porPessoa;
}

async function gravaEvolucoes(mapa) {
  const lista = Object.values(mapa);
  const b = $("impEvOk");
  b.disabled = true;
  try {
    /* Mescla em vez de substituir. Gravar o documento inteiro faz uma extracao
       parcial encolher o prontuario de quem ja tinha mais registros, e o banco
       agora recusa isso. Juntando pelo id de cada evolucao, reimportar o mesmo
       arquivo nao duplica e importar um pedaco nao apaga o resto. */
    for (let i = 0; i < lista.length; i += 100) {
      const fatia = lista.slice(i, i + 100);
      const atuais = await Promise.all(
        fatia.map(x => getDoc(doc(db, "evolucoes", x.chave)).catch(() => null)));
      const lote = writeBatch(db);
      fatia.forEach((x, k) => {
        const antes = (atuais[k] && atuais[k].exists()) ? (atuais[k].data().itens || []) : [];
        const vistos = new Set();
        const juntos = [...antes, ...(x.itens || [])].filter(it => {
          const ch = it.id || (it.data + "|" + it.hora + "|" + String(it.texto).slice(0, 60));
          if (vistos.has(ch)) return false;
          vistos.add(ch); return true;
        }).sort((p, q) => String(p.data + p.hora).localeCompare(String(q.data + q.hora)));
        lote.set(doc(db, "evolucoes", x.chave), { ...x, itens: juntos });
      });
      await lote.commit();
      b.textContent = `Gravando... ${Math.min(i + 100, lista.length)} de ${lista.length}`;
    }
    await registra("Evolução clínica importada", "",
      lista.length + " pacientes, " + lista.reduce((s, x) => s + x.itens.length, 0) + " registros");
    b.textContent = "Pronto, prontuário de " + lista.length + " pacientes";
    toast("Evolução clínica importada");
  } catch (e) {
    b.disabled = false;
    toast(String(e.code || "").includes("permission")
      ? "O banco recusou: essa importação deixaria o prontuário de alguém menor do que já está"
      : "Não consegui gravar: " + e.message);
  }
}

$("impEvArq") && ($("impEvArq").onchange = async () => {
  const alvo = $("impEvPreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const mapa = extraiEvolucoes(await lerArquivo($("impEvArq")));
    const lista = Object.values(mapa);
    if (!lista.length) {
      alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não reconheci o formato. ` +
        `Esperava uma coluna de paciente e uma de evolução ou texto.</p>`;
      return;
    }
    const total = lista.reduce((s, x) => s + x.itens.length, 0);
    const anos = {};
    lista.forEach(x => x.itens.forEach(i => { const a = (i.data || "").slice(0, 4) || "sem data";
      anos[a] = (anos[a] || 0) + 1; }));
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>Ano</th><th class="n">Registros</th></tr></thead><tbody>` +
      Object.keys(anos).sort().map(a => `<tr><td class="nome-prof">${esc(a)}</td><td class="n">${anos[a]}</td></tr>`).join("") +
      `<tr><td class="nome-prof">Total</td><td class="n">${total}</td></tr></tbody></table></div>` +
      `<p class="pe" style="margin:12px 0">${lista.length} pacientes, ${total} registros de evolução. ` +
      `Fica um documento por paciente, então reimportar atualiza em vez de duplicar.</p>` +
      `<button class="btn-primario" id="impEvOk">Gravar o prontuário de ${lista.length} pacientes</button>`;
    $("impEvOk").onclick = () => gravaEvolucoes(mapa);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});

function blocoConsultas(p) {
  const c = consultasDe(p);
  /* a pendência saiu daqui: tem seção própria no fim da ficha, onde o
     material pode ser conferido em vez de só anunciado */
  const avisoPend = "";
  const itens = (c?.itens || []).slice().sort((a, b) =>
    String(b.data || "").localeCompare(String(a.data || "")));
  if (!itens.length) {
    return `<h4 style="margin:18px 0 8px">Consultas</h4>` + avisoPend +
      `<div class="vazio"><strong>Sem histórico importado</strong>` +
      `O histórico de agendamentos vem do Simples Dental. Importe a planilha de agendamentos pela aba Configurações para preencher esta lista.</div>`;
  }
  const faltas = itens.filter(x => x.situacao === "faltou").length;
  const canc = itens.filter(x => x.situacao === "cancelada").length;
  const primeira = itens[itens.length - 1], ultima = itens[0];
  const mostra = itens.slice(0, 40);
  return `<h4 style="margin:18px 0 8px">Consultas</h4>` + avisoPend +
    `<p class="sub" style="margin:0 0 10px">${itens.length} atendimentos registrados` +
    (primeira?.data ? `, de ${dataBr(primeira.data)} a ${dataBr(ultima.data)}` : "") +
    (faltas ? ` · ${faltas} falta${faltas > 1 ? "s" : ""}` : "") +
    (canc ? ` · ${canc} cancelada${canc > 1 ? "s" : ""}` : "") + `</p>` +
    `<div class="rolagem"><table><thead><tr><th>Data</th><th>Hora</th><th>Profissional</th>` +
    `<th>Procedimento</th><th>Situação</th></tr></thead><tbody>` +
    mostra.map(x => `<tr><td style="white-space:nowrap">${dataBr(x.data)}</td>` +
      `<td>${esc(x.hora) || "—"}</td><td>${esc(x.prof) || "—"}</td>` +
      `<td style="white-space:normal">${esc(x.proc) || "—"}</td>` +
      `<td>${selo(SIT_CONS, x.situacao || "agendada")}</td></tr>`).join("") +
    (itens.length > mostra.length
      ? `<tr><td colspan="5"><span class="sub">Mostrando as 40 mais recentes de ${itens.length}.</span></td></tr>`
      : "") +
    `</tbody></table></div>`;
}

/* ---------- abrir a ficha de alguém a partir de outra tela ---------- */
function abrePessoa(chave) {
  if (!chave) return;
  carregaBase(); carregaLimpezas(); carregaRecup(); carregaContatos(); carregaAlertas(); carregaVinculosLegado(); carregaConsultas(); carregaEvol();
  if (estado.financeiro) carregaFin();
  abre("t-pac");
  abreSub("s-ficha");
  /* RECEPÇÃO — CADASTRO E AGENDA: aqui havia um caminho "pid:<id>" que abria a
     ficha direto pelo documento de cadastro. Foi RETIRADO, por medição.

     Medido no emulador com este patch sozinho: a ficha aberta pelo `pid` do
     segundo homônimo mostrou o texto clínico do primeiro e gravou a evolução na
     mesma chave de nome. O `pid` chegava certo, mas a ficha continua lendo e
     gravando pela chave antiga, e isso só se conserta no patch do Prontuário.
     Abrir a ficha por `pid` dava, portanto, uma falsa garantia.

     Enquanto o Prontuário não entrar, o cartão do agendamento mostra só dados
     cadastrais, lidos direto de `cadastro/<pid>`, sem passar por aqui. */
  const achar = () => {
    /* Abrir por `pid` voltou a funcionar, porque agora a ficha lê e grava
       prontuário pelo `pid` e não mais pela chave de nome. Enquanto a ficha
       lia pela chave antiga, abrir por `pid` dava falsa garantia: o id certo
       chegava e o conteúdo exibido era o do homônimo. */
    const pes = achaPessoa(chave);
    if (pes) { fiAtual = pes; retomaRascunhoOdo(pidClinico(pes)); renderFichaAberta();
      $("fiAberta").scrollIntoView({ behavior: "smooth", block: "start" }); return true; }
    /* Link antigo que não identifica a pessoa: NÃO se escolhe um cadastro por
       suposição. Diz quantos são e manda escolher na lista. */
    const quantos = cadastrosNaChave(chave);
    if (quantos > 1) {
      toast("Este link antigo não identifica a pessoa: há " + quantos +
        " cadastros com esse nome. Abra pela lista de Cadastro.");
      return true;
    }
    return false;
  };
  /* a base pode ainda estar carregando quando a pessoa chega por link */
  if (!achar()) setTimeout(achar, 1200);
}

/* link direto para uma pessoa: #p-<chave>. É o que permite abrir a ficha
   numa guia nova, igual à setinha do Simples Dental. */
function leHash() {
  const h = String(location.hash || "");
  if (!h.startsWith("#p-")) return;
  abrePessoa(decodeURIComponent(h.slice(3)));
}
window.addEventListener("hashchange", leHash);

document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-abrepessoa]");
  if (!b) return;
  e.preventDefault();
  abrePessoa(b.getAttribute("data-abrepessoa"));
});

/* ---------- importação do histórico de consultas ---------- */
function extraiConsultas(wb) {
  const porPessoa = {};
  wb.SheetNames.forEach(nome => {
    const linhas = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, defval: null, blankrows: false });
    let hi = -1;
    for (let i = 0; i < Math.min(linhas.length, 25); i++) {
      const txt = normaliza((linhas[i] || []).join("|"));
      if ((txt.includes("PACIENTE") || txt.includes("NOME")) && txt.includes("DATA")) { hi = i; break; }
    }
    if (hi < 0) return;
    const cab = (linhas[hi] || []).map(x => normaliza(x));
    const ix = (...ks) => cab.findIndex(c => c && ks.some(k => c.includes(k)));
    const iNome = ix("PACIENTE", "NOME");
    const iData = ix("DATA");
    const iHora = ix("HORA", "HORARIO");
    const iProf = ix("PROFISSIONAL", "DENTISTA");
    const iProc = ix("PROCEDIMENTO", "TRATAMENTO", "SERVICO");
    const iSit = ix("SITUACAO", "STATUS");
    const iCpf = ix("CPF", "DOCUMENTO");
    if (iNome < 0 || iData < 0) return;
    for (let i = hi + 1; i < linhas.length; i++) {
      const L = linhas[i] || [];
      const nm = String(L[iNome] ?? "").trim();
      if (!nm) continue;
      const cpf = iCpf >= 0 ? soDigitos(L[iCpf]) : "";
      const chave = chaveDe(cpf, nm);
      const bruto = L[iData];
      let data = "";
      if (bruto instanceof Date) data = bruto.toISOString().slice(0, 10);
      else {
        const t = String(bruto ?? "").trim();
        const m = t.match(/(\d{2})\/(\d{2})\/(\d{4})/);
        if (m) data = `${m[3]}-${m[2]}-${m[1]}`;
        else if (/^\d{4}-\d{2}-\d{2}/.test(t)) data = t.slice(0, 10);
      }
      if (!data) continue;
      const sitBruta = normaliza(iSit >= 0 ? L[iSit] : "");
      const situacao = sitBruta.includes("FALT") ? "faltou"
        : sitBruta.includes("CANCEL") ? "cancelada"
        : sitBruta.includes("CONFIRM") ? "confirmada"
        : sitBruta.includes("FINALIZ") ? "finalizada"
        : (sitBruta.includes("ATEND") || sitBruta.includes("COMPARE")) ? "atendida"
        : sitBruta.includes("AGENDAD") ? "agendada"
        /* código que ainda não foi conferido na tela do Simples Dental:
           guarda como "outra" em vez de chutar falta ou comparecimento */
        : sitBruta ? "outra" : "agendada";
      let hora = "";
      if (iHora >= 0) {
        const h = String(L[iHora] ?? "").trim();
        const mh = h.match(/(\d{1,2})[:h](\d{2})/);
        hora = mh ? `${String(mh[1]).padStart(2, "0")}:${mh[2]}` : "";
      }
      const p = porPessoa[chave] || (porPessoa[chave] = { chave, cpf, nome: nm, itens: [] });
      if (nm.length > p.nome.length) p.nome = nm;
      if (!p.cpf && cpf) p.cpf = cpf;
      p.itens.push({ data, hora,
        prof: iProf >= 0 ? String(L[iProf] ?? "").trim() : "",
        proc: iProc >= 0 ? String(L[iProc] ?? "").trim() : "",
        situacao });
    }
  });
  /* tira repetição exata, que acontece quando a planilha traz a mesma
     consulta em mais de uma aba ou linha */
  Object.values(porPessoa).forEach(p => {
    const vistos = new Set();
    p.itens = p.itens.filter(x => {
      const k = [x.data, x.hora, x.prof, x.proc].join("|");
      if (vistos.has(k)) return false;
      vistos.add(k); return true;
    }).sort((a, b) => String(b.data).localeCompare(String(a.data)));
  });
  return porPessoa;
}

async function gravaConsultas(mapa) {
  const btn = $("impCoOk");
  const lista = Object.values(mapa);
  if (btn) { btn.disabled = true; btn.textContent = "Gravando..."; }
  try {
    let lote = writeBatch(db), n = 0, feitos = 0;
    for (const p of lista) {
      lote.set(doc(db, "consultas", p.chave), { ...p, em: new Date().toISOString(), por: estado.email });
      n++; feitos++;
      if (n >= 300) { await lote.commit(); lote = writeBatch(db); n = 0;
        if (btn) btn.textContent = `Gravando... ${feitos} de ${lista.length}`; }
    }
    if (n) await lote.commit();
    const total = lista.reduce((s, p) => s + p.itens.length, 0);
    await registra("Histórico de consultas importado", "", `${lista.length} pacientes, ${total} consultas`);
    toast(`${total} consultas no histórico`);
    if (btn) btn.textContent = "Gravado";
  } catch (e) {
    toast("Não consegui gravar o histórico");
    if (btn) { btn.disabled = false; btn.textContent = "Tentar de novo"; }
  }
}

$("impCoArq") && ($("impCoArq").onchange = async () => {
  const alvo = $("impCoPreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const wb = await lerArquivo($("impCoArq"));
    const mapa = extraiConsultas(wb);
    const lista = Object.values(mapa);
    if (!lista.length) {
      alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não reconheci o formato. ` +
        `Esperava uma coluna de paciente e uma de data na mesma planilha.</p>`;
      return;
    }
    const total = lista.reduce((s, p) => s + p.itens.length, 0);
    const anos = {};
    lista.forEach(p => p.itens.forEach(x => { const a = x.data.slice(0, 4); anos[a] = (anos[a] || 0) + 1; }));
    const faltas = lista.reduce((s, p) => s + p.itens.filter(x => x.situacao === "faltou").length, 0);
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>Ano</th><th class="n">Consultas</th></tr></thead><tbody>` +
      Object.keys(anos).sort().map(a => `<tr><td class="nome-prof">${esc(a)}</td><td class="n">${anos[a]}</td></tr>`).join("") +
      `<tr><td class="nome-prof">Total</td><td class="n">${total}</td></tr></tbody></table></div>` +
      `<p class="pe" style="margin:12px 0">${lista.length} pacientes, ${total} consultas, ${faltas} faltas. ` +
      `Fica um registro por paciente, então reimportar atualiza em vez de duplicar.</p>` +
      `<button class="btn-primario" id="impCoOk">Gravar o histórico de ${lista.length} pacientes</button>`;
    $("impCoOk").onclick = () => gravaConsultas(mapa);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});

/* ===================== comissões =====================
   Regra combinada com os dentistas: a comissão nasce quando o procedimento é
   concluído, não quando o paciente paga. Do valor cobrado saem primeiro as
   deduções, laboratório e dentista colaborador, e o percentual incide sobre o
   que sobrou. Algumas combinações não são percentuais e sim valor fixo, como
   prótese protocolo entregue e raio X feito na sala.

   A busca da regra vai da mais específica para a mais geral: exceção do
   dentista para aquele procedimento, exceção geral do procedimento,
   percentual do dentista, padrão da clínica. */

async function carregaCom() {
  if (estado.comCarregado) return;
  estado.comCarregado = true;
  onSnapshot(collection(db, "comissoes"), snap => {
    estado.com = snap.docs.map(d => d.data()).filter(Boolean);
    if (!$("v-com").hidden) renderCom();
  }, () => { estado.com = []; });
}

async function carregaPct() {
  if (estado.pctCarregado) return;
  estado.pctCarregado = true;
  onSnapshot(doc(db, "config", "comissoes"), d => {
    estado.pctCom = d.exists() ? (d.data() || {}) : {};
    if (!$("v-pct").hidden) renderPct();
    if (!$("v-com").hidden) previaCom();
  }, () => { estado.pctCom = {}; });
}

const cfgCom = () => estado.pctCom || {};
const padraoPct = () => Number(cfgCom().padrao) || 8;

/* devolve {tipo:"pct"|"fixo", valor, de:"texto explicando de onde veio"} */
function regraCom(dentista, procedimento) {
  const d = normaliza(dentista || ""), pr = normaliza(procedimento || "");
  const ex = cfgCom().excecoes || [];
  const casa = e => pr && normaliza(e.procedimento || "") && pr.includes(normaliza(e.procedimento));
  const doDent = ex.find(e => normaliza(e.dentista || "") === d && d && casa(e));
  if (doDent) return { tipo: doDent.tipo || "pct", valor: Number(doDent.valor) || 0,
    de: "exceção de " + doDent.dentista + " para " + doDent.procedimento };
  const geral = ex.find(e => !normaliza(e.dentista || "") && casa(e));
  if (geral) return { tipo: geral.tipo || "pct", valor: Number(geral.valor) || 0,
    de: "exceção para " + geral.procedimento };
  const pd = cfgCom().porDentista || {};
  const achou = Object.keys(pd).find(k => normaliza(k) === d && d);
  if (achou) return { tipo: "pct", valor: Number(pd[achou]) || 0, de: "percentual de " + achou };
  return { tipo: "pct", valor: padraoPct(), de: "padrão da clínica" };
}

function contaCom(valor, lab, colab, regra) {
  const base = Math.max(0, (Number(valor) || 0) - (Number(lab) || 0) - (Number(colab) || 0));
  const com = regra.tipo === "fixo" ? (Number(regra.valor) || 0) : base * (Number(regra.valor) || 0) / 100;
  return { base, comissao: Math.round(com * 100) / 100 };
}

function previaCom() {
  const el = $("cmPrevia");
  if (!el) return;
  const dent = $("cmDent").value.trim(), proc = $("cmProc").value.trim();
  const valor = valorNum($("cmValor").value), lab = valorNum($("cmLab").value),
        colab = valorNum($("cmColabVal").value);
  if (!dent && !proc && !valor) { el.textContent = ""; return; }
  const r = regraCom(dent, proc);
  const manual = valorNum($("cmPct").value);
  const usa = manual ? { tipo: "pct", valor: manual, de: "percentual digitado à mão" } : r;
  const c = contaCom(valor, lab, colab, usa);
  el.innerHTML = `Base de cálculo <strong>${brl(c.base)}</strong>` +
    (lab || colab ? ` (${brl(valor)} menos ${brl(lab + colab)} de dedução)` : "") +
    ` · ${usa.tipo === "fixo" ? "valor fixo" : usa.valor + "%"} pela ${esc(usa.de)}` +
    ` · comissão <strong>${brl(c.comissao)}</strong>`;
}

async function salvaCom() {
  const pac = $("cmPac").value.trim(), dent = $("cmDent").value.trim();
  const proc = $("cmProc").value.trim(), data = $("cmData").value || hojeIso();
  if (!pac || !dent || !proc) { toast("Preencha paciente, dentista e procedimento"); return; }
  const valor = valorNum($("cmValor").value), lab = valorNum($("cmLab").value);
  const colabNome = $("cmColabNome").value.trim(), colabVal = valorNum($("cmColabVal").value);
  const manual = valorNum($("cmPct").value);
  const r = manual ? { tipo: "pct", valor: manual, de: "percentual digitado à mão" } : regraCom(dent, proc);
  const c = contaCom(valor, lab, colabVal, r);
  const id = novoId("cm");
  const base = { id, data, paciente: pac, dentista: dent, procedimento: proc,
    valor, lab, colabNome, colabVal, baseCalculo: c.base,
    tipo: r.tipo, pct: r.tipo === "pct" ? r.valor : null, regra: r.de,
    comissao: c.comissao, situacao: "aberta", obs: $("cmObs").value.trim(), ...assina() };
  try {
    const lote = writeBatch(db);
    lote.set(doc(db, "comissoes", id), base);
    /* o que o colaborador cobrou vira lançamento dele, senão some da conta */
    if (colabNome && colabVal > 0) {
      const id2 = novoId("cm");
      lote.set(doc(db, "comissoes", id2), { ...base, id: id2, dentista: colabNome,
        valor: colabVal, lab: 0, colabNome: "", colabVal: 0, baseCalculo: colabVal,
        tipo: "fixo", pct: null, regra: "valor combinado como colaborador de " + dent,
        comissao: colabVal, obs: "colaborou em " + proc + " de " + pac });
    }
    await lote.commit();
    await registra("Comissão lançada", pac, dent + " · " + proc + " · " + brl(c.comissao));
    ["cmPac","cmProc","cmValor","cmPct","cmLab","cmColabNome","cmColabVal","cmObs"]
      .forEach(i => { if ($(i)) $(i).value = ""; });
    previaCom();
    toast("Comissão lançada");
  } catch (e) { toast("Não consegui lançar: " + e.message); }
}

function comFiltradas() {
  const ano = +$("cfAno").value, mes = +$("cfMes").value;
  const pre = `${ano}-${String(mes).padStart(2, "0")}`;
  const dent = $("cfDent").value, sit = $("cfSit").value;
  return (estado.com || []).filter(x => String(x.data || "").startsWith(pre))
    .filter(x => !dent || x.dentista === dent)
    .filter(x => sit === "__todas" || (x.situacao || "aberta") === sit)
    .sort((a, b) => String(a.data).localeCompare(String(b.data)));
}

function renderCom() {
  const todas = (estado.com || []);
  const ano = +$("cfAno").value, mes = +$("cfMes").value;
  const pre = `${ano}-${String(mes).padStart(2, "0")}`;
  const doMes = todas.filter(x => String(x.data || "").startsWith(pre));
  const abertas = doMes.filter(x => (x.situacao || "aberta") === "aberta");
  const pagas = doMes.filter(x => x.situacao === "paga");
  const soma = l => l.reduce((s, x) => s + (Number(x.comissao) || 0), 0);
  $("comTiles").innerHTML =
    tile("A pagar", abertas.length || "—", "lançamentos em aberto no mês", "destaque", abertas.length ? "warn" : "ok") +
    tile("Valor a pagar", brl(soma(abertas)), "soma das comissões em aberto", "", "valor") +
    tile("Já pagas", pagas.length || "—", pagas.length ? brl(soma(pagas)) : "", "", "ok") +
    tile("Produção do mês", brl(doMes.reduce((s, x) => s + (Number(x.valor) || 0), 0)),
      "valor cobrado dos pacientes");

  preencheDentCom();
  const itens = comFiltradas();
  $("comSub").textContent = `${itens.length} lançamentos · ${brl(soma(itens))} em comissão`;
  $("cmBaixa").hidden = !(estado.admin || estado.dono) ||
    !itens.some(x => (x.situacao || "aberta") === "aberta");

  const t = $("tabCom");
  if (!itens.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada neste filtro</strong>` +
      `Troque o mês ou o dentista. Lançamentos novos entram pelo formulário acima.</div></td></tr></tbody>`;
    return;
  }
  t.innerHTML = `<thead><tr><th>Data</th><th>Paciente</th><th>Dentista</th><th>Procedimento</th>` +
    `<th class="n">Cobrado</th><th class="n">Deduções</th><th class="n">Base</th><th>Regra</th>` +
    `<th class="n">Comissão</th><th>Situação</th><th></th></tr></thead><tbody>` +
    itens.map(x => {
      const ded = (Number(x.lab) || 0) + (Number(x.colabVal) || 0);
      const paga = x.situacao === "paga";
      return `<tr><td style="white-space:nowrap">${dataBr(x.data)}</td>` +
        `<td>${esc(x.paciente)}</td><td>${esc(x.dentista)}</td>` +
        `<td style="white-space:normal">${esc(x.procedimento)}</td>` +
        `<td class="n">${brl(x.valor)}</td><td class="n">${ded ? brl(ded) : "—"}</td>` +
        `<td class="n">${brl(x.baseCalculo)}</td>` +
        `<td><span class="sub">${x.tipo === "fixo" ? "valor fixo" : (x.pct || 0) + "%"}</span></td>` +
        `<td class="n"><strong>${brl(x.comissao)}</strong></td>` +
        `<td>${paga ? `<span class="selo ok">paga</span><br><span class="sub">${dataBr(String(x.pagoEm || "").slice(0, 10))}</span>`
          : `<span class="selo warn">a pagar</span>`}</td>` +
        `<td class="acoes">${paga || !(estado.admin || estado.dono) ? ""
          : `<button class="btn-icone" data-cmdel="${esc(x.id)}">Apagar</button>`}</td></tr>`;
    }).join("") + `</tbody>`;
}

function preencheDentCom() {
  const nomes = [...new Set((estado.com || []).map(x => x.dentista).filter(Boolean))].sort();
  const sel = $("cfDent");
  if (!sel) return;
  const at = sel.value;
  sel.innerHTML = `<option value="">Todos os dentistas</option>` +
    nomes.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
  sel.value = at;
}

async function baixaCom() {
  const itens = comFiltradas().filter(x => (x.situacao || "aberta") === "aberta");
  if (!itens.length) return;
  const b = $("cmBaixa");
  if (b.dataset.confirma !== "1") {
    b.dataset.confirma = "1";
    b.textContent = `Confirmar baixa de ${itens.length} lançamentos, ${brl(itens.reduce((s, x) => s + (+x.comissao || 0), 0))}`;
    setTimeout(() => { b.dataset.confirma = ""; b.textContent = "Dar baixa no que está a pagar"; }, 8000);
    return;
  }
  b.dataset.confirma = ""; b.disabled = true;
  try {
    let lote = writeBatch(db), n = 0;
    for (const x of itens) {
      lote.update(doc(db, "comissoes", x.id), { situacao: "paga",
        pagoEm: new Date().toISOString(), pagoPor: estado.email, pagoPorNome: estado.nome || estado.email });
      if (++n >= 300) { await lote.commit(); lote = writeBatch(db); n = 0; }
    }
    if (n) await lote.commit();
    await registra("Baixa de comissões", $("cfDent").value || "todos os dentistas",
      itens.length + " lançamentos · " + brl(itens.reduce((s, x) => s + (+x.comissao || 0), 0)));
    toast("Baixa registrada");
  } catch (e) { toast("Não consegui dar baixa: " + e.message); }
  b.disabled = false; b.textContent = "Dar baixa no que está a pagar";
}

/* ===================== tabela de procedimentos =====================
   O que a clínica faz e por quanto. Três valores por procedimento: o mínimo,
   que é o piso que o dentista não pode furar, o sugerido, que entra sozinho no
   orçamento, e o máximo, para caso difícil. O custo direto serve para saber a
   margem, e o valor Vida Mais fica à parte porque o desconto do plano é
   combinado, não é desconto que o dentista dá na hora. */

async function carregaCat() {
  if (estado.catCarregado) return;
  estado.catCarregado = true;
  onSnapshot(collection(db, "catalogo"), snap => {
    estado.cat = snap.docs.map(d => d.data()).filter(Boolean);
    preencheCat();
    if (!$("v-tab").hidden) renderCat();
  }, () => { estado.cat = []; });
}

const achaProc = nome => {
  const n = normaliza(nome || "");
  if (!n) return null;
  /* primeiro a tabela de procedimentos, que é onde ficam mínimo e máximo;
     se não achar, o plano padrão, que traz o valor praticado hoje */
  const noCat = (estado.cat || []).find(x => normaliza(x.nome) === n) ||
    (estado.cat || []).find(x => n.length > 5 && normaliza(x.nome).includes(n));
  if (noCat) return noCat;
  const pp = planoPadrao();
  const noPlano = pp && (pp.procedimentos || []).find(x => normaliza(x.nome) === n);
  if (noPlano) return { nome: noPlano.nome, grupo: noPlano.esp, minimo: 0,
    sugerido: noPlano.valor, maximo: 0, custo: noPlano.custo, vb: 0, _dePlano: pp.nome };
  return null;
};

/* alimenta as listas de sugestão dos formulários que pedem procedimento */
function preencheCat() {
  const pp = planoPadrao();
  const nomes = [...new Set([...(estado.cat || []).map(x => x.nome),
    ...((pp?.procedimentos || []).filter(x => x.usar !== false).map(x => x.nome))])]
    .filter(Boolean).sort();
  let dl = $("listaProcedimentos");
  if (!dl) { dl = document.createElement("datalist"); dl.id = "listaProcedimentos"; document.body.appendChild(dl); }
  dl.innerHTML = nomes.map(n => `<option value="${esc(n)}">`).join("");
  ["cmProc", "ocTrat", "rcProc", "tpNome"].forEach(id => {
    const e = $(id); if (e) e.setAttribute("list", "listaProcedimentos");
  });
  const gr = [...new Set((estado.cat || []).map(x => x.grupo).filter(Boolean))].sort();
  const dg = $("listaGrupos");
  if (dg) dg.innerHTML = gr.map(g => `<option value="${esc(g)}">`).join("");
  const sg = $("tfGrupo");
  if (sg) { const at = sg.value;
    sg.innerHTML = `<option value="">Todas as especialidades</option>` +
      gr.map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join("");
    sg.value = at; }
}

function renderCat() {
  const todos = estado.cat || [];
  $("tabForm").hidden = !(estado.admin || estado.dono);
  const comMin = todos.filter(x => Number(x.minimo) > 0);
  const margem = todos.filter(x => Number(x.custo) > 0 && Number(x.sugerido) > 0);
  const mediaMargem = margem.length
    ? Math.round(margem.reduce((s, x) => s + (1 - x.custo / x.sugerido), 0) / margem.length * 100) : null;
  $("tabTiles").innerHTML =
    tile("Procedimentos", todos.length || "—", "na tabela da clínica", "destaque") +
    tile("Com piso definido", comMin.length || "—",
      todos.length ? Math.round(100 * comMin.length / todos.length) + "% da tabela" : "",
      "", comMin.length === todos.length && todos.length ? "ok" : "warn") +
    tile("Especialidades", [...new Set(todos.map(x => x.grupo).filter(Boolean))].length || "—", "") +
    tile("Margem média", mediaMargem == null ? "—" : mediaMargem + "%",
      "sobre o valor sugerido, onde há custo", "", mediaMargem != null && mediaMargem < 40 ? "warn" : "");

  let itens = todos.slice();
  const q = normaliza($("tfBusca").value.trim()), g = $("tfGrupo").value;
  if (g) itens = itens.filter(x => x.grupo === g);
  if (q) itens = itens.filter(x => normaliza(x.nome).includes(q));
  itens.sort((a, b) => (a.grupo || "").localeCompare(b.grupo || "") || a.nome.localeCompare(b.nome));
  $("tabSub").textContent = `${itens.length} procedimentos`;

  const t = $("tabProc");
  if (!todos.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Tabela vazia</strong>` +
      `Acrescente um procedimento acima, ou suba a pesquisa de preço de uma vez em ` +
      `Configurações, Importar dados, Tabela de procedimentos.</div></td></tr></tbody>`;
    return;
  }
  if (!itens.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nada neste filtro</strong>Tire a busca ou troque a especialidade.</div></td></tr></tbody>`;
    return;
  }
  const podeEditar = estado.admin || estado.dono;
  t.innerHTML = `<thead><tr><th>Especialidade</th><th>Procedimento</th>` +
    `<th class="n">Mínimo</th><th class="n">Sugerido</th><th class="n">Máximo</th>` +
    `<th class="n">Custo</th><th class="n">Margem</th><th class="n">Vida Mais</th><th></th></tr></thead><tbody>` +
    itens.map(x => {
      const mg = Number(x.custo) > 0 && Number(x.sugerido) > 0
        ? Math.round((1 - x.custo / x.sugerido) * 100) : null;
      return `<tr><td><span class="sub">${esc(x.grupo) || "—"}</span></td>` +
        `<td style="white-space:normal"><strong>${esc(x.nome)}</strong></td>` +
        `<td class="n ${Number(x.minimo) ? "" : "crit"}">${Number(x.minimo) ? brl(x.minimo) : "sem piso"}</td>` +
        `<td class="n"><strong>${Number(x.sugerido) ? brl(x.sugerido) : "—"}</strong></td>` +
        `<td class="n">${Number(x.maximo) ? brl(x.maximo) : "—"}</td>` +
        `<td class="n">${Number(x.custo) ? brl(x.custo) : "—"}</td>` +
        `<td class="n ${mg != null && mg < 40 ? "crit" : ""}">${mg == null ? "—" : mg + "%"}</td>` +
        `<td class="n">${Number(x.vb) ? brl(x.vb) : "—"}</td>` +
        `<td class="acoes">${podeEditar ? `<button class="btn-icone" data-tpdel="${esc(x.id)}">Apagar</button>` : ""}</td></tr>`;
    }).join("") + `</tbody>`;
}

async function salvaProcCat() {
  const nome = $("tpNome").value.trim();
  if (!nome) { $("tpAviso").textContent = "Escreva o nome do procedimento."; return; }
  const min = valorNum($("tpMin").value), sug = valorNum($("tpSug").value), max = valorNum($("tpMax").value);
  if (min && sug && sug < min) { $("tpAviso").textContent = "O valor sugerido não pode ser menor que o mínimo."; return; }
  if (max && sug && sug > max) { $("tpAviso").textContent = "O valor sugerido não pode ser maior que o máximo."; return; }
  const antigo = achaProc(nome);
  const id = antigo ? antigo.id : novoId("pr");
  try {
    await setDoc(doc(db, "catalogo", id), { id, nome, grupo: $("tpGrupo").value.trim(),
      minimo: min, sugerido: sug, maximo: max, custo: valorNum($("tpCusto").value),
      vb: valorNum($("tpVB").value), ...assina() });
    await registra(antigo ? "Procedimento da tabela alterado" : "Procedimento acrescentado à tabela", nome, "");
    ["tpNome","tpMin","tpSug","tpMax","tpCusto","tpVB"].forEach(i => { if ($(i)) $(i).value = ""; });
    $("tpAviso").textContent = antigo ? "Procedimento atualizado." : "Procedimento guardado.";
  } catch (e) { $("tpAviso").textContent = "Não consegui guardar: " + e.message; }
}

/* avisa quando o valor digitado fura o piso da tabela */
function conferePiso(idProc, idValor, idAviso) {
  const p = achaProc($(idProc)?.value);
  const el = $(idAviso);
  if (!el) return;
  if (!p) { el.textContent = ""; el.classList.remove("piso-furado"); return; }
  const v = valorNum($(idValor)?.value);
  if (!v) {
    el.textContent = (p._dePlano ? `Plano ${p._dePlano}: ` : "Tabela: ") +
      (Number(p.minimo) ? `mínimo ${brl(p.minimo)}, ` : "") + `sugerido ${brl(p.sugerido)}` +
      (Number(p.maximo) ? `, máximo ${brl(p.maximo)}` : "");
    el.classList.remove("piso-furado");
    return;
  }
  if (Number(p.minimo) && v < p.minimo) {
    el.innerHTML = `<strong>Abaixo do mínimo da tabela.</strong> O piso de ${esc(p.nome)} é ${brl(p.minimo)}.`;
    el.classList.add("piso-furado");
  } else {
    el.textContent = `Dentro da tabela. Sugerido ${brl(p.sugerido)}.`;
    el.classList.remove("piso-furado");
  }
}

function ligaCat() {
  if ($("tpSalvar")) $("tpSalvar").onclick = salvaProcCat;
  ["tfBusca", "tfGrupo"].forEach(id => { const e = $(id); if (e) e.oninput = e.onchange = renderCat; });
  /* no formulário de orçamento, o valor sugerido entra sozinho */
  const tr = $("ocTrat"), vl = $("ocValor");
  if (tr && vl) {
    tr.addEventListener("change", () => {
      const p = achaProc(tr.value);
      if (p && Number(p.sugerido) && !valorNum(vl.value)) vl.value = String(p.sugerido).replace(".", ",");
      conferePiso("ocTrat", "ocValor", "ocAviso");
    });
    vl.addEventListener("input", () => { conferePiso("ocTrat", "ocValor", "ocAviso"); avisaDesvio(); });
    tr.addEventListener("input", avisaDesvio);
  }
  /* no lançamento de comissão o piso também aparece */
  const cp = $("cmProc"), cv = $("cmValor");
  if (cp && cv) {
    cp.addEventListener("change", () => {
      const p = achaProc(cp.value);
      if (p && Number(p.sugerido) && !valorNum(cv.value)) cv.value = String(p.sugerido).replace(".", ",");
      previaCom();
    });
  }
}

/* importação da tabela de procedimentos, para subir a pesquisa de preço */
function extraiCatalogo(wb) {
  const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
  if (!linhas.length) return [];
  const a = linhas[0];
  const col = nomes => colDe(a, nomes);
  const cNome = col(["procedimento", "nome", "nome do procedimento", "descricao"]);
  if (!cNome) return [];
  const cGr = col(["especialidade", "grupo", "categoria", "area"]);
  const cMin = col(["minimo", "valor minimo", "piso", "min"]);
  const cSug = col(["sugerido", "valor sugerido", "valor", "medio", "valor medio", "preco"]);
  const cMax = col(["maximo", "valor maximo", "teto", "max"]);
  const cCus = col(["custo", "custo direto", "laboratorio"]);
  const cVB = col(["vida mais", "vb", "valor vida mais", "convenio"]);
  const out = [];
  for (const l of linhas) {
    const nome = String(l[cNome] || "").trim();
    if (!nome) continue;
    out.push({ id: idCurto("pr-", nome, 48), nome,
      grupo: cGr ? String(l[cGr] || "").trim() : "",
      minimo: cMin ? valorNum(l[cMin]) : 0, sugerido: cSug ? valorNum(l[cSug]) : 0,
      maximo: cMax ? valorNum(l[cMax]) : 0, custo: cCus ? valorNum(l[cCus]) : 0,
      vb: cVB ? valorNum(l[cVB]) : 0 });
  }
  return out;
}

async function gravaCatalogo(lista) {
  const b = $("impTpOk");
  b.disabled = true;
  try {
    for (let i = 0; i < lista.length; i += 300) {
      const lote = writeBatch(db);
      lista.slice(i, i + 300).forEach(x => lote.set(doc(db, "catalogo", x.id), { ...x, ...assina() }));
      await lote.commit();
      b.textContent = `Gravando... ${Math.min(i + 300, lista.length)} de ${lista.length}`;
    }
    await registra("Tabela de procedimentos importada", "", lista.length + " procedimentos");
    b.textContent = "Pronto, " + lista.length + " procedimentos na tabela";
    toast("Tabela importada");
  } catch (e) { b.disabled = false; toast("Não consegui gravar: " + e.message); }
}

$("impTpArq") && ($("impTpArq").onchange = async () => {
  const alvo = $("impTpPreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const lista = extraiCatalogo(await lerArquivo($("impTpArq")));
    if (!lista.length) {
      alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não reconheci o formato. ` +
        `Esperava pelo menos uma coluna PROCEDIMENTO.</p>`;
      return;
    }
    const gr = {};
    lista.forEach(x => { const k = x.grupo || "sem especialidade"; gr[k] = (gr[k] || 0) + 1; });
    const semPiso = lista.filter(x => !x.minimo).length;
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>Especialidade</th><th class="n">Procedimentos</th></tr></thead><tbody>` +
      Object.keys(gr).sort().map(k => `<tr><td class="nome-prof">${esc(k)}</td><td class="n">${gr[k]}</td></tr>`).join("") +
      `<tr><td class="nome-prof">Total</td><td class="n">${lista.length}</td></tr></tbody></table></div>` +
      (semPiso ? `<p class="pe" style="margin:12px 0"><strong>${semPiso}</strong> sem valor mínimo. ` +
        `Sem piso, o sistema não consegue avisar quando alguém furar a tabela.</p>` : "") +
      `<button class="btn-primario" id="impTpOk">Gravar ${lista.length} procedimentos</button>`;
    $("impTpOk").onclick = () => gravaCatalogo(lista);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});

/* importação do relatório de estoque do Simples Dental */
function extraiEstoque(wb) {
  const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
  if (!linhas.length) return [];
  const a = linhas[0];
  const col = nomes => colDe(a, nomes);
  const cNome = col(["produto", "nome", "item", "descricao"]);
  if (!cNome) return [];
  const cQtd = col(["em estoque", "quantidade", "qtd", "saldo", "estoque"]);
  const cMin = col(["quantidade minima", "minimo", "min", "estoque minimo"]);
  const cUni = col(["unidade", "un"]);
  const num = v => Math.round(Number(String(v ?? "").replace(/[^\d-]/g, "")) || 0);
  const out = [];
  for (const l of linhas) {
    const nome = String(l[cNome] || "").trim();
    if (!nome) continue;
    out.push({ id: idCurto("es-", nome, 48), nome,
      unidade: cUni ? String(l[cUni] || "").trim() : "",
      qtd: cQtd ? num(l[cQtd]) : 0, min: cMin ? num(l[cMin]) : 1 });
  }
  return out;
}

async function gravaEstoque(lista) {
  const b = $("impEsOk");
  b.disabled = true;
  try {
    for (let i = 0; i < lista.length; i += 300) {
      const lote = writeBatch(db);
      lista.slice(i, i + 300).forEach(x => lote.set(doc(db, "estoque", x.id), { ...x, ...assina() }));
      await lote.commit();
      b.textContent = `Gravando... ${Math.min(i + 300, lista.length)} de ${lista.length}`;
    }
    await registra("Estoque importado", "", lista.length + " produtos");
    b.textContent = "Pronto, " + lista.length + " produtos no estoque";
    toast("Estoque importado");
  } catch (e) { b.disabled = false; toast("Não consegui gravar: " + e.message); }
}

$("impEsArq") && ($("impEsArq").onchange = async () => {
  const alvo = $("impEsPreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const lista = extraiEstoque(await lerArquivo($("impEsArq")));
    if (!lista.length) {
      alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não reconheci o formato. ` +
        `Esperava pelo menos uma coluna PRODUTO.</p>`;
      return;
    }
    const criticos = lista.filter(x => (x.qtd || 0) <= (x.min || 0));
    const zerados = lista.filter(x => !x.qtd);
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>Situação</th><th class="n">Produtos</th></tr></thead><tbody>` +
      `<tr><td class="nome-prof">No nível crítico</td><td class="n">${criticos.length}</td></tr>` +
      `<tr><td class="nome-prof">Zerados</td><td class="n">${zerados.length}</td></tr>` +
      `<tr><td class="nome-prof">Total</td><td class="n">${lista.length}</td></tr></tbody></table></div>` +
      `<p class="pe" style="margin:12px 0">Reimportar atualiza o saldo dos mesmos produtos ` +
      `em vez de duplicar, mas sobrescreve a quantidade pela da planilha.</p>` +
      `<button class="btn-primario" id="impEsOk">Gravar ${lista.length} produtos</button>`;
    $("impEsOk").onclick = () => gravaEstoque(lista);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});

/* ===================== planos, as tabelas de valores =====================
   Mesmo desenho da tela de Ajustes, Planos, do Simples Dental: uma lista de
   planos, e dentro de cada um as especialidades à esquerda e os procedimentos
   com valor e custo à direita. Cada plano é um documento só, com os
   procedimentos dentro, porque são poucos planos e muitos procedimentos: isso
   deixa a leitura barata e a gravação inteira de uma vez. */

async function carregaPlanos() {
  if (estado.planosCarregado) return;
  estado.planosCarregado = true;
  onSnapshot(collection(db, "planos"), snap => {
    estado.planos = snap.docs.map(d => d.data()).filter(Boolean);
    if (!$("v-planos").hidden) renderPlanos();
    preencheCat();
  }, () => { estado.planos = []; });
}

const planoPadrao = () => (estado.planos || []).find(p => p.padrao) || (estado.planos || [])[0] || null;

function renderPlanos() {
  const l = (estado.planos || []).slice().sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  $("plBlocoLista").hidden = !!estado.plAberto;
  $("plEditor").hidden = !estado.plAberto;
  if (estado.plAberto) { renderEditorPlano(); return; }

  const t = $("tabPlanos");
  if (!l.length) {
    t.innerHTML = `<tbody><tr><td><div class="vazio"><strong>Nenhum plano cadastrado</strong>` +
      `Suba o relatório de Ajustes, Planos do Simples Dental em Configurações, Importar dados, ` +
      `ou clique em Novo plano para montar do zero.</div></td></tr></tbody>`;
    return;
  }
  t.innerHTML = `<thead><tr><th>Nome</th><th class="n">Procedimentos</th>` +
    `<th class="n">Especialidades</th><th></th><th></th></tr></thead><tbody>` +
    l.map(p => {
      const n = (p.procedimentos || []).length;
      const esp = new Set((p.procedimentos || []).map(x => x.esp)).size;
      return `<tr><td><strong>${esc(p.nome)}</strong>` +
        (p.padrao ? ` <span class="selo ok">padrão</span>` : "") +
        (p.pagoConvenio ? ` <span class="selo">pago pelo convênio</span>` : "") + `</td>` +
        `<td class="n">${n}</td><td class="n">${esp}</td>` +
        `<td class="acoes"><button class="est-link" data-pledit="${esc(p.id)}">Abrir</button></td>` +
        `<td class="acoes"><button class="btn-icone" data-pldel="${esc(p.id)}">Remover</button></td></tr>`;
    }).join("") + `</tbody>`;
}

function renderEditorPlano() {
  const p = estado.plAberto;
  if (!p) return;
  if (document.activeElement !== $("plNome")) $("plNome").value = p.nome || "";
  $("plConv").checked = !!p.pagoConvenio;
  $("plPadrao").checked = !!p.padrao;

  const esps = [...new Set((p.procedimentos || []).map(x => x.esp).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  if (!estado.plEsp || !esps.includes(estado.plEsp)) estado.plEsp = esps[0] || "";
  $("plEspLista").innerHTML = esps.length
    ? esps.map(e => `<button class="pl-esp-item${e === estado.plEsp ? " on" : ""}" data-plesp="${esc(e)}">` +
        `${esc(e)}<span>${(p.procedimentos || []).filter(x => x.esp === e).length}</span></button>`).join("")
    : `<p class="sub" style="padding:10px 13px">Nenhuma especialidade ainda.</p>`;
  $("plEspAtual").textContent = estado.plEsp || "Procedimentos";

  const q = normaliza($("plBusca").value.trim());
  let itens = (p.procedimentos || []).map((x, i) => ({ ...x, _i: i }))
    .filter(x => x.esp === estado.plEsp);
  if (q) itens = itens.filter(x => normaliza(x.nome).includes(q));
  itens.sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));

  $("plProcLista").innerHTML = itens.length ? itens.map(x => `<div class="pl-item">` +
    `<h5>${esc(x.nome)}</h5>` +
    `<label class="pl-faces"><input type="checkbox" data-plface="${x._i}"${x.faces ? " checked" : ""}>` +
    `<span>Aceita faces</span></label>` +
    `<div class="pl-vals">` +
    `<div class="campo"><label>Valor do tratamento</label>` +
    `<input inputmode="decimal" data-plvalor="${x._i}" value="${x.valor == null ? "" : brlSimples(x.valor)}"></div>` +
    `<div class="campo"><label>Custo do tratamento</label>` +
    `<input inputmode="decimal" data-plcusto="${x._i}" value="${x.custo == null ? "" : brlSimples(x.custo)}"></div>` +
    `<label class="pl-usar"><input type="checkbox" data-plusar="${x._i}"${x.usar !== false ? " checked" : ""}>` +
    `<span>Usar</span></label>` +
    `<button class="btn-icone" data-plrm="${x._i}" aria-label="Remover procedimento">Remover</button>` +
    `</div></div>`).join("")
    : `<div class="vazio"><strong>Nada aqui</strong>Escolha outra especialidade ou tire a busca.</div>`;
}

const brlSimples = v => Number(v || 0).toFixed(2).replace(".", ",");

async function salvaPlano() {
  const p = estado.plAberto;
  if (!p) return;
  const nome = $("plNome").value.trim();
  if (!nome) { $("plAviso").textContent = "Escreva o nome do plano."; return; }
  const b = $("plSalvar");
  b.disabled = true;
  try {
    const lote = writeBatch(db);
    /* plano padrão é um só: marcar um desmarca os outros */
    if ($("plPadrao").checked) (estado.planos || []).forEach(o => {
      if (o.id !== p.id && o.padrao) lote.update(doc(db, "planos", o.id), { padrao: false });
    });
    lote.set(doc(db, "planos", p.id), { ...p, nome,
      pagoConvenio: $("plConv").checked, padrao: $("plPadrao").checked, ...assina() });
    await lote.commit();
    await registra("Plano salvo", nome, (p.procedimentos || []).length + " procedimentos");
    $("plAviso").textContent = "Plano salvo.";
    estado.plAberto = null;
    renderPlanos();
  } catch (e) { $("plAviso").textContent = "Não consegui salvar: " + e.message; }
  b.disabled = false;
}

function exportaPlano() {
  const p = estado.plAberto;
  if (!p || !(p.procedimentos || []).length) { toast("Nada para exportar"); return; }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(p.procedimentos.map(x => ({
    "Plano": p.nome, "Especialidade": x.esp, "Tratamento": x.nome,
    "Valor tratamento": Number(x.valor) || 0, "Custo tratamento": Number(x.custo) || 0,
  }))), "Procedimentos");
  XLSX.writeFile(wb, `plano-${slug(p.nome).slice(0, 30)}-${hojeIso()}.xlsx`);
  toast("Planilha baixada");
}

function ligaPlanos() {
  const ed = $("plEditor");
  if ($("plNovo")) $("plNovo").onclick = () => {
    estado.plAberto = { id: novoId("pl"), nome: "", padrao: false, pagoConvenio: false, procedimentos: [] };
    estado.plEsp = ""; renderPlanos(); $("plNome").focus();
  };
  if ($("plFechar")) $("plFechar").onclick = () => { estado.plAberto = null; $("plAviso").textContent = ""; renderPlanos(); };
  if ($("plSalvar")) $("plSalvar").onclick = salvaPlano;
  if ($("plExportar")) $("plExportar").onclick = exportaPlano;
  if ($("plBusca")) $("plBusca").oninput = renderEditorPlano;
  if ($("plAddProc")) $("plAddProc").onclick = () => {
    const p = estado.plAberto; if (!p) return;
    const nome = prompt ? null : null;
    p.procedimentos = [...(p.procedimentos || []),
      { nome: "Novo procedimento", esp: estado.plEsp || "Outros", valor: 0, custo: 0, faces: false, usar: true }];
    renderEditorPlano();
    $("plAviso").textContent = "Procedimento acrescentado. Renomeie no campo e clique em Salvar.";
  };

  $("v-planos").addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const ab = b.getAttribute("data-pledit");
    if (ab) { const p = (estado.planos || []).find(x => x.id === ab);
      if (p) { estado.plAberto = JSON.parse(JSON.stringify(p)); estado.plEsp = ""; renderPlanos(); } return; }
    const e = b.getAttribute("data-plesp");
    if (e) { estado.plEsp = e; renderEditorPlano(); return; }
    const rm = b.getAttribute("data-plrm");
    if (rm !== null && rm !== undefined && estado.plAberto) {
      estado.plAberto.procedimentos.splice(+rm, 1); renderEditorPlano();
      $("plAviso").textContent = "Procedimento retirado. Clique em Salvar para valer."; return; }
    const dl = b.getAttribute("data-pldel");
    if (dl) {
      if (!estado.admin) { toast("Só quem tem senha de gestão remove"); return; }
      if (b.dataset.ok !== "1") { b.dataset.ok = "1"; b.textContent = "Confirmar";
        setTimeout(() => { b.dataset.ok = ""; b.textContent = "Remover"; }, 6000); return; }
      await deleteDoc(doc(db, "planos", dl));
      await registra("Plano removido", dl, "");
      toast("Plano removido");
    }
  });

  ed.addEventListener("input", ev => {
    const p = estado.plAberto; if (!p) return;
    const iv = ev.target.getAttribute("data-plvalor");
    if (iv !== null) { p.procedimentos[+iv].valor = valorNum(ev.target.value); return; }
    const ic = ev.target.getAttribute("data-plcusto");
    if (ic !== null) { p.procedimentos[+ic].custo = valorNum(ev.target.value); }
  });
  ed.addEventListener("change", ev => {
    const p = estado.plAberto; if (!p) return;
    const f = ev.target.getAttribute("data-plface");
    if (f !== null) { p.procedimentos[+f].faces = ev.target.checked; return; }
    const u = ev.target.getAttribute("data-plusar");
    if (u !== null) { p.procedimentos[+u].usar = ev.target.checked; }
  });
}

/* importação do relatório de procedimentos por plano */
function extraiPlanos(wb) {
  const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
  if (!linhas.length) return [];
  const a = linhas[0];
  const col = nomes => colDe(a, nomes);
  const cPl = col(["plano", "tabela"]), cTr = col(["tratamento", "procedimento"]);
  if (!cPl || !cTr) return [];
  const cEsp = col(["especialidade", "grupo", "categoria"]);
  const cVal = col(["valor tratamento", "valor do tratamento", "valor"]);
  const cCus = col(["custo tratamento", "custo do tratamento", "custo"]);
  const mapa = {};
  for (const l of linhas) {
    const nomePlano = String(l[cPl] || "").trim();
    const trat = String(l[cTr] || "").trim();
    if (!nomePlano || !trat) continue;
    const id = "pl-" + slug(nomePlano).slice(0, 40);
    mapa[id] = mapa[id] || { id, nome: nomePlano, padrao: false, pagoConvenio: false, procedimentos: [] };
    mapa[id].procedimentos.push({ nome: trat, esp: cEsp ? String(l[cEsp] || "Outros").trim() : "Outros",
      valor: cVal ? valorNum(l[cVal]) : 0, custo: cCus ? valorNum(l[cCus]) : 0, faces: false, usar: true });
  }
  return Object.values(mapa);
}

async function gravaPlanos(lista) {
  const b = $("impPlOk");
  b.disabled = true;
  try {
    const antes = new Map((estado.planos || []).map(p => [p.id, p]));
    const lote = writeBatch(db);
    lista.forEach(p => {
      const a = antes.get(p.id);
      lote.set(doc(db, "planos", p.id), { ...p,
        padrao: a ? !!a.padrao : false, pagoConvenio: a ? !!a.pagoConvenio : false, ...assina() });
    });
    await lote.commit();
    await registra("Planos importados", "",
      lista.length + " planos, " + lista.reduce((s, p) => s + p.procedimentos.length, 0) + " procedimentos");
    b.textContent = "Pronto, " + lista.length + " planos no sistema";
    toast("Planos importados");
  } catch (e) { b.disabled = false; toast("Não consegui gravar: " + e.message); }
}

$("impPlArq") && ($("impPlArq").onchange = async () => {
  const alvo = $("impPlPreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const lista = extraiPlanos(await lerArquivo($("impPlArq")));
    if (!lista.length) {
      alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não reconheci o formato. ` +
        `Esperava as colunas PLANO e TRATAMENTO.</p>`;
      return;
    }
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>Plano</th><th class="n">Procedimentos</th><th class="n">Especialidades</th>` +
      `<th class="n">Valor médio</th></tr></thead><tbody>` +
      lista.map(p => {
        const com = p.procedimentos.filter(x => x.valor > 0);
        const med = com.length ? com.reduce((s, x) => s + x.valor, 0) / com.length : 0;
        return `<tr><td class="nome-prof">${esc(p.nome)}</td><td class="n">${p.procedimentos.length}</td>` +
          `<td class="n">${new Set(p.procedimentos.map(x => x.esp)).size}</td>` +
          `<td class="n">${med ? brl(med) : "—"}</td></tr>`;
      }).join("") + `</tbody></table></div>` +
      `<p class="pe" style="margin:12px 0">Reimportar substitui os procedimentos do mesmo plano, ` +
      `mas preserva qual é o plano padrão e a marcação de pago pelo convênio.</p>` +
      `<button class="btn-primario" id="impPlOk">Gravar ${lista.length} planos</button>`;
    $("impPlOk").onclick = () => gravaPlanos(lista);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});

/* ---------- tabela de percentuais ---------- */

function renderPct() {
  const c = cfgCom();
  if ($("pcPadrao") && document.activeElement !== $("pcPadrao")) $("pcPadrao").value = padraoPct();
  const pd = c.porDentista || {};
  $("tabPcDent").innerHTML = Object.keys(pd).length
    ? `<thead><tr><th>Dentista</th><th class="n">Percentual</th><th></th></tr></thead><tbody>` +
      Object.keys(pd).sort().map(k => `<tr><td><strong>${esc(k)}</strong></td>` +
        `<td class="n">${pd[k]}%</td>` +
        `<td class="acoes"><button class="btn-icone" data-pcdel="${esc(k)}">Remover</button></td></tr>`).join("") +
      `</tbody>`
    : `<tbody><tr><td><div class="vazio"><strong>Ninguém cadastrado ainda</strong>` +
      `Sem cadastro, todo mundo recebe o percentual padrão. Acrescente acima quem tem percentual próprio.</div></td></tr></tbody>`;

  const ex = c.excecoes || [];
  $("tabPcEx").innerHTML = ex.length
    ? `<thead><tr><th>Dentista</th><th>Procedimento</th><th>Como paga</th><th class="n">Quanto</th><th></th></tr></thead><tbody>` +
      ex.map((e, i) => `<tr><td>${esc(e.dentista) || `<span class="sub">todos</span>`}</td>` +
        `<td><strong>${esc(e.procedimento)}</strong></td>` +
        `<td>${e.tipo === "fixo" ? "valor fixo" : "percentual"}</td>` +
        `<td class="n">${e.tipo === "fixo" ? brl(e.valor) : e.valor + "%"}</td>` +
        `<td class="acoes"><button class="btn-icone" data-pcexdel="${i}">Remover</button></td></tr>`).join("") +
      `</tbody>`
    : `<tbody><tr><td><div class="vazio"><strong>Nenhuma exceção</strong>` +
      `É aqui que entram os combinados fora da regra, como prótese protocolo entregue por valor fixo, ` +
      `frenectomia da Gisele a 50% e raio X feito na sala.</div></td></tr></tbody>`;
}

async function gravaPct(novo) {
  try {
    await setDoc(doc(db, "config", "comissoes"), { ...cfgCom(), ...novo, em: new Date().toISOString(), por: estado.email });
    await registra("Percentuais de comissão alterados", "", "");
    $("pcAviso").textContent = "Guardado. Vale para os próximos lançamentos.";
  } catch (e) {
    $("pcAviso").textContent = String(e.code || "").includes("permission")
      ? "O banco recusou. Essa conta não está na lista de quem altera comissão."
      : "Não consegui guardar: " + e.message;
  }
}

function ligaPct() {
  if ($("pcSalvarPadrao")) $("pcSalvarPadrao").onclick = () =>
    gravaPct({ padrao: valorNum($("pcPadrao").value) || 8 });
  if ($("pcDentAdd")) $("pcDentAdd").onclick = () => {
    const n = $("pcDent").value.trim(), v = valorNum($("pcVal").value);
    if (!n || !v) { $("pcAviso").textContent = "Escreva o nome e o percentual."; return; }
    gravaPct({ porDentista: { ...(cfgCom().porDentista || {}), [n]: v } });
    $("pcDent").value = ""; $("pcVal").value = "";
  };
  if ($("apAdd")) $("apAdd").onclick = () => {
    const n = $("apNome").value.trim(), e = $("apEmail").value.trim().toLowerCase();
    if (!n || !e) { $("apAviso").textContent = "Preencha nome e e-mail."; return; }
    gravaAprov([...aprovadores(), { nome: n, email: e }]);
    $("apNome").value = ""; $("apEmail").value = "";
    $("apAviso").textContent = "Acrescentado. Ele passa a ver o botão de aprovar.";
  };
  if ($("pcExAdd")) $("pcExAdd").onclick = () => {
    const pr = $("pcExProc").value.trim(), v = valorNum($("pcExVal").value);
    if (!pr || !v) { $("pcAviso").textContent = "Escreva o procedimento e o valor."; return; }
    gravaPct({ excecoes: [...(cfgCom().excecoes || []),
      { dentista: $("pcExDent").value.trim(), procedimento: pr, tipo: $("pcExTipo").value, valor: v }] });
    $("pcExDent").value = ""; $("pcExProc").value = ""; $("pcExVal").value = "";
  };
}

function ligaCom() {
  ["cmDent", "cmProc", "cmValor", "cmPct", "cmLab", "cmColabVal"].forEach(id => {
    const e = $(id); if (e) e.oninput = previaCom;
  });
  if ($("cmSalvar")) $("cmSalvar").onclick = salvaCom;
  if ($("cmBaixa")) $("cmBaixa").onclick = baixaCom;
  if ($("cmExtrato")) $("cmExtrato").onclick = montaExtrato;
  ["cfDent", "cfMes", "cfAno", "cfSit"].forEach(id => {
    const e = $(id); if (e) e.onchange = renderCom;
  });
  if ($("cmData") && !$("cmData").value) $("cmData").value = hojeIso();
  /* mes e ano do filtro */
  const hoje = new Date();
  const sm = $("cfMes"), sa = $("cfAno");
  if (sm && !sm.options.length) {
    sm.innerHTML = MESES.map((m, i) => `<option value="${i + 1}">${m}</option>`).join("");
    sm.value = hoje.getMonth() + 1;
  }
  if (sa && !sa.options.length) {
    const a = hoje.getFullYear();
    sa.innerHTML = [a - 2, a - 1, a, a + 1].map(x => `<option value="${x}">${x}</option>`).join("");
    sa.value = a;
  }
}

/* ---------- extrato do dentista ---------- */
function montaExtrato() {
  const itens = comFiltradas();
  const dent = $("cfDent").value;
  const alvo = $("comExtrato");
  if (!itens.length) { toast("Nada para extrair neste filtro"); return; }
  const m = estado.marca || MARCA_PADRAO;
  const mes = MESES[+$("cfMes").value - 1], ano = $("cfAno").value;
  const porDent = {};
  itens.forEach(x => { (porDent[x.dentista] = porDent[x.dentista] || []).push(x); });
  const soma = l => l.reduce((s, x) => s + (+x.comissao || 0), 0);
  alvo.hidden = false;
  alvo.className = "rel-saida";
  alvo.style.setProperty("--r-cor", m.cor || MARCA_PADRAO.cor);
  alvo.style.setProperty("--r-cor2", m.cor2 || MARCA_PADRAO.cor2);
  alvo.innerHTML =
    `<header class="r-cabeca">` +
    (m.logo ? `<img class="r-logo" src="${esc(m.logo)}" alt="">` : "") +
    `<div class="r-ident"><strong>${esc(m.nome || MARCA_PADRAO.nome)}</strong>` +
    (m.unidade ? `<span>${esc(m.unidade)}</span>` : "") + `</div>` +
    `<div class="r-ref"><span>Extrato de comissões</span><strong>${mes} de ${ano}</strong></div></header>` +
    Object.keys(porDent).sort().map(d => {
      const l = porDent[d];
      return secao("Dentista: " + d,
        relTabela(["Data", "Paciente", "Procedimento", "Cobrado", "Deduções", "Base", "Regra", "Comissão", "Situação"],
          l.map(x => [dataBr(x.data), x.paciente, x.procedimento, brl(x.valor),
            brl((+x.lab || 0) + (+x.colabVal || 0)), brl(x.baseCalculo),
            x.tipo === "fixo" ? "valor fixo" : (x.pct || 0) + "%", brl(x.comissao),
            x.situacao === "paga" ? "paga em " + dataBr(String(x.pagoEm || "").slice(0, 10)) : "a pagar"])) +
        `<p class="r-total">Total de ${l.length} procedimentos · a receber <strong>${brl(soma(l.filter(x => x.situacao !== "paga")))}</strong>` +
        ` · já pago ${brl(soma(l.filter(x => x.situacao === "paga")))}</p>`);
    }).join("") +
    `<footer class="r-rodape"><div>Documento interno, emitido em ` +
    `${esc(new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }))}` +
    ` por ${esc(estado.nome || estado.email)}.</div>` +
    `<div>A comissão é calculada sobre o valor cobrado menos laboratório e dentista colaborador.</div></footer>`;
  alvo.scrollIntoView({ behavior: "smooth", block: "start" });
  toast(dent ? "Extrato de " + dent + " montado" : "Extrato de todos os dentistas montado");
}

/* ---------- backup ----------
   Tudo o que o sistema guarda vive no Firebase. Enquanto era painel de
   gestão, tudo bem. Agora que guarda prontuário, uma cópia fora daqui
   deixou de ser precaução. O formato é JSON de propósito: é texto puro,
   abre em qualquer lugar e não depende deste programa continuar existindo. */

/* Colecoes que a ponte com o Simples Dental pode escrever: so dado de
   paciente. Ficam de fora, de proposito, equipe, config, auditoria, comissoes,
   planos, catalogo, estoque, retiradas e contratos. */
const COLECOES_PONTE = ["cadastro", "contatos", "consultas", "agendaClinica",
  "orcamentos", "evolucoes", "procedimentos", "odontograma", "retornos",
  "limpezas", "financeiro", "exames"];

const COLECOES_BKP = [
  ["cadastro", "Cadastro de pacientes"], ["contatos", "Fichas e interações"],
  ["evolucoes", "Evolução clínica, o prontuário"], ["odontograma", "Odontogramas"],
  /* o alerta clínico saiu do documento de CRM e virou coleção própria; sem
     esta linha ele ficaria de fora da cópia, que é justamente onde não pode
     faltar. Quem pode gerar e baixar a cópia continua o mesmo. */
  ["alertas", "Alertas clínicos por paciente"],
  ["procedimentos", "Procedimentos com foto"], ["consultas", "Histórico de consultas"],
  ["agendaClinica", "Agenda de atendimento"], ["orcamentos", "Orçamentos"],
  ["retornos", "Fila de retorno"], ["proteses", "Próteses"], ["estoque", "Estoque"],
  ["financeiro", "Contas a receber"], ["limpezas", "Limpezas V+B"],
  ["exames", "Exames por dentista"], ["leads", "Prospecção de dentistas"],
  ["recuperacao", "Prospecção de perdidos"], ["precos", "Tabela de preços"],
  ["equipe", "Equipe"], ["profissionais", "Profissionais"], ["agenda", "Agendamentos e faltas"],
  ["compromissos", "Agenda da equipe"], ["tarefas", "Tarefas"], ["contratos", "Contratos"],
  ["indicadores", "Indicadores importados"], ["listas", "Listas"],
  ["auditoria", "Registro de alterações"], ["config", "Configurações"],
];

function baixaArquivo(nome, conteudo, tipo) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement("a");
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function geraBackup(comPlanilha) {
  const alvo = $("bkpAndamento");
  const b = comPlanilha ? $("bkpPlan") : $("bkpGerar");
  b.disabled = true;
  const dados = { gerado: new Date().toISOString(), por: estado.email,
    sistema: "Altamed Odontologia", colecoes: {} };
  const conta = [];
  try {
    for (const [col, rot] of COLECOES_BKP) {
      alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo ${esc(rot)}...</p>`;
      try {
        const snap = await getDocs(collection(db, col));
        dados.colecoes[col] = snap.docs.map(d => ({ _id: d.id, ...d.data() }));
        conta.push([rot, col, dados.colecoes[col].length]);
      } catch (e) { conta.push([rot, col, "sem acesso"]); }
    }
    const hoje = hojeIso();
    const total = conta.reduce((s, x) => s + (Number(x[2]) || 0), 0);
    baixaArquivo(`backup-altamed-${hoje}.json`, JSON.stringify(dados), "application/json");

    if (comPlanilha) {
      const wb = XLSX.utils.book_new();
      for (const [col, rot] of COLECOES_BKP) {
        const l = dados.colecoes[col];
        if (!l || !l.length) continue;
        const plano = l.map(x => {
          const o = {};
          for (const k of Object.keys(x)) {
            const v = x[k];
            if (v == null) { o[k] = ""; continue; }
            if (typeof v === "object") { o[k] = JSON.stringify(v).slice(0, 2000); continue; }
            /* foto em base64 não cabe e não serve numa planilha */
            o[k] = typeof v === "string" && v.startsWith("data:") ? "[imagem]" : v;
          }
          return o;
        });
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(plano), rot.slice(0, 28));
      }
      XLSX.writeFile(wb, `backup-altamed-${hoje}.xlsx`);
    }

    await setDoc(doc(db, "config", "backup"),
      { em: new Date().toISOString(), por: estado.email, porNome: estado.nome, registros: total });
    await registra("Backup gerado", "", total + " registros");
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>O que</th><th class="n">Registros</th></tr></thead><tbody>` +
      conta.filter(x => x[2] !== 0).map(x =>
        `<tr><td class="nome-prof">${esc(x[0])}</td><td class="n">${esc(x[2])}</td></tr>`).join("") +
      `<tr><td class="nome-prof">Total</td><td class="n">${total.toLocaleString("pt-BR")}</td></tr>` +
      `</tbody></table></div>` +
      `<p class="pe" style="margin:12px 0">Arquivo baixado. Guarde em dois lugares diferentes, ` +
      `como explicado abaixo.</p>`;
    toast("Backup gerado");
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui terminar: ${esc(e.message)}</p>`;
  }
  b.disabled = false;
}

function renderBkp() {
  const c = estado.cfgBackup || {};
  const dias = c.em ? Math.floor((Date.now() - new Date(c.em)) / 86400000) : null;
  $("bkpTiles").innerHTML =
    tile("Último backup", c.em ? dataBr(String(c.em).slice(0, 10)) : "nenhum",
      c.porNome ? "por " + esc(c.porNome) : "ainda não foi gerado", "destaque",
      dias == null || dias > 10 ? "crit" : dias > 7 ? "warn" : "ok") +
    tile("Registros na última cópia", c.registros ? c.registros.toLocaleString("pt-BR") : "—", "") +
    tile("Há quanto tempo", dias == null ? "—" : dias + (dias === 1 ? " dia" : " dias"),
      "o ideal é no máximo 7", "", dias == null || dias > 7 ? "crit" : "ok");
  $("bkpSub").textContent = dias == null ? "nunca foi feito"
    : dias > 7 ? "está atrasado" : "em dia";
  $("bkpOnde").innerHTML =
    `<p>A regra que vale para prontuário é simples: <strong>três cópias, em dois tipos de lugar, ` +
    `sendo uma fora da clínica</strong>. Hoje existe uma só, dentro do Firebase.</p>` +
    `<ol><li><strong>No computador da clínica</strong>, numa pasta própria de backup. É a cópia ` +
    `que você usa se precisar consultar alguma coisa rápido.</li>` +
    `<li><strong>Num HD externo ou pendrive</strong> que fique guardado, de preferência não ` +
    `na mesma sala do computador. Protege contra incêndio, roubo e sequestro de dados.</li>` +
    `<li><strong>Numa nuvem que não seja a mesma do sistema</strong>, com acesso só da direção. ` +
    `Aqui vale lembrar: é dado de saúde de paciente, então a conta não pode ser compartilhada ` +
    `com a equipe nem ficar em computador de uso comum.</li></ol>` +
    `<p class="sub">Gerar o backup lê o banco inteiro de uma vez, o que consome boa parte da cota ` +
    `diária gratuita de leitura. Uma vez por semana está bom; todo dia não.</p>`;
}

async function carregaBkp() {
  if (estado.bkpCarregado) return;
  estado.bkpCarregado = true;
  onSnapshot(doc(db, "config", "backup"), d => {
    estado.cfgBackup = d.exists() ? d.data() : {};
    if (!$("v-bkp").hidden) renderBkp();
  }, () => { estado.cfgBackup = {}; });
}

/* ---------- importação dos orçamentos ---------- */

/* a planilha pode trazer a data como texto brasileiro, como ISO, ou como o
   objeto Date que o leitor de xlsx devolve */
function dataIso(bruto) {
  if (bruto instanceof Date) return bruto.toISOString().slice(0, 10);
  const t = String(bruto ?? "").trim();
  const m = t.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  return "";
}

const SIT_IMPORT_ORC = {
  EM_ABERTO: "aberto", ABERTO: "aberto", "EM ABERTO": "aberto",
  EM_ANDAMENTO: "andamento", "EM ANDAMENTO": "andamento", ANDAMENTO: "andamento",
  APROVADO: "ganha", APROVADA: "ganha", GANHA: "ganha", ACEITO: "ganha",
  REPROVADO: "perdida", REPROVADA: "perdida", RECUSADO: "perdida",
  RECUSADA: "perdida", PERDIDA: "perdida", CANCELADO: "perdida",
};

function extraiOrcamentos(wb) {
  const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
  const achaCol = (l, nomes) => colDe(l, nomes);
  if (!linhas.length) return [];
  const a = linhas[0];
  const cNome = achaCol(a, ["paciente", "nome", "nome do paciente"]);
  const cData = achaCol(a, ["data", "data do orcamento", "data da proposta"]);
  if (!cNome || !cData) return [];
  const cSit = achaCol(a, ["situacao", "status", "etapa"]);
  const cVal = achaCol(a, ["valor", "total", "valor total"]);
  const cDesc = achaCol(a, ["descricao", "tratamento", "plano"]);
  const cProc = achaCol(a, ["procedimentos", "procedimento"]);
  const cProf = achaCol(a, ["profissional", "dentista"]);
  const cCpf = achaCol(a, ["cpf", "documento"]);
  const cTel = achaCol(a, ["telefone", "celular"]);
  const cId = achaCol(a, ["id", "codigo", "id do orcamento"]);

  const out = [];
  for (const l of linhas) {
    const nome = String(l[cNome] || "").trim();
    const data = dataIso(l[cData]);
    if (!nome || !data) continue;
    const bruto = normaliza(String(l[cSit] || "")).toUpperCase().replace(/ /g, "_");
    const id = cId && l[cId] ? "sd-" + String(l[cId]).trim()
      : "orc-" + data.replace(/-/g, "") + "-" + slug(nome).slice(0, 30);
    out.push({
      id, nome, cpf: cCpf ? soDigitos(l[cCpf]) : "", telefone: cTel ? String(l[cTel] || "").trim() : "",
      data, situacao: SIT_IMPORT_ORC[bruto] || "aberto",
      valor: cVal ? valorNum(l[cVal]) : null,
      tratamento: String((cProc && l[cProc]) || (cDesc && l[cDesc]) || "").trim().slice(0, 220),
      prof: cProf ? String(l[cProf] || "").trim() : "",
      origem: "Simples Dental",
    });
  }
  return out;
}

async function gravaOrcamentos(lista) {
  const b = $("impOrOk");
  const rot = b.textContent;
  b.disabled = true;
  try {
    for (let i = 0; i < lista.length; i += 400) {
      const lote = writeBatch(db);
      lista.slice(i, i + 400).forEach(x => lote.set(doc(db, "orcamentos", x.id), { ...x, ...assina() }));
      await lote.commit();
      b.textContent = `Gravando... ${Math.min(i + 400, lista.length)} de ${lista.length}`;
    }
    await registra("Orçamentos importados", "", lista.length + " propostas");
    b.textContent = "Pronto, " + lista.length + " orçamentos no funil";
    toast("Orçamentos importados");
  } catch (e) { b.disabled = false; b.textContent = rot; toast("Não consegui gravar: " + e.message); }
}

$("impOrArq") && ($("impOrArq").onchange = async () => {
  const alvo = $("impOrPreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const lista = extraiOrcamentos(await lerArquivo($("impOrArq")));
    if (!lista.length) {
      alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não reconheci o formato. ` +
        `Esperava pelo menos uma coluna de paciente e uma de data.</p>`;
      return;
    }
    const porSit = {};
    lista.forEach(x => {
      const k = x.situacao;
      porSit[k] = porSit[k] || { n: 0, v: 0 };
      porSit[k].n++; porSit[k].v += Number(x.valor) || 0;
    });
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>Etapa</th><th class="n">Propostas</th><th class="n">Valor</th></tr></thead><tbody>` +
      Object.keys(SIT_ORC).filter(k => porSit[k]).map(k =>
        `<tr><td class="nome-prof">${SIT_ORC[k][0]}</td><td class="n">${porSit[k].n}</td>` +
        `<td class="n">${brl(porSit[k].v)}</td></tr>`).join("") +
      `<tr><td class="nome-prof">Total</td><td class="n">${lista.length}</td>` +
      `<td class="n">${brl(lista.reduce((s, x) => s + (Number(x.valor) || 0), 0))}</td></tr></tbody></table></div>` +
      `<p class="pe" style="margin:12px 0">Reimportar atualiza as mesmas propostas em vez de duplicar, ` +
      `mas devolve a etapa ao que está na planilha.</p>` +
      `<button class="btn-primario" id="impOrOk">Gravar ${lista.length} orçamentos</button>`;
    $("impOrOk").onclick = () => gravaOrcamentos(lista);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});

/* ===================== procedimentos do paciente, com antes e depois =====
   Um documento por procedimento, não por paciente, para a foto caber: o
   Firestore limita cada documento a 1 MB e duas fotos comprimidas ocupam
   cerca de 120 KB. Enquanto o armazenamento de arquivos do Firebase não
   estiver ligado, a imagem vai reduzida para dentro do próprio registro.
   Serve para a equipe comparar, não como documentação clínica. */

const FOTO_LADO = 900;      /* maior lado da imagem guardada */
const FOTO_QUALIDADE = 0.62;

async function comprimeFoto(file) {
  if (!file) return "";
  if (!/^image\//.test(file.type)) throw new Error("Isso não é uma imagem.");
  const bmp = await createImageBitmap(file);
  const escala = Math.min(1, FOTO_LADO / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * escala);
  c.height = Math.round(bmp.height * escala);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close && bmp.close();
  return c.toDataURL("image/jpeg", FOTO_QUALIDADE);
}

async function carregaProcs() {
  if (estado.procsCarregado) return;
  estado.procsCarregado = true;
  onSnapshot(collection(db, "procedimentos"), snap => {
    estado.procs = snap.docs.map(d => d.data() ? { ...d.data(), idDoc: d.id } : null).filter(Boolean);
    if (!$("v-ficha").hidden) renderFichaAberta();
  }, () => { estado.procs = []; });
}

/* PROCEDIMENTOS E FOTOS CLÍNICAS — IDENTIDADE
   Antes: filtrava por `chaveDe(cpf, nome)`. Sem CPF, dois homônimos tinham a
   MESMA chave, então os procedimentos de um apareciam na ficha do outro, com
   as fotos de antes e depois junto. Foto clínica é o pior lugar possível para
   um vínculo por suposição.
   Agora: vale o `pid`. Registro antigo (sem `pid`) só é exibido como desta
   pessoa quando está na chave de CPF e um único cadastro tem esse CPF. O que
   está em chave de nome aparece como pendência de conferência, sem conteúdo e
   sem foto, e fica onde está: nada é copiado, mesclado ou apagado. */
const procsDe = p => {
  const pid = pidClinico(p);
  const cpf = soDigitos(p.cpf);
  /* procedimento atual é o que tem pid. O antigo, mesmo na chave de CPF, vai
     para a seção "Histórico legado". */
  if (!pid) return [];
  return (estado.procs || [])
    .filter(x => x.pid === pid)
    .sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
};
const procsPendentes = p => {
  const kNome = "n:" + slug(p.nome || ""), kMin = chaveMinuscula(p.nome);
  const cpf = soDigitos(p.cpf);
  const inseguro = !!cpf && cadastrosComOCpf(p) > 1;
  return (estado.procs || []).filter(x => !x.pid &&
    (x.chave === kNome || x.chave === kMin || (inseguro && x.chave === cpf)));
};

/* Uma foto de procedimento é uma imagem embutida, e só isso: `data:` de um
   tipo de imagem conhecido, seguido de base64. Qualquer outra coisa — um
   `javascript:`, um endereço de fora, texto solto, um tipo que não é imagem —
   não é exibida. Omitir uma foto estranha é melhor do que arriscar a ficha. */
const FOTO_EMBUTIDA = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
function fotoValida(v) {
  if (typeof v !== "string") return false;
  const s = v.trim();
  return s.length > 32 && s.length < 1400000 && FOTO_EMBUTIDA.test(s);
}

/* põe o endereço da imagem pela API do DOM, depois que o HTML já está na tela */
function ligaFotos(lista) {
  const porId = {};
  (lista || []).forEach(x => { porId[x.id] = x; });
  document.querySelectorAll("img.foto-proc[data-foto]").forEach(img => {
    const [id, qual] = String(img.getAttribute("data-foto")).split(":");
    const v = (porId[id] || {})[qual];
    if (fotoValida(v)) img.src = v;
    else img.closest("figure")?.remove();   /* não deixa quadro vazio na tela */
  });
}

function blocoProcedimentos(p) {
  const lista = procsDe(p);
  const pode = estado.admin || estado.dono || estado.lancamento !== false;
  /* o procedimento antigo não é mais só anunciado aqui: aparece na seção
     "Histórico legado", no fim da ficha, onde dá para conferir e decidir */
  return `<h4 style="margin:18px 0 8px">Procedimentos</h4>` +
    (pode ? `<div class="linha-form" style="margin-bottom:12px">` +
      `<div class="campo"><label for="pcNome">Procedimento</label>` +
      `<input id="pcNome" placeholder="limpeza, clareamento, implante..." autocomplete="off"></div>` +
      `<div class="campo"><label for="pcData">Data</label><input id="pcData" type="date" value="${hojeIso()}"></div>` +
      `<div class="campo"><label for="pcProf">Profissional</label><input id="pcProf" list="listaProfs" autocomplete="off"></div>` +
      `<div class="campo"><label for="pcValor">Valor</label><input id="pcValor" placeholder="0,00" inputmode="decimal" autocomplete="off"></div>` +
      `</div>` +
      `<div class="linha-form" style="margin-bottom:6px">` +
      `<div class="campo"><label for="pcAntes">Foto antes</label><input id="pcAntes" type="file" accept="image/*"></div>` +
      `<div class="campo"><label for="pcDepois">Foto depois</label><input id="pcDepois" type="file" accept="image/*"></div>` +
      `<div class="campo campo-botao"><button class="btn" id="pcSalvar">Salvar procedimento</button></div>` +
      `</div><p class="sub" id="pcAviso" style="margin:0 0 14px">As fotos são reduzidas antes de salvar. ` +
      `Use só com o consentimento do paciente, e lembre que imagem de antes e depois tem regra própria do CFO para divulgação.</p>` : "") +
    (lista.length
      ? `<div class="procs">` + lista.map(x => `<div class="proc-card">` +
          `<div class="proc-topo"><strong>${esc(x.nome)}</strong>` +
          `<span class="sub">${dataBr(x.data)}${x.prof ? " · " + esc(x.prof) : ""}` +
          `${x.valor != null ? " · " + brl(x.valor) : ""}</span>` +
          ((estado.admin || estado.dono) ? `<button class="btn-icone" data-procdel="${esc(x.id)}" style="margin-left:auto">Apagar</button>` : "") +
          `</div>` +
          /* A FOTO NÃO ENTRA NO HTML.
             `antes` e `depois` vinham do banco direto para dentro do `src`,
             por interpolação de texto. Conteúdo de banco não é marcação: um
             valor com aspas e um `onerror` viraria código rodando dentro da
             ficha clínica. Aqui sai só o lugar da imagem; o endereço é posto
             depois, pela API do DOM, e só se o formato for de imagem. */
          ((fotoValida(x.antes) || fotoValida(x.depois)) ? `<div class="proc-fotos">` +
            (fotoValida(x.antes)
              ? `<figure><img class="foto-proc" data-foto="${esc(x.id)}:antes" alt="Antes do procedimento ${esc(x.nome)}"><figcaption>Antes</figcaption></figure>` : "") +
            (fotoValida(x.depois)
              ? `<figure><img class="foto-proc" data-foto="${esc(x.id)}:depois" alt="Depois do procedimento ${esc(x.nome)}"><figcaption>Depois</figcaption></figure>` : "") +
            `</div>` : "") +
          `</div>`).join("") + `</div>`
      : `<div class="vazio"><strong>Nenhum procedimento registrado</strong>` +
        `Registre aqui o que foi feito, com foto de antes e depois quando fizer sentido.</div>`);
}

async function salvaProcedimento(p) {
  const av = $("pcAviso");
  /* TUDO É LIDO DA TELA AGORA, ANTES DE QUALQUER ESPERA.
     Comprimir foto demora, e durante essa espera a ficha pode se redesenhar ou
     o usuário pode abrir outro paciente. Os campos eram lidos DEPOIS da
     compressão: o procedimento saía com a data, o profissional e o valor que
     estivessem na tela no fim, que podiam ser de outra pessoa, colados às
     fotos da primeira. Nada aqui volta a olhar o DOM depois da primeira
     espera. */
  const nome = $("pcNome").value.trim();
  const dados = {
    nome,
    data: $("pcData").value || hojeIso(),
    prof: $("pcProf").value.trim(),
    valor: valorNum($("pcValor").value),
  };
  const arquivoAntes = $("pcAntes").files[0] || null;
  const arquivoDepois = $("pcDepois").files[0] || null;
  /* o paciente também é congelado aqui: nome e CPF saem do objeto da ficha
     que chamou, não de `fiAtual`, que pode ter mudado */
  const dono = { pid: pidClinico(p), nome: p.nome, cpf: soDigitos(p.cpf) };

  if (!nome) { av.textContent = "Falta o nome do procedimento."; return; }
  /* procedimento novo nasce preso ao cadastro: sem pid não se grava foto nem
     procedimento, porque depois não há como saber de quem é */
  if (!dono.pid) {
    av.textContent = "Não dá para registrar: este paciente não tem um cadastro único para identificar o procedimento.";
    return;
  }
  const trava = travaDe("procedimento", dono.pid);
  if (SALVANDO.has(trava)) return;
  SALVANDO.add(trava);
  const bt = $("pcSalvar");
  if (bt) bt.disabled = true;
  av.textContent = "Preparando as fotos...";
  try {
    const antes = await comprimeFoto(arquivoAntes);
    const depois = await comprimeFoto(arquivoDepois);
    const id = novoId("proc");
    await setDoc(doc(db, "procedimentos", id), {
      id, pid: dono.pid, esquema: 2, chave: "pid:" + dono.pid,
      cpf: dono.cpf, paciente: dono.nome,
      nome: dados.nome, data: dados.data, prof: dados.prof, valor: dados.valor,
      antes, depois, ...assina()
    });
    await registra("Procedimento registrado", id, dono.nome + " · " + dados.nome);
    /* o aviso só aparece se a ficha ainda for a mesma: escrever "salvo" na
       ficha de outro paciente faria pensar que o registro foi para ele */
    /* o aviso é procurado de novo: se a ficha foi redesenhada, o elemento
       guardado lá em cima já saiu da tela e escrever nele não aparece */
    const mesmaFicha = pidClinico(fiAtual) === dono.pid;
    if (mesmaFicha) { const a = $("pcAviso"); if (a) a.textContent = "Procedimento salvo."; toast("Procedimento salvo"); }
    else toast("Procedimento salvo em " + dono.nome);
  } catch (e) {
    const msg = /1048576|longer than|exceeds/i.test(String(e.message))
      ? "A foto ficou grande demais para o banco. Tente uma imagem menor."
      : "Não consegui salvar: " + e.message;
    const a = $("pcAviso");
    if (pidClinico(fiAtual) === dono.pid && a) a.textContent = msg;
    else toast("Não consegui salvar o procedimento de " + dono.nome + ": " + e.message);
  } finally { SALVANDO.delete(trava); const b = $("pcSalvar"); if (b) b.disabled = false; }
}

/* alerta clínico: coleção própria, um documento por cadastro. Se o banco ainda
   não tiver a regra desta coleção, a leitura falha sem derrubar a ficha e o
   alerta antigo continua aparecendo pelo caminho de leitura do legado. */
async function carregaAlertas() {
  if (estado.alertasCarregado) return;
  estado.alertasCarregado = true;
  onSnapshot(collection(db, "alertas"), snap => {
    const m = {};
    snap.docs.forEach(d => { const x = d.data(); if (x && x.pid) m[x.pid] = x; });
    estado.alertas = m;
    if (!$("v-ficha").hidden) renderFichaAberta();
  }, () => { estado.alertas = estado.alertas || {}; });
}

/* ===================== odontograma =====================
   Dentição permanente pela notação FDI. Cada dente tem cinco faces e cada
   face um estado. O desenho é um quadrado dividido em quatro triângulos,
   que são as faces laterais, mais um quadrado central, que é a oclusal nos
   posteriores e a incisal nos anteriores. Estados que valem para o dente
   inteiro, como ausente ou implante, pintam o dente todo. */

const DENTES_CIMA = [18,17,16,15,14,13,12,11,21,22,23,24,25,26,27,28];
const DENTES_BAIXO = [48,47,46,45,44,43,42,41,31,32,33,34,35,36,37,38];
const FACES = [["v","Vestibular"],["m","Mesial"],["o","Oclusal ou incisal"],["d","Distal"],["l","Lingual ou palatina"]];

const ODO_ESTADOS = {
  higido:    ["Hígido",              "#FFFFFF", false],
  cariado:   ["Cariado",             "#E3514B", false],
  restaurado:["Restaurado",          "#2E86C8", false],
  canal:     ["Tratamento de canal", "#8E6BD1", true],
  coroa:     ["Coroa",               "#F0A33C", true],
  implante:  ["Implante",            "#2FA98C", true],
  ausente:   ["Ausente",             "#9AA6B1", true],
  extrair:   ["Extração indicada",   "#C0392B", true],
  fraturado: ["Fraturado",           "#7D5A3C", false],
};
let odoPincel = "cariado";

async function carregaOdo() {
  if (estado.odoCarregado) return;
  estado.odoCarregado = true;
  onSnapshot(collection(db, "odontograma"), snap => {
    const m = {};
    snap.docs.forEach(d => { const x = d.data(); if (x && x.chave) m[x.chave] = { ...x, id: d.id }; });
    estado.odo = m;
    if (!$("v-ficha").hidden) renderFichaAberta();
  }, () => { estado.odo = {}; });
}

/* Tipo do dente pela posição na arcada, na notação FDI: o último dígito
   diz qual é. 1 e 2 incisivos, 3 canino, 4 e 5 pré-molares, 6 a 8 molares.
   Cada tipo tem um contorno próprio, desenhado aqui e não copiado de
   lugar nenhum, e as cinco faces são recortadas dentro desse contorno. */
function tipoDente(num) {
  const p = Number(String(num).slice(1));
  return p <= 2 ? "incisivo" : p === 3 ? "canino" : p <= 5 ? "premolar" : "molar";
}

/* contorno da face oclusal ou incisal, visto de cima */
function contornoOclusal(tipo, L) {
  const m = { molar: 0, premolar: 4, canino: 7, incisivo: 6 }[tipo];
  const x0 = m, x1 = L - m, r = tipo === "molar" ? 7 : tipo === "premolar" ? 9 : 5;
  if (tipo === "canino")
    return `M${L / 2},1 L${x1},${L * 0.42} L${L / 2},${L - 1} L${x0},${L * 0.42} Z`;
  if (tipo === "incisivo")
    return `M${x0},3 H${x1} a3,3 0 0 1 3,3 V${L - 6} a3,3 0 0 1 -3,3 H${x0} a3,3 0 0 1 -3,-3 V6 a3,3 0 0 1 3,-3 Z`;
  return `M${x0 + r},1 H${x1 - r} a${r},${r} 0 0 1 ${r},${r} V${L - r - 1} a${r},${r} 0 0 1 -${r},${r} H${x0 + r} a${r},${r} 0 0 1 -${r},-${r} V${r + 1} a${r},${r} 0 0 1 ${r},-${r} Z`;
}

/* silhueta da coroa vista de frente, com a raiz apontando para fora */
function silhuetaCoroa(tipo, L, A, paraCima) {
  const c = L / 2;
  const sobe = y => (paraCima ? y : A - y);      /* espelha a arcada de baixo */
  const P = (x, y) => `${x},${sobe(y)}`;
  if (tipo === "incisivo")
    return `M${P(c - 7, A)} L${P(c - 6, A - 9)} L${P(c - 3, 2)} L${P(c + 3, 2)} L${P(c + 6, A - 9)} L${P(c + 7, A)} Z`;
  if (tipo === "canino")
    return `M${P(c - 8, A)} L${P(c - 6, A - 10)} L${P(c - 2, 1)} L${P(c + 2, 1)} L${P(c + 6, A - 10)} L${P(c + 8, A)} Z`;
  if (tipo === "premolar")
    return `M${P(c - 9, A)} L${P(c - 9, A - 11)} L${P(c - 4, 3)} L${P(c - 1, 8)} L${P(c + 2, 3)} L${P(c + 9, A - 11)} L${P(c + 9, A)} Z`;
  return `M${P(c - 12, A)} L${P(c - 12, A - 12)} L${P(c - 8, 3)} L${P(c - 4, 9)} L${P(c, 3)} L${P(c + 4, 9)} L${P(c + 8, 3)} L${P(c + 12, A - 12)} L${P(c + 12, A)} Z`;
}

function denteSVG(num, dados, y, paraCima) {
  const L = 44, g = 13, A = 26;        /* lado do dente, centro, altura da coroa */
  const c = (L - g) / 2;
  const tipo = tipoDente(num);
  const est = dados || {};
  const inteiro = Object.values(est).find(v => ODO_ESTADOS[v] && ODO_ESTADOS[v][2]);
  const cor = f => {
    const e = inteiro || est[f] || "higido";
    return ODO_ESTADOS[e] ? ODO_ESTADOS[e][1] : "#FFFFFF";
  };
  const rot = n => ODO_ESTADOS[(inteiro || est[n] || "higido")][0];
  const tri = {
    v: `0,0 ${L},0 ${L - c},${c} ${c},${c}`,
    d: `${L},0 ${L},${L} ${L - c},${L - c} ${L - c},${c}`,
    l: `0,${L} ${L},${L} ${L - c},${L - c} ${c},${L - c}`,
    m: `0,0 ${c},${c} ${c},${L - c} 0,${L}`,
  };
  const cid = "corte" + num + (seqOdo++);
  /* a coroa fica acima do mapa de faces na arcada de cima e abaixo na de
     baixo, como no odontograma de papel */
  const yCoroa = paraCima ? y - A - 2 : y + L + 2;
  return `<g class="dente" data-dente="${num}" transform="translate(0,0)">` +
    `<g transform="translate(0,${yCoroa})"><path class="coroa" d="${silhuetaCoroa(tipo, L, A, paraCima)}" ` +
    `fill="${inteiro ? cor("v") : "#FBFCFD"}"><title>Dente ${num}, ${tipo}</title></path></g>` +
    `<g transform="translate(0,${y})">` +
    `<defs><clipPath id="${cid}"><path d="${contornoOclusal(tipo, L)}"/></clipPath></defs>` +
    `<g clip-path="url(#${cid})">` +
    Object.entries(tri).map(([f, p]) =>
      `<polygon class="face" data-face="${f}" points="${p}" fill="${cor(f)}">` +
      `<title>Dente ${num}, ${FACES.find(x => x[0] === f)[1]}: ${rot(f)}</title></polygon>`).join("") +
    `<rect class="face" data-face="o" x="${c}" y="${c}" width="${g}" height="${g}" fill="${cor("o")}">` +
    `<title>Dente ${num}, oclusal ou incisal: ${rot("o")}</title></rect>` +
    `</g>` +
    `<path class="contorno" d="${contornoOclusal(tipo, L)}" fill="none"/>` +
    (inteiro === "ausente" || inteiro === "extrair"
      ? `<path class="xis" d="M4,4 L${L - 4},${L - 4} M${L - 4},4 L4,${L - 4}" fill="none"/>` : "") +
    `</g></g>`;
}
let seqOdo = 0;

function arcadaSVG(nums, dados, paraCima) {
  const L = 44, esp = 51, A = 26;
  const largura = nums.length * esp;
  const altura = L + A + 20;
  const yD = paraCima ? A + 2 : 16;                 /* onde começa o mapa de faces */
  const yN = paraCima ? altura - 5 : 11;            /* onde fica o número */
  return `<svg class="arcada" viewBox="0 0 ${largura} ${altura}" width="${largura}" height="${altura}" role="img">` +
    nums.map((n, i) =>
      `<g transform="translate(${i * esp + 3},0)">` + denteSVG(n, dados[n], yD, paraCima) +
      `<text class="num-dente" x="${L / 2}" y="${yN}" text-anchor="middle">${n}</text></g>`).join("") +
    `</svg>`;
}

function blocoOdontograma(p) {
  /* IDENTIDADE: o odontograma passa a morar em "pid:<id do cadastro>". A chave
     antiga era o CPF ou o NOME, e a de nome é a mesma para todos os homônimos:
     dois pacientes diferentes desenhavam no mesmo odontograma. Sem um id
     estável não se lê nem se grava nada aqui. */
  const alvo = chaveClinica(p);
  if (!alvo) return blocoSemIdentidade("Odontograma", p);
  const d = (estado.odo || {})[alvo] || { dentes: {} };
  /* se há desenho em andamento DESTA pessoa, a tela mostra o desenho, não o
     que está gravado: uma atualização do banco no meio da edição redesenhava
     a ficha e apagava as marcações que o dentista ainda não tinha salvado */
  const den = rascunhoOdoDe(pidClinico(p)) || d.dentes || {};
  const antigo = odoLegadoDe(p);
  const marcados = Object.values(den).reduce((s, t) => s + Object.keys(t || {}).length, 0);
  return `<h4 style="margin:18px 0 8px">Odontograma</h4>` +
    /* o odontograma antigo tem lugar próprio na seção "Histórico legado" */
    `<div class="odo-paleta" role="group" aria-label="Estado a aplicar">` +
    Object.entries(ODO_ESTADOS).map(([k, [rot, cor]]) =>
      `<button class="odo-tinta${k === odoPincel ? " ativo" : ""}" data-tinta="${k}">` +
      `<span class="bolha" style="background:${cor}"></span>${rot}</button>`).join("") +
    `</div>` +
    `<div class="odo-mapa" id="odoMapa">` +
    arcadaSVG(DENTES_CIMA, den, true) +
    arcadaSVG(DENTES_BAIXO, den, false) +
    `</div>` +
    `<div class="odo-barra">` +
    /* o contador tem id próprio: quem redesenha só o mapa atualiza este texto
       junto, senão a tela mostra faces marcadas e diz que não há nenhuma */
    `<span class="sub" id="odoContador" style="flex:1 1 180px;min-width:0">${textoContadorOdo(marcados)}` +
    (d.em ? ` · última alteração em ${dataBr(String(d.em).slice(0, 10))} por ${esc(d.porNome || d.por || "")}` : "") +
    `</span>` +
    `<button class="btn" id="odoSalvar" style="margin-left:auto">Salvar odontograma</button>` +
    `<button class="btn-icone" id="odoLimpar">Limpar tudo</button></div>` +
    `<p class="sub" id="odoAviso" style="margin:8px 0 0">Escolha o estado acima e clique na face do dente. ` +
    `Clicar de novo na mesma face volta para hígido.</p>`;
}

/* o desenho é editado na tela e só vai para o banco quando a pessoa salva,
   para não gravar um registro a cada clique.

   O rascunho fica PRESO ao `pid` de quem está aberto. Antes era uma variável
   solta: o desenho começado na ficha de A continuava em memória ao abrir a
   ficha de B, e o primeiro toque em B partia da chave ANTIGA (CPF ou nome),
   trazendo para dentro as faces de outra pessoa. Agora o rascunho carrega o
   dono, e tudo o que o lê confere o dono antes de usar.

   Um rascunho POR PACIENTE: antes era um só, e abrir outra ficha jogava fora
   o desenho que estava em andamento. Guardando por `pid`, trocar de ficha e
   voltar não perde trabalho, e terminar de salvar um paciente não encosta no
   desenho do outro. */
const odoRascunhos = Object.create(null);   /* pid -> { pid, dentes } */
let odoRascunho = null;                      /* o do paciente aberto */

const rascunhoOdoDe = pid => (pid && odoRascunhos[pid]) ? odoRascunhos[pid].dentes : null;
const soltaRascunhoOdo = pid => {
  /* sem pid, solta só o que está aberto; nunca varre os outros */
  const alvo = pid || (odoRascunho && odoRascunho.pid);
  if (alvo) delete odoRascunhos[alvo];
  if (!pid || (odoRascunho && odoRascunho.pid === pid)) odoRascunho = null;
};
/* chamado ao abrir uma ficha: aponta para o rascunho daquele paciente, se
   houver, sem apagar o dos outros */
const retomaRascunhoOdo = pid => { odoRascunho = (pid && odoRascunhos[pid]) || null; };
const copiaDesenho = d => JSON.parse(JSON.stringify(d || {}));
/* comparação estável: a ordem em que as faces foram marcadas não importa,
   só quais faces estão marcadas e com quê */
/* ===== O CONTADOR ANDA JUNTO COM O DESENHO =====
   Marcar uma face redesenha só o mapa, para não refazer a ficha inteira a cada
   toque. O texto "nenhuma face marcada" ficava parado onde estava desde o
   último desenho completo, então a tela mostrava dentes pintados e, logo
   abaixo, dizia que não havia nada marcado. Quem olha o contador para conferir
   o que marcou recebia informação errada. Agora quem redesenha o mapa
   redesenha o contador, nos quatro caminhos: marcar, desmarcar, limpar tudo e
   reabrir a ficha. */
const contaFaces = d => Object.values(d || {})
  .reduce((s, t) => s + Object.keys(t || {}).length, 0);
const textoContadorOdo = n =>
  n ? n + (n === 1 ? " face marcada" : " faces marcadas") : "nenhuma face marcada";
function desenhaOdo(dentes) {
  const mapa = $("odoMapa");
  if (mapa) mapa.innerHTML = arcadaSVG(DENTES_CIMA, dentes, true) +
    arcadaSVG(DENTES_BAIXO, dentes, false);
  const c = $("odoContador");
  if (!c) return;
  /* só a contagem muda; o resto do texto, como a data da última alteração,
     continua a cargo do desenho completo da ficha */
  if (c.firstChild && c.firstChild.nodeType === 3)
    c.firstChild.nodeValue = textoContadorOdo(contaFaces(dentes));
  else c.textContent = textoContadorOdo(contaFaces(dentes));
}

function mesmoDesenho(a, b) {
  const canon = d => JSON.stringify(Object.keys(d || {}).sort().map(n =>
    [n, Object.keys(d[n] || {}).sort().map(f => [f, d[n][f]])]));
  return canon(a) === canon(b);
}

/* QUAL FACE O DEDO ENCOSTOU.
   O desenho não pode depender do evento `click`. O navegador só cria `click`
   quando o apertar e o soltar caem no MESMO elemento, e a ficha se redesenha
   a cada atualização que chega do banco: se um redesenho acontecer entre
   apertar e soltar, o elemento é trocado, o `click` não nasce e o toque não
   faz nada. Medido: `pointerdown`, `mousedown` e `mouseup` chegam na face
   certa e nenhum `click` é criado. Para quem está usando, isso é o dente que
   não responde.
   Então o toque é reconhecido por conta própria: guarda qual face foi apertada
   e, ao soltar, aplica se for a mesma. A comparação é por dente e face, não
   pelo elemento, justamente para sobreviver ao redesenho. */
let odoApertado = null;

function odoPressiona(ev) {
  const face = ev.target.closest?.(".face");
  const g = face && face.closest(".dente");
  odoApertado = g ? { dente: g.getAttribute("data-dente"), face: face.getAttribute("data-face") } : null;
}
function odoSolta(ev) {
  const alvo = odoApertado;
  odoApertado = null;
  if (!alvo) return;
  const face = ev.target.closest?.(".face");
  const g = face && face.closest(".dente");
  if (!g) return;
  if (g.getAttribute("data-dente") !== alvo.dente || face.getAttribute("data-face") !== alvo.face) return;
  marcaFace(alvo.dente, alvo.face);
}

function marcaFace(num, f) {
  if (!fiAtual) return;
  /* IDENTIDADE: o primeiro toque parte do odontograma DESTE pid, nunca da
     chave antiga. Sem pid não há onde gravar, então não há o que editar. */
  const pid = pidClinico(fiAtual);
  if (!pid) return;
  if (!odoRascunhos[pid])
    odoRascunhos[pid] = { pid, dentes: copiaDesenho(((estado.odo || {})["pid:" + pid] || {}).dentes) };
  odoRascunho = odoRascunhos[pid];
  const dentes = odoRascunho.dentes;
  const atual = (dentes[num] || {})[f];
  dentes[num] = dentes[num] || {};
  if (atual === odoPincel) delete dentes[num][f];
  else dentes[num][f] = odoPincel;
  if (!Object.keys(dentes[num]).length) delete dentes[num];
  desenhaOdo(dentes);
}

async function salvaOdo(p) {
  /* grava SEMPRE em "pid:<id>", nunca na chave de nome. Sem id estável não
     grava: é melhor recusar do que desenhar no odontograma de outra pessoa. */
  const chave = chaveClinica(p);
  if (!chave) {
    if ($("odoAviso")) $("odoAviso").textContent =
      "Não dá para salvar: este paciente não tem um cadastro único para identificar o odontograma.";
    return;
  }
  /* só aproveita o rascunho se ele for DESTA pessoa: um rascunho de outra
     ficha nunca é gravado aqui */
  const pid = pidClinico(p);
  const trava = travaDe("odontograma", pid);
  if (SALVANDO.has(trava)) return;
  SALVANDO.add(trava);
  /* CÓPIA DO DESENHO, não o próprio rascunho.
     O que vai para o banco é uma cópia tirada agora. Enquanto a gravação está
     em andamento o dentista continua marcando, e o rascunho é o mesmo objeto:
     sem a cópia, as marcações feitas durante a espera entravam no documento
     sem ninguém ter mandado salvar, e logo depois eram descartadas junto. */
  const dentes = copiaDesenho(rascunhoOdoDe(pid) || ((estado.odo || {})[chave] || {}).dentes || {});
  const bt = $("odoSalvar");
  if (bt) bt.disabled = true;
  try {
    await setDoc(doc(db, "odontograma", chave), {
      chave, pid, esquema: 2,
      cpf: soDigitos(p.cpf), paciente: p.nome, dentes, ...assina()
    });
    await registra("Odontograma alterado", chave, p.nome);
    /* Só descarta o rascunho se ele ainda for EXATAMENTE o que foi enviado.
       Se a pessoa marcou mais alguma coisa durante a gravação, o rascunho
       fica: aquilo ainda não foi salvo, continua na tela e vai na próxima
       gravação. E o rascunho tem de ser desta pessoa: terminar de salvar A
       nunca mexe no desenho em andamento de B. */
    if (odoRascunhos[pid] && mesmoDesenho(odoRascunhos[pid].dentes, dentes))
      soltaRascunhoOdo(pid);
    const mesma = pidClinico(fiAtual) === pid;
    if (mesma && $("odoAviso")) $("odoAviso").textContent = "Odontograma salvo.";
    toast(mesma ? "Odontograma salvo" : "Odontograma de " + p.nome + " salvo");
  } catch (e) {
    const msg = "Não consegui salvar: " + e.message;
    if (pidClinico(fiAtual) === pid && $("odoAviso")) $("odoAviso").textContent = msg;
    else toast(msg);
  } finally { SALVANDO.delete(trava); const b = $("odoSalvar"); if (b) b.disabled = false; }
}

/* ---------- importar o histórico para dentro da grade da Agenda ----------
   Cada atendimento vira um documento próprio, porque a grade precisa dele
   individual para posicionar na hora certa. O identificador é derivado do
   dia, da hora e do nome, então reimportar a mesma planilha atualiza em
   vez de criar cópia. */
const SIT_IMPORT = {
  AGENDADA: "agendada", CONFIRMADA: "confirmada", FINALIZADA: "finalizada",
  FALTA: "falta", CANCELADA: "cancelada", ATENDIDA: "finalizada",
  "PACIENTE AGUARDANDO": "aguardando", "EM ATENDIMENTO": "atendimento",
};

function extraiAgendaHist(wb) {
  const itens = [];
  wb.SheetNames.forEach(nome => {
    const linhas = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, defval: null, blankrows: false });
    let hi = -1;
    for (let i = 0; i < Math.min(linhas.length, 25); i++) {
      const t = normaliza((linhas[i] || []).join("|"));
      if ((t.includes("PACIENTE") || t.includes("NOME")) && t.includes("DATA")) { hi = i; break; }
    }
    if (hi < 0) return;
    const cab = (linhas[hi] || []).map(x => normaliza(x));
    const ix = (...ks) => cab.findIndex(c => c && ks.some(k => c.includes(k)));
    const iNome = ix("PACIENTE", "NOME"), iData = ix("DATA"), iHora = ix("HORA"),
      iProf = ix("PROFISSIONAL", "DENTISTA"), iProc = ix("PROCEDIMENTO", "TRATAMENTO"),
      iSit = ix("SITUACAO", "STATUS"), iCpf = ix("CPF", "DOCUMENTO");
    if (iNome < 0 || iData < 0) return;
    for (let i = hi + 1; i < linhas.length; i++) {
      const L = linhas[i] || [];
      const nm = String(L[iNome] ?? "").trim();
      if (!nm) continue;
      const bruto = L[iData];
      let data = "";
      if (bruto instanceof Date) data = bruto.toISOString().slice(0, 10);
      else { const t = String(bruto ?? "").trim();
        const m = t.match(/(\d{2})\/(\d{2})\/(\d{4})/);
        data = m ? `${m[3]}-${m[2]}-${m[1]}` : (/^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : ""); }
      if (!data) continue;
      let hora = "00:00";
      if (iHora >= 0) { const mh = String(L[iHora] ?? "").match(/(\d{1,2})[:h](\d{2})/);
        if (mh) hora = `${String(mh[1]).padStart(2, "0")}:${mh[2]}`; }
      const sb = normaliza(iSit >= 0 ? L[iSit] : "");
      let situacao = "outra";
      for (const [k, v] of Object.entries(SIT_IMPORT)) if (sb.includes(k)) { situacao = v; break; }
      const cpf = iCpf >= 0 ? soDigitos(L[iCpf]) : "";
      itens.push({
        id: "hist-" + data.replace(/-/g, "") + "-" + hora.replace(":", "") + "-" + slug(nm).slice(0, 34),
        data, hora, duracao: 30, nome: nm, cpf, telefone: "",
        prof: iProf >= 0 ? String(L[iProf] ?? "").trim() : "",
        cadeira: "", proc: iProc >= 0 ? String(L[iProc] ?? "").trim() : "",
        situacao, rotulo: "", cor: "#B0BAC5", origem: "histórico do Simples Dental"
      });
    }
  });
  const vistos = new Set();
  return itens.filter(x => vistos.has(x.id) ? false : (vistos.add(x.id), true));
}

async function gravaAgendaHist(lista) {
  const btn = $("impHaOk");
  if (btn) { btn.disabled = true; btn.textContent = "Gravando..."; }
  try {
    let lote = writeBatch(db), n = 0, feitos = 0;
    for (const x of lista) {
      lote.set(doc(db, "agendaClinica", x.id), { ...x, em: new Date().toISOString(), por: estado.email });
      n++; feitos++;
      if (n >= 400) { await lote.commit(); lote = writeBatch(db); n = 0;
        if (btn) btn.textContent = `Gravando... ${feitos} de ${lista.length}`; }
    }
    if (n) await lote.commit();
    await registra("Histórico levado para a agenda", "", `${lista.length} atendimentos`);
    toast(`${lista.length} atendimentos na agenda`);
    if (btn) btn.textContent = "Gravado";
  } catch (e) {
    toast("Parou no meio: " + e.message);
    if (btn) { btn.disabled = false; btn.textContent = "Continuar de onde parou"; }
  }
}

$("impHaArq") && ($("impHaArq").onchange = async () => {
  const alvo = $("impHaPreview");
  alvo.innerHTML = `<p class="pe" style="margin-top:12px">Lendo o arquivo...</p>`;
  try {
    const wb = await lerArquivo($("impHaArq"));
    const lista = extraiAgendaHist(wb);
    if (!lista.length) {
      alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não reconheci o formato. Esperava colunas de paciente e data.</p>`;
      return;
    }
    const anos = {};
    lista.forEach(x => { const a = x.data.slice(0, 4); anos[a] = (anos[a] || 0) + 1; });
    alvo.innerHTML = `<div class="rolagem" style="margin-top:14px"><table>` +
      `<thead><tr><th>Ano</th><th class="n">Atendimentos</th></tr></thead><tbody>` +
      Object.keys(anos).sort().map(a => `<tr><td class="nome-prof">${esc(a)}</td><td class="n">${anos[a]}</td></tr>`).join("") +
      `<tr><td class="nome-prof">Total</td><td class="n">${lista.length}</td></tr></tbody></table></div>` +
      `<p class="pe" style="margin:12px 0">São ${lista.length} gravações, uma por atendimento. ` +
      `O plano gratuito do Firebase permite 20 mil por dia, então isso cabe, mas não rode outra importação grande hoje. ` +
      `Se parar no meio, o botão deixa continuar sem repetir o que já entrou.</p>` +
      `<button class="btn-primario" id="impHaOk">Levar ${lista.length} atendimentos para a agenda</button>`;
    $("impHaOk").onclick = () => gravaAgendaHist(lista);
  } catch (e) {
    alvo.innerHTML = `<p class="aviso-login" style="margin-top:12px">Não consegui ler: ${esc(e.message)}</p>`;
  }
});
