// Which data layer the app uses:
//   'firebase' – the real thing: GitHub Pages + Firebase, live sync between all devices
//   'local'    – preview only: everything stays in this browser (tabs of the same browser sync live)
export const CONFIG = {
  backend: 'firebase',
  demo: false, // true = sample board + sample manager (demo / 123456) + preview ribbon (local only)
  // "Request a board" form (home page). Both are optional: without them the request is still saved
  // for the site owner on the manager page.
  requests: {
    web3formsKey: '14969107-8981-4a52-9e72-a3cbb4b2139a', // Web3Forms access key – emails each request to the site owner
    whatsapp: '972528372666', // the owner's WhatsApp number, international format without + (e.g. 972501234567)
  },
};
