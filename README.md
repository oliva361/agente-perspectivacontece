# Agente Perspectivacontece

Agente de IA com seis ferramentas de trabalho para a **Perspectivacontece** —
consultoria e formação de Segurança no Trabalho, Vila Franca de Xira.

Corre como aplicação de janela no teu computador. Sem contas, sem servidor,
sem dados a sair da máquina: tudo fica num SQLite no disco.

**Âmbito: Portugal continental, Açores e Madeira.** Vila Franca de Xira é a sede,
não o limite. O agente avalia oportunidades distantes sem penalização — uma
concursa municipal no Algarve ou nos Açores vale tanto como uma em Lisboa.

---

## As seis abas

| Aba | O que faz |
|---|---|
| **Oportunidades** | Pesquisa concursos públicos e legislação em fontes oficiais |
| **Empresas para captar** | Carteira de contactos que se acumula, exportada para Excel. Também permite **adicionar empresas à mão** |
| **Radar legal** | Vigia alterações à legislação de SST e mede o impacto nos teus clientes |
| **Concorrência** | Analisa sites de concorrentes e procura lacunas de mercado |
| **Leitor de documentos** | Extrai obrigações, prazos, riscos e valores de PDFs extensos |
| **Conteúdos** | Uma fonte → 5 formatos de publicação, sem repetir o que já escreveste |
| **Apagar** | Apagar resultados antigos, um a um ou por tipo |

---

## Radar legal

Segue a **Série I do Diário da República** e classifica cada diploma por tema
(incêndios, trabalho, riscos físicos, psicossocial, formação, equipamento,
situações especiais, inspeção). Para cada um pergunta ao modelo o que muda na
prática, quem é afectado, e **quando** se aplica.

**A data de aplicação nunca é inventada.** Se o diploma não a diz, fica a
mostrar "não indicada". É uma regra do prompt e do código, não uma sugestão.

**Temas que queres vigiar:** os nove temas de segurança no trabalho vêm de
origem e podes desligá-los. Mas podes **acrescentar os teus** — dá um nome e
os termos a procurar (separados por vírgula) e o radar passa a seguir esse tema
também, em conjunto com os outros. Um tópico de origem só se desliga, não se
apaga: sem eles o radar perde a razão de existir.

### Legislação em vigor de cada tema

Fica num painel **recolhido por baixo dos temas**, para não empurrar a lista de
diplomas para baixo do ecrã. Abre-se quando se quer.

O radar só vê o que foi publicado a partir de hoje. Esse painel responde à
pergunta que o radar sozinho não responde: *qual é a lei que está em vigor
sobre isto?*

Junta três coisas, e diz-te qual é cada uma:

| Origem | O que é |
|---|---|
| **de referência** | os diplomas que regem o tema — DL 220/2008, DL 50/2005, Código do Trabalho… |
| **vista pelo radar** | as alterações que o radar já apanhou, com o endereço oficial |
| **acrescentada** | o que juntares tu, com o link que copiareste do Diário da República |

**São referências, não resumos.** A designação oficial de cada diploma não é
escrita pela aplicação: o Diário da República não tem endereço estável por
diploma, e inventar um link leva a um sítio errado. O botão **copiar** põe a
referência na área de transferência, e o ligação no fim do painel leva à
legislação consolidada para confirmares.

Escreves o **tema** e a **referência** e o diploma fica colado a esse tema,
para a próxima sessão.

**Do Radar para os Conteúdos:** cada diploma tem um botão **"Criar conteúdo →"**.
Um clique leva-o para a aba de Conteúdos com a ementa oficial e o link já
preenchidos, e o tema escrito. Não é preciso copiar e colar nada.

Vai o texto **oficial** (ementa do Diário da República), não a análise da IA —
a análise é opinião do modelo, e alimentá-la repetiria qualquer erro em todas
as publicações sem nada o indicar.

**Limite importante:** o Diário da República não tem API de pesquisa — só o RSS
do dia. O radar **cresce a partir de hoje**, não é um arquivo histórico. Para
cada dia, o que o agente apanha fica guardado e é consultável para sempre.

**Dias sem legislação de SST são normais.** Quando isso acontece, o radar
mostra os diplomas publicados e **porquê foram descartados** — em vez de um
ecrã vazio que parece falha.

---

## Concorrência

Analisa **informação pública** de sites de concorrentes: posicionamento, serviços,
áreas de atuação, certificações. Guarda cada captura, por isso a segunda passage
diz o que mudou — novos serviços, novo título.

**Procurar por zona:** em vez de saberes já o site, escolhes **sector +
concelho** e o agente lista quem pode competir contigo. Os **308 concelhos de
Portugal** — continente, Açores e Madeira. Só os que têm site é que podem ser
analisados; os restantes ficam listados para consultares, e quando não há nada
na fonte a app diz isso e lembra-te de que podes adicionar a empresa à mão.

O campo mais útil do relatório é a **lacuna**: um serviço que um cliente de SST
esperaria e que aquele site não menciona. É aí que se pode competir sem
comparar preço.

Três limites honestos: só lê páginas que qualquer pessoa abre no navegador;
sites gerados por JavaScript podem não ter texto para ler (a app avisa); e não
entra em áreas reservadas nem recolhe dados pessoais.

---

## Leitor de documentos

**Gratuito por omissão.** O modo padrão lê o ficheiro no teu computador e
extrai datas, prazos, valores, diplomas citados, obrigações e penalizações por
padrões de texto. Não chama a IA, não gasta tokens, **nada sai da máquina**.

Há uma caixa para ativar a IA se quiseres a leitura interpretativa — essa
consome tokens, como todas as chamadas ao modelo.

Extrai, sem IA: prazos (com destaque para os expirados e urgentes), valores em
euros, diplomas e normas (DL, Lei, Portaria, NP EN, ISO), obrigações, riscos
contratuais, critérios de aceitação e entregáveis.

Com IA acrescenta:

- **Perguntas a esclarecer antes de assumir** — o que mais te poupa
- Riscos contratuais, obrigações com prazo, documentos em falta
- Critérios de aceitação, valores, exigências legais, oportunidades

Documentos muito longos são cortados a meio (início e fim, onde estão as
cláusulas finais), com aviso explícito no resultado.

---

## Conteúdos

Dás uma fonte — um diploma, um aviso da ANSR, uma resposta a um cliente — e
recebes **artigo LinkedIn, publicação curta, guião de vídeo, FAQ e material
comercial**.

Duas proteções:

- **Arquivo anti-repetição.** Antes de escrever, o agente lê o que já escreveu
  sobre o tema e o que já foi publicado, e evita dizer o mesmo duas vezes.
- **Marcação do que não pode afirmar.** Afirmações legais sem diploma citado são
  assinaladas a amarelo. Nunca inventa leis, prazos ou valores.

---

## Arrancar

```bash
./iniciar.sh
```

Ou, na primeira vez:

```bash
npm install
cp .env.example .env      # depois coloca a tua chave OpenRouter
npm start
```

Existe já um atalho no teu ambiente de trabalho chamado
**Agente Perspectivacontece**.

### Atalho teclado

| Atalho | Acção |
|---|---|
| `Ctrl+R` | Pesquisar oportunidades agora |
| `Ctrl+E` | Exportar a lista para CSV |

---

## A chave de IA (opcional, mas recomendada)

Sem chave, o agente funciona na mesma: usa só palavras-chave e mostra menos,
mas mostra. Com chave, o modelo **julga cada oportunidade** e diz-te o que
fazer com ela.

1. Cria uma chave em <https://openrouter.ai/keys>
2. Coloca-a em `.env`:

```
OPENROUTER_API_KEY=sk-or-...
AGENTE_MODEL=anthropic/claude-sonnet-4.5
```

A chave nunca é escrita noutro sítio, e o `.env` está no `.gitignore`.

---

## De onde vêm as oportunidades

| Fonte | O que dá | Estado |
|---|---|---|
| **Diário da República, Série II** | Anúncios de contratação pública — concursos ainda abertos | ✅ Automático |
| **Diário da República, Série I** | Legislação — cada alteração legal é uma venda de actualização de conformidade | ✅ Automático |
| **Portugal 2030** | Programas e apoios | ✅ Automático |
| **BASE.gov.pt** | Concursos públicos | ⚠️ Manual (ver abaixo) |
| **AICEP / INOV** | Apoios | ⚠️ Desligado — feeds indisponíveis |

**Todos os links vão para o documento oficial** (o PDF do Diário da República ou
a página do organismo). Nunca um agregador ou resumo de terceiros.

### Sobre o BASE.gov.pt

O BASE é uma aplicação de página única: os resultados só existem depois de
JavaScript correr no navegador, e não há API pública. O conector tenta dois
endpoints internos e, se não os conseguir, **devolve zero e avisa** — não
inventa resultados. Enquanto isso, a pesquisa de concursos no BASE é um passo
manual:

<https://www.base.gov.pt/Base4/pt/pesquisa?type=anuncios&texto=seguranca+no+trabalho>

---

## Como o agente decide o que é oportunidade

Três etapas, nesta ordem:

**1. Pre-filtro por palavras-chave** (`src/pipeline/extract.js`)

De ~264 itens que o Diário da República publica por dia, só ~30 são anúncios de
procedimento. O perfil da empresa pesa cada termo e fica — de propósito —
com o que costuma passar de 250 itens para cerca de 6.

**2. Regra de qualificação**

Um termo do *núcleo* (segurança no trabalho, formação, inspeções, medidas de
autoproteção…) **ou** o item passa. Termos de *contexto* — hospital,
hotelaria, município — somam pontos mas **não qualificam sozinhos**.

> Isto existe por causa de um erro real: sem essa regra, a compra de gaze
> cirúrgica por um hospital entrava na lista, porque o texto contém "saúde" e
> "unidade local de saúde". O teste `compra de material clinico por um hospital
> NAO e oportunidade` existe para travar essa regressão.

**3. Julgamento pela IA** (`src/pipeline/classify.js`)

O modelo recebe o perfil completo dos serviços e dos mercados-alvo e devolve,
por item: score de 0 a 100, potencial, **porquê** e **o que fazer**. É a etapa
que sabe a diferença entre "concurso que podes ganhar" e "obrigação que tens de
recusar".

Se o modelo falhar ou não houver chave, o item **não é descartado** — fica com o
score do filtro e marcado para revisão manual.

---

## Lista de trabalho, emails e cópias de segurança

A carteira cresce às semanas; o que não pode é crescer a lista de "quando
tiver tempo". Há três ferramentas para isso, todas dentro da aba **Empresas** e
dentro de painéis que começam fechados.

### Lista de trabalho — quem contactar hoje

Escolhe o sector, a localidade e se quer só empresas com telefone, e o agente
devolve as que ainda **não** foram contactadas, com telefone primeiro. Cada
linha tem um menu para marcar o que aconteceu:

| Estado | Quer dizer |
|---|---|
| `a ligar` | ficou combinado ligar |
| `nao atende` | ninguém atendeu — contar como tentativa |
| `email enviado` | proposta ou mensagem enviada |
| `proposta enviada` | proposta formal enviada |
| `interessado` | quer avançar |
| `nao interessado` | disse que não |
| `fechado` | negócio feito — sai da lista |

Marcar conta as tentativas, guarda a nota com a data e tira a empresa da lista
quando fica `fechado`.

### Completar emails a partir dos sites

O botão **Completar emails dos sites** lê a página inicial e as páginas de
contacto das empresas que têm site mas não têm email, e guarda o que encontrar.
Vai devagar de propósito (um pedido por segundo, no máximo três páginas por
empresa, dois minutos por lote) e diz sempre o que aconteceu:

- **sites sem email** — chegaram à página, não há email publicado. Não vale
  a pena repetir.
- **sites bloqueados** (403/429) — o site tem proteção anti-bot. Não se insiste;
  para essas empresas resta o telefone.
- **sem site** — nada a fazer além do endereço postal.

### Cópias de segurança

A base de dados é um ficheiro só (`data/agente.db`), e é copiada
automaticamente **ao sair da aplicação**. Ficam as 12 mais recentes em
`data/backups/`. O botão **Cópia de segurança**, na barra de cima, guarda uma
na hora. O restauro só aceita ficheiros que estejam dentro dessa pasta — e a
aplicação reinicia a seguir, porque a base reposta só entra em vigor assim.

## O que o agente aprende com os resultados

No fim de cada cartão de oportunidade há **✓ ganho** e **✗ perdido**, e uma
nota opcional. O painel **O que o agente aprendeu** (aba Oportunidades) mostra
depois quais as categorias e as fontes que dão resultado e quais só gastam
tempo: primeiro as que mais ganharam, e em caso de empate as que menos
perderam.

Sem isto, "perdi" e "ganho" eram só palavras; agora são o único jeito de corrigir
o que o agente te mostra a seguir.

## Aba 2: Empresas para captar

Procura empresas para prospecção comercial e guarda tudo numa **carteira única que
se vai cumulando** — cada pesquisa acrescenta, nunca duplica.

Dois modos:

- **Encontrar empresas** — escolhe sector e zona, e o agente lista empresas
  nessa área. Os sectores: **geral** (pesquisa de fundo, sem filtro), hotelaria,
  restauração, construção, indústria e comércio.

  O sector **geral** existe porque as outras categorias são estreitas demais
  para achar clientes. Apanha escritórios, oficinas, construções comerciais e
  entidades — e diz-te o sector real de cada uma (Advocacia, Imobiliário,
  Contabilidade, Eletricista), não "geral" em tudo.
- **Procurar uma empresa** — escreve o nome e recebes os contactos.

### Procurar num concelho — só o que é do concelho

O modo **Procurar num concelho** pergunta ao OpenStreetMap pelo **limite real do
concelho**, não por um rectângulo à volta dele. Isto é uma diferença que se vê:
o rectângulo de Vila Franca de Xira tem território de Benavila e de Alenquer
dentro de si, e a pesquisa trazia escritórios de Arruda dos Vinhos, Bucelas e
Samora Correia junto com os do concelho.

| | Empresas | De fora do concelho |
|---|---|---|
| Pela caixa (antes) | 65 escritórios | 17 |
| Pelo limite (agora) | 31 escritórios | 0 |

Quando o OpenStreetMap ainda não tem o limite desenhado para um dado concelho,
o agente usa a caixa e **diz-to no painel da pesquisa** — não finge que foi
preciso.

### A lista mostra a pesquisa, não a carteira toda

Depois de uma pesquisa, a lista passa a mostrar **só as empresas que essa
pesquisa trouxe**, com uma faixa em cima a dizer qual é. Antes mostrava a
carteira inteira, e as empresas de pesquisas antigas pareciam ter saído da
pesquisa nova.

O selector **ao lado das estatísticas** volta a ter tudo: uma linha por pesquisa
já feita, com o número de empresas de cada uma.

Cada cartão de empresa mostra **de que pesquisa veio**.

### Confederações e associações setoriais

O OpenStreetMap tem poucas empresas portuguesas. As associações publicam os
seus associados com **email, telefone, morada e site** — dados que a empresa
disponibilizou publicamente para contacto.

O botão **"Trazer associados da confederação"** importa essa lista para a
carteira como empresas normais. Cada linha guarda a ligação à página de origem,
para o contacto ser verificável.

| Fonte | Âmbito | Associados | Contactos |
|---|---|---|---|
| **APEL** — indústrias alimentares | nacional | 54 | **100% com email e telefone**, 80% com site |
| **AEPSA** — ambiente, águas e resíduos | nacional | 42 | 36 email, 39 telefone, 39 site |
| **CCIAP** — comércio e indústria de Aveiro | Aveiro, Braga, Lisboa | 252 | **246 com email e telefone**, 229 com site |
| **CCIP** — comércio e indústria do Porto | Porto e Viseu | 464 | 378 com site e actividade (contactos só dentro do site) |
| **APED** — distribuição e retalho | nacional | 203 | só nomes |
| **APCC** — centros comerciais | nacional | 96 | só nomes |
| COTEC | nacional | 307 | só nomes |

São **1418 empresas**, das quais 336 com email, 339 com telefone e 689 com site.
A interface escreve **(só nomes)** nas fontes que não publicam contactos — a CCIP
fica lá porque dá o site de 378 empresas e a actividade de todas. E é
justamente para essas que existe o **Completar emails dos sites**, que lê o site
das empresas ainda sem email.

Duas foram ampliadas depois de medir:

- **CCIAP** tinha 8 empresas (só a página de um sector). O directório geral tem
  252 — o mesmo site, outra página.
- **CCIP** tinha 307 (três sectores). Tem **nove** sectores e 464 empresas; a
  página "todas as empresas" tem 149 páginas de 9, que seria 149 pedidos. Os
  sectores dão o mesmo conteúdo em nove.

O directório da CCIP está paginado e o número de páginas é lido da própria
página: quando o directório cresce, não há nada para actualizar no código.

### As confederações que não trazem empresas

Esta lista foi pedida e verificada uma a uma. **Nenhuma delas publica uma
lista das suas empresas asociadas** — o que publicar é a lista das
*associações* que lhes são filiadas:

| Fonte | O que publica | Empresas? |
|---|---|---|
| **CIP** — Confederação Empresarial de Portugal | ~146 associações filiadas | não |
| **CCP** — Comércio e Serviços de Portugal | ~100 associações filiadas | não |
| **CPPME** — Micro, pequenas e médias empresas | as suas associações e núcleos | não |
| **AEP** — Associação Empresarial de Portugal | sem directório público | não |
| **AIP** — Associação Industrial Portuguesa | sem directório de associados | não |
| **ANJE** — Jovens Empresários | sem lista de associados | não |
| **ACL** — Associação Comercial de Lisboa | o site não responde | não |
| **AHRESP** — Hotelaria e Restauração | o site não responde a ligações seguras | não |

Não foram adicionadas de propósito: iam encher a carteira de associações e de
texto de menu, não de empresas para vender. A **CCIP** — a câmara do Porto —
foi acrescentada por ser a equivalente mais próxima com directório real de
empresas.

Cada fonte declara **como está escrita a sua página**, porque não há formato
único: a APEL põe cada associado num bloco, a CCIAP esconde os dados num popup
com etiquetas, a AEPSA escreve uma lista de rótulos, e a APED só dá nomes. Há
um leitor para cada formato.

**Os emails protegidos pela Cloudflare são lidos.** Várias associações usam a
protecção da Cloudflare, que substitui o endereço por `[email protected]`. O
endereço real continua no atributo `data-cfemail` da própria página, cifrado
com uma operação simples — é o mesmo endereço que o visitante vê no navegador.
Sem isto, a AEPSA entrava com 42 empresas sem email nenhum.

### Sem repetir empresas

A importação de associações é feita **por nome**, não por endereço. A mesma
empresa vem com grafias diferentes de associação para associação — "AMBIGROUP,
SGPS, S.A" e "Ambigroup" são a mesma — e sem isto a carteira enchia de cópias.
Quando o nome já existe, o que entra é o **contacto que faltava**, e a linha
fica na mesma.

Importar a mesma associação duas vezes dá **zero empresas novas** e a lista de
repetidas no painel da pesquisa.

### O que o agente procura, e porque demora

O sector **geral** procura nove etiquetas ao mesmo tempo — escritórios,
oficinas (`craft`), lojas, saúde, serviços, solo e edifícios comerciais. É o
que apanha a maioria das empresas pequenas portuguesas, que no OpenStreetMap
estão marcadas quase todas como `craft`, `shop` ou `healthcare`, e quase
nunca como `office`.

Nove etiquetas num pedido só é uma consulta pesada: o OpenStreetMap passa de
um minuto e acaba por devolver zero. Por isso os pedidos são **dividos em
grupos de três**, e a zona em partes quando é grande. Se uma parte não
responde, a pesquisa **devolve o que encontrou e diz que está incompleta** —
nunca mostra metade dos resultados como se fossem todos.

Quando a pesquisa não é por concelho mas por **zona**, a zona é dividida em
células. Uma zona que daria mais de 30 pedidos é recusada com a sugestão de
usar o concelho, que é mais rápido e mais preciso.

**A procura para quando chega ao número pedido.** O Algarve com o sector
"geral" são 24 pedidos; o utilizador pediu 60 empresas e, assim que chegam a
60, acaba. O aviso diz que a lista é de uma parte da zona — é verdade, e
fingir que é da zona toda não é.

Medido: Algarve / geral devolve **58 empresas em vez de 0**.

Sector novo: **Saúde e serviços clínicos** — clínicas, hospitais, laboratórios
e farmácias.

### Escolher o que vai para o Excel

Cada empresa tem um **quadrado de selecção**. O botão de exportação usa só as
marcadas; o botão **Tudo** exporta a carteira inteira.

- **Marcar as visíveis** marca tudo o que a lista mostra
- A marcação persiste — não se perde ao fechar a aplicação
- Sem nada marcado, a exportação cai para "tudo", para nunca ficares sem ficheiro

**Exportar carteira para Excel** escreve sempre no mesmo ficheiro:

```
~/Documentos/carteira-empresas-perspectivacontece.xlsx
```

Com duas folhas: a carteira (com filtros e links clicáveis) e um resumo com a
qualidade dos dados.

### De onde vêm os contactos — e o que esperar

Dados do **OpenStreetMap** (ODbL), que é o único catálogo aberto de empresas em
Portugal com contactos suficientes. Cada linha guarda o link para o elemento
original, para o contacto ser verificável.

As zonas vão das grandes áreas (Grande Lisboa, Grande Porto, Centro, Alentejo,
Algarve, Minho, Trás-os-Montes) às capitais de distrito, mais as ilhas. A
levantamento nacional faz-se concelho a concelho pelos **308 municípios**.

**Expectativa realista, medida nos testes:**

| Fonte de contactos | Cobertura |
|---|---|
| Morada completa | quase sempre |
| Telefone | hotelaria ~65%, construção ~20% |
| Website | ~55% |
| Email | hotelaria ~15%, restantes ~5% |

Não existe API oficial gratuita em Portugal com emails de empresas — o BASE é
uma aplicação de página única sem API, o AICEP não tem pesquisa pública, e
raspar sites para extrair emails falha com frequência (403, 404 e sites
renderizados por JavaScript). **O que este agente entrega é nome, morada,
telefone e site** — suficiente para uma captação bem feita. O email aparece
quando a empresa o publicou, e a etiqueta "Dados" diz-te de imediato o que
falta em cada linha.

**Um aviso legal, uma vez:** em email comercial para empresas (pessoas
coletivas) aplica-se um regime de opt-out; para pessoas singulares e
profissionais em nome próprio é preciso consentimento prévio. Os contactos aqui
são os que as próprias empresas publicaram para contacto — mas confirma antes
de enviar em massa.

## Personalizar

### Temas de pesquisa em todas as abas

Um tema é um nome com termos. Crês-lo no Radar, e depois escolhes **em que abas
ele trabalha**. Cada aba usa os termos à sua maneira:

| Aba | O que os termos fazem |
|---|---|
| **Radar** | classificam cada diploma publicado |
| **Empresas** | são procurados no **nome** das empresas, dentro da zona ou concelho escolhido |
| **Concorrentes** | juntam-se às palavras de serviço lidas nos sites |
| **Leitor** | as frases que falam dos termos são destacadas na leitura |
| **Conteúdos** | entram nas sugestões de próximos temas a escrever |

O painel **"Temas de pesquisa desta aba"** está em cada uma das quatro abas —
é o mesmo painel, gerado em código, não quatro cópias para manter em dia. Aí
vês os temas marcados para aquela aba e desligas os que não quiseres.

Um tema sem abas marcadas fica só no Radar, que é onde nasceu.

### Ajustar o que é relevante

`src/core/company.js` é o único ficheiro que precisas de mexer:

- `termos` — termos do núcleo e o peso de cada um
- `contexto` — setores e compradores (somam, não qualificam)
- `negativos` — palavras que indicam ruído

Depois de alterar, apaga `data/agente.db` e corre uma pesquisa nova para
reavaliar tudo.

### Mudar a sensibilidade

No `.env`:

```
AGENTE_PREFILTER_MIN=18   # abaixo disto nem chega ao modelo
AGENTE_SCORE_MIN=45       # a partir daqui conta como oportunidade
AGENTE_AI_BATCH=12        # itens por pedido ao modelo
```

---

## Pesquisa automática diária

Já configurado por `cron`: corre **todos os dias às 08:07**, sem abrir a app.

```bash
crontab -l          # ver
crontab -e          # alterar ou remover
```

O resultado de cada corrida fica em `data/scan.log`. Quando abrires a app, os
resultados já lá estão.

## Modelo de IA: gratuito vs pago

A chave funciona com qualquer modelo do OpenRouter. O que está no `.env`
por omissão é um **modelo gratuito** (`nvidia/nemotron-3.5-lightning:free`).

| | Gratuito | Com créditos |
|---|---|---|
| Custo | 0 | ~0,03 €/mês a uma pesquisa/dia |
| Tempo por pesquisa | **~4 min** (o modelo raciocina muito) | ~10–20 s |
| Limites de taxa | Sim — pode devolver 429 | Não |
| Qualidade do julgamento | Boa | Muito boa |

**Limitação conhecida do modelo gratuito:** as notas não são perfeitamente
estáveis entre execuções. Antes de usar `temperature: 0`, o mesmo item chegou
a ser avaliado com 52 numa pesquisa e 15 na seguinte. A temperatura a zero
reduziu a variabilidade, mas não a elimina — é a contrapartida de não pagar.

Para usar o Claude em vez disso, recarrega em <https://openrouter.ai/credits> e
muda a linha `AGENTE_MODEL` do `.env` para `anthropic/claude-sonnet-4.5`.

---

## Apagar resultados

A aba **Apagar** esvazia qualquer tipo de resultado: oportunidades, diplomas do
radar, empresas da carteira, concorrentes, documentos e conteúdos. Cada cartão
tem também um botão "apagar" individual.

A eliminação é irreversível, por isso pede confirmação. Só se apagam tabelas de
resultados — nunca tabelas internas (`execucao`, `fonte_estado`), e um tipo
desconhecido é recusado em vez de ser interpretado como SQL.

**Migrations:** ao acrescentar colunas, declara-as em `COLUNAS_NOVAS`
(`src/core/db.js`). `CREATE TABLE IF NOT EXISTS` não acrescenta colunas a bases
existentes — sem a migração, uma base de uma versão anterior rebenta com
"no such column" e a aba fica em branco.

## Testes

```bash
npm test
```

Cobrem a qualificação (incluindo a regressão dos falsos positivos), a
descodificação de entidades HTML do RSS, o parse de CDATA, a protecção de CSV
com ponto e virgula e a reconciliação da resposta do modelo.

Auto-teste da aplicação completa (janela, IPC e base de dados):

```bash
AGENTE_SMOKE=1 npx electron . --no-sandbox
```

---

## Estrutura

```
src/
  core/       config, perfil da empresa, SQLite, HTTP, RSS, HTML, ponte de IA
  sources/    um módulo por fonte oficial
  pipeline/   extract (filtro) -> classify (IA) -> scan (orquestra)
  modules/    radar, espiao, leitor, laboratorio, topicos legislativos
  main/       processo principal Electron, IPC, preload
  export/     CSV e XLSX
ui/           interface das seis abas
scripts/      scan-cli.js, construir-gazeteiro.js, reparar-gazeteiro.js,
              arrumar-gazeteiro.js, guardar-chave.js
data/         a base de dados SQLite e o gazeteiro dos 308 municípios
```

---

## Notas honestas

- **As empresas de uma zona não ficam todas dessa zona — e isso é explícito.**
  Uma pesquisa por "Grande Lisboa" traz empresas de Almada, Barreiro e Costa da
  Caparica, porque a zona é essa. A pesquisa por **concelho** usa o limite real
  e não traz de fora; a por **zona** é uma caixa grande, à partida. Cada cartão
  diz de que pesquisa veio, e as empresas que uma associação traz sem morada
  leva a etiqueta **"localização não publicada"** em vez de parecerem estar
  algures.
- **O gazeteiro pode ter caixas erradas.** Três dos 308 municípios estavam
  resolvidos para a vila em vez do concelho (a caixa de Melgaço tinha 200 metros
  de lado) e um tinha o mar territorial incluído (a do Funchal descia 300 km para
  sul). `node scripts/reparar-gazeteiro.js` aponta os que não servem;
  `--corrigir` refaz só esses. O de Funchal **não tem correcção automática** — a
  relação do próprio OpenStreetMap é que está assim — e por isso a caixa de
  filtragem é apertada em torno do centro.
- **A cobertura é diária, não histórica.** Os feeds RSS trazem o dia corrente.
  O histórico constrói-se a partir de hoje; para concursos antigos, a pesquisa
  no Diário da República ou no BASE continua a ser manual.
- **O valor vem quase sempre do PDF**, não do RSS. O RSS dá título e ementa —
  chega para filtrar bem, mas prazo exato, lotes e valor base exigem abrir o
  documento. É isso que o botão "Abrir documento oficial" faz.
- **AICEP e INOV estão desligados** por não publicarem feed utilizável. O
  conector regista a falha e o resto do scan continua.