# Testes das regras do banco

Testes automatizados das regras do banco. Cobrem a aprovação de valor fora da
tabela, que até 15/12/2026 era travada só pela tela e podia ser contornada pelo
console do navegador, e a proteção do prontuário contra apagamento por
sobrescrita.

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
| Equipe zera o prontuário gravando lista vazia | recusa |
| Equipe encolhe o prontuário de 3 para 2 | recusa |
| Conta dona encolhe o prontuário | recusa |
| Equipe acrescenta uma evolução (3 para 4) | passa |
| Reimportar o mesmo conteúdo (3 para 3) | passa |
| Equipe cria prontuário de paciente novo | passa |
| Equipe apaga o documento do prontuário | recusa |
| Conta dona apaga o documento do prontuário | passa |
| Gestão altera os percentuais de comissão | recusa |
| Aprovador altera os percentuais | passa |
| Conta dona altera os percentuais | passa |
| Equipe comum altera os percentuais | recusa |
| Quem está na lista de comissão altera os percentuais | passa |
| Quem altera comissão aprova valor fora da tabela | recusa |
| Quem altera comissão se acrescenta na lista | recusa |
| Gestão edita o resto da configuração | passa |
| Gerência apaga o cadastro de um colega | recusa |
| Conta dona apaga cadastro | passa |
| Gerência desativa quem não tem gerência | passa |
| Gerência desativa outra conta com gerência | recusa |
| Gerência concede acesso financeiro | recusa |
| Conta desativada lê o cadastro de pacientes | recusa |
| Conta desativada grava qualquer coisa | recusa |
| Conta desativada se reativa sozinha | recusa |
| Conta dona reativa quem foi desligado | passa |
| Novo dono apaga cadastro de equipe | passa |
| Novo dono nomeia aprovador de valor | passa |
| Novo dono altera os percentuais | passa |
| Novo dono lê a auditoria | recusa |
| Gestão lê a auditoria | recusa |
| Conta original lê a auditoria | passa |
| Equipe registra na auditoria | passa |
| Conta original apaga a auditoria | recusa |
