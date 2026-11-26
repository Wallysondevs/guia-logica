#!/usr/bin/env node
/* testar-navegador.js — abre as páginas do Guia Lógica num Chromium headless e confere o que o
 * leitor vê. Sobe um servidor HTTP estático próprio em 127.0.0.1 (porta livre; morre com o
 * script), porque em file:// o localStorage e os caminhos relativos do site não se comportam
 * como no GitHub Pages.
 *
 *   node tools/testar-navegador.js pagina.html [outra.html …]
 *   node tools/testar-navegador.js --todas          todas as .html da raiz + tools/pagina-teste.html
 *   -q                                              mostra só as páginas com problema (e o resumo)
 *   --fotos DIR                                      salva um print de página inteira (claro e escuro)
 *   --sem-sim                                        não clica nas caixas .trylogica
 *
 * Em cada página (1280 px e depois 375 px):
 *   - erro de JS, de console, de requisição ou HTTP >= 400 = problema;
 *   - o menu lateral tem de ter os 144 links da NIVEIS de assets/site.js;
 *   - DOIS .pager, e nas páginas da NIVEIS eles têm de estar preenchidos (Anterior/Próximo);
 *   - um só <h1>;
 *   - cada .trylogica montada: .try-run existe; com data-goal, .try-check também; o motor
 *     (window.__logicasim) carregou; caixa com data-entrada mostra o painel da entrada;
 *   - clica em TODOS os .try-run e .try-check: Rodar tem de repintar a saída; Verificar missão tem
 *     de dar retorno visível E o código INICIAL não pode estar "cumprido" (a caixa não pede nada);
 *   - em 375 px, a página não pode rolar na horizontal.
 *
 * Dependências (as da VPS, não ficam no repositório):
 *   puppeteer-core em $PUPPETEER_DIR, no $NODE_PATH ou em ~/guia-react/node_modules;
 *   Chromium em $CHROMIUM, $PUPPETEER_EXECUTABLE_PATH ou em ~/.cache/puppeteer/chrome/VERSÃO/chrome-linux64/chrome.
 *
 * Código de saída: 0 = tudo ok; 1 = alguma página com problema; 2 = uso errado / sem navegador.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const http = require("http");
const os = require("os");

const RAIZ = path.join(__dirname, "..");
const PAGINA_INTERNA = "tools/pagina-teste.html";
const CAIXA = "trylogica";
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/* --------------------------------------------------------------- argumentos */
const args = process.argv.slice(2);
let quieto = false, fotos = null, semSim = false;
const paginas = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--todas") {
    fs.readdirSync(RAIZ).filter((f) => /\.html$/i.test(f)).sort().forEach((f) => paginas.push(f));
    if (fs.existsSync(path.join(RAIZ, PAGINA_INTERNA))) paginas.push(PAGINA_INTERNA);
  } else if (a === "-q" || a === "--quieto") quieto = true;
  else if (a === "--sem-sim") semSim = true;
  else if (a === "--fotos") fotos = path.resolve(args[++i] || "fotos");
  else if (a === "-h" || a === "--help") uso(0);
  else if (a.charAt(0) === "-") { console.error("opção desconhecida: " + a); uso(2); }
  else paginas.push(fs.existsSync(path.join(RAIZ, a)) ? a : path.basename(a));
}
function uso(cod) {
  console.error("uso: node tools/testar-navegador.js [--todas] [-q] [--sem-sim] [--fotos DIR] pagina.html [outra.html…]");
  process.exit(cod);
}
if (!paginas.length) uso(2);
if (fotos) fs.mkdirSync(fotos, { recursive: true });

/* ------------------------------------------------------------ o que esperar */
function paginasDaNiveis() {
  const arq = path.join(RAIZ, "assets/site.js");
  if (!fs.existsSync(arq)) return null;
  const js = fs.readFileSync(arq, "utf8");
  const ini = js.indexOf("var NIVEIS");
  if (ini < 0) return null;
  const fim = js.indexOf("\n];", ini);
  const set = new Set();
  for (const m of js.slice(ini, fim < 0 ? js.length : fim).matchAll(/\[\s*"([^"]+\.html)"/g)) set.add(m[1]);
  return set.size ? set : null;
}
const NIVEIS = paginasDaNiveis();
const ESPERADO_MENU = NIVEIS ? NIVEIS.size : 144;

/* -------------------------------------------------------- puppeteer e chrome */
function acharPuppeteer() {
  const cands = [];
  if (process.env.PUPPETEER_DIR) cands.push(process.env.PUPPETEER_DIR);
  for (const d of String(process.env.NODE_PATH || "").split(path.delimiter).filter(Boolean)) {
    cands.push(path.join(d, "puppeteer-core"), d);
  }
  cands.push(path.join(os.homedir(), "guia-react", "node_modules", "puppeteer-core"));
  for (const c of cands) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isDirectory()) {
        const mod = require(c.endsWith("puppeteer-core") ? c : path.join(c, "puppeteer-core"));
        if (mod && mod.launch) return { mod, de: c };
      }
    } catch (e) { /* tenta o próximo */ }
  }
  try {
    const mod = require("puppeteer-core");
    return { mod, de: 'require("puppeteer-core")' };
  } catch (e) { return null; }
}
function acharChrome() {
  const doEnv = process.env.CHROMIUM || process.env.PUPPETEER_EXECUTABLE_PATH;
  if (doEnv && fs.existsSync(doEnv)) return doEnv;
  const cache = path.join(os.homedir(), ".cache", "puppeteer", "chrome");
  if (fs.existsSync(cache)) {
    const versoes = fs.readdirSync(cache).filter((v) => /^linux-\d/.test(v)).sort().reverse();
    for (const v of versoes) {
      for (const nome of ["chrome-linux64/chrome", "chrome-linux/chrome"]) {
        const exe = path.join(cache, v, nome);
        if (fs.existsSync(exe)) return exe;
      }
    }
  }
  for (const c of ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/chrome"]) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

/* ------------------------------------------------------ servidor estático */
const TIPOS = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".json": "application/json", ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8",
  ".alg": "text/plain; charset=utf-8"
};
function servidor() {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const arq = path.join(RAIZ, path.normalize(p).replace(/^(\.\.[/\\])+/, ""));
    if (!arq.startsWith(RAIZ) || !fs.existsSync(arq) || !fs.statSync(arq).isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("404");
      return;
    }
    res.writeHead(200, { "Content-Type": TIPOS[path.extname(arq)] || "application/octet-stream", "Cache-Control": "max-age=60" });
    fs.createReadStream(arq).pipe(res);
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok(srv)));
}

/* ---------------------------------------------------------- uma página ==== */
const curto = (s, n = 100) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};

/* conta mutações dentro de cada caixa: assim "Rodar" e "Verificar" podem ser conferidos mesmo
   quando a saída repintada é igual à de antes (as caixas já rodam sozinhas ao montar). */
async function observarCaixas(pg) {
  await pg.evaluate((classe) => {
    window.__muta = [];
    document.querySelectorAll("." + classe).forEach((box, i) => {
      window.__muta[i] = 0;
      try {
        const mo = new MutationObserver((recs) => { window.__muta[i] += recs.length; });
        mo.observe(box, { childList: true, subtree: true, characterData: true, attributes: true });
      } catch (e) { /* navegador sem MutationObserver: a checagem de texto cobre */ }
    });
  }, CAIXA);
}

async function testarPagina(nav, base, pagina) {
  const pg = await nav.newPage();
  const problemas = [], notas = [], erros = [];
  await pg.setViewport({ width: 1280, height: 900 });
  pg.on("pageerror", (e) => erros.push("JS: " + String(e.message).split("\n")[0]));
  pg.on("console", (m) => {
    if (m.type() === "error" && !/favicon|Failed to load resource/i.test(m.text())) erros.push("console: " + m.text());
  });
  pg.on("requestfailed", (r) => {
    if (!/favicon/.test(r.url())) erros.push("não carregou: " + r.url().replace(base, "") + " (" + ((r.failure() || {}).errorText || "?") + ")");
  });
  pg.on("response", (r) => {
    if (r.status() >= 400 && !/favicon/.test(r.url())) erros.push("HTTP " + r.status() + ": " + r.url().replace(base, ""));
  });
  pg.on("dialog", (d) => { erros.push("diálogo inesperado: " + d.message()); d.dismiss().catch(() => {}); });

  try {
    const t0 = Date.now();
    await pg.goto(base + encodeURI(pagina), { waitUntil: "load", timeout: 30000 });

    // menu da NIVEIS montado pelo assets/site.js
    const menuOk = await pg
      .waitForFunction((n) => document.querySelectorAll(".sidebar a").length >= n, { timeout: 10000 }, ESPERADO_MENU)
      .then(() => true, () => false);
    const info = await pg.evaluate((classe) => {
      const caixas = Array.from(document.querySelectorAll("." + classe));
      return {
        menu: document.querySelectorAll(".sidebar a").length,
        h1: document.querySelectorAll("h1").length,
        pagers: document.querySelectorAll(".pager").length,
        pagerLinks: Array.from(document.querySelectorAll(".pager")).map((p) => p.querySelectorAll("a").length),
        caixas: caixas.length,
        montadas: caixas.filter((c) => c.querySelector(".try-run")).length,
        comMeta: caixas.filter((c) => (c.getAttribute("data-goal") || "").trim()).length,
        comCheck: caixas.filter((c) => c.querySelector(".try-check")).length,
        comEntrada: caixas.filter((c) => (c.getAttribute("data-entrada") || "").trim()).length,
        entradaVisivel: caixas.filter((c) => {
          const p = c.querySelector(".try-entrada");
          return !!p && !p.hidden && p.querySelectorAll("li").length > 0;
        }).length,
        sim: typeof window.__logicasim !== "undefined",
        titulo: document.title
      };
    }, CAIXA);

    if (!menuOk || info.menu !== ESPERADO_MENU)
      problemas.push("menu lateral com " + info.menu + " link(s) (esperado " + ESPERADO_MENU + " da NIVEIS: o assets/site.js monta o menu)");
    if (info.h1 !== 1) problemas.push(info.h1 + " <h1> na página (um só)");
    if (info.pagers !== 2) problemas.push(info.pagers + " .pager na página (são DOIS: topo e fim do .content)");
    else if (NIVEIS && NIVEIS.has(pagina) && info.pagerLinks.every((n) => n === 0))
      problemas.push("os dois .pager estão vazios (a página está na NIVEIS? o Anterior/Próximo vem do site.js)");
    else if (NIVEIS && !NIVEIS.has(pagina) && info.pagerLinks.every((n) => n === 0))
      notas.push("página fora da NIVEIS: os pagers ficam vazios de propósito");

    // o motor das caixas Experimente
    if (info.caixas && !semSim) {
      if (!info.sim)
        problemas.push("o motor não carregou: window.__logicasim não existe (assets/logicasim.js veio pelo site.js?)");
      else if (info.montadas !== info.caixas)
        problemas.push("caixas ." + CAIXA + " montadas: " + info.montadas + "/" + info.caixas +
          " (sem .try-run — o assets/logicasim.js ainda não monta esta caixa)");
      if (info.comMeta && info.comCheck !== info.comMeta)
        problemas.push("caixas com data-goal sem .try-check: " + info.comCheck + "/" + info.comMeta);
      if (info.comEntrada && info.entradaVisivel !== info.comEntrada)
        problemas.push("caixas com data-entrada sem o painel da entrada visível: " + info.entradaVisivel + "/" + info.comEntrada +
          " (o leia não teria de onde ler)");
    }

    // clica em TODOS os .try-run e .try-check
    let rodadas = 0, verificadas = 0, cumpridasNoInicial = 0;
    const caixas = semSim ? [] : await pg.$$("." + CAIXA);
    if (caixas.length) await observarCaixas(pg);
    for (let i = 0; i < caixas.length; i++) {
      const botaoRun = await caixas[i].$(".try-run");
      if (!botaoRun) continue;                       // caixa sem botão já foi reprovada acima
      const temCheck = !!(await caixas[i].$(".try-check"));

      const antesRun = await pg.evaluate((i) => window.__muta[i], i);
      await botaoRun.click();
      const repintou = await pg
        .waitForFunction((i, antes) => window.__muta[i] > antes, { timeout: 10000 }, i, antesRun)
        .then(() => true, () => false);
      const saida = await pg.evaluate((i, classe) => {
        const b = document.querySelectorAll("." + classe)[i];
        const out = b.querySelector(".try-out, .try-result, pre.out");
        return out ? out.textContent.trim() : "";
      }, i, CAIXA);
      if (!repintou && !saida) problemas.push("caixa " + (i + 1) + ": Rodar não repintou a saída em 10 s");
      else rodadas++;

      if (temCheck) {
        const antesCheck = await pg.evaluate((i, classe) => {
          const b = document.querySelectorAll("." + classe)[i];
          const chk = b.querySelector(".try-check");
          const status = b.querySelector(".try-status");
          return [chk ? chk.textContent + "|" + chk.className : "", status ? status.textContent : ""].join("#");
        }, i, CAIXA);
        const antesMut = await pg.evaluate((i) => window.__muta[i], i);
        const botaoCheck = await caixas[i].$(".try-check");
        if (botaoCheck) await botaoCheck.click();
        const mudou = await pg
          .waitForFunction((i, antes, classe) => {
            if (window.__muta[i] > antes) return true;
            const b = document.querySelectorAll("." + classe)[i];
            const chk = b.querySelector(".try-check");
            const status = b.querySelector(".try-status");
            const agora = [chk ? chk.textContent + "|" + chk.className : "", status ? status.textContent : ""].join("#");
            return agora !== antes;
          }, { timeout: 5000 }, i, antesMut, CAIXA)
          .then(() => true, () => false);
        const depois = await pg.evaluate((i, classe) => {
          const b = document.querySelectorAll("." + classe)[i];
          const chk = b.querySelector(".try-check");
          const status = b.querySelector(".try-status");
          return { chk: chk ? chk.textContent : "", status: status ? status.textContent : "" };
        }, i, CAIXA);
        if (!mudou) problemas.push("caixa " + (i + 1) + ': "Verificar missão" não deu retorno visível (nem texto, nem classe, nem saída)');
        else {
          verificadas++;
          const feedback = (depois.chk || "") + " " + (depois.status || "");
          if (/cumprid/i.test(feedback)) {
            cumpridasNoInicial++;
            problemas.push("caixa " + (i + 1) + ': "Verificar missão" diz "' + curto(depois.chk || depois.status, 40) +
              '" no código INICIAL — a missão não pede nada (o inicial tem de falhar a meta)');
          } else if (!depois.status && !/ainda|falh|falta/i.test(depois.chk || "")) {
            problemas.push("caixa " + (i + 1) + ": Verificar não explicou o que falta (retorno: \"" + curto(feedback, 60) + "\")");
          }
        }
      }
    }

    if (fotos) {
      const nomeArq = path.basename(pagina).replace(/\.html?$/i, "");
      await pg.evaluate(() => window.scrollTo(0, 0));
      await pg.screenshot({ path: path.join(fotos, nomeArq + ".png"), fullPage: true });
      await pg.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
      await dormir(60);
      await pg.screenshot({ path: path.join(fotos, nomeArq + "-escuro.png"), fullPage: true });
      await pg.evaluate(() => document.documentElement.removeAttribute("data-theme"));
    }

    // celular: 375 px, sem rolagem horizontal
    await pg.setViewport({ width: 375, height: 812 });
    await dormir(150);
    const celular = await pg.evaluate(() => {
      const de = document.documentElement;
      const largos = Array.from(document.querySelectorAll("body *")).filter((e) => {
        const b = e.getBoundingClientRect();
        return b.width > 0 && b.right > window.innerWidth + 1;
      }).slice(0, 3).map((e) => {
        const cls = typeof e.className === "string" && e.className ? "." + e.className.split(/\s+/)[0] : "";
        return e.tagName.toLowerCase() + cls;
      });
      return { rolagem: de.scrollWidth, janela: window.innerWidth, largos };
    });
    if (celular.rolagem > celular.janela + 1)
      problemas.push("rolagem horizontal em 375 px: a página mede " + celular.rolagem + " px (janela " + celular.janela +
        " px)" + (celular.largos.length ? " — passam da borda: " + celular.largos.join(", ") : ""));

    // os erros de console/página entram como problema
    erros.slice(0, 6).forEach((e) => problemas.push(e));
    if (erros.length > 6) problemas.push("(+ " + (erros.length - 6) + " erro(s) de console/página)");

    notas.push("caixas=" + info.montadas + "/" + info.caixas + (semSim ? " (--sem-sim)" : "") + ", Rodar " + rodadas +
      ", Verificar " + verificadas + "/" + info.comMeta +
      ", menu=" + info.menu + "/" + ESPERADO_MENU + ", 375 px " + (celular.rolagem > celular.janela + 1 ? "ROLANDO" : "ok"));
    return { problemas, notas, info, ms: Date.now() - t0 };
  } finally {
    await pg.close();
  }
}

/* ------------------------------------------------------------- principal */
(async () => {
  const pup = acharPuppeteer();
  if (!pup) {
    console.error("não achei o puppeteer-core (use NODE_PATH=/caminho/node_modules ou PUPPETEER_DIR=...)");
    process.exit(2);
  }
  const chrome = acharChrome();
  if (!chrome) {
    console.error("não achei o Chromium (use CHROMIUM=/caminho/do/chrome)");
    process.exit(2);
  }
  const srv = await servidor();
  const base = "http://127.0.0.1:" + srv.address().port + "/";
  const nav = await pup.mod.launch({
    executablePath: chrome,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars"]
  });
  console.log("chromium: " + chrome);
  console.log("puppeteer-core: " + pup.de);
  console.log("menu esperado: " + ESPERADO_MENU + " links (NIVEIS de assets/site.js)");
  console.log("");

  let ruins = 0;
  const comProblema = [];
  try {
    for (const p of paginas) {
      if (!fs.existsSync(path.join(RAIZ, p))) {
        console.log("✗ " + p + "  página não existe");
        ruins++;
        comProblema.push(p);
        continue;
      }
      const t0 = Date.now();
      let r;
      try {
        r = await testarPagina(nav, base, p);
      } catch (e) {
        r = { problemas: ["o teste quebrou: " + curto(e && e.message || e)], notas: [], info: {}, ms: Date.now() - t0 };
      }
      const ruim = r.problemas.length > 0;
      if (ruim) { ruins++; comProblema.push(p); }
      if (ruim || !quieto) {
        const i = r.info || {};
        console.log((ruim ? "✗ " : "✓ ") + p + "  menu=" + (i.menu ?? "?") + "/" + ESPERADO_MENU +
          "  caixas=" + (i.montadas ?? "?") + "/" + (i.caixas ?? "?") +
          "  (" + (r.ms / 1000).toFixed(1) + " s)");
        r.problemas.forEach((x) => console.log("    " + x));
        r.notas.forEach((x) => console.log("    · " + x));
      }
    }
  } finally {
    await nav.close();
    srv.close();
  }

  // o inventário da NIVEIS x o disco (aula escrita ou não) — informativo, não reprova
  if (NIVEIS) {
    const faltam = [...NIVEIS].filter((h) => !fs.existsSync(path.join(RAIZ, h)));
    if (faltam.length)
      console.log("\n· " + faltam.length + " página(s) da NIVEIS ainda sem arquivo (aulas por escrever): " +
        faltam.slice(0, 4).join(", ") + (faltam.length > 4 ? ", …" : ""));
  }
  console.log("\n" + paginas.length + " página(s), " + ruins + " com problema" +
    (fotos ? "; prints em " + fotos : "") + (comProblema.length ? "\ncom problema: " + comProblema.join(" ") : ""));
  process.exitCode = ruins ? 1 : 0;
})().catch((e) => {
  console.error("erro do testador: " + (e && e.stack || e));
  process.exit(1);
});
