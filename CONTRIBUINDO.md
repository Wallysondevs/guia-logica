# Como escrever uma aula do Guia Lógica de Programação

Este guia é uma **escola**, no estilo W3Schools, para quem **nunca programou** — nem sabe o que é
uma variável. O padrão de referência é o **Guia Lua** e o **Guia MongoDB** (144 aulas, aprovado pelo
dono). **Uma aula = um assunto.** Nada de código "seco": toda aula tem

- a **anatomia** do comando (`dl.anatomy`), pedaço por pedaço;
- a **saída real**, colhida no interpretador de verdade (`pre.term`);
- o que acontece **quando dá errado**, com a mensagem real (`div.cenario`);
- **duas ou três** caixas "Experimente", que rodam o interpretador no navegador.

Tamanho: **2.800 a 4.000 palavras** por aula. Abaixo de 2.200 é reprovado.

## 1. A linguagem

Leia `GRAMATICA.md` antes de escrever. É **pseudocódigo em português**:

```
idade = 28
se idade >= 18 entao
  escreval("maior de idade")
senao
  escreval("menor de idade")
fimse
```

Nunca escreva `if`, `print`, `while`, `{ }`, `;` nem `#` no código das aulas (o guia explica na
aula `python.html` / `javascript.html` como isso vira código de verdade).

## 2. Esqueleto do arquivo

```html
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Variáveis — guardando valores com nome | Guia Lógica</title>
<meta name="description" content="120 a 170 caracteres, específicos desta aula.">
<link rel="icon" href="data:,">
<link rel="stylesheet" href="assets/style.css">
<script>try{var t=localStorage.getItem("tema");if(t)document.documentElement.setAttribute("data-theme",t)}catch(e){}</script>
</head>
<body>
<div class="layout">
<nav class="sidebar" id="sidebar" aria-label="Tópicos"></nav>
<main class="main">
<div class="content">

<div class="pager"></div>

<h1>Lógica · <span class="hl">Variáveis</span></h1>
<p class="intro">…a Ana…</p>
<div class="note"><strong>Você vai aprender</strong><ul>…8 a 10 itens…</ul></div>

<hr>
<h2>1. …</h2>
…
<h2>Resumo</h2>
<div class="pager"></div>
</div>
</main>
</div>
<script src="assets/site.js"></script>
</body>
</html>
```

## 3. Ordem da aula

1. **Intro** com a Ana e um problema concreto.
2. **"Você vai aprender"** — 8 a 10 itens, um por seção.
3. **A ideia antes do código**: analogia do dia a dia, 2 ou 3 parágrafos, com uma `table.ref`
   comparando "no dia a dia" × "no programa".
4. Seções `<h2>1. …</h2>` numeradas, **uma novidade por seção**: `pre.file` do programa →
   `dl.anatomy` → `pre.term` com a saída real.
5. **Duas ou três** caixas `.trylogica` (uma no meio, uma de missão no fim).
6. **Formas diferentes de fazer** + tabela "qual usar", quando existir.
7. **"Quando dá errado"**: pelo menos **3** `div.cenario`, com a mensagem real e a explicação.
8. **`table.ref`** de referência rápida.
9. **Exercícios**: 3 `.mc` + 1 `.exercise`.
10. **`<h2>Resumo</h2>`** com 5 a 8 marcadores.

Páginas de **Projetos**: versões (v1, v2, v3), cada uma com programa completo e caixa.
Páginas de **Referência**: tabelas grandes, 1 ou 2 caixas.

## 4. Componentes

### Programa para ler

```html
<pre class="file" data-file="media.alg">nota1 = 7
nota2 = 9
escreval("Média: ", (nota1 + nota2) / 2)</pre>
```

Dentro de `<pre>`, escape `<`, `>` e `&` (`&lt;`, `&gt;`, `&amp;`).

### Anatomia

```html
<dl class="anatomy">
  <dt>media</dt><dd>o nome que você escolheu…</dd>
  <dt>=</dt><dd>a atribuição…</dd>
  <dt>(n1 + n2) / 2</dt><dd>a conta…</dd>
</dl>
```

### Terminal (`pre.term`) — saída real

```html
<pre class="term">$ logica media.alg
Média: 8</pre>
```

- `$ ` é o prompt da Ana (`ana@notebook`) e aparece sozinho;
- quando o programa tem `leia()`, o que foi **digitado** aparece na saída, porque num terminal de
  verdade ele é ecoado. Colha num **pty** e mande as respostas pelo stdin:

  ```bash
  printf '7\n9\n' | script -qc "node tools/logica.js media.alg" /dev/null
  ```

  Sem pty e sem stdin, `leia()` devolve `nulo` — e aí a aula precisa dizer isso ao leitor;

**Convenção do guia para programas com `leia()`:** mostre a sessão assim e explique **uma vez** na
página por que a opção aparece (o leitor, no computador dele, digita quando o programa pede):

```html
<pre class="term">$ logica idade.alg --digitar "28"
Digite a idade: 28
Você tem 28 anos</pre>
```
- `«` vira comentário cinza à direita.

```html
<pre class="term">$ logica idade.alg
Digite a idade: 28
Você tem 28 anos</pre>
```

### Experimente (`.trylogica`)

```html
<div class="trylogica" data-goal="out:Média: 8" data-entrada="7&#10;9">
<p class="try-task"><strong>Missão:</strong> calcule a média de 7 e 9 e clique em Rodar.</p>
<pre class="script" data-file="programa.alg">escreval("Média: ", (7 + 9) / 2)</pre>
<pre class="solucao" data-file="programa.alg">escreval("Média: ", (7 + 9) / 2)</pre>
</div>
```

- `data-entrada` são as linhas que o `leia()` vai receber, separadas por `&#10;` (ou `\n`).
- O código inicial **tem de falhar** a meta e a solução **tem de passar**. O testador confere.
- Sintaxe de `data-goal` (uma ou mais, separadas por espaço):
  `out:TEXTO` (saída contém), `outre:REGEX`, `cmd:REGEX` (o código casa), `semerro`, `erro:REGEX`.
- Metas fracas reprovam: `out:Ana` é cumprida por qualquer programa que já escreva "Ana". Prefira
  `cmd:` + `out:` ancorado.

## 5. Fidelidade: o interpretador é a verdade

O motor é `tools/logica.js` (o mesmo que roda na página, em `assets/logicasim.js`). A saída dele
**é** a saída da linguagem — não existe "simulação" aqui:

```bash
cd ~/guia-logica
export PATH="$HOME/.local/node22/bin:$PATH"
node tools/logica.js programa.alg                 # roda
node tools/logica.js programa.alg --digitar "7"   # responde leia()
node tools/logica.js -e 'escreval("oi")'
```

Para o **pty** (com eco do que foi digitado, que é o que o leitor vê):

```bash
printf '7\n9\n' | script -qc "node tools/logica.js media.alg" /dev/null
```

**Comparação com linguagem real (opcional, recomendada em algumas aulas):** o mesmo algoritmo em
Python 3 roda de verdade com `/usr/bin/python3`. Use quando a aula for sobre "isso existe em toda
linguagem" (não em todas — o guia é de lógica, não de Python).

## 6. Escrita

- Português do Brasil, "você", frases curtas.
- Traduza o termo na primeira vez: *variável* (uma caixa com etiqueta), *atribuição* (guardar),
  *condição* (uma pergunta de sim ou não), *laço* (repetição), *lista* (uma fila de valores).
- A vida da Ana: a padaria, a lista de compras, as notas da turma, a fila do banco, o troco.
- Sempre o **porquê** antes do **como**, e o **custo** de cada escolha (repetir 100 vezes à mão ×
  usar um laço; guardar tudo numa lista × só o total).

## 7. Privacidade

Proibido: o nome do dono da máquina, o home real, o caminho de root, o IP da VPS, o IP da
rede interna, o endereço MAC e o nome da rede Wi-Fi. Só `ana@notebook` e `/home/ana`.

## 8. Antes de entregar

```bash
cd ~/guia-logica
export PATH="$HOME/.local/node22/bin:$PATH"
node tools/testar-missoes.js -q SUA-PAGINA.html
```

Reprova: placeholder (`@@`, `PREENCHER`, `ALT1`), meta que a solução não cumpre ou que o código
inicial já cumpre, `<` sem escape em `pre`, link para página fora da `NIVEIS`, palavra proibida,
menos de 2 `.trylogica`, menos de 3 `.mc`, sem `dl.anatomy`, sem `pre.term`, sem `Resumo`.

**Entregue só com o testador limpo.** Se não passar, conserte — não peça para afrouxar a régua.
