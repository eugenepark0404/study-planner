"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { localDay } from "@/lib/dates";
import { storedUserId, supabase } from "@/lib/supabase";
import { useVoca } from "@/lib/useVoca";
import { batch, cardsOf, isDue, isKnown, isSettled, isTodays, needsClue, type Card, type Day, type Word } from "@/lib/voca";
import Login from "./Login";

const shuffle = <T,>(list: T[]) =>
  list.map((v) => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

/** `first`: shown with its meaning before it is asked. */
type Turn = Card & { first?: boolean };
type Queue = { cards: Turn[]; total: number; turn: number; reverse: boolean };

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
  const { progress, judge: mark, clue } = useVoca(db);
  const [open, setOpen] = useState<number | null>(null);
  const [hide, setHide] = useState(false);
  const [queue, setQueue] = useState<Queue | null>(null);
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
  const study = (cards: Card[], reverse = false) => {
    enter(open);
    const turns = shuffle(cards).map((c) => ({ ...c, first: !progress[c.id] }));
    setQueue({ cards: turns, total: cards.length, turn: 0, reverse });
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
    const next = (done: boolean) =>
      setQueue({ ...queue, turn: queue.turn + 1, cards: done ? rest : [...rest.slice(0, 5), { ...card, first: false }, ...rest.slice(5)] });
    const judge = (known: boolean) => {
      // Finding the English word is harder, so missing it does not undo knowing the meaning.
      if (!queue.reverse) mark(card.id, known);
      next(known);
    };
    const seen = progress[card.id];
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
        <Flash
          key={queue.turn}
          word={card.word}
          first={card.first}
          reverse={queue.reverse}
          clue={needsClue(seen) ? (seen.c ?? "") : undefined}
          onClue={(text) => clue(card.id, text)}
          onNext={() => next(false)}
          onAnswer={judge}
        />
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
          <button className="primary" onClick={() => study(left.length ? left.slice(0, batch(progress)) : cards)}>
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
  const fresh = all.filter((c) => !progress[c.id]).slice(0, batch(progress));
  const todays = all.filter((c) => isTodays(progress, c.id, today));
  const settled = all.filter((c) => isSettled(progress, c.id));
  return (
    <main className="voca">
      <header>
        <h1>해커스 보카</h1>
        <span>
          {all.filter((c) => isKnown(progress, c.id)).length} / {all.length}
        </span>
      </header>
      {due.length > 0 ? (
        <button className="primary" onClick={() => study(due)}>
          복습 {due.length}개
        </button>
      ) : (
        <>
          {fresh.length > 0 && (
            <button className="primary" onClick={() => study(fresh)}>
              새 단어 {fresh.length}개
            </button>
          )}
          {todays.length > 0 && (
            <button className="voca-more" onClick={() => study(todays)}>
              오늘 외운 단어 {todays.length}개 시험
            </button>
          )}
          {settled.length > 0 && (
            <button className="voca-more" onClick={() => study(shuffle(settled).slice(0, 20), true)}>
              뜻 보고 영어 말하기
            </button>
          )}
        </>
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

function say(text: string) {
  if (!("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

type FlashProps = {
  word: Word;
  first?: boolean;
  /** Asks for the English word. */
  reverse: boolean;
  /** undefined: this word needs none. */
  clue?: string;
  onClue: (text: string) => void;
  onNext: () => void;
  onAnswer: (known: boolean) => void;
};
function Flash({ word, first, reverse, clue, onClue, onNext, onAnswer }: FlashProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(clue ?? "");
  // A new word is heard as well as seen.
  useEffect(() => {
    if (first) say(word.w);
  }, [first, word]);
  const answer = (known: boolean) => {
    if (clue !== undefined && text.trim() !== clue) onClue(text.trim());
    onAnswer(known);
  };
  return (
    <>
      <div className="voca-card">
        {(!reverse || open) && (
          <>
            <h2 lang="en">{word.w}</h2>
            {"speechSynthesis" in window && (
              <button className="quiet" onClick={() => say(word.w)}>
                발음
              </button>
            )}
          </>
        )}
        {(reverse || open || first) && <Meaning word={word} />}
        {open && clue !== undefined && (
          <textarea aria-label="연상 메모" placeholder="연상 메모" rows={2} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
        )}
      </div>
      <div className="voca-answer">
        {first ? (
          <button className="primary" onClick={onNext}>
            다음
          </button>
        ) : open ? (
          <>
            <button className="danger" onClick={() => answer(false)}>
              모름
            </button>
            <button className="primary" onClick={() => answer(true)}>
              알아요
            </button>
          </>
        ) : (
          <button className="primary" onClick={() => setOpen(true)}>
            {reverse ? "단어 보기" : "뜻 보기"}
          </button>
        )}
      </div>
    </>
  );
}
