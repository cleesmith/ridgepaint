// Painter caches each release separately, within this deployment's scope.
const APP_ROOT = self.registration.scope;
const CACHE_PREFIX = 'ridgepaint-' + encodeURIComponent(new URL(APP_ROOT).pathname) + '-';
const CACHE_NAME = CACHE_PREFIX + 'stage-81-4cb40ab9d942';
const INDEX = new URL('index.html', APP_ROOT).href;

// Exact URLs used by this release, including the on-demand image worker.
const PRECACHE = new Map([
  ["favicon.ico","sha256-zGreFAUNi4S97l/EFmMIThHLZEFInUKWQk76zkFxKSM="],
  ["index.html","sha256-GkeWGpoZ1RMQKEJIBVube8jKtRvvm4O6C/QsXKOMX0M= sha256-0fsGnZCU/jmBlqge1tW88VasH2P5xF+DT9jb7t0fD+c="],
  ["studio/airbrush.js?v=34","sha256-3PhI8QXDyg63tu2r/ssoPP1xyF3ah891+2sDqZSnPoI= sha256-UCd94DCFgYplpnCVU7x68b4AaUv1uBLCyJRCDC9NzX4="],
  ["studio/app.js?v=81","sha256-OKzJfZRHs/yYL98DgSGUfbz/NN4pYvyo6TZGqEkeuBQ= sha256-vK2xR0IZuinpi/dxUoaWqF9tFjVqHjQjOvufj6QSeeQ="],
  ["studio/background-controls.js?v=23","sha256-19JmJFhoy33IpZIqjr9fRmy9WAQNTwoF3QcFnAWFWGA= sha256-JbsADrU5BS+PUanR2XIV1ZeI2EBqsTUZUXOdjSd83vQ="],
  ["studio/background-gpu.js?v=34","sha256-sdxaYX8X44n4fM1pWvTO66gal++JXQlbadWZo44BpII= sha256-4HBsSAqKRSPZPxoY4A+i5u11w6m3d7jywQUjRJFHe6A="],
  ["studio/background-selection.js?v=23","sha256-a2DxgSasPsLJJqHLq2mQKzmUfR3oxPRAOa5dXzi20Tg= sha256-HvAAQQmZyj6hzxyIxnk6SvDH8KN3ijtx3JTQDCVSkgw="],
  ["studio/background-worker.js?v=23","sha256-ObswZvSwo523+J1SYYvBo7N5glz8dsVYZjiy5iMuzyo= sha256-PpgqBmAmWucAxMplEDuCzObQuGG9RFNb24MVzLGBYVs="],
  ["studio/benchmark.js?v=81","sha256-xoXWlLdZnEf505icRGoJLw8pnI14T/DtApIv1b3KEVs= sha256-+IAaeB1XAP/q8fA0zvvXZcQCJL76N/jxDupdmxM8J+g="],
  ["studio/blend-modes.js?v=56","sha256-4s8CkLZht+Lit5RZ4UCuu/sZd4/vjtiFEfWACQiLx5g= sha256-dX96rJ2b/dUUzGmxnZRLawfm3HiVwB4Az8Fl8k6IGMs="],
  ["studio/brush-cursor.js?v=37","sha256-6DuowtKBPTQy9xdhVEFmozK8qowAIP4HAmlzXpcCTqM= sha256-B//d4a5WHcyFXwRCBdyR8ihaOfud28mreuQ+3niF+ig="],
  ["studio/brush-memory.js?v=73","sha256-vPe3DrUPUYl28MiTQNTZCzoVG8K7RENjPeQSVULDlyk= sha256-x+lY6OrXQrRco+xkbATDwYH68rvtNlJc3elNugp0bFM="],
  ["studio/brush-tip.js?v=73","sha256-nk4OMZoSEi2LeZaI7c5s4C0BqRzzvKBp68auvJ6C9MQ= sha256-PtLM2FoDBHLOq2/SgO8fw/GJ52lnd2jxBDCAkKA/hEs="],
  ["studio/brush.js?v=80","sha256-U78vRUnOGVIhrLH7uRJFewmkB1vGgd6hamTPCiK2iyw= sha256-JZrcxVk040mHFSd/PuP08uIosXeM7fpKhCiV/fnr3qo="],
  ["studio/charcoal.js?v=37","sha256-Rz/kj4UxOwj0u3BwlHd5hEceGEez2OrF/zZ+9lwonDI= sha256-Zyfarj8mRK4SGBdMCPto6aZZxTf0iJJ131PdTQakrhA="],
  ["studio/clipboard.js?v=48","sha256-ZtTFLSW75TCTsQSAlWf2mjnlNborp4luervam7ill70= sha256-7Jfpjj4S9aT7PJpa21GnZdtSRuiTwAoEmRh0tg58ksE="],
  ["studio/dry-stroke.js?v=37","sha256-k3L3MhwzO6kmnNOUMW4Xy2C2KgKze6HmHqI7hDCWC+M= sha256-1vEfzw8QFQQf4KYroAKJyHu77s5BbNqzbrvegiHW2ds="],
  ["studio/file-panel.js?v=78","sha256-FR6zQlcZZ1mpM4J/kW0akTJSVBKKEcbJ+XSp01B3q+k= sha256-lzEwXviJjZ435vE63S5hsTfS3WFdRo5WJlACuVGyKAM="],
  ["studio/freehand.js?v=27","sha256-wSujemtJYeYKc3CmFcFfaSLG1GwFk4BGGizor7VN0Rg= sha256-B3ktCJh386PmevbcIhWyw/YDlt0p15unAHVmhjLVf6k="],
  ["studio/gpu.js?v=80","sha256-Sic84Sxx/Bh9lJeRx6cXmVgHHPVmI0l74kMLa2b5+lM= sha256-ps9fQV/YUy0VorojmJrETYxTKK8HAl4S39Ce/mU1/90="],
  ["studio/image-files.js?v=50","sha256-znZpKRAoghZhvogfQGD6whJsOakd8L1W+ljDR8T8SlA= sha256-sg84uwIac8/PGYebi/T3UM+ZumtIlx6wLHGUUE/YJKQ="],
  ["studio/image-renderer.js?v=12","sha256-Eraw1dR8pMQ91Kiod2MfkF/IiTxKTyvE29u6Y/Vq0EQ= sha256-TUDs2lyFaoq43+0T3qsXt5YPOaRatg6KQD4zxyfJe7M="],
  ["studio/impasto.js?v=46","sha256-q5lMCKqVAnEjnLp8NFh/LydYOymUECGLrJzEFx4WJb4= sha256-RuqnsST72K9oonqrEgD9qYIflipQwFv+CIx4DzVAerQ="],
  ["studio/knife-steps.js?v=17","sha256-A91KH+gWhUng9P2DHWAr9f9sgTlOcx1uKMX7gPRREZU= sha256-GNZn8RkJnfIZvaR5ozdxpQ2gJgIl5sIj8mwfvlWwk14="],
  ["studio/knife.js?v=73","sha256-zPYwLFhNVkXw39Hq+WsKQ7kBXEbjvNjJUAH5z5m7AF4= sha256-WqABkKqShyGl2T0cOCAdwKZqFEy5JIRSRkBIOl1zdpI="],
  ["studio/layer-panel.js?v=69","sha256-cm3T4P2a4CZMwWL64sgdooWBZRXBRjmD5oSlgpDzCA0= sha256-JdYDTkpcqVF6873O6HVKrUKDSbChmx4C43ltVUl68CM="],
  ["studio/layer-placement.js?v=24","sha256-+iPa55yLkmvSw6N0uHrT0i4QATtYqKWErcFm67K9mCg= sha256-EdjT7p07IGPi67s4x3qtACe6QHyiBWItj88RRtrJIvM="],
  ["studio/layer-stack.js?v=69","sha256-1JBfoFAen7di4Y8aAk/09aevb9ACxUxXWaUR10p2o5E= sha256-8LG83U3oSTaf+8DYu4Brky3wj2dVfpO1sVvJZu999pA="],
  ["studio/layer-thumbnails.js?v=28","sha256-Wp8A5oGHsoYtJx+MKTuTP6n4Dr6IAXzfwSsVwbDkEF0= sha256-giz1YZgL+bYYkBhG6ewBehcCdrL4iIJLOGuKltnu17o="],
  ["studio/media-brushes.js?v=73","sha256-IPsC45PUHbiQol6LnzjSrbtsSw++ocr1GsKr9eWBsAk= sha256-d7bu2M/pdlTQ7onxvPLP7+Xa7sRYgScixmTM0ynsyos="],
  ["studio/mixer-data.js?v=77","sha256-p5Wr7o2k3eQcKU8rJBdXIndD3N1rWlhAkFrJMzmRtqQ= sha256-J9EbBaRFfHmav7sdXaxGYc31QBnciWEe1E3xlZTqY4g="],
  ["studio/mixer-gpu.js?v=80","sha256-U4xS8cvmPEYcl005eeBLHjxGlNBWPsP6djilcJWr0bI= sha256-sHx6KiVio3hmvjN+75M6E9G0zq5cNAdocC0TjazaJxM="],
  ["studio/mixer-knife.js?v=79","sha256-Qng2T0cD2KSsAN8SNO6uDVT25TQl3KvuJMeIZBTqv58= sha256-gcErsYWetGq7Q3f6qzJQ9ar35dxk5k8xcJh8vjNTUiE="],
  ["studio/mixer-panel.js?v=80","sha256-xf+xUbA7Xfx+ZnKXGunUFEWfRLneuYOl99wqQ9XXxJY= sha256-FiQob+HNZoAvfk5HwkxZGDBqeKE539ag3hg6HT8h4PQ="],
  ["studio/mixer-window.js?v=80","sha256-+4+in7nX2lkEzo4bTgfg6443ZXZQPXl2LahHtLBLNYk= sha256-uC0K9LK0Q9sCieKyEQGXiS9tCtwkV5OU6emoM9mkmKQ="],
  ["studio/navigation.js?v=80","sha256-ZoadIUsxnTZZCmLwP4DA1oAyFRqYh06XjF6zFh2nBLU= sha256-LawC9flqCdH8beQAL4b96zIdCCbIJLvHcJpQWjQOa0o="],
  ["studio/new-canvas.js?v=54.2","sha256-4VOsZWXR6fWJU/HjA4zPi4KLumPHkVjASa3+yjz+90M= sha256-k70S9FUUpdkEhnkroFPgPxtmnTH3TmEMBozfn9MAyc8="],
  ["studio/paint-controls.js?v=73","sha256-qf1HLW4CMQxnMpqaeqg/J/A7Hhq4OO9AYZ+Lmu023w4= sha256-UKJSnY3ow67VSptkKENkyRIbzGmwl7c8Q9qosJxgxYA="],
  ["studio/painting-file.js?v=78","sha256-p9Jxs8HYXDUSVAwRPsARh28+X2+RiG3bogwVvROrnko= sha256-5jFKLnZUf43c87+e36YehxL0j7x2IjebluVCM9lK7Fc="],
  ["studio/painting-snapshot.js?v=78","sha256-rAUS0oRIukPcA+nj3biF1OjvBTIJu6IwidRG5jCY/Tg= sha256-aNysnlQR6PzwlMzBcdAw+tZOtqIW/ebtryK02RMSUfo="],
  ["studio/paper.js?v=80","sha256-OO/ccVBzAIo7fhVuTAr74ccG54hS1pLTA5qnnbFuLh4= sha256-HJ503cgIllHs1P7g1dT+YoepVqx6PKb5oXuHD83KczI="],
  ["studio/pastel.js?v=54","sha256-Yzao+fHg2kZhMlG0Qkrn3kACeRLUQ3SR7j0+gnyZb+U= sha256-lHTQfKPs0dhQWJCo7+6Dy0lZVNoU/k/lLYavitvWYdI="],
  ["studio/pencil.js?v=37","sha256-q4pDmjWJjO4fTxSI3ynXnROhfDtUP7vv9IndocrjVxg= sha256-7nL8/whWOtvGAUZJxJL1YGaBWLp3VUbwWZCsgwd0rRo="],
  ["studio/pick-color.js?v=32","sha256-1A4GvQw80d5Jm5Htkk0l4K1jOruV3CrQ1l2hfAzsTis= sha256-72MvNk5PLKy6+M51oc2jTVYHtWMLY7ZYVzbg6YZ3kiU="],
  ["studio/pigments.js?v=73","sha256-z7T5dWO0rEhZtuvLA3y30lxBW0cgI8CR5wv9VPvFJ3Y= sha256-KI3ChQuQ75sN3sYXtEpNvKxv3+G2j7qA0WTyydF/ZGs="],
  ["studio/pixel.js?v=24","sha256-PL2VTDZtGiq6wTP1G/Fejre9LsWpKBryj7zOWHCUyyw= sha256-dlcTXsk/3bH0PbailBgVKvWCHaHeyxF0X78ImCj3vyk="],
  ["studio/rectangle-select.js?v=27","sha256-au8BcJnnDjgdAKtLfu347zbQqcbjJ2OYlsRxsMQdRPI= sha256-tsrytiS6Ize/A771H8AGjpozm2KFmqm2psge9SLmt54="],
  ["studio/selection-gpu.js?v=73","sha256-MjtUBqJYnWFuQC9pu6lydCAAQcC6bVnyzOVyPjzdbTg= sha256-jag51dn0/xdUqeb8hyyv0wEw97CRHid2oxWEdWxGpqI="],
  ["studio/shape-assist.js?v=74","sha256-2vJlEdb69GRgYAbt2+IjSIp+N6N3+wEqShm/Rg6tU00= sha256-dSOorE0hDwJqPcHYb+aZa/ZftpF47Z0kHbqQi2iwZlg="],
  ["studio/sheet.js?v=18","sha256-wLDfzv1ny6edktmvq/MwOSrSHub+PsFB8gq00n/Lp2A= sha256-onSuBBREdkWQFNjIEUDZGCBG7geiZjl6FfRgNWSOivQ="],
  ["studio/stroke-opacity.js?v=73","sha256-jBE196zkvoVFVVCVaPHYshmzEP4c0PNXo7KDFBppocI= sha256-wN5+ZiBbEu6DYfQPTiQ+7aZLH7Zla8JwGOYMlB1EnTU="],
  ["studio/studio.css?v=81","sha256-OA/+taTSWrhZc2hbo4lJEJxI1ISqSF7PgSHOQMDjlig= sha256-lYd0Bkk/5wapG4SqwG4OWyv7O14bhLyGfpufFJ/rhoE="],
  ["studio/thumbnail-gpu.js?v=34","sha256-hY3/wLm7kEbRyPXZiGN8Ahu2MyScatnRYP8Huxnga5c= sha256-JZ5j/DTOgkgSp3pquelEflrLmfeCLWj4JWRmDpCfFsY="],
  ["studio/tool-keys.js?v=54","sha256-7ADNiYOisRoB/BPxZ6HiVDk0xT/V/YvnHLlNI/O+pVQ= sha256-c9fqb0HMYTu3IrytRyVYBRlt6cQbiK9cm87O2Wl4jiQ="],
  ["studio/tools-panel.js?v=78","sha256-/dIWbnzKv9NknWZQshA7pjo3tndbtIvhHaFo63EIKIM= sha256-J+Fdg/OGpnehX06x8dLwu1flq13U1fYIJiXR+0ObnU8="],
  ["studio/transform-controls.js?v=75","sha256-jq2NVf8tq7MCaV8wqIQVHBGZEK1QztpMJSeSzIgBhH0= sha256-gjvCY1YExouTPOblzmZBHrz6suwZpO7U7jYStk0lbPA="],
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
