// A family of translucent, closed curves on a deformed sphere.
// Draw directly at the display scale. Pause offscreen and on reduced motion.
const palettes = [
  ['#24e1ea','#1161fb','#6847fc','#cf64ff','#ff9aab'],
  ['#ffcf54','#ff7c39','#f43575','#b541eb','#ffb471'],
  ['#84ffe1','#009dd5','#2853f7','#9846ff','#e78cf8'],
];

export function initOrb() {
  const canvas = document.querySelector('#orb');
  // Prefer a CPU bitmap for the one-off path raster. On Chrome the GPU
  // path stalled compositing during the first second of the animation.
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const buttons = document.querySelectorAll('.art button');
  if (!ctx) return;
  const { sin, cos, PI } = Math;
  let active = 0;
  const steps = 96;
  const bands = 108;
  const angles = Array.from({length:steps},(_,i) => {
    const a = i/steps*PI*2;
    return [cos(a),sin(a),sin(2*a),cos(2*a),cos(3*a),sin(3*a)];
  });

  function draw() {
    const dark = document.documentElement.dataset.theme === 'dark';
    const colors = palettes[active];
    const unit = canvas.width / 1000;
    ctx.setTransform(unit,0,0,unit,canvas.width/2,canvas.height/2);
    ctx.clearRect(-500,-500,1000,1000);
    function halo(x,y,r,inner,outer) {
      const gradient = ctx.createRadialGradient(x,y,0,x,y,r);
      gradient.addColorStop(0,inner);
      gradient.addColorStop(1,outer);
      ctx.fillStyle=gradient;
      ctx.fillRect(x-r,y-r,r*2,r*2);
    }
    halo(10,25,468,colors[2]+'38',colors[1]+'00');
    halo(-136,-102,290,colors[0]+'6f',colors[0]+'00');
    halo(168,112,258,colors[4]+'8a',colors[4]+'00');

    const rotation = -.52;
    ctx.rotate(rotation);
    const tint = ctx.createLinearGradient(-300,-280,260,310);
    colors.forEach((color,i) => tint.addColorStop([0,.31,.57,.78,1][i],color));
    const light = ctx.createLinearGradient(-350,40,320,0);
    light.addColorStop(0,'#fff');
    light.addColorStop(.24,colors[0]);
    light.addColorStop(.53,'#ffffff');
    light.addColorStop(.89,colors[4]);
    light.addColorStop(1,'#ffffff');
    const phase = active*1.9;
    const p=sin(phase), q=cos(phase);
    const lift=.6;
    // Tilt changes across the shell to create folded, intersecting bands.
    for (let j=0;j<=bands;j++) {
      const u = j/bands, f=u*2-1;
      const tilt = f*1.15 + .22*sin(phase*1.2) + .27;
      const r=316 - 58*f*f;
      const h=154*f;
      const bend=cos(tilt), rise=sin(tilt);
      const twist=f*1.05, s=sin(twist), c=cos(twist);
      ctx.beginPath();
      for(const [x,y,s2,c2,c3,s3] of angles) {
        const wave = (s2*q+c2*p)*lift + (c3*q-s3*p)*.34;
        const rad=r + 36*wave;
        const X=rad*x;
        const Y=rad*y*bend + (h+105*wave)*rise;
        ctx.lineTo(X*c-Y*s,Y*c+X*s);
      }
      ctx.closePath();
      const shine=Math.pow(.5+.5*cos(PI*6*u+phase),6);
      ctx.globalAlpha=.15 + .12*(1-f*f);
      ctx.lineWidth=7.8;
      ctx.strokeStyle=tint;
      ctx.stroke();
      ctx.globalAlpha=(dark ? .43 : .5) + .18*shine;
      ctx.lineWidth=(j%6===0 ? 1.85 : .83);
      ctx.strokeStyle= j%6===0 || shine>.82 ? light : tint;
      ctx.stroke();
    }
    ctx.globalAlpha=1;
    halo(0,0,215,dark?'#bcd0ff52':'#ffffffa8','#ffffff00');
  }

  // Rasterize once per visual change. Only the compositor animates the surface.
  buttons.forEach((btn,i) => btn.onclick=()=>{
    active=i;
    buttons.forEach((b,k)=>b.setAttribute('aria-pressed',String(k===i)));
    draw();
  });
  let pending, initialized = false;
  function resize() {
    const size=Math.min(960,Math.round(canvas.clientWidth*Math.min(devicePixelRatio,1.5)));
    if(size && (!initialized || canvas.width!==size)) {
      initialized = true;
      canvas.width=canvas.height=size;
      draw();
    }
  }
  new ResizeObserver(()=>{
    clearTimeout(pending);
    pending=setTimeout(resize,120);
  }).observe(canvas);
  new IntersectionObserver(([entry])=>{
    canvas.style.animationPlayState=entry.intersectionRatio >= .25 ?'running':'paused';
  }, { threshold: .25 }).observe(canvas);
  let theme = document.documentElement.dataset.theme;
  addEventListener('themechange', () => {
    if (theme === document.documentElement.dataset.theme) return;
    theme = document.documentElement.dataset.theme;
    draw();
  });
  resize();
}

