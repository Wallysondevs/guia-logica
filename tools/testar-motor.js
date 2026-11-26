#!/usr/bin/env node
/* tools/testar-motor.js — a bateria de contrato do motor da linguagem do guia.
 *
 *   node tools/testar-motor.js          roda tudo e mostra o resumo
 *   node tools/testar-motor.js -q       mostra só as falhas (e o resumo)
 *
 * O que ele confere:
 *   1. MOTOR      mais de 140 programas .alg cobrindo cada construção do GRAMATICA.md e cada
 *                 erro da tabela §10, com a saída escrita À MÃO a partir do contrato
 *                 (nunca copiada do motor).
 *   2. PYTHON     10 programas com equivalente em Python: o mesmo problema resolvido
 *                 em Python 3 de verdade (python3) tem de imprimir o mesmo texto.
 *   3. METAS      out / outre / cmd / semerro / erro do assets/logicasim.js.
 *   4. INTERFACE  as caixas .trylogica montadas num DOM falso: botões, saída, entrada,
 *                 verificação, reiniciar e Ctrl+Enter.
 *   5. CLI        -e, arquivo, stdin (pipe e pty), saída ao vivo, --digitar, --testar, --json.
 *   6. PACOTE     assets/logicasim.js tem o mesmo motor de tools/logica.js e não usa
 *                 require/process (o navegador não tem).
 *
 * Código de saída: 0 = tudo certo; 1 = alguma falha.
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const RAIZ = path.join(__dirname, "..");
const ARQ_MOTOR = path.join(RAIZ, "tools", "logica.js");
const ARQ_SIM = path.join(RAIZ, "assets", "logicasim.js");

const QUIETO = process.argv.slice(2).some((a) => a === "-q" || a === "--quieto");

/* ------------------------------------------------------------------ cores */
const USA_COR = !!process.stdout.isTTY;
const COR = {
  ok: USA_COR ? "\x1b[32m" : "",
  bad: USA_COR ? "\x1b[31m" : "",
  dim: USA_COR ? "\x1b[2m" : "",
  fim: USA_COR ? "\x1b[0m" : ""
};

const resultados = [];
function registrar(secao, nome, ok, detalhe, extra) {
  resultados.push({ secao, nome, ok, detalhe: detalhe || "", extra: extra || "" });
}

function titulo(t) {
  if (!QUIETO) console.log("\n" + t);
}
function linhaOk(t) {
  if (!QUIETO) console.log("  " + COR.ok + "ok" + COR.fim + "   " + t);
}

/* ------------------------------------------------------------------ diff */
function diffLinhas(a, b) {
  const A = String(a).split("\n");
  const B = String(b).split("\n");
  const n = A.length, m = B.length;
  const dp = [];
  for (let i = 0; i <= n; i++) dp.push(new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const saida = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { saida.push({ t: "=", s: A[i] }); i++; j++; continue; }
    if (dp[i + 1][j] >= dp[i][j + 1]) saida.push({ t: "-", s: A[i++] });
    else saida.push({ t: "+", s: B[j++] });
  }
  while (i < n) saida.push({ t: "-", s: A[i++] });
  while (j < m) saida.push({ t: "+", s: B[j++] });
  return saida;
}

function pareceInvisivel(a, b) {
  return String(a).replace(/\s/g, "") === String(b).replace(/\s/g, "");
}

function blocoDiff(esperado, recebido) {
  const linhas = [];
  if (String(esperado).indexOf("\n") < 0 && String(recebido).indexOf("\n") < 0) {
    linhas.push("        esperado: " + JSON.stringify(esperado));
    linhas.push("        recebido: " + JSON.stringify(recebido));
    return linhas;
  }
  if (pareceInvisivel(esperado, recebido)) {
    linhas.push("        (a diferença é só de espaço/quebra de linha)");
    linhas.push("        esperado: " + JSON.stringify(esperado));
    linhas.push("        recebido: " + JSON.stringify(recebido));
    return linhas;
  }
  linhas.push("        --- esperado / +++ recebido");
  const d = diffLinhas(esperado, recebido);
  d.slice(0, 40).forEach((l) => {
    const marca = l.t === "=" ? "   " : (l.t === "-" ? " - " : " + ");
    linhas.push("        " + marca + l.s.replace(/\t/g, "\\t"));
  });
  if (d.length > 40) linhas.push("        ... (" + (d.length - 40) + " linhas a mais)");
  return linhas;
}

function falhar(secao, nome, detalhe) {
  registrar(secao, nome, false, detalhe);
  console.log("  " + COR.bad + "FALHA" + COR.fim + " " + nome);
  String(detalhe).split("\n").forEach((l) => console.log("        " + l));
}

/* ==========================================================================
   1. O motor — casos com saída escrita à mão a partir do GRAMATICA.md
     alg     o programa
     saida   o texto exato que escreva/escreval devem produzir (com \n no fim)
     erro    o texto exato do erro (o caso tem de falhar com essa mensagem)
 ========================================================================== */

const CASOS = [
  /* ---------- valores e saída (§2, §5) ---------- */
  { grupo: "valores", nome: "escreval de texto", alg: 'escreval("oi")', saida: "oi\n" },
  { grupo: "valores", nome: "dois escreval, uma linha cada", alg: 'escreval("um")\nescreval("dois")', saida: "um\ndois\n" },
  { grupo: "valores", nome: "escreva não pula linha", alg: 'escreva("a")\nescreva("b")\nescreval()', saida: "ab\n" },
  { grupo: "valores", nome: "escreval() sozinho pula uma linha", alg: "escreval()", saida: "\n" },
  { grupo: "valores", nome: "inteiro", alg: "escreval(7)", saida: "7\n" },
  { grupo: "valores", nome: "real com ponto", alg: "escreval(3.5)", saida: "3.5\n" },
  { grupo: "valores", nome: "real sem zero sobrando", alg: "escreval(49.90)", saida: "49.9\n" },
  { grupo: "valores", nome: "real inteiro não ganha .0", alg: "escreval(2.0)", saida: "2\n" },
  { grupo: "valores", nome: "negativos", alg: "escreval(-3)\nescreval(-0.25)", saida: "-3\n-0.25\n" },
  { grupo: "valores", nome: "lixo do float não aparece", alg: "escreval(0.1 + 0.2)", saida: "0.3\n" },
  { grupo: "valores", nome: "lógico", alg: "escreval(verdadeiro, \" \", falso)", saida: "verdadeiro falso\n" },
  { grupo: "valores", nome: "nulo", alg: "escreval(nulo)", saida: "nulo\n" },
  { grupo: "valores", nome: "lista", alg: "escreval([1, 2, 3])", saida: "[1, 2, 3]\n" },
  { grupo: "valores", nome: "\\n dentro do texto", alg: 'escreval("linha\\noutra")', saida: "linha\noutra\n" },
  { grupo: "valores", nome: "aspas escapadas", alg: 'escreval("aspas: \\"x\\"")', saida: 'aspas: "x"\n' },
  { grupo: "valores", nome: "barra escapada", alg: 'escreval("barra: \\\\")', saida: "barra: \\\n" },
  { grupo: "valores", nome: "acentos", alg: 'escreval("São Paulo", " — ", "ação")', saida: "São Paulo — ação\n" },
  { grupo: "valores", nome: "comentário e linha em branco", alg: '// primeiro\nescreval("a")\n\n   // só comentário\nescreval("b") // no fim', saida: "a\nb\n" },

  /* ---------- variáveis (§3) ---------- */
  { grupo: "variaveis", nome: "variáveis nascem no primeiro =", alg: 'nome = "Ana"\nidade = 28\nescreval(nome, " tem ", idade, " anos")', saida: "Ana tem 28 anos\n" },
  { grupo: "variaveis", nome: "redeclarar o tipo é permitido", alg: 'x = 1\nx = "um"\nescreval(x)', saida: "um\n" },
  { grupo: "variaveis", nome: "nome de variável diferencia maiúscula", alg: "total = 1\nTotal = 2\nescreval(total, Total)", saida: "12\n" },
  { grupo: "variaveis", nome: "palavra-chave em maiúscula", alg: 'SE 1 > 0 ENTAO\n  escreval("ok")\nFIMSE', saida: "ok\n" },

  /* ---------- operadores (§4) ---------- */
  { grupo: "operadores", nome: "divisão é sempre real", alg: "escreval(7 / 2)", saida: "3.5\n" },
  { grupo: "operadores", nome: "resto", alg: "escreval(7 % 2)", saida: "1\n" },
  { grupo: "operadores", nome: "10 / 4", alg: "escreval(10 / 4)", saida: "2.5\n" },
  { grupo: "operadores", nome: "precedência de * sobre +", alg: "escreval(2 + 3 * 4)", saida: "14\n" },
  { grupo: "operadores", nome: "parênteses mudam a conta", alg: "escreval((2 + 3) * 4)", saida: "20\n" },
  { grupo: "operadores", nome: "- e *", alg: 'escreval(10 - 3, " ", 2 * 3, " ", -2 * 3)', saida: "7 6 -6\n" },
  { grupo: "operadores", nome: "concatenação com +", alg: 'escreval("Olá, " + "Ana")', saida: "Olá, Ana\n" },
  { grupo: "operadores", nome: "texto + número", alg: 'preco = 49.90\nescreval("Total: " + preco)', saida: "Total: 49.9\n" },
  { grupo: "operadores", nome: "número + texto", alg: 'escreval(5 + " reais")', saida: "5 reais\n" },
  { grupo: "operadores", nome: "comparaçõezinhas", alg: 'escreval(3 == 3, " ", 3 != 3, " ", 3 > 2, " ", 3 >= 3, " ", 2 < 1, " ", 2 <= 2)', saida: "verdadeiro falso verdadeiro verdadeiro falso verdadeiro\n" },
  { grupo: "operadores", nome: "e, ou, nao", alg: 'escreval(verdadeiro e falso, " ", verdadeiro ou falso, " ", nao falso)', saida: "falso verdadeiro verdadeiro\n" },
  { grupo: "operadores", nome: "e faz curto-circuito", alg: "a = falso\nescreval(a e (1 / 0 == 1))", saida: "falso\n" },
  { grupo: "operadores", nome: "ou faz curto-circuito", alg: "escreval(verdadeiro ou (1 / 0 == 1))", saida: "verdadeiro\n" },
  { grupo: "operadores", nome: "texto compara com texto", alg: 'escreval("Ana" == "Ana", " ", "b" > "a")', saida: "verdadeiro verdadeiro\n" },
  { grupo: "operadores", nome: "nao vale mais que a comparação", alg: "escreval(nao 3 > 2)", saida: "falso\n" },
  { grupo: "operadores", nome: "e vale mais que ou", alg: "escreval(verdadeiro ou falso e falso)", saida: "verdadeiro\n" },
  { grupo: "operadores", nome: "índice começa em 0", alg: "l = [10, 20, 30]\nescreval(l[0], \" \", l[2])", saida: "10 30\n" },

  /* ---------- condição (§6) ---------- */
  { grupo: "condicao", nome: "se verdadeiro", alg: 'idade = 20\nse idade >= 18 entao\n  escreval("maior de idade")\nfimse', saida: "maior de idade\n" },
  { grupo: "condicao", nome: "se falso não escreve", alg: 'idade = 10\nse idade >= 18 entao\n  escreval("maior")\nfimse\nescreval("fim")', saida: "fim\n" },
  { grupo: "condicao", nome: "senao", alg: 'idade = 10\nse idade >= 18 entao\n  escreval("maior")\nsenao\n  escreval("menor")\nfimse', saida: "menor\n" },
  { grupo: "condicao", nome: "senao se", alg: 'idade = 15\nse idade >= 18 entao\n  escreval("adulto")\nsenao se idade >= 12 entao\n  escreval("adolescente")\nsenao\n  escreval("criança")\nfimse', saida: "adolescente\n" },
  { grupo: "condicao", nome: "senao se cai no último senao", alg: 'idade = 5\nse idade >= 18 entao\n  escreval("adulto")\nsenao se idade >= 12 entao\n  escreval("adolescente")\nsenao\n  escreval("criança")\nfimse', saida: "criança\n" },
  { grupo: "condicao", nome: "se dentro de se", alg: 'x = 5\nse x > 0 entao\n  se x > 3 entao\n    escreval("grande")\n  senao\n    escreval("pequeno")\n  fimse\nfimse', saida: "grande\n" },
  { grupo: "condicao", nome: "condição com e", alg: 'idade = 20\ndoc = verdadeiro\nse idade >= 18 e doc entao\n  escreval("pode")\nsenao\n  escreval("não pode")\nfimse', saida: "pode\n" },

  /* ---------- repetição (§7) ---------- */
  { grupo: "repeticao", nome: "enquanto conta até 3", alg: 'i = 1\nenquanto i <= 3 faca\n  escreval(i)\n  i = i + 1\nfimenquanto', saida: "1\n2\n3\n" },
  { grupo: "repeticao", nome: "enquanto acumula", alg: 'soma = 0\ni = 1\nenquanto i <= 5 faca\n  soma = soma + i\n  i = i + 1\nfimenquanto\nescreval(soma)', saida: "15\n" },
  { grupo: "repeticao", nome: "enquanto que não entra", alg: 'i = 10\nenquanto i < 3 faca\n  escreval("nunca")\nfimenquanto\nescreval("fim")', saida: "fim\n" },
  { grupo: "repeticao", nome: "para inclui os dois extremos", alg: 'para i de 1 ate 5 faca\n  escreva(i)\nfimpara\nescreval()', saida: "12345\n" },
  { grupo: "repeticao", nome: "para com passo -1", alg: 'para i de 3 ate 1 passo -1 faca\n  escreva(i)\nfimpara\nescreval()', saida: "321\n" },
  { grupo: "repeticao", nome: "para com passo 2", alg: 'para i de 0 ate 10 passo 2 faca\n  escreva(i, " ")\nfimpara\nescreval()', saida: "0 2 4 6 8 10 \n" },
  { grupo: "repeticao", nome: "para com fim vindo de variável", alg: 'n = 3\npara i de 1 ate n faca\n  escreva(i)\nfimpara\nescreval()', saida: "123\n" },
  { grupo: "repeticao", nome: "para aninhado", alg: 'para i de 1 ate 2 faca\n  para j de 1 ate 3 faca\n    escreva(i, j, " ")\n  fimpara\nfimpara\nescreval()', saida: "11 12 13 21 22 23 \n" },
  { grupo: "repeticao", nome: "para com corpo vazio", alg: 'para i de 1 ate 3 faca\nfimpara\nescreval("ok")', saida: "ok\n" },
  { grupo: "repeticao", nome: "o contador fica com o último valor", alg: 'para i de 1 ate 3 faca\nfimpara\nescreval(i)', saida: "3\n" },
  { grupo: "repeticao", nome: "enquanto dentro de para", alg: 'para i de 1 ate 2 faca\n  j = 0\n  enquanto j < 2 faca\n    escreva(i, j, " ")\n    j = j + 1\n  fimenquanto\nfimpara\nescreval()', saida: "10 11 20 21 \n" },

  /* ---------- funções (§8) ---------- */
  { grupo: "funcoes", nome: "função com retorne", alg: "funcao soma(a, b)\n  retorne a + b\nfimfuncao\nescreval(soma(2, 3))", saida: "5\n" },
  { grupo: "funcoes", nome: "função sem retorne devolve nulo", alg: "funcao nada()\n  x = 1\nfimfuncao\nescreval(nada())", saida: "nulo\n" },
  { grupo: "funcoes", nome: "retorne no meio do se", alg: 'funcao maior(a, b)\n  se a > b entao\n    retorne a\n  fimse\n  retorne b\nfimfuncao\nescreval(maior(3, 9), " ", maior(9, 3))', saida: "9 9\n" },
  { grupo: "funcoes", nome: "função chama função", alg: "funcao dobro(x)\n  retorne x * 2\nfimfuncao\nfuncao quadruplo(x)\n  retorne dobro(dobro(x))\nfimfuncao\nescreval(quadruplo(3))", saida: "12\n" },
  { grupo: "funcoes", nome: "recursão (fatorial)", alg: "funcao fatorial(n)\n  se n <= 1 entao\n    retorne 1\n  fimse\n  retorne n * fatorial(n - 1)\nfimfuncao\nescreval(fatorial(5))", saida: "120\n" },
  { grupo: "funcoes", nome: "o valor do parâmetro não sai da função", alg: "x = 1\nfuncao muda(x)\n  x = 99\n  retorne x\nfimfuncao\nescreval(muda(x), \" \", x)", saida: "99 1\n" },
  { grupo: "funcoes", nome: "função devolve lista", alg: 'funcao lista()\n  l = [1]\n  acrescente(l, 2)\n  retorne l\nfimfuncao\nescreval(lista())', saida: "[1, 2]\n" },
  { grupo: "funcoes", nome: "escreva dentro da função", alg: 'funcao avisa(msg)\n  escreval("aviso: ", msg)\nfimfuncao\navisa("oi")\navisa("tchau")', saida: "aviso: oi\naviso: tchau\n" },

  /* ---------- listas e funções prontas (§9) ---------- */
  { grupo: "listas", nome: "lista de textos", alg: 'frutas = ["pão", "leite", "café"]\nescreval(frutas[0], " ", tamanho(frutas))', saida: "pão 3\n" },
  { grupo: "listas", nome: "acrescente devolve a lista", alg: "l = [1, 2]\nescreval(acrescente(l, 3))", saida: "[1, 2, 3]\n" },
  { grupo: "listas", nome: "remova tira o item do índice", alg: 'l = ["pão", "leite", "café"]\nremova(l, 1)\nescreval(l)', saida: '["pão", "café"]\n' },
  { grupo: "listas", nome: "tamanho de texto conta letras", alg: 'escreval(tamanho("São Paulo"))', saida: "9\n" },
  { grupo: "listas", nome: "lista dentro de lista", alg: "escreval([[1, 2], [3]])", saida: "[[1, 2], [3]]\n" },
  { grupo: "listas", nome: "guarda no índice", alg: "l = [1, 2, 3]\nl[0] = 9\nescreval(l)", saida: "[9, 2, 3]\n" },
  { grupo: "prontas", nome: "inteiro corta a parte decimal", alg: "escreval(inteiro(3.7), \" \", inteiro(-3.7))", saida: "3 -3\n" },
  { grupo: "prontas", nome: "real de inteiro", alg: "escreval(real(3))", saida: "3\n" },
  { grupo: "prontas", nome: "texto()", alg: 'escreval(texto(42), "|", texto(verdadeiro), "|", tamanho(texto(12345)))', saida: "42|verdadeiro|5\n" },
  { grupo: "prontas", nome: "numero() de texto", alg: 'escreval(numero("42") + 1, " ", numero("3.5") * 2)', saida: "43 7\n" },
  { grupo: "prontas", nome: "abs, max, min", alg: "escreval(abs(-3), \" \", max(2, 9), \" \", min(2, 9))", saida: "3 9 2\n" },
  { grupo: "prontas", nome: "arredonde (metade para longe do zero)", alg: "escreval(arredonde(2.4), \" \", arredonde(2.6), \" \", arredonde(2.5), \" \", arredonde(-2.5))", saida: "2 3 3 -3\n" },
  { grupo: "prontas", nome: "sorteie respeita os limites", alg: 'para i de 1 ate 20 faca\n  n = sorteie(1, 6)\n  se n < 1 ou n > 6 entao\n    escreval("fora")\n  fimse\nfimpara\nescreval("ok")', saida: "ok\n" },
  { grupo: "prontas", nome: "sorteie de um número só", alg: "escreval(sorteie(4, 4))", saida: "4\n" },

  /* ---------- textos: maiusculo, minusculo, pedaco, junta, separa, contem (§9) ---------- */
  { grupo: "textos", nome: "maiusculo com acento", alg: 'escreval(maiusculo("são"))', saida: "SÃO\n" },
  { grupo: "textos", nome: "maiusculo e minusculo", alg: 'escreval(maiusculo("Ana paula"), "|", minusculo("SÃO Paulo"))', saida: "ANA PAULA|são paulo\n" },
  { grupo: "textos", nome: "minusculo com acento", alg: 'escreval(minusculo("AÇÃO"))', saida: "ação\n" },
  { grupo: "textos", nome: "maiusculo de texto(42)", alg: "escreval(maiusculo(texto(42)))", saida: "42\n" },
  { grupo: "textos", nome: "pedaco do começo e do meio", alg: 't = "Guia Lógica"\nescreval(pedaco(t, 0, 4), "|", pedaco(t, 5, 11))', saida: "Guia|Lógica\n" },
  { grupo: "textos", nome: "pedaco até o fim e pedaço vazio", alg: 'escreval(">", pedaco("abc", 1, 3), "<", pedaco("abc", 0, 0), "|")', saida: ">bc<|\n" },
  { grupo: "textos", nome: "pedaco conta letra, não byte (emoji)", alg: 'escreval(pedaco("🙂a", 0, 1), "|", tamanho("🙂a"))', saida: "🙂|2\n" },
  { grupo: "textos", nome: "pedaco com o texto inteiro", alg: 't = "Ana"\nescreval(pedaco(t, 0, tamanho(t)))', saida: "Ana\n" },
  { grupo: "textos", nome: "pedaco de texto vazio", alg: 'escreval(">", pedaco("", 0, 0), "<")', saida: "><\n" },
  { grupo: "textos", nome: "junta com separador", alg: 'escreval(junta(["pão", "leite", "café"], ", "))', saida: "pão, leite, café\n" },
  { grupo: "textos", nome: "junta números, separador vazio e lista vazia", alg: 'escreval(junta([1, 2, 3], ""), "|", junta([], "-"), "|")', saida: "123||\n" },
  { grupo: "textos", nome: "separa em lista", alg: 'escreval(separa("a,b,c", ","))', saida: '["a", "b", "c"]\n' },
  { grupo: "textos", nome: "separa com um pedaço só", alg: 'escreval(separa("a", ","))', saida: '["a"]\n' },
  { grupo: "textos", nome: "separa por vazio separa letra por letra", alg: 'escreval(separa("abc", ""))', saida: '["a", "b", "c"]\n' },
  { grupo: "textos", nome: "separa de texto vazio", alg: 'escreval(separa("", ","))', saida: '[""]\n' },
  { grupo: "textos", nome: "separa por vazio conta emoji como uma letra", alg: 'escreval(tamanho(separa("🙂a", "")), "|", separa("🙂a", "")[0])', saida: "2|🙂\n" },
  { grupo: "textos", nome: "junta escreve lógico e nulo como o motor", alg: 'escreval(junta([verdadeiro, falso], " e "), "|", junta([nulo], "-"))', saida: "verdadeiro e falso|nulo\n" },
  { grupo: "textos", nome: "separa e conta os pedaços", alg: 'escreval(tamanho(separa("pão, leite", ", ")))', saida: "2\n" },
  { grupo: "textos", nome: "junta e separa são inversos", alg: 'escreval(junta(separa("a-b-c", "-"), "+"))', saida: "a+b+c\n" },
  { grupo: "textos", nome: "contem acha e não acha", alg: 'escreval(contem("Guia Lógica", "Lógica"), " ", contem("Guia", "xyz"))', saida: "verdadeiro falso\n" },
  { grupo: "textos", nome: "contem diferencia maiúscula (e pedaço vazio)", alg: 'escreval(contem("São Paulo", "são"), " ", contem("abc", ""))', saida: "falso verdadeiro\n" },
  { grupo: "textos", nome: "separa e usa os pedaços", alg: 'l = separa("ana,beatriz", ",")\nescreval(l[1], " tem ", tamanho(l[1]), " letras")', saida: "beatriz tem 7 letras\n" },
  { grupo: "textos", nome: "validar senha com tamanho, contem e ou", alg: 'senha = "Ana123"\ntemNumero = contem(senha, "1") ou contem(senha, "2") ou contem(senha, "3")\nse tamanho(senha) >= 6 e temNumero entao\n  escreval("senha boa")\nsenao\n  escreval("senha fraca")\nfimse', saida: "senha boa\n" },

  /* ---------- textos: erro quando o valor não é texto ---------- */
  { grupo: "textos", nome: "maiusculo de número", alg: "escreval(maiusculo(42))", erro: "Erro na linha 1: maiusculo espera um texto, e recebeu 42" },
  { grupo: "textos", nome: "minusculo de lógico", alg: "escreval(minusculo(verdadeiro))", erro: "Erro na linha 1: minusculo espera um texto, e recebeu verdadeiro" },
  { grupo: "textos", nome: "maiusculo de nulo", alg: "escreval(maiusculo(nulo))", erro: "Erro na linha 1: maiusculo espera um texto, e recebeu nulo" },
  { grupo: "textos", nome: "pedaco de número", alg: "escreval(pedaco(42, 0, 1))", erro: "Erro na linha 1: pedaco espera um texto, e recebeu 42" },
  { grupo: "textos", nome: "pedaco com fim fora do texto", alg: 'escreval(pedaco("abc", 0, 9))', erro: "Erro na linha 1: pedaco: o fim (9) passou do tamanho do texto (3)" },
  { grupo: "textos", nome: "pedaco com início negativo", alg: 'escreval(pedaco("abc", -1, 2))', erro: "Erro na linha 1: pedaco: o início (-1) não pode ser negativo" },
  { grupo: "textos", nome: "pedaco com início depois do fim", alg: 'escreval(pedaco("abc", 2, 1))', erro: "Erro na linha 1: pedaco: o início (2) veio depois do fim (1)" },
  { grupo: "textos", nome: "pedaco com índice quebrado", alg: 'escreval(pedaco("abc", 1.5, 2))', erro: "Erro na linha 1: pedaco espera números inteiros no início e no fim, e recebeu 1.5 e 2" },
  { grupo: "textos", nome: "pedaco com valores a menos", alg: 'escreval(pedaco("abc", 0))', erro: "Erro na linha 1: a função pedaco espera 3 valores, mas recebeu 2" },
  { grupo: "textos", nome: "junta de texto (não é lista)", alg: 'escreval(junta("a,b", "-"))', erro: 'Erro na linha 1: junta espera uma lista, e recebeu "a,b"' },
  { grupo: "textos", nome: "junta com separador que não é texto", alg: 'escreval(junta(["a"], 1))', erro: "Erro na linha 1: junta espera um texto como separador, e recebeu 1" },
  { grupo: "textos", nome: "separa de número", alg: 'escreval(separa(42, ","))', erro: "Erro na linha 1: separa espera um texto, e recebeu 42" },
  { grupo: "textos", nome: "contem com texto e número", alg: 'escreval(contem(1, "a"))', erro: "Erro na linha 1: contem espera um texto, e recebeu 1" },
  { grupo: "textos", nome: "contem com pedaço que não é texto", alg: 'escreval(contem("abc", 1))', erro: "Erro na linha 1: contem espera um pedaço de texto, e recebeu 1" },

  /* ---------- leia (§5) ---------- */
  {
    grupo: "entrada", nome: "leia texto e leia número",
    alg: 'nome = ""\nleia(nome)\nidade = 0\nleia(idade)\nescreval("Olá, ", nome, "! Você tem ", idade, " anos.")',
    entrada: "Ana\n28", saida: "Olá, Ana! Você tem 28 anos.\n"
  },
  {
    grupo: "entrada", nome: "leia converte real",
    alg: "x = 0\nleia(x)\nescreval(x * 2)", entrada: "3.5", saida: "7\n"
  },
  {
    grupo: "entrada", nome: "sem entrada, leia devolve nulo",
    alg: 'x = "a"\nleia(x)\nse x == nulo entao\n  escreval("acabou")\nfimse', saida: "acabou\n"
  },
  {
    grupo: "entrada", nome: "leia duas linhas e a terceira acaba",
    alg: "a = \"\"\nb = \"\"\nleia(a)\nleia(b)\nescreval(a, b)\nc = 0\nleia(c)\nescreval(\"| \", c)",
    entrada: "1\n2", saida: "12\n| nulo\n"
  },
  {
    grupo: "entrada", nome: "leia avisa quando não é número",
    alg: "idade = 0\nleia(idade)",
    entrada: "abc", erro: 'Erro de entrada na linha 2: "abc" não é um número'
  },

  /* ---------- erros da tabela §10 ---------- */
  { grupo: "erros", nome: "falta entao", alg: 'se 1 > 0\n  escreval("a")\nfimse', erro: 'Erro de sintaxe na linha 1: falta "entao" no fim do "se"' },
  { grupo: "erros", nome: "falta faca no enquanto", alg: "enquanto 1 < 2\nfimenquanto", erro: 'Erro de sintaxe na linha 1: falta "faca" no fim do "enquanto"' },
  { grupo: "erros", nome: "falta fimse", alg: 'se 1 > 0 entao\n  escreval("a")', erro: 'Erro de sintaxe na linha 1: falta "fimse" para fechar o "se"' },
  { grupo: "erros", nome: "falta fimenquanto", alg: "enquanto 1 < 2 faca\n  x = 1", erro: 'Erro de sintaxe na linha 1: falta "fimenquanto" para fechar o "enquanto"' },
  { grupo: "erros", nome: "falta fimpara", alg: "para i de 1 ate 2 faca\n  x = 1", erro: 'Erro de sintaxe na linha 1: falta "fimpara" para fechar o "para"' },
  { grupo: "erros", nome: "falta fimfuncao", alg: "funcao f()\n  retorne 1", erro: 'Erro de sintaxe na linha 1: falta "fimfuncao" para fechar a função "f"' },
  { grupo: "erros", nome: "falta parêntese", alg: 'escreval("a"', erro: 'Erro de sintaxe na linha 1: falta ")" no fim de "escreval"' },
  { grupo: "erros", nome: "falta aspas", alg: 'escreval("a)', erro: "Erro de sintaxe na linha 1: faltou fechar as aspas" },
  { grupo: "erros", nome: "variável que não existe", alg: "escreval(1)\nescreval(x)", erro: 'Erro na linha 2: a variável "x" não existe' },
  { grupo: "erros", nome: "divisão por zero", alg: "escreval(7 / 0)", erro: "Erro na linha 1: divisão por zero" },
  { grupo: "erros", nome: "resto por zero é divisão por zero", alg: "escreval(7 % 0)", erro: "Erro na linha 1: divisão por zero" },
  { grupo: "erros", nome: "índice fora da lista", alg: "l = [1, 2, 3]\nescreval(l[3])", erro: "Erro na linha 2: índice 3 fora da lista (tamanho 3)" },
  { grupo: "erros", nome: "índice negativo", alg: "l = [1, 2, 3]\nescreval(l[-1])", erro: "Erro na linha 2: índice -1 fora da lista (tamanho 3)" },
  { grupo: "erros", nome: "numero() de texto que não é número", alg: 'escreval(numero("abc"))', erro: 'Erro na linha 1: "abc" não é um número' },
  { grupo: "erros", nome: "contador do para não pode ser alterado", alg: "para i de 1 ate 3 faca\n  i = 5\nfimpara", erro: 'Erro na linha 2: o contador do "para" não pode ser alterado' },
  { grupo: "erros", nome: "contador do para não pode ser alterado (2)", alg: "para i de 1 ate 3 faca\n  i = i + 1\nfimpara", erro: 'Erro na linha 2: o contador do "para" não pode ser alterado' },
  { grupo: "erros", nome: "chamadas demais", alg: "funcao f(n)\n  retorne f(n + 1)\nfimfuncao\nescreval(f(1))", erro: "Erro na linha 2: chamadas demais (mais de 1.000)" },
  { grupo: "erros", nome: "laço sem fim para com erro claro", alg: "enquanto verdadeiro faca\n  x = 1\nfimenquanto", erro: 'Erro na linha 1: o laço passou de 10.000.000 de voltas (ele não está terminando)' },

  /* ---------- erros além da tabela (também com linha) ---------- */
  { grupo: "extras", nome: "subtrair número de texto", alg: 'escreval("Ana" - 1)', erro: 'Erro na linha 1: não dá para subtrair "Ana" com 1' },
  { grupo: "extras", nome: "função usada antes de existir", alg: "escreval(soma(2, 3))", erro: 'Erro na linha 1: a função "soma" não existe (a função precisa ser escrita antes de ser usada)' },
  { grupo: "extras", nome: "número de valores errado", alg: "funcao soma(a, b)\n  retorne a + b\nfimfuncao\nescreval(soma(1))", erro: 'Erro na linha 4: a função "soma" espera 2 valores, mas recebeu 1' },
  { grupo: "extras", nome: "retorne fora de função", alg: "retorne 1", erro: 'Erro de sintaxe na linha 1: o "retorne" só funciona dentro de uma função' },
  { grupo: "extras", nome: "== em vez de =", alg: "x == 5", erro: 'Erro de sintaxe na linha 1: para comparar use "==", mas para guardar valor use "="' },
  { grupo: "extras", nome: ":= não existe", alg: "x := 5", erro: 'Erro de sintaxe na linha 1: para guardar valor use "=" — aqui não existe ":="' },
  { grupo: "extras", nome: "<- não existe", alg: "x <- 5", erro: 'Erro de sintaxe na linha 1: para guardar valor use "=" — aqui não existe "<-"' },
  { grupo: "extras", nome: "# não é comentário", alg: "# oi", erro: 'Erro de sintaxe na linha 1: comentário aqui é com "//"' },
  { grupo: "extras", nome: "console.log de outra linguagem", alg: 'console.log("oi")', erro: 'Erro de sintaxe na linha 1: não entendi "console" — aqui se escreve com escreva(...) ou escreval(...)' },
  { grupo: "extras", nome: "dois comandos na mesma linha", alg: 'x = 1 y = 2', erro: 'Erro de sintaxe na linha 1: não entendi "y = 2" no fim da linha' },
  { grupo: "extras", nome: "chaves não existem", alg: "se 1 > 0 entao {\n  escreval(\"a\")\n}", erro: 'Erro de sintaxe na linha 1: aqui não se usam chaves { } — o bloco termina em fimse, fimpara, fimenquanto, fimfuncao' },
  /* guarda o que já foi escrito antes do erro */
  { grupo: "extras", nome: "saída parcial antes do erro", alg: 'escreva("a")\nescreval(1 / 0)', erro: "Erro na linha 2: divisão por zero", saidaParcial: "a" }
];

/* ==========================================================================
   2. Os mesmos problemas em Python de verdade
 ========================================================================== */

const CASOS_PYTHON = [
  {
    nome: "soma, subtração e média",
    alg: 'a = 7\nb = 4\nescreval("soma: ", a + b)\nescreval("media: ", (a + b) / 2)',
    py: 'a = 7\nb = 4\nprint("soma:", a + b)\nprint("media:", (a + b) / 2)\n'
  },
  {
    nome: "divisão real",
    alg: 'n = 7\nd = 2\nescreval(n, " / ", d, " = ", n / d)',
    py: 'n = 7\nd = 2\nprint(n, "/", d, "=", n / d)\n'
  },
  {
    nome: "resto da divisão",
    alg: 'total = 17\ncaixas = inteiro(total / 6)\nsobra = total % 6\nescreval(caixas, " caixas e ", sobra, " sobrando")',
    py: 'total = 17\ncaixas = int(total / 6)\nsobra = total % 6\nprint(caixas, "caixas e", sobra, "sobrando")\n'
  },
  {
    nome: "enquanto acumulando",
    alg: 'soma = 0\ni = 1\nenquanto i <= 10 faca\n  soma = soma + i\n  i = i + 1\nfimenquanto\nescreval("soma: ", soma)',
    py: 'soma = 0\ni = 1\nwhile i <= 10:\n    soma = soma + i\n    i = i + 1\nprint("soma:", soma)\n'
  },
  {
    nome: "para com conta",
    alg: 'para i de 1 ate 5 faca\n  escreval(i, " x ", i, " = ", i * i)\nfimpara',
    py: 'for i in range(1, 6):\n    print(i, "x", i, "=", i * i)\n'
  },
  {
    nome: "lista: acrescente, índice, remova",
    alg: 'frutas = ["pão", "leite"]\nacrescente(frutas, "café")\nescreval(tamanho(frutas))\nescreval(frutas[0])\nremova(frutas, 0)\nescreval(frutas[0])',
    py: 'frutas = ["pão", "leite"]\nfrutas.append("café")\nprint(len(frutas))\nprint(frutas[0])\ndel frutas[0]\nprint(frutas[0])\n'
  },
  {
    nome: "função com retorne e recursão",
    alg: "funcao fatorial(n)\n  se n <= 1 entao\n    retorne 1\n  fimse\n  retorne n * fatorial(n - 1)\nfimfuncao\nescreval(fatorial(5))\nescreval(fatorial(6))",
    py: 'def fatorial(n):\n    if n <= 1:\n        return 1\n    return n * fatorial(n - 1)\n\nprint(fatorial(5))\nprint(fatorial(6))\n'
  },
  {
    nome: "senao se",
    alg: 'nota = 6.5\nse nota >= 7 entao\n  escreval("aprovado")\nsenao se nota >= 5 entao\n  escreval("recuperação")\nsenao\n  escreval("reprovado")\nfimse',
    py: 'nota = 6.5\nif nota >= 7:\n    print("aprovado")\nelif nota >= 5:\n    print("recuperação")\nelse:\n    print("reprovado")\n'
  },
  {
    nome: "leia (input)",
    alg: 'nome = ""\nleia(nome)\nidade = 0\nleia(idade)\nescreval("Olá, ", nome, "! Ano que vem você terá ", idade + 1)',
    py: 'nome = input()\nidade = int(input())\nprint("Olá,", nome + "!", "Ano que vem você terá", idade + 1)\n',
    entrada: "Ana\n28"
  },
  {
    nome: "abs, max, min, arredonde",
    alg: 'escreval(arredonde(2.6), " ", abs(-7), " ", max(3, 9), " ", min(3, 9))',
    py: 'print(round(2.6), abs(-7), max(3, 9), min(3, 9))\n'
  }
];

/* ==========================================================================
   Utilidades de execução
 ========================================================================== */

function carregarMotor() {
  delete require.cache[require.resolve(ARQ_MOTOR)];
  return require(ARQ_MOTOR);
}
function carregarSim() {
  delete require.cache[require.resolve(ARQ_SIM)];
  return require(ARQ_SIM);
}

function rodarCaso(motor, caso) {
  const r = motor.executar(caso.alg, caso.entrada !== undefined ? { entrada: caso.entrada } : undefined);
  if (caso.erro !== undefined) {
    if (r.ok) return { ok: false, detalhe: "o programa rodou, mas devia parar com erro\n" + blocoDiff(caso.erro, "(rodou: " + JSON.stringify(r.saida) + ")").join("\n") };
    if (r.erro !== caso.erro) return { ok: false, detalhe: "mensagem de erro diferente\n" + blocoDiff(caso.erro, r.erro).join("\n") };
    if (caso.saidaParcial !== undefined && r.saida !== caso.saidaParcial) {
      return { ok: false, detalhe: "saída antes do erro diferente\n" + blocoDiff(caso.saidaParcial, r.saida).join("\n") };
    }
    return { ok: true };
  }
  if (!r.ok) return { ok: false, detalhe: "o programa parou com erro: " + r.erro };
  if (caso.saida !== undefined && r.saida !== caso.saida) {
    return { ok: false, detalhe: "saída diferente\n" + blocoDiff(caso.saida, r.saida).join("\n") };
  }
  if (caso.saidaRe !== undefined && !caso.saidaRe.test(r.saida)) {
    return { ok: false, detalhe: "a saída " + JSON.stringify(r.saida) + " não casa com " + caso.saidaRe };
  }
  return { ok: true };
}

/* ==========================================================================
   1. Motor
 ========================================================================== */

function secaoMotor() {
  titulo("1. motor — cada construção da gramática e cada erro da §10");
  const motor = carregarMotor();
  const porGrupo = {};
  let falhas = 0;

  if (typeof motor.executar !== "function" || typeof motor.versao !== "string") {
    falhar("motor", "API do módulo", "tools/logica.js tem de exportar { executar, versao }");
    return { total: 1, falhas: 1 };
  }

  CASOS.forEach((caso, i) => {
    const nome = "[" + (i + 1) + "] " + caso.nome;
    let r;
    try {
      r = rodarCaso(motor, caso);
    } catch (e) {
      r = { ok: false, detalhe: "o motor estourou: " + (e && e.stack ? e.stack.split("\n")[0] : e) };
    }
    porGrupo[caso.grupo] = (porGrupo[caso.grupo] || 0) + 1;
    if (!r.ok) { falhas++; falhar("motor", nome, r.detalhe); }
    else registrar("motor", nome, true);
  });

  /* linhasExecutadas e o contrato do retorno */
  const um = motor.executar('escreval("oi")');
  if (um.linhasExecutadas === 1) registrar("motor", "linhasExecutadas conta comandos", true);
  else { falhas++; falhar("motor", "linhasExecutadas", "esperado 1, recebido " + um.linhasExecutadas); }

  if (um.ok === true && um.erro === "" && um.linha === null) registrar("motor", "retorno ok sem erro", true);
  else { falhas++; falhar("motor", "retorno de sucesso", JSON.stringify(um)); }

  const dois = motor.executar("escreval(x)");
  if (dois.ok === false && dois.linha === 1 && typeof dois.erro === "string") registrar("motor", "retorno com linha do erro", true);
  else { falhas++; falhar("motor", "retorno de erro", JSON.stringify(dois)); }

  const semEntrada = motor.executar("leia(x)\nescreval(x)");
  if (semEntrada.ok && semEntrada.saida === "nulo\n") registrar("motor", "leia sem entrada devolve nulo", true);
  else { falhas++; falhar("motor", "leia sem entrada", JSON.stringify(semEntrada)); }

  const comVetor = motor.executar('leia(x)\nescreval(x)', { entrada: ["do", "is"] });
  if (comVetor.ok && comVetor.saida === "do\n") registrar("motor", "entrada pode ser lista de linhas", true);
  else { falhas++; falhar("motor", "entrada em lista", JSON.stringify(comVetor)); }

  const limite = motor.executar("enquanto verdadeiro faca\n  x = 1\nfimenquanto", { limiteVoltas: 50 });
  if (!limite.ok && /50 de voltas/.test(limite.erro)) registrar("motor", "limite de voltas configurável", true);
  else { falhas++; falhar("motor", "limiteVoltas", JSON.stringify(limite)); }

  const vazio = motor.executar("");
  if (vazio.ok && vazio.saida === "" && vazio.linhasExecutadas === 0) registrar("motor", "programa vazio", true);
  else { falhas++; falhar("motor", "programa vazio", JSON.stringify(vazio)); }

  /* nada de stack trace do Node vazando */
  const estouro = motor.executar("funcao f(n)\n  retorne f(n + 1)\nfimfuncao\nescreval(f(1))");
  if (!estouro.ok && !/at |stack/i.test(estouro.erro)) registrar("motor", "erro não vaza stack trace", true);
  else { falhas++; falhar("motor", "stack trace no erro", JSON.stringify(estouro)); }

  linhaOk(CASOS.length + " programas (" + Object.keys(porGrupo).map((g) => g + ": " + porGrupo[g]).join(", ") + ") + 8 checagens de API");
  return { total: CASOS.length + 8, falhas };
}

/* ==========================================================================
   2. Python
 ========================================================================== */

function acharPython() {
  const tentativas = ["python3", "/usr/bin/python3"];
  for (const p of tentativas) {
    const r = spawnSync(p, ["--version"], { encoding: "utf8" });
    if (!r.error && r.status === 0) return p;
  }
  return null;
}

function secaoPython() {
  titulo("2. Python — o mesmo problema, resolvido em Python 3, tem de dar o mesmo texto");
  const python = acharPython();
  if (!python) {
    falhar("python", "python3", "não achei o python3 nesta máquina (os 10 casos não rodaram)");
    return { total: 1, falhas: 1 };
  }
  const motor = carregarMotor();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "logica-teste-"));
  let falhas = 0;

  CASOS_PYTHON.forEach((caso, i) => {
    const nome = "[" + (i + 1) + "] " + caso.nome;
    const nosso = motor.executar(caso.alg, caso.entrada !== undefined ? { entrada: caso.entrada } : undefined);
    if (!nosso.ok) {
      falhas++;
      falhar("python", nome, "o motor parou com erro: " + nosso.erro);
      return;
    }
    const arq = path.join(dir, "caso" + (i + 1) + ".py");
    fs.writeFileSync(arq, caso.py, "utf8");
    const entradaPy = caso.entrada !== undefined ? caso.entrada + "\n" : "";
    const r = spawnSync(python, ["-u", arq], {
      input: entradaPy,
      encoding: "utf8",
      env: Object.assign({}, process.env, { PYTHONIOENCODING: "utf-8" })
    });
    if (r.status !== 0) {
      falhas++;
      falhar("python", nome, "o Python falhou:\n" + String(r.stderr || r.error || "").split("\n").slice(0, 4).join("\n"));
      return;
    }
    if (r.stdout !== nosso.saida) {
      falhas++;
      falhar("python", nome, "Python e motor discordam\n" + blocoDiff(nosso.saida, r.stdout).join("\n"));
      return;
    }
    registrar("python", nome, true);
  });

  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* tudo bem */ }
  linhaOk(CASOS_PYTHON.length + " programas rodaram no python3 de verdade e deram o mesmo texto");
  return { total: CASOS_PYTHON.length, falhas };
}

/* ==========================================================================
   3. Metas do data-goal
 ========================================================================== */

function secaoMetas() {
  titulo("3. metas — out, outre, cmd, semerro, erro");
  const sim = carregarSim();
  let falhas = 0;

  function checar(nome, cond, detalhe) {
    if (cond) registrar("metas", nome, true);
    else { falhas++; falhar("metas", nome, detalhe || ""); }
  }

  const metas = sim.separarMetas("out:Olá, Ana outre:^Olá cmd:leia\\( semerro");
  checar("separarMetas corta no espaço e guarda o valor com espaço",
    metas.length === 4 &&
    metas[0].tipo === "out" && metas[0].valor === "Olá, Ana" &&
    metas[1].tipo === "outre" && metas[2].tipo === "cmd" && metas[3].tipo === "semerro",
    JSON.stringify(metas));

  const ok = sim.executar('nome = ""\nleia(nome)\nescreval("Olá, ", nome, "!")', { entrada: "Ana" });
  checar("out casa com a saída (espaços normalizados)",
    sim.verificarMetas("out:Olá, Ana", ok, "").ok === true,
    JSON.stringify(sim.verificarMetas("out:Olá, Ana", ok, "")));

  checar("out reprova quando a saída é outra",
    sim.verificarMetas("out:Tchau", ok, "").ok === false);

  checar("outre usa regex com flag s",
    sim.verificarMetas("outre:^Olá.*!\\s*$", ok, "").ok === true);

  checar("cmd olha o código escrito",
    sim.verificarMetas("cmd:leia\\(nome\\)", ok, 'nome = ""\nleia(nome)').ok === true &&
    sim.verificarMetas("cmd:enquanto", ok, 'nome = ""\nleia(nome)').ok === false);

  checar("semerro reprova quando o programa para",
    sim.verificarMetas("semerro", sim.executar("escreval(1 / 0)"), "").ok === false);

  const comErro = sim.executar("escreval(1 / 0)");
  checar("erro casa com a mensagem",
    sim.verificarMetas('erro:divisão por zero', comErro, "").ok === true &&
    sim.verificarMetas("erro:índice", comErro, "").ok === false);

  checar("meta desconhecida reprova com motivo",
    sim.verificarMetas("xyz:1", ok, "").ok === false);

  checar("sem metas, sempre ok",
    sim.verificarMetas("", ok, "").ok === true);

  checar("a verificação roda o programa de verdade", (function () {
    const r = sim.executar('escreval("oi")');
    return sim.verificarMetas("out:oi semerro", r, 'print("oi")').ok === true;
  })(), "o texto-fonte diz print, a saída é oi: tem de passar pelas metas da saída");

  checar("executar do logicasim aceita entrada", (function () {
    const r = sim.executar("leia(x)\nescreval(x)", { entrada: "do\nis" });
    return r.ok && r.saida === "do\n";
  })());

  linhaOk((resultados.filter((r) => r.secao === "metas" && r.ok).length) + " checagens de meta");
  return { total: resultados.filter((r) => r.secao === "metas").length, falhas };
}

/* ==========================================================================
   4. Interface — DOM falso (o navegador sem navegador)
 ========================================================================== */

function criarDom(readyState) {
  function parseSel(sel) {
    const m = /^([a-zA-Z][\w-]*)?((?:\.[\w-]+)*)$/.exec(String(sel).trim());
    if (!m) return null;
    return { tag: m[1] ? m[1].toLowerCase() : null, classes: (m[2] || "").split(".").filter(Boolean) };
  }
  function No(tag) {
    this.tagName = String(tag).toLowerCase();
    this.filhos = [];
    this.pai = null;
    this.atributos = {};
    this.className = "";
    this.style = {};
    this.ouvintes = {};
    this.hidden = false;
    this.scrollTop = 0;
    this.__texto = "";
    this.classList = null;
    this.__initClassList();
  }
  No.prototype.appendChild = function (n) { n.pai = this; this.filhos.push(n); return n; };
  No.prototype.insertBefore = function (n, ref) {
    n.pai = this;
    const i = this.filhos.indexOf(ref);
    if (i < 0) this.filhos.push(n); else this.filhos.splice(i, 0, n);
    return n;
  };
  No.prototype.setAttribute = function (k, v) { this.atributos[String(k)] = String(v); };
  No.prototype.getAttribute = function (k) {
    return Object.prototype.hasOwnProperty.call(this.atributos, String(k)) ? this.atributos[String(k)] : null;
  };
  No.prototype.addEventListener = function (ev, fn) { (this.ouvintes[ev] = this.ouvintes[ev] || []).push(fn); };
  No.prototype.disparar = function (ev, detalhe) {
    const alvo = this;
    (this.ouvintes[ev] || []).forEach((fn) => {
      fn(Object.assign({ type: ev, preventDefault() {}, target: alvo }, detalhe || {}));
    });
  };
  No.prototype.focus = function () {};
  No.prototype.querySelector = function (s) { return descendentes(this, s)[0] || null; };
  No.prototype.querySelectorAll = function (s) { return descendentes(this, s); };
  Object.defineProperty(No.prototype, "textContent", {
    get() {
      let s = this.__texto || "";
      for (let i = 0; i < this.filhos.length; i++) s += this.filhos[i].textContent;
      return s;
    },
    set(v) { this.__texto = String(v); this.filhos = []; }
  });
  Object.defineProperty(No.prototype, "innerText", {
    get() { return this.textContent; },
    set(v) { this.textContent = v; }
  });
  No.prototype.__initClassList = function () {
    const no = this;
    this.classList = {
      add(c) { if (!no.temClasse(c)) no.className = (no.className + " " + c).trim(); },
      remove(c) { no.className = no.className.split(/\s+/).filter((x) => x && x !== c).join(" "); },
      toggle(c, on) {
        const tem = no.temClasse(c);
        const quer = on === undefined ? !tem : !!on;
        if (quer && !tem) this.add(c);
        if (!quer && tem) this.remove(c);
      },
      contains(c) { return no.temClasse(c); }
    };
  };
  No.prototype.temClasse = function (c) { return this.className.split(/\s+/).indexOf(c) >= 0; };

  function descendentes(raiz, sel) {
    const p = parseSel(sel);
    const out = [];
    (function anda(no) {
      no.filhos.forEach((f) => {
        if (p && (p.tag === null || f.tagName === p.tag) && p.classes.every((c) => f.temClasse(c))) out.push(f);
        anda(f);
      });
    })(raiz);
    return out;
  }

  function criar(tag) { return new No(tag); }
  const ouvintesDoc = {};
  const document = {
    readyState: readyState || "complete",
    body: criar("body"),
    createElement: criar,
    querySelector(s) { return descendentes(document.body, s)[0] || null; },
    querySelectorAll(s) { return descendentes(document.body, s); },
    addEventListener(ev, fn) { (ouvintesDoc[ev] = ouvintesDoc[ev] || []).push(fn); },
    disparar(ev) { (ouvintesDoc[ev] || []).forEach((fn) => fn({ type: ev })); },
    execCommand() { return false; }
  };
  return { document, criar };
}

function caixaDeTeste(dom, opcoes) {
  const caixa = dom.criar("div");
  caixa.className = "trylogica";
  if (opcoes.goal) caixa.setAttribute("data-goal", opcoes.goal);
  if (opcoes.entrada !== undefined) caixa.setAttribute("data-entrada", opcoes.entrada);
  if (opcoes.tarefa) {
    const p = dom.criar("p");
    p.className = "try-task";
    p.textContent = opcoes.tarefa;
    caixa.appendChild(p);
  }
  const script = dom.criar("pre");
  script.className = "script";
  script.setAttribute("data-file", opcoes.arquivo || "programa.alg");
  script.textContent = opcoes.codigo;
  caixa.appendChild(script);
  if (opcoes.solucao !== undefined) {
    const sol = dom.criar("pre");
    sol.className = "solucao";
    sol.setAttribute("data-file", opcoes.arquivo || "programa.alg");
    sol.textContent = opcoes.solucao;
    caixa.appendChild(sol);
  }
  dom.document.body.appendChild(caixa);
  return caixa;
}

function secaoInterface() {
  titulo("4. interface — as caixas .trylogica montadas num DOM falso");
  const dom = criarDom();
  const anterior = global.document;
  global.document = dom.document;

  let falhas = 0;
  function checar(nome, cond, detalhe) {
    if (cond) registrar("interface", nome, true);
    else { falhas++; falhar("interface", nome, detalhe || ""); }
  }

  try {
    const caixa = caixaDeTeste(dom, {
      goal: "out:Olá, Ana semerro",
      entrada: "Ana\n28",
      tarefa: "Cumprimente a Ana com o nome que vem do leia.",
      codigo: 'nome = ""\nleia(nome)\nescreval("Olá, ", nome, "!")',
      solucao: 'nome = ""\nleia(nome)\nescreval("Olá, ", nome, "!")'
    });
    const semMeta = caixaDeTeste(dom, { codigo: 'escreval("sem meta")' });
    const comLeiaSemEntrada = caixaDeTeste(dom, { codigo: "x = 0\nleia(x)\nescreval(x)" });

    // o site.js injeta o script DEPOIS da página: as caixas já existem, o require monta
    const sim = carregarSim();

    checar("o script injetado sozinho monta as caixas que já estavam na página",
      caixa.getAttribute("data-logicasim") === "pronto" &&
      semMeta.getAttribute("data-logicasim") === "pronto" &&
      comLeiaSemEntrada.getAttribute("data-logicasim") === "pronto",
      "atributos: " + [caixa, semMeta, comLeiaSemEntrada].map((c) => c.getAttribute("data-logicasim")).join(", "));

    checar("montar() é idempotente (não remonta o que já está pronto)",
      sim.montar() === 0 && caixa.querySelectorAll("button").length === 4,
      "montar() devolveu " + sim.montar());

    const botoes = caixa.querySelectorAll("button").map((b) => b.textContent);
    checar("botões ▶ Rodar, ↺ Reiniciar, ✔ Verificar missão, Ver solução",
      botoes[0] === "▶ Rodar" && botoes[1] === "↺ Reiniciar" &&
      botoes[2] === "✔ Verificar missão" && botoes[3] === "Ver solução",
      JSON.stringify(botoes));

    checar("o nome do arquivo aparece", /programa\.alg/.test(caixa.querySelector(".try-nome").textContent));

    const out = caixa.querySelector(".try-out");
    checar("a primeira rodada já mostra a saída", out.textContent === "Olá, Ana!\n", JSON.stringify(out.textContent));

    const painel = caixa.querySelector(".try-entrada");
    checar("o painel de entrada mostra as linhas",
      painel.hidden === false && painel.querySelectorAll("li").length === 2 &&
      painel.querySelectorAll("li")[0].textContent === "Ana",
      JSON.stringify(painel.textContent));

    checar("a linha lida fica marcada como usada",
      painel.querySelectorAll("li")[0].temClasse("usada") === true &&
      painel.querySelectorAll("li")[1].temClasse("usada") === false);

    checar("o programa é editável (contenteditable)", caixa.querySelector("pre.script").getAttribute("contenteditable") === "true");
    checar("a solução começa escondida", caixa.querySelector("pre.solucao").style.display !== "block");

    const check = caixa.querySelector(".try-check");
    const status = caixa.querySelector(".try-status");
    check.disparar("click");
    checar("verificar missão: cumprida", /Missão cumprida/.test(status.textContent) && check.temClasse("ok"), status.textContent);

    const script = caixa.querySelector("pre.script");
    const original = script.textContent;
    script.textContent = 'escreval("tchau")';
    check.disparar("click");
    checar("verificar missão: reprova a saída errada", /Ainda não/.test(status.textContent) && check.temClasse("falhou"), status.textContent);

    caixa.querySelector(".try-reset").disparar("click");
    checar("reiniciar volta o programa do começo",
      script.textContent === original && caixa.querySelector(".try-out").textContent === "Olá, Ana!\n",
      JSON.stringify(script.textContent));

    caixa.querySelector(".try-show").disparar("click");
    checar("ver solução mostra a solução", caixa.querySelector("pre.solucao").style.display === "block");

    script.textContent = "escreval(1 / 0)";
    caixa.querySelector(".try-run").disparar("click");
    const erroNaTela = caixa.querySelector(".try-out").querySelectorAll(".m-err");
    checar("erro aparece em vermelho com a linha",
      erroNaTela.length === 1 && /na linha 1/.test(erroNaTela[0].textContent),
      caixa.querySelector(".try-out").textContent);

    script.textContent = 'escreval("oi")';
    caixa.querySelector("pre.script").disparar("keydown", { ctrlKey: true, key: "Enter", keyCode: 13 });
    checar("Ctrl+Enter roda", caixa.querySelector(".try-out").textContent === "oi\n");

    script.textContent = 'escreval("x")';
    caixa.querySelector("pre.script").disparar("keydown", { metaKey: true, key: "Enter", keyCode: 13 });
    checar("Cmd+Enter roda", caixa.querySelector(".try-out").textContent === "x\n");

    checar("caixa sem meta não ganha botão de verificar",
      semMeta.querySelector(".try-check") === null && semMeta.querySelector(".try-show") === null);
    checar("caixa sem meta roda normalmente",
      semMeta.querySelector(".try-out").textContent === "sem meta\n");

    checar("data-entrada com \\n literal vira duas linhas", (function () {
      const c = caixaDeTeste(dom, {
        codigo: 'a = ""\nb = ""\nleia(a)\nleia(b)\nescreval(a, "+", b)',
        entrada: "7\\n9"
      });
      sim.montar();
      return c.querySelector(".try-out").textContent === "7+9\n" &&
        c.querySelector(".try-entrada").querySelectorAll("li").length === 2;
    })(), "esperava 7+9 e duas linhas de entrada");

    checar("programa com leia e sem data-entrada avisa que não há linha",
      /usa leia/.test(comLeiaSemEntrada.querySelector(".try-entrada").textContent) &&
      comLeiaSemEntrada.querySelector(".try-entrada").querySelectorAll("li")[0].textContent === "(nenhuma linha)",
      comLeiaSemEntrada.querySelector(".try-entrada").textContent);

    checar("montar() monta uma caixa que chegou depois", (function () {
      const tarde = caixaDeTeste(dom, { codigo: 'escreval("cheguei tarde")' });
      const quantas = sim.montar();
      return quantas === 1 && tarde.querySelector(".try-out").textContent === "cheguei tarde\n" &&
        caixa.querySelectorAll("button").length === 4;
    })());

    checar("o módulo não usou window nem document na API do Node", typeof sim.executar("escreval(1)").saida === "string");

    /* página ainda carregando: monta só no DOMContentLoaded */
    const domCarregando = criarDom("loading");
    const caixaLenta = caixaDeTeste(domCarregando, { codigo: 'escreval("depois")' });
    global.document = domCarregando.document;
    delete require.cache[require.resolve(ARQ_SIM)];
    require(ARQ_SIM);
    const antes = caixaLenta.getAttribute("data-logicasim");
    domCarregando.document.disparar("DOMContentLoaded");
    checar("com a página carregando, monta depois do DOMContentLoaded",
      antes === null && caixaLenta.getAttribute("data-logicasim") === "pronto" &&
      caixaLenta.querySelector(".try-out").textContent === "depois\n",
      "antes=" + antes + " depois=" + caixaLenta.getAttribute("data-logicasim"));
    global.document = dom.document;
  } finally {
    delete require.cache[require.resolve(ARQ_SIM)];
    if (anterior === undefined) delete global.document;
    else global.document = anterior;
  }

  linhaOk(resultados.filter((r) => r.secao === "interface").length + " checagens de caixa");
  return { total: resultados.filter((r) => r.secao === "interface").length, falhas };
}

/* ==========================================================================
   5. Linha de comando
 ========================================================================== */

function secaoCli() {
  titulo("5. linha de comando — -e, arquivo, --digitar, --testar, --json");
  let falhas = 0;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "logica-cli-"));

  function cli(args, entrada) {
    return spawnSync(process.execPath, [ARQ_MOTOR].concat(args), { encoding: "utf8", input: entrada || "" });
  }
  function checar(nome, cond, detalhe) {
    if (cond) registrar("cli", nome, true);
    else { falhas++; falhar("cli", nome, detalhe || ""); }
  }

  let r = cli(["-e", 'escreval("oi")']);
  checar("-e escreval(\"oi\") imprime oi", r.stdout === "oi\n" && r.status === 0 && r.stderr === "",
    "stdout=" + JSON.stringify(r.stdout) + " stderr=" + JSON.stringify(r.stderr) + " status=" + r.status);

  r = cli(["-e", "escreval(1 / 0)"]);
  checar("erro vai para o stderr com código 1",
    r.status === 1 && /divisão por zero/.test(r.stderr) && r.stdout === "",
    "stdout=" + JSON.stringify(r.stdout) + " stderr=" + JSON.stringify(r.stderr) + " status=" + r.status);

  const arq = path.join(dir, "ola.alg");
  fs.writeFileSync(arq, 'nome = ""\nleia(nome)\nescreval("Olá, ", nome, "!")\n', "utf8");
  r = cli([arq, "--digitar", "Ana"]);
  checar("arquivo .alg + --digitar", r.stdout === "Olá, Ana!\n" && r.status === 0,
    "stdout=" + JSON.stringify(r.stdout) + " status=" + r.status);

  r = cli([arq, "--digitar", "Ana\\n28"]);
  checar("--digitar entende \\n", r.stdout === "Olá, Ana!\n" && r.status === 0, JSON.stringify(r.stdout));

  /* sem --digitar, o leia lê o stdin (é o que o leitor vê quando roda na máquina dele) */
  const arqSoma = path.join(dir, "soma.alg");
  fs.writeFileSync(arqSoma, 'a = 0\nb = 0\nleia(a)\nleia(b)\nescreval("soma: ", a + b)\n', "utf8");
  r = cli([arqSoma], "7\n9\n");
  checar("stdin com pipe alimenta o leia", r.stdout === "soma: 16\n" && r.status === 0,
    "stdout=" + JSON.stringify(r.stdout) + " stderr=" + JSON.stringify(r.stderr));

  r = cli([arqSoma], "7\n9");
  checar("stdin sem quebra de linha no fim entrega a última linha", r.stdout === "soma: 16\n" && r.status === 0,
    "stdout=" + JSON.stringify(r.stdout));

  const arqNome = path.join(dir, "nome.alg");
  fs.writeFileSync(arqNome, 'nome = ""\nleia(nome)\nse nome == nulo entao\n  escreval("sem entrada")\nsenao\n  escreval("veio: ", nome)\nfimse\n', "utf8");
  r = cli([arqNome], "");
  checar("stdin vazio devolve nulo", r.stdout === "sem entrada\n" && r.status === 0,
    "stdout=" + JSON.stringify(r.stdout));

  r = cli([arqNome, "--digitar", "Bia"], "Ignorada\n");
  checar("--digitar tem prioridade sobre o stdin", r.stdout === "veio: Bia\n" && r.status === 0,
    "stdout=" + JSON.stringify(r.stdout));

  /* o mesmo, num pty de verdade: o eco é do terminal, como na transcrição do guia */
  const temScript = spawnSync("script", ["--version"], { encoding: "utf8" }).status === 0;
  if (!temScript) {
    registrar("cli", "pty (pulado: sem o comando script)", true);
    if (!QUIETO) console.log("  " + COR.dim + "aviso: sem o comando \"script\"; o caso do pty não rodou" + COR.fim);
  } else {
    const pty = spawnSync("script", ["-qc", JSON.stringify(process.execPath) + " " + JSON.stringify(ARQ_MOTOR) + " " + JSON.stringify(arqSoma), "/dev/null"],
      { encoding: "utf8", input: "7\n9\n", timeout: 20000 });
    checar("num pty, o leia lê o que foi digitado (com eco)",
      !pty.error && /soma: 16/.test(pty.stdout),
      "stdout=" + JSON.stringify(pty.stdout) + " erro=" + (pty.error ? pty.error.code : ""));
  }

  /* a ordem que o leitor vê: o prompt sai ANTES do valor digitado (saída ao vivo).
     O feed é ritmado porque o eco é do terminal: quem digita manda uma linha por vez. */
  if (temScript) {
    const arqPrompt = path.join(dir, "prompt.alg");
    fs.writeFileSync(arqPrompt,
      'numero = 0\noutro = 0\nescreva("Número: ")\nleia(numero)\nescreva("Outro: ")\nleia(outro)\nescreval("soma: ", numero + outro)\n', "utf8");
    const cmdNode = JSON.stringify(process.execPath) + " " + JSON.stringify(ARQ_MOTOR) + " " + JSON.stringify(arqPrompt);
    const cmdShell = "(sleep 1; printf '7\\n'; sleep 0.4; printf '9\\n') | script -qc " + JSON.stringify(cmdNode) + " /dev/null";
    const ordem = spawnSync("sh", ["-c", cmdShell], { encoding: "utf8", timeout: 25000 });
    const limpo = String(ordem.stdout || "").replace(/\r/g, "");
    checar("num pty, o prompt sai antes do valor digitado (prompt e valor na mesma linha)",
      !ordem.error && /Número: 7\n/.test(limpo) && /Outro: 9\n/.test(limpo) && /soma: 16/.test(limpo),
      "transcrição=" + JSON.stringify(limpo) + " erro=" + (ordem.error ? ordem.error.code : ""));
  }

  r = cli(["--testar", arq, "--digitar", "Bia"]);
  checar("--testar mostra a saída e o código de saída",
    r.stdout === "Olá, Bia!\n\n---\ncódigo de saída: 0\n" && r.status === 0, JSON.stringify(r.stdout));

  r = cli(["--json", "-e", 'escreval("oi")']);
  let json = null;
  try { json = JSON.parse(r.stdout); } catch (e) { /* fica null */ }
  checar("--json devolve JSON com ok e saida",
    json && json.ok === true && json.saida === "oi\n" && json.erro === "" && r.status === 0,
    JSON.stringify(r.stdout));

  r = cli(["--json", "-e", "escreval(1 / 0)"]);
  checar("--json em erro sai com código 1 e ok:false",
    r.status === 1 && JSON.parse(r.stdout).ok === false && /divisão por zero/.test(JSON.parse(r.stdout).erro),
    JSON.stringify(r.stdout));

  r = cli([path.join(dir, "nao-existe.alg")]);
  checar("arquivo que não existe: código 2 e aviso", r.status === 2 && /não achei o arquivo/.test(r.stderr),
    "status=" + r.status + " stderr=" + JSON.stringify(r.stderr));

  r = cli(["--ajuda"]);
  checar("--ajuda mostra o uso", r.status === 0 && /--digitar/.test(r.stdout));

  r = cli([]);
  checar("sem argumento: código 2", r.status === 2 && r.stderr.length > 0, "status=" + r.status);

  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* tudo bem */ }
  linhaOk(resultados.filter((x) => x.secao === "cli").length + " chamadas da CLI");
  return { total: resultados.filter((x) => x.secao === "cli").length, falhas };
}

/* ==========================================================================
   6. O pacote do navegador
 ========================================================================== */

function extrairMotor(texto) {
  const INICIO = "/* == MOTOR-INICIO == */";
  const FIM = "/* == MOTOR-FIM == */";
  const i = texto.indexOf(INICIO);
  const f = texto.indexOf(FIM);
  if (i < 0 || f < 0) return null;
  return texto.slice(i, f + FIM.length);
}

function secaoPacote() {
  titulo("6. pacote — assets/logicasim.js é o mesmo motor e roda sem Node");
  let falhas = 0;
  function checar(nome, cond, detalhe) {
    if (cond) registrar("pacote", nome, true);
    else { falhas++; falhar("pacote", nome, detalhe || ""); }
  }

  const motor = extrairMotor(fs.readFileSync(ARQ_MOTOR, "utf8"));
  const sim = extrairMotor(fs.readFileSync(ARQ_SIM, "utf8"));
  checar("as marcas MOTOR-INICIO/MOTOR-FIM existem nos dois arquivos", motor !== null && sim !== null);
  checar("o motor do site é idêntico ao tools/logica.js (senão rode: node tools/empacotar.js)",
    motor !== null && motor === sim,
    motor && sim ? "as cópias estão diferentes: rode node tools/empacotar.js" : "");

  const proibidos = ["require(", "process.", "module.exports"];
  const achados = proibidos.filter((p) => motor && motor.indexOf(p) >= 0);
  checar("o motor não usa require/process/module (o navegador não tem)",
    achados.length === 0, "achei no bloco do motor: " + achados.join(", "));

  const eac = spawnSync(process.execPath, ["--check", ARQ_SIM], { encoding: "utf8" });
  checar("assets/logicasim.js tem sintaxe válida", eac.status === 0, eac.stderr);

  const eacM = spawnSync(process.execPath, ["--check", ARQ_MOTOR], { encoding: "utf8" });
  checar("tools/logica.js tem sintaxe válida", eacM.status === 0, eacM.stderr);

  const emp = spawnSync(process.execPath, [path.join(RAIZ, "tools", "empacotar.js"), "--checar"], { encoding: "utf8" });
  checar("node tools/empacotar.js --checar aprova", emp.status === 0, (emp.stdout || "") + (emp.stderr || ""));

  linhaOk(resultados.filter((x) => x.secao === "pacote").length + " checagens de empacotamento");
  return { total: resultados.filter((x) => x.secao === "pacote").length, falhas };
}

/* ==========================================================================
   Resumo
 ========================================================================== */

function main() {
  console.log("testar-motor.js — o contrato do motor da linguagem do guia");

  const secoes = [
    ["1. motor", secaoMotor],
    ["2. python", secaoPython],
    ["3. metas", secaoMetas],
    ["4. interface", secaoInterface],
    ["5. cli", secaoCli],
    ["6. pacote", secaoPacote]
  ];

  const resumo = [];
  let total = 0, falhas = 0;
  for (const [nome, fn] of secoes) {
    let r;
    try {
      r = fn();
    } catch (e) {
      falhar(nome, "a seção estourou", e && e.stack ? e.stack.split("\n").slice(0, 6).join("\n") : String(e));
      r = { total: 1, falhas: 1 };
    }
    resumo.push({ nome, ...r });
    total += r.total;
    falhas += r.falhas;
  }

  console.log("\n" + "-".repeat(60));
  resumo.forEach((r) => {
    const marca = r.falhas === 0 ? COR.ok + "ok" + COR.fim : COR.bad + r.falhas + " falha(s)" + COR.fim;
    console.log("  " + r.nome.padEnd(14, " ") + String(r.total).padStart(3, " ") + " verificações  " + marca);
  });

  const falhasReais = resultados.filter((r) => !r.ok).length;
  const okReais = resultados.filter((r) => r.ok).length;
  console.log("-".repeat(60));
  if (falhasReais === 0) {
    console.log(COR.ok + "TUDO CERTO: " + okReais + " verificações passaram." + COR.fim);
    console.log("  " + CASOS.length + " programas .alg, " + CASOS_PYTHON.length + " comparações com Python 3.");
    return 0;
  }
  console.log(COR.bad + "FALHOU: " + falhasReais + " de " + (falhasReais + okReais) + " verificações." + COR.fim);
  return 1;
}

process.exitCode = main();
