'use strict';
const crypto = require('node:crypto');
function validInt(v,min=0,max=1000000){return Number.isInteger(v)&&v>=min&&v<=max;}
function validateEP(b){
 if(!b||typeof b!=='object'||Array.isArray(b)) throw new TypeError('Dados inválidos.');
 if(!validInt(b.pontos,0,1000000)) throw new TypeError('Pontuação inválida.');
 if(!validInt(b.nivel,1,1000)) throw new TypeError('Nível inválido.');
 if(!validInt(b.combo_max,0,100000)) throw new TypeError('Combo inválido.');
 if(!validInt(b.acertos,0,100000)) throw new TypeError('Quantidade de acertos inválida.');
 if(!['finito','infinito'].includes(b.modo)) throw new TypeError('Modo inválido.');
 if(!['facil','medio','dificil'].includes(b.dificuldade)) throw new TypeError('Dificuldade inválida.');
 if(typeof b.venceu!=='boolean') throw new TypeError('Campo venceu deve ser booleano.');
 for(const k of ['erros','duracao_seg']) if(b[k]!==undefined&&b[k]!==null&&!validInt(b[k],0,k==='erros'?100000:86400)) throw new TypeError(`${k} inválido.`);
 return {pontos:b.pontos,nivel:b.nivel,combo_max:b.combo_max,acertos:b.acertos,modo:b.modo,dificuldade:b.dificuldade,venceu:b.venceu,erros:b.erros??null,duracao_seg:b.duracao_seg??null};
}
function sha256(v){return crypto.createHash('sha256').update(String(v)).digest('hex');}
module.exports={validInt,validateEP,sha256};
