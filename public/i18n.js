(() => {
  const catalogs = {
    en: {
      brand: "Hiking Adventure",
      title: "Hiking Adventure",
      language: "Language",
      level: "Lv {n}",
      walk: "Sample walk",
      walking: "Walking…",
      gps: "Use my GPS",
      gpsOn: "GPS on",
      places: "Places",
      book: "Handbook",
      ranks: "Ranks",
      fragments: "Fragments",
      close: "Close",
      reset: "Reset demo",
      confirmReset: "Clear this browser's fog, check-ins, notes, and finished areas?",
      fragmentsHelp: "Hong Kong Island is split into neighbourhood squares from OpenStreetMap. Finish one for 200 XP.",
      areaComplete: "{name} is complete. +200 XP",
      cityProgress: "Hong Kong demo {percent}",
      footprint: "{n} footprint cells",
      fragmentProgress: "{name} {percent}",
      placesTitle: "HikingPlaces",
      placesHelp: "A place appears when you are within 400 m. Walk up to it to check in.",
      checked: "Checked in",
      locked: "Not checked in",
      hidden: "Still hidden",
      bookTitle: "HikingBook",
      bookHelp: "Tips from other explorers appear after you check in. You can leave your own note.",
      yourNote: "Your note",
      saveNote: "Save note",
      savedNote: "Note saved on this browser.",
      noTip: "No sample tip for this place.",
      ranksTitle: "Leaderboard",
      ranksHelp: "Your score is from this browser. The other two explorers are samples.",
      you: "You",
      sampleA: "Sample explorer Shan",
      sampleB: "Sample explorer Hai",
      xp: "{n} XP",
      badgeFirst: "First check-in",
      badgeFog: "Fog walker",
      badgeArea: "First area",
      badges: "Badges",
      noneYet: "None yet",
      gpsDenied: "This browser did not share a location. The sample walk still opens the map.",
      gpsNeed: "GPS is not available in this browser.",
      gpsWeak: "GPS is {n} m off. The map waits until the fix is 50 m or better.",
      checkedIn: "Checked in: {name}",
      mapCredit: "Map and places © OpenStreetMap contributors",
      kindPeak: "Peak",
      kindAttraction: "Place",
    },
    "zh-Hant": {
      brand: "遠足歷險",
      title: "遠足歷險",
      language: "語言",
      level: "Lv {n}",
      walk: "示範路線",
      walking: "行走中…",
      gps: "用我的 GPS",
      gpsOn: "GPS 開啟",
      places: "地點",
      book: "手冊",
      ranks: "排行",
      fragments: "城市碎片",
      close: "關閉",
      reset: "重置示範",
      confirmReset: "清除這個瀏覽器上的迷霧、打卡、筆記和已完成的碎片？",
      fragmentsHelp: "香港島按 OpenStreetMap 的附近地名分成約 1.3 公里的碎片。走完一塊得 200 XP。",
      areaComplete: "{name} 已走完，+200 XP",
      cityProgress: "香港示範 {percent}",
      footprint: "足跡 {n} 格",
      fragmentProgress: "{name} {percent}",
      placesTitle: "神秘地點 HikingPlaces",
      placesHelp: "走近 400 米內，地點才會出現在地圖上。走到跟前即可打卡。",
      checked: "已打卡",
      locked: "未打卡",
      hidden: "尚未發現",
      bookTitle: "神秘手冊 HikingBook",
      bookHelp: "打卡後可以看其他探險者的提示，也可以留下自己的筆記。",
      yourNote: "你的筆記",
      saveNote: "儲存筆記",
      savedNote: "筆記已存在這個瀏覽器。",
      noTip: "這個地點沒有示範提示。",
      ranksTitle: "排行榜",
      ranksHelp: "你的分數來自此瀏覽器。另外兩位是示範探險者。",
      you: "你",
      sampleA: "示範探險者 阿山",
      sampleB: "示範探險者 阿海",
      xp: "{n} XP",
      badgeFirst: "第一次打卡",
      badgeFog: "開圖行者",
      badgeArea: "第一塊碎片",
      badges: "徽章",
      noneYet: "還沒有",
      gpsDenied: "這個瀏覽器沒有分享位置。示範路線仍然可以開圖。",
      gpsNeed: "這個瀏覽器沒有 GPS。",
      gpsWeak: "定位偏了 {n} 米。準到 50 米以內才會開圖。",
      checkedIn: "已打卡：{name}",
      mapCredit: "地圖與地點 © OpenStreetMap 貢獻者",
      kindPeak: "山峰",
      kindAttraction: "景點",
    },
  };

  const storageKey = "mystery-hike-locale";

  function detectLocale() {
    const saved = localStorage.getItem(storageKey);
    if (catalogs[saved]) return saved;
    return navigator.language?.toLowerCase().startsWith("zh") ? "zh-Hant" : "en";
  }

  let locale = detectLocale();

  function translate(key, vars = {}) {
    const template = catalogs[locale][key] ?? catalogs.en[key] ?? key;
    return template.replace(/\{(\w+)\}/g, (_, name) => (vars[name] == null ? "" : String(vars[name])));
  }

  function applyDom() {
    document.documentElement.lang = locale;
    const titleKey = document.documentElement.dataset.i18nTitle;
    if (titleKey) document.title = translate(titleKey);
    document.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = translate(node.dataset.i18n);
    });
    const switcher = document.querySelector(".lang");
    if (switcher) switcher.setAttribute("aria-label", translate("language"));
    document.querySelectorAll("[data-locale]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.locale === locale));
    });
  }

  function setLocale(next) {
    if (!catalogs[next] || next === locale) return;
    locale = next;
    localStorage.setItem(storageKey, locale);
    applyDom();
    window.dispatchEvent(new Event("localechange"));
  }

  document.querySelectorAll("[data-locale]").forEach((button) => {
    button.addEventListener("click", () => setLocale(button.dataset.locale));
  });

  applyDom();

  window.i18n = {
    t: translate,
    setLocale,
    get locale() {
      return locale;
    },
  };
})();
