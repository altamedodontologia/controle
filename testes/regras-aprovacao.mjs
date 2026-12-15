import { initializeTestEnvironment, assertFails, assertSucceeds }
  from "@firebase/rules-unit-testing";
import { doc, setDoc, updateDoc } from "firebase/firestore";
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
  for (const e of ["ana@altamed.com", "gestao@altamed.com", "leandro@altamed.com"])
    await setDoc(doc(d, "equipe", e), { nome: e, admin: e === "gestao@altamed.com",
      gerencia: e === "gestao@altamed.com", financeiro: false });
  await setDoc(doc(d, "config", "aprovadores"), { emails: ["leandro@altamed.com"] });
  await setDoc(doc(d, "config", "comissoes"), { padrao: 8 });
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
await caso("gestao continua editando os percentuais de comissao", "passa",
  () => setDoc(doc(quem("gestao@altamed.com"), "config", "comissoes"), { padrao: 10 }));

console.log(`\n=== ${ok} corretos, ${falhou} com problema ===`);
await env.cleanup();
process.exit(falhou ? 1 : 0);
