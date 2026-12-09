import { useEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import { startGardenWalk } from './scene.js';
import './garden-walk.css';

// Draft prototype route: /garden/walk
export default function GardenWalk() {
  const root = useRef(null);
  useEffect(() => startGardenWalk(root.current), []);
  return (
    <div className="garden-walk" ref={root}>
      <a className="gw-back" href="/garden" aria-label="Back to your garden"><ArrowLeft size={18} aria-hidden="true" /></a>
      <canvas id="stage" className="gw-stage" aria-label="A cut-paper garden you can walk through" />
      <div className="top"><div><h1>Your garden of kindness</h1><p>Walk your horse along the path. Stop at a planting and rejoice in it.</p></div><span className="note">Prototype with example plantings</span></div>
      
      <div className="sheet" id="sheet" hidden role="dialog" aria-labelledby="sh1">
       <div className="step" id="st1"><img id="shPhoto" alt="" /><small id="shPhotoNote">Example photo. Members add their own when they plant.</small>
        <h2 id="sh1">See it clearly</h2><p>This didn't happen on its own. It grew from what you gave, and it could have gone another way.</p>
        <div className="row"><button className="primary" id="see">I see it</button><label className="file">Use your own photo<input type="file" id="file" accept="image/*" /></label></div></div>
       <div className="step" id="st2" hidden><h2>Rejoice</h2><p>Name what your giving made possible, then hold to water it.</p>
        <div className="fill"><label>I gave<input id="gave" placeholder="an hour setting out chairs" /></label><label>and this opened<input id="opened" placeholder="a room of welcome" /></label></div>
        <button className="primary" id="hold">Hold to water<i /></button></div>
       <div className="step" id="st3" hidden><h2>Rejoiced</h2><p id="said"></p><div className="row"><button className="primary" id="done">Back to the path</button><button id="again">Rejoice again</button></div></div>
      </div>
      <div className="bar" id="bar"><div className="cap" id="cap" hidden aria-live="polite"><small id="capField"></small><strong id="capTitle"></strong><em id="capSaid" hidden></em></div>
      <div className="ctl"><button id="back" aria-label="Walk back">‹</button><button className="primary" id="water" hidden>Rejoice</button><button id="fwd" className="primary">Walk on ›</button></div></div>
    </div>
  );
}
