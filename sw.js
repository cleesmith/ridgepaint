// Painter caches each release separately, within this deployment's scope.
const APP_ROOT = self.registration.scope;
const CACHE_PREFIX = 'ridgepaint-' + encodeURIComponent(new URL(APP_ROOT).pathname) + '-';
const CACHE_NAME = CACHE_PREFIX + 'stage-92-e14d74e8b98f';
const INDEX = new URL('index.html', APP_ROOT).href;

// Exact URLs used by this release, including the on-demand image worker.
const PRECACHE = new Map([
  ["favicon.ico","sha256-zGreFAUNi4S97l/EFmMIThHLZEFInUKWQk76zkFxKSM="],
  ["index.html","sha256-YT8OJuKC5bZ1HOvxkSuaFYLLZYHhy6SPXZHXNIw3v6g= sha256-vETFjg8bCiaRIdK7uG9fDZYddEIgMS/pOu/8rGc8YkM="],
  ["studio/airbrush.js?v=34","sha256-3PhI8QXDyg63tu2r/ssoPP1xyF3ah891+2sDqZSnPoI= sha256-UCd94DCFgYplpnCVU7x68b4AaUv1uBLCyJRCDC9NzX4="],
  ["studio/app.js?v=92","sha256-rGsDG5remJRYNM1pR4h7084IqWNvLanrQehubRhqEHs= sha256-/UVmkXEcHw06RJmv6C4cwksxb3JvPp/ampM+gGZm6rw="],
  ["studio/background-controls.js?v=23","sha256-19JmJFhoy33IpZIqjr9fRmy9WAQNTwoF3QcFnAWFWGA= sha256-JbsADrU5BS+PUanR2XIV1ZeI2EBqsTUZUXOdjSd83vQ="],
  ["studio/background-gpu.js?v=34","sha256-sdxaYX8X44n4fM1pWvTO66gal++JXQlbadWZo44BpII= sha256-4HBsSAqKRSPZPxoY4A+i5u11w6m3d7jywQUjRJFHe6A="],
  ["studio/background-selection.js?v=23","sha256-a2DxgSasPsLJJqHLq2mQKzmUfR3oxPRAOa5dXzi20Tg= sha256-HvAAQQmZyj6hzxyIxnk6SvDH8KN3ijtx3JTQDCVSkgw="],
  ["studio/background-worker.js?v=23","sha256-ObswZvSwo523+J1SYYvBo7N5glz8dsVYZjiy5iMuzyo= sha256-PpgqBmAmWucAxMplEDuCzObQuGG9RFNb24MVzLGBYVs="],
  ["studio/benchmark.js?v=92","sha256-JH2zlQLkEA5cLwA27/VB2x9Rswe7KcYIhN8GVaIY1bQ= sha256-dPUMPleekjlhFAYB2u+l0Ld5TD/X/OdzRqg+HCPfU1g="],
  ["studio/blend-modes.js?v=56","sha256-4s8CkLZht+Lit5RZ4UCuu/sZd4/vjtiFEfWACQiLx5g= sha256-dX96rJ2b/dUUzGmxnZRLawfm3HiVwB4Az8Fl8k6IGMs="],
  ["studio/brush-cursor.js?v=37","sha256-6DuowtKBPTQy9xdhVEFmozK8qowAIP4HAmlzXpcCTqM= sha256-B//d4a5WHcyFXwRCBdyR8ihaOfud28mreuQ+3niF+ig="],
  ["studio/brush-memory.js?v=85","sha256-RHlSfMVnv+P8y/U07YuHuYGYxpbsiPEoToXCBdh4y3c= sha256-eDm8m/0dJFepTnCzvnwLy3/WsQbnVUnxUoTyelLYnwo="],
  ["studio/brush-tip.js?v=84","sha256-fBTPt6J4BVTFAKm0AhgMxx8f/rZC9RJijdBEg0tqUxM= sha256-s3sXkechA3SK8nu7SuRoSXQH8HOwXwsC4Y1IhfTS2us="],
  ["studio/brush.js?v=92","sha256-4OHPANtYu7ltEsTG+PVBaz3hlgXXuDQloxNOWw+J8wc= sha256-Xnn5QsNf2/GMxuq/wHpZVOHIoms91XJW5ry1l9mhh00="],
  ["studio/charcoal.js?v=85","sha256-6ugs4pxN561F9YpTHQ3XA70+c7BBYahTqJ5ZJ2yb/0o= sha256-AYJkjmdcDOvZBmd1Mm3nWWVzWONKGhRC1h5YmuOXuqQ="],
  ["studio/clipboard.js?v=48","sha256-ZtTFLSW75TCTsQSAlWf2mjnlNborp4luervam7ill70= sha256-7Jfpjj4S9aT7PJpa21GnZdtSRuiTwAoEmRh0tg58ksE="],
  ["studio/cover-panel.js?v=92","sha256-KrUHwq7Gi9um9/C9dZR/PdZRBs/ra5LrJwL/EqwpNC4= sha256-XToc/YS74rBXckSCCXYVu6pNidlWSAnmb/obQmk/QN8="],
  ["studio/cover-reflow.js?v=92","sha256-xQrN+ndblC1aoIccxq93B670jhCPwUeNqJVHqOmyjzA= sha256-MaU7LqdFyuSmoIsj/CBGLW0dmcBbTDmqkJyMuVFmqjg="],
  ["studio/dry-stroke.js?v=85","sha256-VNQaLDjH5BtHz72dVKCfJh8tsF3SPE/oCYFNPO2wQYA= sha256-8/O+2sJeAZQZOMB9NTGbESEUFlqVZbp7EYBqt0DBGqo="],
  ["studio/file-panel.js?v=92","sha256-HF/2Yj8U1oz8M261y5BnfsYWOvJXC34Ijk5vKSIup3I= sha256-u0QmU03C8iCgvsfPbHOdV/8p0xTjqbnqYLOde8hhONw="],
  ["studio/freehand.js?v=27","sha256-wSujemtJYeYKc3CmFcFfaSLG1GwFk4BGGizor7VN0Rg= sha256-B3ktCJh386PmevbcIhWyw/YDlt0p15unAHVmhjLVf6k="],
  ["studio/gpu.js?v=92","sha256-GbAnroSd32zho7hG6XtpjbvJ9HqenuWbYkOiPUH0lhg= sha256-MnWGlHJ0UDqcDOBkyXw8fWRuSZjuGJbmFC4yAqm1frM="],
  ["studio/image-files.js?v=50","sha256-znZpKRAoghZhvogfQGD6whJsOakd8L1W+ljDR8T8SlA= sha256-sg84uwIac8/PGYebi/T3UM+ZumtIlx6wLHGUUE/YJKQ="],
  ["studio/image-renderer.js?v=91","sha256-Kv81V3f8RlsgULLOkGvxvIuvv8pOM+En8wN+TPy0oY4= sha256-InlSxa1aDRcLDIRRSZkSbiSNNaU+OeMpkEF3CbtQNzE="],
  ["studio/impasto.js?v=46","sha256-q5lMCKqVAnEjnLp8NFh/LydYOymUECGLrJzEFx4WJb4= sha256-RuqnsST72K9oonqrEgD9qYIflipQwFv+CIx4DzVAerQ="],
  ["studio/knife-steps.js?v=17","sha256-A91KH+gWhUng9P2DHWAr9f9sgTlOcx1uKMX7gPRREZU= sha256-GNZn8RkJnfIZvaR5ozdxpQ2gJgIl5sIj8mwfvlWwk14="],
  ["studio/knife.js?v=85","sha256-6AQe5UPX0ITAXE3QL9YP5eb/x1A6i7/YKlx4ycJDoJQ= sha256-K1vzUfzPZzv3jYLFUXylyswUzdHX705GL1HuzHEJfgw="],
  ["studio/layer-panel.js?v=92","sha256-e7LkPgDjcjuZb5//0fY/K9jayd3YWxQIGD1GPDXstJ0= sha256-MXNyTmX2Quhsre2mxr7b4Vj5LyXdK8ZcBsgOmdhC5uM="],
  ["studio/layer-placement.js?v=91","sha256-EsrEuR1l+wu6pLv+nYxvXdwBFtwQhYQ6roXPNYa34ro= sha256-NpJxmxs5HtKFhN+ZTlBM+HegKWgTFZEfdPOUJuVtpb4="],
  ["studio/layer-stack.js?v=92","sha256-+RtCXjdt7D1kp4SiPGuaHUucEMot65friJcUl3vY6+E= sha256-JO/ffy+M4JIf+PG+J9XC2JHApteTCtAmx9uhaaoInTY="],
  ["studio/layer-thumbnails.js?v=28","sha256-Wp8A5oGHsoYtJx+MKTuTP6n4Dr6IAXzfwSsVwbDkEF0= sha256-giz1YZgL+bYYkBhG6ewBehcCdrL4iIJLOGuKltnu17o="],
  ["studio/lettering.js?v=92","sha256-wVHg1kkKAcPNY9T5ZAGre5XWsJtEWoc8cX5z1c5ldQs= sha256-L8hzuO9aFxAOXwsPPbkUWjA0zEisLj/iQ7Ts1oCS+q8="],
  ["studio/media-brushes.js?v=85","sha256-EsUNd5jsrcASQBYysnZNMD1YJ+OLJJOLVE6sg8mBIIA= sha256-WzxyH0m35jALvQgWTog/gD3yayiqZZJs+/E+t2RpgZw="],
  ["studio/mixer-data.js?v=77","sha256-p5Wr7o2k3eQcKU8rJBdXIndD3N1rWlhAkFrJMzmRtqQ= sha256-J9EbBaRFfHmav7sdXaxGYc31QBnciWEe1E3xlZTqY4g="],
  ["studio/mixer-gpu.js?v=80","sha256-U4xS8cvmPEYcl005eeBLHjxGlNBWPsP6djilcJWr0bI= sha256-sHx6KiVio3hmvjN+75M6E9G0zq5cNAdocC0TjazaJxM="],
  ["studio/mixer-knife.js?v=79","sha256-Qng2T0cD2KSsAN8SNO6uDVT25TQl3KvuJMeIZBTqv58= sha256-gcErsYWetGq7Q3f6qzJQ9ar35dxk5k8xcJh8vjNTUiE="],
  ["studio/mixer-panel.js?v=80","sha256-xf+xUbA7Xfx+ZnKXGunUFEWfRLneuYOl99wqQ9XXxJY= sha256-FiQob+HNZoAvfk5HwkxZGDBqeKE539ag3hg6HT8h4PQ="],
  ["studio/mixer-window.js?v=80","sha256-+4+in7nX2lkEzo4bTgfg6443ZXZQPXl2LahHtLBLNYk= sha256-uC0K9LK0Q9sCieKyEQGXiS9tCtwkV5OU6emoM9mkmKQ="],
  ["studio/navigation.js?v=80","sha256-ZoadIUsxnTZZCmLwP4DA1oAyFRqYh06XjF6zFh2nBLU= sha256-LawC9flqCdH8beQAL4b96zIdCCbIJLvHcJpQWjQOa0o="],
  ["studio/new-canvas.js?v=92","sha256-HxYQC6qmTi0kA3Qt14JNFD4McoUfb6cFUqlquJKXcAI= sha256-P3iHVFILxOqj0B8/JzgwISHbQzSa5Qp9pgjnI7E0SI4="],
  ["studio/paint-controls.js?v=85","sha256-RN2ee8IaV7b5NOjZ86fO+W8UMAlhG77IqZIoU84NsSA= sha256-uOL6RIW4ZhsYh6SukHiWSJ5cqnRjz1J/lO0nDf9GEAQ="],
  ["studio/painting-file.js?v=92","sha256-WG2fkH4sX3oUcBGao5GIBcCQXVokZrp7o0Yd8rFpVM8= sha256-kYfT0MbkKA/omFkZDXHJUxaMr/QcB1qjJY1tJD1Zrwo="],
  ["studio/painting-snapshot.js?v=92","sha256-iI64xt+9QdKyzY4y7SeKuQak4YrfjK7v/2XOROxGcNI= sha256-qaP9xcjP2Ksoyv5JUNRgy6L+1Zx74a3fBCY+3mMAHqY="],
  ["studio/palette-knife.js?v=85","sha256-+zvXYvp9FwNAmVzPpL8EFPkMBjeoVj/mmQVHaFdUh+w= sha256-pVvGCDg63DhJCkDVryPjeV3H7GMZuHMzp8NTgjclFpE="],
  ["studio/paper.js?v=80","sha256-OO/ccVBzAIo7fhVuTAr74ccG54hS1pLTA5qnnbFuLh4= sha256-HJ503cgIllHs1P7g1dT+YoepVqx6PKb5oXuHD83KczI="],
  ["studio/paperback.js?v=92","sha256-I9lp6qpz3bg9x+l74M5gu3HMRI39kQJRKUtWrdXZ8mg= sha256-N7Vo2QCzbcmDoKXBQh96/pPNVxFPJmBENWNHI365yDY="],
  ["studio/pastel.js?v=85","sha256-oV+KMytWe4GOCxtSwAgDht2Js3KeSNbUngy57xK94hs= sha256-mPpTMqHIxEyIlKldgJCjVUwA1gzssudL4Byqrts+ct4="],
  ["studio/pencil.js?v=85","sha256-h31ps456iLg3E+8Y4RSJI1kcGsdMWs5tOhU3yb5sE4A= sha256-c5lPSMisN0hkjUwAas5vT0yUr9ALW9rmP76+vPyBL+8="],
  ["studio/pick-color.js?v=32","sha256-1A4GvQw80d5Jm5Htkk0l4K1jOruV3CrQ1l2hfAzsTis= sha256-72MvNk5PLKy6+M51oc2jTVYHtWMLY7ZYVzbg6YZ3kiU="],
  ["studio/pigments.js?v=85","sha256-FGQQcAsI6EBCDQRNvVjuIQf+yeqZSujLNXQEHsuIVT8= sha256-qxDqwhTnPTazJHOWZWCA6czl0JccOAUA66oczIRNqzA="],
  ["studio/pixel.js?v=24","sha256-PL2VTDZtGiq6wTP1G/Fejre9LsWpKBryj7zOWHCUyyw= sha256-dlcTXsk/3bH0PbailBgVKvWCHaHeyxF0X78ImCj3vyk="],
  ["studio/rectangle-select.js?v=27","sha256-au8BcJnnDjgdAKtLfu347zbQqcbjJ2OYlsRxsMQdRPI= sha256-tsrytiS6Ize/A771H8AGjpozm2KFmqm2psge9SLmt54="],
  ["studio/selection-gpu.js?v=91","sha256-E4J9zH/fM2NgXJTgLw28zKqN80nxpa7CHy/r9Q5Z39k= sha256-YNwsJRgYBiEZbqvGZKIMADhaajrLYu2PDG0t1thjdSU="],
  ["studio/shape-assist.js?v=74","sha256-2vJlEdb69GRgYAbt2+IjSIp+N6N3+wEqShm/Rg6tU00= sha256-dSOorE0hDwJqPcHYb+aZa/ZftpF47Z0kHbqQi2iwZlg="],
  ["studio/sheet.js?v=18","sha256-wLDfzv1ny6edktmvq/MwOSrSHub+PsFB8gq00n/Lp2A= sha256-onSuBBREdkWQFNjIEUDZGCBG7geiZjl6FfRgNWSOivQ="],
  ["studio/stroke-opacity.js?v=85","sha256-bPqhq3DlcVSJaxs2b0eKfbDXlQKB048hpetZjWts2jQ= sha256-jIWDwMqlP94E8hyRvxa2tQhBN75krTSwHlKWnSEJr8U="],
  ["studio/studio.css?v=92","sha256-Zdjnd+SNivL5UbIidAwVLhbNu7DTKigX/jFNsryyfEI= sha256-wHwB4WKPv5xSXojRBqQ69WBgVGAPB/BOsKdPKAyxEK0="],
  ["studio/text-controls.js?v=92","sha256-SM5xS2xbcRIrNEOvu+3/fx1Lb50SzZKOIpL5pkrkWPg= sha256-oqk2XmxQFu6PbkHthTr/5nZtiXA+oSfi8SJlfFZTCMw="],
  ["studio/thumbnail-gpu.js?v=34","sha256-hY3/wLm7kEbRyPXZiGN8Ahu2MyScatnRYP8Huxnga5c= sha256-JZ5j/DTOgkgSp3pquelEflrLmfeCLWj4JWRmDpCfFsY="],
  ["studio/tool-keys.js?v=85","sha256-x+n8NXpFyGystW5kTcrl1Xab/7qKkBVX+4u+FEDOlJI= sha256-oOQv9LqXHd0ATd7tnklW1fGQlVUFh78a6e7h5q/kvQE="],
  ["studio/tools-panel.js?v=84","sha256-rJ4bp5dt8DFbyEcupFHtozQHQaElXsebHGymo/Q3e18= sha256-AHBQgbzLIio53kknNxLQL6MikSt5WLf/yzmjwYzSkys="],
  ["studio/transform-controls.js?v=91","sha256-894o02QSq2R/QDHNavPgoRHqWYAjoBCpL16zR9EeQKU= sha256-+xz5nzItopbCqsEJJb+53F5MpjmW411vqJRUl0ljiUc="],
  ["studio/vendor/EBGaramond-Bold.ttf?v=87","sha256-QrwtckfYsUJznaKb801HYsiLN559jrqH9UHHVVaz+Fw="],
  ["studio/vendor/EBGaramond-OFL.txt?v=87","sha256-CYUGZmLrdV7TaDrlSCqBqRlbSc4/fhZcwjiLPb7Ofdc= sha256-GpwKG+bXZgff/cHJjTd6UemGY/pchI8RaR4YchUxmv0="],
  ["studio/vendor/EBGaramond-Regular.ttf?v=87","sha256-pFpQQOGjKNBWhx1CqnDxD3yjv1xEeIe4ByBUL+7q1fI="],
  ["studio/vendor/React-LICENSE.txt","sha256-2m03A+0Ry+Qr0hLHJZV8mNojy/8ZmMBfpLPZdtGljpM= sha256-Y+ghDmvz6MAy3AxpsdHS46tywUsCyrzA2tomGLsYi5c="],
  ["studio/vendor/react-ui.js","sha256-BqEsggGBGV9dS12E/oL//76sqwauXzvZZ6gbdI2NHNA= sha256-ynCm69ZJrOwjEqVvY+lYSy89RiDF17UM95DZDorosws="],
  ["studio/wash-field.js?v=73","sha256-+sAUSYdlkD6NPKgFw21c6H1JB6mA/yFtow6C0WytHlI= sha256-WRv1mKgXJB7dZ6RU1Br+ZDoF5pmTyNvRmGMYDQ3AIqo="],
  ["studio/wash-gpu.js?v=73","sha256-PzJ2L32vynEp8A1Xa5SiPFg67iGKESyKMRpBJDPM1Iw= sha256-3rR0ujpvTjxqvm2rbWnBSQlSjxRchIEtrD7dRg6nPBE="],
  ["studio/water-guide.js?v=73","sha256-0g2btbZj89EFKVjpgNmeeeN+mMd98jb+HhiFxFNweSE= sha256-MeAksbznsUv3ZrdciMv2l6bHynntVb36yKX/2UUifsY="],
  ["studio/watercolor.js?v=57","sha256-LPYCkiNb3mpt0aieZBkJldCk0Bef++ue21HdV73cqrw= sha256-A96KHcYaD+0wUw9xeuXUoj5c6BZEYYvB+SRg+Vmb9SE="],
  ["studio/wax-layer.js?v=73","sha256-AGguZqg8ttPl+WyzgaTPeurbkbwjrVRuEh9xz+DbOF4= sha256-teJ/irET3xoCksLwy2oHmv3jf6suH3w4MOhJLjkg3Yw="],
  ["studio/wet-paint.js?v=17","sha256-rUicPSIkhk5xnPiO0p1A5CpvfZt8ZCXMkfS8WDsoarc= sha256-EDgZTR+JGk3OokaIbFpMHvaKgTU/cIrLjZ+NK4/jwD4="]
].map(([path, integrity]) =>
  [new URL(path, APP_ROOT).href, integrity]
));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const requests = Array.from(PRECACHE, ([url, integrity]) =>
      new Request(url, {cache: 'reload', integrity})
    );
    // One atomic batch. A failed or incomplete release never becomes active.
    await cache.addAll(requests);
    await self.skipWaiting();
  })());
});

// New releases take effect without requesting a page reload.
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET') return;

  if (request.mode === 'navigate') {
    const page = new URL(request.url);
    page.search = '';
    page.hash = '';
    if (page.href !== APP_ROOT && page.href !== INDEX) return;
    // An online refresh can open a newly published stage immediately.
    event.respondWith((async () => {
      let response;
      try {
        response = await fetch(request, {cache: 'no-cache'});
        if (response.ok) return response;
      } catch { /* The bookmark can still open the saved canvas. */ }
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(INDEX)) || response || Response.error();
    })());
    return;
  }
  if (!PRECACHE.has(request.url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const saved = await cache.match(request.url);
    return saved || fetch(request);
  })());
});
