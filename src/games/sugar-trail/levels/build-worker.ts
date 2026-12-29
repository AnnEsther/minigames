import type { Picture } from '../core/types';
import { buildLevel } from './build';

/** Building takes seconds, so it runs here to keep the page responsive. */
self.addEventListener('message', (e: MessageEvent<Picture>) => self.postMessage(buildLevel(e.data, 3000)));
