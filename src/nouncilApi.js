import 'dotenv/config';

const BASE = process.env.NOUNCIL_API_BASE;

export async function getAllMembers() {
  const res = await fetch(`${BASE}/members`);
  if (!res.ok) throw new Error(`Nouncil API error: ${res.status}`);
  return res.json();
}

export async function getMember(discordId) {
  const res = await fetch(`${BASE}/members/${discordId}`);
  if (!res.ok) throw new Error(`Nouncil API error: ${res.status}`);
  return res.json();
}
