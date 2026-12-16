import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { vector } from "@electric-sql/pglite-pgvector";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const user = "11111111-1111-4111-8111-111111111111";
const otherUser = "22222222-2222-4222-8222-222222222222";
const migration = (name: string) =>
  readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8");

let db: PGlite;
let foundation: string;
let forward: string;

async function asUser(id: string) {
  await db.exec(
    `set role authenticated; select set_config('request.jwt.claim.sub', '${id}', false);`,
  );
}

async function insert(sql: string, params: unknown[] = []) {
  return (await db.query<{ id: string }>(sql, params)).rows[0].id;
}

beforeAll(async () => {
  foundation = await migration("202612150001_open_agent.sql");
  forward = await migration("202612150003_open_agent_ownership.sql");
  db = await PGlite.create({ extensions: { pgcrypto, vector } });
  await db.exec(`
    create schema extensions;
    create schema auth;
    create role authenticated;
    grant usage on schema auth to authenticated;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
  `);
  await db.exec(foundation);
  await db.exec(await migration("202612150002_open_agent_integrations.sql"));
  await db.exec(forward);
  await db.exec(await migration("202612150004_open_agent_runs.sql"));
  await db.query("insert into auth.users(id) values ($1), ($2)", [
    user,
    otherUser,
  ]);
}, 30_000);

beforeEach(async () => {
  await db.exec("reset role");
  await db.exec(forward);
});

afterAll(async () => {
  await db?.close();
});

describe("Supabase ownership trigger migrations", () => {
  it("creates and updates conversations and persists messages without a project", async () => {
    await asUser(user);
    const conversation = await insert(
      `insert into public.oa_conversations(user_id,title,model_id,model_pricing)
       values ($1,'New conversation','nvidia/nemotron-3.5-super-vl:free','free') returning id`,
      [user],
    );
    await db.query(
      "update public.oa_conversations set title = 'Updated' where id = $1",
      [conversation],
    );
    const message = await insert(
      `insert into public.oa_messages(user_id,conversation_id,role,content)
       values ($1,$2,'user','Build an application') returning id`,
      [user, conversation],
    );
    await db.query(
      "update public.oa_messages set content = 'Edited' where id = $1",
      [message],
    );
    const assistant = await insert(
      `insert into public.oa_messages(user_id,conversation_id,role,content)
       values ($1,$2,'assistant','What would you like to build?') returning id`,
      [user, conversation],
    );
    const result = await db.query(
      `select c.model_pricing, count(m.id)::int as count
       from public.oa_conversations c join public.oa_messages m on m.conversation_id = c.id
       where c.id = $1 and m.id in ($2,$3) group by c.model_pricing`,
      [conversation, message, assistant],
    );
    expect(result.rows).toEqual([{ model_pricing: "free", count: 2 }]);
    await asUser(otherUser);
    expect(
      (
        await db.query("select id from public.oa_conversations where id = $1", [
          conversation,
        ])
      ).rows,
    ).toEqual([]);
    expect(
      (
        await db.query("select id from public.oa_messages where id = $1", [
          message,
        ])
      ).rows,
    ).toEqual([]);
  });

  it("accepts owned project, conversation, repository and memory links across all trigger tables", async () => {
    await asUser(user);
    const project = await insert(
      "insert into public.oa_projects(user_id,name) values ($1,'Project') returning id",
      [user],
    );
    const conversation = await insert(
      "insert into public.oa_conversations(user_id,project_id) values ($1,$2) returning id",
      [user, project],
    );
    const repository = await insert(
      "insert into public.oa_project_repositories(user_id,project_id,repo_full_name) values ($1,$2,'test/repo') returning id",
      [user, project],
    );
    const branch = await insert(
      "insert into public.oa_project_branches(user_id,repository_id,name) values ($1,$2,'main') returning id",
      [user, repository],
    );
    const memory = await insert(
      "insert into public.oa_memories(user_id,project_id,title,content) values ($1,$2,'Memory','Content') returning id",
      [user, project],
    );
    const embedding = await insert(
      "insert into public.oa_memory_embeddings(user_id,memory_id) values ($1,$2) returning id",
      [user, memory],
    );
    const session = await insert(
      "insert into public.oa_sandbox_sessions(user_id,project_id,sandbox_id) values ($1,$2,'sandbox') returning id",
      [user, project],
    );
    const task = await insert(
      "insert into public.oa_agent_tasks(user_id,project_id,conversation_id,agent,title) values ($1,$2,$3,'Agent','Task') returning id",
      [user, project, conversation],
    );
    const event = await insert(
      "insert into public.oa_agent_events(user_id,project_id,conversation_id,message) values ($1,$2,$3,'Event') returning id",
      [user, project, conversation],
    );
    const member = await insert(
      "insert into public.oa_project_members(user_id,project_id,member_id) values ($1,$2,$3) returning id",
      [user, project, otherUser],
    );
    expect(
      [branch, embedding, session, task, event, member].every(Boolean),
    ).toBe(true);
    await db.query(
      "update public.oa_conversations set project_id = null where id = $1",
      [conversation],
    );
    await db.query(
      "update public.oa_agent_tasks set project_id = null, conversation_id = null where id = $1",
      [task],
    );
  });

  it("rejects foreign ownership links on insert and update without disabling RLS", async () => {
    await asUser(otherUser);
    const foreignProject = await insert(
      "insert into public.oa_projects(user_id,name) values ($1,'Foreign') returning id",
      [otherUser],
    );
    const foreignConversation = await insert(
      "insert into public.oa_conversations(user_id) values ($1) returning id",
      [otherUser],
    );
    const foreignRepository = await insert(
      "insert into public.oa_project_repositories(user_id,project_id,repo_full_name) values ($1,$2,'foreign/repo') returning id",
      [otherUser, foreignProject],
    );
    const foreignMemory = await insert(
      "insert into public.oa_memories(user_id,title,content) values ($1,'Foreign','Content') returning id",
      [otherUser],
    );
    await db.exec("reset role");
    await asUser(user);
    const project = await insert(
      "insert into public.oa_projects(user_id,name) values ($1,'Own') returning id",
      [user],
    );
    const conversation = await insert(
      "insert into public.oa_conversations(user_id) values ($1) returning id",
      [user],
    );
    const message = await insert(
      "insert into public.oa_messages(user_id,conversation_id,role,content) values ($1,$2,'user','Own') returning id",
      [user, conversation],
    );
    const expectMismatch = async (
      sql: string,
      params: unknown[],
      name: string,
    ) => {
      await expect(db.query(sql, params)).rejects.toThrow(
        `${name} ownership mismatch`,
      );
    };
    // As the database owner, simulate cross-user IDs to exercise the security-definer
    // checks independently of RLS, which would otherwise hide the target rows.
    await db.exec("reset role");
    await expectMismatch(
      "insert into public.oa_conversations(user_id,project_id) values ($1,$2)",
      [user, foreignProject],
      "Project",
    );
    await expectMismatch(
      "update public.oa_conversations set project_id = $1 where id = $2",
      [foreignProject, conversation],
      "Project",
    );
    await expectMismatch(
      "insert into public.oa_messages(user_id,conversation_id,role,content) values ($1,$2,'user','Foreign')",
      [user, foreignConversation],
      "Conversation",
    );
    await expectMismatch(
      "update public.oa_messages set conversation_id = $1 where id = $2",
      [foreignConversation, message],
      "Conversation",
    );
    await expectMismatch(
      "insert into public.oa_agent_tasks(user_id,project_id,agent,title) values ($1,$2,'Agent','Foreign')",
      [user, foreignProject],
      "Project",
    );
    await expectMismatch(
      "insert into public.oa_agent_events(user_id,conversation_id,message) values ($1,$2,'Foreign')",
      [user, foreignConversation],
      "Conversation",
    );
    await expectMismatch(
      "insert into public.oa_project_branches(user_id,repository_id,name) values ($1,$2,'foreign')",
      [user, foreignRepository],
      "Repository",
    );
    await expectMismatch(
      "insert into public.oa_memory_embeddings(user_id,memory_id) values ($1,$2)",
      [user, foreignMemory],
      "Memory",
    );
    await expectMismatch(
      "insert into public.oa_project_repositories(user_id,project_id,repo_full_name) values ($1,$2,'test/foreign')",
      [user, foreignProject],
      "Project",
    );
    await expectMismatch(
      "insert into public.oa_project_members(user_id,project_id,member_id) values ($1,$2,$3)",
      [user, foreignProject, otherUser],
      "Project",
    );
    await expectMismatch(
      "insert into public.oa_sandbox_sessions(user_id,project_id,sandbox_id) values ($1,$2,'foreign')",
      [user, foreignProject],
      "Project",
    );
    await expectMismatch(
      "insert into public.oa_memories(user_id,project_id,title,content) values ($1,$2,'Foreign','Content')",
      [user, foreignProject],
      "Project",
    );
    await asUser(user);
    expect(
      (
        await db.query("select id from public.oa_projects where id = $1", [
          foreignProject,
        ])
      ).rows,
    ).toEqual([]);
    expect(
      (
        await db.query("select id from public.oa_projects where id = $1", [
          project,
        ])
      ).rows,
    ).toHaveLength(1);
  });

  it("stores agent checkpoints under the conversation owner", async () => {
    await asUser(user);
    const conversation = await insert(
      "insert into public.oa_conversations(user_id) values ($1) returning id",
      [user],
    );
    const checkpoint = { id: "run", status: "waiting", round: 2, plan: [] };
    await db.query(
      "update public.oa_conversations set agent_run = $1::jsonb where id = $2",
      [JSON.stringify(checkpoint), conversation],
    );
    expect(
      (
        await db.query(
          "select agent_run from public.oa_conversations where id = $1",
          [conversation],
        )
      ).rows,
    ).toEqual([{ agent_run: checkpoint }]);
    await asUser(otherUser);
    expect(
      (
        await db.query(
          "select agent_run from public.oa_conversations where id = $1",
          [conversation],
        )
      ).rows,
    ).toEqual([]);
  });

  it("repairs the original trigger that referenced missing fields on different tables", async () => {
    await asUser(user);
    const existing = await insert(
      "insert into public.oa_conversations(user_id) values ($1) returning id",
      [user],
    );
    await db.exec("reset role");
    const original = foundation.match(
      /create or replace function public\.oa_check_ownership\(\)[\s\S]*?end \$\$;/i,
    )?.[0];
    if (!original) throw new Error("Original ownership function not found");
    await db.exec(original);
    await asUser(user);
    await expect(
      db.query("insert into public.oa_conversations(user_id) values ($1)", [
        user,
      ]),
    ).rejects.toThrow('record "new" has no field "conversation_id"');
    await expect(
      db.query(
        "insert into public.oa_messages(user_id,conversation_id,role,content) values ($1,$2,'user','Broken')",
        [user, existing],
      ),
    ).rejects.toThrow('record "new" has no field "project_id"');
    await db.exec("reset role");
    await db.exec(forward);
    await asUser(user);
    const conversation = await insert(
      "insert into public.oa_conversations(user_id) values ($1) returning id",
      [user],
    );
    await db.query(
      "insert into public.oa_messages(user_id,conversation_id,role,content) values ($1,$2,'user','Restored')",
      [user, conversation],
    );
    expect(
      (
        await db.query(
          "select count(*)::int as count from public.oa_messages where conversation_id = $1",
          [conversation],
        )
      ).rows,
    ).toEqual([{ count: 1 }]);
  });
});
