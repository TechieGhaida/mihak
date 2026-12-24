/** The only place that holds the product name. Pages, reports and the command line read it from here. */
export const BRAND = {
  name: "Rulesight",
  ar: "Rulesight",
  line: { en: "Enterprise policy intelligence", ar: "ذكاء السياسات المؤسسية" },
  promise: { en: "Verify policies. Validate controls. Govern with confidence.", ar: "تحقّق من السياسات. اختبر الضوابط. احكم بثقة." },
  summary: "Test a change to an ERP approval policy on every distinct scenario the supported model contains, before it goes live.",
  /** Prefix of what the browser stores. */
  key: "rulesight",
  /** Published addresses. They keep the repository name until it is renamed. */
  site: "https://techieghaida.github.io/mihak/",
  repo: "https://github.com/TechieGhaida/mihak",
} as const;

/** The mark: a ring, the policy, with one gap in it and a case passing through. */
export const MARK = { box: "0 0 32 32", ring: "M26.2 9.4A12.2 12.2 0 1 0 26.2 22.6", dot: { cx: 27.4, cy: 16, r: 4.2 } };
