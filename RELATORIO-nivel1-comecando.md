# Relatório — Nível 1, grupo "Começando"

Seis aulas escritas do zero, na ordem do grupo. Cada uma foi colhida no
interpretador (`tools/logica.js`): toda saída `pre.term`, toda mensagem
`pre.out` e toda meta das caixas é execução real, não texto de memória.

| # | Arquivo | Título | Palavras | Caixas |
|---|---|---|---|---|
| 1 | `o-que-e-programar.html` | O que é Programar | 3.641 | 3 |
| 2 | `algoritmo.html` | O que é um Algoritmo | 3.278 | 3 |
| 3 | `pensar-passo-a-passo.html` | Pensando Passo a Passo | 3.180 | 3 |
| 4 | `como-o-computador-le.html` | Como o Computador Lê o Programa | 3.352 | 3 |
| 5 | `o-editor.html` | O Editor do Guia | 3.053 | 3 |
| 6 | `primeiro-programa.html` | Seu Primeiro Programa | 2.921 | 3 |

Todas acima das 2.800 palavras do CONTRIBUINDO, com 10–11 `<h2>` numerados,
1–2 `dl.anatomy`, 3–4 `pre.term`, 3–4 `div.cenario`, 3 `table.ref` dentro de
`table-wrap`, 3 `.mc` + 1 `.exercise`, `<h2>Resumo</h2>` e um parágrafo de
missão final antes dos exercícios.

## Verificadores

```
node tools/testar-missoes.js -q (as 6)
  -> 11 ok, 0 FALHA, 0 aviso por página · TOTAL: 66 ok, 0 FALHA, 0 aviso

node tools/testar-navegador.js (as 6, com o puppeteer do ambiente)
  -> 6 página(s), 0 com problema
     caixas 3/3 · Rodar 3 · Verificar 3/3 · menu 144/144 · 375 px ok
```

Todas as 18 metas foram conferidas nos dois sentidos: o código inicial
**falha** e a solução **cumpre**, no motor de verdade (`tools/logica.js` e
`assets/logicasim.js` no navegador).

## Conteúdo que veio de execução real

- `Total: 9` (12 pães × 0,75) e `Total: 12` do programa que esqueceu de multiplicar.
- `Troco: 11`, `Média: 8`, `Média: 6.5`, `Cada um paga: 15.9666666666667`.
- Python 3.12 para o mesmo algoritmo: `Média: 8.0` (aula 2).
- Erros citados literalmente: `print`, `a variável "x" não existe`,
  `não entendi "2 + 3"`, `falta ")" no fim de "escreval"`,
  `divisão por zero`, `não dá para dividir 16 com "2"`,
  `não entendi "ç" — nome de variável aqui é sem acento`, `não se usa ";"`,
  `comentário aqui é com "//"`, `aqui não se usam chaves { }`,
  `falta "fimse" para fechar o "se"`, `não entendi o símbolo "“"`.
- `escreval(18,90)` → `1890` (a vírgula decimal que não dá erro).
- `logica --testar` com `código de saída: 0` e `1`.

## Observações para o dono do guia

1. `tools/logica.js` **não lê stdin**: a receita de `printf … | script -qc`
   do CONTRIBUINDO produz `leia` valendo `nulo`. A entrada só chega por
   `--digitar`. Por isso nenhuma aula deste grupo usa `pre.term` com eco de
   digitação; a caixa com `leia` (aula 5) mostra a entrada pelo painel do
   próprio editor, e a linha de comando aparece como `--digitar` quando
   necessário. Se quiser o eco real no terminal, o motor precisa aceitar
   stdin — é mudança em `tools/`, que não fiz.
2. Nada foi alterado em `assets/` nem em `tools/`. Os arquivos de apoio
   (`style.css`, `logicasim.js`, `site.js`) já cobriam tudo o que as aulas
   usam.

## Pendências

- Nenhuma pendência de teste: as 6 páginas passam limpas nos dois verificadores.
- As aulas irmãs do grupo (`escreva.html`, `comentarios.html`, `erros-de-sintaxe.html`,
  `teste-de-mesa.html`, `seu-primeiro-algoritmo.html`) são de outros autores; os links
  entre as minhas seis e para `variavel.html` são os únicos que criei.
