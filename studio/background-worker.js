import {backgroundMask} from './background-selection.js?v=23';

self.onmessage = ({data}) => {
  try {
    const mask = backgroundMask(data.pixels,data.width,data.height,data.seed,data.tolerance);
    self.postMessage({mask},[mask.buffer]);
  } catch (error) { self.postMessage({error:error.message}); }
};
