// Asks for the school login in a Windows dialog, checks it once, and turns on the half-hourly check.
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { isId } from "./blackboard.ts";
import { check, log } from "./check.ts";
import { load, store } from "./state.ts";
import { askLogin, protect, readLogin } from "./vault.ts";

const TASK = "Study planner - Blackboard";
const root = join(import.meta.dirname, "..");

// --saved: check again with the login that is already stored.
for (let tries = 0; !process.argv.includes("--saved"); tries++) {
  console.log("로그인 창에 아주대 포털 ID와 비밀번호를 입력하세요. ID는 @ajou.ac.kr 없이 적어요.");
  const answer = tries === 5 ? "closed" : askLogin();
  if (answer === "closed") {
    console.log("취소했어요.");
    process.exit(1);
  }
  if (answer === "different") {
    console.log("두 비밀번호가 달라요.");
    continue;
  }
  if (isId(readLogin()!.user)) break;
  console.log("ID 형식이 달라요.");
}

const state = load();
Object.assign(state, { stopped: false, attempts: 0, session: undefined });
if (!state.secret) {
  const env = parseEnv(readFileSync(join(root, ".env.local"), "utf8"));
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const { data, error } = await db.auth.admin.listUsers();
  if (error || data.users.length !== 1) throw new Error("플래너 사용자를 찾지 못했어요.");
  const secret = randomBytes(32).toString("base64url");
  const saved = await db.from("blackboard").upsert({ user_id: data.users[0].id, secret_hash: createHash("sha256").update(secret).digest("hex") });
  if (saved.error) throw saved.error;
  state.secret = protect(secret);
}
store(state);

try {
  const { courses, items } = await check(state);
  log(`setup: ${courses} courses, ${items} items`);
  console.log(`로그인했어요. 과목 ${courses}개, 지금 있는 글 ${items}개를 기억했어요.`);
} catch (e) {
  Object.assign(state, { stopped: true });
  store(state);
  log(`setup failed: ${e instanceof Error ? e.message : e}`);
  console.log(`확인하지 못했어요: ${e instanceof Error ? `${e.constructor.name} ${e.message}` : e}`);
  process.exit(1);
}

const quote = (s: string) => `'${s.replaceAll("'", "''")}'`;
const script = `
$ErrorActionPreference = 'Stop'
$action = New-ScheduledTaskAction -Execute "$env:SystemRoot\\System32\\conhost.exe" -Argument ${quote(`--headless "${process.execPath}" "${join(root, "checker", "check.ts")}"`)} -WorkingDirectory ${quote(root)}
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(30) -RepetitionInterval (New-TimeSpan -Minutes 30)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10) -MultipleInstances IgnoreNew -RunOnlyIfNetworkAvailable
Register-ScheduledTask -TaskName ${quote(TASK)} -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null`;
const task = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8" });
if (task.status !== 0) {
  console.log(`자동 실행을 등록하지 못했어요: ${task.stderr.slice(0, 300)}`);
  process.exit(1);
}
console.log("30분마다 확인합니다.");
