'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const createAi=require('../ai');
test('CryAI usa 123 registros propios de PostgreSQL, no los 34 del navegador',async()=>{
 let payload;
 const rows=Array.from({length:123},(_,i)=>({placa:String(i),sexo:i<80?'macho':'hembra',total:123,machos:80,hembras:43}));
 const ai=createAi({env:{GEMINI_API_KEY:'test'},pool:{query:async(sql,args)=>{assert.match(sql,/WHERE e.usuario_id=\$1/);assert.equal(args[0],'owner');return {rows};}},fetch:async(url,opts)=>{payload=JSON.parse(opts.body);return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'123'}]}}]})};}});
 await ai.ask({question:'Cuántos ejemplares tengo',birds:Array.from({length:34},()=>({placa:'fake'}))},'owner');
 const context=payload.systemInstruction.parts[0].text;
 assert.match(context,/"total":123/);
 assert.match(context,/"registrosEnContexto":123/);
 assert.doesNotMatch(context,/"placa":"fake"/);
});
test('sin identidad no consulta PostgreSQL',async()=>{
 const ai=createAi({env:{GEMINI_API_KEY:'test'},pool:{query:async()=>{throw Error('no debe consultar');}}});
 await assert.rejects(ai.ask({question:'Cuántos ejemplares tengo'}),{status:401});
});
