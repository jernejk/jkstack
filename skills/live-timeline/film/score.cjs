// "Meridian" — an original, deterministic 120 BPM chamber-synth miniature.
// Each half-bar starts on the edit grid. The eclipse thins the rhythm and the replay opens it out.
'use strict';
const fs = require('node:fs');
module.exports = edit => {
  const rate = 48000, seconds = edit.frames/edit.fps, length = rate*seconds;
  const mix = new Float32Array(length*2), tau = Math.PI*2, {sin, exp, min, max} = Math;
  let seed = 9153;
  const noise = () => (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2147483648-1;
  const pitch = key => 440*2**((key-69)/12);
  function play(start, duration, amp, pan, sample) {
    const a = Math.round(start*rate), b = min(length,a+Math.round(duration*rate));
    const left = amp*Math.sqrt(.5-pan/2), right = amp*Math.sqrt(.5+pan/2);
    for (let i=max(a,0); i<b; i++) {
      const t=(i-a)/rate;
      const signal=sample(t)*min(1,(b-i)/315);
      mix[2*i]+=signal*left; mix[2*i+1]+=signal*right;
    }
  }
  function pluck(at,key,amp,pan) {
    const w=tau*pitch(key);
    play(at,2.6,amp,pan,t => (1-exp(-t*265))*exp(-t*2.8)*
      (sin(w*t+.43*sin(w*t*2.001)*exp(-13*t))+.3*sin(w*t*2.004)+.11*sin(w*t*3.01)*exp(-8*t)));
  }
  function bow(at,key,dur,amp,pan) {
    const w=tau*pitch(key);
    play(at,dur+.94,amp,pan,t => {
      const swell = min(1,t*2.8)*min(1,max(0,dur+.94-t))**2;
      return swell*(.5*sin(w*t+.11*sin(t*3))+.35*sin(w*1.002*t)+.15*sin(w*2.001*t));
    });
  }
  function pulse(at,amp) {
    play(at,.56,amp,0,t=>(1-exp(-t*590))*exp(-10*t)*sin(tau*(51*t+1.45*(1-exp(-43*t)))));
  }
  function brush(at,dur,amp,pan,reverse=false) {
    let a=0,b=0;
    play(at,dur,amp,pan,t=>{
      a+=.29*(noise()-a); b+=.068*(a-b);
      return (a-b)*(reverse ? (t/dur)**2 : exp(-5*t/dur))*min(1,310*t);
    });
  }
  const chords = [
    [38,50,57,60,65,76], [34,53,57,62,65,72], [41,53,55,60,69,72],
    [36,48,55,62,64,67], [31,50,53,58,65,69], [33,52,55,62,64,69],
    [34,50,53,60,65,69], [41,48,55,60,65,69]
  ];
  const progressions = {cover:[0,1,2,3], sweep:[0,1,2,3], eclipse:[4,0,5,5], plates:[1,2,3,0],
    compass:[4,1,2,3], orbits:[0,6,4,3], trails:[2,3,1,7], measure:[6,3,2,7], horizon:[1,2,3,7]};
  edit.shots.forEach((s,i)=>{
    const start=s.start/edit.fps, dur=s.frames/edit.fps;
    const open=['trails','measure','compass'].includes(s.art);
    const quiet=['cover','eclipse','horizon'].includes(s.art);
    const end=i===edit.shots.length-1;
    if (i) brush(start-.41,.45,.046,-.3,true);
    for (let bar=0;bar<dur/2;bar++) {
      const at=start+bar*2, span=min(2,dur-bar*2);
      const chord=chords[(progressions[s.art] || progressions.sweep)[bar%4]];
      chord.slice(1,5).forEach((key,j)=>bow(at-.06,key,span,.055,[.3,-.58,.7,-.25][j]));
      bow(at,chord[0],span,.112,0);
      const pattern = bar%2 ? [3,4,5,3,2] : [2,3,4,5,3];
      const times = bar%2 ? [0,.5,.875,1.25,1.75] : [0,.375,.75,1.5,1.75];
      times.forEach((offset,j)=>{
        if (offset>=span || (quiet && j%2) || (end && at+offset>=seconds-2)) return;
        const key=chord[pattern[j]] + (j===0 && bar%2===0 ? 12:0);
        pluck(at+offset,key,(j===0?.137:.077)*(quiet?.82:1),j%2?-.4:.35);
      });
      if (open && span>1) pluck(at+1.25,chord[4]+12,.060,-.43);
      for (let k=0;k<span;k++) {
        const t=at+k;
        if (!quiet || (!bar && !k)) pulse(t,.175);
        if (!quiet) {
          brush(t+.25,.16,.057,-.44);
          brush(t+.51,.24,.071,.21);
          if (open) { brush(t+.75,.13,.042,.6); pulse(t+.75,.069); }
        }
      }
    }
  });
  // Two cross-channel reflections and an early low-pass for air behind the attacks.
  const reflect = [0,0];
  for (let i=0;i<length;i++) {
    const tail=min(1,(length-i)/(rate*2.1)), fade=min(1,i/144)*tail*tail;
    for (let j=0;j<2;j++) {
      const k=i*2+j, d=k-(j?36001:23999);
      reflect[j]+=.33*((d>=0?mix[d]:0)-reflect[j]);
      mix[k]=(mix[k]+reflect[j]*.243)*fade;
    }
  }
  fs.writeFileSync('score.f32',Buffer.from(mix.buffer),{flag:'wx'});
};
