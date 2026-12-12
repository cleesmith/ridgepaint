// Painter caches each release separately, within this deployment's scope.
const APP_ROOT = self.registration.scope;
const CACHE_PREFIX = 'ridgepaint-' + encodeURIComponent(new URL(APP_ROOT).pathname) + '-';
const CACHE_NAME = CACHE_PREFIX + 'stage-115-51b4358503f6';
const INDEX = new URL('index.html', APP_ROOT).href;

// Exact URLs used by this release, including the on-demand image worker.
const PRECACHE = new Map([
  ["favicon.ico","sha256-zGreFAUNi4S97l/EFmMIThHLZEFInUKWQk76zkFxKSM="],
  ["index.html","sha256-zX2UkprFld7ocVVtIRp5+A114Mna0gaDY+02H1QM3AQ= sha256-UnCmOTW+BN4eh95EemKFvMtmervM9X6CpJZdjD1W/ls="],
  ["studio/airbrush.js?v=34","sha256-3PhI8QXDyg63tu2r/ssoPP1xyF3ah891+2sDqZSnPoI= sha256-UCd94DCFgYplpnCVU7x68b4AaUv1uBLCyJRCDC9NzX4="],
  ["studio/app.js?v=115","sha256-g1ryLFjp491weB+nGSW5e4IQoHHggK1bii+vNTfNGy4= sha256-+jkX7Dzj/w6ONtDaxxEeWXT6P0b52ucHDoppfl5UPGk="],
  ["studio/artwork-memory.js?v=97","sha256-8M2s/W4PUm+NWFGiK23BYY0CU1nJfh7uygGvzRFs07U= sha256-JoePyc45QBz63RidSJnZc2HwZiebXzYrg6DkYDiHzgc="],
  ["studio/background-controls.js?v=23","sha256-19JmJFhoy33IpZIqjr9fRmy9WAQNTwoF3QcFnAWFWGA= sha256-JbsADrU5BS+PUanR2XIV1ZeI2EBqsTUZUXOdjSd83vQ="],
  ["studio/background-gpu.js?v=97","sha256-U01RKceGq9diKJGAy3Zpa5iXvKaiPoOT1Cs5ZuQp3O8= sha256-hTU4ASEhm7HV8m31Ss6UvIhYUkjqV/Y4StAnBsuFCOo="],
  ["studio/background-selection.js?v=23","sha256-a2DxgSasPsLJJqHLq2mQKzmUfR3oxPRAOa5dXzi20Tg= sha256-HvAAQQmZyj6hzxyIxnk6SvDH8KN3ijtx3JTQDCVSkgw="],
  ["studio/background-worker.js?v=23","sha256-ObswZvSwo523+J1SYYvBo7N5glz8dsVYZjiy5iMuzyo= sha256-PpgqBmAmWucAxMplEDuCzObQuGG9RFNb24MVzLGBYVs="],
  ["studio/benchmark.js?v=115","sha256-4XUIzKh+HA+WN/rXGn1rOLjBWM3AnaHTUYF+ou6jc+4= sha256-wT+xtOSy+wQCPnvPNptSk+l7LkCP6+JB6/tXM5yT0ws="],
  ["studio/blend-modes.js?v=56","sha256-4s8CkLZht+Lit5RZ4UCuu/sZd4/vjtiFEfWACQiLx5g= sha256-dX96rJ2b/dUUzGmxnZRLawfm3HiVwB4Az8Fl8k6IGMs="],
  ["studio/brush-cursor.js?v=37","sha256-6DuowtKBPTQy9xdhVEFmozK8qowAIP4HAmlzXpcCTqM= sha256-B//d4a5WHcyFXwRCBdyR8ihaOfud28mreuQ+3niF+ig="],
  ["studio/brush-memory.js?v=85","sha256-RHlSfMVnv+P8y/U07YuHuYGYxpbsiPEoToXCBdh4y3c= sha256-eDm8m/0dJFepTnCzvnwLy3/WsQbnVUnxUoTyelLYnwo="],
  ["studio/brush-tip.js?v=84","sha256-fBTPt6J4BVTFAKm0AhgMxx8f/rZC9RJijdBEg0tqUxM= sha256-s3sXkechA3SK8nu7SuRoSXQH8HOwXwsC4Y1IhfTS2us="],
  ["studio/brush.js?v=115","sha256-4iLi4DoM08AyzHAgu9Nwr5t8zPUwMT5WC1kFhnvSfYs= sha256-ZMLrIUXMJSGXBGfuLQHCDWrsik7fawkH6q+pUneanp8="],
  ["studio/charcoal.js?v=85","sha256-6ugs4pxN561F9YpTHQ3XA70+c7BBYahTqJ5ZJ2yb/0o= sha256-AYJkjmdcDOvZBmd1Mm3nWWVzWONKGhRC1h5YmuOXuqQ="],
  ["studio/clipboard.js?v=48","sha256-ZtTFLSW75TCTsQSAlWf2mjnlNborp4luervam7ill70= sha256-7Jfpjj4S9aT7PJpa21GnZdtSRuiTwAoEmRh0tg58ksE="],
  ["studio/cover-panel.js?v=115","sha256-Y+krQtJwshyi+Wf1oAt0FviXp5vyf3tiEVIa09SIwLc= sha256-/RKMoGp+hMxHvSiARcD95+YLF6ss1GxxqypAoPm6udk="],
  ["studio/cover-reflow.js?v=115","sha256-0L8JW67A+7PiJF8b9V0DHgQafu2RypCqeM1AxBkS7uQ= sha256-hmx+4CJrnoouF7VPeTmwDj8TH/FwmH6mVeyJrrp3qyE="],
  ["studio/dry-stroke.js?v=85","sha256-VNQaLDjH5BtHz72dVKCfJh8tsF3SPE/oCYFNPO2wQYA= sha256-8/O+2sJeAZQZOMB9NTGbESEUFlqVZbp7EYBqt0DBGqo="],
  ["studio/file-panel.js?v=115","sha256-2bfpBPQstiXaBvzRBdT2shsvWfVHmfVRD7dZcFGXwcU= sha256-BqSq/CigMw4NCB3T6qA1kQMEqkC8isl7bbPkxuVLuCo="],
  ["studio/freehand.js?v=27","sha256-wSujemtJYeYKc3CmFcFfaSLG1GwFk4BGGizor7VN0Rg= sha256-B3ktCJh386PmevbcIhWyw/YDlt0p15unAHVmhjLVf6k="],
  ["studio/gpu.js?v=100","sha256-ieAeHFMsqS5FZGavX49BAsamLXUWaBO4in3H7tDQmhc= sha256-bVEdswlxkfI4XZ9pOyptVv6jwETbdjfTgLsCbZUCA6Y="],
  ["studio/image-files.js?v=50","sha256-znZpKRAoghZhvogfQGD6whJsOakd8L1W+ljDR8T8SlA= sha256-sg84uwIac8/PGYebi/T3UM+ZumtIlx6wLHGUUE/YJKQ="],
  ["studio/image-renderer.js?v=97","sha256-mh7uKuZR1h3CWzw4T1826Z1xAkbi6A+TfUyNpIFU600= sha256-zwW1akhb7JMDZus6eR1HYc2ws9ZUUU9IxO35+wn/sKc="],
  ["studio/impasto.js?v=46","sha256-q5lMCKqVAnEjnLp8NFh/LydYOymUECGLrJzEFx4WJb4= sha256-RuqnsST72K9oonqrEgD9qYIflipQwFv+CIx4DzVAerQ="],
  ["studio/knife-steps.js?v=17","sha256-A91KH+gWhUng9P2DHWAr9f9sgTlOcx1uKMX7gPRREZU= sha256-GNZn8RkJnfIZvaR5ozdxpQ2gJgIl5sIj8mwfvlWwk14="],
  ["studio/knife.js?v=97","sha256-JE5tkRv731nRlPgoFCnzU8J6eovXhmhPAsnvIzzlIX8= sha256-70vSectjKIDJEc3dBf/HkOytJ9JYCmHdBNjCls5Motg="],
  ["studio/layer-panel.js?v=115","sha256-Z8MClge6iU48cesFdnxa0Dj30zbfMwiYXdvYUHkZpIw= sha256-cvA+0nFg9xQ9EuGbn0imdL2q3kV8sNhSDL2YR6gVWGk="],
  ["studio/layer-placement.js?v=91","sha256-EsrEuR1l+wu6pLv+nYxvXdwBFtwQhYQ6roXPNYa34ro= sha256-NpJxmxs5HtKFhN+ZTlBM+HegKWgTFZEfdPOUJuVtpb4="],
  ["studio/layer-stack.js?v=97","sha256-2BfeVNAzkpINqceKXHBcWHQ5jgbg+HW4x6JrJCNcAbM= sha256-00DFWP/KiB8/mLucFZOPU4h9/G3AXOdWjEmj+O82ZAw="],
  ["studio/layer-thumbnails.js?v=28","sha256-Wp8A5oGHsoYtJx+MKTuTP6n4Dr6IAXzfwSsVwbDkEF0= sha256-giz1YZgL+bYYkBhG6ewBehcCdrL4iIJLOGuKltnu17o="],
  ["studio/lettering.js?v=114","sha256-Fsf5PSBHqZfavHRFRVfBiB+hbEvvBUX2UYPV/sqscW4= sha256-BwOCdCWYGlPeTXbxca9oEVgKFt7WN6KaiBFU3/5cAtg="],
  ["studio/media-brushes.js?v=85","sha256-EsUNd5jsrcASQBYysnZNMD1YJ+OLJJOLVE6sg8mBIIA= sha256-WzxyH0m35jALvQgWTog/gD3yayiqZZJs+/E+t2RpgZw="],
  ["studio/mixer-data.js?v=77","sha256-p5Wr7o2k3eQcKU8rJBdXIndD3N1rWlhAkFrJMzmRtqQ= sha256-J9EbBaRFfHmav7sdXaxGYc31QBnciWEe1E3xlZTqY4g="],
  ["studio/mixer-gpu.js?v=97","sha256-ckwk1FPNurlhRoyY96m28UiJNBbgG+mtS/P8A279ZDc= sha256-pj2SbR1XuGFPCRsMr8c3aLJwG1/TD/UtrCeWTSWE2cU="],
  ["studio/mixer-knife.js?v=97","sha256-6Msk2Sxg2EgcBtac8mT0XmOuX9Cy6oQZRFUwPef8YgE= sha256-DR+XYnAIAzGBI0nJI7lbzQbeEiF4VXouLfdht/xIWZs="],
  ["studio/mixer-panel.js?v=97","sha256-Z9Be7R+IaMkSQ8v941C1tfn8tCkJ4/YMwepmOshBkb8= sha256-TVVlYH2Aw9iChxS0OsDGyZoi1TUY+ijaF5GSiE6Q+JY="],
  ["studio/mixer-window.js?v=80","sha256-+4+in7nX2lkEzo4bTgfg6443ZXZQPXl2LahHtLBLNYk= sha256-uC0K9LK0Q9sCieKyEQGXiS9tCtwkV5OU6emoM9mkmKQ="],
  ["studio/navigation.js?v=80","sha256-ZoadIUsxnTZZCmLwP4DA1oAyFRqYh06XjF6zFh2nBLU= sha256-LawC9flqCdH8beQAL4b96zIdCCbIJLvHcJpQWjQOa0o="],
  ["studio/new-canvas.js?v=115","sha256-LhcJUipM1/WbzHWip3frBbv99HvvbH8D6L/CzWNy8s4= sha256-lmnLebFR4NDe/MUYPr+rmKboMDEcGns7rpkjVKcldCM="],
  ["studio/paint-controls.js?v=94","sha256-eKlcV2bvBu9mS+5D9Zi98KIAN88VY87/vhJJZBsHcDQ= sha256-/Ujl/TBjJEp57KIXJMSEalt/q+r+vH8cF15y0d8r49A="],
  ["studio/painting-file.js?v=115","sha256-SkdRkAPGxrXlcLW4UF+V5RycD8ZPjHjNQl07cfBOf8Y= sha256-jA15a+GPWii6Ys1jAR6Ff7Tpsfr5jBwX5OWiUF1n4FQ="],
  ["studio/painting-snapshot.js?v=115","sha256-4Rj3D1EnjWSW34YDeTvUoae7CXFeYxRcA85SNvS9874= sha256-vbCnoQtsUwftvVoGubeia/uD/B4EBoDeVmq5rph64QI="],
  ["studio/palette-knife.js?v=85","sha256-+zvXYvp9FwNAmVzPpL8EFPkMBjeoVj/mmQVHaFdUh+w= sha256-pVvGCDg63DhJCkDVryPjeV3H7GMZuHMzp8NTgjclFpE="],
  ["studio/paper.js?v=97","sha256-9NXk/YPk5v6YIJHibEcizOHwFwH6uNp6UCDNrlWQVk0= sha256-MMG36/gFFXnCOyQckUgPpoIvPNkErXF70agzyu4tKOA="],
  ["studio/paperback.js?v=115","sha256-FqRWCmKg/IzZ+yqbjzd2ruzK2YdKEt2ChQjiA82mMmE= sha256-rdHc7kXx+zQBhxd7F3cKupjcpVuoAAqbGJebTnUreNo="],
  ["studio/pastel.js?v=85","sha256-oV+KMytWe4GOCxtSwAgDht2Js3KeSNbUngy57xK94hs= sha256-mPpTMqHIxEyIlKldgJCjVUwA1gzssudL4Byqrts+ct4="],
  ["studio/pencil.js?v=85","sha256-h31ps456iLg3E+8Y4RSJI1kcGsdMWs5tOhU3yb5sE4A= sha256-c5lPSMisN0hkjUwAas5vT0yUr9ALW9rmP76+vPyBL+8="],
  ["studio/pick-color.js?v=32","sha256-1A4GvQw80d5Jm5Htkk0l4K1jOruV3CrQ1l2hfAzsTis= sha256-72MvNk5PLKy6+M51oc2jTVYHtWMLY7ZYVzbg6YZ3kiU="],
  ["studio/pigments.js?v=85","sha256-FGQQcAsI6EBCDQRNvVjuIQf+yeqZSujLNXQEHsuIVT8= sha256-qxDqwhTnPTazJHOWZWCA6czl0JccOAUA66oczIRNqzA="],
  ["studio/pixel.js?v=24","sha256-PL2VTDZtGiq6wTP1G/Fejre9LsWpKBryj7zOWHCUyyw= sha256-dlcTXsk/3bH0PbailBgVKvWCHaHeyxF0X78ImCj3vyk="],
  ["studio/rectangle-select.js?v=27","sha256-au8BcJnnDjgdAKtLfu347zbQqcbjJ2OYlsRxsMQdRPI= sha256-tsrytiS6Ize/A771H8AGjpozm2KFmqm2psge9SLmt54="],
  ["studio/selection-gpu.js?v=97","sha256-l2McQh+AWuahn75MEwh6roOYW7X8jcUrx4wc+8vncDs= sha256-3frB8JoKThzqYbncchmZ/OttFYrXXhUz7anUsy6MYxo="],
  ["studio/shape-assist.js?v=74","sha256-2vJlEdb69GRgYAbt2+IjSIp+N6N3+wEqShm/Rg6tU00= sha256-dSOorE0hDwJqPcHYb+aZa/ZftpF47Z0kHbqQi2iwZlg="],
  ["studio/sheet.js?v=18","sha256-wLDfzv1ny6edktmvq/MwOSrSHub+PsFB8gq00n/Lp2A= sha256-onSuBBREdkWQFNjIEUDZGCBG7geiZjl6FfRgNWSOivQ="],
  ["studio/stroke-opacity.js?v=97","sha256-KFARdOBSgHumjnmxLwD95xYWIS65CkA5h+71kuE3O3M= sha256-nESVSVj61n2ucbMhB70mIEhKO1G6ckrNV8HkaHrMSFg="],
  ["studio/studio.css?v=114","sha256-khLyfox6j8+t/g2kWjsx3PuY2aJBwYMNKgHBe63+f6I= sha256-dP4k9uGbc3NglN0GCLHPcjeNDsoAhQpBGzFUFzjUAJo="],
  ["studio/text-controls.js?v=115","sha256-bCMOVTyVmacxbjS6VTiBeePx6Y7RfrHgycbZXs0hhxg= sha256-1hVm/I0KEYmpGE4aYUXix1g6aVYlZWKU8Br8b5ARgOo="],
  ["studio/thumbnail-gpu.js?v=97","sha256-NwN0F3X+OmD18ORJlgodv4a8eBW+T5lCprqeHgQIWHg= sha256-as367+shTX0KyB/SsnWD6aS3jZVScA8l3VSpyoVbABw="],
  ["studio/tool-keys.js?v=85","sha256-x+n8NXpFyGystW5kTcrl1Xab/7qKkBVX+4u+FEDOlJI= sha256-oOQv9LqXHd0ATd7tnklW1fGQlVUFh78a6e7h5q/kvQE="],
  ["studio/tools-panel.js?v=84","sha256-rJ4bp5dt8DFbyEcupFHtozQHQaElXsebHGymo/Q3e18= sha256-AHBQgbzLIio53kknNxLQL6MikSt5WLf/yzmjwYzSkys="],
  ["studio/transform-controls.js?v=91","sha256-894o02QSq2R/QDHNavPgoRHqWYAjoBCpL16zR9EeQKU= sha256-+xz5nzItopbCqsEJJb+53F5MpjmW411vqJRUl0ljiUc="],
  ["studio/vendor/EBGaramond-Bold.ttf?v=87","sha256-QrwtckfYsUJznaKb801HYsiLN559jrqH9UHHVVaz+Fw="],
  ["studio/vendor/EBGaramond-OFL.txt?v=87","sha256-CYUGZmLrdV7TaDrlSCqBqRlbSc4/fhZcwjiLPb7Ofdc= sha256-GpwKG+bXZgff/cHJjTd6UemGY/pchI8RaR4YchUxmv0="],
  ["studio/vendor/EBGaramond-Regular.ttf?v=87","sha256-pFpQQOGjKNBWhx1CqnDxD3yjv1xEeIe4ByBUL+7q1fI="],
  ["studio/vendor/React-LICENSE.txt","sha256-2m03A+0Ry+Qr0hLHJZV8mNojy/8ZmMBfpLPZdtGljpM= sha256-Y+ghDmvz6MAy3AxpsdHS46tywUsCyrzA2tomGLsYi5c="],
  ["studio/vendor/react-ui.js","sha256-BqEsggGBGV9dS12E/oL//76sqwauXzvZZ6gbdI2NHNA= sha256-ynCm69ZJrOwjEqVvY+lYSy89RiDF17UM95DZDorosws="],
  ["studio/wash-field.js?v=95","sha256-scJCFqKz5b4PHSkljrqVkWpVOssuxkOWvMgC71HFsYY= sha256-qNBrvswVxj37EV04j+c1es2uqk7RRjTLiBhC+N0bJhM="],
  ["studio/wash-gpu.js?v=97","sha256-ZwSPUr9zmmQGHi09vnwFO1TGul67C3XacPXMak7Ikas= sha256-KFNi3BlszehnDDqFggSfb9ZB+NF4Ao5OsEDNtuWvKdg="],
  ["studio/water-guide.js?v=97","sha256-jD4BnXSNeS8+Iygo2+m6SFxrb29oRzRJhoLgC3FffQE= sha256-Llo4T6MpTYjQlDtAOV0/Xisghy3hyhVBap8FprZOsaI="],
  ["studio/watercolor.js?v=57","sha256-LPYCkiNb3mpt0aieZBkJldCk0Bef++ue21HdV73cqrw= sha256-A96KHcYaD+0wUw9xeuXUoj5c6BZEYYvB+SRg+Vmb9SE="],
  ["studio/wax-layer.js?v=97","sha256-sv4LdO6aXJt0HW4NSzArrMQ7+crr2no3COPfEYH6TYg= sha256-VdZCi/fvr5D9qNmhS93SB+j6nGTuPAdOwPMYAva7MqY="],
  ["studio/wet-paint.js?v=17","sha256-rUicPSIkhk5xnPiO0p1A5CpvfZt8ZCXMkfS8WDsoarc= sha256-EDgZTR+JGk3OokaIbFpMHvaKgTU/cIrLjZ+NK4/jwD4="],
  ["studio/graphics-report.js?v=115","sha256-STxBy/CAvIW6THxbtB1nCNR42vq2zZl+9lxYGD0St7o= sha256-22vdp9nUbGXHSfIEfiSD+UldGv9wda+nNGLjeq4DiwY="]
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
