import { checkToken, tokenFrom } from './_token.js';

export default function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  return checkToken(tokenFrom(req))
    ? res.status(200).json({ valid: true })
    : res.status(401).json({ valid: false });
}
