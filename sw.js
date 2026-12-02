// RidgePaint caches each release separately, within this deployment's scope.
const APP_ROOT = self.registration.scope;
const CACHE_PREFIX = 'ridgepaint-' + encodeURIComponent(new URL(APP_ROOT).pathname) + '-';
const CACHE_NAME = CACHE_PREFIX + 'stage-47-d26d37550c9c';
const INDEX = new URL('index.html', APP_ROOT).href;

// Exact URLs used by this release, including the on-demand image worker.
const PRECACHE = new Map([
  ["favicon.ico","sha256-zGreFAUNi4S97l/EFmMIThHLZEFInUKWQk76zkFxKSM="],
  ["index.html","sha256-gHRztPWjhE1nobQznbcxVMYby/wNCYlSTdSqZ7Sv5Uo= sha256-6WLppklt0R8ZyfXoTFF63S8o1CKgzuiFrlAbPMNfs28="],
  ["studio/airbrush.js?v=34","sha256-3PhI8QXDyg63tu2r/ssoPP1xyF3ah891+2sDqZSnPoI= sha256-UCd94DCFgYplpnCVU7x68b4AaUv1uBLCyJRCDC9NzX4="],
  ["studio/app.js?v=47-hover","sha256-aoYmjo5p8kf0PjcsRhj2cT0UCFjQxHwa4FewpqeKDNE= sha256-xFEqRkPatFKVVr5T2CiryBTqQNfD2oPoF4GTxJuSl2c="],
  ["studio/background-controls.js?v=23","sha256-19JmJFhoy33IpZIqjr9fRmy9WAQNTwoF3QcFnAWFWGA= sha256-JbsADrU5BS+PUanR2XIV1ZeI2EBqsTUZUXOdjSd83vQ="],
  ["studio/background-gpu.js?v=34","sha256-sdxaYX8X44n4fM1pWvTO66gal++JXQlbadWZo44BpII= sha256-4HBsSAqKRSPZPxoY4A+i5u11w6m3d7jywQUjRJFHe6A="],
  ["studio/background-selection.js?v=23","sha256-a2DxgSasPsLJJqHLq2mQKzmUfR3oxPRAOa5dXzi20Tg= sha256-HvAAQQmZyj6hzxyIxnk6SvDH8KN3ijtx3JTQDCVSkgw="],
  ["studio/background-worker.js?v=23","sha256-ObswZvSwo523+J1SYYvBo7N5glz8dsVYZjiy5iMuzyo= sha256-PpgqBmAmWucAxMplEDuCzObQuGG9RFNb24MVzLGBYVs="],
  ["studio/blend-modes.js?v=15","sha256-P6lWXF7taZNBz9zF6zMsW0DFvpibD4RwhBHSeEUtzKQ= sha256-SQwgFA+Vx28KXz2HQqiA54/NtcfsT+1C/2Q+RbPGe2A="],
  ["studio/brush-cursor.js?v=37","sha256-6DuowtKBPTQy9xdhVEFmozK8qowAIP4HAmlzXpcCTqM= sha256-B//d4a5WHcyFXwRCBdyR8ihaOfud28mreuQ+3niF+ig="],
  ["studio/brush-tip.js?v=46","sha256-AZyHotEc880IidjAVlbWysoRkASsLeNkB9lZfUS6Abw= sha256-CBTAz5dFYiBaaC7SIYB3CKA6SKDZ6t/ouWAaBee1HdI="],
  ["studio/brush.js?v=46.3","sha256-vb0i1MEvuyz9tUXSYJDu5fHXFOk6WeEnz98ju5Gr7S4= sha256-hYozFZ7DBj6ArFEQvRkQcTK0VxyBZ+cVJizCqhLougc="],
  ["studio/charcoal.js?v=37","sha256-Rz/kj4UxOwj0u3BwlHd5hEceGEez2OrF/zZ+9lwonDI= sha256-Zyfarj8mRK4SGBdMCPto6aZZxTf0iJJ131PdTQakrhA="],
  ["studio/clipboard.js?v=25.1","sha256-dMGYfKCgmarLfUoTY23vpGM305chhClJHbxgSOIRrD8= sha256-bO/UMTFelvyJ/qg1YEAVTMPDZHJrePT4wMT7HGJsNZ8="],
  ["studio/dry-stroke.js?v=37","sha256-k3L3MhwzO6kmnNOUMW4Xy2C2KgKze6HmHqI7hDCWC+M= sha256-1vEfzw8QFQQf4KYroAKJyHu77s5BbNqzbrvegiHW2ds="],
  ["studio/file-panel.js?v=46","sha256-mGDrTQ9F2GNNJe71AYAoVxT1Rtno2+rhLMuUgRNNGbw= sha256-e5U7IuCPxEMGe1iwQJQGIabnAgpgz90K9tUx1qxKxIM="],
  ["studio/freehand.js?v=27","sha256-wSujemtJYeYKc3CmFcFfaSLG1GwFk4BGGizor7VN0Rg= sha256-B3ktCJh386PmevbcIhWyw/YDlt0p15unAHVmhjLVf6k="],
  ["studio/gpu.js?v=46","sha256-JoB33MrhSSR9DUAxZ1hgd4q4ejMnUW2Wn2b220k3dO0= sha256-y2haJyvfHN+nYZbUzPvgToih692SfFaZ1ye2Aje+dhM="],
  ["studio/image-files.js?v=25","sha256-Fayj9VxkwjyB0kIx7oi8IzxkddVZDKy8cT/MNWddUeo= sha256-qK+PbT3N++YryNriODBDINn7o/O/UcEf5wyUqy51X9M="],
  ["studio/image-files.js?v=25.1","sha256-Fayj9VxkwjyB0kIx7oi8IzxkddVZDKy8cT/MNWddUeo= sha256-qK+PbT3N++YryNriODBDINn7o/O/UcEf5wyUqy51X9M="],
  ["studio/image-renderer.js?v=12","sha256-Eraw1dR8pMQ91Kiod2MfkF/IiTxKTyvE29u6Y/Vq0EQ= sha256-TUDs2lyFaoq43+0T3qsXt5YPOaRatg6KQD4zxyfJe7M="],
  ["studio/impasto.js?v=46","sha256-q5lMCKqVAnEjnLp8NFh/LydYOymUECGLrJzEFx4WJb4= sha256-RuqnsST72K9oonqrEgD9qYIflipQwFv+CIx4DzVAerQ="],
  ["studio/knife-steps.js?v=17","sha256-A91KH+gWhUng9P2DHWAr9f9sgTlOcx1uKMX7gPRREZU= sha256-GNZn8RkJnfIZvaR5ozdxpQ2gJgIl5sIj8mwfvlWwk14="],
  ["studio/knife.js?v=46","sha256-RzlMo2Y8QNYG0HR4iGRm/TR9p8zhVd9VUGre1pOuwFg= sha256-QZEGqWVRetb4VWCmUovUxMd7HBwva7g+UTw6BRzCpMM="],
  ["studio/layer-panel.js?v=34","sha256-SMHaaXW+cUnS49J8JksKvdpMNFecNu+HBuII4ogUAZ4= sha256-ZNyV5msJZUV665YLKr/JEemY/GTRw9mbSd5tt+NeHdA="],
  ["studio/layer-placement.js?v=24","sha256-+iPa55yLkmvSw6N0uHrT0i4QATtYqKWErcFm67K9mCg= sha256-EdjT7p07IGPi67s4x3qtACe6QHyiBWItj88RRtrJIvM="],
  ["studio/layer-stack.js?v=13.2","sha256-9IsIX1OUPOLjLZUeEJHm9Lx1GGSd/vNuUNmBzOAeWzM= sha256-uxhX1oLmBCabodtKSqPM63JCUwwJhd2MA//01qURHhs="],
  ["studio/layer-thumbnails.js?v=28","sha256-Wp8A5oGHsoYtJx+MKTuTP6n4Dr6IAXzfwSsVwbDkEF0= sha256-giz1YZgL+bYYkBhG6ewBehcCdrL4iIJLOGuKltnu17o="],
  ["studio/media-brushes.js?v=41","sha256-RBwTYL6g9q+XmqtJFbkqXbL0JQNy3QUhgZrdm6mhj7Q= sha256-4N/0nJZHeTOg7d7k2TRFXIjPUesfee5t/0fI6iw12Kg="],
  ["studio/mixer-data.js?v=17","sha256-iU+9qMXYjlKZCtZKiQ23JJupo9P0uCcbDA+GLUhvs/Y= sha256-5SJI7SHL7ZhCQSB6G/30U7+2YlZBZmgsiFF92TuRXks="],
  ["studio/mixer-gpu.js?v=34","sha256-uQN+o4HQmlf0p2ie8qvXTtGgO8i2t5TCdLF+zkpYNSI= sha256-MBEjYKYrGkx1YRtDkoC/Oo2xR9MSHio4MgQZNUCeqnE="],
  ["studio/mixer-panel.js?v=17.1","sha256-EY4S+adJ8TjetJPdg14ZYk7NGT2B93h4/vB1i0t7lDk= sha256-gLk8Kjz4oq5+7FtLiGqGq7Uo9oYWMFHz+jI1StB8Uck="],
  ["studio/navigation.js?v=37","sha256-CFPTWjjpMqMmEWVcjSjLIEYb1CCI5mrd52R1DPmMjjE= sha256-4LF58ObNX1Dhgj0z1XoevnlDa0KzW3rbBQWonARRZ40="],
  ["studio/new-canvas.js?v=18","sha256-eiZCiDCvD0PDxtHWVW825VOvhnBq35wVb9Zazwz4iMs= sha256-BC40WJrVaHmtprUdLJzjRSr4nWRwPnVummj1WhD8ngg="],
  ["studio/paint-controls.js?v=36","sha256-gBzWTuOrsYOA7Jzb7C5lMb3wBkaUy6TFgiUBjYVobt4= sha256-TVjltA3e5tcIrJPC37ZmS7R3iLAOMo7A5QjAlKa18KY="],
  ["studio/painting-file.js?v=46","sha256-vZ6krfP8wweg8mLlTianAZbO8wfpu0zo1Ke9gyPF3J0= sha256-GMaIpjf9uS/8Q008EO5PY1SomAHQvGGc5HwQqWzbWuY="],
  ["studio/paper.js?v=46","sha256-AQmlKmgcy0oipVeN/RK3E4hyBciSt6o4QtcrvuClqLQ= sha256-FKCga+7r673OcETgyNWzNnttM4CVC4ctaVDRvDk6G2g="],
  ["studio/pastel.js?v=37","sha256-BCrPYkTSy+Di4EmnLQ9DRmAco6I7e2pkplPMgUEhYAY= sha256-TgmmeDBvEsjywaYObVP73G6o5IivQKYoXs1NENAjQPw="],
  ["studio/pencil.js?v=37","sha256-q4pDmjWJjO4fTxSI3ynXnROhfDtUP7vv9IndocrjVxg= sha256-7nL8/whWOtvGAUZJxJL1YGaBWLp3VUbwWZCsgwd0rRo="],
  ["studio/pick-color.js?v=32","sha256-1A4GvQw80d5Jm5Htkk0l4K1jOruV3CrQ1l2hfAzsTis= sha256-72MvNk5PLKy6+M51oc2jTVYHtWMLY7ZYVzbg6YZ3kiU="],
  ["studio/pigments.js?v=36","sha256-DElnAykMXQHLImKBct7jIDXNuavgNBD/Iz2cmcgcjbc= sha256-QrAr9k1mBZZJ5fk7WLFjOMI+eWmcftY7jX+ZDRgEVc4="],
  ["studio/pixel.js?v=24","sha256-PL2VTDZtGiq6wTP1G/Fejre9LsWpKBryj7zOWHCUyyw= sha256-dlcTXsk/3bH0PbailBgVKvWCHaHeyxF0X78ImCj3vyk="],
  ["studio/rectangle-select.js?v=27","sha256-au8BcJnnDjgdAKtLfu347zbQqcbjJ2OYlsRxsMQdRPI= sha256-tsrytiS6Ize/A771H8AGjpozm2KFmqm2psge9SLmt54="],
  ["studio/selection-gpu.js?v=34","sha256-OX0SkmFIK3gxL2W9Lrtm+BuMkdQe6FNnGYOk6dpMPsY= sha256-fjwq0VZ3kymIIqpRmdGq3nQb0gmkjZ/pxBNrYvYw7Sg="],
  ["studio/sheet.js?v=18","sha256-wLDfzv1ny6edktmvq/MwOSrSHub+PsFB8gq00n/Lp2A= sha256-onSuBBREdkWQFNjIEUDZGCBG7geiZjl6FfRgNWSOivQ="],
  ["studio/stroke-opacity.js?v=41","sha256-xeVh+gWCyfbb13D6F/bp36xNBIzw7GvxR2yvEQWHTdk= sha256-3TXoAPQ2q+902qUlneqklyXwTtRm7bvJN9j+9MnnLtA="],
  ["studio/studio.css?v=46.4","sha256-udkXKw6ywZCm8pUH2xL+qt23ANcj/mQwbeT4QJI0OqA= sha256-BQHS91q/XAhL7IyOSIVV9vItOeNFxkQ0zV5rSP0ZRsk="],
  ["studio/thumbnail-gpu.js?v=34","sha256-hY3/wLm7kEbRyPXZiGN8Ahu2MyScatnRYP8Huxnga5c= sha256-JZ5j/DTOgkgSp3pquelEflrLmfeCLWj4JWRmDpCfFsY="],
  ["studio/tool-keys.js?v=32","sha256-ZUXWS9UcRW8DHng7etiLwJ63z7o0YwVhqXXMbb8oqeI= sha256-bYulgcc0WosaRP52bCsr0r8GJRtl7usCypinQJ+TwE4="],
  ["studio/tools-panel.js?v=46.2","sha256-oX0I84aaKBuHmkQVu988CN3TNBU535TGju6pStGbyL0= sha256-U4UNRWw9Y2NPDySRaPbiW9coED40bqZgaZ3yORpUwMQ="],
  ["studio/transform-controls.js?v=27","sha256-YqcgeK5sDWU4laiTS04eAMhv718/+tJNFUJY2HTuz48= sha256-6DHZoPjgxtncbojWAVdVMssEuPHXzjP1kMm5rbMSIHQ="],
  ["studio/vendor/react-ui.js","sha256-BqEsggGBGV9dS12E/oL//76sqwauXzvZZ6gbdI2NHNA= sha256-ynCm69ZJrOwjEqVvY+lYSy89RiDF17UM95DZDorosws="],
  ["studio/watercolor.js?v=41","sha256-jCpILPaUe/4un9HUq1oOpVCiR9G2DEALX7HLz8wweMs= sha256-zTFzDfJT/rkUtjuOWt/rmqCPnIcOm2r8GHqwRNh4jTE="],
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
