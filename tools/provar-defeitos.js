#!/usr/bin/env node
/* provar-defeitos.js — prova que os verificadores REPROVAM. Node puro: só builtins.
 *
 *   node tools/provar-defeitos.js                 (roda a prova inteira; precisa do Chromium)
 *   node tools/provar-defeitos.js --sem-navegador (só as checagens de tools/testar-missoes.js)
 *
 * Ele copia o guia para uma pasta temporária (o repositório NÃO é tocado), confere que a página-ouro
 * passa limpa e depois injeta UM DEFEITO POR VEZ, exigindo que o verificador reprove com a mensagem
 * certa e volte a aprovar quando o defeito sai. Se algum defeito passar batido, a prova FALHA.
 *
 * Código de saída: 0 = todos os defeitos foram pegos; 1 = algum passou batido; 2 = a prova quebrou.
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");

const RAIZ = path.join(__dirname, "..");
const PAGINA = "tools/pagina-teste.html";
const semNavegador = process.argv.includes("--sem-navegador");

function copiarGuia() {
  const destino = fs.mkdtempSync(path.join(os.tmpdir(), "guia-logica-prova-"));
  fs.cpSync(RAIZ, destino, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(RAIZ, src);
      return !/^\.git($|\/)/.test(rel) && !/^node_modules($|\/)/.test(rel);
    }
  });
  return destino;
}

function rodar(script, argumentos, opcoes) {
  const r = cp.spawnSync(process.execPath, [path.join(opcoes.dir, "tools", script)].concat(argumentos), {
    cwd: opcoes.dir,
    encoding: "utf8",
    timeout: opcoes.tempo || 180000,
    env: Object.assign({}, process.env, {
      NODE_PATH: process.env.NODE_PATH || path.join(os.homedir(), "guia-react", "node_modules")
    })
  });
  return {
    codigo: r.status === null ? 124 : r.status,
    saida: String(r.stdout || "") + String(r.stderr || "")
  };
}

const resultados = [];
function registrar(nome, certo, detalhe) {
  resultados.push({ nome, certo, detalhe });
  console.log((certo ? "  [PEGOU]         " : "  [PASSOU BATIDO] ") + nome);
  (detalhe || "").split("\n").filter(Boolean).slice(0, 5).forEach((l) => console.log("        " + l));
}

/* linhas de FALHA de verdade (o resumo "-> 0 FALHA" não conta) */
function falhasDe(saida) {
  return saida.split("\n").filter((l) => /^ {2}FALHA\s+linha/.test(l)).map((l) => l.trim());
}

function injetar(arquivo, antesDe, texto) {
  const original = fs.readFileSync(arquivo, "utf8");
  const i = original.indexOf(antesDe);
  if (i < 0) throw new Error("marcador não encontrado: " + antesDe);
  fs.writeFileSync(arquivo, original.slice(0, i) + texto + "\n" + original.slice(i), "utf8");
  return original;
}
function trocar(arquivo, de, para) {
  const original = fs.readFileSync(arquivo, "utf8");
  if (original.indexOf(de) < 0) throw new Error("trecho não encontrado para trocar: " + de.slice(0, 60));
  fs.writeFileSync(arquivo, original.replace(de, para), "utf8");
  return original;
}

function main() {
  const dir = copiarGuia();
  console.log("cópia de trabalho: " + dir.replace(os.homedir(), "~"));
  console.log("");
  const pagina = path.join(dir, PAGINA);

  /* ---------------------------------------------------- 0. o caso limpo */
  console.log("0. caso-base (a página-ouro tem de PASSAR limpa)");
  const limpo = rodar("testar-missoes.js", [PAGINA, "-q"], { dir });
  registrar("página-ouro sem defeito -> testar-missoes aprova (0 FALHA)",
    limpo.codigo === 0 && falhasDe(limpo.saida).length === 0,
    limpo.codigo === 0 ? "" : falhasDe(limpo.saida).join("\n"));

  if (!semNavegador) {
    const navLimpo = rodar("testar-navegador.js", [PAGINA], { dir });
    registrar("página-ouro sem defeito -> testar-navegador aprova (Chromium, 144 links, 3 caixas)",
      navLimpo.codigo === 0, navLimpo.codigo === 0 ? "" : navLimpo.saida.split("\n").slice(-9).join("\n"));
  }
  console.log("");

  /* ------------------------------------------------- 1. link para 404 */
  console.log("1. defeito: link interno para página que não existe");
  let original = injetar(pagina, "<h2>6. Referência rápida</h2>",
    '<p>Antes de seguir, veja <a href="aula-que-nao-existe.html">a aula de laços</a>.</p>');
  let r = rodar("testar-missoes.js", [PAGINA, "-q"], { dir });
  let falhas = falhasDe(r.saida);
  registrar("link 404 reprovado (e o link fora da NIVEIS também)",
    r.codigo === 1 &&
    falhas.some((l) => /aula-que-nao-existe\.html.*NÃO existe no disco/.test(l)) &&
    falhas.some((l) => /aula-que-nao-existe\.html.*NIVEIS/.test(l)),
    falhas.join("\n"));
  fs.writeFileSync(pagina, original, "utf8");

  /* ------------------------------------------------ 2. placeholder */
  console.log("2. defeito: placeholder de rascunho no texto");
  original = injetar(pagina, "<h2>6. Referência rápida</h2>",
    "<p>PREENCHER com um exemplo de troca de variáveis.</p>");
  r = rodar("testar-missoes.js", [PAGINA, "-q"], { dir });
  falhas = falhasDe(r.saida);
  registrar("placeholder PREENCHER reprovado",
    r.codigo === 1 && falhas.some((l) => /placeholder de rascunho "PREENCHER"/.test(l)),
    falhas.join("\n"));
  fs.writeFileSync(pagina, original, "utf8");

  /* --------------------------------------------- 3. meta impossível */
  console.log("3. defeito: meta que a solução não cumpre (impossível)");
  original = trocar(pagina, 'data-goal="out:a = 2 e b = 1"', 'data-goal="out:isto nunca aparece na saída"');
  r = rodar("testar-missoes.js", [PAGINA, "-q"], { dir });
  falhas = falhasDe(r.saida);
  registrar("meta impossível reprovada (a solução não cumpre)",
    r.codigo === 1 && falhas.some((l) => /a SOLUÇÃO não cumpre "out:isto nunca aparece na saída"/.test(l)),
    falhas.join("\n"));
  fs.writeFileSync(pagina, original, "utf8");

  /* ------------------------------- 4. missão que o inicial já cumpre */
  console.log("4. defeito: missão que o código inicial já cumpre");
  original = trocar(pagina,
    '<pre class="script" data-file="troca.alg">a = 1\nb = 2\nescreval("a = ", a, " e b = ", b)</pre>',
    '<pre class="script" data-file="troca.alg">a = 2\nb = 1\nescreval("a = ", a, " e b = ", b)</pre>');
  r = rodar("testar-missoes.js", [PAGINA, "-q"], { dir });
  falhas = falhasDe(r.saida);
  registrar("código inicial cumprindo a meta reprovado",
    r.codigo === 1 && falhas.some((l) => /o código INICIAL já cumpre a meta/.test(l)),
    falhas.join("\n"));
  fs.writeFileSync(pagina, original, "utf8");

  /* ------------------------------------------- 5. palavra da VPS */
  console.log("5. defeito: dado da máquina real na página");
  original = injetar(pagina, "<h2>Resumo</h2>", "<p>Testado na pasta /home/" + "alguem" + "/projetos.</p>");
  r = rodar("testar-missoes.js", [PAGINA, "-q"], { dir });
  falhas = falhasDe(r.saida);
  registrar("pasta pessoal de outra pessoa reprovada (privacidade)",
    r.codigo === 1 && falhas.some((l) => /dado da máquina real/.test(l)),
    falhas.join("\n"));
  fs.writeFileSync(pagina, original, "utf8");

  /* -------------------------- 6. link existe mas está fora da NIVEIS */
  console.log("6. defeito: link para arquivo que existe mas não está na NIVEIS");
  original = injetar(pagina, "<h2>6. Referência rápida</h2>",
    '<p>Rascunho: <a href="tools/pagina-teste.html">esta mesma página</a>.</p>');
  r = rodar("testar-missoes.js", [PAGINA, "-q"], { dir });
  falhas = falhasDe(r.saida);
  registrar("link fora da NIVEIS reprovado (sem acusar 404, porque o arquivo existe)",
    r.codigo === 1 &&
    falhas.some((l) => /tools\/pagina-teste\.html.*não está na NIVEIS/.test(l)) &&
    !falhas.some((l) => /tools\/pagina-teste\.html.*NÃO existe/.test(l)),
    falhas.join("\n"));
  fs.writeFileSync(pagina, original, "utf8");

  /* ------------------------------------ 7. recurso 404 no navegador */
  if (!semNavegador) {
    console.log("7. defeito: imagem que não existe (o navegador pede e toma 404)");
    original = injetar(pagina, "<h2>6. Referência rápida</h2>",
      '<p><img src="assets/imagem-que-nao-existe.png" alt="teste"></p>');
    const nav = rodar("testar-navegador.js", [PAGINA], { dir });
    registrar("recurso 404 reprovado pelo testar-navegador",
      nav.codigo === 1 && /HTTP 404: assets\/imagem-que-nao-existe\.png/.test(nav.saida),
      nav.saida.split("\n").filter((l) => /HTTP 404|✗/.test(l)).join("\n"));
    fs.writeFileSync(pagina, original, "utf8");

    /* ------------------------- 8. motor do navegador ausente */
    console.log("8. defeito: o motor do navegador não existe (integração pendente não passa)");
    const motorNav = path.join(dir, "assets", "logicasim.js");
    const guardado = path.join(dir, "assets", "logicasim.js.guardado");
    fs.renameSync(motorNav, guardado);
    const navSemMotor = rodar("testar-navegador.js", [PAGINA], { dir });
    fs.renameSync(guardado, motorNav);
    registrar("sem assets/logicasim.js o navegador reprova (não passa por cima)",
      navSemMotor.codigo === 1 &&
      /o motor não carregou: window\.__logicasim não existe/.test(navSemMotor.saida) &&
      /HTTP 404: assets\/logicasim\.js/.test(navSemMotor.saida),
      navSemMotor.saida.split("\n").filter((l) => /motor não carregou|HTTP 404|✗/.test(l)).join("\n"));
  }

  /* ------------------------------------------ 9. a opção --sem-sim */
  console.log("9. contrato das opções: --sem-sim não roda as metas");
  const semSim = rodar("testar-missoes.js", ["--sem-sim", "-q", PAGINA], { dir });
  registrar("--sem-sim aprova a página e avisa que as metas não foram verificadas",
    semSim.codigo === 0 && /metas não verificadas \(--sem-sim\)/.test(semSim.saida) && falhasDe(semSim.saida).length === 0,
    semSim.saida.split("\n").filter((l) => /--sem-sim|FALHA/.test(l)).join("\n"));

  /* ------------------------------------ 10. volta a passar depois de limpar */
  console.log("");
  const depois = rodar("testar-missoes.js", [PAGINA, "-q"], { dir });
  registrar("com os defeitos removidos, tudo volta a passar (0 FALHA)",
    depois.codigo === 0 && falhasDe(depois.saida).length === 0, falhasDe(depois.saida).join("\n"));

  const ruins = resultados.filter((x) => !x.certo);
  console.log("");
  console.log("PROVA: " + (resultados.length - ruins.length) + "/" + resultados.length + " casos" +
    (ruins.length ? " — NÃO PEGOU: " + ruins.map((x) => x.nome).join(" | ") : " — todos os defeitos foram pegos"));
  console.log("cópia da prova: " + dir + "  (apague quando quiser)");
  process.exitCode = ruins.length ? 1 : 0;
}

try {
  main();
} catch (e) {
  console.error("a prova em si quebrou: " + (e && e.stack || e));
  process.exitCode = 2;
}
