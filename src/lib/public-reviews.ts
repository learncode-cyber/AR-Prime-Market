/** A review as shown on the storefront. No name, email or user id is ever shown. */
export interface PublicReview {
  id: string;
  rating: number;
  text: string;
  createdAt: string;
}

/** Maps a database row to the public shape. Rating is clamped to 1..5; empty text is dropped. */
export function toPublicReview(row: {
  id: string;
  rating: number | null;
  review_text: string | null;
  created_at: string | null;
}): PublicReview | null {
  const text = (row.review_text ?? "").trim();
  if (!text) return null;
  const rating = Math.min(5, Math.max(1, Math.round(Number(row.rating) || 0)));
  return { id: row.id, rating, text, createdAt: row.created_at ?? "" };
}
