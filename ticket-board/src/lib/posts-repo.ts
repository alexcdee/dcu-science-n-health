import { EXPIRY_DAYS } from "./config";
import type { Db } from "./db";

export type PostType = "buy" | "sell";

/** What the public may see. It deliberately has no contact field. */
export type PublicPost = {
  id: string;
  type: PostType;
  createdAt: string;
  expiresAt: string;
  interestCount: number;
};

export type Interest = { id: string; contact: string; createdAt: string };
export type PrivatePost = PublicPost & { contact: string; interests: Interest[] };

type PostRow = {
  id: string;
  type: PostType;
  contact: string;
  created_at: Date;
  expires_at: Date;
};
type InterestRow = { id: string; post_id: string; contact: string; created_at: Date };

const LIST_LIMIT = 200;
// Far above the public limit, so admin can still find and remove older posts after a flood.
const ADMIN_LIMIT = 5000;

const toPublic = (row: Omit<PostRow, "contact">, interestCount: number): PublicPost => ({
  id: row.id,
  type: row.type,
  createdAt: row.created_at.toISOString(),
  expiresAt: row.expires_at.toISOString(),
  interestCount,
});

export async function createPost(
  db: Db,
  input: { type: PostType; contact: string; tokenHash: string },
): Promise<{ id: string; expiresAt: string }> {
  const { rows } = await db.query<{ id: string; expires_at: Date }>(
    `INSERT INTO posts (type, contact, manage_token_hash, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(days => $4::int))
     RETURNING id, expires_at`,
    [input.type, input.contact, input.tokenHash, EXPIRY_DAYS],
  );
  return { id: rows[0].id, expiresAt: rows[0].expires_at.toISOString() };
}

export async function listPosts(db: Db): Promise<PublicPost[]> {
  // Limited per type so that a flood of one kind cannot push the other off the board.
  const { rows } = await db.query<Omit<PostRow, "contact"> & { interest_count: number }>(
    `SELECT id, type, created_at, expires_at, interest_count FROM (
       SELECT p.id, p.type, p.created_at, p.expires_at,
              (SELECT count(*)::int FROM interests i WHERE i.post_id = p.id) AS interest_count,
              row_number() OVER (PARTITION BY p.type ORDER BY p.created_at DESC) AS position
       FROM posts p
       WHERE p.expires_at > now()
     ) ranked
     WHERE position <= $1
     ORDER BY created_at DESC`,
    [LIST_LIMIT],
  );
  return rows.map((row) => toPublic(row, row.interest_count));
}

export async function revealContact(db: Db, id: string): Promise<string | null> {
  const { rows } = await db.query<{ contact: string }>(
    "SELECT contact FROM posts WHERE id = $1 AND expires_at > now()",
    [id],
  );
  return rows[0]?.contact ?? null;
}

/** False when there is no live selling post. A repeat contact is silently ignored. */
export async function addInterest(db: Db, postId: string, contact: string): Promise<boolean> {
  const { rows } = await db.query<{ found: number }>(
    `WITH post AS (
       SELECT id FROM posts WHERE id = $1 AND type = 'sell' AND expires_at > now()
     ), added AS (
       INSERT INTO interests (post_id, contact)
       SELECT id, $2 FROM post
       ON CONFLICT (post_id, contact) DO NOTHING
     )
     SELECT count(*)::int AS found FROM post`,
    [postId, contact],
  );
  return rows[0].found === 1;
}

async function withInterests(db: Db, posts: PostRow[]): Promise<PrivatePost[]> {
  if (posts.length === 0) return [];
  const { rows } = await db.query<InterestRow>(
    `SELECT id, post_id, contact, created_at FROM interests
     WHERE post_id = ANY($1::uuid[]) ORDER BY created_at`,
    [posts.map((post) => post.id)],
  );
  return posts.map((post) => {
    const interests = rows
      .filter((row) => row.post_id === post.id)
      .map((row) => ({
        id: row.id,
        contact: row.contact,
        createdAt: row.created_at.toISOString(),
      }));
    return { ...toPublic(post, interests.length), contact: post.contact, interests };
  });
}

export async function findByTokenHash(db: Db, tokenHash: string): Promise<PrivatePost | null> {
  const { rows } = await db.query<PostRow>(
    `SELECT id, type, contact, created_at, expires_at FROM posts
     WHERE manage_token_hash = $1 AND expires_at > now()`,
    [tokenHash],
  );
  const [post] = await withInterests(db, rows);
  return post ?? null;
}

export async function listForAdmin(db: Db): Promise<PrivatePost[]> {
  const { rows } = await db.query<PostRow>(
    `SELECT id, type, contact, created_at, expires_at FROM posts
     WHERE expires_at > now() ORDER BY created_at DESC LIMIT $1`,
    [ADMIN_LIMIT],
  );
  return withInterests(db, rows);
}

const deleted = async (db: Db, sql: string, params: unknown[] = []): Promise<number> =>
  (await db.query(sql, params)).rows.length;

export const deleteByTokenHash = async (db: Db, tokenHash: string) =>
  (await deleted(db, "DELETE FROM posts WHERE manage_token_hash = $1 RETURNING id", [tokenHash])) >
  0;

export const deletePost = async (db: Db, id: string) =>
  (await deleted(db, "DELETE FROM posts WHERE id = $1 RETURNING id", [id])) > 0;

export const deleteInterest = async (db: Db, id: string) =>
  (await deleted(db, "DELETE FROM interests WHERE id = $1 RETURNING id", [id])) > 0;

export const deleteExpired = (db: Db) =>
  deleted(db, "DELETE FROM posts WHERE expires_at <= now() RETURNING id");
