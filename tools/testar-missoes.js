#!/usr/bin/env node
/* testar-missoes.js — o conferidor de páginas do Guia Lógica de Programação. Node puro: só builtins.
 *
 *   node tools/testar-missoes.js pagina.html [outra.html …]
 *   node tools/testar-missoes.js --todas                 todas as .html da raiz + tools/pagina-teste.html
 *   -q / --quieto                                        mostra só FALHA e aviso (e o resumo)
 *   --sem-sim                                            não roda as metas (só contrato/estrutura/texto)
 *   --motor ARQUIVO                                      usa outro motor (contrato executar(codigo,{entrada}))
 *   --sem-duplo                                          não cai no duplo de teste quando o motor falta
 *   --tempo MS                                           limite por execução de programa (padrão 5000)
 *
 * O que REPROVA (FALHA) em cada página:
 *   1. cabeçalho    doctype, lang="pt-BR", <title> terminando em "| Guia Lógica", meta description
 *                   de 100 a 180 caracteres, assets/style.css, script do tema, favicon
 *   2. estrutura    .layout > nav.sidebar#sidebar + main.main > .content, DOIS .pager, <h1> com .hl,
 *                   p.intro com "Ana", .note "Você vai aprender", assets/site.js antes de </body>
 *   3. conteúdo     >=2 h2 de conteúdo (fora Exercícios/Resumo), >=1 dl.anatomy, >=2 pre.term,
 *                   >=3 div.cenario, >=1 table.ref DENTRO de .table-wrap, <h2>Resumo</h2>, >=3 .mc,
 *                   >=1 .exercise, >=2 caixas .trylogica. O contrato completo é da AULA; o
 *                   CONTRIBUINDO §2 dá composição própria a index.html (capa), ref-*.html
 *                   (referência) e projeto-*.html (projeto) — para elas só valem as exigências
 *                   daquele tipo, e o resumo diz qual tipo foi aplicado.
 *   4. caixas       uma pre.script e uma pre.solucao; data-goal conhecido, com valor e regex que
 *                   compila; meta fraca reprova (CONTRIBUINDO §4); data-entrada opcional, em linhas
 *   5. metas        o SCRIPT INICIAL falha a meta e a SOLUÇÃO cumpre, rodando de verdade no motor
 *                   (tools/logica.js, assets/logicasim.js ou, se nenhum existir, tools/duplo-logica.js
 *                   com aviso de DUPLO). A solução também não pode quebrar com a data-entrada.
 *   6. escape       < > & sem escape dentro de <pre>, fora pre.term (o prompt e as setas ficam crus)
 *   7. links        todo *.html de href tem de existir no disco E estar na NIVEIS de assets/site.js
 *   8. placeholders @@, PREENCHER, DESCREVER, ALT1, ERR1, lorem, TODO
 *   9. privacidade  nome do dono da máquina, pasta pessoal real, pasta do superusuário, os IPs da
 *                   VPS, hostname interno da nuvem, MAC e SSID/BSSID
 *  10. tamanho      aviso quando o texto visível tem menos de 2.200 palavras (CONTRIBUINDO §"Tamanho")
 *
 * Código de saída: 0 = tudo ok; 1 = alguma FALHA; 2 = uso errado / página inexistente.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const cp = require("child_process");

const RAIZ = path.join(__dirname, "..");
const PAGINA_INTERNA = "tools/pagina-teste.html";
const PALAVRAS_MIN = 2200;
const CAIXA = "trylogica";
const TEMPO_PADRAO = 5000;
const MARCA = "@@MOTOR@@";

/* ------------------------------------------------------------------ argumentos */
const iExec = process.argv.indexOf("--motor-exec");   // modo interno: roda um programa num filho
const args = process.argv.slice(2);
let quieto = false, todas = false, semSim = false, semDuplo = false;
let motorPedido = process.env.MOTOR || process.env.SIMULADOR || null;
let tempo = TEMPO_PADRAO;
const paginas = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--todas") todas = true;
  else if (a === "-q" || a === "--quieto") quieto = true;
  else if (a === "--sem-sim") semSim = true;
  else if (a === "--sem-duplo") semDuplo = true;
  else if (a === "--motor" || a === "--simulador" || a === "--motor-exec") { motorPedido = args[++i]; if (!motorPedido) uso(2); }
  else if (a === "--tempo") {
    tempo = parseInt(args[++i], 10);
    if (!tempo || tempo < 100) uso(2);
  } else if (a === "-h" || a === "--help") uso(0);
  else if (a.charAt(0) === "-") { console.error("opção desconhecida: " + a); uso(2); }
  else paginas.push(a);
}
function uso(cod) {
  console.error("uso: node tools/testar-missoes.js [--todas] [-q] [--sem-sim] [--motor ARQUIVO] [--sem-duplo] [--tempo MS] pagina.html [outra.html…]\n" +
    "     node tools/testar-missoes.js --todas\n" +
    "  -q           mostra só FALHA e aviso\n" +
    "  --sem-sim    não roda as metas (só contrato, estrutura, links, texto)\n" +
    "  --motor      usa outro motor (contrato: executar(codigo, {entrada}) -> {ok, saida, erro})\n" +
    "  --sem-duplo  não usa tools/duplo-logica.js quando o motor de verdade ainda não existe\n" +
    "  --tempo      milissegundos por programa (padrão 5000): laço infinito vira FALHA");
  process.exit(cod);
}
if (todas) {
  fs.readdirSync(RAIZ).filter((f) => /\.html$/i.test(f)).sort().forEach((f) => paginas.push(f));
  if (fs.existsSync(path.join(RAIZ, PAGINA_INTERNA))) paginas.push(PAGINA_INTERNA);
}
if (!paginas.length && iExec < 0) uso(2);

/* ---------------------------------------------------------------- utilidades */
const ENTIDADES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", copy: "©", reg: "®", trade: "™",
  hellip: "…", mdash: "—", ndash: "–", laquo: "«", raquo: "»", ldquo: "“", rdquo: "”", lsquo: "‘",
  rsquo: "’", bull: "•", middot: "·", deg: "°", times: "×", divide: "÷", euro: "€", pound: "£",
  cent: "¢", sect: "§", para: "¶", ordf: "ª", ordm: "º", larr: "←", rarr: "→", uarr: "↑", darr: "↓",
  harr: "↔", rArr: "⇒", check: "✓", aacute: "á", Aacute: "Á", eacute: "é", Eacute: "É", iacute: "í",
  Iacute: "Í", oacute: "ó", Oacute: "Ó", uacute: "ú", Uacute: "Ú", atilde: "ã", Atilde: "Ã",
  otilde: "õ", Otilde: "Õ", ccedil: "ç", Ccedil: "Ç", acirc: "â", Acirc: "Â", ecirc: "ê", Ecirc: "Ê",
  ocirc: "ô", Ocirc: "Ô", agrave: "à", Agrave: "À", uuml: "ü", Uuml: "Ü", ntilde: "ñ", Ntilde: "Ñ",
  le: "≤", ge: "≥", ne: "≠", shy: "\u00ad", zwj: "\u200d", thinsp: "\u2009", ensp: "\u2002", emsp: "\u2003"
};
function decodificarEntidades(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (t, n) => {
    if (n.charAt(0) === "#") {
      const c = n.charAt(1).toLowerCase() === "x" ? parseInt(n.slice(2), 16) : parseInt(n.slice(1), 10);
      try { return String.fromCodePoint(c); } catch (e) { return t; }
    }
    return Object.prototype.hasOwnProperty.call(ENTIDADES, n) ? ENTIDADES[n] : t;
  });
}
function atributos(s) {
  const r = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(s))) r[m[1].toLowerCase()] = decodificarEntidades(m[2] ?? m[3] ?? m[4] ?? "");
  return r;
}
const classes = (at) => String(at["class"] || "").split(/\s+/).filter(Boolean);
const temClasse = (at, c) => classes(at).includes(c);
const curto = (s, n = 96) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};
const normalizar = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

/* texto que o leitor vê: sem comentário, sem <script>/<style>, sem tag, com entidades decodificadas */
function textoVisivel(html) {
  let s = String(html).replace(/<!--[\s\S]*?-->/g, " ");
  s = s.replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ");
  s = s.replace(/<[^>]*>/g, " ");
  return normalizar(decodificarEntidades(s));
}
function contarPalavras(txt) {
  return String(txt).split(/\s+/).filter((t) => /[0-9A-Za-zÀ-ÖØ-öø-ÿ]/.test(t)).length;
}

/* --------------------------------------------------------------- a NIVEIS */
function paginasDaNiveis() {
  const arq = path.join(RAIZ, "assets/site.js");
  if (!fs.existsSync(arq)) return null;
  const js = fs.readFileSync(arq, "utf8");
  const ini = js.indexOf("var NIVEIS");
  if (ini < 0) return null;
  const fim = js.indexOf("\n];", ini);
  const trecho = js.slice(ini, fim < 0 ? js.length : fim);
  const set = new Set();
  for (const m of trecho.matchAll(/\[\s*"([^"]+\.html)"/g)) set.add(m[1]);
  return set.size ? set : null;
}
const NIVEIS = paginasDaNiveis();

/* --------------------------------------------------- varredura de tags HTML */
const VAZIAS = new Set(["br", "hr", "img", "meta", "link", "input", "source", "area", "base",
  "col", "embed", "param", "track", "wbr"]);

/* Comentários e o corpo de <script>/<style> viram espaço (offsets preservados): uma tag
   escrita dentro de uma string de JS não engana o testador, e o número da linha continua certo. */
function prepararHtml(html) {
  let s = html.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, " "));
  s = s.replace(/<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi,
    (m, tag, at, corpo) => "<" + tag + at + ">" + corpo.replace(/[^\n]/g, " ") + "</" + tag + ">");
  return s;
}
function varrer(src) {
  const tags = [];
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  let m;
  while ((m = re.exec(src))) {
    tags.push({
      fecha: m[1] === "/", nome: m[2].toLowerCase(), at: atributos(m[3]),
      ini: m.index, fim: re.lastIndex
    });
  }
  return tags;
}
/* fim do elemento (índice do "<" da tag de fechamento) contando aninhamento do mesmo nome */
function fimDoElemento(tags, i) {
  const nome = tags[i].nome;
  if (VAZIAS.has(nome) || tags[i].fecha) return tags[i].fim;
  let prof = 1;
  for (let k = i + 1; k < tags.length; k++) {
    if (tags[k].nome !== nome) continue;
    prof += tags[k].fecha ? -1 : 1;
    if (!prof) return tags[k].ini;
  }
  return null;
}
function listar(tags, nome, filtro) {
  const out = [];
  tags.forEach((t, i) => {
    if (t.fecha || (nome && t.nome !== nome)) return;
    if (filtro && !filtro(t.at, t)) return;
    const fimEl = fimDoElemento(tags, i);
    out.push({ at: t.at, cls: classes(t.at), ini: t.ini, fimTag: t.fim, fimEl, aberto: fimEl !== null });
  });
  return out;
}
const dentroDe = (el, off) => el && off >= el.fimTag && off < (el.fimEl === null ? Infinity : el.fimEl);

/* ------------------------------------------------------- metas (data-goal) */
const META_NOMES = ["out", "outre", "cmd", "semerro", "erro"];

/* Uma meta por espaço — mas o valor de out:/outre:/cmd:/erro: pode ter espaço
   (data-goal="outre:'nome': 'Ana' semerro"), então só corta onde começa uma meta conhecida.
   ";;" também separa. */
function dividirMetas(meta) {
  const out = [];
  for (const parte of String(meta || "").split(";;")) {
    const re = /(^|\s)(?:(out|outre|cmd|erro)\s*:|(semerro)(?=\s|$))/g;
    const cortes = [];
    let m;
    while ((m = re.exec(parte))) cortes.push(m.index + m[1].length);
    if (!cortes.length) { if (parte.trim()) out.push(parte.trim()); continue; }
    if (cortes[0] > 0 && parte.slice(0, cortes[0]).trim()) out.push(parte.slice(0, cortes[0]).trim());
    for (let i = 0; i < cortes.length; i++) {
      out.push(parte.slice(cortes[i], i + 1 < cortes.length ? cortes[i + 1] : parte.length).trim());
    }
  }
  return out.filter(Boolean);
}
function partesMeta(g) {
  const i = g.indexOf(":");
  return { tipo: (i < 0 ? g : g.slice(0, i)).trim(), val: i < 0 ? "" : g.slice(i + 1).trim(), temValor: i >= 0 };
}
function regexMeta(val, flags) {
  try { return new RegExp(val, flags || "s"); } catch (e) { return null; }
}
function validarMeta(meta) {
  const probs = [];                       // { msg, aviso? } — aviso não reprova a página
  const lista = dividirMetas(meta);
  if (!lista.length) probs.push({ msg: "data-goal vazio (toda caixa precisa de uma meta)" });
  lista.forEach((g) => {
    const p = partesMeta(g);
    if (META_NOMES.indexOf(p.tipo) < 0) {
      probs.push({ msg: 'meta desconhecida "' + p.tipo + '" em "' + g + '" (só ' + META_NOMES.join(", ") + ")" });
      return;
    }
    if (p.tipo === "semerro") {
      if (p.temValor) probs.push({ msg: '"semerro" não leva valor: "' + g + '"' });
      return;
    }
    if (!p.temValor || !p.val) { probs.push({ msg: 'meta sem valor: "' + g + '"' }); return; }
    if (p.tipo === "outre" || p.tipo === "cmd" || p.tipo === "erro") {
      if (!regexMeta(p.val)) probs.push({ msg: 'regex que não compila em "' + g + '": verifique colchetes, parênteses e barras' });
    }
    // CONTRIBUINDO §4: "Metas fracas reprovam: out:Ana é cumprida por qualquer programa que já
    // escreva Ana". Um número puro é legítimo ("a contagem deu 3"), então fica isento.
    if (p.tipo === "out" && p.val.length < 6 && !/^\d+$/.test(p.val)) {
      probs.push({ msg: 'meta fraca: out:"' + p.val + '" casa com quase qualquer saída (o §4 manda reprovar; use outre: ou um trecho maior)' });
    }
  });
  return probs;
}
const metasGraves = (meta) => validarMeta(meta).filter((p) => !p.aviso);
/* resultado de executar() -> metas que falharam */
function metasQueFalharam(meta, ctx) {
  const falhas = [];
  for (const g of dividirMetas(meta)) {
    const p = partesMeta(g);
    let ok = false;
    try {
      if (p.tipo === "out") ok = normalizar(ctx.saida).indexOf(normalizar(p.val)) >= 0;
      else if (p.tipo === "outre") { const re = regexMeta(p.val); ok = !!re && re.test(String(ctx.saida)); }
      else if (p.tipo === "cmd") { const re = regexMeta(p.val); ok = !!re && re.test(String(ctx.codigo)); }
      else if (p.tipo === "semerro") ok = !!ctx.ok && !ctx.erro;
      else if (p.tipo === "erro") { const re = regexMeta(p.val); ok = !ctx.ok && !!re && re.test(String(ctx.erro || "")); }
    } catch (e) { ok = false; }
    if (!ok) falhas.push(g);
  }
  return falhas;
}
/* data-entrada: linhas separadas por quebra de linha (real ou o texto "\n"; o &#10; já foi decodificado) */
function normalizarEntrada(v) {
  if (v == null) return "";
  let s = String(v);
  if (!s.trim()) return "";
  s = s.replace(/\\n/g, "\n").replace(/\r\n?/g, "\n");
  return s.replace(/\n+$/, "");
}

/* ---------------------------------------------------------------- o motor */
const NOMES_API = ["__logica", "__logicasim", "__logicaSim", "logica"];

/* Um "document" de brinquedo: o motor de navegador precisa carregar no Node para o testador
   rodar as metas. Nada de resultado inventado: se não carregar, avisa. */
function elementoFalso() {
  const p = new Proxy(function () {}, {
    get(t, k) {
      if (k === "classList") return { add() {}, remove() {}, toggle() {}, contains() { return false; } };
      if (k === "style") return {};
      if (k === "textContent" || k === "innerHTML" || k === "value" || k === "className") return "";
      if (k === "children" || k === "childNodes" || k === "dataset") return [];
      if (k === "hidden") return true;
      if (k === "length") return 0;
      if (k === "toString" || k === Symbol.toPrimitive) return () => "";
      return p;
    },
    apply() { return p; },
    set() { return true; }
  });
  return p;
}
function documentoFalso() {
  const d = elementoFalso();
  return new Proxy({}, {
    get(t, k) {
      if (k === "querySelectorAll") return () => [];
      if (k === "querySelector" || k === "getElementById" || k === "closest") return () => null;
      if (k === "createElement" || k === "createTextNode") return () => elementoFalso();
      if (k === "documentElement" || k === "body" || k === "head") return elementoFalso();
      if (k === "addEventListener") return () => {};
      if (k === "readyState") return "complete";
      return d;
    }
  });
}
function acharApi(x) {
  if (!x) return null;
  if (typeof x.executar === "function") return x;
  for (const n of NOMES_API) {
    if (x[n] && typeof x[n].executar === "function") return x[n];
  }
  if (x.default && typeof x.default.executar === "function") return x.default;
  return null;
}
function carregarUm(arq) {
  const rel = path.relative(RAIZ, arq);
  // 1) require direto (o motor pode exportar para Node)
  try {
    const mod = require(arq);
    const api = acharApi(mod);
    if (api) return { api, de: rel, como: "require" };
  } catch (e) { /* segue para o sandbox */ }
  // 2) sandbox com document falso (o motor nasceu para o navegador)
  try {
    const ctx = {
      console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
      TextEncoder, TextDecoder, URL, module: { exports: {} }, exports: {},
      document: documentoFalso(), location: { pathname: "/x.html", search: "", hash: "", href: "http://x/x.html" },
      localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
      navigator: { userAgent: "node" }, matchMedia: () => ({ matches: false, addEventListener() {} }),
      getComputedStyle: () => ({}), addEventListener() {}, alert() {}
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    ctx.self = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(arq, "utf8"), ctx, { filename: rel, timeout: 5000 });
    let api = acharApi(ctx.module.exports) || acharApi(ctx);
    if (!api && ctx.window) api = acharApi(ctx.window);
    if (api) return { api, de: rel, como: "sandbox" };
    return { api: null, erro: rel + " não expõe executar() (nem module.exports, nem globalThis.__logica)" };
  } catch (e) {
    return { api: null, erro: rel + " não carrega fora do navegador: " + curto(e && e.message || e, 120) };
  }
}
function carregarMotor(pedido) {
  const cands = pedido
    ? [path.resolve(RAIZ, pedido)]
    : [path.join(RAIZ, "tools/logica.js"), path.join(RAIZ, "assets/logicasim.js")];
  if (!pedido && !semDuplo) cands.push(path.join(RAIZ, "tools/duplo-logica.js"));
  const tentativas = [];
  for (const arq of cands) {
    if (!fs.existsSync(arq)) { tentativas.push(path.relative(RAIZ, arq) + " não existe"); continue; }
    const r = carregarUm(arq);
    if (r.api) {
      const cabeca = fs.readFileSync(arq, "utf8").slice(0, 400);
      return { api: r.api, de: r.de, como: r.como, arquivo: arq, duplo: /duplo-de-teste/.test(cabeca) };
    }
    tentativas.push(r.erro);
  }
  return { api: null, erro: tentativas.join("; ") };
}

/* o contrato do CONTRIBUINDO §4/GRAMATICA §11: executar(codigo, {entrada}) -> {ok, saida, erro} */
function normalizarResultado(r) {
  if (r && typeof r === "object" && "ok" in r) {
    return {
      ok: !!r.ok,
      saida: typeof r.saida === "string" ? r.saida : r.saida == null ? "" : String(r.saida),
      erro: r.erro == null ? "" : (typeof r.erro === "string" ? r.erro : String(r.erro))
    };
  }
  if (typeof r === "string") return { ok: true, saida: r, erro: "" };
  return { ok: false, saida: "", erro: "o motor devolveu algo que não é {ok, saida, erro}" };
}
async function modoMotorExec(arquivo) {
  let pedido = {};
  try { pedido = JSON.parse(fs.readFileSync(0, "utf8") || "{}"); } catch (e) { /* protocolo */ }
  const motor = carregarMotor(arquivo);
  if (!motor.api) {
    process.stdout.write(MARCA + JSON.stringify({ falhou: true, erro: motor.erro }) + "\n");
    process.exitCode = 2;
    return;
  }
  let r;
  try {
    r = motor.api.executar(String(pedido.codigo == null ? "" : pedido.codigo), { entrada: String(pedido.entrada == null ? "" : pedido.entrada) });
    if (r && typeof r.then === "function") r = await r;
  } catch (e) {
    r = { ok: false, saida: "", erro: String((e && e.message) || e) };
  }
  process.stdout.write(MARCA + JSON.stringify(normalizarResultado(r)) + "\n");
}

/* roda um programa no motor, com prazo: o filho não pode travar a revisão do guia */
function rodarNoMotor(motor, codigo, entrada) {
  const r = cp.spawnSync(process.execPath, [__filename, "--motor-exec", motor.arquivo], {
    input: JSON.stringify({ codigo, entrada }),
    encoding: "utf8",
    timeout: tempo,
    maxBuffer: 16 * 1024 * 1024
  });
  if (r.error) {
    if (r.error.code === "ETIMEDOUT") return { ok: false, saida: "", erro: "", tempoEsgotado: true };
    if (r.error.code === "ENOBUFS") return { ok: false, saida: "", erro: "", saidaDemais: true };
    return { ok: false, saida: "", erro: "não consegui rodar o motor: " + r.error.message, quebrado: true };
  }
  const linhas = String(r.stdout || "").split("\n").filter((l) => l.indexOf(MARCA) === 0);
  if (!linhas.length) {
    const resto = String(r.stderr || "").split("\n").filter(Boolean).slice(-2).join(" ");
    return { ok: false, saida: "", erro: "o motor não respondeu no contrato {ok, saida, erro}" + (resto ? ": " + curto(resto, 140) : ""), quebrado: true };
  }
  let o;
  try { o = JSON.parse(linhas[linhas.length - 1].slice(MARCA.length)); } catch (e) {
    return { ok: false, saida: "", erro: "resposta ilegível do motor", quebrado: true };
  }
  if (o.falhou) return { ok: false, saida: "", erro: "", semApi: true, motivo: o.erro };
  return o;
}

/* O motor é a verdade do guia, então ele mesmo é conferido contra a GRAMATICA antes de julgar
   as páginas: se ele não segue §5/§6, as metas vão reprovar por culpa dele, e o autor precisa
   saber disso pelo nome. Roda uma vez, no começo. */
function autotesteMotor(motor) {
  const casos = [
    { nome: "escreva não separa", codigo: 'escreva("a", 1)', espera: "a1" },
    { nome: "divisão é real (§4)", codigo: "escreval(7 / 2)", espera: "3.5\n" },
    { nome: "para inclui os extremos (§7)", codigo: "para i de 1 ate 3 faca\n  escreval(i)\nfimpara", espera: "1\n2\n3\n" },
    { nome: "leia lê a entrada (§5)", codigo: "x = 0\nleia(x)\nescreval(x * 2)", entrada: "21", espera: "42\n" }
  ];
  const falhas = [];
  for (const c of casos) {
    const r = rodarNoMotor(motor, c.codigo, c.entrada || "");
    if (!r.ok || r.saida !== c.espera) {
      falhas.push(c.nome + ": esperava " + JSON.stringify(c.espera) + ", veio " +
        (r.ok ? JSON.stringify(r.saida) : "erro " + JSON.stringify(r.erro)));
    }
  }
  return falhas;
}

/* ------------------------------------------------------ dados proibidos (§7) */
/* Montados em pedaços DE PROPÓSITO: este arquivo fica dentro do repositório do guia, então nem o
   testador pode carregar o nome da máquina real nem os IPs da VPS para o repositório. */
const j = (...p) => p.join("");
const PROIBIDOS = [
  { re: new RegExp(j("wal", "lyson"), "i"), nome: "o nome do dono da máquina" },
  { re: new RegExp(j("/home/", "wal", "lyson"), "i"), nome: "a pasta pessoal real (use /home/ana)" },
  { re: new RegExp(j("\\/ro", "ot") + "\\b", "i"), nome: "a pasta do superusuário (use /home/ana)" },
  { re: new RegExp(j("155\\.138\\.", "199\\.189")), nome: "um IP da VPS" },
  { re: new RegExp(j("3\\.16\\.", "51\\.254")), nome: "um IP da VPS" },
  { re: new RegExp(j("ip-", "172"), "i"), nome: "um hostname interno da nuvem" },
  { re: /\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/i, nome: "um endereço MAC" },
  { re: /\bb?ssid\b/i, nome: "SSID/BSSID da rede wifi" },
  { re: /\/home\/(?!ana\b|seu-nome\b)[a-z][a-z0-9_-]*/i, nome: "uma pasta pessoal que não é a da Ana", generico: true }
];
const PLACEHOLDERS = [
  { re: /@@/, nome: "@@" },
  { re: /\bPREENCHER\b/, nome: "PREENCHER" },
  { re: /\bDESCREVER\b/, nome: "DESCREVER" },
  { re: /\bALT1\b/i, nome: "ALT1" },
  { re: /\bERR1\b/i, nome: "ERR1" },
  { re: /\blorem\b/i, nome: "lorem" },
  { re: /\bTODO\b/, nome: "TODO" }
];
/* tags inline aceitas dentro de um <pre> que não é código de editor */
const TAG_INLINE_OK = /^<\/?(?:mark|b|strong|em|i|u|span|kbd|sup|sub|br|a)(?:\s+[\w-]+\s*=\s*"[^"]*")*\s*\/?>/i;
/* o guia é pseudocódigo em português: estas palavras de outras linguagens não entram no código das
   caixas (CONTRIBUINDO §1). É aviso, não FALHA: só serve para pegar código colado de outro lugar. */
const OUTRAS_LINGUAS = [
  { re: /\b(?:if|else|elif|while|for|print|input|function|let|const|var|def|end)\b/, nome: "palavra de outra linguagem" },
  { re: /[{};]/, nome: "chave ou ponto e vírgula" },
  { re: /(^|[^:]):=(?!=)/, nome: ":=" },
  { re: /<-/, nome: "<-" }
];

/* =============================================================== a página ==== */
function testarPagina(arq, motor) {
  const html = fs.readFileSync(arq, "utf8").replace(/^\uFEFF/, "");
  const nomePag = path.basename(arq);
  const src = prepararHtml(html);
  const tags = varrer(src);
  const nLinha = (off) => src.slice(0, off).split("\n").length;
  const itens = [];
  const fal = (linha, msg) => itens.push({ grav: "FALHA", linha, msg });
  const avi = (linha, msg) => itens.push({ grav: "aviso", linha, msg });
  const ok = (linha, msg) => itens.push({ grav: "ok", linha, msg });
  const nFalhas = () => itens.reduce((n, i) => n + (i.grav === "FALHA" ? 1 : 0), 0);

  /* O contrato de AULA vale para as aulas. A capa (index.html), as páginas de referência
     (ref-*.html) e os projetos (projeto-*.html) têm composição própria no CONTRIBUINDO §2. */
  const tipo = /^index\.html$/i.test(nomePag) ? "capa"
    : /^ref-/i.test(nomePag) ? "referência"
    : /^projeto-/i.test(nomePag) ? "projeto"
    : "aula";
  const REGRAS = {
    "aula": { intro: 1, note: 1, h1hl: 1, h2: 2, anatomy: 1, term: 2, cenario: 3, ref: 1, resumo: 1, mc: 3, exercicio: 1, caixas: 2, palavras: 1 },
    "projeto": { intro: 1, note: 1, h1hl: 1, h2: 2, anatomy: 1, term: 1, cenario: 0, ref: 1, resumo: 0, mc: 0, exercicio: 0, caixas: 2, palavras: 1 },
    "referência": { intro: 0, note: 0, h1hl: 0, h2: 1, anatomy: 1, term: 1, cenario: 0, ref: 1, resumo: 0, mc: 0, exercicio: 0, caixas: 1, palavras: 0 },
    "capa": { intro: 0, note: 0, h1hl: 0, h2: 1, anatomy: 0, term: 0, cenario: 0, ref: 0, resumo: 0, mc: 0, exercicio: 0, caixas: 1, palavras: 0 }
  };
  const R = REGRAS[tipo];
  const minCaixas = R.caixas;

  /* ------------------------------------------------------------ 1. cabeçalho */
  let n0 = nFalhas();
  if (!/^<!doctype html>/i.test(html)) fal(1, "falta <!doctype html> como primeira linha do arquivo");
  const htmlTag = listar(tags, "html")[0];
  if (!htmlTag) fal(1, "falta a tag <html>");
  else {
    const lang = htmlTag.at["lang"];
    if (!lang) fal(nLinha(htmlTag.ini), 'o <html> não tem lang="pt-BR"');
    else if (String(lang).toLowerCase() !== "pt-br")
      fal(nLinha(htmlTag.ini), 'o <html> está com lang="' + lang + '" (o guia é pt-BR)');
  }
  const titulo = listar(tags, "title")[0];
  if (!titulo) fal(1, "falta o <title>");
  else {
    const t = normalizar(decodificarEntidades(src.slice(titulo.fimTag, titulo.fimEl ?? src.length)));
    if (!/\|\s*Guia Lógica$/.test(t))
      fal(nLinha(titulo.ini), 'o <title> tem de terminar em "| Guia Lógica" (está "' + curto(t, 70) + '")');
    else if (t.length < 20) avi(nLinha(titulo.ini), 'o <title> é curto: "' + t + '"');
  }
  const desc = listar(tags, "meta", (at) => String(at["name"] || "").toLowerCase() === "description")[0];
  if (!desc) fal(1, 'falta <meta name="description" content="…"> (100 a 180 caracteres)');
  else {
    const c = normalizar(desc.at["content"] || "");
    const n = c.length;
    if (n < 100 || n > 180)
      fal(nLinha(desc.ini), "a meta description tem " + n + " caracteres (o guia pede de 100 a 180): \"" +
        curto(c, 120) + (n > 180 ? '"' : "…"));
    if (n && /^.{0,40}(PREENCHER|DESCREVER|@@)/.test(c)) avi(nLinha(desc.ini), "a meta description parece um rascunho");
  }
  const css = listar(tags, "link", (at) => /\bstylesheet\b/i.test(at["rel"] || ""));
  if (!css.length) fal(1, 'falta <link rel="stylesheet" href="assets/style.css">');
  else if (!css.some((l) => (l.at["href"] || "").trim() === "assets/style.css"))
    fal(nLinha(css[0].ini), 'o CSS da página é "' + (css[0].at["href"] || "") + '" (o site inteiro usa assets/style.css)');
  const favicon = listar(tags, "link", (at) => /(^|\s)icon(\s|$)/i.test(at["rel"] || ""));
  if (!favicon.length) fal(1, 'falta o favicon (<link rel="icon" href="data:,">)');
  const scriptTema = listar(tags, "script", (at) => !at["src"]).find((s) => {
    const corpo = html.slice(s.fimTag, s.fimEl ?? html.length);
    return /localStorage/.test(corpo) && /tema|data-theme/.test(corpo);
  });
  if (!scriptTema) fal(1, "falta o script do tema no <head> (o que lê localStorage e põe data-theme)");
  const charset = listar(tags, "meta", (at) => at["charset"] !== undefined)[0];
  if (!charset) avi(1, 'falta <meta charset="utf-8"> no começo do <head>');
  const viewport = listar(tags, "meta", (at) => String(at["name"] || "").toLowerCase() === "viewport")[0];
  if (!viewport) avi(1, 'falta <meta name="viewport" …> (o guia precisa abrir no celular)');
  if (nFalhas() === n0) ok(1, "cabeçalho completo (doctype, lang, title, description com " +
    normalizar(desc ? desc.at["content"] : "").length + " caracteres, CSS, tema, favicon)");

  /* ------------------------------------------------------------ 2. estrutura */
  n0 = nFalhas();
  const layout = listar(tags, "div", (at) => temClasse(at, "layout"))[0];
  const nav = listar(tags, "nav", (at) => temClasse(at, "sidebar") && at["id"] === "sidebar")[0];
  const main = listar(tags, "main", (at) => temClasse(at, "main"))[0];
  const content = listar(tags, "div", (at) => temClasse(at, "content"))[0];
  if (!layout) fal(1, 'falta <div class="layout"> (o esqueleto do CONTRIBUINDO §2)');
  if (!nav) fal(1, 'falta <nav class="sidebar" id="sidebar" aria-label="Tópicos">');
  if (!main) fal(1, 'falta <main class="main">');
  if (!content) fal(1, 'falta <div class="content"> (o main precisa dele por dentro)');
  if (layout && nav && !dentroDe(layout, nav.ini)) fal(nLinha(nav.ini), "o nav.sidebar#sidebar está FORA do .layout");
  if (layout && main && !dentroDe(layout, main.ini)) fal(nLinha(main.ini), "o main.main está FORA do .layout");
  if (main && content && !dentroDe(main, content.ini)) fal(nLinha(content.ini), "o .content está FORA do main.main");
  if (nav && main && nav.ini > main.ini) fal(nLinha(main.ini), "o main.main vem antes do nav.sidebar (a ordem é nav, depois main)");

  const pagers = listar(tags, "div", (at) => temClasse(at, "pager"));
  if (pagers.length !== 2)
    fal(pagers.length ? nLinha(pagers[0].ini) : 1,
      pagers.length + " .pager na página (são DOIS: um no começo do .content, outro no fim)");

  const h1s = listar(tags, "h1");
  if (!h1s.length) fal(1, "falta o <h1> (o título da aula, com um <span class=\"hl\">)");
  else {
    if (h1s.length > 1) fal(nLinha(h1s[1].ini), h1s.length + " <h1> na página (um só)");
    const dentro = src.slice(h1s[0].fimTag, h1s[0].fimEl ?? src.length);
    if (R.h1hl && !/<span\b[^>]*class\s*=\s*"[^"]*\bhl\b/i.test(dentro))
      fal(nLinha(h1s[0].ini), 'o <h1> não tem o destaque: <span class="hl">…</span>');
  }
  const intro = listar(tags, "p", (at) => temClasse(at, "intro"))[0];
  if (R.intro && !intro) fal(1, 'falta <p class="intro"> (a Ana e o problema dela)');
  else if (R.intro && !/Ana/.test(textoVisivel(src.slice(intro.fimTag, intro.fimEl ?? src.length))))
    fal(nLinha(intro.ini), 'o p.intro não fala da Ana (o guia inteiro é a vida dela)');
  const notas = listar(tags, "div", (at) => temClasse(at, "note"));
  const notaAprender = notas.find((n) => /Você vai aprender/i.test(textoVisivel(src.slice(n.fimTag, n.fimEl ?? src.length))));
  if (R.note && !notaAprender)
    fal(notas.length ? nLinha(notas[0].ini) : 1, 'falta a <div class="note"><strong>Você vai aprender</strong>…');
  const scriptSite = listar(tags, "script", (at) => (at["src"] || "").trim() === "assets/site.js")[0];
  const fimBody = src.toLowerCase().lastIndexOf("</body>");
  if (!scriptSite) fal(1, 'falta <script src="assets/site.js"></script> no fim do <body>');
  else if (fimBody >= 0 && scriptSite.ini > fimBody)
    fal(nLinha(scriptSite.ini), "o assets/site.js está DEPOIS de </body> (tem de vir antes)");
  if (nFalhas() === n0) {
    const exigido = ["layout > sidebar + main > content", "2 pagers", "site.js no fim"];
    if (R.h1hl) exigido.push("h1.hl");
    if (R.intro) exigido.push("intro da Ana");
    if (R.note) exigido.push('note "Você vai aprender"');
    ok(1, "estrutura ok (" + exigido.join(", ") + ")");
  }

  /* ------------------------------------------------------------- 3. conteúdo */
  n0 = nFalhas();
  const h2s = listar(tags, "h2").map((h) => ({
    ini: h.ini, fimTag: h.fimTag, fimEl: h.fimEl,
    txt: textoVisivel(src.slice(h.fimTag, h.fimEl ?? src.length))
  }));
  const h2Conteudo = h2s.filter((h) => !/^(exerc[íi]cios|resumo)\b/i.test(h.txt));
  if (h2Conteudo.length < R.h2)
    fal(1, "só " + h2Conteudo.length + " <h2> de conteúdo (o CONTRIBUINDO pede pelo menos " + R.h2 + ", fora Exercícios e Resumo)");
  const anatomias = listar(tags, "dl", (at) => temClasse(at, "anatomy"));
  if (anatomias.length < R.anatomy) fal(1, 'falta a anatomia do comando: <dl class="anatomy"><dt>media</dt><dd>…</dd>…');
  const termos = listar(tags, "pre", (at) => temClasse(at, "term"));
  if (termos.length < R.term)
    fal(termos.length ? nLinha(termos[0].ini) : 1, termos.length + " pre.term (o guia mostra a saída REAL do motor em pelo menos " + R.term + " programa(s))");
  const cenarios = listar(tags, "div", (at) => temClasse(at, "cenario"));
  if (cenarios.length < R.cenario)
    fal(cenarios.length ? nLinha(cenarios[0].ini) : 1,
      cenarios.length + " div.cenario (o guia pede " + R.cenario + " \u201cQuando dá errado\u201d, com a mensagem real do motor)");
  const tabelasRef = listar(tags, "table", (at) => temClasse(at, "ref"));
  if (tabelasRef.length < R.ref) fal(1, 'falta a tabela de referência rápida: <table class="ref"> dentro de <div class="table-wrap">');
  if (R.resumo && !h2s.some((h) => /^resumo\b/i.test(h.txt))) fal(1, 'falta o <h2>Resumo</h2>');
  const mcs = listar(tags, "div", (at) => temClasse(at, "mc"));
  if (mcs.length < R.mc) fal(mcs.length ? nLinha(mcs[0].ini) : 1, mcs.length + " .mc (a aula termina com " + R.mc + " perguntas de múltipla escolha)");
  const exs = listar(tags, "div", (at) => temClasse(at, "exercise"));
  if (R.exercicio && !exs.length) fal(1, 'falta o <div class="exercise"> (o exercício de completar, com data-answer)');
  // no celular a tabela só rola dentro do .table-wrap (assets/style.css): fora dele, empurra a página
  const soltas = tabelasRef.filter((t) => {
    const anterior = tags.map((x, i) => ({ x, i })).filter(({ x }) => x.ini < t.ini && temClasse(x.at, "table-wrap") && !x.fecha).pop();
    return !anterior || (anterior.x.fimEl !== null && anterior.x.fimEl < t.ini);
  });
  soltas.forEach((t) =>
    fal(nLinha(t.ini), 'table.ref sem <div class="table-wrap"> em volta: no celular ela empurra a página para o lado'));
  // a seção "Referência" (quando existe) precisa ter material de referência dentro
  const ehSecaoRef = (txt) => {
    const t = normalizar(txt).replace(/^\d+\s*[.)]\s*/, "");
    return /^referências?$/i.test(t) || /^referências?\s+r[áa]pida\b/i.test(t);
  };
  h2s.filter((h) => ehSecaoRef(h.txt)).forEach((secRef) => {
    const prox = h2s.find((h) => h.ini > secRef.ini);
    const ate = prox ? prox.ini : (content && content.fimEl !== null ? content.fimEl : src.length);
    const temRef = tabelasRef.some((t) => t.ini > secRef.ini && t.ini < ate) ||
      cenarios.some((c) => c.ini > secRef.ini && c.ini < ate);
    if (!temRef) fal(nLinha(secRef.ini), 'a seção "' + curto(secRef.txt, 40) + '" não tem nem table.ref nem div.cenario dentro');
  });
  // o pre.term é uma sessão de terminal de verdade: o comando tem de aparecer com o prompt "$ "
  termos.forEach((t) => {
    const corpo = decodificarEntidades(src.slice(t.fimTag, t.fimEl ?? src.length));
    if (!/^\s*\$\s/m.test(corpo))
      avi(nLinha(t.ini), 'pre.term sem nenhuma linha começando em "$ " (é uma sessão de terminal: o comando vem com o prompt)');
  });
  if (nFalhas() === n0) ok(1, "conteúdo ok para uma página de " + tipo + " (" + h2Conteudo.length + " h2 de conteúdo, " +
    anatomias.length + " dl.anatomy, " + termos.length + " pre.term, " + cenarios.length + " cenários, " +
    tabelasRef.length + " table.ref, " + mcs.length + " .mc, " + exs.length + " exercício" +
    (R.resumo ? ", Resumo" : "") + ")");

  /* --------------------------------------------------------------- 4. caixas */
  n0 = nFalhas();
  const pres = listar(tags, "pre");
  const caixas = [];
  listar(tags, "div", (at) => temClasse(at, CAIXA)).forEach((box) => {
    if (!box.aberto) { fal(nLinha(box.ini), '<div class="' + CAIXA + '"> sem o </div> de fechamento'); return; }
    const dentro = pres.filter((p) => p.ini > box.fimTag && p.ini < box.fimEl);
    caixas.push({
      linha: nLinha(box.ini), at: box.at,
      goal: box.at["data-goal"],
      entrada: normalizarEntrada(box.at["data-entrada"]),
      script: dentro.filter((p) => temClasse(p.at, "script")),
      solucao: dentro.filter((p) => temClasse(p.at, "solucao")),
      temTask: !!listar(tags, "p", (at) => temClasse(at, "try-task")).find((t) => t.ini > box.fimTag && t.ini < box.fimEl)
    });
  });
  if (caixas.length < minCaixas)
    fal(1, caixas.length + " caixa(s) ." + CAIXA + " (uma página de " + tipo + " pede pelo menos " +
      R.caixas + " — CONTRIBUINDO §3)");
  const resto = listar(tags, "div", (at) => temClasse(at, "trymongosh") || temClasse(at, "try"));
  if (resto.length)
    avi(nLinha(resto[0].ini), resto.length + " caixa(s) de outro guia (." + classes(resto[0].at).join(".") + "): aqui a caixa é ." + CAIXA);

  caixas.forEach((cx, k) => {
    const nome = "caixa " + (k + 1), L = cx.linha;
    const f = (msg) => fal(L, nome + ": " + msg);
    if (cx.script.length !== 1) f(cx.script.length + " pre.script dentro da caixa (é UMA: o código que o leitor edita)");
    if (cx.solucao.length !== 1) f(cx.solucao.length + " pre.solucao dentro da caixa (é UMA: a resposta da missão)");
    cx.script.concat(cx.solucao).forEach((p) => {
      const qual = temClasse(p.at, "script") ? "script" : "solucao";
      if (!p.at["data-file"]) avi(L, nome + ': o pre.' + qual + ' não tem data-file (a convenção do §4 é data-file="programa.alg")');
      else if (!/\.alg$/i.test(String(p.at["data-file"]).trim()))
        avi(L, nome + ': o data-file do pre.' + qual + ' é "' + p.at["data-file"] + '" (o arquivo da linguagem tem extensão .alg)');
    });
    if (cx.goal === undefined) f("sem data-goal (a missão precisa dizer o que prova que o aluno acertou)");
    else if (!String(cx.goal).trim()) f("data-goal vazio");
    else validarMeta(cx.goal).forEach((p) => (p.aviso ? avi(L, nome + ": " + p.msg) : f(p.msg)));
    if (!cx.temTask) avi(L, nome + ": sem .try-task (o enunciado da missão que o leitor lê)");
    if (cx.at["data-entrada"] !== undefined && !cx.entrada) avi(L, nome + ": data-entrada vazio (o leitor fica sem resposta para o leia)");
  });
  if (nFalhas() === n0) ok(1, caixas.length + " caixa(s) ." + CAIXA + " com script, solução e data-goal válidos");

  /* ---------------------------------------------------------------- 5. metas */
  n0 = nFalhas();
  if (semSim) avi(1, "metas não verificadas (--sem-sim)");
  else if (!motor.api) avi(1, "motor ausente: " + motor.erro + " — as metas desta página NÃO foram verificadas (integração pendente)");
  else {
    let rodou = 0;
    caixas.forEach((cx, k) => {
      const nome = "caixa " + (k + 1), L = cx.linha;
      if (cx.script.length !== 1 || cx.solucao.length !== 1) return;          // já reprovado no bloco 4
      if (cx.goal === undefined || !String(cx.goal).trim()) return;
      if (metasGraves(cx.goal).length) return;                                 // idem
      const codigoIni = decodificarEntidades(src.slice(cx.script[0].fimTag, cx.script[0].fimEl ?? src.length)).replace(/^\n/, "").replace(/\s+$/, "");
      const codigoSol = decodificarEntidades(src.slice(cx.solucao[0].fimTag, cx.solucao[0].fimEl ?? src.length)).replace(/^\n/, "").replace(/\s+$/, "");
      const ini = rodarNoMotor(motor, codigoIni, cx.entrada);
      const sol = rodarNoMotor(motor, codigoSol, cx.entrada);
      if (ini.semApi || sol.semApi) {
        avi(1, "motor sem API: " + (ini.motivo || sol.motivo) + " — metas não verificadas (integração pendente)");
        return;
      }
      rodou++;
      if (ini.tempoEsgotado) {
        fal(L, nome + ": o SCRIPT INICIAL não terminou em " + tempo + " ms (laço sem fim? o leitor travaria a página)");
        return;
      }
      if (sol.tempoEsgotado) {
        fal(L, nome + ": a SOLUÇÃO não terminou em " + tempo + " ms (laço sem fim? o leitor travaria a página)");
        return;
      }
      if (ini.saidaDemais || sol.saidaDemais) {
        fal(L, nome + ": o programa escreveu mais de 16 MB (laço de escrita sem fim?)");
        return;
      }
      const falhaIni = metasQueFalharam(cx.goal, { ...ini, codigo: codigoIni });
      const falhaSol = metasQueFalharam(cx.goal, { ...sol, codigo: codigoSol });
      if (!falhaIni.length) {
        fal(L, nome + ': o código INICIAL já cumpre a meta "' + curto(cx.goal, 70) + '" (a missão não pede nada)');
      } else if (ini.erro && !/erro:/.test(cx.goal) && !/semerro/.test(cx.goal)) {
        avi(L, nome + ": o código inicial termina com erro: " + curto(ini.erro, 90));
      }
      falhaSol.forEach((g) => {
        const dica = /^erro:/.test(g) ? " (a solução roda sem erro)" : " (saída da solução: " + curto(sol.saida, 110) + ")";
        fal(L, nome + ': a SOLUÇÃO não cumpre "' + curto(g, 70) + '"' + dica);
      });
      // a data-entrada tem de servir ao programa: a solução não pode quebrar com ela
      if (cx.entrada && !/erro:/.test(cx.goal) && !sol.ok)
        fal(L, nome + ": a SOLUÇÃO quebra com a data-entrada fornecida (" +
          cx.entrada.split("\n").join(" / ") + "): " + curto(sol.erro, 110));
      if (cx.entrada && !/leia\s*\(/i.test(codigoSol))
        avi(L, nome + ": data-entrada preenchida mas o programa não usa leia() (a entrada é ignorada)");
      if (!cx.entrada && /leia\s*\(/i.test(codigoSol))
        avi(L, nome + ": o programa usa leia() sem data-entrada — sem entrada, leia devolve nulo (o guia ensina a testar, mas confira a intenção)");
      // código de outra linguagem no lugar do pseudocódigo (aviso: quem julga é o motor)
      const codigoSemTexto = codigoSol.replace(/"(?:[^"\\]|\\.)*"/g, '""').split("\n").map((l) => l.replace(/\/\/.*$/, "")).join("\n");
      OUTRAS_LINGUAS.forEach((o) => {
        const m = o.re.exec(codigoSemTexto);
        if (m) avi(L, nome + ": achei " + o.nome + " na solução (\"" + m[0] + "\") — a linguagem do guia é a de GRAMATICA.md");
      });
      if (falhaIni.length && !falhaSol.length)
        ok(L, nome + ' (meta "' + curto(cx.goal, 60) + '"): o inicial falha e a solução cumpre');
    });
    if (!caixas.length) avi(1, "nenhuma caixa para rodar as metas");
    if (!rodou && caixas.length) avi(1, "as metas desta página não chegaram ao motor (caixa ou data-goal inválidos)");
  }

  /* --------------------------------------------------------------- 6. escape */
  n0 = nFalhas();
  pres.forEach((p) => {
    if (temClasse(p.at, "term")) return;      // o terminal tem prompt e setas crus de propósito
    const cru = src.slice(p.fimTag, p.fimEl ?? src.length);
    const rotulo = '<pre' + (p.at["class"] ? ' class="' + p.at["class"] + '"' : "") + ">";
    // <, > e & sem escape (as tags inline da lista branca passam inteiras)
    let i = 0, achou = false;
    while (!achou && i < cru.length) {
      const menor = cru.indexOf("<", i), maior = cru.indexOf(">", i);
      const pos = menor < 0 ? maior : maior < 0 ? menor : Math.min(menor, maior);
      if (pos < 0) break;
      if (pos === menor && TAG_INLINE_OK.test(cru.slice(pos))) {
        const fim = cru.indexOf(">", pos);
        i = fim < 0 ? cru.length : fim + 1;
        continue;
      }
      const ch = cru[pos];
      fal(nLinha(p.fimTag + pos), '"' + ch + '" sem escape dentro de ' + rotulo + " (escreva " +
        (ch === "<" ? "&lt;" : "&gt;") + "): " + curto(cru.slice(Math.max(0, pos - 25), pos + 25)));
      achou = true;
    }
    i = cru.indexOf("&");
    while (i >= 0) {
      const ent = /^&(#[0-9]+|#[xX][0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);/.exec(cru.slice(i));
      const conhecida = ent && (ent[1].charAt(0) === "#" || Object.prototype.hasOwnProperty.call(ENTIDADES, ent[1]));
      if (!conhecida) {
        fal(nLinha(p.fimTag + i), ent
          ? "entidade " + ent[0] + " que o testador não conhece, dentro de " + rotulo + " (use &lt; &gt; &amp; &quot; ou o caractere direto)"
          : '"&" sem escape dentro de ' + rotulo + " (escreva &amp;): " + curto(cru.slice(Math.max(0, i - 25), i + 25)));
        break;
      }
      i = cru.indexOf("&", i + 1);
    }
  });
  if (nFalhas() === n0) ok(1, "escape ok dentro dos " + pres.length + " <pre> (fora pre.term, que é terminal)");

  /* ---------------------------------------------------------------- 7. links */
  n0 = nFalhas();
  const vistos = new Set();
  let nLinks = 0;
  for (const m of html.matchAll(/\bhref\s*=\s*("([^"]*)"|'([^']*)')/g)) {
    const alvo = decodificarEntidades(m[2] ?? m[3] ?? "").trim();
    if (!alvo || alvo.charAt(0) === "#" || /^[a-z][a-z0-9+.-]*:/i.test(alvo) || alvo.slice(0, 2) === "//") continue;
    const sem = alvo.split("#")[0].split("?")[0];
    if (!/\.html?$/i.test(sem)) continue;
    if (sem.charAt(0) === "/") { avi(nLinha(m.index), 'link começando com "/": "' + alvo + '" (o site usa caminho relativo)'); continue; }
    const rel = sem.replace(/^\.\//, "");
    if (vistos.has(rel)) continue;
    vistos.add(rel);
    nLinks++;
    const L = nLinha(m.index);
    if (!fs.existsSync(path.join(RAIZ, rel)))
      fal(L, 'link para "' + rel + '", que NÃO existe no disco (é o 404 mais caro do site)');
    if (NIVEIS && !NIVEIS.has(rel))
      fal(L, 'link para "' + rel + '", que não está na NIVEIS de assets/site.js (o menu e o Anterior/Próximo não conhecem a página)');
  }
  if (!NIVEIS) avi(1, "não consegui ler a NIVEIS de assets/site.js: links internos conferidos só no disco");
  if (nFalhas() === n0) ok(1, nLinks ? nLinks + " link(s) interno(s) existem e estão na NIVEIS" : "nenhum link interno para conferir");

  /* --------------------------------------------------------- 8. placeholders */
  n0 = nFalhas();
  const linhas = html.split("\n");
  linhas.forEach((linha, k) => {
    PLACEHOLDERS.forEach((ph) => {
      const m = ph.re.exec(linha);
      if (m) fal(k + 1, "placeholder de rascunho \"" + ph.nome + "\" no texto: " + curto(linha.trim(), 80));
    });
  });
  if (nFalhas() === n0) ok(1, "nenhum placeholder de rascunho");

  /* ----------------------------------------------------------- 9. privacidade */
  n0 = nFalhas();
  linhas.forEach((linha, k) => {
    const achados = [];
    PROIBIDOS.forEach((pr) => {
      pr.re.lastIndex = 0;
      const m = pr.re.exec(linha);
      if (m) achados.push({ ini: m.index, fim: m.index + m[0].length, txt: m[0], nome: pr.nome, generico: !!pr.generico });
    });
    // o mesmo trecho casa com mais de uma regra (ex.: /home/<nome> e /home/<nome>/x): fica a regra
    // específica, não a genérica
    const sobreposto = (a, b) => a.ini < b.fim && b.ini < a.fim;
    achados
      .filter((a) => !achados.some((b) => b !== a && sobreposto(a, b) &&
        ((a.generico && !b.generico) || (a.generico === b.generico && b.fim - b.ini > a.fim - a.ini))))
      .forEach((a) => fal(k + 1, "dado da máquina real na página: \"" + curto(a.txt, 40) + "\" (" + a.nome +
        "; o guia usa só ana@notebook, /home/ana e America/Sao_Paulo)"));
  });
  if (nFalhas() === n0) ok(1, "privacidade ok (nada da máquina real)");

  /* ------------------------------------------------------------- 10. tamanho */
  const palavras = contarPalavras(textoVisivel(src));
  if (R.palavras && palavras < PALAVRAS_MIN)
    avi(1, "texto visível com " + palavras + " palavras (o guia pede " + PALAVRAS_MIN + "+; menos de 2.200 é reprovado na revisão)");

  return { itens: itens.sort((a, b) => a.linha - b.linha), palavras, caixas: caixas.length, tipo };
}

/* ============================================================== principal ==== */
function acharArquivo(p) {
  const cands = [p, path.join(RAIZ, p), path.join(RAIZ, path.basename(p))];
  return cands.find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
}

function main() {
  const motor = semSim ? { api: null, erro: "desligado por --sem-sim" } : carregarMotor(motorPedido);
  if (!semSim) {
    if (motor.api) {
      console.log("motor: " + motor.de + " (" + motor.como + ")" + (motor.duplo
        ? "  ** DUPLO DE TESTE" + (motorPedido ? " apontado em --motor" : ": tools/logica.js e assets/logicasim.js ainda não existem") +
          ": integração PENDENTE **" : ""));
      if (motor.duplo) console.log("       o duplo fala a gramática do GRAMATICA.md, mas NÃO é o motor do site: meta aprovada aqui precisa ser reconferida com o motor de verdade.");
      const falhas = autotesteMotor(motor);
      if (falhas.length) {
        console.log("autoteste do motor: FALHA");
        falhas.forEach((f) => console.log("  · " + f));
        console.log("  (as metas tendem a reprovar por culpa do motor, não da página)");
      } else console.log("autoteste do motor: ok (escreva/escreval, divisão real, para, leia)");
    } else console.log("motor ausente: " + motor.erro + " — as metas serão só avisadas (integração pendente)");
  }
  if (NIVEIS) console.log("NIVEIS: " + NIVEIS.size + " páginas em assets/site.js");
  console.log("");

  let totFalha = 0, totAviso = 0, totOk = 0, faltando = 0;
  const ruins = [];
  for (const p of paginas) {
    const arq = acharArquivo(p);
    console.log("== " + p);
    if (!arq) {
      console.log("  FALHA  página não encontrada (mandou o caminho certo?)");
      faltando++;
      ruins.push(p);
      continue;
    }
    let r;
    try {
      r = testarPagina(arq, motor);
    } catch (e) {
      console.log("  FALHA  erro do testador: " + (e && e.stack || e));
      totFalha++;
      ruins.push(p);
      continue;
    }
    const c = { ok: 0, FALHA: 0, aviso: 0 };
    for (const it of r.itens) {
      c[it.grav]++;
      if (quieto && it.grav === "ok") continue;
      console.log("  " + (it.grav + "      ").slice(0, 6) + " linha " + it.linha + ": " + String(it.msg).replace(/\n/g, "↵"));
    }
    console.log("  -> " + c.ok + " ok, " + c.FALHA + " FALHA, " + c.aviso + " aviso · " +
      r.caixas + " caixa(s) · " + r.palavras + " palavras · página de " + r.tipo);
    totOk += c.ok; totFalha += c.FALHA; totAviso += c.aviso;
    if (c.FALHA) ruins.push(p);
  }

  if (paginas.length > 1)
    console.log("\nTOTAL: " + paginas.length + " página(s), " + totOk + " ok, " + totFalha + " FALHA, " + totAviso + " aviso" +
      (ruins.length ? "\ncom FALHA: " + ruins.join(" ") : ""));
  else if (!quieto)
    console.log("");
  if (!semSim && motor.api && motor.duplo)
    console.log("· metas verificadas contra o DUPLO " + motor.de + ": a integração com tools/logica.js / assets/logicasim.js fica PENDENTE até eles existirem.");
  process.exitCode = faltando ? 2 : totFalha ? 1 : 0;
}

/* --------------------------------------------------------------- despacho final
   Modo filho (--motor-exec): roda UM programa e devolve o JSON do motor; o pai usa isto para dar
   prazo a cada programa, em vez de travar quando o leia/laço do leitor não termina. */
if (iExec >= 0) {
  modoMotorExec(process.argv[iExec + 1]).then(
    () => {},
    (e) => {
      process.stdout.write(MARCA + JSON.stringify({ falhou: true, erro: "erro do modo motor: " + (e && e.message || e) }) + "\n");
      process.exitCode = 2;
    }
  );
} else {
  main();
}
