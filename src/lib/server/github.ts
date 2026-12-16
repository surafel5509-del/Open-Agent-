import { db } from "@/lib/supabase/server";
import { tables } from "./database";
import { decrypt } from "./crypto";
import { ApiError, remoteFetch } from "./security";
import type { Branch, Repository } from "@/lib/types";
export async function githubToken(userId: string) {
  const supabase = await db();
  const { data, error } = await supabase
    .from(tables.github)
    .select("*")
    .eq("user_id", userId)
    .single();
  if (error || !data)
    throw new ApiError("Connect GitHub in Settings first.", 400);
  return { key: decrypt(data.encrypted_key), username: data.username };
}
export async function githubRequest(
  path: string,
  token: string,
  init: RequestInit = {},
) {
  const res = await remoteFetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "Open-Agent-AI",
      ...init.headers,
    },
  });
  return res.status === 204 ? null : res.json();
}
export async function githubUser(token: string) {
  return githubRequest("/user", token);
}
export async function repositories(
  token: string,
  page = 1,
): Promise<Repository[]> {
  return githubRequest(
    `/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member&page=${page}`,
    token,
  );
}
export async function branches(
  repo: string,
  token: string,
  page = 1,
): Promise<Branch[]> {
  return githubRequest(
    `/repos/${repo}/branches?per_page=100&page=${page}`,
    token,
  );
}
export async function createBranch(
  repo: string,
  branch: string,
  from: string,
  token: string,
) {
  const ref = await githubRequest(
    `/repos/${repo}/git/ref/heads/${encodeURIComponent(from)}`,
    token,
  );
  return githubRequest(`/repos/${repo}/git/refs`, token, {
    method: "POST",
    body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: ref.object.sha }),
  });
}
