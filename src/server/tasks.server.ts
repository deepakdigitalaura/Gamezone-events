// Server-only: staff task list (title, owner, due day, done who/when).
import { asc, desc, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { tasks, users } from "./db/schema";

type Db = PgDatabase<PgQueryResultHKT>;

export async function addTask(db: Db, v: { title: string; owner: string; dueOn: string | null }) {
  const title = v.title.trim();
  if (!title) throw new Error("Write what needs doing.");
  await db.insert(tasks).values({ title, owner: v.owner.trim(), dueOn: v.dueOn });
}

/** Ticking records who and when; unticking clears both. */
export async function setTaskDone(db: Db, id: string, done: boolean, staffId: string) {
  const [row] = await db
    .update(tasks)
    .set(done ? { doneAt: new Date(), doneBy: staffId } : { doneAt: null, doneBy: null })
    .where(eq(tasks.id, id))
    .returning({ id: tasks.id });
  if (!row) throw new Error("That task no longer exists.");
}

export async function deleteTask(db: Db, id: string) {
  await db.delete(tasks).where(eq(tasks.id, id));
}

/** Open tasks first by due day (no date last), then the 20 most recently done. */
export async function listTasks(db: Db) {
  const cols = {
    id: tasks.id,
    title: tasks.title,
    owner: tasks.owner,
    dueOn: tasks.dueOn,
    doneAt: tasks.doneAt,
    by: users.email,
  };
  const open = await db
    .select(cols)
    .from(tasks)
    .leftJoin(users, eq(users.id, tasks.doneBy))
    .where(sql`${tasks.doneAt} is null`)
    .orderBy(sql`${tasks.dueOn} asc nulls last`, asc(tasks.createdAt));
  const done = await db
    .select(cols)
    .from(tasks)
    .leftJoin(users, eq(users.id, tasks.doneBy))
    .where(sql`${tasks.doneAt} is not null`)
    .orderBy(desc(tasks.doneAt))
    .limit(20);
  return [...open, ...done];
}
