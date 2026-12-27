export const KINDS = { assignment: "과제", material: "강의자료", grade: "성적", problem: "Blackboard" };
export type Notice = { id: string; kind: keyof typeof KINDS; course: string; title: string; url: string | null; created_at: string };
