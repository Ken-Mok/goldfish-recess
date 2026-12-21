// Pixel icons double as props on the playing field.
const Icons = (() => {
  'use strict';
  const { paint, outline, ink, paper, cream, star } = Pixels;
  const gold='#ffcb32', orange='#f27b27', red='#f94b4c', pink='#ff9188', blue='#3287e8', sky='#70dfff';
  const shapes = {
    direct(p) {
      p.rect(5,10,14,4,ink);p.rect(5,11,14,2,'#21bc96');
      for(const [x,c] of [[1,blue],[14,red]]) {
        p.round(x,4,9,16,2,ink);p.rect(x+1,5,7,14,c);
        p.rect(x+2,6,5,9,paper);p.rect(x+2,6,5,3,sky);
        p.rect(x+3,16,3,2,cream);
      }
    },
    server(p) {
      for(const y of [3,12]) {
        p.round(2,y,20,9,2,ink);p.rect(3,y+1,18,7,blue);
        p.rect(4,y+1,16,2,sky);p.rect(5,y+4,8,2,ink);
        p.rect(16,y+4,3,2,y===3?gold:'#64ffad');
      }
    },
    quizBrush(p) {
      p.round(3,4,17,15,2,ink);p.rect(4,5,15,13,'#9e2e3c');
      p.rect(2,5,2,13,orange);p.rect(19,5,2,13,orange);
      p.rect(4,6,14,2,gold);p.rect(5,15,12,2,'#df7652');
      p.poly([18,2,22,5,12,15,8,15,8,11],ink);
      p.poly([18,3,20,5,13,12,11,10],gold);
      p.poly([11,10,14,13,9,19,6,20,7,16],ink);
      p.rect(9,14,2,2,cream);p.rect(5,21,4,1,ink);
    },
    quizAirmail(p) {
      p.round(1,5,22,15,2,ink);p.rect(2,6,20,13,cream);
      for(const x of [3,9,15]) {
        p.rect(x,6,3,1,blue);p.rect(x+3,18,3,1,'#d65158');
      }
      p.path([2,8,12,15,21,8],'#5385aa');
      p.path([3,17,8,13],'#5385aa');p.path([21,17,16,13],'#5385aa');
      p.rect(12,2,10,11,ink);p.rect(13,3,8,9,'#83cfff');
      p.path([15,10,15,6,16,5,18,5,19,6,19,10],ink);p.rect(16,8,3,1,ink);
    },
    quizFlask(p) {
      p.poly([8,2,16,2,16,10,21,18,21,21,3,21,3,18,8,10],ink);
      p.poly([10,4,14,4,14,11,19,19,19,20,5,20,5,19,10,11],'#dbfff4');
      p.poly([8,15,11,15,13,16,16,15,19,19,19,20,5,20,5,19],'#22ad9d');
      p.rect(7,2,10,3,ink);p.rect(8,3,8,1,'#82e4d3');
      p.rect(8,17,2,2,'#83ffe1');p.rect(14,17,2,1,'#166b66');
      p.dot(18,6,gold,3);p.dot(20,10,sky,2);
    },
    network(p) {
      p.oval(12,12,10,10,blue);p.oval(12,11,9,9,sky);
      p.poly([4,10,7,5,12,4,14,7,9,10,10,14,6,13],'#26b873');
      p.poly([16,6,20,9,18,15,14,19,12,15,13,12,17,11],'#27bf7a');
      p.path([4,15,7,18,12,19,18,17,21,13],cream);
      p.dot(5,14,gold,3);p.dot(17,15,gold,3);
    },
    chest(p) {
      p.round(2,5,20,15,3,'#943d38');p.round(3,4,18,8,3,'#ec7042');
      p.rect(4,6,16,2,'#ffa557');
      for(const x of [4,17]) p.rect(x,5,3,15,gold);
      p.rect(2,11,20,3,ink); p.rect(2,11,20,1,gold);
      p.rect(9,10,6,7,ink);p.rect(10,11,4,5,gold);p.rect(11,12,2,2,ink);
      p.rect(3,18,17,2,orange);
    },
    float(p) {
      p.rect(11,2,2,19,ink);p.oval(12,10,6,7,'#bc2546');
      p.oval(11,9,5,6,red);p.rect(8,6,3,2,cream);
      p.round(6,10,13,5,2,cream);p.rect(8,15,8,2,'#ffdaae');
      p.rect(3,18,18,2,blue);p.rect(7,20,9,1,sky);p.dot(5,17,sky,2);
    },
    fish(p,golden=false) {
      const c=golden?gold:sky;
      p.poly([1,6,9,10,8,14,1,18],c);
      p.oval(14,12,8,6,golden?orange:blue);
      p.oval(14,11,7,5,c);p.rect(10,14,9,2,cream);
      p.dot(17,9,ink,3);p.dot(18,9,paper);
      p.poly([8,10,11,4,16,6,14,9],golden?orange:'#2997dc');
      p.rect(9,11,4,2,paper);
    },
    goldFish(p) { shapes.fish(p,true); },
    boat(p) {
      p.poly([1,11,6,14,17,14,21,10,20,17,17,20,5,20],red);
      p.rect(5,15,14,2,gold);p.rect(6,18,10,1,cream);
      p.oval(17,9,4,4,'#169074');p.rect(16,8,6,4,'#65d042');
      p.dot(17,7,ink,2);p.line(16,6,13,3,orange,2);
      p.line(5,5,12,19,ink,2);p.line(6,5,12,18,gold);
      p.rect(3,20,16,1,sky);
    },
    basket(p) {
      p.oval(12,12,10,10,'#a44432');p.oval(12,11,9,9,orange);
      p.oval(11,10,7,7,'#ffad45');p.rect(11,2,2,20,ink);
      p.rect(2,11,20,2,ink);p.path([6,4,8,8,8,15,6,19],ink);
      p.path([17,4,15,8,15,15,17,19],ink);p.rect(8,5,2,2,cream);
    },
    skewer(p) {
      p.line(3,20,19,4,'#b85b33',2);
      for(const n of [0,1,2]) {
        const x=8+5*n,y=16-5*n;
        p.oval(x,y,4,4,'#b75a24');p.oval(x,y-1,3,3,orange);
        p.oval(x,y-2,3,2,gold);p.rect(x-2,y-3,2,2,cream);
      }
    },
    tea(p) {
      p.path([14,10,16,3,21,3],red,2);
      p.poly([5,7,19,7,17,21,7,21],cream);
      p.poly([6,9,18,9,16,20,8,20],'#c36b33');
      p.rect(4,6,16,2,'#57bde9');p.rect(8,13,8,4,'#ffe581');
      p.rect(8,9,2,4,paper);
    },
    trophy(p) {
      for(const x of [2,13]) {
        p.round(x,5,9,9,3,ink); p.round(x+1,6,7,7,2,gold);
        p.round(x+2,7,5,4,1,ink);
      }
      p.rect(10,13,4,6,orange);
      p.rect(9,17,6,2,gold);p.rect(7,19,10,2,'#9e5b42');
      p.rect(7,18,10,1,cream);
      p.oval(11.5,10,5,5,orange);
      p.rect(6,4,12,7,orange);p.rect(6,4,10,6,gold);
      p.oval(11,9,5,4,gold); p.rect(5,3,14,2,gold);
      p.rect(6,3,9,1,cream); p.rect(8,6,2,4,cream);p.dot(10,10,cream);
    },
    start(p) {
      p.poly([6,3,9,3,21,11,21,14,9,22,6,22],'#ab2e4c');
      p.poly([6,3,9,3,21,11,9,19,6,19],red);
      p.rect(8,5,2,8,'#ffbc7e');p.rect(10,6,2,2,'#ffbc7e');
    },
    gamepad(p) {
      p.rect(10,3,4,3,ink);p.rect(10,2,8,2,ink);
      p.poly([1,16,3,8,5,6,19,6,21,8,23,16,22,20,18,20,15,17,9,17,6,20,2,20],'#5653a0');
      p.poly([2,16,4,8,6,6,18,6,20,8,22,16,21,18,19,18,15,15,9,15,5,18,3,18],'#87a9f3');
      p.rect(5,7,13,1,'#d5efff'); p.rect(7,9,2,6,ink);p.rect(5,11,6,2,ink);
      p.oval(15,13,1,1,gold);p.oval(18,10,1,1,red);
    },
    book(p) {
      p.round(2,5,20,15,2,blue);p.rect(10,6,4,15,'#2362af');
      p.rect(3,4,8,13,paper);p.rect(13,4,8,13,paper);
      p.rect(11,6,2,12,'#7fbdec');
      for(let i=0;i<3;i++) {
        p.rect(5,8+i*3,5,1,blue);p.rect(14,8+i*3,5,1,blue);
      }
      p.rect(15,3,3,7,red);
    },
    sound(p) {
      p.poly([2,9,6,9,11,4,13,4,13,20,11,20,6,15,2,15],blue);
      p.rect(3,9,3,6,sky); p.rect(10,8,2,7,sky);
      p.path([16,9,17,10,17,14,16,15],ink);
      p.path([19,6,21,8,21,16,19,18],ink);
    },
    mute(p) {
      p.poly([2,9,6,9,11,4,13,4,13,20,11,20,6,15,2,15],'#8dacca');
      p.line(16,9,21,14,red,2);p.line(21,9,16,14,red,2);
    },
    expand(p) {
      for (const x of [4,15]) for(const y of [4,15]) {
        p.rect(x,y===4?4:18,6,2,'#324575');
        p.rect(x===4?4:18,y,2,6,'#324575');
      }
    },
    shrink(p) {
      for (const x of [3,14]) for(const y of [3,14]) {
        p.rect(x,y===3?8:14,7,2,'#324575');
        p.rect(x===3?8:14,y,2,7,'#324575');
      }
    },
    pause(p) { p.rect(5,4,5,16,blue);p.rect(14,4,5,16,blue); },
    back(p) { p.poly([2,11,11,3,11,8,21,8,21,15,11,15,11,20,2,13],red); },
    close(p) { p.line(5,5,16,16,red,3); p.line(16,5,5,16,red,3); },
    star(p) { star(p,12,12,10,gold,null);p.rect(10,10,2,4,cream); },
    shell(p,golden=false) {
      const mid=golden?gold:'#ff8d91', low=golden?orange:'#dd446e';
      p.oval(12,18,6,3,low);
      p.poly([10,20,2,13,2,9,4,7,7,7,8,4,11,4,12,3,15,4,16,6,20,7,21,10,23,12,14,20],mid);
      p.poly([5,7,7,7,10,17],low);p.poly([11,5,13,5,12,17],low);p.poly([17,6,19,8,14,17],low);
      p.rect(10,18,5,2,cream);p.rect(3,9,2,3,paper);
      p.rect(8,5,3,2,paper);p.rect(13,5,2,2,paper); p.rect(17,8,3,2,cream);
    },
    goldShell(p) { shapes.shell(p,true); },
    bun(p) {
      p.round(4,16,16,4,1,'#ff8057'); p.rect(6,17,12,2,'#ffd265');
      p.oval(12,13,10,6,'#eba96e');p.oval(12,11,9,6,cream);
      p.oval(12,6,4,2,'#ffd38e');p.rect(10,4,3,2,paper);
      p.path([8,5,6,8,6,10],'#f0b26e');p.path([16,5,17,7,18,10],'#f0b26e');
      p.rect(8,11,2,3,ink);p.rect(14,11,2,3,ink);p.rect(11,14,2,1,red);
    },
    bomb(p) {
      p.path([11,8,12,4,15,3,17,4],ink,2);
      p.rect(9,5,6,3,'#464377'); p.oval(12,14,8,7,'#332f62');
      p.oval(11,13,6,5,'#505281'); p.rect(7,10,3,2,'#b5d9f2');
      p.path([9,14,10,15,11,14],paper); p.path([14,14,15,15,16,14],paper);
      p.oval(18,4,2,2,orange); p.dot(18,3,gold,2);
    },
    light(p) {
      p.round(5,2,14,20,3,'#34466b');
      for (const [k,c] of [red,gold,'#28e48f'].entries()) {
        p.oval(12,6+k*6,3,2,c);p.dot(11,5+k*6,paper);
      }
    },
    plane(p) {
      p.poly([1,6,22,4,10,21,8,14],sky);
      p.poly([1,6,22,4,8,14],paper);
      p.poly([8,14,22,4,12,16,10,21],blue);
      p.poly([11,14,22,4,18,19],cream);
      p.rect(5,7,6,1,'#a5dfea');
    },
    balloon(p) {
      p.path([12,16,12,19,10,21],ink);
      p.oval(12,10,7,8,'#c22b51');p.oval(11,9,6,7,red);
      p.rect(8,5,2,4,cream);p.rect(9,4,2,2,cream);
      p.rect(11,18,3,1,pink);
    },
    goldBalloon(p) {
      p.path([12,16,12,19,10,21],ink);
      p.oval(12,10,7,8,orange);p.oval(11,9,6,7,gold);
      star(p,12,9,4,cream,null);
      p.rect(11,18,3,1,gold);
    },
    note(p) {
      p.rect(8,5,3,13,'#3a58ac');p.rect(18,3,3,13,'#3a58ac');
      p.poly([8,5,21,2,21,7,8,10],blue);
      p.oval(6,18,4,3,blue);p.oval(16,16,4,3,blue);
      p.rect(4,16,3,1,sky);p.rect(14,14,3,1,sky);
    },
    memory(p) {
      p.round(2,3,20,17,2,orange);p.round(3,4,18,14,1,'#326879');
      p.poly([9,5,15,5,18,7,18,10,14,13,14,14,11,14,11,11,14,9,14,7,10,7,10,9,7,9,7,7],cream);
      p.rect(11,15,3,2,cream);p.rect(4,19,4,1,cream);
    },
    hurdle(p) {
      p.rect(4,8,3,13,blue);p.rect(17,8,3,13,blue);
      p.rect(2,5,20,6,paper);p.rect(2,10,20,1,'#83afe3');
      for(const x of [3,10,17]) p.poly([x,5,x+4,5,x+2,10,x-2,10],red);
      p.rect(2,19,7,2,sky); p.rect(15,19,7,2,sky);
    },
    calc(p) {
      p.round(4,2,16,20,2,'#a45d92');p.rect(5,3,14,16,'#ffa3b2');
      p.rect(6,4,12,5,ink);p.rect(7,5,10,3,'#acefe2');
      for(const x of [6,11,16]) for(const y of [11,16]) p.rect(x,y,3,3,x===16?gold:cream);
    }
  };
  const cache=new Map();
  function get(name) {
    if(!cache.has(name)) cache.set(name,outline(paint(24,24,shapes[name])));
    return cache.get(name);
  }
  function html(name,extra='') {
    return '<canvas aria-hidden="true" width="24" height="24" class="pixel-icon '+extra+'" data-icon="'+name+'"></canvas>';
  }
  function fill(root) {
    root.querySelectorAll('[data-icon]').forEach(el=>{
      const pen=new Pixels.Pen(el);
      pen.clear(); pen.image(get(el.dataset.icon),0,0);
    });
  }
  return {get,html,fill};
})();
