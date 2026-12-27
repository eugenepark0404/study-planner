"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { addDays, addMonths, dayTitle, isDay, localDay, monthGrid, monthTitle } from "@/lib/dates";
import type { Store } from "@/lib/store";
import { compareItems, newItem, type Item } from "@/lib/types";
import type { Session } from "@/lib/timer/calc";
import { isRange, rangeTitle, stepRange } from "@/lib/timer/ranges";
import { useChoice } from "@/lib/timer/useChoice";
import { useTimer, type Timer } from "@/lib/timer/useTimer";
import type { TimerStore } from "@/lib/timer/store";
import { useCompact } from "@/lib/useCompact";
import { usePlanner } from "@/lib/usePlanner";
import DayView from "./DayView";
import Home from "./Home";
import ItemDialog from "./ItemDialog";
import MonthView from "./MonthView";
import Notices from "./Notices";
import Scores from "./Scores";
import Phone from "./Phone";
import RunningTime from "./RunningTime";
import SessionDialog from "./SessionDialog";
import StatsView from "./StatsView";

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return now;
}

type Props = { store: Store; timer?: Timer; db?: SupabaseClient; onSettings?: () => void };

/** The planner with the study timer, which needs an account. */
export function TimedPlanner({ timers, ...props }: Omit<Props, "timer"> & { timers: TimerStore }) {
  return <Planner {...props} timer={useTimer(timers)} />;
}

const VIEWS = { home: "대시보드", day: "일간", stats: "통계", scores: "성적", phone: "타이머", notices: "알림" };
type View = keyof typeof VIEWS;

export default function Planner({ store, timer, db, onSettings }: Props) {
  const params = useSearchParams();
  const now = useNow();
  const today = localDay(now);
  const compact = useCompact();
  const choice = useChoice(timer);
  const views: View[] = compact ? (timer ? ["phone", "scores", "notices"] : ["day"]) : timer ? ["home", "day", "stats", "scores"] : ["home", "day"];
  const view = views.find((v) => v === params.get("view")) ?? views[0];
  const stats = view === "stats" || view === "phone";
  const requestedRange = params.get("range");
  const range = isRange(requestedRange) ? requestedRange : compact ? "day" : "week";
  const requested = params.get("date");
  const date = isDay(requested) ? requested : today;

  const days = useMemo(() => monthGrid(date), [date]);
  // The dashboard shows today next to any month.
  const last = days[days.length - 1];
  const from = today < days[0] ? today : days[0];
  const to = today > last ? today : last;
  const { items, failed, save, remove, dismiss } = usePlanner(store, from, to);
  const [editing, setEditing] = useState<{ item: Item; isNew: boolean } | null>(null);
  const [deleted, setDeleted] = useState<Item | null>(null);
  const [record, setRecord] = useState<{ session: Session & { end: number }; isNew: boolean } | null>(null);

  const byDay = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const item of [...(items ?? [])].sort(compareItems)) {
      const last = item.endDate ?? item.date;
      for (let day = item.date < from ? from : item.date; day <= last && day <= to; day = addDays(day, 1)) {
        const list = map.get(day);
        if (list) list.push(item);
        else map.set(day, [item]);
      }
    }
    return map;
  }, [items, from, to]);

  useEffect(() => {
    if (!deleted) return;
    const timer = setTimeout(() => setDeleted(null), 6000);
    return () => clearTimeout(timer);
  }, [deleted]);

  const go = (nextView: View, nextDate: string, nextRange = range) => {
    if (nextView === view && nextDate === date && nextRange === range) return;
    const extra = nextView === "stats" || nextView === "phone" ? `&range=${nextRange}` : "";
    window.history.pushState(null, "", `?view=${nextView}&date=${nextDate}${extra}`);
  };
  const step = (n: number) =>
    go(view, stats ? stepRange(range, date, n) : view === "home" ? addMonths(date, n) : addDays(date, n));
  const editRecord = (session: Session) => {
    if (session.end !== null) setRecord({ session: { ...session, end: session.end }, isNew: false });
  };
  const createRecord = () => {
    // The last hour, on whole minutes.
    const end = Math.floor((now.getTime() + (timer?.offset ?? 0)) / 60_000) * 60_000;
    setRecord({
      session: { id: crypto.randomUUID(), subjectId: null, itemId: null, title: "", start: end - 3_600_000, end, focus: null, rest: null },
      isNew: true,
    });
  };
  const study = (item: Item) => {
    if (timer?.running?.itemId !== item.id) choice.begin(item);
    go("home", today);
  };
  const create = (fields: Partial<Item> = {}) => setEditing({ item: newItem({ date: view === "home" ? today : date, ...fields }), isNew: true });
  const edit = (item: Item) => setEditing({ item, isNew: false });
  const unit = view === "home" || (stats && range === "month") ? "달" : stats && range === "week" ? "주" : "날";
  const titles: Record<View, string> = {
    home: dayTitle(today),
    day: dayTitle(date),
    stats: rangeTitle(range, date),
    phone: "플래너",
    notices: "플래너",
    scores: compact ? "플래너" : "성적",
  };
  const steps = (
    <div className="steps">
      <button className="icon" aria-label={`이전 ${unit}`} onClick={() => step(-1)}>
        <Chevron left />
      </button>
      <button className="quiet" onClick={() => go(view, today)}>
        오늘
      </button>
      <button className="icon" aria-label={`다음 ${unit}`} onClick={() => step(1)}>
        <Chevron />
      </button>
    </div>
  );
  const statistics = timer && (
    <StatsView
      timer={timer}
      range={range}
      date={date}
      today={today}
      onRange={(r) => go(view, date, r)}
      onPick={(d) => go(view, d, "day")}
      onEdit={editRecord}
    />
  );
  const screens: Record<View, () => ReactNode> = {
    home: () => (
      <Home
        timer={timer}
        choice={choice}
        today={today}
        items={byDay.get(today) ?? []}
        onCreate={() => create()}
        onEdit={edit}
        onSave={save}
        onStats={() => go("stats", today, "day")}
      >
        <header className="month-bar">
          <h2>{monthTitle(date)}</h2>
          {steps}
        </header>
        <MonthView days={days} date={date} today={today} byDay={byDay} onPick={(d) => go("day", d)} onEdit={edit} />
      </Home>
    ),
    day: () => (
      <DayView
        key={date}
        days={days}
        date={date}
        today={today}
        now={now}
        byDay={byDay}
        onPick={(d) => go("day", d)}
        onEdit={edit}
        onCreate={create}
        onSave={save}
        onStudy={timer && study}
        studying={timer?.running?.itemId}
      />
    ),
    stats: () => <main className="page">{statistics}</main>,
    phone: () =>
      timer && (
        <Phone timer={timer} choice={choice}>
          <header className="month-bar">
            <h2>{rangeTitle(range, date)}</h2>
            {steps}
          </header>
          {statistics}
        </Phone>
      ),
    notices: () => db && <Notices db={db} />,
    scores: () => db && <Scores db={db} />,
  };

  return (
    <div className="app">
      <header className="bar">
        <h1>{titles[view]}</h1>
        {(view === "day" || view === "stats") && steps}
        {views.length > 1 && (
          <div className="switch" role="group" aria-label="보기">
            {views.map((v) => (
              <button key={v} aria-pressed={view === v} onClick={() => go(v, date)}>
                {VIEWS[v]}
                {v === "home" && view !== "home" && timer?.running && (
                  <span className="live">
                    {" "}
                    <RunningTime timer={timer} />
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        {onSettings && (
          <button className="icon settings" aria-label="설정" onClick={onSettings}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M3 6h7M14 6h3M3 14h3M10 14h7" />
              <circle cx="12" cy="6" r="2" />
              <circle cx="8" cy="14" r="2" />
            </svg>
          </button>
        )}
        {view !== "phone" && view !== "notices" && view !== "scores" && (
          <button
            className="primary add"
            aria-label={view === "stats" ? "공부 기록 추가" : "일정 추가"}
            onClick={() => (view === "stats" ? createRecord() : create())}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M10 4v12M4 10h12" />
            </svg>
          </button>
        )}
      </header>

      {screens[view]()}

      {timer && record && (
        <SessionDialog
          key={record.session.id}
          session={record.session}
          isNew={record.isNew}
          subjects={timer.subjects}
          offset={timer.offset}
          onClose={() => setRecord(null)}
          onSave={(s) => void timer.save(s)}
          onDelete={(id) => void timer.remove(id)}
        />
      )}

      {editing && (
        <ItemDialog
          key={editing.item.id}
          item={editing.item}
          isNew={editing.isNew}
          onClose={() => setEditing(null)}
          onSave={save}
          onDelete={(item) => {
            void remove(item.id);
            setDeleted(item);
          }}
        />
      )}

      {failed || timer?.failed ? (
        <div className="toast" role="alert">
          {(failed ?? timer?.failed) !== "load" ? "저장하지 못했어요. 연결을 확인해 주세요." : "불러오지 못했어요. 연결을 확인해 주세요."}
          <button
            onClick={() => {
              dismiss();
              timer?.dismiss();
            }}
          >
            닫기
          </button>
        </div>
      ) : (
        deleted && (
          <div className="toast" role="status">
            삭제했어요
            <button
              onClick={() => {
                void save(deleted);
                setDeleted(null);
              }}
            >
              되돌리기
            </button>
          </div>
        )
      )}
    </div>
  );
}

function Chevron({ left }: { left?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d={left ? "M12 5l-5 5 5 5" : "M8 5l5 5-5 5"} />
    </svg>
  );
}
