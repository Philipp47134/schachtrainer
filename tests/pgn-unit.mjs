// Phase G3: PGN-/Lichess-Import und PGN-Export (js/pgn.js). node tests/pgn-unit.mjs
import * as pgn from "../js/pgn.js";
let ok = 0, bad = 0;
const t = (name, cond, info = "") => { if (cond) ok++; else { bad++; console.log("FEHLER:", name, info); } };

// 1. Zwei Partien, Kommentare, Varianten, NAGs, !?, Zugnummern mit ..., 0-0
const two = `[Event "Test"]
[Site "https://lichess.org/AbCd1234"]
[Date "2026.12.01"]
[White "MrPi314159265358"]
[Black "Gegner"]
[Result "1-0"]
[WhiteElo "812"]
[BlackElo "790"]
[TimeControl "600+0"]
[Opening "Italian Game"]

1. e4 {Kommentar} e5 2. Nf3 (2. f4 exf4) Nc6 3. Bc4 $1 Bc5?! 4. 0-0 Nf6 5. d3 d6 1-0

[White "Fremd"]
[Black "mrpi314159265358"]
[Result "0-1"]
[UTCDate "2026.11.30"]
[UTCTime "20:15:00"]
[TimeControl "180+2"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 ; Zeilenkommentar
4... Be7 0-1
`;
const r = pgn.importPgn(two, { names: ["MrPi314159265358"] });
t("zwei Partien", r.games.length === 2 && r.errors.length === 0, JSON.stringify(r.errors));
const [a, b] = r.games;
t("Züge 1", a.moves.join(" ") === "e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1 g8f6 d2d3 d7d6", a.moves.join(" "));
t("Lichess-Kennung aus Site", a.id === "lichess:AbCd1234" && a.source === "lichess", a.id);
t("Farbe nach Name", a.me_white === 1 && b.me_white === 0);
t("Elo/Ergebnis/Spielart", a.white_elo === 812 && a.black_elo === 790 && a.result === "1-0" && a.time_class === "rapid" && a.opening === "Italian Game");
t("Blitz 180+2", b.time_class === "blitz" && b.source === "pgn" && b.id.startsWith("pgn:"));
t("Datum UTC", b.end_time === Date.UTC(2026, 10, 30, 20, 15) / 1000, b.end_time);
t("Zeilenkommentar + 4...", b.moves.length === 8 && b.moves[7] === "f8e7", b.moves.join(" "));
t("Kennung stabil", pgn.importPgn(two, { names: ["MrPi314159265358"] }).games[1].id === b.id);

// 2. Fehlerfälle
const e1 = pgn.importPgn(`[White "A"]\n[Black "B"]\n\n1. e4 e5 2. Ke3 Nf6 *`, { side: "w" });
t("unmöglicher Zug", e1.games.length === 0 && /Zug 2\. Ke3/.test(e1.errors[0].text), JSON.stringify(e1));
const e2 = pgn.importPgn(`[White "A"]\n[Black "B"]\n\n1. e4 e5 *`);
t("Name fehlt -> Hinweis", e2.games.length === 0 && /Weiß/.test(e2.errors[0].text));
const e3 = pgn.importPgn(`[White "A"]\n[Black "B"]\n[SetUp "1"]\n[FEN "8/8/8/8/8/8/8/K6k w - - 0 1"]\n\n1. Kb1 Kg1 *`, { side: "w" });
t("FEN-Partie abgelehnt", e3.errors.length === 1 && /Grundstellung/.test(e3.errors[0].text));
const e4 = pgn.importPgn(`[Variant "Chess960"]\n[White "A"]\n[Black "B"]\n\n1. e4 e5 *`, { side: "w" });
t("Chess960 abgelehnt", e4.games.length === 0);
const e5 = pgn.importPgn(`1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#`, { side: "w" });
t("nur Zugtext, Matt -> 1-0", e5.games.length === 1 && e5.games[0].result === "1-0" && e5.games[0].white === "Weiß", JSON.stringify(e5));
t("Umwandlung", pgn.importPgn(`[FEN ""]`).errors.length === 1);
const promo = pgn.importPgn(`1. e4 d5 2. exd5 c6 3. dxc6 Nf6 4. cxb7 Nbd7 5. bxa8=Q *`, { side: "w" });
t("Umwandlung =Q", promo.games[0] && promo.games[0].moves[8] === "b7a8q", JSON.stringify(promo));

// 3. Lichess-Zeilen (Aufbau laut Lichess-API-Doku: players.*.user.{name,id}, winner, speed, status, moves)
const nd = [
  { id: "q7ZvsdUF", rated: true, variant: "standard", speed: "rapid", status: "mate", createdAt: 1765000000000, lastMoveAt: 1765000600000,
    players: { white: { user: { name: "Philipp_X", id: "philipp_x" }, rating: 1500 }, black: { user: { name: "Other", id: "other" }, rating: 1480 } },
    winner: "white", opening: { eco: "C50", name: "Italian Game", ply: 5 }, moves: "e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#" },
  { id: "zzzzzzzz", variant: "chess960", speed: "blitz", status: "resign", players: {}, moves: "e4" },
  { id: "aiaiaiai", variant: "standard", speed: "blitz", status: "draw", lastMoveAt: 1765001000000,
    players: { white: { aiLevel: 3 }, black: { user: { name: "Philipp_X", id: "philipp_x" }, rating: 1500 } }, moves: "d4 d5 c4 e6" },
  { id: "abortedx", variant: "standard", speed: "blitz", status: "aborted", players: {}, moves: "" },
].map(o => JSON.stringify(o)).join("\n");
const L = pgn.importLichess(nd, "Philipp_X");
t("Lichess: 2 übernommen, 2 übersprungen", L.games.length === 2 && L.errors.length === 2, JSON.stringify(L.errors));
t("Lichess: Felder", L.games[0].id === "lichess:q7ZvsdUF" && L.games[0].me_white === 1 && L.games[0].result === "1-0" && L.games[0].time_class === "rapid"
  && L.games[0].end_time === 1765000600 && L.games[0].url === "https://lichess.org/q7ZvsdUF" && L.games[0].opening === "Italian Game", JSON.stringify(L.games[0]));
t("Lichess: KI-Gegner, Remis, Schwarz", L.games[1].white === "Lichess-KI Stufe 3" && L.games[1].result === "1/2-1/2" && L.games[1].me_white === 0);
t("Lichess-URL", pgn.lichessUrl("Philipp_X", 20).startsWith("https://lichess.org/api/games/user/Philipp_X?max=20&moves=true"));
t("gleiche Partie aus PGN -> gleiche Kennung", pgn.importPgn(`[Site "https://lichess.org/q7ZvsdUF"]\n[White "Philipp_X"]\n[Black "Other"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`, { names: ["philipp_x"] }).games[0].id === "lichess:q7ZvsdUF");

// 4. Export und wieder Import (Rundreise)
const g = { ...a, url: "", source: "chess.com" };
const txt = pgn.toPgn(g);
t("Export: Kopf + SAN", /\[White "MrPi314159265358"\]/.test(txt) && /1\. e4 e5 2\. Nf3 Nc6 3\. Bc4 Bc5 4\. O-O Nf6/.test(txt) && /1-0\n$/.test(txt), txt);
const back = pgn.importPgn(txt + "\n" + pgn.toPgn(b), { names: ["MrPi314159265358"] });
t("Rundreise", back.games.length === 2 && back.games[0].moves.join() === a.moves.join() && back.games[1].moves.join() === b.moves.join() && back.games[0].white_elo === 812);
t("gameKey gleich", pgn.gameKey(back.games[0]) === pgn.gameKey(a));
const q = pgn.toPgn({ ...b, white: 'Name "mit" Anführung' });
t("Export: Anführungszeichen maskiert", q.includes('[White "Name \\"mit\\" Anführung"]') && pgn.importPgn(q, { side: "b" }).games[0].white === 'Name "mit" Anführung');
t("Spielart-Formel", pgn.timeClassOf("60+0") === "bullet" && pgn.timeClassOf("300+3") === "blitz" && pgn.timeClassOf("900+10") === "rapid" && pgn.timeClassOf("1800+20") === "classical" && pgn.timeClassOf("-") === "daily" && pgn.timeClassOf("") === "");

console.log(`${ok} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
