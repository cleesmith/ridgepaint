// Painter caches each release separately, within this deployment's scope.
const APP_ROOT = self.registration.scope;
const CACHE_PREFIX = 'ridgepaint-' + encodeURIComponent(new URL(APP_ROOT).pathname) + '-';
const CACHE_NAME = CACHE_PREFIX + 'stage-69-6ea0d4f66baf';
const INDEX = new URL('index.html', APP_ROOT).href;

// Exact URLs used by this release, including the on-demand image worker.
const PRECACHE = new Map([
  ["favicon.ico","sha256-zGreFAUNi4S97l/EFmMIThHLZEFInUKWQk76zkFxKSM="],
  ["index.html","sha256-zcsuntsLHIPwZA56QTrYNDPkkDGO6SFS1lxz+XleLeQ= sha256-0NjVp3VhGft6ChkMVl3yGOqdV7rPwxUKAnkGHKxl9Hc="],
  ["studio/airbrush.js?v=34","sha256-3PhI8QXDyg63tu2r/ssoPP1xyF3ah891+2sDqZSnPoI= sha256-UCd94DCFgYplpnCVU7x68b4AaUv1uBLCyJRCDC9NzX4="],
  ["studio/app.js?v=69","sha256-kIuyzYfM6sLKd5WgCEJyRpqJeD559ewEtIHLklAZqsk= sha256-pVbGhdpwhZ0B4K6lXfcCOT1DqdSKAovK8mcQmU9P1E0="],
  ["studio/background-controls.js?v=23","sha256-19JmJFhoy33IpZIqjr9fRmy9WAQNTwoF3QcFnAWFWGA= sha256-JbsADrU5BS+PUanR2XIV1ZeI2EBqsTUZUXOdjSd83vQ="],
  ["studio/background-gpu.js?v=34","sha256-sdxaYX8X44n4fM1pWvTO66gal++JXQlbadWZo44BpII= sha256-4HBsSAqKRSPZPxoY4A+i5u11w6m3d7jywQUjRJFHe6A="],
  ["studio/background-selection.js?v=23","sha256-a2DxgSasPsLJJqHLq2mQKzmUfR3oxPRAOa5dXzi20Tg= sha256-HvAAQQmZyj6hzxyIxnk6SvDH8KN3ijtx3JTQDCVSkgw="],
  ["studio/background-worker.js?v=23","sha256-ObswZvSwo523+J1SYYvBo7N5glz8dsVYZjiy5iMuzyo= sha256-PpgqBmAmWucAxMplEDuCzObQuGG9RFNb24MVzLGBYVs="],
  ["studio/benchmark.js?v=69","sha256-MChPqcRusoM3R1l1qMdUcx5n/+/YNtiQwS6DEpHbp+Q= sha256-DB2M/Rowvde6J8hmCf57KnstPeUck18W2Yk6H8Pw2KU="],
  ["studio/blend-modes.js?v=56","sha256-4s8CkLZht+Lit5RZ4UCuu/sZd4/vjtiFEfWACQiLx5g= sha256-dX96rJ2b/dUUzGmxnZRLawfm3HiVwB4Az8Fl8k6IGMs="],
  ["studio/brush-cursor.js?v=37","sha256-6DuowtKBPTQy9xdhVEFmozK8qowAIP4HAmlzXpcCTqM= sha256-B//d4a5WHcyFXwRCBdyR8ihaOfud28mreuQ+3niF+ig="],
  ["studio/brush-tip.js?v=6802","sha256-pIc66KZwXeb7784hKnDHC1QCarNw0j6iLfVOmGWC7oQ= sha256-zFeNcSBO2uMhZA5fY4BQvZrPCYnTjbxmZNqSASwMAog="],
  ["studio/brush-memory.js?v=6802","sha256-8FPA2gxJlDqonetH3CmfkIuLiuIrP1HCtnSQqG2Nky0= sha256-UcxcOLDfjtJMATxWBXz4oaAk8lk6lHMUSh0yLqTAslc="],
  ["studio/brush.js?v=69","sha256-t7Mkf2j4tL/T9be248h+1OBtj95UVb2XDoEFVDEcv2U= sha256-/IbFJ5VQuAhNtomO1uYLWBEj7yPHwKJ583Upl1Mbhzo="],
  ["studio/charcoal.js?v=37","sha256-Rz/kj4UxOwj0u3BwlHd5hEceGEez2OrF/zZ+9lwonDI= sha256-Zyfarj8mRK4SGBdMCPto6aZZxTf0iJJ131PdTQakrhA="],
  ["studio/clipboard.js?v=48","sha256-ZtTFLSW75TCTsQSAlWf2mjnlNborp4luervam7ill70= sha256-7Jfpjj4S9aT7PJpa21GnZdtSRuiTwAoEmRh0tg58ksE="],
  ["studio/dry-stroke.js?v=37","sha256-k3L3MhwzO6kmnNOUMW4Xy2C2KgKze6HmHqI7hDCWC+M= sha256-1vEfzw8QFQQf4KYroAKJyHu77s5BbNqzbrvegiHW2ds="],
  ["studio/file-panel.js?v=69","sha256-vttrcj3eviyPrSlycvj5H9imRtS6e5+DTeuStk6yKjc= sha256-Z86+ps4DXl/eG0jRlB8dPqGNGPr3BJpev2rjQ3ymLPM="],
  ["studio/freehand.js?v=27","sha256-wSujemtJYeYKc3CmFcFfaSLG1GwFk4BGGizor7VN0Rg= sha256-B3ktCJh386PmevbcIhWyw/YDlt0p15unAHVmhjLVf6k="],
  ["studio/gpu.js?v=6802","sha256-d3hn/mQ+eE/PyCL2tIj1PLf/NzyCQXvahFqT5SbUzD4= sha256-AoZZiqTdcgkE0M+s9wF7RVEVM5/tIYO5/ZBxsEwVIH0="],
  ["studio/image-files.js?v=50","sha256-znZpKRAoghZhvogfQGD6whJsOakd8L1W+ljDR8T8SlA= sha256-sg84uwIac8/PGYebi/T3UM+ZumtIlx6wLHGUUE/YJKQ="],
  ["studio/image-renderer.js?v=12","sha256-Eraw1dR8pMQ91Kiod2MfkF/IiTxKTyvE29u6Y/Vq0EQ= sha256-TUDs2lyFaoq43+0T3qsXt5YPOaRatg6KQD4zxyfJe7M="],
  ["studio/impasto.js?v=46","sha256-q5lMCKqVAnEjnLp8NFh/LydYOymUECGLrJzEFx4WJb4= sha256-RuqnsST72K9oonqrEgD9qYIflipQwFv+CIx4DzVAerQ="],
  ["studio/knife-steps.js?v=17","sha256-A91KH+gWhUng9P2DHWAr9f9sgTlOcx1uKMX7gPRREZU= sha256-GNZn8RkJnfIZvaR5ozdxpQ2gJgIl5sIj8mwfvlWwk14="],
  ["studio/knife.js?v=6802","sha256-MLzH8IiwEThuCzIMIQzCKyQEWHe/6Lwb8ivHC0oIuAc= sha256-xeVlrpwGCpZ/SFv/Z5696aM/nd59rEEJe8Moua6ZhC4="],
  ["studio/layer-panel.js?v=69","sha256-cm3T4P2a4CZMwWL64sgdooWBZRXBRjmD5oSlgpDzCA0= sha256-JdYDTkpcqVF6873O6HVKrUKDSbChmx4C43ltVUl68CM="],
  ["studio/layer-placement.js?v=24","sha256-+iPa55yLkmvSw6N0uHrT0i4QATtYqKWErcFm67K9mCg= sha256-EdjT7p07IGPi67s4x3qtACe6QHyiBWItj88RRtrJIvM="],
  ["studio/layer-stack.js?v=69","sha256-1JBfoFAen7di4Y8aAk/09aevb9ACxUxXWaUR10p2o5E= sha256-8LG83U3oSTaf+8DYu4Brky3wj2dVfpO1sVvJZu999pA="],
  ["studio/layer-thumbnails.js?v=28","sha256-Wp8A5oGHsoYtJx+MKTuTP6n4Dr6IAXzfwSsVwbDkEF0= sha256-giz1YZgL+bYYkBhG6ewBehcCdrL4iIJLOGuKltnu17o="],
  ["studio/media-brushes.js?v=6802","sha256-A4Gwim6BcBBfEN4MD4JPQ/fTGHq58kWUe7sped6YOs4= sha256-anUNlD5RoBatiSMdVIhzrXNePzc9AO1yn1roMqX4QwI="],
  ["studio/mixer-data.js?v=17","sha256-iU+9qMXYjlKZCtZKiQ23JJupo9P0uCcbDA+GLUhvs/Y= sha256-5SJI7SHL7ZhCQSB6G/30U7+2YlZBZmgsiFF92TuRXks="],
  ["studio/mixer-gpu.js?v=34","sha256-uQN+o4HQmlf0p2ie8qvXTtGgO8i2t5TCdLF+zkpYNSI= sha256-MBEjYKYrGkx1YRtDkoC/Oo2xR9MSHio4MgQZNUCeqnE="],
  ["studio/mixer-panel.js?v=17.1","sha256-EY4S+adJ8TjetJPdg14ZYk7NGT2B93h4/vB1i0t7lDk= sha256-gLk8Kjz4oq5+7FtLiGqGq7Uo9oYWMFHz+jI1StB8Uck="],
  ["studio/navigation.js?v=37","sha256-CFPTWjjpMqMmEWVcjSjLIEYb1CCI5mrd52R1DPmMjjE= sha256-4LF58ObNX1Dhgj0z1XoevnlDa0KzW3rbBQWonARRZ40="],
  ["studio/new-canvas.js?v=54.2","sha256-4VOsZWXR6fWJU/HjA4zPi4KLumPHkVjASa3+yjz+90M= sha256-k70S9FUUpdkEhnkroFPgPxtmnTH3TmEMBozfn9MAyc8="],
  ["studio/paint-controls.js?v=54","sha256-8V0mKKi6AsiTnFJn8uMVgEBiYH9MPOhFM1tP1JOVPXE= sha256-w5OTRXrt+cv6FrAr2rB81vU6s1DubVxhx2Gad/M527Y="],
  ["studio/painting-file.js?v=69","sha256-AGdIs3P5Uo3NS/+qubHoTDEUo8BtuT5AJOmsEGxobEA= sha256-/WEuS5hcacPedQNXOUh2y/TVtyB9wef+p8y1CssYtvM="],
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
  ["studio/studio.css?v=65","sha256-8F++MK6pcBcHAAtGegkiQVhX78nICJZY1hTxHfWte+A= sha256-R/5fwc107mcfsII7GuSwrJ7v+yG9TJuWD6Jxi8s/wIc="],
  ["studio/thumbnail-gpu.js?v=34","sha256-hY3/wLm7kEbRyPXZiGN8Ahu2MyScatnRYP8Huxnga5c= sha256-JZ5j/DTOgkgSp3pquelEflrLmfeCLWj4JWRmDpCfFsY="],
  ["studio/tool-keys.js?v=54","sha256-7ADNiYOisRoB/BPxZ6HiVDk0xT/V/YvnHLlNI/O+pVQ= sha256-c9fqb0HMYTu3IrytRyVYBRlt6cQbiK9cm87O2Wl4jiQ="],
  ["studio/tools-panel.js?v=6802","sha256-y1P8CyqdQrDtSExfgmi4lxA/8xdOl17VjsE4ZbtgZKU= sha256-nVlZ++QVJ3Mx4fh+JtcaGkvJxwAsLlkqpZCDTGJkcuw="],
  ["studio/transform-controls.js?v=27","sha256-YqcgeK5sDWU4laiTS04eAMhv718/+tJNFUJY2HTuz48= sha256-6DHZoPjgxtncbojWAVdVMssEuPHXzjP1kMm5rbMSIHQ="],
  ["studio/vendor/react-ui.js","sha256-BqEsggGBGV9dS12E/oL//76sqwauXzvZZ6gbdI2NHNA= sha256-ynCm69ZJrOwjEqVvY+lYSy89RiDF17UM95DZDorosws="],
  ["studio/wash-field.js?v=66","sha256-lcZ0MVuqB3GrocvA8xP0f/wC1asiEnX1qOl9yeJVr1g= sha256-iP1II4q4uZeCqiveGX6Bs4YB0uVkjjaKswQvPJV0CUk="],
  ["studio/wash-gpu.js?v=66","sha256-4MGZv/8zpqFedCu0kI6ZTOqZ/4KrSgIujUuUYK0VPVE= sha256-a5Ql74Xw8ldLheDOa7CCeqzEMYAYb9MErBuYxVOGfIg="],
  ["studio/water-guide.js?v=66","sha256-d7l757vLvbJeL/n6R2cmUxK1uMjFXmkjhCEwtw0qauU= sha256-D7ClrSyo6EBqc8rSQubB/4RjdaE2v3svVZQ5xawKbYE="],
  ["studio/watercolor.js?v=57","sha256-LPYCkiNb3mpt0aieZBkJldCk0Bef++ue21HdV73cqrw= sha256-A96KHcYaD+0wUw9xeuXUoj5c6BZEYYvB+SRg+Vmb9SE="],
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
