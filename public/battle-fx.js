'use strict';
(function(){
const ns='http://www.w3.org/2000/svg';let last='',layer=null,timer=null;
function chainIndex(history,z){if(!z||z.kind==='cancel'||z.attack!==2)return 0;let n=1;for(const h of history.slice(1)){if(h.kind==='cancel'||h.previousAttacker!==z.previousAttacker||h.attack!==2||!h.extra)break;n++}return n}
function combo(history,z,party=false){return z&&z.attack===2&&(party?z.misses>z.hits:!z.hit)?chainIndex(history,z):0}
function clear(){if(timer)clearTimeout(timer);timer=null;if(layer)layer.remove();layer=null}
function reset(){clear();last=''}
function el(tag,attrs,parent){const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));parent.append(n);return n}
function play(key,z,nodes,comboCount,party=false,directionCount=comboCount){
 if(!z||z.kind==='cancel'){clear();return}if(key===last)return;last=key;clear();
 if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 const board=document.getElementById('battle'),r=board.getBoundingClientRect();if(!r.width||!r.height)return;
 const pts=nodes.map(n=>{if(!n)return null;const b=n.getBoundingClientRect();return {x:b.left+b.width/2-r.left,y:b.top+b.height/2-r.top,w:b.width,h:b.height,node:n}});
 const svg=el('svg',{class:'battle-fx',viewBox:'0 0 '+r.width+' '+r.height,width:r.width,height:r.height,'aria-hidden':'true'},board);layer=svg;
 const defs=el('defs',{},svg);
 function gradient(id,color){const g=el('radialGradient',{id},defs);for(const [offset,c,op] of [[0,'#faffff',1],[.3,color,.95],[1,color,0]])el('stop',{offset,'stop-color':c,'stop-opacity':op},g)}
 gradient('fxGreen','#75c2ac');gradient('fxRed','#b45058');
 const blade=el('linearGradient',{id:'fxBlade',x1:'0%',y1:'0%',x2:'100%',y2:'100%'},defs);for(const [offset,c,op] of [[0,'#8793a2',0],[.32,'#657587',1],[.52,'#f8fcff',1],[.7,'#9caab9',1],[1,'#596879',.2]])el('stop',{offset,'stop-color':c,'stop-opacity':op},blade);
 const anim=(n,frames,duration,delay=0)=>n.animate(frames,{duration,delay,fill:'both',easing:'ease-out'});
 const fade=(n,duration,delay)=>anim(n,[{opacity:0},{opacity:1,offset:.12},{opacity:.95,offset:.36},{opacity:0}],duration,delay);
 const shape=(tag,attrs,parent=svg)=>el(tag,attrs,parent);
 function group(p,mirror=false){return shape('g',{transform:'translate('+(p.x-p.w/2)+' '+(p.y-p.h/2)+') scale('+p.w/320+' '+p.h/196+')'+(mirror?' translate(320 0) scale(-1 1)':'')})}
 function slash(p,mirror,delay,blocked=false){if(!p)return;const g=group(p,mirror);shape('path',{d:blocked?'M0 0 Q83 45 140 85 Q62 56 0 0Z':'M0 0 Q165 92 320 196 Q150 111 0 0Z',fill:'url(#fxBlade)'},g);shape('path',{d:blocked?'M5 3 L140 85 Q65 52 5 3':'M4 3 L318 194 Q160 107 4 3',fill:'#faffff'},g);if(!blocked)shape('path',{d:'M20 5 L284 160 M38 40 L306 195 M2 26 L260 177',stroke:'#8b9aad','stroke-width':1,opacity:.42},g);fade(g,330,delay)}
 function shield(p,delay){if(!p)return;const g=shape('g',{transform:'translate('+p.x+' '+p.y+') scale('+Math.min(1,p.w/160,p.h/160)+')'});shape('path',{d:'M0 -52 L33 -38 V-1 Q33 28 0 49 Q-33 28 -33 -1 V-38Z',fill:'#dce9f5','fill-opacity':.92,stroke:'#7493af','stroke-width':2.5},g);shape('path',{d:'M0 -38 L21 -29 V-1 Q20 18 0 33 Q-20 18 -21 -1 V-29Z',fill:'none',stroke:'#fff','stroke-width':2},g);shape('circle',{cx:0,cy:0,r:64,fill:'none',stroke:'#b1c6d8','stroke-width':1.5},g);for(let i=0;i<8;i++){let a=i*Math.PI/4;shape('path',{d:'M'+Math.cos(a)*43+' '+Math.sin(a)*43+' l'+Math.cos(a)*20+' '+Math.sin(a)*20,stroke:'#a4bdd2','stroke-width':2},g)}fade(g,350,delay)}
 function particle(points,color,size,duration,delay){const g=shape('g',{});shape('circle',{cx:0,cy:0,r:size,fill:'url(#'+color+')'},g);anim(g,points.map((p,i)=>({transform:'translate('+p.x+'px,'+p.y+'px)',opacity:i===0||i===points.length-1?0:1,offset:i/(points.length-1)})),duration,delay)}
 function heal(p,delay){if(!p)return;let g=shape('ellipse',{cx:p.x,cy:p.y,rx:p.w*.42,ry:p.h*.42,fill:'url(#fxGreen)'});fade(g,550,delay);for(let i=0;i<18;i++){let a=i*Math.PI*2/18,q={x:p.x+Math.cos(a)*p.w*(.22+i%3*.07),y:p.y+Math.sin(a)*p.h*(.24+i%3*.07)};particle([q,q,{x:p.x+(q.x-p.x)*.4,y:p.y+(q.y-p.y)*.4},p],'fxGreen',3+i%4,440,delay+i*9)}}
 function stream(a,b,delay){if(!a||!b)return;for(let i=0;i<15;i++){let c=(i%2?1:-1)*(12+i%4*9),dx=b.x-a.x,dy=b.y-a.y;particle([a,{x:a.x+dx*.25+c,y:a.y+dy*.25},{x:a.x+dx*.7-c,y:a.y+dy*.7},b],'fxGreen',3+i%4,390,delay+i*12)}}
 function bolt(a,b,delay){if(!a||!b)return;for(let i=0;i<10;i++){let t=i*Math.PI*2/10;particle([{x:a.x+Math.cos(t)*28,y:a.y+Math.sin(t)*23},a,a],'fxRed',3+i%3,220,delay+i*7)}const angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI-90,g=shape('g',{}),inner=shape('g',{transform:'rotate('+angle+')'},g);shape('path',{d:'M0 -44 Q-13 -18 -10 1 Q-7 12 0 16 Q7 12 10 1 Q13 -18 0 -44Z',fill:'#b45058',opacity:.78},inner);shape('circle',{cx:0,cy:4,r:14,fill:'url(#fxRed)'},inner);anim(g,[{opacity:0,transform:'translate('+a.x+'px,'+a.y+'px) scale(.5)'},{opacity:1,transform:'translate('+a.x+'px,'+a.y+'px)',offset:.18},{opacity:1,transform:'translate('+b.x+'px,'+b.y+'px)',offset:.85},{opacity:0,transform:'translate('+b.x+'px,'+b.y+'px)'}],270,delay+220)}
 function shake(p,delay,strong=false){if(!p)return;const d=strong?5:3;p.node.animate([{transform:'translateX(0)'},{transform:'translateX('+(-d)+'px)'},{transform:'translateX('+d/2+'px)'},{transform:'translateX(0)'}],{duration:180,delay})}
 function illuminate(p,from,to,delay){if(!p||to<=from)return;Array.from(p.node.querySelectorAll('.bars i')).slice(from,to).forEach((bar,i)=>bar.animate([{background:'#8ed8bf',boxShadow:'0 0 8px #89cbb5'},{background:'#222',boxShadow:'none'}],{duration:420,delay:delay+i*45}))}
 const a=z.previousAttacker,at=pts[a],before=party?z.before:z.oldDamage.map(d=>Math.max(0,5-d)),after=party?z.hp:z.damage.map(d=>Math.max(0,5-d)),moves=party?z.moves:before.map((_,i)=>i===a?z.attack:z.guess);let hits=0;
 for(let i=0;i<pts.length;i++){if(i===a||!pts[i]||!before[i]||moves[i]==null)continue;let p=pts[i],hit=moves[i]===z.attack;if(hit)hits++;
 if(z.attack===1){if(hit){stream(at,p,0);if(after[i]>before[i]){heal(p,260);illuminate(p,before[i],after[i],450)}if(before[i]>=4&&(party?z.retaliation>0:after[a]<before[a]))bolt(p,at,500)}}
 else if(hit){slash(p,directionCount>0&&directionCount%2===0,0,true);shield(p,65);if(z.attack===3){slash(p,true,145,true);shield(p,200)}}else{slash(p,z.attack===2&&directionCount>0&&directionCount%2===0,0);if(z.attack===3)slash(p,true,145);shake(p,z.attack===3?205:125,z.attack===3)}}
 if(z.attack===1){if(party?z.heal>0&&before[a]<5:!z.hit&&after[a]>before[a]){heal(at,0);illuminate(at,before[a],after[a],360)}if(party?z.retaliation>0:after[a]<before[a])shake(at,950)}
 else if(hits){slash(at,false,z.attack===3?430:240);shake(at,z.attack===3?520:320,z.attack===3)}
 if(comboCount>=2){const badge=board.querySelector('.combo-count');if(badge)anim(badge,[{transform:'scale(.75)'},{transform:'scale(1.2)'},{transform:'scale(1)'}],240,120)}
 timer=setTimeout(()=>{if(layer===svg)clear()},1400);
}
window.BattleFX={combo,chainIndex,play,reset};
})();