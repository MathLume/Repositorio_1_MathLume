'use strict';
/* ==========================================================
   MathLume — preços da loja (em Lumes), conferidos no SERVIDOR.

   O navegador só diz "quero comprar o item X"; quem decide quanto
   custa é esta tabela. Assim ninguém compra mais barato mexendo
   no JavaScript da página.

   ⚠ Ao mudar um preço em Frontend/JS/mathlume-dados.js, mude aqui
     também (os dois precisam ser iguais).
   ========================================================== */
module.exports = {
  fundos:    { espaco: 0, cidade: 300, floresta: 250, oceano: 300 },
  blocos:    { meteoro: 0, basquete: 150, volei: 150, futebol: 150, tenis: 150, beisebol: 150 },
  explosoes: { confete: 0, ketchup: 200, fantasmas: 250, naves: 300, moedas: 200 },
  boosters:  { vidas: 120, pontos: 150, chance: 200 },
  temas:     { espaco: 0, oceano: 250, halloween: 250, floresta: 250, cidade: 250 }
};
