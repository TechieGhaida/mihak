import { useEffect, useRef, useState } from "react";
import { story } from "../scene/data";
import type { River } from "../scene/river";
import { BEATS, shot, stopped } from "../scene/shots";
import { num, TEXT, type Lang } from "./text";

const COPY = {
  en: {
    headline: "One sentence can stop a company.",
    sub: "Mihak tests a change to your purchase approval policy against every possible request, before it takes effect.",
    open: "Open the tool",
    example: "Walk me through it",
    flow: (n: number) => `Every line is a purchase request. ${n} of them, one year of work.`,
    flowSub: "The higher the line, the larger the amount. Today they all reach the end.",
    memoFrom: "Then a memo goes out",
    memo: (n: string) => `“The finance manager of the branch must approve every purchase above SAR ${n}.”`,
    halt: "requests will never finish.",
    haltSub: "The limit came down, and the people it depends on were not there. Nobody has noticed yet.",
    why: "Three branches, three different reasons",
    reason: { no_approver: "There is no finance manager here.", self_only: "The finance manager made the request.", same_person: "One person would have to sign twice.", unguarded: "Nobody has to approve." },
    count: (n: number) => `${n} stopped`,
    mend: "Mihak finds this before the memo is sent.",
    mendSub: (n: number) => `It suggests a fix, then checks that fix just as hard. ${n} requests stay blocked.`,
    howTitle: "From memo to release in five steps",
    how: [
      ["Write the change", "Paste the memo in Arabic or English, or drag a limit on the chart."],
      ["Fix what breaks", "Every kind of request is checked, not a sample. Pick from fixes that passed the same check."],
      ["Name deputies", "See what stops when an approver goes on leave, and who can safely step in."],
      ["Check open requests", "Decide whether each one finishes on the old policy or moves to the new one."],
      ["Release", "Someone other than the author approves it, and the version is recorded."],
    ],
    whoTitle: "Questions it answers",
    who: [
      ["Finance and internal audit", "Can anyone approve their own purchase after this change?"],
      ["ERP and systems teams", "Will this setting block live requests on Sunday morning?"],
      ["HR and operations", "What stops if this manager goes on leave tomorrow?"],
    ],
    endTitle: "Try to break a policy yourself.",
    note: "This demonstration uses a fictional company with synthetic data. It is not connected to a live ERP.",
  },
  ar: {
    headline: "جملة واحدة قد توقف شركة كاملة.",
    sub: "«محك» يختبر أي تغيير في سياسة اعتماد المشتريات على كل طلب ممكن، قبل أن يبدأ تطبيقه.",
    open: "افتح الأداة",
    example: "اشرح لي بمثال",
    flow: (n: number) => `كل خط هنا طلب شراء. عددها ${n}، وهي عمل سنة كاملة.`,
    flowSub: "كلما ارتفع الخط زادت قيمة الطلب. واليوم تصل كلها إلى النهاية.",
    memoFrom: "ثم صدر تعميم",
    memo: (n: string) => `«يُشترط اعتماد المدير المالي للفرع على كل طلب شراء تتجاوز قيمته ${n} ريال.»`,
    halt: "طلبًا لن يكتمل أبدًا.",
    haltSub: "انخفض الحد، والأشخاص الذين يعتمد عليهم غير موجودين. ولم ينتبه أحد بعد.",
    why: "ثلاثة فروع، ولكل فرع سبب مختلف",
    reason: { no_approver: "لا يوجد مدير مالي في هذا الفرع.", self_only: "المدير المالي هو صاحب الطلب.", same_person: "على شخص واحد أن يوقّع مرتين.", unguarded: "لا يُشترط اعتماد أحد." },
    count: (n: number) => `المتوقف: ${n}`,
    mend: "«محك» يكتشف هذا قبل إرسال التعميم.",
    mendSub: (n: number) => `يقترح حلًا، ثم يفحص الحل بالدقة نفسها. الطلبات التي بقيت متوقفة: ${n}.`,
    howTitle: "من التعميم إلى النشر في خمس خطوات",
    how: [
      ["اكتب التغيير", "ألصق التعميم بالعربية أو الإنجليزية، أو اسحب الحد على الرسم."],
      ["أصلح ما يتعطل", "تُفحص كل أنواع الطلبات، لا عينة منها. اختر من حلول اجتازت الفحص نفسه."],
      ["عيّن النواب", "اعرف ما يتوقف عند إجازة أي معتمِد، ومن يستطيع أن ينوب عنه."],
      ["راجع الطلبات المفتوحة", "قرر لكل طلب: يكمل على السياسة القديمة أم ينتقل إلى الجديدة."],
      ["انشر", "يعتمد النشر شخص غير الذي كتبه، وتُسجَّل النسخة."],
    ],
    whoTitle: "أسئلة يجيب عنها",
    who: [
      ["المالية والمراجعة الداخلية", "هل يستطيع أحد أن يعتمد مشترياته بنفسه بعد هذا التغيير؟"],
      ["فرق الـ ERP والأنظمة", "هل سيوقف هذا الإعداد طلبات قائمة صباح الأحد؟"],
      ["الموارد البشرية والعمليات", "ماذا يتوقف لو أخذ هذا المدير إجازة غدًا؟"],
    ],
    endTitle: "جرّب أن تكسر سياسة بنفسك.",
    note: "يستخدم هذا العرض شركة افتراضية وبيانات تجريبية، وهو غير مربوط بنظام ERP فعلي.",
  },
};

interface Props { lang: Lang; onOpen: () => void; onExample: () => void }

export function Landing({ lang, onOpen, onExample }: Props) {
  const c = COPY[lang];
  const t = TEXT[lang];
  const tale = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tally = useRef<HTMLElement>(null);
  const [plain, setPlain] = useState(false);

  useEffect(() => {
    const el = tale.current!;
    const beats = [...el.querySelectorAll<HTMLElement>(".beat > div")];
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let river: River | null = null;
    let gone = false;
    let frame = 0;
    let at = -1;
    let sway: [number, number] = [0, 0];
    const aim: [number, number] = [0, 0];

    // The page is readable before the 3D code arrives, and stays readable if WebGL is missing.
    void import("../scene/river").then(({ createRiver }) => {
      if (gone) return;
      try {
        river = createRiver(canvas.current!, story, { mirrored: lang === "ar" });
        size();
      } catch { setPlain(true); }
    });
    const size = () => river?.resize(canvas.current!.clientWidth, canvas.current!.clientHeight);
    const point = (e: PointerEvent) => { aim[0] = e.clientX / innerWidth - 0.5; aim[1] = e.clientY / innerHeight - 0.5; };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const box = el.getBoundingClientRect();
      document.body.classList.toggle("past-tale", box.bottom < 70);
      if (box.bottom < 0) return;
      const goal = Math.min(BEATS - 1, Math.max(0, (-box.top / (box.height - innerHeight)) * (BEATS - 1)));
      at = at < 0 || calm ? goal : at + (goal - at) * 0.09;
      beats.forEach((b, i) => {
        const away = Math.abs(goal - i);
        b.style.opacity = String(Math.min(1, Math.max(0, (0.52 - away) / 0.16)));
        b.style.visibility = away > 0.52 ? "hidden" : "visible";
      });
      if (tally.current) tally.current.textContent = String(goal >= 3 ? story.blocked : stopped(at, story.blocked));
      if (!calm) sway = [sway[0] + (aim[0] - sway[0]) * 0.05, sway[1] + (aim[1] - sway[1]) * 0.05];
      river?.draw(shot(at), calm ? 0 : now / 1000, sway);
    };
    frame = requestAnimationFrame(tick);
    addEventListener("resize", size);
    addEventListener("pointermove", point);
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      document.body.classList.remove("past-tale");
      removeEventListener("resize", size);
      removeEventListener("pointermove", point);
      river?.dispose();
    };
  }, [lang]);

  return (
    <main className="landing">
      <section className={plain ? "tale plain" : "tale"} ref={tale}>
        <div className="sky" aria-hidden="true"><canvas key={lang} ref={canvas} /></div>
        <div className="beat opener"><div>
          <h1>{c.headline}</h1>
          <div className="pitch">
            <p>{c.sub}</p>
            <div className="actions">
              <button type="button" className="gold" onClick={onOpen}>{c.open}</button>
              <button type="button" className="ghost" onClick={onExample}>{c.example}</button>
            </div>
          </div>
        </div></div>
        <div className="beat"><div><h2>{c.flow(story.total)}</h2><p>{c.flowSub}</p></div></div>
        <div className="beat memo-beat"><div><p>{c.memoFrom}</p><blockquote>{c.memo(num(story.limitAfter))}</blockquote></div></div>
        <div className="beat halt"><div><h2><strong ref={tally}>{story.blocked}</strong> {c.halt}</h2><p>{c.haltSub}</p></div></div>
        <div className="beat reasons"><div>
          <h2>{c.why}</h2>
          <ul>{story.branches.map((b) => <li key={b.id}><h3>{t.branch[b.id]}</h3><p>{c.reason[b.kind]}</p><b>{c.count(b.blocked)}</b></li>)}</ul>
        </div></div>
        <div className="beat mend"><div>
          <h2>{c.mend}</h2><p>{c.mendSub(story.blockedFixed)}</p>
          <div className="actions"><button type="button" className="gold" onClick={onOpen}>{c.open}</button></div>
        </div></div>
      </section>

      <section className="how">
        <h2>{c.howTitle}</h2>
        <ol>{c.how.map(([title, text], i) => <li key={title}><span aria-hidden="true">{i + 1}</span><h3>{title}</h3><p>{text}</p></li>)}</ol>
      </section>

      <section className="who">
        <h2>{c.whoTitle}</h2>
        <dl>{c.who.map(([who, q]) => <div key={who}><dt>{who}</dt><dd>{q}</dd></div>)}</dl>
      </section>

      <section className="end">
        <h2>{c.endTitle}</h2>
        <button type="button" className="gold" onClick={onOpen}>{c.open}</button>
        <p>{c.note}</p>
      </section>
    </main>
  );
}
