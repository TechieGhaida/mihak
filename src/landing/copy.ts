import { BRAND } from "../brand";
import type { Lang } from "../ui/text";

const en = {
  open: "Open the demo",
  tour: "Walk me through it",
  menu: { how: "How it decides", proof: "Evidence", limits: "Limits" },
  h1: `${BRAND.name} finds what a policy change would break, before your ERP runs it.`,
  incoming: "A memo changes one approval rule",
  sentence: { a: "The finance manager", scope: "of the branch", b: "must approve every purchase above SAR", end: "." },
  scopeOff: "Any branch may sign when the local one cannot",
  hint: "Drag the amount, or click “of the branch” to strike it out. Each ball is a real result from the engine.",
  amountLabel: "Amount in the rule, SAR",
  scopeLabel: "Limit the rule to the requester’s own branch",
  verdict: {
    stuck: (n: number, of: number) => [`${n}`, `of ${of} past requests would never finish.`],
    breaks: (n: number, id: string) => [`${n}`, `would skip a mandatory control, ${id}.`],
    fine: ["0", "requests stuck, and no mandatory control broken."],
  },
  sample: "A fictional company with synthetic data. The results are computed in your browser by the real engine.",
  field: {
    lang: "en" as Lang,
    above: (n: string) => `Above ${n}`, upTo: (n: string) => `Up to ${n}`, between: (a: string, b: string) => `${a} to ${b}`,
    describe: (n: number, stuck: number, breaks: number) => `${n} distinct cases. ${stuck} can never finish, ${breaks} break a control. Use the arrow keys to read one.`,
    asks: (who: string, what: string, how: string) => `${who} asks for ${what}, ${how.toLowerCase()} SAR`,
    why: { no_approver: "nobody holds this role here", self_only: "is the requester", same_person: "already signed", dead_end: "may already have signed" } as Record<string, string>,
    never: "Never finishes", finishes: "Finishes", breaks: (id: string) => `Breaks ${id}`,
  },
  legend: { same: "As today", moved: "New route", stuck: "Never finishes", breaks: "Breaks a control" },
  cases: (n: number) => `${n} distinct cases`,
  casesTitle: (n: number) => `${n} distinct cases. Every one checked.`,
  flows: "Requests move freely.",
  valid: {
    title: "On paper, nothing is wrong with it.",
    text: "Every field is filled in. Every role exists. It still strands purchases, and in each branch the reason is different.",
    stuck: "stuck",
    reason: {
      no_approver: "Nobody in this branch is a finance manager.",
      self_only: "The finance manager made the request.",
      same_person: "One person holds both roles, and may sign only once.",
    } as Record<string, string>,
  },
  how: {
    title: "How it decides",
    steps: [
      { sum: (p: number, k: number, r: number) => `${p} × ${k} × ${r}`, title: "Fold endless requests into cases", text: (n: number) => `Between two limits, every amount is treated alike. So all the requests this model can describe come down to ${n} distinct cases: who asks, for what, in which range. Each one is checked. None is sampled.` },
      { title: "Follow every order of signing", text: () => "Any eligible person might sign first. Rulesight follows each order, so it also catches a request that finishes on a good day and gets stuck on a bad one." },
      { title: "Hold the result against the controls", text: () => "Mandatory controls sit in a separate file with their own owner. No edit to the policy can touch them. If authority to sign for another branch is not on record, the answer is unknown, never yes." },
      { title: "Give the repair the same test", text: () => "A repair counts as verified only when it clears every failing case, harms no other, and relies only on recorded authority." },
    ],
    stat: { stuck: "past requests stuck", controls: "mandatory controls", fixed: "stuck after the repair" },
    relies: (who: string) => `Relies on recorded authority: ${who}`,
  },
  gate: {
    title: "Nothing gets stuck. It still cannot go live.",
    text: "Three edits that look harmless. Every request finishes, and the release is refused.",
    edit: { ceo: "Remove the chief executive’s rule", raise: "Raise finance’s limit to SAR 200,000", self: "Let the system accept self-approval" },
    finishes: "Requests stuck", verdict: "Release", refused: "Refused", broken: "Broken", kept: "Kept",
  },
  tool: {
    title: "From memo to release",
    steps: [
      ["Write the change", "Paste a plainly worded memo in Arabic or English, or edit the rules."],
      ["Fix what breaks", "See each problem, its cause, and the repairs that passed."],
      ["Name deputies", "Find out whose leave would stop work, and who may stand in."],
      ["Check open requests", "Decide which finish on the old policy and which move."],
      ["Release", "Someone other than the author approves it. The evidence is recorded."],
    ],
    alt: `The ${BRAND.name} workspace testing the memo, with stuck requests in red`,
  },
  versus: {
    title: "Your ERP runs the rule. Rulesight questions it.".replace("Rulesight", BRAND.name),
    erp: "Workflow configuration asks", us: `${BRAND.name} asks`,
    rows: [
      ["Is the rule filled in correctly?", "Can every request it touches still finish?"],
      ["Who signs this request?", "Who could sign it, in any order, and are they allowed to?"],
      ["What is the rule now?", "What would it have done to last year’s requests?"],
      ["Has the change been saved?", "Who accepted it, and on what evidence?"],
    ],
    note: `${BRAND.name} does not replace an ERP or route live requests. It tests the policy before the ERP receives it. This demo is not connected to an ERP.`,
  },
  proof: {
    title: "Checked by something built to disagree.",
    rows: [
      ["74,206", "random requests, judged twice", "Once by the engine and once by a separate program that simply tries every order of signing. They cover 1,500 made-up companies. The two never disagreed."],
      ["45", "deliberate faults put into the engine", "The tests caught 43. The other two were shown to change no result, because another check repeats them."],
      ["575", "verified repairs, judged again", "The separate program found no repair that missed its problem or harmed another case, across 500 made-up companies."],
    ],
    note: "Every release carries a fingerprint of the policy, controls, company, requests and date. If one of them changes, the approval no longer counts. All of this is strong evidence, not a formal proof.",
    links: { method: "How it was tested", architecture: "Architecture", source: "Source code" },
  },
  limits: {
    title: "What this demo does not do",
    now: ["It works on one fictional company. No real organisation has used it.", "It understands rules of the form “this role signs above this amount”, by branch and category. Budgets, conditions and other currencies are outside the model.", "The demo has no sign-in, so it shows separation of duties but cannot enforce it.", "Its controls are examples. Passing them is not compliance with any law or standard."],
    nextTitle: "In a separate edition, not published here",
    next: ["Your own company, imported from Excel or CSV, with checks on what is missing or contradictory", "Accounts, separate reviewers, an assessment of the policy already in force, and reports", "A read-only ERPNext connection. Tested on one local ERPNext 16 site with a synthetic company, never on a customer’s system"],
  },
  end: { title: "Bring a sentence. Try to break it.", contact: "Contact on GitHub" },
  foot: "Fictional company in Riyadh, Jeddah and Dammam, with synthetic data. Not connected to a live ERP.",
};

const ar: typeof en = {
  open: "افتح النسخة التجريبية",
  tour: "اشرح لي بمثال",
  menu: { how: "كيف يحكم", proof: "الدليل", limits: "الحدود" },
  h1: `${BRAND.ar} تكشف ما سيعطّله تغيير السياسة، قبل أن يطبّقه نظام الـ ERP.`,
  incoming: "تعميم يغيّر قاعدة اعتماد واحدة",
  sentence: { a: "يعتمد المدير المالي", scope: "للفرع", b: "كل طلب شراء فوق", end: "ريال." },
  scopeOff: "يوقّع أي فرع إذا تعذّر التوقيع محليًا",
  hint: "اسحب المبلغ، أو اضغط «للفرع» لشطبها. كل كرة نتيجة فعلية من المحرك.",
  amountLabel: "المبلغ في القاعدة، بالريال",
  scopeLabel: "حصر القاعدة في فرع صاحب الطلب",
  verdict: {
    stuck: (n, of) => [`${n}`, `من ${of} طلبًا سابقًا لن تكتمل أبدًا.`],
    breaks: (n, id) => [`${n}`, `من الطلبات تتجاوز ضابطًا إلزاميًا، ${id}.`],
    fine: ["0", "لا طلب يتوقف، ولا ضابط إلزامي يُخالَف."],
  },
  sample: "شركة افتراضية وبيانات تجريبية. النتائج يحسبها المحرك الفعلي داخل متصفحك.",
  field: {
    lang: "ar",
    above: (n) => `فوق ${n}`, upTo: (n) => `حتى ${n}`, between: (a, b) => `${a} إلى ${b}`,
    describe: (n, stuck, breaks) => `عدد الحالات المختلفة ${n}. منها ${stuck} لا تكتمل أبدًا، و${breaks} تخالف ضابطًا. استخدم الأسهم لقراءة أي حالة.`,
    asks: (who, what, how) => `${who}، يطلب ${what}، ${how} ريال`,
    why: { no_approver: "لا أحد يحمل هذا الدور هنا", self_only: "هو صاحب الطلب", same_person: "سبق أن وقّع", dead_end: "قد يكون وقّع من قبل" },
    never: "لا يكتمل أبدًا", finishes: "يكتمل", breaks: (id) => `يخالف ${id}`,
  },
  legend: { same: "كما هو اليوم", moved: "مسار جديد", stuck: "لا يكتمل أبدًا", breaks: "يخالف ضابطًا" },
  cases: (n) => `عدد الحالات المختلفة: ${n}`,
  casesTitle: (n) => `${n} حالة مختلفة. فُحصت كلها.`,
  flows: "الطلبات تسير بلا توقف.",
  valid: {
    title: "على الورق، لا خطأ فيها.",
    text: "كل الحقول معبأة، وكل الأدوار موجودة. ومع ذلك توقف مشتريات، ولكل فرع سبب مختلف.",
    stuck: "طلبًا متوقفًا",
    reason: {
      no_approver: "لا يوجد مدير مالي في هذا الفرع.",
      self_only: "المدير المالي هو صاحب الطلب.",
      same_person: "شخص واحد يحمل الدورين، ولا يحق له التوقيع إلا مرة.",
    },
  },
  how: {
    title: "كيف تحكم Rulesight",
    steps: [
      { sum: (p, k, r) => `${p} × ${k} × ${r}`, title: "طيّ الطلبات في حالات محدودة", text: (n) => `كل المبالغ الواقعة بين حدّين تُعامل المعاملة نفسها. لذلك تُختصر كل الطلبات التي يصفها النموذج في ${n} حالة مختلفة: من يطلب، وماذا، وفي أي نطاق. تُفحص كلها، لا عينة منها.` },
      { title: "تتبّع كل ترتيب للتوقيع", text: () => "قد يوقّع أي شخص مؤهل أولًا. تتبع Rulesight كل ترتيب ممكن، فتكشف أيضًا الطلب الذي يكتمل في يوم ويتوقف في يوم آخر." },
      { title: "عرض النتيجة على الضوابط", text: () => "الضوابط الإلزامية في ملف مستقل له مسؤول، ولا يصل إليها أي تعديل في السياسة. وإذا لم تكن صلاحية التوقيع لفرع آخر مسجلة، فالجواب «غير معروف»، وليس «نعم»." },
      { title: "إخضاع الحل للاختبار نفسه", text: () => "لا يُعد الحل مؤكدًا إلا إذا عالج كل الحالات المتعطلة، ولم يضر غيرها، ولم يعتمد إلا على صلاحيات مسجلة." },
    ],
    stat: { stuck: "طلبًا سابقًا يتوقف", controls: "ضوابط إلزامية", fixed: "يتوقف بعد الحل" },
    relies: (who) => `يعتمد على صلاحيات مسجلة: ${who}`,
  },
  gate: {
    title: "لا شيء يتوقف، ومع ذلك لن تُنشر.",
    text: "ثلاثة تعديلات تبدو بسيطة. كل طلب يكتمل، والنشر مرفوض.",
    edit: { ceo: "حذف قاعدة الرئيس التنفيذي", raise: "رفع حد المالية إلى 200,000 ريال", self: "السماح للنظام بقبول اعتماد الشخص لطلبه" },
    finishes: "الطلبات المتوقفة", verdict: "النشر", refused: "مرفوض", broken: "مُخالَف", kept: "محفوظ",
  },
  tool: {
    title: "من التعميم إلى النشر",
    steps: [
      ["اكتب التغيير", "ألصق تعميمًا واضح الصياغة بالعربية أو الإنجليزية، أو عدّل القواعد."],
      ["أصلح ما يتعطل", "اعرف كل مشكلة وسببها، والحلول التي اجتازت الفحص."],
      ["عيّن النواب", "اعرف من توقف إجازته العمل، ومن يحق له أن ينوب عنه."],
      ["راجع الطلبات المفتوحة", "قرر أيها يكمل على السياسة القديمة وأيها ينتقل."],
      ["انشر", "يعتمد النشر شخص غير الذي كتب التغيير، ويُسجَّل الدليل."],
    ],
    alt: `مساحة عمل ${BRAND.ar} وهي تختبر التعميم، والطلبات المتوقفة بالأحمر`,
  },
  versus: {
    title: "نظامك ينفّذ القاعدة. وRulesight تسائلها.",
    erp: "إعداد مسار العمل يسأل", us: `${BRAND.ar} تسأل`,
    rows: [
      ["هل القاعدة معبأة بشكل صحيح؟", "هل يستطيع كل طلب تمسّه أن يكتمل؟"],
      ["من يوقّع هذا الطلب؟", "من قد يوقّعه، بأي ترتيب، وهل يحق له ذلك؟"],
      ["ما القاعدة الآن؟", "ماذا كانت ستفعل بطلبات العام الماضي؟"],
      ["هل حُفظ التغيير؟", "من قبله، وعلى أي دليل؟"],
    ],
    note: `لا تحل ${BRAND.ar} محل نظام الـ ERP، ولا توجّه الطلبات الفعلية. هي تختبر السياسة قبل أن تصل إلى النظام. وهذه النسخة التجريبية غير مربوطة بأي نظام.`,
  },
  proof: {
    title: "فحصها برنامج بُني ليخالفها.",
    rows: [
      ["74,206", "طلبات عشوائية، حُكم عليها مرتين", "مرة بالمحرك، ومرة ببرنامج مستقل يجرّب كل ترتيب للتوقيع. تغطي 1,500 شركة مولّدة عشوائيًا، ولم يختلف الحكمان في أي طلب."],
      ["45", "خللًا متعمدًا وُضع في المحرك", "كشفت الاختبارات 43 منها. والاثنان الباقيان ثبت أنهما لا يغيّران أي نتيجة، لأن فحصًا آخر يكررهما."],
      ["575", "حلًا مؤكدًا، أُعيد الحكم عليها", "لم يجد البرنامج المستقل حلًا أخفق في معالجة مشكلته أو أضر بحالة أخرى، في 500 شركة مولّدة عشوائيًا."],
    ],
    note: "يحمل كل إصدار بصمة للسياسة والضوابط والشركة والطلبات والتاريخ. إذا تغيّر أي منها سقط الاعتماد. وكل هذا دليل قوي، وليس برهانًا رياضيًا.",
    links: { method: "كيف اختُبرت", architecture: "البنية التقنية", source: "الشيفرة المصدرية" },
  },
  limits: {
    title: "ما لا تفعله هذه النسخة",
    now: ["تعمل على شركة افتراضية واحدة، ولم تستخدمها أي جهة فعلية.", "تفهم القواعد من نوع «هذا الدور يوقّع فوق هذا المبلغ»، حسب الفرع والفئة. الميزانيات والشروط والعملات الأخرى خارج النموذج.", "لا يوجد تسجيل دخول في النسخة التجريبية، فهي توضح فصل المهام ولا تفرضه.", "الضوابط أمثلة، واجتيازها لا يعني الالتزام بأي نظام أو معيار."],
    nextTitle: "في نسخة منفصلة غير منشورة هنا",
    next: ["بيانات شركتك من Excel أو CSV، مع كشف الناقص والمتعارض", "حسابات ومراجعون مستقلون، وتقييم للسياسة السارية، وتقارير", "ربط بنظام ERPNext للقراءة فقط. اختُبر على موقع محلي واحد بإصدار ERPNext 16 وشركة مصطنعة، ولم يُختبر على نظام أي عميل"],
  },
  end: { title: "هات جملة، وجرّب أن تكسرها.", contact: "تواصل عبر GitHub" },
  foot: "شركة افتراضية في الرياض وجدة والدمام، وبيانات تجريبية، وغير مربوطة بنظام ERP فعلي.",
};

export type Copy = typeof en;
export type FieldCopy = Copy["field"];
export const COPY: Record<Lang, Copy> = { en, ar };
