# Testes das regras do banco

Primeiro teste automatizado do sistema. Cobre a aprovação de valor fora da
tabela, que até 15/12/2026 era travada só pela tela e podia ser contornada pelo
console do navegador.

## Como rodar

Precisa de Node e Java instalados.

```
cd testes
npm install @firebase/rules-unit-testing firebase-tools firebase
cp ../regras-firestore.txt firestore.rules
npx firebase emulators:exec --only firestore --project altamed-teste "node regras-aprovacao.mjs"
```

Nada toca o banco de verdade: o emulador roda na própria máquina, com dados
inventados. Sai `0 com problema` quando está tudo certo.

## O que cada caso prova

| Caso | Esperado |
|---|---|
| Equipe comum aprova o próprio orçamento | recusa |
| Gestão aprova sem estar na lista | recusa |
| Gestão se nomeia aprovadora | recusa |
| Aprovador decide assinando o próprio e-mail | passa |
| Conta dona decide | passa |
| Aprovador assina no lugar de outro | recusa |
| Equipe cria orçamento já nascido aprovado | recusa |
| Equipe edita o valor sem encostar na decisão | passa |
| Equipe devolve a proposta para análise | passa |
| Equipe cria orçamento comum em análise | passa |
| Gestão continua editando os percentuais de comissão | passa |
