'use strict';
function resolveParty(hp,a,moves){
 const alive=hp.map((h,i)=>h>0?i:-1).filter(i=>i>=0);
 if(alive.length<2||!alive.includes(a)||alive.some(i=>![1,2,3].includes(moves[i])))throw Error('Invalid party round');
 const next=hp.slice(),attack=moves[a],def=alive.filter(i=>i!==a),hits=def.filter(i=>moves[i]===attack),miss=def.filter(i=>moves[i]!==attack),n=def.length;
 let extra=false,heal=0,retaliation=0;
 if(attack===1){
  heal=Math.ceil(2*miss.length/n);
  let excess=0;
  for(const i of hits){const recovered=Math.min(2,5-hp[i]);next[i]+=recovered;excess+=2-recovered}
  retaliation=Math.ceil(excess/n);
  // Apply both effects simultaneously, with healing capped before retaliation.
  next[a]=Math.min(5,hp[a]+heal)-retaliation;
 }else{
  const damage=attack===2?1:2;
  for(const i of miss)next[i]-=damage;
  retaliation=attack===2?Number(hits.length>0):Math.ceil(3*hits.length/n);
  next[a]-=retaliation;
  extra=attack===2&&miss.length>n/2;
 }
 for(let i=0;i<next.length;i++)next[i]=Math.max(0,Math.min(5,next[i]));
 const survivors=alive.filter(i=>next[i]>0);
 return {hp:next,attack,previousAttacker:a,moves:moves.slice(),hits:hits.length,misses:miss.length,heal,retaliation,extra:extra&&next[a]>0&&survivors.length>1,winner:survivors.length===1?survivors[0]:survivors.length===0?-1:null};
}
// CPU policy uses only public HP, past revealed moves, and independent randomness.
function partyCpu(hp,a,i,history,level,randomInt){
 const random=()=>randomInt(1000000)/1000000;
 if(level==='easy')return randomInt(3)+1;
 const living=hp.map((v,j)=>v>0?j:-1).filter(j=>j>=0);
 const attackPrior=j=>hp[j]===5?[.08,.52,.40]:hp[j]<=2?[.47,.32,.21]:[.35,.38,.27];
 const guessPrior=attackPrior(a);
 function learned(j,attacking,prior){
  const counts=prior.map(x=>x*6);
  for(const z of history.slice(0,24)){if(z.kind==='cancel'||!z.moves||((z.previousAttacker===j)!==attacking))continue;
   if(!attacking&&z.previousAttacker!==i)continue;
   const m=z.moves[j];if(m)counts[m-1]++;
  }
  const total=counts.reduce((a,b)=>a+b,0);return counts.map(x=>x/total);
 }
 function pick(p){let r=random();for(let j=0;j<3;j++){r-=p[j];if(r<0)return j+1}return 3}
 if(level!=='hard')return pick(i===a?attackPrior(i):guessPrior);
 // Enumerate other moves using smoothed observed tendencies; score survival, relative HP and initiative.
 const others=living.filter(j=>j!==i),probs=others.map(j=>j===a?learned(j,true,attackPrior(j)):learned(j,false,attackPrior(a)));
 const scores=[0,0,0],moves=Array(hp.length).fill(null);
 function utility(z){
  if(z.winner!==null)return z.winner===i?12:z.winner===-1?-2:-12;
  if(z.hp[i]===0)return -10;
  const opponents=living.filter(j=>j!==i),avg=opponents.reduce((sum,j)=>sum+z.hp[j],0)/opponents.length;
  return z.hp[i]-avg+1.3*opponents.filter(j=>z.hp[j]===0).length+(z.extra?(a===i?.8:-.4):0)+(z.hp[i]===1?-.6:0);
 }
 function visit(k,p,c){if(k===others.length){scores[c-1]+=p*utility(resolveParty(hp,a,moves));return}
  const j=others[k];for(let m=1;m<=3;m++){moves[j]=m;visit(k+1,p*probs[k][m-1],c)}}
 for(let c=1;c<=3;c++){moves[i]=c;visit(0,1,c)}
 const max=Math.max(...scores),weights=scores.map(v=>Math.exp((v-max)*1.8)+.035),sum=weights.reduce((a,b)=>a+b,0);return pick(weights.map(v=>v/sum))
}
function emptyScore(){return {wins:0,losses:0,draws:0,streak:0,best:0}}
function recordScore(score,win,draw=false){if(draw){score.draws++;score.streak=0}else if(win){score.wins++;score.streak++;score.best=Math.max(score.best,score.streak)}else{score.losses++;score.streak=0}}
function createPartyRooms(randomId,randomInt,now=Date.now,codeRandom=null,revealClock=now){
 const rooms=new Map(),ok=body=>({status:200,body}),fail=(status,error)=>({status,body:{error}});
 const name=(v,i)=>typeof v==='string'?Array.from(v.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim()).slice(0,16).join('')||'プレイヤー'+(i+1):'プレイヤー'+(i+1);
 const members=r=>r.players.map((p,i)=>p&&!p.left?i:-1).filter(i=>i>=0);
 const alive=r=>members(r).filter(i=>r.hp[i]>0);
 const humans=r=>members(r).filter(i=>!r.players[i].cpu);
 const confirmers=r=>alive(r).filter(i=>!r.players[i].cpu);
 const host=r=>humans(r)[0]??-1;
 const commitCpu=r=>{if(r.phase==='playing')for(const i of alive(r))if(r.players[i].cpu&&r.pending[i]===null)r.pending[i]=partyCpu(r.hp,r.attacker,i,r.history,r.difficulty,randomInt)};
 function nextAttacker(r,previous){const k=r.order.indexOf(previous);for(let j=1;j<=r.order.length;j++){const i=r.order[(k+j)%r.order.length];if(r.hp[i]>0&&!r.players[i].left)return i}return null}
 function finish(r){const a=alive(r);if(a.length>1)return false;r.phase='finished';r.reveal=false;for(const i of members(r))if(r.players[i].cpu)r.ready[i]=true;r.winner=a.length===1?a[0]:-1;for(const i of r.order)recordScore(r.scores[i],r.winner===i,r.winner===-1);r.pending=Array(4).fill(null);r.attacker=null;return true}
 function start(r){r.order=members(r);for(let i=r.order.length-1;i>0;i--){const j=randomInt(i+1);[r.order[i],r.order[j]]=[r.order[j],r.order[i]]}r.hp=Array.from({length:4},(_,i)=>r.players[i]&&!r.players[i].left?5:0);r.pending=Array(4).fill(null);r.ready=Array(4).fill(false);r.turn=1;r.match++;r.history=[];r.reveal=false;r.confirmed=Array(4).fill(false);r.phase='playing';r.winner=null;r.attacker=r.order[0];commitCpu(r)}
 function append(r,z){r.history.unshift(z);if(r.history.length>150)r.history.pop()}
 function openReveal(r){r.reveal=true;r.revealAt=revealClock();r.confirmed=Array(4).fill(false)}
 function settle(r){if(r.reveal||r.phase!=='playing'||!alive(r).every(i=>r.pending[i]!==null))return;
  const before=r.hp.slice(),z=resolveParty(before,r.attacker,r.pending);
  append(r,{...z,before,round:r.turn});openReveal(r);r.hp=z.hp;r.turn++;r.pending=Array(4).fill(null);
  if(!finish(r)&&!z.extra)r.attacker=nextAttacker(r,z.previousAttacker);
 }
 function resume(r){const people=confirmers(r);if(!r.reveal||!people.every(i=>r.confirmed[i])||(!people.length&&revealClock()-r.revealAt<1400))return;
  r.reveal=false;if(r.phase==='playing'){commitCpu(r);if(alive(r).every(i=>r.players[i].cpu))settle(r)}
 }
 function maybeRematch(r){const m=members(r);if(!r.reveal&&r.phase==='finished'&&m.length>=3&&m.every(i=>r.ready[i]))start(r)}
 function remove(r,indices,reason){if(!indices.length)return;const previous=r.attacker;
  for(const i of indices){r.players[i].left=true;r.pending[i]=null;r.hp[i]=0;r.ready[i]=false}
  if(r.phase==='lobby'){for(const i of indices)r.players[i]=null;return}
  if(r.reveal){
   if(r.phase==='playing'&&!finish(r)&&indices.includes(previous)){r.pending=Array(4).fill(null);r.attacker=nextAttacker(r,previous)}
   resume(r);return;
  }
  if(r.phase==='playing'){
   if(finish(r))return;
   if(indices.includes(previous)){append(r,{kind:'cancel',round:r.turn,previousAttacker:previous,reason});openReveal(r);r.turn++;r.pending=Array(4).fill(null);r.attacker=nextAttacker(r,previous);resume(r)}
   else settle(r);
  }else maybeRematch(r)
 }
 function view(r,i){return {id:r.id,code:r.code,me:i,phase:r.phase,host:host(r),difficulty:r.difficulty,resultPending:!!r.reveal,confirmed:!confirmers(r).includes(i)||!!r.confirmed?.[i],confirmedCount:confirmers(r).filter(j=>r.confirmed?.[j]).length,humanCount:confirmers(r).length,players:r.players.map((p,j)=>p?{name:p.name,cpu:!!p.cpu,left:p.left,hp:r.hp[j],locked:r.pending[j]!==null,ready:r.ready[j],online:!p.left&&(p.cpu||now()-p.seen<25000)}:null),ownMove:r.pending[i],attacker:r.attacker,order:r.order.slice(),turn:r.turn,match:r.match,winner:r.winner,history:r.history.slice(0,150),scores:r.scores.map(x=>({...x}))}}
 function allocateCode(){if(!codeRandom)return null;const start=codeRandom(450000);const used=new Set([...rooms.values()].map(r=>r.code));for(let i=0;i<450000;i++){const c=String(550000+(start+i)%450000);if(!used.has(c))return c}return null}
 function dispatch(action,b){
  const t=now();for(const [id,r] of rooms)if(t-r.touched>3600000)rooms.delete(id);
  if(action==='lookup-code'){const r=[...rooms.values()].find(r=>r.code===b.code);if(!r)return fail(404,'ルームIDが見つかりません。');if(r.phase!=='lobby'||r.players.every(Boolean)||!humans(r).some(i=>t-r.players[i].seen<60000))return fail(409,'このルームには参加できません。');return ok({id:r.id,mode:'party'})}
  if(action==='create'){
   if(rooms.size>=150)return fail(503,'パーティールームが満員です。');
   const id=randomId(12),token=randomId(32),r={id,code:allocateCode(),players:[{token,name:name(b.name,0),seen:t,left:false},null,null,null],hp:[5,0,0,0],pending:Array(4).fill(null),ready:Array(4).fill(false),order:[],scores:Array.from({length:4},emptyScore),phase:'lobby',difficulty:'normal',attacker:null,turn:1,match:0,winner:null,history:[],touched:t};rooms.set(id,r);return ok({token,state:view(r,0)});
  }
  const r=rooms.get(b.id);if(!r)return fail(404,'ルームが見つかりません。');
  // Expire missing members only on an actual request. No timers retain empty rooms.
  remove(r,humans(r).filter(i=>t-r.players[i].seen>=60000),'通信切断');
  if(!humans(r).length){rooms.delete(r.id);return fail(404,'ルームが終了しました。')}
  if(action==='join'){
   if(r.phase!=='lobby')return fail(409,'対戦はすでに始まっています。');
   const i=r.players.findIndex(p=>p===null);if(i<0)return fail(409,'ルームは4人で満員です。');
   const token=randomId(32);r.players[i]={token,name:name(b.name,i),seen:t,left:false};r.hp[i]=5;r.touched=t;return ok({token,state:view(r,i)});
  }
  const i=typeof b.token==='string'?r.players.findIndex(p=>p&&!p.cpu&&p.token===b.token&&!p.left):-1;
  if(i<0)return fail(403,'参加情報が無効か、退出済みです。');
  r.players[i].seen=t;r.touched=t;
  if(action==='status'){
   // Once all living players are CPUs, advance at most one round per polling interval.
   if(r.reveal)resume(r);else if(r.phase==='playing'&&alive(r).every(j=>r.players[j].cpu))settle(r)
   return ok({state:view(r,i)});
  }
  if(action==='leave'){remove(r,[i],'退出');if(!humans(r).length)rooms.delete(r.id);return ok({left:true})}
  if(['add-cpu','remove-cpu','difficulty'].includes(action)){
   if(r.phase!=='lobby'||i!==host(r))return fail(409,'ホストが開始前に設定できます。');
   if(action==='difficulty'){
    if(!['easy','normal','hard'].includes(b.difficulty))return fail(400,'難易度を選択してください。');
    r.difficulty=b.difficulty;
   }else{
    const j=b.seat;if(!Number.isInteger(j)||j<0||j>=4)return fail(400,'空席を選択してください。');
    if(action==='add-cpu'){
     if(r.players[j]!==null)return fail(409,'この席は使用中です。');
     r.players[j]={cpu:true,name:'CPU '+(j===0?4:j),left:false,seen:t};r.hp[j]=5;
    }else{
     if(!r.players[j]?.cpu)return fail(409,'CPUだけ削除できます。');
     r.players[j]=null;r.hp[j]=0;
    }
   }
   return ok({state:view(r,i)});
  }
  if(action==='start'){
   if(r.phase!=='lobby'||i!==host(r)||members(r).length<3)return fail(409,'3〜4人で、ルーム作成者が開始できます。');
   start(r);return ok({state:view(r,i)});
  }
  if(action==='next'){
   if(b.match!==r.match||b.turn!==r.turn)return fail(409,'最新のラウンド結果を確認してください。');
   if(r.reveal&&confirmers(r).includes(i)){r.confirmed[i]=true;resume(r)}
   return ok({state:view(r,i)});
  }
  if(action==='move'){
   if(r.reveal)return fail(409,'ラウンド結果を表示中です。');
   if(r.phase!=='playing'||r.hp[i]<=0||b.match!==r.match||b.turn!==r.turn||r.pending[i]!==null||![1,2,3].includes(b.move))return fail(409,'この手は確定できません。最新の状態を確認してください。');
   r.pending[i]=b.move;settle(r);return ok({state:view(r,i)});
  }
  if(action==='rematch'){
   if(r.phase!=='finished'||b.match!==r.match||members(r).length<3)return fail(409,'再戦には3人以上が必要です。');
   r.reveal=false;r.ready[i]=true;maybeRematch(r);return ok({state:view(r,i)});
  }
  return fail(404,'不明な操作です。');
 }
 return {dispatch};
}
if(typeof module!=='undefined'&&module.exports)module.exports={resolveParty,createPartyRooms,partyCpu};else globalThis.PartyEngine={resolveParty,createPartyRooms,partyCpu};
