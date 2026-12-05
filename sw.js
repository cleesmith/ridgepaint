// Painter caches each release separately, within this deployment's scope.
const APP_ROOT = self.registration.scope;
const CACHE_PREFIX = 'ridgepaint-' + encodeURIComponent(new URL(APP_ROOT).pathname) + '-';
const CACHE_NAME = CACHE_PREFIX + 'stage-72-1bddea26dc74';
const INDEX = new URL('index.html', APP_ROOT).href;

// Exact URLs used by this release, including the on-demand image worker.
const PRECACHE = new Map([
  ["favicon.ico","sha256-zGreFAUNi4S97l/EFmMIThHLZEFInUKWQk76zkFxKSM="],
  ["index.html","sha256-ZMg0FQYohAZTuniBKC7l1C8nn6qBQagNhHzpDn0e1hs= sha256-ON2IPieg4LtmDG+K9AcokLE3NCy+6A7udleo+KVZpxs="],
  ["studio/airbrush.js?v=34","sha256-3PhI8QXDyg63tu2r/ssoPP1xyF3ah891+2sDqZSnPoI= sha256-UCd94DCFgYplpnCVU7x68b4AaUv1uBLCyJRCDC9NzX4="],
  ["studio/app.js?v=72","sha256-ka/ZM6QkggAccUK2BbJUG9G4gP2LFKLcNbS45YWtYVc= sha256-YGFV32rAsOqUQCaol2qR6f0lkkmbiD/ZGJUTuTKgfY0="],
  ["studio/background-controls.js?v=23","sha256-19JmJFhoy33IpZIqjr9fRmy9WAQNTwoF3QcFnAWFWGA= sha256-JbsADrU5BS+PUanR2XIV1ZeI2EBqsTUZUXOdjSd83vQ="],
  ["studio/background-gpu.js?v=34","sha256-sdxaYX8X44n4fM1pWvTO66gal++JXQlbadWZo44BpII= sha256-4HBsSAqKRSPZPxoY4A+i5u11w6m3d7jywQUjRJFHe6A="],
  ["studio/background-selection.js?v=23","sha256-a2DxgSasPsLJJqHLq2mQKzmUfR3oxPRAOa5dXzi20Tg= sha256-HvAAQQmZyj6hzxyIxnk6SvDH8KN3ijtx3JTQDCVSkgw="],
  ["studio/background-worker.js?v=23","sha256-ObswZvSwo523+J1SYYvBo7N5glz8dsVYZjiy5iMuzyo= sha256-PpgqBmAmWucAxMplEDuCzObQuGG9RFNb24MVzLGBYVs="],
  ["studio/benchmark.js?v=72","sha256-m6xiBoY0JZKR0b/uKU0v/KJtGxENuWl3fVby0kLBDKc= sha256-yrLYl5Dos2AHYXwR0uyFEhQB51AOat1vtEo05SZp9bM="],
  ["studio/blend-modes.js?v=56","sha256-4s8CkLZht+Lit5RZ4UCuu/sZd4/vjtiFEfWACQiLx5g= sha256-dX96rJ2b/dUUzGmxnZRLawfm3HiVwB4Az8Fl8k6IGMs="],
  ["studio/brush-cursor.js?v=37","sha256-6DuowtKBPTQy9xdhVEFmozK8qowAIP4HAmlzXpcCTqM= sha256-B//d4a5WHcyFXwRCBdyR8ihaOfud28mreuQ+3niF+ig="],
  ["studio/brush-memory.js?v=71","sha256-6C0/lXwkosbyCpFp+qNfhnpI2z4WroNo9vprokD+7EM= sha256-sHcFGqOua7BGsXou9m+zoDf33i1QYikW2v1mWpFYH9k="],
  ["studio/brush-tip.js?v=70","sha256-nk4OMZoSEi2LeZaI7c5s4C0BqRzzvKBp68auvJ6C9MQ= sha256-PtLM2FoDBHLOq2/SgO8fw/GJ52lnd2jxBDCAkKA/hEs="],
  ["studio/brush.js?v=71","sha256-czdCDywJZmeKqQhVfLWlWiy6n7bjGUUgX/eLjzxSzQQ= sha256-xp5wDnTqb/3t8s/8Sq+7QeKn/hv2jt2SbN4UVIzePsg="],
  ["studio/charcoal.js?v=37","sha256-Rz/kj4UxOwj0u3BwlHd5hEceGEez2OrF/zZ+9lwonDI= sha256-Zyfarj8mRK4SGBdMCPto6aZZxTf0iJJ131PdTQakrhA="],
  ["studio/clipboard.js?v=48","sha256-ZtTFLSW75TCTsQSAlWf2mjnlNborp4luervam7ill70= sha256-7Jfpjj4S9aT7PJpa21GnZdtSRuiTwAoEmRh0tg58ksE="],
  ["studio/dry-stroke.js?v=37","sha256-k3L3MhwzO6kmnNOUMW4Xy2C2KgKze6HmHqI7hDCWC+M= sha256-1vEfzw8QFQQf4KYroAKJyHu77s5BbNqzbrvegiHW2ds="],
  ["studio/file-panel.js?v=71","sha256-lg1+KJvnXAA2w+lkjGX5HnhCDJZPbtcwYmr1PmmLsoc= sha256-P9lilTXVkA9WUlDA1u4jY8kt5Ubso59niotHfeN5lM4="],
  ["studio/freehand.js?v=27","sha256-wSujemtJYeYKc3CmFcFfaSLG1GwFk4BGGizor7VN0Rg= sha256-B3ktCJh386PmevbcIhWyw/YDlt0p15unAHVmhjLVf6k="],
  ["studio/gpu.js?v=70","sha256-TsjQVnZSUn8aFmumqRRl2f0LT7yZUgpwomdkT2zsWJI= sha256-dNEKZ1M7hvIXFp3CMaNRnDgCjeBV6Zx9YlJXwi64BzM="],
  ["studio/image-files.js?v=50","sha256-znZpKRAoghZhvogfQGD6whJsOakd8L1W+ljDR8T8SlA= sha256-sg84uwIac8/PGYebi/T3UM+ZumtIlx6wLHGUUE/YJKQ="],
  ["studio/image-renderer.js?v=12","sha256-Eraw1dR8pMQ91Kiod2MfkF/IiTxKTyvE29u6Y/Vq0EQ= sha256-TUDs2lyFaoq43+0T3qsXt5YPOaRatg6KQD4zxyfJe7M="],
  ["studio/impasto.js?v=46","sha256-q5lMCKqVAnEjnLp8NFh/LydYOymUECGLrJzEFx4WJb4= sha256-RuqnsST72K9oonqrEgD9qYIflipQwFv+CIx4DzVAerQ="],
  ["studio/knife-steps.js?v=17","sha256-A91KH+gWhUng9P2DHWAr9f9sgTlOcx1uKMX7gPRREZU= sha256-GNZn8RkJnfIZvaR5ozdxpQ2gJgIl5sIj8mwfvlWwk14="],
  ["studio/knife.js?v=70","sha256-os0rOT/zk4NoXBo24BYoEXIfe4f5mZyV6ypIYZozvVc= sha256-X4dLEHdl9GTti7qnwC4QfX8S/J55YLkp/OZFFXmEhz0="],
  ["studio/layer-panel.js?v=69","sha256-cm3T4P2a4CZMwWL64sgdooWBZRXBRjmD5oSlgpDzCA0= sha256-JdYDTkpcqVF6873O6HVKrUKDSbChmx4C43ltVUl68CM="],
  ["studio/layer-placement.js?v=24","sha256-+iPa55yLkmvSw6N0uHrT0i4QATtYqKWErcFm67K9mCg= sha256-EdjT7p07IGPi67s4x3qtACe6QHyiBWItj88RRtrJIvM="],
  ["studio/layer-stack.js?v=69","sha256-1JBfoFAen7di4Y8aAk/09aevb9ACxUxXWaUR10p2o5E= sha256-8LG83U3oSTaf+8DYu4Brky3wj2dVfpO1sVvJZu999pA="],
  ["studio/layer-thumbnails.js?v=28","sha256-Wp8A5oGHsoYtJx+MKTuTP6n4Dr6IAXzfwSsVwbDkEF0= sha256-giz1YZgL+bYYkBhG6ewBehcCdrL4iIJLOGuKltnu17o="],
  ["studio/media-brushes.js?v=70","sha256-IPsC45PUHbiQol6LnzjSrbtsSw++ocr1GsKr9eWBsAk= sha256-d7bu2M/pdlTQ7onxvPLP7+Xa7sRYgScixmTM0ynsyos="],
  ["studio/mixer-data.js?v=17","sha256-iU+9qMXYjlKZCtZKiQ23JJupo9P0uCcbDA+GLUhvs/Y= sha256-5SJI7SHL7ZhCQSB6G/30U7+2YlZBZmgsiFF92TuRXks="],
  ["studio/mixer-gpu.js?v=34","sha256-uQN+o4HQmlf0p2ie8qvXTtGgO8i2t5TCdLF+zkpYNSI= sha256-MBEjYKYrGkx1YRtDkoC/Oo2xR9MSHio4MgQZNUCeqnE="],
  ["studio/mixer-panel.js?v=71","sha256-CQcKfMQOWUY6tQI6cUyKXzm8YX4mbl77p2NiCO5WFLk= sha256-NJneI38KGNLCtLRH6r89nTHo/PYU2s0BWP0ejzz9BXs="],
  ["studio/navigation.js?v=37","sha256-CFPTWjjpMqMmEWVcjSjLIEYb1CCI5mrd52R1DPmMjjE= sha256-4LF58ObNX1Dhgj0z1XoevnlDa0KzW3rbBQWonARRZ40="],
  ["studio/new-canvas.js?v=54.2","sha256-4VOsZWXR6fWJU/HjA4zPi4KLumPHkVjASa3+yjz+90M= sha256-k70S9FUUpdkEhnkroFPgPxtmnTH3TmEMBozfn9MAyc8="],
  ["studio/paint-controls.js?v=71","sha256-X/+RqqXFxmPLMlhIunYZkto1XM18ERgei1RtOQYZKdI= sha256-tWZyjP52PZwgbzUqx9kwDB9aWXeDAjrd4ZMZC8JJJhI="],
  ["studio/painting-file.js?v=71","sha256-E8OE/UzDAv6mL51DfEjnLfiy98etwphndGEAGXtQpZc= sha256-bKh3MREFOVSPFN4qDhGPQhsPYjoVTQ9tWRkDVt5RNH8="],
  ["studio/paper.js?v=46","sha256-AQmlKmgcy0oipVeN/RK3E4hyBciSt6o4QtcrvuClqLQ= sha256-FKCga+7r673OcETgyNWzNnttM4CVC4ctaVDRvDk6G2g="],
  ["studio/pastel.js?v=54","sha256-Yzao+fHg2kZhMlG0Qkrn3kACeRLUQ3SR7j0+gnyZb+U= sha256-lHTQfKPs0dhQWJCo7+6Dy0lZVNoU/k/lLYavitvWYdI="],
  ["studio/pencil.js?v=37","sha256-q4pDmjWJjO4fTxSI3ynXnROhfDtUP7vv9IndocrjVxg= sha256-7nL8/whWOtvGAUZJxJL1YGaBWLp3VUbwWZCsgwd0rRo="],
  ["studio/pick-color.js?v=32","sha256-1A4GvQw80d5Jm5Htkk0l4K1jOruV3CrQ1l2hfAzsTis= sha256-72MvNk5PLKy6+M51oc2jTVYHtWMLY7ZYVzbg6YZ3kiU="],
  ["studio/pigments.js?v=71","sha256-z7T5dWO0rEhZtuvLA3y30lxBW0cgI8CR5wv9VPvFJ3Y= sha256-KI3ChQuQ75sN3sYXtEpNvKxv3+G2j7qA0WTyydF/ZGs="],
  ["studio/pixel.js?v=24","sha256-PL2VTDZtGiq6wTP1G/Fejre9LsWpKBryj7zOWHCUyyw= sha256-dlcTXsk/3bH0PbailBgVKvWCHaHeyxF0X78ImCj3vyk="],
  ["studio/rectangle-select.js?v=27","sha256-au8BcJnnDjgdAKtLfu347zbQqcbjJ2OYlsRxsMQdRPI= sha256-tsrytiS6Ize/A771H8AGjpozm2KFmqm2psge9SLmt54="],
  ["studio/selection-gpu.js?v=70","sha256-MjtUBqJYnWFuQC9pu6lydCAAQcC6bVnyzOVyPjzdbTg= sha256-jag51dn0/xdUqeb8hyyv0wEw97CRHid2oxWEdWxGpqI="],
  ["studio/sheet.js?v=18","sha256-wLDfzv1ny6edktmvq/MwOSrSHub+PsFB8gq00n/Lp2A= sha256-onSuBBREdkWQFNjIEUDZGCBG7geiZjl6FfRgNWSOivQ="],
  ["studio/stroke-opacity.js?v=70","sha256-jBE196zkvoVFVVCVaPHYshmzEP4c0PNXo7KDFBppocI= sha256-wN5+ZiBbEu6DYfQPTiQ+7aZLH7Zla8JwGOYMlB1EnTU="],
  ["studio/studio.css?v=65","sha256-8F++MK6pcBcHAAtGegkiQVhX78nICJZY1hTxHfWte+A= sha256-R/5fwc107mcfsII7GuSwrJ7v+yG9TJuWD6Jxi8s/wIc="],
  ["studio/thumbnail-gpu.js?v=34","sha256-hY3/wLm7kEbRyPXZiGN8Ahu2MyScatnRYP8Huxnga5c= sha256-JZ5j/DTOgkgSp3pquelEflrLmfeCLWj4JWRmDpCfFsY="],
  ["studio/tool-keys.js?v=54","sha256-7ADNiYOisRoB/BPxZ6HiVDk0xT/V/YvnHLlNI/O+pVQ= sha256-c9fqb0HMYTu3IrytRyVYBRlt6cQbiK9cm87O2Wl4jiQ="],
  ["studio/tools-panel.js?v=70","sha256-GsBilmy2sxS8Gek3c00FApNybipuliYdt3aiPDYT750= sha256-9ZPQ2nhRmeB0T/M0DQmpA9T/4ayKS4Pt0mQj5lsNKjQ="],
  ["studio/transform-controls.js?v=27","sha256-YqcgeK5sDWU4laiTS04eAMhv718/+tJNFUJY2HTuz48= sha256-6DHZoPjgxtncbojWAVdVMssEuPHXzjP1kMm5rbMSIHQ="],
  ["studio/vendor/react-ui.js","sha256-BqEsggGBGV9dS12E/oL//76sqwauXzvZZ6gbdI2NHNA= sha256-ynCm69ZJrOwjEqVvY+lYSy89RiDF17UM95DZDorosws="],
  ["studio/wash-field.js?v=70","sha256-+sAUSYdlkD6NPKgFw21c6H1JB6mA/yFtow6C0WytHlI= sha256-WRv1mKgXJB7dZ6RU1Br+ZDoF5pmTyNvRmGMYDQ3AIqo="],
  ["studio/wash-gpu.js?v=70","sha256-qqWZ9ZthAIbkXDgH7c9Rc57ZPO6hHU0ifduu3WZ721c= sha256-eTsi4r91DlyZg2uSm+siYFhYHQEWgLUaDS5jVg+vYM0="],
  ["studio/water-guide.js?v=70","sha256-BF7bineRVuRxj5g/E4EmjeOS3xMQcXL51kHHRXA6g1c= sha256-VUJ83gsK6b1gKPQ6uuNiTNFpMv0MEkskH/60m/tWxLs="],
  ["studio/watercolor.js?v=57","sha256-LPYCkiNb3mpt0aieZBkJldCk0Bef++ue21HdV73cqrw= sha256-A96KHcYaD+0wUw9xeuXUoj5c6BZEYYvB+SRg+Vmb9SE="],
  ["studio/wax-layer.js?v=70","sha256-AGguZqg8ttPl+WyzgaTPeurbkbwjrVRuEh9xz+DbOF4= sha256-teJ/irET3xoCksLwy2oHmv3jf6suH3w4MOhJLjkg3Yw="],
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
