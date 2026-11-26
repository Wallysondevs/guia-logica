#!/usr/bin/env node
/* tools/empacotar.js — leva o motor de tools/logica.js para assets/logicasim.js.
 *
 * O site carrega UM arquivo (assets/logicasim.js), e o motor de referência fica em
 * tools/logica.js. Para não ter duas verdades, o bloco entre as marcas
 *
 *     /* == MOTOR-INICIO == *\/
 *     ... o motor ...
 *     /* == MOTOR-FIM == *\/
 *
 * de tools/logica.js é copiado, inteiro e sem alteração, para o mesmo lugar em
 * assets/logicasim.js.
 *
 *   node tools/empacotar.js            regrava o bloco (e diz se mudou alguma coisa)
 *   node tools/empacotar.js --checar   não escreve: só diz se está igual (código 1 se não)
 *
 * Sempre que mexer em tools/logica.js, rode `node tools/empacotar.js`.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const RAIZ = path.join(__dirname, "..");
const ORIGEM = path.join(RAIZ, "tools", "logica.js");
const DESTINO = path.join(RAIZ, "assets", "logicasim.js");
const INICIO = "/* == MOTOR-INICIO == */";
const FIM = "/* == MOTOR-FIM == */";

function extrairBloco(texto, arquivo) {
  const i = texto.indexOf(INICIO);
  const f = texto.indexOf(FIM);
  if (i < 0 || f < 0 || f < i) {
    throw new Error(arquivo + ": não achei as marcas MOTOR-INICIO / MOTOR-FIM");
  }
  return texto.slice(i, f + FIM.length);
}

function main(argv) {
  const checar = argv.indexOf("--checar") >= 0;
  const origem = fs.readFileSync(ORIGEM, "utf8");
  const bloco = extrairBloco(origem, "tools/logica.js");
  const destino = fs.readFileSync(DESTINO, "utf8");
  const atual = extrairBloco(destino, "assets/logicasim.js");

  if (atual === bloco) {
    console.log("empacotar: assets/logicasim.js já está igual a tools/logica.js (" + bloco.split("\n").length + " linhas de motor).");
    return 0;
  }
  if (checar) {
    console.error("empacotar: assets/logicasim.js está DIFERENTE de tools/logica.js.");
    console.error("            rode: node tools/empacotar.js");
    return 1;
  }
  const novo = destino.slice(0, destino.indexOf(INICIO)) + bloco + destino.slice(destino.indexOf(FIM) + FIM.length);
  fs.writeFileSync(DESTINO, novo, "utf8");
  console.log("empacotar: motor copiado para assets/logicasim.js (" + bloco.split("\n").length + " linhas).");
  return 0;
}

process.exitCode = main(process.argv.slice(2));
