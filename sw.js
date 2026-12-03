// RidgePaint caches each release separately, within this deployment's scope.
const APP_ROOT = self.registration.scope;
const CACHE_PREFIX = 'ridgepaint-' + encodeURIComponent(new URL(APP_ROOT).pathname) + '-';
const CACHE_NAME = CACHE_PREFIX + 'stage-55-351bd101d13b';
const INDEX = new URL('index.html', APP_ROOT).href;

// Exact URLs used by this release, including the on-demand image worker.
const PRECACHE = new Map([
  ["favicon.ico","sha256-zGreFAUNi4S97l/EFmMIThHLZEFInUKWQk76zkFxKSM="],
  ["index.html","sha256-OA54O8fcU9PzxoE38YVqdPm9ViYkhjQIIUXDIDaoxHg= sha256-ynJ7TpX88TgAOWuPFrSO8WqU8/CCHRRJCfUWwQSaziQ="],
  ["studio/airbrush.js?v=34","sha256-3PhI8QXDyg63tu2r/ssoPP1xyF3ah891+2sDqZSnPoI= sha256-UCd94DCFgYplpnCVU7x68b4AaUv1uBLCyJRCDC9NzX4="],
  ["studio/app.js?v=55","sha256-NY+F4Cnz4JQBscdx+9MFYHG0GXdwFNBIgx+fjJunSoc= sha256-Sc0Bq96gZNh08teeFjTFcp7Xam2f2hEtNhL/1+SzY/I="],
  ["studio/background-controls.js?v=23","sha256-19JmJFhoy33IpZIqjr9fRmy9WAQNTwoF3QcFnAWFWGA= sha256-JbsADrU5BS+PUanR2XIV1ZeI2EBqsTUZUXOdjSd83vQ="],
  ["studio/background-gpu.js?v=34","sha256-sdxaYX8X44n4fM1pWvTO66gal++JXQlbadWZo44BpII= sha256-4HBsSAqKRSPZPxoY4A+i5u11w6m3d7jywQUjRJFHe6A="],
  ["studio/background-selection.js?v=23","sha256-a2DxgSasPsLJJqHLq2mQKzmUfR3oxPRAOa5dXzi20Tg= sha256-HvAAQQmZyj6hzxyIxnk6SvDH8KN3ijtx3JTQDCVSkgw="],
  ["studio/background-worker.js?v=23","sha256-ObswZvSwo523+J1SYYvBo7N5glz8dsVYZjiy5iMuzyo= sha256-PpgqBmAmWucAxMplEDuCzObQuGG9RFNb24MVzLGBYVs="],
  ["studio/benchmark.js?v=54","sha256-u8huZoMlY45/IbEfG+N+Ggqw6Pu/MraaP6Wo6igCTDQ= sha256-jh5LAHhyIh8sD3vdY1yMrtsAT7MteWmfopnq3baA6OA="],
  ["studio/blend-modes.js?v=15","sha256-P6lWXF7taZNBz9zF6zMsW0DFvpibD4RwhBHSeEUtzKQ= sha256-SQwgFA+Vx28KXz2HQqiA54/NtcfsT+1C/2Q+RbPGe2A="],
  ["studio/brush-cursor.js?v=37","sha256-6DuowtKBPTQy9xdhVEFmozK8qowAIP4HAmlzXpcCTqM= sha256-B//d4a5WHcyFXwRCBdyR8ihaOfud28mreuQ+3niF+ig="],
  ["studio/brush-tip.js?v=46","sha256-AZyHotEc880IidjAVlbWysoRkASsLeNkB9lZfUS6Abw= sha256-CBTAz5dFYiBaaC7SIYB3CKA6SKDZ6t/ouWAaBee1HdI="],
  ["studio/brush-memory.js?v=55","sha256-/QO1IXnX0NWkoW4BoagltW3DjjFZPA11E+5vBlc/Rjg= sha256-WdpDpfDb3mUm8O4RiI7AR8ub0/AEFOnCtJYOPNKmpHo="],
  ["studio/brush.js?v=55","sha256-ixeN2ZS3r2wPCx1qn/WKnLyzXFC80zMtnx5vSaJh1v8= sha256-gg1e6QVL/P2yl8ENcil2PPD34BmLaYqGRQNrQKIyl0M="],
  ["studio/charcoal.js?v=37","sha256-Rz/kj4UxOwj0u3BwlHd5hEceGEez2OrF/zZ+9lwonDI= sha256-Zyfarj8mRK4SGBdMCPto6aZZxTf0iJJ131PdTQakrhA="],
  ["studio/clipboard.js?v=48","sha256-ZtTFLSW75TCTsQSAlWf2mjnlNborp4luervam7ill70= sha256-7Jfpjj4S9aT7PJpa21GnZdtSRuiTwAoEmRh0tg58ksE="],
  ["studio/dry-stroke.js?v=37","sha256-k3L3MhwzO6kmnNOUMW4Xy2C2KgKze6HmHqI7hDCWC+M= sha256-1vEfzw8QFQQf4KYroAKJyHu77s5BbNqzbrvegiHW2ds="],
  ["studio/file-panel.js?v=54.2","sha256-aTPpTJZGRMUltxgVUbauT0PnyKQAACiTmUyLRTkyleY= sha256-ZnspnPaeNptn2/VYQ0/Ck1VyrvA2TbIGEah4IgvvaUU="],
  ["studio/freehand.js?v=27","sha256-wSujemtJYeYKc3CmFcFfaSLG1GwFk4BGGizor7VN0Rg= sha256-B3ktCJh386PmevbcIhWyw/YDlt0p15unAHVmhjLVf6k="],
  ["studio/gpu.js?v=54","sha256-kJ/dV6GMKvY2pb/a1HmDDd1fUiB0+3mEUWBf4zdJfaE= sha256-YRsCOymqG6XnfGd7rkw5NZaclTs73EW1rMrZAi0Y54k="],
  ["studio/image-files.js?v=50","sha256-znZpKRAoghZhvogfQGD6whJsOakd8L1W+ljDR8T8SlA= sha256-sg84uwIac8/PGYebi/T3UM+ZumtIlx6wLHGUUE/YJKQ="],
  ["studio/image-renderer.js?v=12","sha256-Eraw1dR8pMQ91Kiod2MfkF/IiTxKTyvE29u6Y/Vq0EQ= sha256-TUDs2lyFaoq43+0T3qsXt5YPOaRatg6KQD4zxyfJe7M="],
  ["studio/impasto.js?v=46","sha256-q5lMCKqVAnEjnLp8NFh/LydYOymUECGLrJzEFx4WJb4= sha256-RuqnsST72K9oonqrEgD9qYIflipQwFv+CIx4DzVAerQ="],
  ["studio/knife-steps.js?v=17","sha256-A91KH+gWhUng9P2DHWAr9f9sgTlOcx1uKMX7gPRREZU= sha256-GNZn8RkJnfIZvaR5ozdxpQ2gJgIl5sIj8mwfvlWwk14="],
  ["studio/knife.js?v=54","sha256-QlzfUCR/BuRKADD8b69JQa8F1kYaXD1V9nAhXHvfbTs= sha256-ppD27OUZ2AijGOJ5nI9Y2yseJy9fPWUt3rNY6a8g04k="],
  ["studio/layer-panel.js?v=53.2","sha256-1z2mZa5NRbGiBGKgTr+4DZoQNHNewm+OGwxIk6RTTjE= sha256-wOpjN6amEztUt8QjPU73oaviDKWL9XyvRljSysV/uE8="],
  ["studio/layer-placement.js?v=24","sha256-+iPa55yLkmvSw6N0uHrT0i4QATtYqKWErcFm67K9mCg= sha256-EdjT7p07IGPi67s4x3qtACe6QHyiBWItj88RRtrJIvM="],
  ["studio/layer-stack.js?v=48","sha256-Hr46FXEHrHSa7QCazE2zZzxFmFvRBtR9PSnwoXvCv9A= sha256-L14W1IdOywdS8eAb/DRkgilNQNhc8R9yzFU0emiLcUY="],
  ["studio/layer-thumbnails.js?v=28","sha256-Wp8A5oGHsoYtJx+MKTuTP6n4Dr6IAXzfwSsVwbDkEF0= sha256-giz1YZgL+bYYkBhG6ewBehcCdrL4iIJLOGuKltnu17o="],
  ["studio/media-brushes.js?v=41","sha256-RBwTYL6g9q+XmqtJFbkqXbL0JQNy3QUhgZrdm6mhj7Q= sha256-4N/0nJZHeTOg7d7k2TRFXIjPUesfee5t/0fI6iw12Kg="],
  ["studio/mixer-data.js?v=17","sha256-iU+9qMXYjlKZCtZKiQ23JJupo9P0uCcbDA+GLUhvs/Y= sha256-5SJI7SHL7ZhCQSB6G/30U7+2YlZBZmgsiFF92TuRXks="],
  ["studio/mixer-gpu.js?v=34","sha256-uQN+o4HQmlf0p2ie8qvXTtGgO8i2t5TCdLF+zkpYNSI= sha256-MBEjYKYrGkx1YRtDkoC/Oo2xR9MSHio4MgQZNUCeqnE="],
  ["studio/mixer-panel.js?v=17.1","sha256-EY4S+adJ8TjetJPdg14ZYk7NGT2B93h4/vB1i0t7lDk= sha256-gLk8Kjz4oq5+7FtLiGqGq7Uo9oYWMFHz+jI1StB8Uck="],
  ["studio/navigation.js?v=37","sha256-CFPTWjjpMqMmEWVcjSjLIEYb1CCI5mrd52R1DPmMjjE= sha256-4LF58ObNX1Dhgj0z1XoevnlDa0KzW3rbBQWonARRZ40="],
  ["studio/new-canvas.js?v=54.2","sha256-4VOsZWXR6fWJU/HjA4zPi4KLumPHkVjASa3+yjz+90M= sha256-k70S9FUUpdkEhnkroFPgPxtmnTH3TmEMBozfn9MAyc8="],
  ["studio/paint-controls.js?v=54","sha256-8V0mKKi6AsiTnFJn8uMVgEBiYH9MPOhFM1tP1JOVPXE= sha256-w5OTRXrt+cv6FrAr2rB81vU6s1DubVxhx2Gad/M527Y="],
  ["studio/painting-file.js?v=54","sha256-KNUQNii7lY9osaBT8P8LXFwCQUqcDKS9dVw2iRYamT4= sha256-KotwIoz7mJiQKVXSXoSoJUO4ynz4GwlZ/3S7QqqQuOQ="],
  ["studio/paper.js?v=46","sha256-AQmlKmgcy0oipVeN/RK3E4hyBciSt6o4QtcrvuClqLQ= sha256-FKCga+7r673OcETgyNWzNnttM4CVC4ctaVDRvDk6G2g="],
  ["studio/pastel.js?v=54","sha256-Yzao+fHg2kZhMlG0Qkrn3kACeRLUQ3SR7j0+gnyZb+U= sha256-lHTQfKPs0dhQWJCo7+6Dy0lZVNoU/k/lLYavitvWYdI="],
  ["studio/pencil.js?v=37","sha256-q4pDmjWJjO4fTxSI3ynXnROhfDtUP7vv9IndocrjVxg= sha256-7nL8/whWOtvGAUZJxJL1YGaBWLp3VUbwWZCsgwd0rRo="],
  ["studio/pick-color.js?v=32","sha256-1A4GvQw80d5Jm5Htkk0l4K1jOruV3CrQ1l2hfAzsTis= sha256-72MvNk5PLKy6+M51oc2jTVYHtWMLY7ZYVzbg6YZ3kiU="],
  ["studio/pigments.js?v=54","sha256-TnDRn0RPnujsQZ8j+HMSb0kHtpNuGF9h1pErSoWJiqM= sha256-klTyaa8NOLXTDBw0T4cszsmAfmNsLt0A5pqqc3M8mA0="],
  ["studio/pixel.js?v=24","sha256-PL2VTDZtGiq6wTP1G/Fejre9LsWpKBryj7zOWHCUyyw= sha256-dlcTXsk/3bH0PbailBgVKvWCHaHeyxF0X78ImCj3vyk="],
  ["studio/rectangle-select.js?v=27","sha256-au8BcJnnDjgdAKtLfu347zbQqcbjJ2OYlsRxsMQdRPI= sha256-tsrytiS6Ize/A771H8AGjpozm2KFmqm2psge9SLmt54="],
  ["studio/selection-gpu.js?v=34","sha256-OX0SkmFIK3gxL2W9Lrtm+BuMkdQe6FNnGYOk6dpMPsY= sha256-fjwq0VZ3kymIIqpRmdGq3nQb0gmkjZ/pxBNrYvYw7Sg="],
  ["studio/sheet.js?v=18","sha256-wLDfzv1ny6edktmvq/MwOSrSHub+PsFB8gq00n/Lp2A= sha256-onSuBBREdkWQFNjIEUDZGCBG7geiZjl6FfRgNWSOivQ="],
  ["studio/stroke-opacity.js?v=41","sha256-xeVh+gWCyfbb13D6F/bp36xNBIzw7GvxR2yvEQWHTdk= sha256-3TXoAPQ2q+902qUlneqklyXwTtRm7bvJN9j+9MnnLtA="],
  ["studio/studio.css?v=54","sha256-dHAte2ewa8FRCjtNYDxYyBsR/Unf3cBjM6nOd0s9nD0= sha256-NiB9H77JRdzc1tuzCult1mTODsWOfe1fx1RQROKTU5E="],
  ["studio/thumbnail-gpu.js?v=34","sha256-hY3/wLm7kEbRyPXZiGN8Ahu2MyScatnRYP8Huxnga5c= sha256-JZ5j/DTOgkgSp3pquelEflrLmfeCLWj4JWRmDpCfFsY="],
  ["studio/tool-keys.js?v=54","sha256-7ADNiYOisRoB/BPxZ6HiVDk0xT/V/YvnHLlNI/O+pVQ= sha256-c9fqb0HMYTu3IrytRyVYBRlt6cQbiK9cm87O2Wl4jiQ="],
  ["studio/tools-panel.js?v=54","sha256-VMjaGXuvvpDz6Bkzbv5aehEn5YqwpIDXZBw3OtE9C9M= sha256-hLXPCV38exyuWpQ+Rx38OBDkXLOImN0wpRUZnrnWs0k="],
  ["studio/transform-controls.js?v=27","sha256-YqcgeK5sDWU4laiTS04eAMhv718/+tJNFUJY2HTuz48= sha256-6DHZoPjgxtncbojWAVdVMssEuPHXzjP1kMm5rbMSIHQ="],
  ["studio/vendor/react-ui.js","sha256-BqEsggGBGV9dS12E/oL//76sqwauXzvZZ6gbdI2NHNA= sha256-ynCm69ZJrOwjEqVvY+lYSy89RiDF17UM95DZDorosws="],
  ["studio/wash-field.js?v=53.1","sha256-AoHzRfBhjgW+vlHS2EhHxaed6vs6QDZLqSmtKK8IemI= sha256-Jx6jQe+KQ51XqmMZZMo3mkCzsCoVIs8ETCQ1+BOnuMw="],
  ["studio/wash-gpu.js?v=53.1","sha256-EXH3jv9+z6PD/d0vnnRQkOX5bG/1V1nYImN5wT0z+ms= sha256-kCSY1YU39cwMUTfEg9ylUuxHm3S4v2x1LuL+71nueY8="],
  ["studio/water-guide.js?v=53.2","sha256-RjmcTocl3fptHLsG5IpewCGxd502AWaLpdf0w8cVHZo= sha256-lsqqB7MkrYM6t6KTxm0BRAXtSdE2mGKSiD7wxik9sF4="],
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
