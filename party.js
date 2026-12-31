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
function createPartyRooms(randomId,randomInt,now=Date.now){
 const rooms=new Map(),ok=body=>({status:200,body}),fail=(status,error)=>({status,body:{error}});
 const name=(v,i)=>typeof v==='string'?Array.from(v.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim()).slice(0,16).join('')||'プレイヤー'+(i+1):'プレイヤー'+(i+1);
 const members=r=>r.players.map((p,i)=>p&&!p.left?i:-1).filter(i=>i>=0);
 const alive=r=>members(r).filter(i=>r.hp[i]>0);
 const host=r=>members(r)[0]??-1;
 function nextAttacker(r,previous){const k=r.order.indexOf(previous);for(let j=1;j<=r.order.length;j++){const i=r.order[(k+j)%r.order.length];if(r.hp[i]>0&&!r.players[i].left)return i}return null}
 function finish(r){const a=alive(r);if(a.length>1)return false;r.phase='finished';r.winner=a.length===1?a[0]:-1;r.pending=Array(4).fill(null);r.attacker=null;return true}
 function start(r){r.order=members(r);for(let i=r.order.length-1;i>0;i--){const j=randomInt(i+1);[r.order[i],r.order[j]]=[r.order[j],r.order[i]]}r.hp=Array.from({length:4},(_,i)=>r.players[i]&&!r.players[i].left?5:0);r.pending=Array(4).fill(null);r.ready=Array(4).fill(false);r.turn=1;r.match++;r.history=[];r.phase='playing';r.winner=null;r.attacker=r.order[0]}
 function append(r,z){r.history.unshift(z);if(r.history.length>150)r.history.pop()}
 function settle(r){if(r.phase!=='playing'||!alive(r).every(i=>r.pending[i]!==null))return;
  const before=r.hp.slice(),z=resolveParty(before,r.attacker,r.pending);
  append(r,{...z,before,round:r.turn});r.hp=z.hp;r.turn++;r.pending=Array(4).fill(null);
  if(!finish(r)&&!z.extra)r.attacker=nextAttacker(r,z.previousAttacker);
 }
 function maybeRematch(r){const m=members(r);if(r.phase==='finished'&&m.length>=3&&m.every(i=>r.ready[i]))start(r)}
 function remove(r,indices,reason){if(!indices.length)return;const previous=r.attacker;
  for(const i of indices){r.players[i].left=true;r.pending[i]=null;r.hp[i]=0;r.ready[i]=false}
  if(r.phase==='lobby'){for(const i of indices)r.players[i]=null;return}
  if(r.phase==='playing'){
   if(finish(r))return;
   if(indices.includes(previous)){append(r,{kind:'cancel',round:r.turn,previousAttacker:previous,reason});r.turn++;r.pending=Array(4).fill(null);r.attacker=nextAttacker(r,previous)}
   else settle(r);
  }else maybeRematch(r)
 }
 function view(r,i){return {id:r.id,me:i,phase:r.phase,host:host(r),players:r.players.map((p,j)=>p?{name:p.name,left:p.left,hp:r.hp[j],locked:r.pending[j]!==null,ready:r.ready[j],online:!p.left&&now()-p.seen<25000}:null),ownMove:r.pending[i],attacker:r.attacker,order:r.order.slice(),turn:r.turn,match:r.match,winner:r.winner,history:r.history.slice(0,150)}}
 function dispatch(action,b){
  const t=now();for(const [id,r] of rooms)if(t-r.touched>3600000)rooms.delete(id);
  if(action==='create'){
   if(rooms.size>=150)return fail(503,'パーティールームが満員です。');
   const id=randomId(12),token=randomId(32),r={id,players:[{token,name:name(b.name,0),seen:t,left:false},null,null,null],hp:[5,0,0,0],pending:Array(4).fill(null),ready:Array(4).fill(false),order:[],phase:'lobby',attacker:null,turn:1,match:0,winner:null,history:[],touched:t};rooms.set(id,r);return ok({token,state:view(r,0)});
  }
  const r=rooms.get(b.id);if(!r)return fail(404,'ルームが見つかりません。');
  // Expire missing members only on an actual request. No timers retain empty rooms.
  remove(r,members(r).filter(i=>t-r.players[i].seen>=60000),'通信切断');
  if(!members(r).length){rooms.delete(r.id);return fail(404,'ルームが終了しました。')}
  if(action==='join'){
   if(r.phase!=='lobby')return fail(409,'対戦はすでに始まっています。');
   const i=r.players.findIndex(p=>p===null);if(i<0)return fail(409,'ルームは4人で満員です。');
   const token=randomId(32);r.players[i]={token,name:name(b.name,i),seen:t,left:false};r.hp[i]=5;r.touched=t;return ok({token,state:view(r,i)});
  }
  const i=typeof b.token==='string'?r.players.findIndex(p=>p&&p.token===b.token&&!p.left):-1;
  if(i<0)return fail(403,'参加情報が無効か、退出済みです。');
  r.players[i].seen=t;r.touched=t;
  if(action==='status')return ok({state:view(r,i)});
  if(action==='leave'){remove(r,[i],'退出');if(!members(r).length)rooms.delete(r.id);return ok({left:true})}
  if(action==='start'){
   if(r.phase!=='lobby'||i!==host(r)||members(r).length<3)return fail(409,'3〜4人で、ルーム作成者が開始できます。');
   start(r);return ok({state:view(r,i)});
  }
  if(action==='move'){
   if(r.phase!=='playing'||r.hp[i]<=0||b.match!==r.match||b.turn!==r.turn||r.pending[i]!==null||![1,2,3].includes(b.move))return fail(409,'この手は確定できません。最新の状態を確認してください。');
   r.pending[i]=b.move;settle(r);return ok({state:view(r,i)});
  }
  if(action==='rematch'){
   if(r.phase!=='finished'||b.match!==r.match||members(r).length<3)return fail(409,'再戦には3人以上が必要です。');
   r.ready[i]=true;maybeRematch(r);return ok({state:view(r,i)});
  }
  return fail(404,'不明な操作です。');
 }
 return {dispatch};
}
module.exports={resolveParty,createPartyRooms};
