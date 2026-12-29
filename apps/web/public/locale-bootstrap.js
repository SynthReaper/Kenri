(() => {
  try {
    var k = "kenri:locale";
    var d = { en: "ltr", hi: "ltr", bn: "ltr", ta: "ltr", es: "ltr", ar: "rtl", ur: "rtl" };
    var v = (localStorage.getItem(k) || "").trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(d, v)) {
      document.documentElement.lang = v;
      document.documentElement.dir = d[v];
    }
  } catch (_) {}
})();
