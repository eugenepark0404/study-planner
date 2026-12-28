"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { localDay } from "@/lib/dates";
import { storedUserId, supabase } from "@/lib/supabase";
import { answer, cardsOf, isDue, isKnown, type Card, type Day, type Progress, type Word } from "@/lib/voca";
import Login from "./Login";

const KEY = "voca-progress";
const shuffle = <T,>(list: T[]) =>
  list.map((v) => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
function stored(): Progress {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}

export default function Voca() {
  const [userId, setUserId] = useState<string | null>(storedUserId);
  useEffect(() => {
    const { data } = supabase!.auth.onAuthStateChange((_, session) => setUserId(session?.user.id ?? storedUserId()));
    return () => data.subscription.unsubscribe();
  }, []);
  return userId ? <Book key={userId} db={supabase!} /> : <Login db={supabase!} title="해커스 보카" path="/voca" />;
}

function Book({ db }: { db: SupabaseClient }) {
  const [days, setDays] = useState<Day[]>();
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState(stored);
  const [open, setOpen] = useState<number | null>(null);
  const [hide, setHide] = useState(false);
  const [queue, setQueue] = useState<{ cards: Card[]; total: number } | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let live = true;
    void (async () => {
      const { data } = await db.auth.getSession();
      const res = await fetch("/api/voca", { headers: { authorization: `Bearer ${data.session?.access_token ?? ""}` } });
      if (!res.ok) throw new Error(`voca ${res.status}`);
      const next = await res.json();
      if (live) setDays(next);
    })().catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [db, tries]);

  // The phone's back button closes a day or the cards instead of leaving.
  useEffect(() => {
    const back = () => {
      setQueue(null);
      setOpen((window.history.state as { voca?: number } | null)?.voca ?? null);
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const enter = (day: number | null) => {
    window.history.pushState({ voca: day }, "");
    window.scrollTo(0, 0);
  };
  const back = () => window.history.back();

  if (!days)
    return failed ? (
      <main className="voca">
        <p role="alert">불러오지 못했어요.</p>
        <button className="primary" onClick={() => { setFailed(false); setTries(tries + 1); }}>
          다시 시도
        </button>
      </main>
    ) : null;

  const today = localDay(new Date());
  const study = (cards: Card[]) => {
    enter(open);
    setQueue({ cards: shuffle(cards), total: cards.length });
  };

  if (queue) {
    const [card, ...rest] = queue.cards;
    if (!card)
      return (
        <main className="voca">
          <h1>{queue.total}개를 다 외웠어요</h1>
          <button className="primary" onClick={back}>
            돌아가기
          </button>
        </main>
      );
    const judge = (known: boolean) => {
      const next = answer(progress, card.id, known, today);
      setProgress(next);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {}
      setQueue({ ...queue, cards: known ? rest : [...rest.slice(0, 5), card, ...rest.slice(5)] });
    };
    return (
      <main className="voca">
        <header>
          <span>
            {queue.total - queue.cards.length} / {queue.total}
          </span>
          <button className="quiet" onClick={back}>
            그만하기
          </button>
        </header>
        <Flash key={`${card.id} ${queue.cards.length} ${progress[card.id]?.b}`} word={card.word} onAnswer={judge} />
      </main>
    );
  }

  const day = days.find((d) => d.day === open);
  if (day) {
    const cards = cardsOf(day);
    const left = cards.filter((c) => !isKnown(progress, c.id));
    return (
      <main className="voca">
        <header>
          <h1>Day {day.day}</h1>
          <button className="quiet" onClick={back}>
            목록
          </button>
        </header>
        <div className="voca-tools">
          <button className="primary" onClick={() => study(left.length ? left : cards)}>
            외우기
          </button>
          <button className="quiet" aria-pressed={hide} onClick={() => setHide(!hide)}>
            {hide ? "뜻 보이기" : "뜻 가리기"}
          </button>
          <span>
            {cards.length - left.length} / {cards.length}
          </span>
        </div>
        <ul>
          {day.words.map((w) => (
            <Row key={`${w.n} ${hide}`} word={w} hidden={hide} />
          ))}
        </ul>
      </main>
    );
  }

  const all = days.flatMap(cardsOf);
  const due = all.filter((c) => isDue(progress, c.id, today));
  return (
    <main className="voca">
      <header>
        <h1>해커스 보카</h1>
        <span>
          {all.filter((c) => isKnown(progress, c.id)).length} / {all.length}
        </span>
      </header>
      {due.length > 0 && (
        <button className="primary" onClick={() => study(due)}>
          복습 {due.length}개
        </button>
      )}
      <div className="voca-days">
        {days.map((d) => (
          <button key={d.day} aria-label={`Day ${d.day}`} onClick={() => { enter(d.day); setOpen(d.day); }}>
            <b>{d.day}</b>
            <progress value={cardsOf(d).filter((c) => isKnown(progress, c.id)).length} max={d.words.length} />
          </button>
        ))}
      </div>
    </main>
  );
}

function Meaning({ word }: { word: Word }) {
  return word.s.map((s, i) => (
    <div key={i} className="voca-sense">
      <p>
        {word.s.length > 1 && `${i + 1}. `}
        {s.k}
      </p>
      <p lang="en">
        {s.t.map(([t, exam], j) => (
          <span key={j}>
            {j > 0 && ", "}
            {exam ? <b>{t}</b> : t}
          </span>
        ))}
      </p>
    </div>
  ));
}

/** With meanings hidden, a tap shows this one. */
function Row({ word, hidden }: { word: Word; hidden: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <li>
      <h2 lang="en">{word.w}</h2>
      {hidden && !shown ? (
        <button className="quiet" aria-label={`${word.w} 뜻 보기`} onClick={() => setShown(true)}>
          뜻 보기
        </button>
      ) : (
        <Meaning word={word} />
      )}
    </li>
  );
}

function Flash({ word, onAnswer }: { word: Word; onAnswer: (known: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const speak = () => {
    const u = new SpeechSynthesisUtterance(word.w);
    u.lang = "en-US";
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  };
  return (
    <>
      <div className="voca-card">
        <h2 lang="en">{word.w}</h2>
        {"speechSynthesis" in window && (
          <button className="quiet" onClick={speak}>
            발음
          </button>
        )}
        {open && <Meaning word={word} />}
      </div>
      <div className="voca-answer">
        {open ? (
          <>
            <button className="danger" onClick={() => onAnswer(false)}>
              모름
            </button>
            <button className="primary" onClick={() => onAnswer(true)}>
              알아요
            </button>
          </>
        ) : (
          <button className="primary" onClick={() => setOpen(true)}>
            뜻 보기
          </button>
        )}
      </div>
    </>
  );
}
