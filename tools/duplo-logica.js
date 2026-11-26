/* duplo-de-teste: interpretador de emergência da gramática de GRAMATICA.md
 *
 * ISTO NÃO É O MOTOR DO SITE. O motor de verdade é tools/logica.js (Node) e assets/logicasim.js
 * (navegador), escritos por outro agente. Este arquivo existe só para que os verificadores
 * (tools/testar-missoes.js e tools/testar-navegador.js) possam rodar ANTES de o motor existir:
 * os testadores preferem tools/logica.js e assets/logicasim.js sempre que eles existem, e só caem
 * aqui quando nenhum dos dois apareceu. Quando este arquivo é usado, o testador avisa
 * "DUPLO DE TESTE — integração PENDENTE".
 *
 * A API é a do contrato: executar(codigo, { entrada }) -> { ok, saida, erro }.
 * No navegador ele também monta as caixas .trylogica (botões Rodar/Verificar), para que o
 * testar-navegador.js tenha o que clicar. Que fique claro: isso é um andaime de teste.
 */
(function (raiz) {
  "use strict";

  const LIMITE_CHAMADAS = 1000;
  const LIMITE_VOLTAS = 200000;

  /* ------------------------------------------------------------------ erros */
  function erroAlg(msg, linha) {
    const e = new Error(msg);
    e.linha = linha;
    e.alg = true;
    return e;
  }
  const sintaxe = (n, msg) => erroAlg("Erro de sintaxe na linha " + n + ": " + msg, n);
  const erroLinha = (n, msg) => erroAlg("Erro na linha " + n + ": " + msg, n);
  const erroEntrada = (n, msg) => erroAlg("Erro de entrada na linha " + n + ": " + msg, n);

  /* ------------------------------------------------------------- formatação */
  function numero(x) {
    if (!isFinite(x)) return x > 0 ? "Infinito" : "-Infinito";
    if (Number.isInteger(x)) return String(x);
    let s = String(x);
    if (/e/i.test(s)) s = x.toFixed(10).replace(/0+$/, "").replace(/\.$/, "");
    return s;
  }
  function formata(v) {
    if (v === null || v === undefined) return "nulo";
    if (typeof v === "boolean") return v ? "verdadeiro" : "falso";
    if (typeof v === "number") return numero(v);
    if (Array.isArray(v)) return "[" + v.map(formataItem).join(", ") + "]";
    return String(v);
  }
  function formataItem(v) {
    if (typeof v === "string") return '"' + v + '"';
    return formata(v);
  }
  function verdade(v) {
    if (v === null || v === undefined) return false;
    if (typeof v === "boolean") return v;
    if (typeof v === "number") return v !== 0;
    if (typeof v === "string") return v !== "";
    return true;
  }

  /* --------------------------------------------------------------- lexador */
  const PALAVRAS = new Set(["se", "entao", "senao", "fimse", "enquanto", "faca", "fimenquanto",
    "para", "de", "ate", "passo", "fimpara", "funcao", "retorne", "fimfuncao",
    "e", "ou", "nao", "verdadeiro", "falso", "nulo"]);

  function semComentario(linha) {
    let dentro = false;
    for (let i = 0; i < linha.length; i++) {
      const c = linha[i];
      if (c === "\\" && dentro) { i++; continue; }
      if (c === '"') { dentro = !dentro; continue; }
      if (!dentro && c === "/" && linha[i + 1] === "/") return linha.slice(0, i);
    }
    return linha;
  }

  function lexar(linha, n) {
    const t = [];
    let i = 0;
    while (i < linha.length) {
      const c = linha[i];
      if (c === " " || c === "\t" || c === "\r") { i++; continue; }
      if (c === '"') {
        let s = "";
        i++;
        let fechou = false;
        while (i < linha.length) {
          if (linha[i] === "\\") {
            const d = linha[i + 1];
            if (d === "n") s += "\n";
            else if (d === '"') s += '"';
            else if (d === "\\") s += "\\";
            else s += d === undefined ? "" : d;
            i += 2;
            continue;
          }
          if (linha[i] === '"') { fechou = true; i++; break; }
          s += linha[i];
          i++;
        }
        if (!fechou) throw sintaxe(n, "aspas sem fechar");
        t.push({ t: "txt", v: s });
        continue;
      }
      const num = /^\d+(?:\.\d+)?/.exec(linha.slice(i));
      if (num) { t.push({ t: "num", v: parseFloat(num[0]) }); i += num[0].length; continue; }
      const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(linha.slice(i));
      if (id) {
        const palavra = id[0].toLowerCase();
        if (PALAVRAS.has(palavra)) t.push({ t: "kw", v: palavra });
        else t.push({ t: "id", v: id[0] });
        i += id[0].length;
        continue;
      }
      const dois = linha.slice(i, i + 2);
      if (dois === "==" || dois === "!=" || dois === "<=" || dois === ">=") {
        t.push({ t: "op", v: dois });
        i += 2;
        continue;
      }
      if ("+-*/%<>()[],=".includes(c)) { t.push({ t: "op", v: c }); i++; continue; }
      throw sintaxe(n, 'caractere inesperado "' + c + '"');
    }
    return t;
  }

  /* --------------------------------------------------------------- analisador */
  function Analisador(tokens, n) {
    this.t = tokens;
    this.i = 0;
    this.n = n;
  }
  Analisador.prototype.ver = function (v) {
    const t = this.t[this.i];
    return !!t && t.v === v && (t.t === "op" || t.t === "kw");
  };
  Analisador.prototype.come = function (v) {
    if (this.ver(v)) { this.i++; return true; }
    return false;
  };
  Analisador.prototype.espera = function (v) {
    if (!this.come(v)) throw sintaxe(this.n, 'esperava "' + v + '"');
  };
  Analisador.prototype.terminou = function () { return this.i >= this.t.length; };

  Analisador.prototype.expr = function () { return this.ouExpr(); };
  Analisador.prototype.ouExpr = function () {
    let a = this.eExpr();
    while (this.come("ou")) a = { k: "ou", a, b: this.eExpr() };
    return a;
  };
  Analisador.prototype.eExpr = function () {
    let a = this.naoExpr();
    while (this.come("e")) a = { k: "e", a, b: this.naoExpr() };
    return a;
  };
  Analisador.prototype.naoExpr = function () {
    if (this.come("nao")) return { k: "nao", a: this.naoExpr() };
    return this.compExpr();
  };
  Analisador.prototype.compExpr = function () {
    const a = this.soma();
    for (const op of ["==", "!=", "<=", ">=", "<", ">"]) {
      if (this.ver(op)) { this.i++; return { k: "bin", op, a, b: this.soma() }; }
    }
    return a;
  };
  Analisador.prototype.soma = function () {
    let a = this.mult();
    for (;;) {
      if (this.ver("+")) { this.i++; a = { k: "bin", op: "+", a, b: this.mult() }; }
      else if (this.ver("-")) { this.i++; a = { k: "bin", op: "-", a, b: this.mult() }; }
      else return a;
    }
  };
  Analisador.prototype.mult = function () {
    let a = this.unario();
    for (;;) {
      const op = ["*", "/", "%"].find((o) => this.ver(o));
      if (!op) return a;
      this.i++;
      a = { k: "bin", op, a, b: this.unario() };
    }
  };
  Analisador.prototype.unario = function () {
    if (this.come("-")) return { k: "neg", a: this.unario() };
    if (this.come("+")) return this.unario();
    return this.posfixo();
  };
  Analisador.prototype.posfixo = function () {
    let a = this.primario();
    for (;;) {
      if (this.come("[")) {
        const idx = this.expr();
        this.espera("]");
        a = { k: "idx", obj: a, i: idx };
        continue;
      }
      if (this.come("(")) {
        if (a.k !== "id") throw sintaxe(this.n, "só um nome de função pode ser chamado");
        const args = [];
        if (!this.ver(")")) {
          args.push(this.expr());
          while (this.come(",")) args.push(this.expr());
        }
        this.espera(")");
        a = { k: "call", nome: a.nome, args };
        continue;
      }
      return a;
    }
  };
  Analisador.prototype.primario = function () {
    const t = this.t[this.i];
    if (!t) throw sintaxe(this.n, "a expressão terminou no meio");
    if (t.t === "num") { this.i++; return { k: "lit", v: t.v }; }
    if (t.t === "txt") { this.i++; return { k: "lit", v: t.v }; }
    if (t.t === "kw") {
      if (t.v === "verdadeiro") { this.i++; return { k: "lit", v: true }; }
      if (t.v === "falso") { this.i++; return { k: "lit", v: false }; }
      if (t.v === "nulo") { this.i++; return { k: "lit", v: null }; }
      throw sintaxe(this.n, '"' + t.v + '" não começa uma expressão');
    }
    if (t.t === "id") { this.i++; return { k: "id", nome: t.v }; }
    if (t.v === "(") {
      this.i++;
      const e = this.expr();
      this.espera(")");
      return e;
    }
    if (t.v === "[") {
      this.i++;
      const itens = [];
      if (!this.ver("]")) {
        itens.push(this.expr());
        while (this.come(",")) itens.push(this.expr());
      }
      this.espera("]");
      return { k: "lista", itens };
    }
    throw sintaxe(this.n, 'não entendi "' + t.v + '"');
  };

  /* ------------------------------------------------------------- estrutura */
  function listaDe(linhas) {
    let i = 0;

    function palavrasReservadas(paradas) {
      const out = [];
      while (i < linhas.length) {
        const L = linhas[i];
        const kw = L.tokens[0] && L.tokens[0].t === "kw" ? L.tokens[0].v : null;
        if (kw && paradas.indexOf(kw) >= 0) return out;
        out.push(umComando());
      }
      return out;
    }

    function condicao(L, palavraFinal) {
      const a = new Analisador(L.tokens, L.n);
      a.i = 1;
      const e = a.expr();
      a.espera(palavraFinal);
      if (!a.terminou()) throw sintaxe(L.n, 'sobrou coisa depois de "' + palavraFinal + '"');
      return e;
    }

    function umComando() {
      const L = linhas[i];
      const n = L.n;
      const kw = L.tokens[0] && L.tokens[0].t === "kw" ? L.tokens[0].v : null;

      if (kw === "fimse" || kw === "fimenquanto" || kw === "fimpara" || kw === "fimfuncao" ||
        kw === "senao" || kw === "entao" || kw === "faca" || kw === "ate" || kw === "de" ||
        kw === "passo" || kw === "retorne") {
        if (kw !== "retorne") throw sintaxe(n, '"' + kw + '" sem o bloco que o abre');
      }

      if (kw === "retorne") {
        i++;
        const a = new Analisador(L.tokens, n);
        a.i = 1;
        if (a.terminou()) throw sintaxe(n, '"retorne" sem valor');
        const e = a.expr();
        if (!a.terminou()) throw sintaxe(n, 'sobrou coisa depois do "retorne"');
        return { k: "retorne", e, linha: n };
      }

      if (kw === "se") {
        i++;
        // "se … senao se … senao … fimse": a cadeia inteira é um único bloco, com um só fimse.
        const ramos = [{ cond: condicao(L, "entao"), corpo: palavrasReservadas(["senao", "fimse"]) }];
        let senao = [];
        for (;;) {
          if (!(i < linhas.length && linhas[i].tokens[0] && linhas[i].tokens[0].v === "senao")) break;
          const S = linhas[i];
          if (S.tokens[1] && S.tokens[1].v === "se") {
            const a = new Analisador(S.tokens, S.n);
            a.i = 2;
            const cond = a.expr();
            a.espera("entao");
            if (!a.terminou()) throw sintaxe(S.n, 'sobrou coisa depois do "entao"');
            i++;
            ramos.push({ cond, corpo: palavrasReservadas(["senao", "fimse"]) });
            continue;
          }
          i++;
          if (S.tokens.length > 1) throw sintaxe(S.n, 'sobrou coisa depois de "senao"');
          senao = palavrasReservadas(["fimse"]);
          break;
        }
        if (!(i < linhas.length && linhas[i].tokens[0] && linhas[i].tokens[0].v === "fimse"))
          throw sintaxe(n, 'falta "fimse" para este "se"');
        i++;
        return { k: "se", ramos, senao, linha: n };
      }

      if (kw === "enquanto") {
        i++;
        const cond = condicao(L, "faca");
        const corpo = palavrasReservadas(["fimenquanto"]);
        if (!(i < linhas.length && linhas[i].tokens[0] && linhas[i].tokens[0].v === "fimenquanto"))
          throw sintaxe(n, 'falta "fimenquanto" para este "enquanto"');
        i++;
        return { k: "enquanto", cond, corpo, linha: n };
      }

      if (kw === "para") {
        i++;
        const a = new Analisador(L.tokens, n);
        a.i = 1;
        const alvo = L.tokens[a.i];
        if (!alvo || alvo.t !== "id") throw sintaxe(n, 'o "para" precisa do nome do contador');
        a.i++;
        a.espera("de");
        const de = a.expr();
        a.espera("ate");
        const ate = a.expr();
        let passo = null;
        if (a.come("passo")) passo = a.expr();
        a.espera("faca");
        if (!a.terminou()) throw sintaxe(n, 'sobrou coisa depois do "faca"');
        const corpo = palavrasReservadas(["fimpara"]);
        if (!(i < linhas.length && linhas[i].tokens[0] && linhas[i].tokens[0].v === "fimpara"))
          throw sintaxe(n, 'falta "fimpara" para este "para"');
        i++;
        return { k: "para", nome: alvo.v, de, ate, passo, corpo, linha: n };
      }

      if (kw === "funcao") {
        i++;
        const a = new Analisador(L.tokens, n);
        a.i = 1;
        const nomeT = L.tokens[a.i];
        if (!nomeT || nomeT.t !== "id") throw sintaxe(n, 'a "funcao" precisa de um nome');
        a.i++;
        a.espera("(");
        const params = [];
        if (!a.ver(")")) {
          for (;;) {
            const p = L.tokens[a.i];
            if (!p || p.t !== "id") throw sintaxe(n, "nome de parâmetro inválido");
            params.push(p.v);
            a.i++;
            if (!a.come(",")) break;
          }
        }
        a.espera(")");
        if (!a.terminou()) throw sintaxe(n, 'sobrou coisa depois dos parâmetros da "funcao"');
        const corpo = palavrasReservadas(["fimfuncao"]);
        if (!(i < linhas.length && linhas[i].tokens[0] && linhas[i].tokens[0].v === "fimfuncao"))
          throw sintaxe(n, 'falta "fimfuncao" para esta "funcao"');
        i++;
        return { k: "funcao", nome: nomeT.v, params, corpo, linha: n };
      }

      i++;
      return comandoSimples(L, n);
    }

    function comandoSimples(L, n) {
      const a = new Analisador(L.tokens, n);
      const p0 = L.tokens[0];

      if (p0.t === "id" && p0.v.toLowerCase() === "leia" && L.tokens[1] && L.tokens[1].v === "(") {
        a.i = 2;
        const alvo = L.tokens[a.i];
        if (!alvo || alvo.t !== "id") throw sintaxe(n, "leia() precisa do nome de uma variável");
        a.i++;
        a.espera(")");
        if (!a.terminou()) throw sintaxe(n, "sobrou coisa depois do leia()");
        return { k: "leia", nome: alvo.v, linha: n };
      }

      if (p0.t === "id" && L.tokens[1] && L.tokens[1].t === "op" && L.tokens[1].v === "=") {
        a.i = 2;
        const e = a.expr();
        if (!a.terminou()) throw sintaxe(n, 'sobrou coisa depois do "="');
        return { k: "atrib", nome: p0.v, e, linha: n };
      }

      const e = a.expr();
      if (!a.terminou()) throw sintaxe(n, 'não entendi "' + L.tokens.slice(a.i).map((x) => String(x.v)).join(" ") + '"');
      return { k: "expr", e, linha: n };
    }

    const prog = palavrasReservadas([]);
    if (i < linhas.length) throw sintaxe(linhas[i].n, "estrutura fora de lugar");
    return prog;
  }

  /* --------------------------------------------------------------- ambiente */
  function Ambiente(pai) {
    this.v = new Map();
    this.pai = pai || null;
  }
  Ambiente.prototype.tem = function (n) {
    return this.v.has(n) || (this.pai ? this.pai.tem(n) : false);
  };
  Ambiente.prototype.ler = function (n, linha) {
    if (this.v.has(n)) return this.v.get(n);
    if (this.pai) return this.pai.ler(n, linha);
    throw erroLinha(linha, 'a variável "' + n + '" não existe');
  };
  Ambiente.prototype.definir = function (n, v) { this.v.set(n, v); };
  Ambiente.prototype.atribuir = function (n, v) {
    let a = this;
    while (a) {
      if (a.v.has(n)) { a.v.set(n, v); return; }
      a = a.pai;
    }
    this.v.set(n, v);
  };

  function SinalRetorno(valor) { this.valor = valor; }

  /* ---------------------------------------------------------------- executor */
  function Executor(entrada) {
    let linhas = String(entrada == null ? "" : entrada).replace(/\r\n?/g, "\n").split("\n");
    if (linhas.length === 1 && linhas[0] === "") linhas = [];
    else if (linhas.length && linhas[linhas.length - 1] === "") linhas.pop();
    this.entrada = linhas;
    this.pos = 0;
    this.saida = "";
    this.chamadas = 0;
    this.global = new Ambiente(null);
    this.funcoes = new Map();
    this.protegidos = [];
  }

  Executor.prototype.escreve = function (texto) { this.saida += texto; };

  Executor.prototype.bloco = function (lista, env) {
    for (const c of lista) this.comando(c, env);
  };

  Executor.prototype.comando = function (c, env) {
    switch (c.k) {
      case "atrib": {
        if (this.protegidos.indexOf(c.nome) >= 0)
          throw erroLinha(c.linha, 'o contador do "para" não pode ser alterado');
        env.atribuir(c.nome, this.avaliar(c.e, env, c.linha));
        return;
      }
      case "expr": this.avaliar(c.e, env, c.linha); return;
      case "leia": {
        const atual = env.tem(c.nome) ? env.ler(c.nome, c.linha) : undefined;
        let valor;
        if (this.pos >= this.entrada.length) valor = null;
        else {
          const bruto = this.entrada[this.pos++];
          if (typeof atual === "number") {
            const x = Number(String(bruto).trim());
            if (String(bruto).trim() === "" || isNaN(x))
              throw erroEntrada(c.linha, '"' + bruto + '" não é um número');
            valor = x;
          } else valor = bruto;
        }
        env.atribuir(c.nome, valor);
        return;
      }
      case "se": {
        for (const r of c.ramos) {
          if (verdade(this.avaliar(r.cond, env, c.linha))) { this.bloco(r.corpo, env); return; }
        }
        this.bloco(c.senao, env);
        return;
      }
      case "enquanto": {
        let voltas = 0;
        while (verdade(this.avaliar(c.cond, env, c.linha))) {
          this.bloco(c.corpo, env);
          if (++voltas > LIMITE_VOLTAS)
            throw erroLinha(c.linha, "laço muito longo (mais de " + LIMITE_VOLTAS + " voltas)");
        }
        return;
      }
      case "para": {
        const ini = this.avaliar(c.de, env, c.linha);
        const fim = this.avaliar(c.ate, env, c.linha);
        const passo = c.passo ? this.avaliar(c.passo, env, c.linha) : 1;
        if (typeof ini !== "number" || typeof fim !== "number" || typeof passo !== "number")
          throw erroLinha(c.linha, 'o "para" precisa de números no de/até/passo');
        if (passo === 0) throw erroLinha(c.linha, 'o passo do "para" não pode ser 0');
        let voltas = 0;
        for (let v = ini; passo > 0 ? v <= fim : v >= fim; v += passo) {
          env.atribuir(c.nome, v);
          this.protegidos.push(c.nome);
          try { this.bloco(c.corpo, env); } finally { this.protegidos.pop(); }
          if (++voltas > LIMITE_VOLTAS)
            throw erroLinha(c.linha, "laço muito longo (mais de " + LIMITE_VOLTAS + " voltas)");
        }
        return;
      }
      case "funcao":
        this.funcoes.set(c.nome, { params: c.params, corpo: c.corpo, linha: c.linha });
        return;
      case "retorne":
        throw new SinalRetorno(this.avaliar(c.e, env, c.linha));
      default:
        throw erroLinha(c.linha, "comando desconhecido");
    }
  };

  Executor.prototype.avaliar = function (e, env, linha) {
    switch (e.k) {
      case "lit": return e.v;
      case "id": return env.ler(e.nome, linha);
      case "lista": return e.itens.map((x) => this.avaliar(x, env, linha));
      case "idx": {
        const alvo = this.avaliar(e.obj, env, linha);
        const i = this.avaliar(e.i, env, linha);
        const tam = Array.isArray(alvo) ? alvo.length : typeof alvo === "string" ? alvo.length : 0;
        if (!Array.isArray(alvo) && typeof alvo !== "string")
          throw erroLinha(linha, "só lista ou texto aceita índice");
        if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= tam)
          throw erroLinha(linha, "índice " + formata(i) + " fora da lista (tamanho " + tam + ")");
        return alvo[i];
      }
      case "neg": {
        const v = this.avaliar(e.a, env, linha);
        if (typeof v !== "number") throw erroLinha(linha, "o sinal de menos precisa de um número");
        return -v;
      }
      case "nao": return !verdade(this.avaliar(e.a, env, linha));
      case "e": return verdade(this.avaliar(e.a, env, linha)) && verdade(this.avaliar(e.b, env, linha));
      case "ou": return verdade(this.avaliar(e.a, env, linha)) || verdade(this.avaliar(e.b, env, linha));
      case "bin": return this.binario(e, env, linha);
      case "call": return this.chamar(e, env, linha);
      default: throw erroLinha(linha, "expressão desconhecida");
    }
  };

  Executor.prototype.binario = function (e, env, linha) {
    const a = this.avaliar(e.a, env, linha);
    const b = this.avaliar(e.b, env, linha);
    const num = (v) => {
      if (typeof v === "boolean") throw erroLinha(linha, 'esperava um número, veio "verdadeiro/falso"');
      if (typeof v !== "number") throw erroLinha(linha, 'esperava um número, veio texto "' + String(v) + '"');
      return v;
    };
    switch (e.op) {
      case "+":
        if (typeof a === "string" || typeof b === "string") return formata(a) + formata(b);
        if (Array.isArray(a) || Array.isArray(b)) return formata(a) + formata(b);
        return num(a) + num(b);
      case "-": return num(a) - num(b);
      case "*": return num(a) * num(b);
      case "/":
        if (num(b) === 0) throw erroLinha(linha, "divisão por zero");
        return num(a) / num(b);
      case "%":
        if (num(b) === 0) throw erroLinha(linha, "divisão por zero");
        return num(a) % num(b);
      case "==": return igual(a, b);
      case "!=": return !igual(a, b);
      case "<": return compara(a, b) < 0;
      case ">": return compara(a, b) > 0;
      case "<=": return compara(a, b) <= 0;
      case ">=": return compara(a, b) >= 0;
      default: throw erroLinha(linha, 'operador "' + e.op + '" desconhecido');
    }
  };
  function igual(a, b) {
    if (typeof a === "number" && typeof b === "number") return a === b;
    if (typeof a === "string" && typeof b === "string") return a === b;
    if (typeof a === "boolean" && typeof b === "boolean") return a === b;
    if ((a === null || a === undefined) && (b === null || b === undefined)) return true;
    return false;
  }
  function compara(a, b) {
    if (typeof a === "number" && typeof b === "number") return a - b;
    if (typeof a === "string" && typeof b === "string") return a < b ? -1 : a > b ? 1 : 0;
    return 0;
  }

  Executor.prototype.chamar = function (e, env, linha) {
    const nome = e.nome;
    const args = e.args.map((x) => this.avaliar(x, env, linha));
    const baixo = nome.toLowerCase();

    switch (baixo) {
      case "escreva":
        this.escreve(args.map(formata).join(""));
        return null;
      case "escreval":
        this.escreve(args.map(formata).join("") + "\n");
        return null;
      case "tamanho":
        if (typeof args[0] === "string" || Array.isArray(args[0])) return args[0].length;
        throw erroLinha(linha, "tamanho() precisa de lista ou texto");
      case "acrescente":
        if (!Array.isArray(args[0])) throw erroLinha(linha, "acrescente() precisa de uma lista");
        args[0].push(args[1] === undefined ? null : args[1]);
        return args[0];
      case "remova": {
        if (!Array.isArray(args[0])) throw erroLinha(linha, "remova() precisa de uma lista");
        const i = args[1];
        if (typeof i !== "number" || i < 0 || i >= args[0].length)
          throw erroLinha(linha, "índice " + formata(i) + " fora da lista (tamanho " + args[0].length + ")");
        args[0].splice(i, 1);
        return args[0];
      }
      case "inteiro": return Math.trunc(Number(args[0]));
      case "real": return Number(args[0]);
      case "texto": return formata(args[0]);
      case "numero": {
        const x = Number(String(args[0]).trim());
        if (String(args[0]).trim() === "" || isNaN(x))
          throw erroLinha(linha, '"' + String(args[0]) + '" não é um número');
        return x;
      }
      case "abs": return Math.abs(Number(args[0]));
      case "max": return Math.max(Number(args[0]), Number(args[1]));
      case "min": return Math.min(Number(args[0]), Number(args[1]));
      case "arredonde": return Math.round(Number(args[0]));
      case "sorteie": {
        const lo = Number(args[0]);
        const hi = Number(args[1]);
        return lo + Math.floor(Math.random() * (hi - lo + 1));
      }
      default: break;
    }

    const f = this.funcoes.get(nome);
    if (!f) throw erroLinha(linha, 'a função "' + nome + '" não existe');
    if (++this.chamadas > LIMITE_CHAMADAS)
      throw erroLinha(linha, "chamadas demais (mais de 1.000)");
    const local = new Ambiente(this.global);
    f.params.forEach((p, i) => local.definir(p, args[i] === undefined ? null : args[i]));
    try {
      this.bloco(f.corpo, local);
    } catch (s) {
      if (s instanceof SinalRetorno) return s.valor;
      throw s;
    }
    return null;
  };

  /* ------------------------------------------------------------------ API */
  function preparar(codigo) {
    const cru = String(codigo == null ? "" : codigo).replace(/\r\n?/g, "\n").split("\n");
    const linhas = [];
    for (let i = 0; i < cru.length; i++) {
      const sem = semComentario(cru[i]);
      if (!sem.trim()) continue;
      linhas.push({ n: i + 1, tokens: lexar(sem, i + 1), bruta: cru[i] });
    }
    return linhas;
  }

  function executar(codigo, opcoes) {
    const entrada = opcoes && opcoes.entrada != null ? opcoes.entrada : "";
    const ex = new Executor(entrada);
    try {
      const prog = listaDe(preparar(codigo));
      ex.bloco(prog, ex.global);
      return { ok: true, saida: ex.saida, erro: "" };
    } catch (e) {
      if (e instanceof SinalRetorno) return { ok: false, saida: ex.saida, erro: "Erro: retorne fora de função" };
      const msg = e && e.alg ? e.message : "Erro interno do duplo de teste: " + (e && e.message ? e.message : e);
      return { ok: false, saida: ex.saida, erro: msg };
    }
  }

  /* ------------------------------------------------- motor na caixa (DOM) */
  function metasDe(meta) {
    const out = [];
    String(meta || "").split(";;").forEach((parte) => {
      const re = /(^|\s)(?:(out|outre|cmd|erro)\s*:|(semerro)(?=\s|$))/g;
      let m;
      const cortes = [];
      while ((m = re.exec(parte))) cortes.push(m.index + m[1].length);
      if (!cortes.length) { if (parte.trim()) out.push(parte.trim()); return; }
      for (let i = 0; i < cortes.length; i++)
        out.push(parte.slice(cortes[i], i + 1 < cortes.length ? cortes[i + 1] : parte.length).trim());
    });
    return out.filter(Boolean);
  }
  function entradaDe(v) {
    if (v == null) return "";
    return String(v).replace(/&#10;/g, "\n").replace(/\\n/g, "\n").replace(/\r\n?/g, "\n");
  }
  function confere(meta, r, codigo) {
    return metasDe(meta).map((g) => {
      const i = g.indexOf(":");
      const tipo = (i < 0 ? g : g.slice(0, i)).trim();
      const val = i < 0 ? "" : g.slice(i + 1).trim();
      let ok = false;
      try {
        if (tipo === "out") ok = String(r.saida).replace(/\s+/g, " ").indexOf(val.replace(/\s+/g, " ")) >= 0;
        else if (tipo === "outre") ok = new RegExp(val, "s").test(String(r.saida));
        else if (tipo === "cmd") ok = new RegExp(val, "s").test(String(codigo));
        else if (tipo === "semerro") ok = !!r.ok && !r.erro;
        else if (tipo === "erro") ok = !r.ok && new RegExp(val, "s").test(String(r.erro || ""));
      } catch (e) { ok = false; }
      return { meta: g, ok };
    });
  }

  function montarCaixa(cx, doc) {
    if (cx.querySelector(".try-run")) return;
    const pre = cx.querySelector("pre.script");
    if (!pre) return;
    pre.setAttribute("contenteditable", "true");
    pre.setAttribute("spellcheck", "false");

    const barra = doc.createElement("p");
    barra.className = "try-buttons";
    const rodar = doc.createElement("button");
    rodar.type = "button";
    rodar.className = "try-run";
    rodar.textContent = "Rodar";
    const verificar = doc.createElement("button");
    verificar.type = "button";
    verificar.className = "try-check";
    verificar.textContent = "Verificar missão";
    barra.appendChild(rodar);
    if ((cx.getAttribute("data-goal") || "").trim()) barra.appendChild(verificar);

    const saida = doc.createElement("pre");
    saida.className = "try-out";
    saida.hidden = true;

    cx.appendChild(barra);
    cx.appendChild(saida);

    const entrada = entradaDe(cx.getAttribute("data-entrada"));

    rodar.addEventListener("click", function () {
      const r = executar(pre.textContent, { entrada });
      saida.hidden = false;
      saida.textContent = r.saida + (r.erro ? (r.saida && !/\n$/.test(r.saida) ? "\n" : "") + r.erro : "");
      cx.classList.toggle("falhou", !r.ok);
    });

    verificar.addEventListener("click", function () {
      const r = executar(pre.textContent, { entrada });
      const alvos = confere(cx.getAttribute("data-goal"), r, pre.textContent);
      const erradas = alvos.filter((a) => !a.ok);
      saida.hidden = false;
      saida.textContent = r.saida + (r.erro ? (r.saida && !/\n$/.test(r.saida) ? "\n" : "") + r.erro : "");
      verificar.className = "try-check " + (erradas.length ? "falhou" : "ok");
      verificar.textContent = erradas.length ? "Falta: " + erradas.map((a) => a.meta).join(" · ") : "Missão cumprida!";
      cx.classList.toggle("ok", !erradas.length);
      cx.classList.toggle("falhou", !!erradas.length);
    });
  }

  function montar() {
    if (typeof document === "undefined") return;
    const caixas = document.querySelectorAll(".trylogica");
    for (let i = 0; i < caixas.length; i++) montarCaixa(caixas[i], document);
  }

  const api = { executar, montar, versao: "duplo-de-teste" };
  api.__duplo = true;

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (raiz) {
    raiz.__logica = api;
    raiz.__logicasim = api;
  }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", montar);
    else montar();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
