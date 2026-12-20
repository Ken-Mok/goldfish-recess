// Hand-lettered title and the school's sailor goldfish.
const TitleArt = (() => {
  'use strict';
  const {paint, outline, tint, ink, paper, cream, star, bubble, shine} = Pixels;
  const navy = '#162656', blue = '#2351ac';
  function goldfish(blink = false, wave = 0) {
    const red = '#df3941', coral = '#ff6034', orange = '#ff9731';
    const yellow = '#ffcd55', low = '#b12a43', white = '#fffbe5', peach = '#ffd593';
    const fin = paint(116,86,p=>{
      const v = wave*2;
      // A split, flowing fantail with a pale scalloped edge.
      p.poly([44,41,34,32,25,28+v,13,27+v,4,23+v,6,33+v,12,42+v,22,48,14,49,9,53,6,60-v,3,63-v,13,66-v,24,64-v,34,58,41,53],low);
      p.poly([42,42,33,33,24,29+v,13,28+v,5,24+v,7,33+v,13,41+v,23,47,37,49],white);
      p.poly([39,48,22,49,14,51,10,55,7,61-v,5,63-v,15,65-v,24,62-v,34,56],white);
      p.poly([38,39,29,34,21,33+v,16,32+v,18,37+v,15,37+v,22,44,33,49,43,50],coral);
      p.poly([36,47,26,49,18,53,15,58-v,18,57-v,17,61-v,25,59-v,36,54],coral);
      p.path([15,33+v,25,36+v,34,42],orange,2);
      p.path([21,41,28,44,35,45],red,2);
      p.path([17,56-v,24,52,33,50],orange,2);
      p.path([11,33+v,13,36+v,18,39+v],peach,2);
      p.path([14,61-v,19,61-v,23,59-v],peach,2);
      // Ventral fin, crest, and the cap ribbons blowing back.
      p.poly([49,60,39,67,42,73,49,76,61,71,66,64],red);
      p.poly([43,67,43,72,48,74,59,69,52,63],orange);
      p.poly([39,37,34,27,35,20,44,25,50,22,58,28],red);
      p.poly([37,23,46,27,47,31,40,34],orange);
      p.poly([53,20,37,12,29,12,22,8,23,15,30,19,39,18,47,26],blue);
      p.path([27,14,35,16,39,15,48,20],'#66b6e9',2);
    });
    return outline(paint(116,86,p=>{
      p.image(outline(fin,navy,1),0,0);
      // Rounded body. The white belly wraps up over the nose.
      p.oval(67,47,34,28,navy);
      p.oval(68,46,33,27,low);
      p.oval(68,44,32,26,red);
      p.oval(69,43,31,24,coral);
      p.oval(69,39,29,20,orange);
      p.oval(70,36,24,15,'#ffb232');
      p.oval(74,36,17,13,orange);
      p.oval(74,39,19,11,coral);
      p.oval(40,51,4,7,red);
      p.oval(47,39,4,4,yellow);
      p.rect(47,36,3,2,white);
      p.dot(43,44,yellow,2);
      p.path([53,32,56,30,61,29],yellow,2);
      p.oval(75,59,24,14,peach);
      p.oval(76,57,24,14,white);
      p.oval(92,52,10,12,white);
      p.oval(98,51,5,6,white);
      p.oval(63,53,12,9,white);
      p.oval(81,45,7,10,white);
      p.poly([76,42,80,31,84,33,87,44],white);
      p.path([60,67,65,69,71,70,79,70,86,68],peach,2);
      // Near pectoral fin.
      const n = wave*2;
      p.poly([54,51,49,48,41,49,33,54+n,27,54+n,27,59+n,32,64+n,40,65+n,51,60,56,55],navy);
      p.poly([53,52,48,50,42,50,34,55+n,29,56+n,30,59+n,34,63+n,41,63+n,50,58,54,55],red);
      p.poly([53,52,46,50,40,52,35,56+n,30,57+n,34,60+n,42,60+n,49,57,54,54],orange);
      p.path([34,57+n,40,55,45,53],yellow,2);
      p.path([40,59+n,45,57,49,56],coral,2);
      // Cheeks and eyes.
      p.oval(60,55,6,3,'#ff7669');
      p.oval(98,54,3,2,'#ff8572');
      p.rect(58,54,3,1,'#ffbc90');
      p.rect(96,53,2,1,'#ffbc90');
      for(const [x,y,rx] of [[65,44,5],[92,43,4]]) {
        if(blink) {
          p.path([x-rx,y+1,x-1,y-2,x+1,y-2,x+rx,y+1],navy,2);
        } else {
          p.oval(x,y,rx,7,navy);
          p.oval(x+1,y+3,rx-2,2,'#335a92');
          p.oval(x-1,y-3,1,1,paper);
          p.rect(x-2,y-4,3,3,paper);
          p.dot(x+2,y+2,paper);
        }
      }
      p.poly([73,53,77,54,83,54,88,52,87,59,84,63,80,64,76,62,74,58],navy);
      p.poly([76,59,79,57,83,57,86,59,83,62,80,62,77,61],'#f3575b');
      p.rect(79,58,4,1,'#ffb276');
      // Sailor cap with a gold star and piping.
      const hat = paint(116,86,q=>{
        q.poly([47,26,41,21,39,16,41,11,47,8,54,7,61,4,70,4,76,6,80,11,80,16,77,20,77,24,58,26,51,30], '#74afe7');
        q.poly([48,25,42,19,42,14,45,10,54,9,62,5,69,5,75,7,78,11,77,17,62,20],paper);
        q.poly([47,24,54,20,65,17,77,16,80,21,77,24,64,25,54,30,51,30],navy);
        q.path([50,25,56,22,65,19,76,18],blue,2);
        q.path([53,28,60,25,68,23,77,22],'#4496d8',1);
        q.rect(45,14,4,2,'#c5eaff');
        star(q,65,16,5,'#ffd74f',navy);
      });
      p.image(outline(hat,navy,2),0,0);
    }),navy,1);
  }

  // Each glyph is drawn on a 24 by 24 em square.
  const letters = [
    p => { // 金
      p.poly([0,7,6,4,10,0,14,0,18,4,24,7,22,11,17,8,17,10,14,10,14,12,22,12,22,15,14,15,14,20,23,20,23,24,1,24,1,20,10,20,10,15,2,15,2,12,10,12,10,10,6,10,6,8,2,11],paper);
      p.g.clearRect(8,6,8,1); p.g.clearRect(10,5,4,1); p.g.clearRect(11,4,2,1);
      p.poly([3,16,7,16,9,19,5,20],paper); p.poly([17,16,21,16,19,20,15,19],paper);
    },
    p => { // 魚
      p.poly([0,6,5,2,6,0,11,0,10,2,20,2,20,5,17,7,22,7,22,18,3,18,3,8,2,9],paper);
      p.poly([6,7,9,5,14,5,12,7],navy);
      p.g.clearRect(7,10,4,1); p.g.clearRect(14,10,4,1);
      p.g.clearRect(7,14,4,1); p.g.clearRect(14,14,4,1);
      for (let i=0; i<4; i++) {
        const x=2+i*5;
        p.poly([x,19,x+4,19,x+4+i-2,24,x+i-2,24],paper);
      }
    },
    p => { // 小
      p.poly([10,0,15,0,15,21,13,24,7,24,6,19,10,19],paper);
      p.poly([4,5,9,6,7,14,4,19,0,16,2,12],paper);
      p.poly([16,6,20,4,23,12,24,17,20,19],paper);
    },
    p => { // 息
      p.rect(9,0,6,4,paper); p.rect(3,2,18,13,paper);
      for (const y of [5,8,11]) p.g.clearRect(7,y,10,1);
      p.poly([2,17,6,18,4,24,0,23],paper);
      p.poly([7,16,11,16,11,20,15,20,16,18,19,20,18,23,16,24,9,24,7,22],paper);
      p.poly([11,16,15,15,17,18,14,20],paper);
      p.poly([17,17,21,16,24,21,20,23],paper);
    },
    p => { // 派
      p.poly([2,0,7,3,5,7,0,4],paper);
      p.poly([1,7,6,10,4,14,0,11],paper);
      p.poly([4,14,7,16,4,24,0,22],paper);
      p.poly([8,3,16,2,21,0,23,3,16,5,12,6,12,8,18,7,21,5,23,8,20,10,21,13,23,11,24,15,21,17,24,21,22,24,19,21,17,15,17,21,19,20,19,23,13,24,13,11,12,11,12,17,10,23,7,24,6,21,8,16],paper);
    },
    p => { // 對
      p.rect(4,0,3,8,paper); p.rect(8,0,3,8,paper);
      p.rect(0,6,14,3,paper);
      p.poly([0,1,3,1,4,5,1,5],paper); p.poly([12,1,14,1,13,5,11,5],paper);
      p.rect(3,9,3,3,paper); p.rect(9,9,3,3,paper);
      p.rect(1,11,12,3,paper); p.rect(5,13,4,9,paper);
      p.rect(1,15,12,3,paper); p.poly([0,20,13,19,13,22,0,24],paper);
      p.poly([18,0,22,0,22,6,24,6,24,10,22,10,22,22,20,24,15,24,14,20,18,20,18,10,14,10,14,6,18,6],paper);
      p.poly([13,12,16,11,18,16,15,18],paper);
    }
  ];
  const palettes = [
    ['#fffba7','#ffe153','#ffbd25','#ff831a','#ec471a'],
    ['#fffef3','#fffdf5','#fff6dd','#aeeaf6','#41b0de'],
    ['#ffdfc6','#ff9282','#ff686b','#f83456','#b42251']
  ];
  function glyph(n) {
    const mask = paint(24,24,p=>letters[n](p));
    const colors = palettes[Math.floor(n/2)];
    const {data} = mask.getContext('2d').getImageData(0,0,24,24);
    const filled = (x,y) => x>=0 && x<24 && y>=0 && y<24 && data[4*(x+y*24)]===255;
    return paint(64,64,p=>{
      const rad = [-.12,-.055,-.03,.035,.055,.12][n];
      for(let y=0;y<64;y++) for(let x=0;x<64;x++) {
        const a=(x-31.5)/2.12, b=(y-31.5)/2.12;
        const u=Math.floor(12+a*Math.cos(rad)+b*Math.sin(rad)), v=Math.floor(12+b*Math.cos(rad)-a*Math.sin(rad));
        if(!filled(u,v)) continue;
        let color = colors[v<11?1:2];
        if(!filled(u,v-1)) color=colors[0];
        else if(!filled(u,v+1)) color=colors[3];
        if(v>=20 && filled(u,v-1)) color=colors[3];
        if(v>=21 && !filled(u,v+1)) color=colors[4];
        p.dot(x,y,color);
      }
    });
  }
  const abc = {
    G:'0e11101711110e', O:'0e11111111110e', L:'1010101010101f',
    D:'1e11111111111e', F:'1f10101e101010', I:'0e04040404040e',
    S:'0f10100e01011e', H:'1111111f111111', R:'1e11111e141211',
    E:'1f10101e10101f', C:'0f10101010100f'
  };
  function banner(p) {
    p.poly([63,127,113,127,113,153,65,153,76,140],navy);
    p.poly([327,127,277,127,277,153,325,153,314,140],navy);
    for(const edge of [false,true]) {
      const tail = paint(42,24,q=>{
        q.poly([1,1,41,1,41,22,3,22,12,11],blue);
        q.path([6,3,35,3],'#33b7e4',2); q.path([7,19,39,19],'#103990');
        q.poly([21,14,41,13,41,22],'#101e46');
      });
      p.image(tail,68+(edge?212:0),128,1,edge);
    }
    p.round(86,118,218,31,5,navy); p.round(89,121,212,24,3,'#1478d3');
    p.rect(91,122,208,2,'#45d9ff'); p.rect(91,141,208,3,blue);
    star(p,98,133,4,'#ffe04a',null); star(p,292,133,4,'#ffe04a',null);
    let x=108;
    for (const c of 'GOLDFISH RECESS') {
      if (c===' ') { x+=8; continue; }
      for (let y=0;y<7;y++) {
        const row=parseInt(abc[c].slice(y*2,y*2+2),16);
        for (let i=0;i<5;i++) if (row&(16>>i)) {
          p.rect(x+i*2,129+Math.round(y*1.52),2,2,navy);
          p.rect(x+i*2,127+Math.round(y*1.52),2,2,paper);
        }
      }
      x+=12;
    }
  }
  let logo;
  const fish = new Map();
  function title() {
    if (logo) return logo;
    const raw = paint(390,158,p=>{
      letters.forEach((_,i)=>p.image(glyph(i),22+56*i,[64,59,56,56,59,64][i]));
    });
    const dark = outline(raw,navy,3,4);
    const mid = paint(390,158,p=>{
      p.image(dark,0,0); p.image(tint(raw,'#365995'),0,3); p.image(raw,0,0);
    });
    const sticker = outline(outline(mid,paper,3),navy,2,3);
    logo = paint(390,158,p=>{
      p.image(sticker,0,0);
      banner(p);
      star(p,27,63,8,'#ffe152',navy);
      star(p,365,122,9,'#ffcf29',navy);
      shine(p,66,78,3,paper);
      shine(p,307,86,3,paper);
    });
    return logo;
  }
  function frame(p,t,still) {
    p.clear();
    if(still) t=0;
    const wave = Math.round(Math.sin(t*4));
    const blink = t%3.7>3.54;
    const k = wave+':'+blink;
    if(!fish.has(k)) fish.set(k,goldfish(blink,wave));
    for (const [x,y,r] of [[97,51,4],[120,38,7],[110,21,3],[265,47,5],[277,27,7],[295,44,3],[249,18,3]]) {
      bubble(p,x,y+Math.round(Math.sin(t*2+x)*2),r);
    }
    for(const [x,y] of [[81,39],[148,17],[266,12],[316,46],[20,119],[374,71]]) {
      shine(p,x,y,4+Math.round(Math.sin(t*3+x)*2),'#fffbc2');
    }
    for(const [x,y,s] of [[133,53,6],[255,32,6],[327,57,4]]) {
      star(p,x,y+Math.sin(t*2+s)*2,s,'#ffdc42',navy);
    }
    p.image(fish.get(k),137,Math.round(Math.sin(t*3)*2)+2);
    p.image(title(),0,12);
  }
  return { frame, goldfish };
})();
