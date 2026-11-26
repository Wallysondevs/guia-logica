/* assets/logicasim.js — o editor "Experimente" do Guia Lógica de Programação.
 *
 * Roda em DOIS lugares, sem depender de nada:
 *   • navegador — acha as caixas <div class="trylogica" data-goal="..." data-entrada="...">
 *     (o site.js injeta este script depois) e monta os botões, a saída e a entrada;
 *   • Node — `node tools/testar-motor.js` usa globalThis.__logicasim.executar(codigo).
 *
 * API:
 *   __logicasim.executar(codigo, {entrada}) -> { ok, saida, erro, linhasExecutadas, linha }
 *   __logicasim.versao                      -> "1.0.0"
 *   __logicasim.verificarMetas(meta, resultado, codigo) -> { ok, motivo, metas }
 *   __logicasim.montar()                    -> monta as caixas que ainda não foram montadas
 *
 * O motor (entre as marcas MOTOR-INICIO / MOTOR-FIM) é uma CÓPIA de tools/logica.js.
 * Não edite a cópia à mão: mexa em tools/logica.js e rode
 *   node tools/empacotar.js
 * que regrava o bloco aqui. `node tools/empacotar.js --checar` diz se estão iguais, e
 * tools/testar-motor.js reprova quando ficam diferentes.
 *
 * Metas do data-goal, separadas por espaço (o valor pode ter espaço):
 *   out:TEXTO     a saída contém TEXTO (espaços normalizados)
 *   outre:REGEX   a saída casa com a regex (flag s)
 *   cmd:REGEX     o código da caixa casa com a regex
 *   semerro       o programa rodou sem erro
 *   erro:REGEX    o erro casa com a regex
 * A verificação RODA o programa de verdade e olha a SAÍDA — nunca o texto-fonte, com a
 * exceção de cmd:, que é justamente sobre o código escrito.
 */
(function (raiz) {
  "use strict";

  /* == MOTOR-INICIO == */
  "use strict";

  var MOTOR_VERSAO = "1.0.0";
  var LIMITE_CHAMADAS = 1000;          // profundidade de chamadas (recursão)
  var LIMITE_VOLTAS = 10000000;        // voltas de laço, no total do programa
  var LIMITE_SAIDA = 1000000;          // caracteres escritos, no total

  /* ==========================================================================
     1. Erros
        Três formatos, sempre com o número da linha:
          Erro de sintaxe na linha N: ...   (o programa nem roda)
          Erro na linha N: ...              (parou no meio)
          Erro de entrada na linha N: ...   (o leia recebeu algo que não serve)
     ========================================================================== */

  function ErroLogica(mensagem, linha) {
    this.name = "ErroLogica";
    this.message = mensagem;
    this.linha = typeof linha === "number" ? linha : null;
  }
  ErroLogica.prototype = Object.create(Error.prototype);
  ErroLogica.prototype.constructor = ErroLogica;
  ErroLogica.prototype.toString = function () { return this.message; };

  function erroSintaxe(linha, texto) {
    return new ErroLogica("Erro de sintaxe na linha " + linha + ": " + texto, linha);
  }
  function erroRuntime(linha, texto) {
    return new ErroLogica("Erro na linha " + linha + ": " + texto, linha);
  }
  function erroEntrada(linha, texto) {
    return new ErroLogica("Erro de entrada na linha " + linha + ": " + texto, linha);
  }

  /* ==========================================================================
     2. Números, textos e tipos
     ========================================================================== */

  function milhar(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  /* 3.5 -> "3.5" • 49.90 -> "49.9" • 7 -> "7" • 2.0 -> "2"
     Some com o lixo do float (0.1 + 0.2 = 0.30000000000000004) arredondando para
     15 algarismos significativos, que é o que um leitor espera ver. */
  function formatarNumero(n) {
    if (typeof n !== "number") return String(n);
    if (n !== n) return "não é número";
    if (!isFinite(n)) return n > 0 ? "infinito" : "-infinito";
    if (Number.isInteger(n)) return String(n);
    var limpo = Number(n.toPrecision(15));
    if (Number.isInteger(limpo)) return String(limpo);
    var s = String(limpo);
    if (s === "-0") return "0";
    if (s.indexOf("e") >= 0) return String(n);   // valor fora do normal: notação científica mesmo
    return s;
  }

  function textoDeItem(v) {
    return typeof v === "string" ? '"' + v + '"' : valorParaTexto(v);
  }

  function valorParaTexto(v) {
    if (v === null || v === undefined) return "nulo";
    if (typeof v === "number") return formatarNumero(v);
    if (typeof v === "boolean") return v ? "verdadeiro" : "falso";
    if (typeof v === "string") return v;
    if (Array.isArray(v)) return "[" + v.map(textoDeItem).join(", ") + "]";
    return String(v);
  }

  /* como o valor aparece DENTRO de uma mensagem de erro: "Ana" com aspas */
  function mostrar(v) {
    if (typeof v === "string") return '"' + v + '"';
    return valorParaTexto(v);
  }

  function tipoDe(v) {
    if (v === null || v === undefined) return "nulo";
    if (typeof v === "number") return "número";
    if (typeof v === "boolean") return "lógico";
    if (typeof v === "string") return "texto";
    if (Array.isArray(v)) return "lista";
    return typeof v;
  }

  function ehLista(v) { return Array.isArray(v); }
  function ehNumero(v) { return typeof v === "number"; }
  function ehTexto(v) { return typeof v === "string"; }

  /* o que conta como verdadeiro numa condição: nulo, 0, "" e lista vazia são falso */
  function ehVerdadeiro(v) {
    if (v === null || v === undefined) return false;
    if (typeof v === "boolean") return v;
    if (typeof v === "number") return v !== 0;
    if (typeof v === "string") return v.length > 0;
    if (Array.isArray(v)) return v.length > 0;
    return true;
  }

  function valores(n) { return n + (n === 1 ? " valor" : " valores"); }

  function iguais(a, b) {
    if (a === null || a === undefined) return b === null || b === undefined;
    if (b === null || b === undefined) return false;
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) if (!iguais(a[i], b[i])) return false;
      return true;
    }
    return a === b;
  }

  /* ==========================================================================
     3. Palavras da linguagem
     ========================================================================== */

  var PALAVRAS = {
    se: 1, entao: 1, senao: 1, fimse: 1,
    enquanto: 1, faca: 1, fimenquanto: 1,
    para: 1, de: 1, ate: 1, passo: 1, fimpara: 1,
    funcao: 1, retorne: 1, fimfuncao: 1,
    escreva: 1, escreval: 1, leia: 1,
    e: 1, ou: 1, nao: 1,
    verdadeiro: 1, falso: 1, nulo: 1
  };

  /* palavras de outras linguagens: em vez de "não entendi", o motor ensina o jeito daqui */
  var DICAS = {
    print: 'aqui se escreve com escreva(...) ou escreval(...)',
    printf: 'aqui se escreve com escreva(...) ou escreval(...)',
    echo: 'aqui se escreve com escreva(...) ou escreval(...)',
    puts: 'aqui se escreve com escreva(...) ou escreval(...)',
    alert: 'aqui se escreve com escreva(...) ou escreval(...)',
    console: 'aqui se escreve com escreva(...) ou escreval(...)',
    while: 'aqui o laço é: enquanto condição faca ... fimenquanto',
    do: 'aqui o laço é: enquanto condição faca ... fimenquanto',
    for: 'aqui o laço é: para i de 1 ate 10 faca ... fimpara',
    foreach: 'aqui o laço é: para i de 1 ate 10 faca ... fimpara',
    if: 'aqui é: se condição entao ... senao ... fimse',
    elif: 'aqui é: senao se condição entao',
    elseif: 'aqui é: senao se condição entao',
    else: 'aqui é: senao',
    then: 'aqui é: se condição entao',
    input: 'aqui se lê com leia(variavel)',
    readline: 'aqui se lê com leia(variavel)',
    gets: 'aqui se lê com leia(variavel)',
    scanf: 'aqui se lê com leia(variavel)',
    return: 'aqui se devolve valor com retorne',
    def: 'aqui a função é: funcao nome(a, b) ... fimfuncao',
    function: 'aqui a função é: funcao nome(a, b) ... fimfuncao',
    var: 'aqui a variável nasce sozinha: nome = valor',
    let: 'aqui a variável nasce sozinha: nome = valor',
    const: 'aqui a variável nasce sozinha: nome = valor',
    int: 'aqui a variável nasce sozinha: nome = valor',
    true: 'aqui se escreve verdadeiro',
    false: 'aqui se escreve falso',
    null: 'aqui se escreve nulo',
    nil: 'aqui se escreve nulo',
    and: 'aqui se escreve e',
    or: 'aqui se escreve ou',
    not: 'aqui se escreve nao'
  };

  /* ==========================================================================
     4. Leitor de linha (tokens)
     ========================================================================== */

  function removerComentario(linha) {
    var dentro = false;
    for (var i = 0; i < linha.length; i++) {
      var c = linha.charAt(i);
      if (dentro) {
        if (c === "\\") { i++; continue; }
        if (c === '"') dentro = false;
        continue;
      }
      if (c === '"') { dentro = true; continue; }
      if (c === "/" && linha.charAt(i + 1) === "/") return linha.slice(0, i);
    }
    return linha;
  }

  function prepararLinhas(codigo) {
    var brutas = String(codigo === null || codigo === undefined ? "" : codigo)
      .replace(/\r\n?/g, "\n").split("\n");
    var linhas = [];
    for (var i = 0; i < brutas.length; i++) {
      var t = removerComentario(brutas[i]);
      if (!t.trim()) continue;
      linhas.push({ n: i + 1, t: t.trim() });
    }
    return linhas;
  }

  function ehLetra(c) { return (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_"; }
  function ehDigito(c) { return c >= "0" && c <= "9"; }
  function ehLetraOuDigito(c) { return ehLetra(c) || ehDigito(c); }
  function ehAcento(c) { return /[\u00C0-\u024F]/.test(c); }

  var OPERADORES = "+-*/%()[],=<>";

  function analisarTexto(texto, linha) {
    var tokens = [];
    var i = 0, n = texto.length;
    while (i < n) {
      var c = texto.charAt(i);
      if (c === " " || c === "\t") { i++; continue; }

      if (c === '"') {
        var valor = "", j = i + 1, fechou = false;
        while (j < n) {
          var d = texto.charAt(j);
          if (d === "\\") {
            var prox = texto.charAt(j + 1);
            if (prox === "n") valor += "\n";
            else if (prox === "t") valor += "\t";
            else if (prox === '"') valor += '"';
            else if (prox === "\\") valor += "\\";
            else valor += "\\" + prox;     // escape desconhecido fica como está
            j += 2;
            continue;
          }
          if (d === '"') { fechou = true; j++; break; }
          valor += d;
          j++;
        }
        if (!fechou) throw erroSintaxe(linha, "faltou fechar as aspas");
        tokens.push({ tipo: "texto", v: valor, col: i });
        i = j;
        continue;
      }

      if (ehDigito(c)) {
        var num = "", k = i;
        while (k < n && ehDigito(texto.charAt(k))) { num += texto.charAt(k); k++; }
        if (texto.charAt(k) === "." && ehDigito(texto.charAt(k + 1))) {
          num += ".";
          k++;
          while (k < n && ehDigito(texto.charAt(k))) { num += texto.charAt(k); k++; }
        }
        tokens.push({ tipo: "num", v: Number(num), col: i });
        i = k;
        continue;
      }

      if (ehLetra(c)) {
        var nome = "", m = i;
        while (m < n && ehLetraOuDigito(texto.charAt(m))) { nome += texto.charAt(m); m++; }
        var minusculo = nome.toLowerCase();
        if (PALAVRAS[minusculo]) tokens.push({ tipo: "palavra", v: minusculo, texto: nome, col: i });
        else tokens.push({ tipo: "nome", v: nome, col: i });
        i = m;
        continue;
      }

      var dois = texto.substr(i, 2);
      if (dois === "==" || dois === "!=" || dois === ">=" || dois === "<=") {
        tokens.push({ tipo: "op", v: dois, col: i });
        i += 2;
        continue;
      }
      if (OPERADORES.indexOf(c) >= 0) {
        tokens.push({ tipo: "op", v: c, col: i });
        i++;
        continue;
      }

      /* símbolos que não existem aqui, com o motivo */
      if (c === ";") throw erroSintaxe(linha, 'não se usa ";" — aqui cada comando fica numa linha');
      if (c === "#") throw erroSintaxe(linha, 'comentário aqui é com "//"');
      if (c === "{") throw erroSintaxe(linha, 'aqui não se usam chaves { } — o bloco termina em fimse, fimpara, fimenquanto, fimfuncao');
      if (c === "}") throw erroSintaxe(linha, 'aqui não se usam chaves { } — o bloco termina em fimse, fimpara, fimenquanto, fimfuncao');
      if (c === ":") throw erroSintaxe(linha, 'para guardar valor use "=" — aqui não existe ":="');
      if (c === "&") throw erroSintaxe(linha, 'para juntar condições use a palavra "e"');
      if (c === "|") throw erroSintaxe(linha, 'para juntar condições use a palavra "ou"');
      if (c === "!") throw erroSintaxe(linha, 'o "diferente" aqui é "!=" (e o "não" é a palavra "nao")');
      if (ehAcento(c)) throw erroSintaxe(linha, 'não entendi "' + c + '" — nome de variável aqui é sem acento (use "preco", não "preço")');
      throw erroSintaxe(linha, 'não entendi o símbolo "' + c + '"');
    }
    return tokens;
  }

  /* ==========================================================================
     5. Analisador (monta a árvore do programa, linha por linha)
     ========================================================================== */

  function analisar(codigo) {
    var linhas = prepararLinhas(codigo);
    var pos = 0;
    var dentroDeFuncao = 0;

    function primeiraPalavra(texto) {
      var m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(texto);
      return m ? m[0].toLowerCase() : "";
    }

    function mostrarToken(tk) {
      if (!tk) return "";
      if (tk.tipo === "texto") return '"' + tk.v + '"';
      if (tk.tipo === "palavra") return tk.texto || tk.v;
      return String(tk.v);
    }

    function cursor(tokens, L) {
      var i = 0;
      return {
        linha: L.n,
        texto: L.t,
        ver: function (k) { return tokens[i + (k || 0)]; },
        acabou: function () { return i >= tokens.length; },
        pegar: function () { return tokens[i++]; },
        resta: function () {
          var resto = [];
          for (var k = i; k < tokens.length; k++) resto.push(mostrarToken(tokens[k]));
          return resto.join(" ");
        },
        esperaPalavra: function (palavra, dica) {
          var tk = tokens[i];
          if (tk && tk.tipo === "palavra" && tk.v === palavra) { i++; return tk; }
          throw erroSintaxe(L.n, dica);
        },
        esperaOp: function (op, dica) {
          var tk = tokens[i];
          if (tk && tk.tipo === "op" && tk.v === op) { i++; return tk; }
          throw erroSintaxe(L.n, dica);
        }
      };
    }

    function sobra(c) {
      if (!c.acabou()) throw erroSintaxe(c.linha, 'não entendi "' + c.resta() + '" no fim da linha');
    }

    /* ---------------- expressões (ordem de precedência) ---------------- */
    /* ou < e < nao < comparação < + - < * / % < - unário < índice/chamada */

    function expr(c) { return parseOu(c); }
    function exprCompleta(c) { var e = expr(c); sobra(c); return e; }

    function ehPalavra(c, w) {
      var tk = c.ver();
      return !!tk && tk.tipo === "palavra" && tk.v === w;
    }
    function ehOp(c, o) {
      var tk = c.ver();
      return !!tk && tk.tipo === "op" && tk.v === o;
    }

    function parseOu(c) {
      var esq = parseE(c);
      while (ehPalavra(c, "ou")) {
        c.pegar();
        esq = { tipo: "binop", op: "ou", esq: esq, dir: parseE(c), linha: c.linha };
      }
      return esq;
    }

    function parseE(c) {
      var esq = parseNao(c);
      while (ehPalavra(c, "e")) {
        c.pegar();
        esq = { tipo: "binop", op: "e", esq: esq, dir: parseNao(c), linha: c.linha };
      }
      return esq;
    }

    function parseNao(c) {
      if (ehPalavra(c, "nao")) {
        c.pegar();
        return { tipo: "unario", op: "nao", valor: parseNao(c), linha: c.linha };
      }
      return parseComparacao(c);
    }

    function parseComparacao(c) {
      var esq = parseSoma(c);
      for (;;) {
        var tk = c.ver();
        if (!tk || tk.tipo !== "op") break;
        if (tk.v !== "==" && tk.v !== "!=" && tk.v !== ">" && tk.v !== ">=" && tk.v !== "<" && tk.v !== "<=") break;
        c.pegar();
        esq = { tipo: "binop", op: tk.v, esq: esq, dir: parseSoma(c), linha: c.linha };
      }
      return esq;
    }

    function parseSoma(c) {
      var esq = parseMult(c);
      for (;;) {
        if (ehOp(c, "+")) { c.pegar(); esq = { tipo: "binop", op: "+", esq: esq, dir: parseMult(c), linha: c.linha }; continue; }
        if (ehOp(c, "-")) { c.pegar(); esq = { tipo: "binop", op: "-", esq: esq, dir: parseMult(c), linha: c.linha }; continue; }
        break;
      }
      return esq;
    }

    function parseMult(c) {
      var esq = parseUnario(c);
      for (;;) {
        if (ehOp(c, "*")) { c.pegar(); esq = { tipo: "binop", op: "*", esq: esq, dir: parseUnario(c), linha: c.linha }; continue; }
        if (ehOp(c, "/")) { c.pegar(); esq = { tipo: "binop", op: "/", esq: esq, dir: parseUnario(c), linha: c.linha }; continue; }
        if (ehOp(c, "%")) { c.pegar(); esq = { tipo: "binop", op: "%", esq: esq, dir: parseUnario(c), linha: c.linha }; continue; }
        break;
      }
      return esq;
    }

    function parseUnario(c) {
      if (ehOp(c, "-")) { c.pegar(); return { tipo: "unario", op: "-", valor: parseUnario(c), linha: c.linha }; }
      if (ehOp(c, "+")) { c.pegar(); return parseUnario(c); }
      return parsePosfixo(c);
    }

    function parsePosfixo(c) {
      var e = parsePrimario(c);
      while (ehOp(c, "[")) {
        c.pegar();
        var indice = expr(c);
        c.esperaOp("]", 'falta "]" para fechar o índice');
        e = { tipo: "indice", alvo: e, indice: indice, linha: c.linha };
      }
      return e;
    }

    function parsePrimario(c) {
      var tk = c.pegar();
      if (!tk) throw erroSintaxe(c.linha, "a expressão terminou no meio — falta um valor");
      if (tk.tipo === "num") return { tipo: "num", valor: tk.v, linha: c.linha };
      if (tk.tipo === "texto") return { tipo: "texto", valor: tk.v, linha: c.linha };
      if (tk.tipo === "palavra") {
        if (tk.v === "verdadeiro") return { tipo: "booleano", valor: true, linha: c.linha };
        if (tk.v === "falso") return { tipo: "booleano", valor: false, linha: c.linha };
        if (tk.v === "nulo") return { tipo: "nulo", valor: null, linha: c.linha };
        throw erroSintaxe(c.linha, 'não entendi a palavra "' + (tk.texto || tk.v) + '" aqui na conta');
      }
      if (tk.tipo === "nome") {
        if (ehOp(c, "(")) {
          c.pegar();
          var args = [];
          if (!ehOp(c, ")")) {
            args.push(expr(c));
            while (ehOp(c, ",")) { c.pegar(); args.push(expr(c)); }
          }
          c.esperaOp(")", 'falta ")" para fechar a chamada de "' + tk.v + '"');
          return { tipo: "chamada", nome: tk.v, args: args, linha: c.linha };
        }
        return { tipo: "variavel", nome: tk.v, linha: c.linha };
      }
      if (tk.tipo === "op" && tk.v === "(") {
        var dentro = expr(c);
        c.esperaOp(")", 'falta ")" para fechar o parêntese');
        return dentro;
      }
      if (tk.tipo === "op" && tk.v === "[") {
        var itens = [];
        if (!ehOp(c, "]")) {
          itens.push(expr(c));
          while (ehOp(c, ",")) { c.pegar(); itens.push(expr(c)); }
        }
        c.esperaOp("]", 'falta "]" para fechar a lista');
        return { tipo: "lista", itens: itens, linha: c.linha };
      }
      if (tk.tipo === "op" && tk.v === "]") throw erroSintaxe(c.linha, 'sobrou um "]" — falta o "[" da lista');
      throw erroSintaxe(c.linha, 'não entendi "' + mostrarToken(tk) + '" aqui');
    }

    /* ---------------- comandos ---------------- */

    function bloco(terminadores) {
      var comandos = [];
      while (pos < linhas.length) {
        var L = linhas[pos];
        var p = primeiraPalavra(L.t);
        if (terminadores.indexOf(p) >= 0) { pos++; return { comandos: comandos, fim: p, linhaFim: L }; }
        pos++;
        comandos.push(comando(L));
      }
      return { comandos: comandos, fim: null, linhaFim: null };
    }

    function comando(L) {
      var p = primeiraPalavra(L.t);

      /* palavra de outra linguagem que não é atribuição: ensina o jeito daqui já na leitura */
      var dicaCedo = DICAS[p];
      if (dicaCedo && !/^[A-Za-z_][A-Za-z0-9_]*\s*(\[[^\]]*\]\s*)?=/.test(L.t)) {
        throw erroSintaxe(L.n, 'não entendi "' + p + '" — ' + dicaCedo);
      }

      var c = cursor(analisarTexto(L.t, L.n), L);

      switch (p) {
        case "se": return parseSe(L, c);
        case "enquanto": return parseEnquanto(L, c);
        case "para": return parsePara(L, c);
        case "funcao": return parseFuncao(L, c);
        case "retorne": return parseRetorne(L, c);

        case "escreva": case "escreval": return parseEscreva(L, c, p);
        case "leia": return parseLeia(L, c);

        case "senao": throw erroSintaxe(L.n, '"senao" sem um "se" antes dele');
        case "fimse": throw erroSintaxe(L.n, '"fimse" sem um "se" para fechar');
        case "fimenquanto": throw erroSintaxe(L.n, '"fimenquanto" sem um "enquanto" para fechar');
        case "fimpara": throw erroSintaxe(L.n, '"fimpara" sem um "para" para fechar');
        case "fimfuncao": throw erroSintaxe(L.n, '"fimfuncao" sem uma "funcao" para fechar');
        case "entao": throw erroSintaxe(L.n, '"entao" sozinho — ele vai no fim da linha do "se"');
        case "faca": throw erroSintaxe(L.n, '"faca" sozinho — ele vai no fim da linha do "enquanto" ou do "para"');
        case "de": case "ate": case "passo":
          throw erroSintaxe(L.n, '"' + p + '" só aparece dentro do "para" (para i de 1 ate 10 faca)');
        case "e": case "ou": case "nao":
          throw erroSintaxe(L.n, '"' + p + '" é de conta, não começa linha');
        case "verdadeiro": case "falso": case "nulo":
          throw erroSintaxe(L.n, '"' + p + '" é um valor — para guardar use nome = ' + p);
        default: break;
      }

      /* resto: atribuição, chamada solta ou erro com dica */
      var primeiro = c.ver();
      if (!primeiro) throw erroSintaxe(L.n, "não entendi esta linha");
      if (primeiro.tipo === "palavra") throw erroSintaxe(L.n, 'não entendi a palavra "' + (primeiro.texto || primeiro.v) + '" aqui');

      var segundo = c.ver(1);
      var terceiro = c.ver(2);
      var dica = DICAS[p] || null;
      var pareceAtribuicao = !!segundo && segundo.tipo === "op" && (segundo.v === "=" || segundo.v === "[");

      if (primeiro.tipo === "nome") {
        if (dica && !pareceAtribuicao) throw erroSintaxe(L.n, 'não entendi "' + primeiro.v + '" — ' + dica);
        if (segundo && segundo.tipo === "op" && segundo.v === "==") {
          throw erroSintaxe(L.n, 'para comparar use "==", mas para guardar valor use "="');
        }
        if (segundo && segundo.tipo === "op" && segundo.v === "=") {
          c.pegar(); c.pegar();
          return { tipo: "atribuir", nome: primeiro.v, valor: exprCompleta(c), linha: L.n };
        }
        if (segundo && segundo.tipo === "op" && segundo.v === "[") {
          c.pegar(); c.pegar();
          var indice = expr(c);
          c.esperaOp("]", 'falta "]" para fechar o índice');
          c.esperaOp("=", 'depois de "' + primeiro.v + '[...]" falta o "=" para guardar o valor');
          return { tipo: "atribuirIndice", nome: primeiro.v, indice: indice, valor: exprCompleta(c), linha: L.n };
        }
        if (segundo && segundo.tipo === "op" && segundo.v === "(") {
          var chamada = exprCompleta(c);
          if (chamada.tipo !== "chamada") throw erroSintaxe(L.n, 'sobrou "' + c.resta() + '" — para guardar um valor use nome = valor');
          return { tipo: "expr", expr: chamada, linha: L.n };
        }
        if (segundo && segundo.tipo === "op" && segundo.v === "<" && terceiro && terceiro.v === "-") {
          throw erroSintaxe(L.n, 'para guardar valor use "=" — aqui não existe "<-"');
        }
        throw erroSintaxe(L.n, 'não entendi "' + L.t + '" — para guardar um valor use nome = valor');
      }

      throw erroSintaxe(L.n, 'não entendi "' + L.t + '"');
    }

    function parseEscreva(L, c, p) {
      c.pegar();
      if (!ehOp(c, "(")) throw erroSintaxe(L.n, 'falta "(" depois de "' + p + '" — é ' + p + '(...)');
      c.pegar();
      var args = [];
      if (!ehOp(c, ")")) {
        args.push(expr(c));
        while (ehOp(c, ",")) { c.pegar(); args.push(expr(c)); }
      }
      if (!ehOp(c, ")")) throw erroSintaxe(L.n, 'falta ")" no fim de "' + p + '"');
      c.pegar();
      sobra(c);
      return { tipo: "escreva", args: args, novaLinha: p === "escreval", linha: L.n };
    }

    function parseLeia(L, c) {
      c.pegar();
      if (!ehOp(c, "(")) throw erroSintaxe(L.n, 'falta "(" depois de "leia" — é leia(variavel)');
      c.pegar();
      var alvo = c.pegar();
      if (!alvo || alvo.tipo !== "nome") throw erroSintaxe(L.n, 'o "leia" espera uma variável: leia(nome)');
      if (!ehOp(c, ")")) throw erroSintaxe(L.n, 'falta ")" no fim de "leia"');
      c.pegar();
      sobra(c);
      return { tipo: "leia", nome: alvo.v, linha: L.n };
    }

    function parseRetorne(L, c) {
      if (!dentroDeFuncao) throw erroSintaxe(L.n, 'o "retorne" só funciona dentro de uma função');
      c.pegar();
      if (c.acabou()) return { tipo: "retorne", valor: null, linha: L.n };
      return { tipo: "retorne", valor: exprCompleta(c), linha: L.n };
    }

    function parseSe(L, c) {
      c.pegar();
      var cond = exprCompletaSeEntao(c, L, "se");
      var r = bloco(["senao", "fimse"]);
      var node = { tipo: "se", cond: cond, entao: r.comandos, senao: [], linha: L.n };
      if (r.fim === "fimse") return node;
      if (r.fim === null) throw erroSintaxe(L.n, 'falta "fimse" para fechar o "se"');

      /* a linha do "senao" (que pode ser "senao se ...") já foi consumida pelo bloco */
      var linhaSenao = r.linhaFim;

      if (/^senao\s+se\b/i.test(linhaSenao.t)) {
        var cSub = cursor(analisarTexto(linhaSenao.t, linhaSenao.n), linhaSenao);
        cSub.pegar();                       // consome o "senao"; parseSe consome o "se"
        node.senao = [parseSe(linhaSenao, cSub)];
        return node;
      }
      if (!/^senao\b/i.test(linhaSenao.t)) {
        throw erroSintaxe(linhaSenao.n, 'não entendi "' + linhaSenao.t + ' depois do "senao"');
      }
      var r2 = bloco(["fimse"]);
      node.senao = r2.comandos;
      if (r2.fim !== "fimse") throw erroSintaxe(L.n, 'falta "fimse" para fechar o "se"');
      return node;
    }

    /* lê a condição e exige a palavra final (entao/faca) */
    function exprCompletaSeEntao(c, L, qual) {
      var palavra = qual === "se" ? "entao" : "faca";
      var cond = expr(c);
      if (c.acabou()) {
        throw erroSintaxe(L.n, 'falta "' + palavra + '" no fim do "' + qual + '"');
      }
      var tk = c.ver();
      if (!(tk.tipo === "palavra" && tk.v === palavra)) {
        if (tk.tipo === "palavra" && (tk.v === "faca" || tk.v === "entao")) {
          throw erroSintaxe(L.n, 'no "' + qual + '" a palavra do fim é "' + palavra + '", não "' + tk.v + '"');
        }
        throw erroSintaxe(L.n, 'não entendi "' + c.resta() + '" — falta "' + palavra + '" no fim do "' + qual + '"');
      }
      c.pegar();
      sobra(c);
      return cond;
    }

    function parseEnquanto(L, c) {
      c.pegar();
      var cond = exprCompletaSeEntao(c, L, "enquanto");
      var r = bloco(["fimenquanto"]);
      if (r.fim !== "fimenquanto") throw erroSintaxe(L.n, 'falta "fimenquanto" para fechar o "enquanto"');
      return { tipo: "enquanto", cond: cond, corpo: r.comandos, linha: L.n };
    }

    function parsePara(L, c) {
      c.pegar();
      var nome = c.pegar();
      if (!nome || nome.tipo !== "nome") {
        throw erroSintaxe(L.n, 'depois de "para" vem o nome do contador — para i de 1 ate 10 faca');
      }
      c.esperaPalavra("de", 'falta "de" no "para" — para ' + nome.v + ' de 1 ate 10 faca');
      var inicio = expr(c);
      c.esperaPalavra("ate", 'falta "ate" no "para" — para ' + nome.v + ' de 1 ate 10 faca');
      var fim = expr(c);
      var passo = { tipo: "num", valor: 1, linha: L.n };
      if (ehPalavra(c, "passo")) { c.pegar(); passo = expr(c); }
      if (c.acabou()) throw erroSintaxe(L.n, 'falta "faca" no fim do "para"');
      var tk = c.ver();
      if (!(tk.tipo === "palavra" && tk.v === "faca")) {
        throw erroSintaxe(L.n, 'não entendi "' + c.resta() + '" — falta "faca" no fim do "para"');
      }
      c.pegar();
      sobra(c);
      var r = bloco(["fimpara"]);
      if (r.fim !== "fimpara") throw erroSintaxe(L.n, 'falta "fimpara" para fechar o "para"');
      return { tipo: "para", nome: nome.v, inicio: inicio, fim: fim, passo: passo, corpo: r.comandos, linha: L.n };
    }

    function parseFuncao(L, c) {
      c.pegar();
      var nome = c.pegar();
      if (!nome || nome.tipo !== "nome") {
        throw erroSintaxe(L.n, 'falta o nome da função depois de "funcao" — funcao soma(a, b)');
      }
      if (!ehOp(c, "(")) throw erroSintaxe(L.n, 'falta "(" depois do nome da função "' + nome.v + '"');
      c.pegar();
      var params = [];
      if (!ehOp(c, ")")) {
        for (;;) {
          var p = c.pegar();
          if (!p || p.tipo !== "nome") throw erroSintaxe(L.n, 'os valores da função "' + nome.v + '" precisam de nome: funcao ' + nome.v + '(a, b)');
          params.push(p.v);
          if (ehOp(c, ",")) { c.pegar(); continue; }
          break;
        }
      }
      c.esperaOp(")", 'falta ")" na lista de valores da função "' + nome.v + '"');
      sobra(c);
      dentroDeFuncao++;
      var r;
      try {
        r = bloco(["fimfuncao"]);
      } finally {
        dentroDeFuncao--;
      }
      if (r.fim !== "fimfuncao") throw erroSintaxe(L.n, 'falta "fimfuncao" para fechar a função "' + nome.v + '"');
      return { tipo: "funcao", nome: nome.v, params: params, corpo: r.comandos, linha: L.n };
    }

    var r = bloco([]);
    return { comandos: r.comandos, linhas: linhas.length };
  }

  /* ==========================================================================
     6. Execução
     ========================================================================== */

  function criarEscopo(pai) {
    return { vars: Object.create(null), pai: pai || null };
  }

  function procurarEscopo(escopo, nome) {
    for (var e = escopo; e; e = e.pai) {
      if (nome in e.vars) return e;
    }
    return null;
  }

  function lerVariavel(escopo, nome, linha) {
    var e = procurarEscopo(escopo, nome);
    if (!e) throw erroRuntime(linha, 'a variável "' + nome + '" não existe');
    return e.vars[nome];
  }

  function contarVolta(estado, linha) {
    estado.voltas++;
    if (estado.voltas > estado.limiteVoltas) {
      throw erroRuntime(linha, "o laço passou de " + milhar(estado.limiteVoltas) + " de voltas (ele não está terminando)");
    }
  }

  /* De onde vem a próxima linha do leia: da lista pronta (texto/array) ou do leitor ao
     vivo (o CLI passa uma função que lê o stdin). Devolve null quando a entrada acabou. */
  function proximaEntrada(estado) {
    var texto = null;
    if (estado.leitor) {
      texto = estado.leitor();
      if (texto === undefined) texto = null;
      else if (texto !== null && !ehTexto(texto)) texto = String(texto);
    } else if (estado.entradaPos < estado.entrada.length) {
      texto = estado.entrada[estado.entradaPos];
    }
    if (texto !== null) estado.entradaPos++;
    return texto;
  }

  /* Guarda no acumulado (é o que o navegador e os testadores leem) e, se alguém pediu
     para escrever ao vivo (o CLI pede), entrega o pedaço na hora: é o que faz o prompt
     sair antes do que o leitor digita. */
  function escrever(estado, texto, linha) {
    estado.saida += texto;
    if (estado.saida.length > LIMITE_SAIDA) {
      throw erroRuntime(linha, "a saída passou de " + milhar(LIMITE_SAIDA) + " de caracteres (o programa escreve demais?)");
    }
    if (estado.aoEscrever) estado.aoEscrever(texto);
  }

  function lerIndice(alvo, indice, linha) {
    if (!ehLista(alvo)) {
      throw erroRuntime(linha, mostrar(alvo) + " é " + tipoDe(alvo) + ", não lista — não dá para usar índice");
    }
    if (!ehNumero(indice) || !Number.isInteger(indice)) {
      throw erroRuntime(linha, "o índice precisa ser um número inteiro, e veio " + mostrar(indice));
    }
    if (indice < 0 || indice >= alvo.length) {
      throw erroRuntime(linha, "índice " + formatarNumero(indice) + " fora da lista (tamanho " + alvo.length + ")");
    }
    return alvo[indice];
  }

  function numeroParaConta(v, verbo, outro, linha) {
    if (!ehNumero(v)) {
      throw erroRuntime(linha, "não dá para " + verbo + " " + mostrar(v) + " com " + mostrar(outro));
    }
    return v;
  }

  function parseNumeroTexto(texto) {
    var t = String(texto).trim();
    if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(t)) return null;
    var n = Number(t);
    return isFinite(n) ? n : null;
  }

  function arredondar(x) {
    return x < 0 ? -Math.round(-x) : Math.round(x);
  }

  /* ---------------- funções prontas ---------------- */

  /* toLocaleUpperCase("pt-BR") acerta os acentos ("são" -> "SÃO", "ação" -> "AÇÃO");
     se o ambiente não tiver o locale pt-BR, o toUpperCase comum resolve o português. */
  function caixaAlta(t) {
    try { return t.toLocaleUpperCase("pt-BR"); } catch (e) { return t.toUpperCase(); }
  }
  function caixaBaixa(t) {
    try { return t.toLocaleLowerCase("pt-BR"); } catch (e) { return t.toLowerCase(); }
  }

  var PRONTAS = {
    tamanho: function (args, linha) {
      var v = args[0];
      if (ehLista(v)) return v.length;
      if (ehTexto(v)) return Array.from(v).length;
      throw erroRuntime(linha, "tamanho espera uma lista ou um texto, e recebeu " + mostrar(v));
    },
    acrescente: function (args, linha) {
      if (!ehLista(args[0])) throw erroRuntime(linha, "acrescente espera uma lista, e recebeu " + mostrar(args[0]));
      args[0].push(args[1]);
      return args[0];
    },
    remova: function (args, linha) {
      var lista = args[0];
      if (!ehLista(lista)) throw erroRuntime(linha, "remova espera uma lista, e recebeu " + mostrar(lista));
      var i = args[1];
      if (!ehNumero(i) || !Number.isInteger(i)) throw erroRuntime(linha, "remova espera um índice inteiro, e recebeu " + mostrar(i));
      if (i < 0 || i >= lista.length) {
        throw erroRuntime(linha, "índice " + formatarNumero(i) + " fora da lista (tamanho " + lista.length + ")");
      }
      lista.splice(i, 1);
      return lista;
    },
    inteiro: function (args, linha) {
      if (!ehNumero(args[0])) throw erroRuntime(linha, "inteiro espera um número, e recebeu " + mostrar(args[0]));
      return Math.trunc(args[0]);
    },
    real: function (args, linha) {
      if (!ehNumero(args[0])) throw erroRuntime(linha, "real espera um número, e recebeu " + mostrar(args[0]));
      return args[0];
    },
    texto: function (args) { return valorParaTexto(args[0]); },
    numero: function (args, linha) {
      var v = args[0];
      if (ehNumero(v)) return v;
      if (!ehTexto(v)) throw erroRuntime(linha, "numero espera um texto, e recebeu " + mostrar(v));
      var n = parseNumeroTexto(v);
      if (n === null) throw erroRuntime(linha, '"' + v + '" não é um número');
      return n;
    },
    abs: function (args, linha) {
      if (!ehNumero(args[0])) throw erroRuntime(linha, "abs espera um número, e recebeu " + mostrar(args[0]));
      return Math.abs(args[0]);
    },
    max: function (args, linha) {
      if (!ehNumero(args[0]) || !ehNumero(args[1])) {
        throw erroRuntime(linha, "max espera dois números, e recebeu " + mostrar(args[0]) + " e " + mostrar(args[1]));
      }
      return Math.max(args[0], args[1]);
    },
    min: function (args, linha) {
      if (!ehNumero(args[0]) || !ehNumero(args[1])) {
        throw erroRuntime(linha, "min espera dois números, e recebeu " + mostrar(args[0]) + " e " + mostrar(args[1]));
      }
      return Math.min(args[0], args[1]);
    },
    arredonde: function (args, linha) {
      if (!ehNumero(args[0])) throw erroRuntime(linha, "arredonde espera um número, e recebeu " + mostrar(args[0]));
      return arredondar(args[0]);
    },
    sorteie: function (args, linha) {
      var a = args[0], b = args[1];
      if (!ehNumero(a) || !ehNumero(b)) {
        throw erroRuntime(linha, "sorteie espera dois números, e recebeu " + mostrar(a) + " e " + mostrar(b));
      }
      a = arredondar(a); b = arredondar(b);
      if (a > b) throw erroRuntime(linha, "sorteie precisa do mínimo menor ou igual ao máximo (recebeu " + a + " e " + b + ")");
      return a + Math.floor(Math.random() * (b - a + 1));
    },

    /* ---- textos: as aulas de maiúsculas, pedaços, juntar/separa e senha ---- */
    maiusculo: function (args, linha) {
      var t = args[0];
      if (!ehTexto(t)) throw erroRuntime(linha, "maiusculo espera um texto, e recebeu " + mostrar(t));
      return caixaAlta(t);
    },
    minusculo: function (args, linha) {
      var t = args[0];
      if (!ehTexto(t)) throw erroRuntime(linha, "minusculo espera um texto, e recebeu " + mostrar(t));
      return caixaBaixa(t);
    },
    pedaco: function (args, linha) {
      var t = args[0], inicio = args[1], fim = args[2];
      if (!ehTexto(t)) throw erroRuntime(linha, "pedaco espera um texto, e recebeu " + mostrar(t));
      if (!ehNumero(inicio) || !ehNumero(fim) || !Number.isInteger(inicio) || !Number.isInteger(fim)) {
        throw erroRuntime(linha, "pedaco espera números inteiros no início e no fim, e recebeu " + mostrar(inicio) + " e " + mostrar(fim));
      }
      var letras = Array.from(t);
      if (inicio < 0) throw erroRuntime(linha, "pedaco: o início (" + formatarNumero(inicio) + ") não pode ser negativo");
      if (fim < 0) throw erroRuntime(linha, "pedaco: o fim (" + formatarNumero(fim) + ") não pode ser negativo");
      if (inicio > letras.length) throw erroRuntime(linha, "pedaco: o início (" + formatarNumero(inicio) + ") passou do tamanho do texto (" + letras.length + ")");
      if (fim > letras.length) throw erroRuntime(linha, "pedaco: o fim (" + formatarNumero(fim) + ") passou do tamanho do texto (" + letras.length + ")");
      if (inicio > fim) throw erroRuntime(linha, "pedaco: o início (" + formatarNumero(inicio) + ") veio depois do fim (" + formatarNumero(fim) + ")");
      return letras.slice(inicio, fim).join("");
    },
    junta: function (args, linha) {
      var lista = args[0], separador = args[1];
      if (!ehLista(lista)) throw erroRuntime(linha, "junta espera uma lista, e recebeu " + mostrar(lista));
      if (!ehTexto(separador)) throw erroRuntime(linha, "junta espera um texto como separador, e recebeu " + mostrar(separador));
      return lista.map(function (item) { return valorParaTexto(item); }).join(separador);
    },
    separa: function (args, linha) {
      var t = args[0], separador = args[1];
      if (!ehTexto(t)) throw erroRuntime(linha, "separa espera um texto, e recebeu " + mostrar(t));
      if (!ehTexto(separador)) throw erroRuntime(linha, "separa espera um texto como separador, e recebeu " + mostrar(separador));
      return separador === "" ? Array.from(t) : t.split(separador);
    },
    contem: function (args, linha) {
      var t = args[0], alvo = args[1];
      if (!ehTexto(t)) throw erroRuntime(linha, "contem espera um texto, e recebeu " + mostrar(t));
      if (!ehTexto(alvo)) throw erroRuntime(linha, "contem espera um pedaço de texto, e recebeu " + mostrar(alvo));
      return t.indexOf(alvo) >= 0;
    }
  };

  var QUANTOS_ARGS = {
    tamanho: 1, acrescente: 2, remova: 2, inteiro: 1, real: 1, texto: 1, numero: 1,
    abs: 1, max: 2, min: 2, arredonde: 1, sorteie: 2,
    maiusculo: 1, minusculo: 1, pedaco: 3, junta: 2, separa: 2, contem: 2
  };

  function ehPronta(nome) {
    return Object.prototype.hasOwnProperty.call(PRONTAS, nome);
  }

  /* ---------------- chamadas ---------------- */

  function chamarFuncao(node, args, escopo, estado) {
    var linha = node.linha;
    var f = estado.funcoes[node.nome];

    if (!f) {
      if (ehPronta(node.nome)) {
        var quantos = QUANTOS_ARGS[node.nome];
        if (args.length !== quantos) {
          throw erroRuntime(linha, "a função " + node.nome + " espera " + valores(quantos) + ", mas recebeu " + args.length);
        }
        return PRONTAS[node.nome](args, linha);
      }
      throw erroRuntime(linha, 'a função "' + node.nome + '" não existe (a função precisa ser escrita antes de ser usada)');
    }

    if (args.length !== f.params.length) {
      throw erroRuntime(linha, 'a função "' + node.nome + '" espera ' + valores(f.params.length) + ', mas recebeu ' + args.length);
    }
    if (estado.profundidade + 1 > LIMITE_CHAMADAS) {
      throw erroRuntime(linha, "chamadas demais (mais de " + milhar(LIMITE_CHAMADAS) + ")");
    }

    var local = criarEscopo(estado.global);
    for (var i = 0; i < f.params.length; i++) local.vars[f.params[i]] = args[i];

    var linhaAntes = estado.linhaAtual;
    var valor = null;
    estado.profundidade++;
    try {
      try {
        executarComandos(f.corpo, local, estado);
      } catch (e) {
        if (e && e.retorno) valor = e.valor;
        else throw e;
      }
    } finally {
      estado.profundidade--;
      estado.linhaAtual = linhaAntes;
    }
    return valor;
  }

  /* ---------------- contas ---------------- */

  function avaliar(node, escopo, estado) {
    var esq, dir, v, i;
    switch (node.tipo) {
      case "num": return node.valor;
      case "texto": return node.valor;
      case "booleano": return node.valor;
      case "nulo": return null;

      case "lista":
        var itens = [];
        for (i = 0; i < node.itens.length; i++) itens.push(avaliar(node.itens[i], escopo, estado));
        return itens;

      case "variavel": return lerVariavel(escopo, node.nome, node.linha);

      case "indice":
        return lerIndice(avaliar(node.alvo, escopo, estado), avaliar(node.indice, escopo, estado), node.linha);

      case "chamada":
        var args = [];
        for (i = 0; i < node.args.length; i++) args.push(avaliar(node.args[i], escopo, estado));
        return chamarFuncao(node, args, escopo, estado);

      case "unario":
        if (node.op === "nao") return !ehVerdadeiro(avaliar(node.valor, escopo, estado));
        v = avaliar(node.valor, escopo, estado);
        if (!ehNumero(v)) throw erroRuntime(node.linha, "não dá para trocar o sinal de " + mostrar(v));
        return -v;

      case "binop":
        if (node.op === "e") {
          esq = avaliar(node.esq, escopo, estado);
          if (!ehVerdadeiro(esq)) return false;            // curto-circuito
          return ehVerdadeiro(avaliar(node.dir, escopo, estado));
        }
        if (node.op === "ou") {
          esq = avaliar(node.esq, escopo, estado);
          if (ehVerdadeiro(esq)) return true;              // curto-circuito
          return ehVerdadeiro(avaliar(node.dir, escopo, estado));
        }
        esq = avaliar(node.esq, escopo, estado);
        dir = avaliar(node.dir, escopo, estado);
        return conta(node.op, esq, dir, node.linha);
    }
    throw erroRuntime(estado.linhaAtual, "problema interno do motor: nó " + node.tipo);
  }

  function conta(op, a, b, linha) {
    if (op === "+") {
      if (ehTexto(a) || ehTexto(b)) return valorParaTexto(a) + valorParaTexto(b);
      if (!ehNumero(a)) throw erroRuntime(linha, "não dá para somar " + mostrar(a) + " com " + mostrar(b));
      if (!ehNumero(b)) throw erroRuntime(linha, "não dá para somar " + mostrar(a) + " com " + mostrar(b));
      return a + b;
    }
    if (op === "-" || op === "*" || op === "/" || op === "%") {
      var verbo = op === "-" ? "subtrair" : op === "*" ? "multiplicar" : op === "/" ? "dividir" : "calcular o resto de";
      numeroParaConta(a, verbo, b, linha);
      if (!ehNumero(b)) throw erroRuntime(linha, "não dá para " + verbo + " " + mostrar(a) + " com " + mostrar(b));
      if ((op === "/" || op === "%") && b === 0) throw erroRuntime(linha, "divisão por zero");
      if (op === "-") return a - b;
      if (op === "*") return a * b;
      if (op === "/") return a / b;
      return a % b;
    }
    if (op === "==") return iguais(a, b);
    if (op === "!=") return !iguais(a, b);

    /* > >= < <= : números com números, textos com textos */
    if (ehNumero(a) && ehNumero(b)) {
      if (op === ">") return a > b;
      if (op === ">=") return a >= b;
      if (op === "<") return a < b;
      return a <= b;
    }
    if (ehTexto(a) && ehTexto(b)) {
      if (op === ">") return a > b;
      if (op === ">=") return a >= b;
      if (op === "<") return a < b;
      return a <= b;
    }
    throw erroRuntime(linha, "não dá para comparar " + mostrar(a) + " com " + mostrar(b) + " usando " + op);
  }

  /* ---------------- comandos ---------------- */

  function atribuir(nome, valor, escopo, estado, linha) {
    var alvo = procurarEscopo(escopo, nome);
    if (!alvo) alvo = escopo;
    for (var i = 0; i < estado.contadores.length; i++) {
      var ct = estado.contadores[i];
      if (ct.nome === nome && ct.escopo === alvo) {
        throw erroRuntime(linha, 'o contador do "para" não pode ser alterado');
      }
    }
    alvo.vars[nome] = valor;
  }

  function executarComandos(comandos, escopo, estado) {
    for (var i = 0; i < comandos.length; i++) executarComando(comandos[i], escopo, estado);
  }

  function executarComando(cmd, escopo, estado) {
    estado.linhaAtual = cmd.linha;
    estado.linhasExecutadas++;
    var i, partes, valor, alvo, atual;

    switch (cmd.tipo) {
      case "escreva":
        partes = "";
        for (i = 0; i < cmd.args.length; i++) partes += valorParaTexto(avaliar(cmd.args[i], escopo, estado));
        escrever(estado, partes + (cmd.novaLinha ? "\n" : ""), cmd.linha);
        return;

      case "leia":
        var textoLido = proximaEntrada(estado);
        if (textoLido === null) valor = null;
        else {
          atual = procurarEscopo(escopo, cmd.nome);
          if (atual && ehNumero(atual.vars[cmd.nome])) {
            var n = parseNumeroTexto(textoLido);
            if (n === null) throw erroEntrada(cmd.linha, '"' + textoLido + '" não é um número');
            valor = n;
          } else valor = textoLido;
        }
        atribuir(cmd.nome, valor, escopo, estado, cmd.linha);
        return;

      case "atribuir":
        atribuir(cmd.nome, avaliar(cmd.valor, escopo, estado), escopo, estado, cmd.linha);
        return;

      case "atribuirIndice":
        alvo = lerVariavel(escopo, cmd.nome, cmd.linha);
        if (!ehLista(alvo)) {
          throw erroRuntime(cmd.linha, mostrar(alvo) + " é " + tipoDe(alvo) + ", não lista — não dá para usar índice");
        }
        var indice = avaliar(cmd.indice, escopo, estado);
        if (!ehNumero(indice) || !Number.isInteger(indice)) {
          throw erroRuntime(cmd.linha, "o índice precisa ser um número inteiro, e veio " + mostrar(indice));
        }
        if (indice < 0 || indice >= alvo.length) {
          throw erroRuntime(cmd.linha, "índice " + formatarNumero(indice) + " fora da lista (tamanho " + alvo.length + ")");
        }
        alvo[indice] = avaliar(cmd.valor, escopo, estado);
        return;

      case "expr":
        avaliar(cmd.expr, escopo, estado);
        return;

      case "se":
        if (ehVerdadeiro(avaliar(cmd.cond, escopo, estado))) executarComandos(cmd.entao, escopo, estado);
        else executarComandos(cmd.senao, escopo, estado);
        return;

      case "enquanto":
        while (ehVerdadeiro(avaliar(cmd.cond, escopo, estado))) {
          contarVolta(estado, cmd.linha);
          executarComandos(cmd.corpo, escopo, estado);
        }
        return;

      case "para":
        var inicio = avaliar(cmd.inicio, escopo, estado);
        var fim = avaliar(cmd.fim, escopo, estado);
        var passo = avaliar(cmd.passo, escopo, estado);
        if (!ehNumero(inicio) || !ehNumero(fim) || !ehNumero(passo)) {
          throw erroRuntime(cmd.linha, 'o "para" precisa de números em "de", "ate" e "passo"');
        }
        if (passo === 0) throw erroRuntime(cmd.linha, 'o "passo" do "para" não pode ser 0');
        var dono = procurarEscopo(escopo, cmd.nome);
        if (!dono) dono = escopo;
        atribuir(cmd.nome, inicio, escopo, estado, cmd.linha);
        dono = procurarEscopo(escopo, cmd.nome) || escopo;
        estado.contadores.push({ nome: cmd.nome, escopo: dono });
        try {
          for (var v = inicio; passo > 0 ? v <= fim : v >= fim; v += passo) {
            contarVolta(estado, cmd.linha);
            dono.vars[cmd.nome] = v;
            executarComandos(cmd.corpo, escopo, estado);
          }
        } finally {
          estado.contadores.pop();
        }
        return;

      case "funcao":
        estado.funcoes[cmd.nome] = cmd;
        return;

      case "retorne":
        throw { retorno: true, valor: cmd.valor === null ? null : avaliar(cmd.valor, escopo, estado) };
    }
    throw erroRuntime(cmd.linha, "problema interno do motor: comando " + cmd.tipo);
  }

  /* ==========================================================================
     7. API: executar(codigo, {entrada})
     ========================================================================== */

  function normalizarEntrada(entrada) {
    if (entrada === null || entrada === undefined) return [];
    var linhas;
    if (Array.isArray(entrada)) linhas = entrada.map(function (l) { return String(l); });
    else {
      linhas = String(entrada).replace(/\r\n?/g, "\n").split("\n");
      if (linhas.length && linhas[linhas.length - 1] === "") linhas.pop();
    }
    return linhas;
  }

  function executar(codigo, opcoes) {
    opcoes = opcoes || {};
    var leitor = typeof opcoes.entrada === "function" ? opcoes.entrada : null;
    var estado = {
      saida: "",
      linhaAtual: null,
      linhasExecutadas: 0,
      entrada: leitor ? [] : normalizarEntrada(opcoes.entrada),
      leitor: leitor,
      aoEscrever: typeof opcoes.aoEscrever === "function" ? opcoes.aoEscrever : null,
      entradaPos: 0,
      profundidade: 0,
      voltas: 0,
      limiteVoltas: LIMITE_VOLTAS,
      contadores: [],
      funcoes: Object.create(null),
      global: null
    };
    if (typeof opcoes.limiteVoltas === "number" && opcoes.limiteVoltas > 0) estado.limiteVoltas = opcoes.limiteVoltas;

    var resultado = {
      ok: true, saida: "", erro: "", linhasExecutadas: 0,
      linha: null, entradasUsadas: 0, versao: MOTOR_VERSAO
    };

    try {
      var programa = analisar(codigo);
      estado.global = criarEscopo(null);
      executarComandos(programa.comandos, estado.global, estado);
    } catch (e) {
      resultado.ok = false;
      if (e instanceof ErroLogica) {
        resultado.erro = e.message;
        resultado.linha = e.linha;
      } else if (e && e.name === "RangeError") {
        resultado.erro = "Erro na linha " + (estado.linhaAtual || 1) + ": o programa ficou fundo demais (contas ou chamadas em excesso)";
        resultado.linha = estado.linhaAtual || 1;
      } else {
        resultado.erro = "Erro na linha " + (estado.linhaAtual || 1) + ": problema interno do motor (" + (e && e.message ? e.message : String(e)) + ")";
        resultado.linha = estado.linhaAtual || 1;
      }
    }

    resultado.saida = estado.saida;
    resultado.linhasExecutadas = estado.linhasExecutadas;
    resultado.entradasUsadas = estado.entradaPos;
    return resultado;
  }

  var MOTOR = {
    executar: executar,
    versao: MOTOR_VERSAO,
    formatarNumero: formatarNumero,
    valorParaTexto: valorParaTexto,
    limites: { chamadas: LIMITE_CHAMADAS, voltas: LIMITE_VOLTAS, saida: LIMITE_SAIDA }
  };
  /* == MOTOR-FIM == */

  /* ==========================================================================
     8. Metas do data-goal
     ========================================================================== */

  function normalizarEspacos(s) {
    return String(s === undefined || s === null ? "" : s).replace(/\s+/g, " ").trim();
  }

  function primeiraLinha(s) {
    var t = String(s || "").split("\n").filter(function (l) { return l.trim(); })[0] || "";
    return t.trim();
  }

  /* Uma meta por espaço, mas o valor pode ter espaço ("out:Olá, Ana"). O corte é feito
     nas palavras-chave conhecidas, na ordem em que aparecem. */
  function dividirTextoDeMetas(meta) {
    var partes = String(meta === undefined || meta === null ? "" : meta).split(";;");
    var lista = [];
    partes.forEach(function (parte) {
      var re = /(^|\s)(?:(out|outre|cmd|erro)\s*:|(semerro)(?=\s|$))/g;
      var cortes = [], m;
      while ((m = re.exec(parte))) cortes.push(m.index + m[1].length);
      if (!cortes.length) { if (parte.trim()) lista.push(parte.trim()); return; }
      if (cortes[0] > 0 && parte.slice(0, cortes[0]).trim()) lista.push(parte.slice(0, cortes[0]).trim());
      for (var i = 0; i < cortes.length; i++) {
        var fim = i + 1 < cortes.length ? cortes[i + 1] : parte.length;
        lista.push(parte.slice(cortes[i], fim).trim());
      }
    });
    return lista.filter(function (t) { return !!t; });
  }

  function separarMetas(texto) {
    return dividirTextoDeMetas(texto).map(function (g) {
      var i = g.indexOf(":");
      if (i < 0) return { tipo: g.trim(), valor: "" };
      return { tipo: g.slice(0, i).trim(), valor: g.slice(i + 1).trim() };
    });
  }

  function verificarMetas(meta, resultado, codigo) {
    var lista = separarMetas(meta);
    if (!lista.length) return { ok: true, motivo: "", metas: lista };

    var saida = resultado ? resultado.saida : "";
    var erro = resultado ? resultado.erro : "";
    var okRun = resultado ? resultado.ok : true;

    for (var i = 0; i < lista.length; i++) {
      var m = lista[i], valor = m.valor, re;
      if (m.tipo === "semerro") {
        if (!okRun || erro) return { ok: false, motivo: "o programa parou com erro: " + primeiraLinha(erro), metas: lista };
        continue;
      }
      if (m.tipo === "out") {
        if (normalizarEspacos(saida).indexOf(normalizarEspacos(valor)) === -1) {
          return { ok: false, motivo: "a saída não tem " + JSON.stringify(valor), metas: lista };
        }
        continue;
      }
      if (m.tipo === "outre" || m.tipo === "cmd" || m.tipo === "erro") {
        try {
          re = new RegExp(valor, "s");
        } catch (e) {
          return { ok: false, motivo: "a regex da meta não compila: " + valor, metas: lista };
        }
        if (m.tipo === "outre" && !re.test(saida)) {
          return { ok: false, motivo: "a saída não casa com /" + valor + "/", metas: lista };
        }
        if (m.tipo === "cmd" && !re.test(codigo)) {
          return { ok: false, motivo: "o código não casa com /" + valor + "/", metas: lista };
        }
        if (m.tipo === "erro" && (okRun || !re.test(erro))) {
          return { ok: false, motivo: okRun ? "o programa rodou sem erro" : "o erro não casa com /" + valor + "/", metas: lista };
        }
        continue;
      }
      return { ok: false, motivo: "meta desconhecida: " + m.tipo, metas: lista };
    }
    return { ok: true, motivo: "", metas: lista };
  }

  /* ==========================================================================
     9. As caixas .trylogica (só no navegador)
     ========================================================================== */

  function lerCodigo(editor) {
    var texto = typeof editor.innerText === "string" ? editor.innerText : editor.textContent;
    return String(texto === undefined || texto === null ? "" : texto)
      .replace(/\u00a0/g, " ")
      .replace(/\r\n?/g, "\n")
      .replace(/^\n+|\n+$/g, "");
  }

  /* data-entrada="7&#10;9" (o HTML já entrega a quebra) ou data-entrada="7\n9" (o texto \n) */
  function linhasDeEntrada(texto) {
    if (texto === null || texto === undefined) return [];
    var t = String(texto).replace(/\\n/g, "\n").replace(/\r\n?/g, "\n");
    if (!t.length) return [];
    var linhas = t.split("\n");
    if (linhas.length && linhas[linhas.length - 1] === "") linhas.pop();
    return linhas;
  }

  function usaLeia(codigo) {
    return /\bleia\s*\(/i.test(String(codigo || ""));
  }

  function montarCaixa(caixa) {
    var editor = caixa.querySelector("pre.script");
    if (!editor) return false;

    var solucao = caixa.querySelector("pre.solucao");
    var tarefa = caixa.querySelector(".try-task");
    var metas = caixa.getAttribute("data-goal") || "";
    var entrada = linhasDeEntrada(caixa.getAttribute("data-entrada"));
    var arquivo = editor.getAttribute("data-file") || "programa.alg";
    var codigoInicial = lerCodigo(editor);

    editor.setAttribute("contenteditable", "true");
    editor.setAttribute("spellcheck", "false");
    editor.setAttribute("autocapitalize", "off");
    editor.setAttribute("autocomplete", "off");
    editor.setAttribute("role", "textbox");
    editor.setAttribute("aria-multiline", "true");
    editor.setAttribute("aria-label", "programa em " + arquivo);

    /* nome do arquivo, como na linha de comando */
    var nomeArquivo = document.createElement("p");
    nomeArquivo.className = "try-nome";
    nomeArquivo.textContent = arquivo;
    caixa.insertBefore(nomeArquivo, editor);

    /* barra de botões */
    var barra = document.createElement("div");
    barra.className = "try-bar";

    function botao(rotulo, classe) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = classe;
      b.textContent = rotulo;
      barra.appendChild(b);
      return b;
    }

    var btnRodar = botao("▶ Rodar", "try-run");
    var btnReset = botao("↺ Reiniciar", "try-reset secondary");
    var btnCheck = metas ? botao("✔ Verificar missão", "try-check secondary") : null;
    var btnSolucao = solucao ? botao("Ver solução", "try-show secondary") : null;

    var status = document.createElement("span");
    status.className = "try-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    barra.appendChild(status);

    caixa.insertBefore(barra, editor);

    /* painel da entrada (as linhas que o leia vai ler) */
    var painelEntrada = document.createElement("div");
    painelEntrada.className = "try-entrada";
    var rotulo = document.createElement("span");
    rotulo.className = "try-entrada-rotulo";
    var listaEntrada = document.createElement("ol");
    listaEntrada.className = "try-entrada-linhas";
    painelEntrada.appendChild(rotulo);
    painelEntrada.appendChild(listaEntrada);
    caixa.insertBefore(painelEntrada, editor.nextSibling);

    /* saída */
    var saida = document.createElement("div");
    saida.className = "try-out";
    saida.setAttribute("aria-live", "polite");
    caixa.insertBefore(saida, painelEntrada.nextSibling);

    function pintarEntrada(usadas) {
      var temLinha = entrada.length > 0;
      var precisa = temLinha || usaLeia(lerCodigo(editor));
      painelEntrada.hidden = !precisa;
      if (!precisa) return;

      rotulo.textContent = temLinha
        ? "entrada — o leia lê uma linha por vez"
        : "entrada — este programa usa leia, mas a caixa não tem linhas (cada leia devolve nulo)";

      listaEntrada.textContent = "";
      entrada.forEach(function (linha, i) {
        var li = document.createElement("li");
        li.textContent = linha === "" ? "(linha vazia)" : linha;
        if (linha === "") li.className = "vazia";
        if (i < usadas) li.className = (li.className ? li.className + " " : "") + "usada";
        listaEntrada.appendChild(li);
      });
      if (!temLinha) {
        var vazio = document.createElement("li");
        vazio.className = "vazia";
        vazio.textContent = "(nenhuma linha)";
        listaEntrada.appendChild(vazio);
      }
    }

    function pintar(resultado) {
      saida.textContent = "";
      if (resultado.saida) {
        var texto = document.createElement("span");
        texto.className = "m-out";
        texto.textContent = resultado.saida;
        saida.appendChild(texto);
      }
      if (!resultado.ok) {
        var erro = document.createElement("span");
        erro.className = "m-err";
        erro.textContent = (resultado.saida ? "\n" : "") + resultado.erro;
        saida.appendChild(erro);
      }
      if (!resultado.saida && resultado.ok) {
        var vazio = document.createElement("span");
        vazio.className = "m-vazio";
        vazio.textContent = "(o programa não escreveu nada)";
        saida.appendChild(vazio);
      }
      saida.scrollTop = 0;
      pintarEntrada(resultado.entradasUsadas || 0);
    }

    function limparStatus() {
      status.textContent = "";
      if (tarefa) tarefa.classList.remove("ok");
      if (btnCheck) {
        btnCheck.textContent = "✔ Verificar missão";
        btnCheck.className = "try-check secondary";
        btnCheck.title = "";
      }
    }

    function rodar() {
      var r = executar(lerCodigo(editor), { entrada: entrada });
      pintar(r);
      return r;
    }

    btnRodar.addEventListener("click", function () { limparStatus(); rodar(); });

    btnReset.addEventListener("click", function () {
      editor.textContent = codigoInicial;
      limparStatus();
      rodar();
      editor.focus();
    });

    if (btnCheck) {
      btnCheck.addEventListener("click", function () {
        var codigo = lerCodigo(editor);
        var r = executar(codigo, { entrada: entrada });
        pintar(r);
        var v = verificarMetas(metas, r, codigo);
        if (v.ok) {
          if (tarefa) tarefa.classList.add("ok");
          btnCheck.className = "try-check secondary ok";
          btnCheck.textContent = "✅ Missão cumprida!";
          btnCheck.title = "";
          status.textContent = "✅ Missão cumprida!";
          status.style.color = "var(--ok)";
        } else {
          if (tarefa) tarefa.classList.remove("ok");
          btnCheck.className = "try-check secondary falhou";
          btnCheck.textContent = "❌ Ainda não";
          btnCheck.title = v.motivo;
          status.textContent = "❌ Ainda não: " + v.motivo;
          status.style.color = "var(--bad)";
        }
      });
    }

    if (btnSolucao) {
      btnSolucao.addEventListener("click", function () {
        var visivel = solucao.style.display === "block";
        solucao.style.display = visivel ? "none" : "block";
        btnSolucao.textContent = visivel ? "Ver solução" : "Esconder solução";
      });
    }

    editor.addEventListener("keydown", function (ev) {
      if ((ev.ctrlKey || ev.metaKey) && (ev.key === "Enter" || ev.keyCode === 13)) {
        ev.preventDefault();
        limparStatus();
        rodar();
        return;
      }
      if (ev.key === "Tab") {                       // Tab não sai da caixa
        ev.preventDefault();
        try {
          document.execCommand("insertText", false, "  ");
        } catch (e) {
          editor.textContent += "  ";
        }
      }
    });

    editor.addEventListener("paste", function (ev) {
      if (!ev.clipboardData || !document.execCommand) return;
      var texto = ev.clipboardData.getData("text/plain");
      if (texto === undefined || texto === null) return;
      ev.preventDefault();
      try {
        document.execCommand("insertText", false, texto.replace(/\r\n?/g, "\n"));
      } catch (e) { /* deixa o navegador colar */ }
    });

    editor.addEventListener("input", function () { limparStatus(); });

    /* primeira execução: o leitor já vê o que o programa inicial faz */
    pintarEntrada(0);
    rodar();
    return true;
  }

  function montarCaixas() {
    if (typeof document === "undefined" || !document.querySelectorAll) return 0;
    var caixas = document.querySelectorAll(".trylogica");
    var total = 0;
    for (var i = 0; i < caixas.length; i++) {
      var caixa = caixas[i];
      if (caixa.getAttribute("data-logicasim") === "pronto") continue;
      caixa.setAttribute("data-logicasim", "pronto");
      if (montarCaixa(caixa)) total++;
    }
    return total;
  }

  /* ==========================================================================
     10. API pública
     ========================================================================== */

  var api = {
    executar: executar,
    versao: MOTOR_VERSAO,
    separarMetas: separarMetas,
    verificarMetas: verificarMetas,
    lerCodigo: lerCodigo,
    montar: montarCaixas
  };

  if (typeof module !== "undefined" && module && module.exports) module.exports = api;
  if (raiz) raiz.__logicasim = api;

  if (typeof document !== "undefined" && document.querySelectorAll) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", montarCaixas);
    else montarCaixas();
  }
})(typeof globalThis !== "undefined" ? globalThis : (typeof self !== "undefined" ? self : this));
