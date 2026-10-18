# Como trabalhar neste projecto

Agente de prospecção comercial em Electron. Interface, comentários e mensagens
de erro em **português europeu**. Todo o código segue o que já está escrito —
mesma forma de escrever, mesmos nomes, mesmas palavras nos comentários.

## No fim de cada tarefa: confirmar

Quando uma tarefa acaba e o código mudou, faz isto **antes** de dizer que
terminaste:

1. `npm test` — tem de passar tudo. Se um teste falha por causa da tua
   alteração, a alteração está errada.
2. Se mexeste em `src/main/`, `src/core/` ou na interface: correr a aplicação
   e ver que abre. O teste rápido:

   ```bash
   AGENTE_SMOKE=1 npx electron . --no-sandbox
   ```

3. `git add -A` e um commit, com uma mensagem em português que diga **o que
   mudou e porquê** — não "várias alterações" nem "fixes". Duas ou três linhas,
   como no primeiro commit.

Exceções: se a tarefa não tocou em ficheiros, não há commit. **Nunca** faças
`git commit --amend`, `git reset --hard`, `git push --force` ou `git clean`
sem o perguntar antes. Não faças commit de duas tarefas de uma vez.

## O que nunca entra no Git

`data/` (a base de dados com os dados reais do utilizador, as cópias de
segurança e o gazeteiro), `.env` (chaves) e `node_modules/`. O `.gitignore`
já trata disso — não faças `git add -f`.

## Factos do projecto que é fácil esquecer

- A base de dados é um ficheiro só, `data/agente.db`, em sql.js (não há
  servidor). Cada alteração é gravada com `scheduleFlush`.
- As fontes de empresas são páginas públicas lidas uma a uma, com pausa entre
  pedidos. Ao acrescentar uma fonte nova, **verifica-a antes**: se responder
  403, ou não trouxer empresas, não entra.
- As cookies e a protecção anti-bot são a excepção, não a regra: quando um site
  bloqueia, diz isso ao utilizador e segue em frente. Não insistas.
- Fontes comerciais pagas (Informa, Cofina, etc.) só entram com licença
  comprada e com o acordo do utilizador por escrito.
- O painel de Oportunidades mostra o que o agente aprendeu a partir dos
  resultados marcados. É a forma de o agente melhorar: vale a pena pedir ao
  utilizador que marque ganho/perdido.

## Como o utilizador prefere as coisas

- Interface simples e compacta. Painéis que não estão em uso começam
  **fechados** (`<details>`).
- Na aba Empresas a carteira vem por ordem alfabética. **Não** pôr primeiro os
  que têm mais informação preenchida.
- Se um site ou directório bloquear, não inventar atalhos: dizer o que
  aconteceu e seguir.
