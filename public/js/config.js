// Which data layer the app uses:
//   'firebase' – the real thing: GitHub Pages + Firebase, live sync between all devices
//   'local'    – preview only: everything stays in this browser (tabs of the same browser sync live)
export const CONFIG = {
  backend: 'firebase',
  demo: false, // true = sample board + sample manager (demo / 123456) + preview ribbon (local only)
};
