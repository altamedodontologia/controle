import { initializeTestEnvironment, assertFails, assertSucceeds }
  from "@firebase/rules-unit-testing";
import { doc, setDoc, updateDoc, deleteDoc, getDoc } from "firebase/firestore";
import fs from "node:fs";

const DONA = "marketing@altamedodontologia.com.br";
const env = await initializeTestEnvironment({
  projectId: "altamed-teste",
  firestore: { rules: fs.readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 }
});

const quem = (email) => env.authenticatedContext(email, { email, email_verified: true }).firestore();

// semeia sem passar pelas regras
await env.withSecurityRulesDisabled(async (c) => {
  const d = c.firestore();
  for (const e of ["ana@altamed.com", "gestao@altamed.com", "leandro@altamed.com", "financeiro@altamed.com"])
    await setDoc(doc(d, "equipe", e), { nome: e, admin: e === "gestao@altamed.com",
      gerencia: e === "gestao@altamed.com", financeiro: false });
  await setDoc(doc(d, "equipe", "outragerencia@altamed.com"),
    { nome: "Outra gerencia", admin: true, gerencia: true, financeiro: true });
  await setDoc(doc(d, "equipe", "desligado@altamed.com"),
    { nome: "Desligado", admin: false, gerencia: false, financeiro: false, desativado: true });
  await setDoc(doc(d, "equipe", "descartavel@altamed.com"),
    { nome: "Descartavel", admin: false, gerencia: false, financeiro: false });
  await setDoc(doc(d, "auditoria", "a1"), { o: "apagou algo", quem: "gestao@altamed.com" });
  await setDoc(doc(d, "config", "aprovadores"), { emails: ["leandro@altamed.com"],
    comissoes: ["financeiro@altamed.com"] });
  await setDoc(doc(d, "config", "comissoes"), { padrao: 8 });
  for (const k of ["p1","p2","p3","p4","p5","p6"])
    await setDoc(doc(d, "evolucoes", k), { chave: k, nome: "Paciente "+k,
      itens: [{id:"e1",data:"2026-01-10",texto:"primeira"},
              {id:"e2",data:"2026-02-10",texto:"segunda"},
              {id:"e3",data:"2026-03-10",texto:"terceira"}] });
  for (const id of ["o1","o2","o3","o4","o5"])
    await setDoc(doc(d, "orcamentos", id),
      { nome: "Paciente", valor: 800, valorTabela: 1000, aprovacao: "analise" });
});

const carimbo = (email) => ({ aprovacao: "aprovado", decididoPor: email,
  decididoEm: new Date().toISOString() });

let ok = 0, falhou = 0;
async function caso(nome, esperado, fn) {
  try { await (esperado === "passa" ? assertSucceeds : assertFails)(fn()); 
        console.log(`  OK   ${nome}`); ok++; }
  catch { console.log(`  ERRO ${nome}  <-- comportamento diferente do esperado`); falhou++; }
}

console.log("\n== O furo que a auditoria achou ==");
await caso("equipe comum NAO aprova o proprio orcamento", "recusa",
  () => updateDoc(doc(quem("ana@altamed.com"), "orcamentos", "o1"), carimbo("ana@altamed.com")));
await caso("gestao NAO aprova sem estar na lista", "recusa",
  () => updateDoc(doc(quem("gestao@altamed.com"), "orcamentos", "o2"), carimbo("gestao@altamed.com")));
await caso("gestao NAO se nomeia aprovadora", "recusa",
  () => setDoc(doc(quem("gestao@altamed.com"), "config", "aprovadores"),
               { emails: ["gestao@altamed.com"] }));

console.log("\n== Quem deve conseguir, consegue ==");
await caso("aprovador decide e assina com o proprio e-mail", "passa",
  () => updateDoc(doc(quem("leandro@altamed.com"), "orcamentos", "o1"), carimbo("leandro@altamed.com")));
await caso("conta dona decide", "passa",
  () => updateDoc(doc(quem(DONA), "orcamentos", "o2"), carimbo(DONA)));

console.log("\n== Fraudes mais finas ==");
await caso("aprovador NAO assina no lugar de outro", "recusa",
  () => updateDoc(doc(quem("leandro@altamed.com"), "orcamentos", "o3"), carimbo("ana@altamed.com")));
await caso("equipe NAO cria orcamento ja nascido aprovado", "recusa",
  () => setDoc(doc(quem("ana@altamed.com"), "orcamentos", "novo1"),
       { nome: "X", valor: 500, ...carimbo("ana@altamed.com") }));

console.log("\n== O trabalho normal nao pode quebrar ==");
await caso("equipe edita o valor sem encostar na decisao", "passa",
  () => updateDoc(doc(quem("ana@altamed.com"), "orcamentos", "o4"), { valor: 900 }));
await caso("equipe devolve a proposta para analise", "passa",
  () => updateDoc(doc(quem("ana@altamed.com"), "orcamentos", "o5"),
       { valor: 700, aprovacao: "analise", decididoPor: "", decididoEm: "" }));
await caso("equipe cria orcamento comum em analise", "passa",
  () => setDoc(doc(quem("ana@altamed.com"), "orcamentos", "novo2"),
       { nome: "Y", valor: 500, aprovacao: "analise" }));
await caso("gestao continua editando o resto da configuracao", "passa",
  () => setDoc(doc(quem("gestao@altamed.com"), "config", "retornos"), { limpeza: 6 }));

console.log("\n== Comissao: quem mexe no proprio pagamento ==");
await caso("gestao NAO altera os percentuais de comissao", "recusa",
  () => setDoc(doc(quem("gestao@altamed.com"), "config", "comissoes"), { padrao: 99 }));
await caso("aprovador altera os percentuais", "passa",
  () => setDoc(doc(quem("leandro@altamed.com"), "config", "comissoes"), { padrao: 10 }));
await caso("conta dona altera os percentuais", "passa",
  () => setDoc(doc(quem(DONA), "config", "comissoes"), { padrao: 8 }));
await caso("equipe comum NAO altera os percentuais", "recusa",
  () => setDoc(doc(quem("ana@altamed.com"), "config", "comissoes"), { padrao: 50 }));
await caso("quem esta na lista de comissao altera os percentuais", "passa",
  () => setDoc(doc(quem("financeiro@altamed.com"), "config", "comissoes"), { padrao: 9 }));
await caso("quem altera comissao NAO vira aprovador de valor", "recusa",
  () => updateDoc(doc(quem("financeiro@altamed.com"), "orcamentos", "o4"),
       { aprovacao:"aprovado", decididoPor:"financeiro@altamed.com", decididoEm:new Date().toISOString() }));
await caso("quem altera comissao NAO se acrescenta na lista", "recusa",
  () => setDoc(doc(quem("financeiro@altamed.com"), "config", "aprovadores"),
       { emails:["financeiro@altamed.com"], comissoes:["financeiro@altamed.com"] }));


const tres = [{id:"e1",data:"2026-01-10",texto:"primeira"},
              {id:"e2",data:"2026-02-10",texto:"segunda"},
              {id:"e3",data:"2026-03-10",texto:"terceira"}];
const pront = (chave, itens) => setDoc(doc(quem("ana@altamed.com"), "evolucoes", chave),
  { chave, nome: "Paciente", itens });

console.log("\n== Prontuario: o que a auditoria achou ==");
await caso("equipe NAO zera o prontuario gravando lista vazia", "recusa",
  () => pront("p1", []));
await caso("equipe NAO encolhe o prontuario de 3 para 2", "recusa",
  () => pront("p2", tres.slice(0, 2)));
await caso("conta dona tambem nao encolhe o prontuario", "recusa",
  () => setDoc(doc(quem(DONA), "evolucoes", "p3"), { chave:"p3", itens: tres.slice(0,1) }));

console.log("\n== Prontuario: o trabalho normal continua ==");
await caso("equipe acrescenta uma evolucao (3 para 4)", "passa",
  () => pront("p4", [...tres, {id:"e4",data:"2026-04-10",texto:"quarta"}]));
await caso("reimportar o mesmo conteudo (3 para 3)", "passa",
  () => pront("p5", tres));
await caso("equipe cria prontuario de paciente novo", "passa",
  () => pront("novoPaciente", [tres[0]]));
await caso("equipe NAO apaga o documento do prontuario", "recusa",
  () => deleteDoc(doc(quem("ana@altamed.com"), "evolucoes", "p6")));
await caso("conta dona apaga o documento do prontuario", "passa",
  () => deleteDoc(doc(quem(DONA), "evolucoes", "p6")));


console.log("\n== Equipe: derrubar o acesso de um colega ==");
await caso("gerencia NAO apaga o cadastro de um colega", "recusa",
  () => deleteDoc(doc(quem("gestao@altamed.com"), "equipe", "ana@altamed.com")));
await caso("conta dona apaga cadastro", "passa",
  () => deleteDoc(doc(quem(DONA), "equipe", "financeiro@altamed.com")));
await caso("gerencia desativa quem nao tem gerencia", "passa",
  () => setDoc(doc(quem("gestao@altamed.com"), "equipe", "ana@altamed.com"),
       { nome:"ana", admin:false, gerencia:false, financeiro:false, desativado:true }));
await caso("gerencia NAO desativa outra conta com gerencia", "recusa",
  () => setDoc(doc(quem("gestao@altamed.com"), "equipe", "outragerencia@altamed.com"),
       { nome:"Outra gerencia", admin:true, gerencia:true, financeiro:true, desativado:true }));
await caso("gerencia continua sem conceder financeiro", "recusa",
  () => setDoc(doc(quem("gestao@altamed.com"), "equipe", "leandro@altamed.com"),
       { nome:"Leandro", admin:false, gerencia:false, financeiro:true }));

console.log("\n== Equipe: conta desativada perde o acesso ==");
await caso("conta desativada NAO le o cadastro de pacientes", "recusa",
  () => getDoc(doc(quem("desligado@altamed.com"), "cadastro", "qualquer")));
await caso("conta desativada NAO grava nada", "recusa",
  () => setDoc(doc(quem("desligado@altamed.com"), "contatos", "x"), { nome:"x" }));
await caso("conta desativada NAO se reativa sozinha", "recusa",
  () => setDoc(doc(quem("desligado@altamed.com"), "equipe", "desligado@altamed.com"),
       { nome:"Desligado", admin:false, gerencia:false, financeiro:false, desativado:false }));
await caso("conta dona reativa quem foi desligado", "passa",
  () => setDoc(doc(quem(DONA), "equipe", "desligado@altamed.com"),
       { nome:"Desligado", admin:false, gerencia:false, financeiro:false, desativado:false }));


const NOVO_DONO = "rubens.caliento@gmail.com";
console.log("\n== Donos: acesso completo ==");
await caso("novo dono apaga cadastro de equipe", "passa",
  () => deleteDoc(doc(quem(NOVO_DONO), "equipe", "descartavel@altamed.com")));
await caso("novo dono nomeia aprovador de valor", "passa",
  () => setDoc(doc(quem(NOVO_DONO), "config", "aprovadores"),
       { emails: ["leandro@altamed.com"], comissoes: ["financeiro@altamed.com"] }));
await caso("novo dono altera os percentuais", "passa",
  () => setDoc(doc(quem(NOVO_DONO), "config", "comissoes"), { padrao: 8 }));

console.log("\n== Auditoria: quem e auditado nao le o registro ==");
await caso("novo dono NAO le a auditoria", "recusa",
  () => getDoc(doc(quem(NOVO_DONO), "auditoria", "a1")));
await caso("gestao NAO le a auditoria", "recusa",
  () => getDoc(doc(quem("gestao@altamed.com"), "auditoria", "a1")));
await caso("conta original le a auditoria", "passa",
  () => getDoc(doc(quem(DONA), "auditoria", "a1")));
await caso("equipe continua registrando na auditoria", "passa",
  () => setDoc(doc(quem("gestao@altamed.com"), "auditoria", "a2"), { o: "fez algo" }));
await caso("ninguem apaga a auditoria, nem a conta original", "recusa",
  () => deleteDoc(doc(quem(DONA), "auditoria", "a1")));

console.log(`\n=== ${ok} corretos, ${falhou} com problema ===`);
await env.cleanup();
process.exit(falhou ? 1 : 0);
