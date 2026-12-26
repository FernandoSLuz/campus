// Star-map coordinates are fractions of the original fitted viewport, with
// positive Y downward. Working in inverse zoom keeps the point under a pinch
// fixed during every intermediate frame, regardless of aspect ratio.
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
const home = () => ({x:0,y:0,span:1});
export function moveChart(view, from, to, factor=1) {
  const span=clamp(view.span*factor,.17,1);
  const limit=(1-span)*.5;
  return {span, x:clamp(view.x+from.x*view.span-to.x*span,-limit,limit),
    y:clamp(view.y+from.y*view.span-to.y*span,-limit,limit)};
}
export function chartPose(a,b,t) {
  const k=1-Math.pow(1-clamp(t,0,1),3);
  return {x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k,span:a.span+(b.span-a.span)*k};
}

export function starMap(canvas,{active,wake,signal,animate}) {
  // Labels are interactive islands over the canvas. A pinch often starts
  // on one of them. Keep capture on a stable surface as labels move.
  const surface=canvas.parentElement ?? canvas;
  const onMap=e=>surface===canvas || e.target===canvas || e.target?.closest?.(".flight-labels");
  const fingers=new Map();
  let current=home(), motion, gesture, consumed=false;
  function reset() {
    current=home();
    motion=gesture=null;
    fingers.clear();
    consumed=false;
  }
  function stop() { motion=gesture=null; fingers.clear(); }
  function fly(target,duration=230,id) {
    if (!animate()) { current=target; motion=null; }
    else motion={start:performance.now(),duration,from:current,to:target,id};
    wake();
  }
  function step(now) {
    if(!motion) return;
    const t=animate() ? (now-motion.start)/motion.duration : 1;
    if(t>=1) {
      const {to,id}=motion;
      motion=null;
      current=to;
      return id;
    }
    current=chartPose(motion.from,motion.to,t);
  }
  function zoom(ratio,anchor={x:0,y:0}) {
    if(!active())return;
    const v=motion?.id ? current : motion?.to ?? current;
    const dest=ratio ? moveChart(v,anchor,anchor,ratio) : home();
    if (v.span===dest.span && !motion) return;
    fly(dest,ratio?174:312);
  }
  function normalized(x,y) {
    const b=canvas.getBoundingClientRect();
    return {x:(x-b.left)/b.width-.5,y:(y-b.top)/b.height-.5};
  }
  function sample() {
    const [a,b]=fingers.values();
    return b ? {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))} : a;
  }
  surface.addEventListener("wheel",e=>{
    if(!active() || !onMap(e))return;
    e.preventDefault();
    const unit=e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1;
    zoom(Math.exp(clamp(e.deltaY*unit*.0015,-.72,.72)),normalized(e.clientX,e.clientY));
  },{signal,passive:false});
  surface.addEventListener("pointerdown",e=>{
    if(!active() || !onMap(e) || e.button!==0) return;
    motion=null;
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    consumed=fingers.size>1;
    gesture=sample();
  },{signal});
  surface.addEventListener("pointermove",e=>{
    if(!active() || !gesture || !fingers.has(e.pointerId))return;
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const next=sample();
    if(!consumed && Math.hypot(next.x-gesture.x,next.y-gesture.y)<5)return;
    if(e.target!==canvas && canvas.setPointerCapture && !canvas.hasPointerCapture(e.pointerId))
      canvas.setPointerCapture(e.pointerId);
    consumed=true;
    const before=normalized(gesture.x,gesture.y), after=normalized(next.x,next.y);
    current=moveChart(current,before,after,next.d?gesture.d/next.d:1);
    gesture=next;
    wake();
  },{signal});
  for(const type of ["pointerup","pointercancel","lostpointercapture"])
    surface.addEventListener(type,e=>{
      if(type==="lostpointercapture" && canvas.hasPointerCapture?.(e.pointerId)) return;
      if(!fingers.delete(e.pointerId)) return;
      gesture=fingers.size?sample():null;
      if(!gesture && consumed)wake();
    },{signal});
  surface.addEventListener("click",e=>{
    if(active() && consumed && e.detail && onMap(e)) {
      e.preventDefault();
      e.stopPropagation();
    }
  },{capture:true,signal});
  return {
    reset,stop,step,zoom,
    target(point,width,height) {
      if(!point || !animate())return false;
      const x=point.x/width-.5,y=point.y/height-.5;
      const span=Math.min(.36,current.span*.83);
      fly({x:current.x+x*current.span,y:current.y+y*current.span,span},430,point.node.id);
      return true;
    },
    get consumed(){return consumed},
    get pose(){return current},
    get moving(){return !!motion || !!(gesture && consumed)},
  };
}
