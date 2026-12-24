// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, expect, it } from "vitest";
import { addTask, deleteTask, listTasks, setTaskDone } from "./tasks.server";
import { users } from "./db/schema";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await db.insert(users).values({ id: "u-admin", name: "Admin", email: "a@example.com" });
}, 60_000);

it("open tasks sort by due day, done ones record who/when and can be unticked", async () => {
  await expect(addTask(db, { title: "  ", owner: "", dueOn: null })).rejects.toThrow();
  await addTask(db, { title: "No date", owner: "", dueOn: null });
  await addTask(db, { title: "Later", owner: "Sam", dueOn: "2027-01-10" });
  await addTask(db, { title: "Soon", owner: "Ali", dueOn: "2027-01-02" });
  expect((await listTasks(db)).map((t) => t.title)).toEqual(["Soon", "Later", "No date"]);

  const soon = (await listTasks(db))[0]!;
  await setTaskDone(db, soon.id, true, "u-admin");
  let list = await listTasks(db);
  expect(list.map((t) => t.title)).toEqual(["Later", "No date", "Soon"]);
  expect(list[2]).toMatchObject({ by: "a@example.com" });
  expect(list[2]!.doneAt).toBeInstanceOf(Date);

  await setTaskDone(db, soon.id, false, "u-admin");
  list = await listTasks(db);
  expect(list[0]).toMatchObject({ title: "Soon", doneAt: null, by: null });

  await deleteTask(db, soon.id);
  expect(await listTasks(db)).toHaveLength(2);
  await expect(setTaskDone(db, soon.id, true, "u-admin")).rejects.toThrow();
});
