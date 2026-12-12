// Befund-System (Phase 3): Aus allen Befunden der Erkennungsregeln (explain.js, collect) wird hier
// die Hauptursache gewaehlt. Reine Logik ohne Brett.
export function decide(F) {
  const main = F[0];
  return { ...main, side: [], findings: F };
}
