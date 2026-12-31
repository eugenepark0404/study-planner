import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { isDay } from "./dates";
import { SECTIONS, type toeflNotes } from "./toeflNotes";
import type { Day } from "./voca";

const INSTRUCTIONS = `The user's TOEFL study notes and words. Write notes in Korean, keeping English sentences and terms in English.

When the user asks to organise what they studied:
1. Draft the note in the chat: what was learned, what they got wrong and why, and useful sentences. Use only what came up in the conversation. Make one note per section studied.
2. List the words to add: only those the user asked about or said they did not know. Do not add others you think are useful; suggest them separately.
3. Save with save_note once the user agrees, or right away if they asked you to just save.

Give words in their base form (allocate, not allocated), the meaning they had in the passage, and the sentence they came from. Tell the user which words are already in their word book. To change a note, read it first, because the body is replaced as a whole.`;

const day = z.string().refine((s) => isDay(s), "YYYY-MM-DD");
const section = z.enum(SECTIONS).describe("R Reading, L Listening, W Writing, S Speaking, V vocabulary, G anything else");
const words = z
  .array(
    z.object({
      word: z.string().trim().min(1).max(100).describe("Base form"),
      meaning: z.string().trim().min(1).max(500).describe("Korean meaning in this context"),
      example: z.string().trim().max(1000).optional().describe("The sentence it came from"),
    }),
  )
  .max(100);

const text = (t: string, isError = false) => ({ content: [{ type: "text" as const, text: t }], isError });

/** What Claude can do with the notes. Nothing here deletes. */
export function toeflMcp(store: ReturnType<typeof toeflNotes>, book: Day[], today: string) {
  const server = new McpServer({ name: "toefl-notes", title: "토플 노트", version: "1.0.0" }, { instructions: INSTRUCTIONS });
  const tell = (report: Awaited<ReturnType<typeof store.addWords>>) =>
    report
      .map((r) => `- ${r.word}: ${r.isNew ? "added" : "was already in the notes"}${r.inBook ? `; in the word book, Day ${r.inBook.day} (${r.inBook.meaning})` : ""}`)
      .join("\n");

  server.registerTool(
    "save_note",
    {
      title: "노트 저장",
      description: "Saves a study note, with the words to be tested on. With id, changes only the given fields of that note.",
      inputSchema: {
        id: z.string().optional().describe("An existing note to change"),
        date: day.optional().describe(`The day studied. Today, ${today}, when left out`),
        section: section.optional(),
        title: z.string().trim().min(1).max(200).optional().describe("Short and specific. Required for a new note"),
        body: z.string().max(40_000).optional().describe("Markdown. Required for a new note"),
        words: words.optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ id, date, section, title, body, words }) => {
      if (!id && (!title || !body)) return text("A new note needs a title and a body.", true);
      const saved = await store.saveNote(id, { date, sec: section, title, body }, today);
      if (!saved) return text("There is no note with that id.", true);
      const report = words?.length
        ? await store.addWords(words, { date: saved.note.date, sec: saved.note.sec, note: saved.id }, book)
        : [];
      return text(`Saved. id: ${saved.id}, date: ${saved.note.date}\n${tell(report)}`.trim());
    },
  );

  server.registerTool(
    "add_words",
    {
      title: "단어 추가",
      description: "Adds words to be tested on, without a note.",
      inputSchema: { words: words.min(1), section: section.optional(), date: day.optional() },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ words, section, date }) => text(tell(await store.addWords(words, { date: date ?? today, sec: section }, book))),
  );

  server.registerTool(
    "find_notes",
    {
      title: "노트 찾기",
      description: "Lists notes, newest first, up to 50. Every filter is optional.",
      inputSchema: { from: day.optional(), to: day.optional(), section: section.optional(), text: z.string().optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ from, to, section, text: q }) => {
      const s = q?.trim().toLowerCase();
      const list = (await store.notes())
        .filter((n) => (!from || n.date >= from) && (!to || n.date <= to) && (!section || n.sec === section))
        .filter((n) => !s || `${n.title}\n${n.body}`.toLowerCase().includes(s))
        .sort((a, b) => (a.date === b.date ? b.at - a.at : a.date < b.date ? 1 : -1))
        .slice(0, 50);
      return text(list.map((n) => `${n.date} [${n.sec}] ${n.title} (id: ${n.id})`).join("\n") || "No notes found.");
    },
  );

  server.registerTool(
    "read_note",
    { title: "노트 읽기", description: "Reads one note.", inputSchema: { id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ id }) => {
      const n = (await store.notes()).find((x) => x.id === id);
      return n ? text(`${n.date} [${n.sec}] ${n.title}\n\n${n.body}`) : text("There is no note with that id.", true);
    },
  );
  return server;
}
