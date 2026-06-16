export function parseLigaMxOutrightFromText(text) {
  const normalized = text.replace(/\r/g, '');
  const marker = /México\s*-\s*Liga MX\s*-\s*Ganador Final/i;
  const startMatch = marker.exec(normalized);
  if (!startMatch) return [];

  const tail = normalized.slice(startMatch.index + startMatch[0].length);
  const endMatch = /\n\s*(?:Mundial 2026|Américas|Boleto de Apuestas|Apuestas abiertas)\b/i.exec(tail);
  const marketBlock = endMatch ? tail.slice(0, endMatch.index) : tail;

  const parsed = [];
  const lines = marketBlock.split('\n').map((line) => line.trim()).filter(Boolean);
  const oddsPattern = /^(?:[*★•-]\s*)?(.*?)\s+(\d+\/\d+)\s+(\d+(?:\.\d+)?)\s+([+-]\d+)$/;

  for (const line of lines) {
    const match = line.match(oddsPattern);
    if (!match) continue;
    parsed.push({
      selection: match[1].trim(),
      fractionalOdds: match[2],
      decimalOdds: Number(match[3]),
      americanOdds: Number(match[4]),
    });
  }

  return parsed;
}
