# Verificadores do Guia Lógica de Programação

Node 22 puro (só builtins), sem instalar nada. Dois verificadores e um arnês de prova:

| arquivo | para que serve |
|---|---|
| `tools/testar-missoes.js` | confere contrato, estrutura, conteúdo, caixas `.trylogica` e **metas rodando o motor de verdade** |
| `tools/testar-navegador.js` | abre a página no Chromium (1280 px e 375 px), clica em Rodar/Verificar e conta o menu |
| `tools/provar-defeitos.js` | injeta defeitos numa cópia do guia e exige que os dois verifiquem — a prova de que eles reprovam |
| `tools/pagina-teste.html` | página-ouro interna (aula completa, 3 caixas, 2.478 palavras) usada como caso-base |
| `tools/duplo-logica.js` | **duplo de teste** do motor, só para o caso de `tools/logica.js` e `assets/logicasim.js` não existirem |

## Como usar

```bash
cd ~/guia-logica
export PATH=~/.local/node22/bin:$PATH

node tools/testar-missoes.js -q variavel.html        # uma página, só FALHA e aviso
node tools/testar-missoes.js --todas                 # todas as .html da raiz + tools/pagina-teste.html
node tools/testar-missoes.js --todas -q              # o comando do dia a dia
node tools/testar-missoes.js --sem-sim pagina.html   # não roda as metas (só contrato/estrutura/texto)
node tools/testar-missoes.js --motor arquivo.js …    # outro motor (contrato executar(codigo,{entrada}))
node tools/testar-missoes.js --tempo 8000 …          # prazo por programa (padrão 5000 ms)

export NODE_PATH=~/guia-react/node_modules
node tools/testar-navegador.js variavel.html
node tools/testar-navegador.js --todas -q
node tools/testar-navegador.js --sem-sim pagina.html # não clica nas caixas
node tools/testar-navegador.js --fotos /tmp/fotos pagina.html

node tools/provar-defeitos.js                        # a prova inteira (12 casos)
node tools/provar-defeitos.js --sem-navegador        # só o testar-missoes
```

As opções `-q`, `--todas` e `--sem-sim` são as mesmas do testador do guia anterior. Código de saída:
`0` tudo ok, `1` alguma FALHA, `2` uso errado / página inexistente / sem navegador.

## `tools/testar-missoes.js` — o que reprova (FALHA)

1. **Cabeçalho** — `<!doctype html>`, `lang="pt-BR"`, `<title>` terminando em `| Guia Lógica`,
   `meta description` de 100 a 180 caracteres, `assets/style.css`, script do tema (localStorage +
   `data-theme`), favicon. Aviso para `charset` e `viewport` ausentes.
2. **Estrutura** — `.layout` > `nav.sidebar#sidebar` + `main.main` > `.content` (cada um dentro do
   pai, nav antes do main), **dois** `.pager`, um `<h1>` com `<span class="hl">`, `p.intro` que cita
   a Ana, `.note` com “Você vai aprender”, `assets/site.js` antes de `</body>`.
3. **Conteúdo** — por tipo de página (o nome do arquivo decide):
   - **aula** (`qualquer.html`): ≥2 `h2` de conteúdo (fora Exercícios/Resumo), ≥1 `dl.anatomy`,
     ≥2 `pre.term`, ≥3 `div.cenario`, ≥1 `table.ref` **dentro de** `.table-wrap`, `<h2>Resumo</h2>`,
     ≥3 `.mc`, ≥1 `.exercise`, ≥2 caixas `.trylogica`;
   - **capa** (`index.html`): ≥1 `h2`, ≥1 caixa;
   - **referência** (`ref-*.html`): ≥1 `h2`, ≥1 `dl.anatomy`, ≥1 `pre.term`, ≥1 `table.ref` em
     `.table-wrap`, ≥1 caixa;
   - **projeto** (`projeto-*.html`): intro, note, h1.hl, ≥2 `h2`, ≥1 anatomia, ≥1 termo, ≥1 tabela
     de referência, ≥2 caixas.
   A seção “Referência” (quando existe) precisa ter tabela ou cenário dentro. `table.ref` fora do
   `.table-wrap` é FALHA (no celular ela empurra a página).
4. **Caixas `.trylogica`** — exatamente um `pre.script` e um `pre.solucao`; `data-goal` presente e
   com metas conhecidas (`out:`, `outre:`, `cmd:`, `semerro`, `erro:`), regex que compila, valor
   presente; **meta fraca reprova** (`out:` com menos de 6 caracteres, como manda o CONTRIBUINDO §4);
   `.try-task` presente (aviso), `data-file` terminado em `.alg` (aviso); caixa de outro guia
   (`.trymongosh`) é apontada.
5. **Metas rodando o motor** — o **SCRIPT INICIAL tem de falhar** a meta e a **SOLUÇÃO tem de
   cumprir**, executados em `tools/logica.js` (ou `assets/logicasim.js`) pela API
   `executar(codigo, {entrada}) -> {ok, saida, erro}`. Também reprova:
   - meta que o código inicial já cumpre (missão que não pede nada);
   - `data-entrada` que faz a solução quebrar (o programa não pode morrer com a entrada dada);
   - laço que não termina em `--tempo` ms, ou saída acima de 16 MB.
   Antes de julgar as páginas, o próprio motor passa por um autoteste da GRAMATICA (`escreva` sem
   separador, `7 / 2 = 3.5`, `para` incluindo os extremos, `leia` lendo a entrada) — se ele não
   seguir o contrato, o testador avisa que a culpa é do motor, não da página.
6. **Escape** — `<`, `>` e `&` crus dentro de qualquer `<pre>`, **exceto `pre.term`** (o terminal tem
   prompt e setas crus de propósito). As tags inline (`mark`, `code`…) passam.
7. **Links** — todo `href="*.html"` tem de existir no disco **e** estar na `NIVEIS` de
   `assets/site.js`. As duas coisas são checadas separadamente, com mensagens diferentes.
8. **Placeholders** — `@@`, `PREENCHER`, `DESCREVER`, `ALT1`, `ERR1`, `lorem`, `TODO`.
9. **Privacidade** — nome do dono da máquina, pasta pessoal real, pasta do superusuário, os dois IPs da VPS,
   hostname interno da nuvem, MAC, SSID/BSSID e qualquer `/home/<outra pessoa>`.
10. **Tamanho** — aviso abaixo de 2.200 palavras visíveis (o guia pede 2.800 a 4.000).

## `tools/testar-navegador.js` — o que reprova

- erro de JS, de console, requisição falha ou HTTP ≥ 400;
- menu lateral diferente dos 144 links da `NIVEIS` (o `site.js` monta o menu);
- `.pager` diferente de dois, ou vazio numa página que está na `NIVEIS`;
- mais de um `<h1>`;
- caixa `.trylogica` sem botão `.try-run`, caixa com `data-goal` sem `.try-check`, caixa com
  `data-entrada` sem o painel da entrada visível;
- `window.__logicasim` ausente (o motor do navegador não carregou);
- **Rodar**: clica e espera mutação dentro da caixa (a caixa já roda sozinha ao montar, então
  comparar texto não serviria);
- **Verificar missão**: clica e exige retorno visível — e exige que o código **inicial não esteja
  “cumprido”** (senão a missão não pede nada);
- rolagem horizontal em 375 px (diz qual elemento passa da borda);
- ao final: quantas páginas da `NIVEIS` ainda não têm arquivo.

## A prova: `tools/provar-defeitos.js`

Copia o guia para `/tmp`, confere que a página-ouro passa limpa e injeta **um defeito por vez**,
exigindo a mensagem certa e a volta ao verde quando o defeito sai. Resultado da última execução:
**12/12 verificações — 2 casos-base aprovados e 10 defeitos, todos pegos.**

| # | defeito injetado | o que o verificador respondeu |
|---|---|---|
| 1 | link para `aula-que-nao-existe.html` | `que NÃO existe no disco` **e** `que não está na NIVEIS` |
| 2 | `<p>PREENCHER com um exemplo…</p>` | `placeholder de rascunho "PREENCHER"` |
| 3 | meta trocada por `out:isto nunca aparece na saída` | `a SOLUÇÃO não cumpre "out:isto nunca aparece na saída" (saída da solução: a = 2 e b = 1)` |
| 4 | código inicial igual à resposta | `o código INICIAL já cumpre a meta … (a missão não pede nada)` |
| 5 | `/home/alguem/projetos` na página | `dado da máquina real na página` |
| 6 | link para arquivo que existe mas não está na NIVEIS | `não está na NIVEIS` (sem acusar 404) |
| 7 | `<img src="assets/imagem-que-nao-existe.png">` | `HTTP 404: assets/imagem-que-nao-existe.png` |
| 8 | `assets/logicasim.js` removido | `o motor não carregou: window.__logicasim não existe` + `HTTP 404` |
| 9 | `--sem-sim` | aprova e avisa `metas não verificadas (--sem-sim)` |
| 10 | defeitos removidos | volta a `0 FALHA` |

Os casos 1, 2 e 3 são exatamente os três pedidos (link 404, placeholder, meta impossível); os outros
existem porque um testador que só pega esses três não serve.

## Integração com o motor: resolvida (com reserva)

O motor de verdade (`tools/logica.js` + `assets/logicasim.js`) ficou pronto durante este trabalho e
os verificadores o encontraram sozinhos: as metas da página-ouro e de `variavel.html` rodam nele, e o
navegador confirma as 3 caixas montadas com `window.__logicasim`. O autoteste da GRAMATICA passa.

`tools/duplo-logica.js` é um **duplo de teste** (um interpretador de emergência que segue a
GRAMATICA.md), não o motor do site. Ordem de preferência do testador:
`tools/logica.js` → `assets/logicasim.js` → `tools/duplo-logica.js` (com aviso em destaque e a frase
“integração PENDENTE” no resumo). `--sem-duplo` desliga a reserva; `--motor ARQUIVO` escolhe à mão.
Quando o motor estiver estável, apagar o duplo não muda nada — os testadores passam a exigir o motor
real (ou avisam que ele falta).

## Achados no caminho (não corrigidos aqui — são das aulas, não dos testadores)

Foto do `node tools/testar-missoes.js --todas` no fim deste trabalho:

```
== index.html          -> 9 ok, 6 FALHA (links para aulas ainda não escritas)   · capa, 2 caixas
== variavel.html       -> 10 ok, 1 FALHA (link para nomes-de-variaveis.html)    · aula, 3 caixas
== tools/pagina-teste.html -> 11 ok, 0 FALHA                                    · aula, 3 caixas
TOTAL: 3 páginas, 30 ok, 7 FALHA
```

- `variavel.html` (10 ok) tem um link para `nomes-de-variaveis.html`, que está na `NIVEIS` mas ainda
  não tem arquivo: **404 real para o leitor**.
- `index.html` (a capa) tem 6 links para aulas que ainda não existem — a lista de trabalho de quem
  escreve.
- 142 das 144 páginas da `NIVEIS` ainda não existem; o `testar-navegador` lista as que faltam e não
  reprova por isso (ele reprova pelo que a página faz, não pelo que o site ainda não tem).
- Nenhuma FALHA dessas veio do verificador: são o guia em construção, exatamente o que ele deve
  apontar antes de publicar.

## Limites conhecidos

- O testador **não julga a prosa**: ele conta palavras e exige as peças, não a qualidade do texto.
- `pre.term` não é conferido contra o motor, porque a sessão de terminal inclui o eco do que foi
  digitado (só um `pty` reproduz). O que ele confere é a presença do prompt `$ ` e o escape.
- O `testar-navegador` não clica nos links do menu (só conta); link quebrado é assunto do
  `testar-missoes`.
- Sem Chromium/puppeteer o `testar-navegador` sai com código 2 e explica o que falta; ele procura
  `puppeteer-core` em `$NODE_PATH`, `$PUPPETEER_DIR` e `~/guia-react/node_modules`, e o Chromium em
  `$CHROMIUM`, `$PUPPETEER_EXECUTABLE_PATH` e `~/.cache/puppeteer/chrome/*/chrome-linux64/chrome`.

## Privacidade e git

Nenhum arquivo do guia cita a máquina real: o testador monta as palavras proibidas em pedaços
justamente para não trazê-las para dentro do repositório. Os caminhos neste relatório estão
abreviados com `~`. Commit local feito; **nada foi enviado para o GitHub**.
