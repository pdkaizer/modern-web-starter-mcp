// Netlify Function: the project downloads get_starter links to, at
// /starter.zip?site=…. The handler is in src/entry/http.ts.

import { handleStarterRequest } from '../../dist/entry/http.js';

export default (request) => handleStarterRequest(request);

// Netlify reads this object when it deploys, so it must stay a plain literal.
export const config = {
  path: '/starter.zip',
  rateLimit: {
    // Each download builds a whole project, and a person needs one or two.
    windowLimit: 10,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};
