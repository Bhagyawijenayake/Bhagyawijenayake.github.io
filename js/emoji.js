// The colourful icon pictures in icons/emoji/ (Microsoft Fluent Emoji, MIT licence: icons/emoji/LICENSE.txt).
// File name = the emoji's code. An emoji that is not listed shows as the phone's own emoji.
self.EMOJI_PICS = '1f0cf 1f17f 1f193 1f194 1f195 1f198 1f305 1f308 1f30a 1f30d 1f30f 1f310 1f319 1f31f 1f327 1f32d 1f32e 1f32f 1f331 1f333 1f334 1f336 1f338 1f339 1f33b 1f33d 1f340 1f342 1f346 1f347 1f349 1f34a 1f34b 1f34c 1f34d 1f34e 1f353 1f354 1f355 1f357 1f359 1f35a 1f35b 1f35c 1f35d 1f35e 1f35f 1f363 1f364 1f366 1f369 1f36a 1f36b 1f36c 1f36d 1f370 1f371 1f372 1f373 1f374 1f375 1f376 1f377 1f378 1f379 1f37a 1f37b 1f37c 1f37d 1f37e 1f37f 1f380 1f381 1f382 1f383 1f384 1f385 1f386 1f387 1f388 1f389 1f392 1f393 1f399 1f39f 1f3a3 1f3a4 1f3a7 1f3a8 1f3aa 1f3ac 1f3ad 1f3ae 1f3af 1f3b0 1f3b2 1f3b3 1f3b5 1f3b8 1f3b9 1f3bd 1f3be 1f3c0 1f3c3 1f3c5 1f3c6 1f3c8 1f3c9 1f3ca 1f3cb 1f3cd 1f3ce 1f3cf 1f3d0 1f3d4 1f3d5 1f3d6 1f3d7 1f3db 1f3dd 1f3e0 1f3e1 1f3e2 1f3e5 1f3e6 1f3e7 1f3e8 1f3ea 1f3eb 1f3f7 1f3f8 1f408 1f414 1f415 1f418 1f41d 1f41f 1f420 1f422 1f426 1f428 1f42e 1f42f 1f430 1f431 1f435 1f436 1f437 1f43b 1f43c 1f43e 1f440 1f44b 1f44c 1f44d 1f44e 1f44f 1f451 1f452 1f453 1f455 1f456 1f457 1f459 1f45a 1f45b 1f45c 1f45e 1f45f 1f460 1f462 1f464 1f465 1f466 1f467 1f468 1f468-200d-1f469-200d-1f467 1f468-200d-1f469-200d-1f467-200d-1f466 1f469 1f46a 1f46b 1f46c 1f46d 1f474 1f475 1f476 1f484 1f485 1f487 1f488 1f489 1f48a 1f48b 1f48d 1f48e 1f490 1f492 1f496 1f49d 1f4a1 1f4a5 1f4a7 1f4aa 1f4ab 1f4af 1f4b0 1f4b1 1f4b2 1f4b3 1f4b4 1f4b5 1f4b6 1f4b7 1f4b8 1f4b9 1f4ba 1f4bb 1f4bc 1f4be 1f4bf 1f4c0 1f4c1 1f4c5 1f4c8 1f4c9 1f4ca 1f4cb 1f4cc 1f4ce 1f4cf 1f4d0 1f4d1 1f4d2 1f4d6 1f4d8 1f4da 1f4dc 1f4dd 1f4de 1f4e1 1f4e4 1f4e5 1f4e6 1f4e7 1f4e9 1f4ee 1f4f0 1f4f1 1f4f6 1f4f7 1f4f9 1f4fa 1f4fb 1f501 1f504 1f50b 1f50c 1f50d 1f50e 1f50f 1f510 1f511 1f512 1f514 1f516 1f517 1f520 1f525 1f526 1f527 1f528 1f529 1f52c 1f52d 1f534 1f535 1f54c 1f56f 1f576 1f579 1f58a 1f58c 1f58d 1f5a5 1f5a8 1f5bc 1f5c2 1f5c3 1f5c4 1f5d1 1f5de 1f5f3 1f5fa 1f5ff 1f600 1f601 1f602 1f603 1f604 1f60a 1f60b 1f60d 1f60e 1f621 1f622 1f631 1f634 1f637 1f642 1f645 1f64c 1f64f 1f680 1f681 1f686 1f687 1f68a 1f68c 1f690 1f691 1f692 1f693 1f695 1f696 1f697 1f699 1f69a 1f69b 1f69c 1f6a2 1f6a4 1f6a7 1f6aa 1f6ab 1f6b0 1f6b2 1f6b4 1f6bf 1f6c1 1f6cb 1f6cd 1f6ce 1f6cf 1f6d2 1f6d5 1f6de 1f6e0 1f6e1 1f6e3 1f6eb 1f6ec 1f6f4 1f6f5 1f6f9 1f6fa 1f6fb 1f7e0 1f7e1 1f7e2 1f7e3 1f7e4 1f911 1f912 1f914 1f916 1f917 1f91d 1f929 1f942 1f944 1f947 1f94a 1f94b 1f950 1f951 1f954 1f955 1f956 1f957 1f958 1f95a 1f95b 1f95e 1f95f 1f964 1f965 1f966 1f969 1f96a 1f96d 1f970 1f973 1f97a 1f981 1f98a 1f98b 1f99c 1f9a0 1f9b7 1f9bd 1f9c0 1f9c1 1f9c2 1f9c3 1f9c7 1f9c9 1f9cb 1f9d1 1f9d1-200d-1f4bb 1f9d3 1f9d8 1f9e0 1f9e2 1f9e3 1f9e4 1f9e5 1f9e6 1f9e9 1f9ea 1f9ec 1f9ed 1f9ee 1f9ef 1f9f0 1f9f1 1f9f3 1f9f4 1f9f5 1f9f6 1f9f7 1f9f8 1f9f9 1f9fa 1f9fc 1f9fd 1f9fe 1fa74 1fa78 1fa79 1fa7a 1fa81 1fa91 1fa92 1fa94 1fa96 1fa99 1fa9a 1fa9b 1fa9e 1fa9f 1faa1 1faa5 1fab4 1fad9 231a 2328 23f0 2600 2601 2603 260e 2615 265f 267b 267e 2696 2699 26a0 26a1 26aa 26ab 26bd 26d1 26ea 26f0 26f3 26f4 26fd 2702 2705 2708 2709 270c 270f 2728 2744 274c 2753 2754 2757 2764 2795 2796 2797 2b50'.split(' ');

// Bank logos are not part of this app. If the person turns them on, the phone loads them from each bank's own website
// and keeps them for offline use. Banks without a clear picture on their site show their short name instead.
self.BANK_LOGOS = {
  PB: 'https://www.peoplesbank.lk/roastoth/2022/03/cropped-PB-Logo-Emblem-1-192x192.png',
  CB: 'https://www.combank.lk/assets/images/favicon/apple-touch-icon.png',
  BOC: 'https://www.boc.lk/assets/images/favicons/apple-icon-152x152.png',
  SB: 'https://www.sampath.lk/favicon2x.png',
  HNB: 'https://www.hnb.lk/logo192.png',
  NDB: 'https://www.ndbbank.com/images/favicon.png',
  NTB: 'https://www.nationstrust.com/assets/images/fav/apple-touch-icon.png',
  NSB: 'https://www.nsb.lk/wp-content/themes/nsb/apple-touch-icon-144x144.png',
};
// Shop logos: the same idea, from each shop's own website, and only after the person turns them on.
self.SHOP_LOGOS = {
  chatgpt: 'https://openai.com/apple-icon.png',
  claude: 'https://claude.ai/apple-touch-icon.png',
  higgsfield: 'https://higgsfield.ai/icon.png',
  youtube: 'https://www.youtube.com/img/favicon_144.png',
  netflix: 'https://assets.nflxext.com/us/ffe/siteui/common/icons/nficon2016.png',
  spotify: 'https://www.scdn.co/i/_global/touch-icon-144.png',
  suno: 'https://suno.com/apple-touch-icon.png',
  canva: 'https://static.canva.com/static/images/apple-touch-120x120-1.png',
  google: 'https://www.gstatic.com/images/branding/product/2x/googleg_96dp.png',
  apple: 'https://www.apple.com/apple-touch-icon.png',
  keells: 'https://www.keellssuper.com/keellslogo.png',
  foodcity: 'https://cargillsceylon.com/wp-content/uploads/2023/08/cropped-favicon-2-192x192.png',
  glomark: 'https://glomark.lk/build/images/favicon.5be9e5c2.png',
  pickme: 'https://pickme.lk/wp-content/uploads/2024/08/Favicon.png',
  slt: 'https://www.slt.lk/favicon.svg',
};
