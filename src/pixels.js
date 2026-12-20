// A tiny integer rasterizer. All sprites and scenery use the same pixel grid.
const Pixels = (() => {
  'use strict';
  const ink = '#18284f', cream = '#fff9e5', paper = '#fffef6';
  const make = (w, h) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas;
  };
  function random(seed) {
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  class Pen {
    constructor(canvas) {
      this.c = canvas;
      this.g = canvas.getContext('2d');
      this.g.imageSmoothingEnabled = false;
    }
    rect(x, y, w, h, color) {
      this.g.fillStyle = color;
      this.g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    }
    dot(x, y, color, s = 1) { this.rect(x, y, s, s, color); }
    clear() { this.g.clearRect(0, 0, this.c.width, this.c.height); }
    line(x, y, X, Y, color, size = 1) {
      x = Math.round(x); y = Math.round(y); X = Math.round(X); Y = Math.round(Y);
      const dx = Math.abs(X - x), sx = x < X ? 1 : -1;
      const dy = -Math.abs(Y - y), sy = y < Y ? 1 : -1;
      let e = dx + dy;
      for (;;) {
        this.dot(x, y, color, size);
        if (x === X && y === Y) break;
        const e2 = 2 * e;
        if (e2 >= dy) { e += dy; x += sx; }
        if (e2 <= dx) { e += dx; y += sy; }
      }
    }
    path(points, color, size = 1) {
      for (let i = 2; i < points.length; i += 2)
        this.line(points[i-2], points[i-1], points[i], points[i+1], color, size);
    }
    poly(points, color) {
      let min = Infinity, max = -Infinity;
      for (let i = 1; i < points.length; i += 2) {
        min = Math.min(min, points[i]); max = Math.max(max, points[i]);
      }
      for (let y = Math.round(min); y < max; y++) {
        const hits = [];
        for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
          const a = points[i+1], b = points[j+1];
          if ((a <= y && b > y) || (b <= y && a > y))
            hits.push(Math.round(points[i] + (points[j]-points[i]) * (y-a)/(b-a)));
        }
        hits.sort((a,b) => a-b);
        for (let i = 0; i + 1 < hits.length; i += 2)
          this.rect(hits[i], y, Math.max(1, hits[i+1]-hits[i]), 1, color);
      }
    }
    oval(x, y, rx, ry, color) {
      rx = Math.round(rx); ry = Math.round(ry);
      if (ry < 1) return this.rect(x-rx,y,rx*2+1,1,color);
      for (let i = -ry; i <= ry; i++) {
        const a = Math.round(rx * Math.sqrt(1-i*i/((ry+.28)*(ry+.28))));
        this.rect(x-a, y+i, 2*a+1, 1, color);
      }
    }
    round(x, y, w, h, r, color) {
      r = Math.max(0, Math.min(r, Math.floor(w/2), Math.floor(h/2)));
      this.rect(x+r,y,w-2*r,h,color);
      this.rect(x,y+r,w,h-2*r,color);
      if (r < 2) return;
      for (let i = 0; i < r; i++) {
        const a = Math.round(Math.sqrt((r-.25)**2 - (r-i-.5)**2));
        this.rect(x+r-a,y+i,w-2*r+2*a,1,color);
        this.rect(x+r-a,y+h-i-1,w-2*r+2*a,1,color);
      }
    }
    image(img, x, y, scale = 1, flip = false) {
      const w = Math.round(img.width*scale), h = Math.round(img.height*scale);
      x = Math.round(x); y = Math.round(y);
      if (flip) {
        this.g.save(); this.g.translate(x+w,y); this.g.scale(-1,1);
        this.g.drawImage(img,0,0,w,h); this.g.restore();
      } else this.g.drawImage(img,x,y,w,h);
    }
    text(str, x, y, size, color, align = 'center', stroke = 0, edge = ink) {
      const g = this.g;
      g.font = size+'px Recess, monospace';
      g.textAlign = align;
      g.textBaseline = 'middle';
      x = Math.round(x); y = Math.round(y);
      if (stroke) {
        g.lineWidth = stroke*2;
        g.lineJoin = 'round';
        g.strokeStyle = edge;
        g.strokeText(str,x,y);
      }
      g.fillStyle = color;
      g.fillText(str,x,y);
    }
  }
  function paint(w,h,draw) {
    const p = new Pen(make(w,h));
    draw(p);
    return p.c;
  }
  function tint(img, color) {
    return paint(img.width,img.height,p => {
      p.image(img,0,0);
      p.g.globalCompositeOperation = 'source-in';
      p.rect(0,0,img.width,img.height,color);
    });
  }
  // Expand the silhouette by a whole number of pixels. Padding is part of the sprite.
  function outline(img, color = ink, r = 1, drop = 0) {
    const shade = tint(img,color);
    return paint(img.width,img.height,p => {
      for (let y = -r; y <= r+drop; y++) {
        const off = y > 0 ? Math.max(0,y-drop) : y;
        const x = Math.round(Math.sqrt(r*r-off*off));
        for (let k = -x; k <= x; k++) p.image(shade,k,y);
      }
      p.image(img,0,0);
    });
  }
  const star = (p,x,y,r,fill = '#ffe34d',border = ink) => {
    const shape = (size,c) => p.poly([0,-1,.34,-.35,1,-.25,.51,.21,.63,.94,0,.61,-.63,.94,-.51,.21,-1,-.25,-.34,-.35].map((v,i)=>(i%2 ? y : x)+v*size),c);
    if (border) shape(r+2,border);
    shape(r,fill);
    if (r>3) p.rect(x-1,y-2,2,2,paper);
  };
  function shine(p,x,y,s=3,color=paper) {
    p.rect(x-s,y,s*2+1,1,color); p.rect(x,y-s,1,s*2+1,color);
    if(s>2) p.rect(x-1,y-1,3,3,color);
    if(s>4) { p.rect(x-1,y-2,3,5,color); p.rect(x-2,y-1,5,3,color); }
  }
  function bubble(p,x,y,r) {
    p.oval(x,y,r+1,r+1,'#259bdf');
    p.oval(x,y,r,r,'#e1ffff');
    p.oval(x,y,r-1,r-1,'#6cdef5');
    p.oval(x+.6,y-.5,Math.max(0,r-2),Math.max(0,r-2),'#52c9f1');
    p.rect(x-r+1,y-Math.floor(r*.55), r>=4?2:1,r>=4?2:1,paper);
    if(r>=4) p.dot(x+1,y+r-1,paper,1);
  }
  return { ink, cream, paper, random, make, Pen, paint, tint, outline, star, shine, bubble };
})();
