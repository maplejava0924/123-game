'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
function resolveTurn(damage,attacker,attack,guess){
 if(damage.some(d=>d>=5)||![0,1].includes(attacker)||![1,2,3].includes(attack)||![1,2,3].includes(guess))throw Error('Invalid turn');
 const defender=1-attacker, d=damage.slice(),hit=attack===guess;let title,extra=false;
 if(attack===1){if(hit){const h=Math.min(d[defender],2);d[defender]-=h;d[attacker]+=2-h;title='回復を見破った'}else{d[attacker]=Math.max(0,d[attacker]-2);title='回復成功'}}
 if(attack===2){if(hit){d[attacker]++;title='連撃を見破った'}else{d[defender]++;extra=true;title='連撃成功'}}
 if(attack===3){if(hit){d[attacker]+=3;title='強撃を見破った'}else{d[defender]+=2;title='強撃成功'}}
 const winner=d[0]>=5?1:d[1]>=5?0:null;return {damage:d,attacker:extra?attacker:defender,extra:extra&&winner===null,winner,title,hit,attack,guess,previousAttacker:attacker};
}
function emptyScore(){return {wins:0,losses:0,draws:0,streak:0,best:0}}
function recordScore(score,win,draw=false){if(draw){score.draws++;score.streak=0}else if(win){score.wins++;score.streak++;score.best=Math.max(score.best,score.streak)}else{score.losses++;score.streak=0}}
function createRooms(resolve,randomId,randomSide,now=Date.now,codeRandom=null){
 const rooms=new Map();
 const name=(value,fallback)=>typeof value==='string'?Array.from(value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim()).slice(0,16).join('')||fallback:fallback;
 const fail=(status,error)=>({status,body:{error}});
 const ok=body=>({status:200,body});
 const init=(r,first)=>{r.damage=[0,0];r.attacker=first;r.turn=1;r.pending=[null,null];r.history=[];r.winner=null;r.ready=[false,false];r.resultPending=false;r.confirmed=[false,false];r.match=(r.match||0)+1};
 const view=(r,i)=>({id:r.id,code:r.code,me:i,joined:!!r.tokens[1],names:r.names.slice(),ownMove:r.pending[i],damage:r.damage.slice(),attacker:r.attacker,turn:r.turn,match:r.match,winner:r.winner,resultPending:r.resultPending,confirmed:r.confirmed[i],opponentConfirmed:r.confirmed[1-i],history:r.history.slice(0,150),scores:r.scores.map(x=>({...x})),locked:r.pending[i]!==null,opponentLocked:r.pending[1-i]!==null,ready:r.ready[i],opponentReady:r.ready[1-i],opponentOnline:!!r.tokens[1]&&now()-r.seen[1-i]<25000});
 function allocateCode(){if(!codeRandom)return null;const start=codeRandom(450000);const used=new Set([...rooms.values()].map(r=>r.code));for(let i=0;i<450000;i++){const c=String(100000+(start+i)%450000);if(!used.has(c))return c}return null}
 function dispatch(action,b){
  const t=now();for(const [id,r] of rooms)if(t-r.touched>3600000)rooms.delete(id);
  if(action==='lookup-code'){const r=[...rooms.values()].find(r=>r.code===b.code);if(!r)return fail(404,'ルームIDが見つかりません。');if(r.tokens[1])return fail(409,'このルームには参加できません。');return ok({id:r.id,mode:'duel'})}
  if(action==='create'){
   if(rooms.size>=300)return fail(503,'ルームが満員です。時間をおいてお試しください。');
   const id=randomId(12),token=randomId(32),r={id,code:allocateCode(),tokens:[token,null],names:[name(b.name,'プレイヤー1'),'プレイヤー2'],seen:[t,0],scores:Array.from({length:2},emptyScore),touched:t};init(r,randomSide());rooms.set(id,r);
   return ok({token,state:view(r,0)});
  }
  const r=rooms.get(b.id);if(!r)return fail(404,'ルームが見つかりません。新しく作成してください。');
  if(action==='join'){
   if(r.tokens[1])return fail(409,'このルームにはすでに2人います。');
   const token=randomId(32);r.tokens[1]=token;r.names[1]=name(b.name,'プレイヤー2');r.seen[1]=t;r.touched=t;return ok({token,state:view(r,1)});
  }
  const i=typeof b.token==='string'?r.tokens.indexOf(b.token):-1;if(i<0)return fail(403,'参加情報が無効です。');
  r.seen[i]=t;r.touched=t;
  if(action==='status')return ok({state:view(r,i)});
  if(action==='leave'){rooms.delete(r.id);return ok({left:true})}
  if(action==='next'){
   if(!r.tokens[1]||b.match!==r.match||b.turn!==r.turn)return fail(409,'最新のラウンド結果を確認してください。');
   if(r.resultPending){r.confirmed[i]=true;if(r.confirmed.every(Boolean))r.resultPending=false}
   return ok({state:view(r,i)});
  }
  if(action==='move'){
   if(r.resultPending)return fail(409,'ラウンド結果を表示中です。');
   if(!r.tokens[1]||r.winner!==null||b.match!==r.match||b.turn!==r.turn||r.pending[i]!==null||![1,2,3].includes(b.move))return fail(409,'この手は確定できません。最新の状態を確認してください。');
   r.pending[i]=b.move;
   if(r.pending.every(x=>x!==null)){
    const old=r.damage.slice(),a=r.attacker,z=resolve(old,a,r.pending[a],r.pending[1-a]);
    r.history.unshift({...z,oldDamage:old,round:r.turn});if(r.history.length>150)r.history.pop();
    r.damage=z.damage;r.attacker=z.attacker;r.winner=z.winner;if(z.winner!==null)for(let j=0;j<2;j++)recordScore(r.scores[j],z.winner===j);r.turn++;r.pending=[null,null];r.resultPending=z.winner===null;r.confirmed=[false,false];
   }
   return ok({state:view(r,i)});
  }
  if(action==='rematch'){
   if(r.winner===null||b.match!==r.match)return fail(409,'対戦終了後に再戦できます。');
   r.resultPending=false;r.ready[i]=true;if(r.ready.every(Boolean))init(r,randomSide());return ok({state:view(r,i)});
  }
  return fail(404,'不明な操作です。');
 }
 return {dispatch};
}
const api=createRooms(resolveTurn,n=>crypto.randomBytes(n).toString('base64url'),()=>crypto.randomInt(2),Date.now,n=>crypto.randomInt(n));
const {createPartyRooms}=require('./party.js');
const party=createPartyRooms(n=>crypto.randomBytes(n).toString('base64url'),n=>crypto.randomInt(n),Date.now,n=>crypto.randomInt(n));
const actions=new Set(['lookup-code','create','join','status','move','next','rematch','leave',...['create','join','status','start','move','next','rematch','leave','add-cpu','remove-cpu','difficulty'].map(x=>'party-'+x)]);
function send(res,status,body){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));}
const rates=new Map();
http.createServer(async(req,res)=>{const u=new URL(req.url,'http://localhost');const origin=req.headers.origin;const allowed='https://one23-game.onrender.com';res.setHeader('Vary','Origin');if(origin===allowed){res.setHeader('Access-Control-Allow-Origin',allowed);res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.setHeader('Access-Control-Max-Age','600')}if(req.method==='OPTIONS')return origin===allowed?(res.writeHead(204),res.end()):send(res,403,{error:'Origin not allowed'});if(origin&&origin!==allowed&&origin!=='https://one23-game-online.onrender.com')return send(res,403,{error:'Origin not allowed'});if(req.method==='GET'&&u.pathname==='/healthz')return send(res,200,{ok:true,party:true,partyCpu:true,partyNext:true,duelNext:true,finalActions:true,sessionScores:true,roomCodes:true,partyAutoSpectate:true});if(req.method==='GET'&&u.pathname==='/'){const target=new URL('https://one23-game.onrender.com/online.html');const room=u.searchParams.get('room');if(room)target.searchParams.set('room',room);res.writeHead(302,{'Location':target.href,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});return res.end()}if(req.method!=='POST'||!u.pathname.startsWith('/api/'))return send(res,404,{error:'Not found'});const action=u.pathname.slice(5);if(!actions.has(action))return send(res,404,{error:'Not found'});if(!String(req.headers['content-type']).startsWith('application/json'))return send(res,415,{error:'Unsupported content type'});let raw='';try{for await(const c of req){raw+=c;if(raw.length>4096){return send(res,413,{error:'Request too large'})}}const b=JSON.parse(raw);if(!b||typeof b!=='object'||Array.isArray(b))return send(res,400,{error:'Invalid request'});if(['lookup-code','create','join','party-create','party-join'].includes(action)){const t=Date.now();for(const [k,v] of rates)if(t-v.start>60000)rates.delete(k);const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',')[0].trim();let r=rates.get(ip)||{start:t,count:0};r.count++;rates.set(ip,r);if(r.count>20)return send(res,429,{error:'少し待ってからお試しください。'})}if(action==='lookup-code'&&(typeof b.code!=='string'||!/^\d{6}$/.test(b.code)))return send(res,400,{error:'6桁のルームIDを入力してください。'});const result=action==='lookup-code'?(Number(b.code)>=550000?party:api).dispatch(action,b):action.startsWith('party-')?party.dispatch(action.slice(6),b):api.dispatch(action,b);return send(res,result.status,result.body)}catch(e){return send(res,400,{error:'通信内容を確認してください。'})}}).listen(Number(process.env.PORT)||3000,'0.0.0.0');
