const sharp = require('sharp');

async function prepareTransparentMark() {
  const source = 'public/assets/rambabu-telugu.png';
  const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const { width: w, height: h } = info;
  // Trace the portrait as a continuous shape so skin and hair retain their detail.
  const outline = Buffer.from(`<svg width="441" height="415" xmlns="http://www.w3.org/2000/svg"><path fill="white" d="M 174,105 C 169,89 171,74 181,61 C 191,47 205,41 220,42 C 238,41 257,48 265,61 C 271,72 271,91 270,107 Q 275,104 273,116 Q 272,127 265,132 Q 263,151 250,168 L 260,172 Q 277,179 292,191 L 315,205 Q 279,210 244,216 L 125,238 Q 139,218 164,204 L 190,184 L 197,175 Q 183,161 178,141 Q 170,139 168,126 Q 164,112 174,105 Z"/></svg>`);
  const portrait = await sharp(outline).blur(0.6).ensureAlpha().raw().toBuffer();
  const text = new Uint8Array(w*h);
  const gold = new Uint8Array(w*h);
  for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
    const p=y*w+x, i=p*4, r=data[i], g=data[i+1], b=data[i+2];
    const creamRegion=x>=10 && x<=420 && y>=256-x*.14 && y<=351-x*.15;
    const goldRegion=x>=123 && x<=328 && y>=288 && y<=389;
    if (creamRegion && r>125 && g>105 && b>70 && r>=g && g>b*1.03) text[p]=255;
    if (goldRegion && r>115 && g>72 && r>g*1.05 && b<g*.84) { text[p]=255; gold[p]=1; }
  }
  // Close small breaks in the lettering while preserving the larger letter counters.
  function morph(input, dilate) {
    const out=new Uint8Array(w*h);
    for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++) {
      let v=dilate?0:255;
      for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
        const n=input[(y+dy)*w+x+dx]; v=dilate?Math.max(v,n):Math.min(v,n);
      }
      out[y*w+x]=v;
    }
    return out;
  }
  const closed=morph(morph(morph(morph(text,true),true),false),false);
  // Fill tiny enclosed pinholes in the printed letters, keeping their open counters.
  const seen=new Uint8Array(w*h);
  for(let start=0;start<w*h;start++) {
    if(closed[start] || seen[start]) continue;
    const queue=[start]; seen[start]=1; let border=false;
    for(let k=0;k<queue.length;k++) {
      const p=queue[k], x=p%w, y=Math.floor(p/w);
      if(x===0 || x===w-1 || y===0 || y===h-1) border=true;
      for(const q of [x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1]) {
        if(q>=0 && !seen[q] && !closed[q]) { seen[q]=1; queue.push(q); }
      }
    }
    if(!border && queue.length<90) for(const p of queue) closed[p]=255;
  }
  for(let p=0;p<w*h;p++) {
    const i=p*4, a=closed[p];
    if(a && !text[p]) {
      const isGold=p/w>=300 && p%w>=123 && p%w<=328;
      const color=isGold?[232,177,74]:[242,220,177];
      [data[i],data[i+1],data[i+2]]=color;
    }
    let portraitAlpha=portrait[i+3];
    // Remove yellow matte pixels along the traced portrait edge only.
    const r=data[i], g=data[i+1], b=data[i+2];
    if(portraitAlpha && Math.floor(p/w)<175 && r>100 && g>80 && g>r*.68 && b<g*.8) {
      const x=p%w, y=Math.floor(p/w);
      let edge=false;
      for(let dy=-7;dy<=7 && !edge;dy++) for(let dx=-7;dx<=7;dx++) {
        const nx=x+dx, ny=y+dy;
        if(nx<0 || nx>=w || ny<0 || ny>=h || portrait[(ny*w+nx)*4+3]<100) { edge=true; break; }
      }
      if(edge) portraitAlpha=0;
    }
    data[i+3]=Math.max(portraitAlpha,a);
  }
  await sharp(data,{raw:{width:w,height:h,channels:4}}).png()
    .toFile('public/assets/rambabu-transparent-mark.png');
}

prepareTransparentMark().catch(error => { console.error(error); process.exitCode=1; });
