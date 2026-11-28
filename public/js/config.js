// Which data layer the app uses:
//   'local'    – preview: everything stays in this browser (tabs of the same browser sync live)
//   'firebase' – GitHub Pages + Firebase: real sync between all devices (next step)
export const CONFIG = {
  backend: 'local',
  demo: true, // show the sample board, sample manager (demo / 123456) and the preview ribbon
};
