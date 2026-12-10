// The creator post seeds — three posts for each of the twenty servers, hand-
// written in each owner's voice and in the language the server's record
// declares (de / es / fr / pt-br where it says so), leaning on what the
// server seeds already claim and never contradicting them.
//
// Nothing here runs in the app. The generator (scripts/gen-mock.py) dumps
// this table into crates/vicem-core/src/mock/posts.json, and the Rust brain
// stamps every post `daysAgo` back from its own start (the roster's posts'
// rule — a demo never reads stale) and attaches them to the record in
// `stamp()`, where the events land. The ids are stable, so a read marker
// survives regeneration.

import type { PostTag } from '../types/server';

export interface PostSeed {
  serverId: string;
  /** stable — `<serverId>-p<n>` */
  id: string;
  tag: PostTag;
  title: string;
  deck: string;
  body: string[];
  /** days back from the brain's start */
  daysAgo: number;
}

const p = (serverId: string, n: number, tag: PostTag, title: string, deck: string, body: string[], daysAgo: number): PostSeed => ({
  serverId,
  id: `${serverId}-p${n}`,
  tag,
  title,
  deck,
  body,
  daysAgo,
});

export const POST_SEEDS: PostSeed[] = [
  // Vice City Nights — serious RP, weekly story arcs, the player economy
  p("vice-nights", 1, "news", "The trial of Marcus Vale: jury call is Wednesday",
    "Citizens sit the bench. The verdict writes the next arc — in character, on the record.",
    ["Marcus Vale stands for the docks fire. Twelve citizen jurors, two player judges, and a verdict that stays canon whichever way it lands. Jurors are drawn from the whitelist roster at 20:00 on the night; if you are picked and do not show, it is a strike.",
     "The gallery is open to everyone with a character. Press passes for the news faction — bring a notebook, not a pistol."], 0.4),
  p("vice-nights", 2, "patch", "3.7.2: a new phone, a quieter radio, forty fixes",
    "The custom phone was rebuilt from scratch; the business ledger stops doubling sales.",
    ["The phone's contact list now holds two hundred names, the radio remembers where each station was left, and the streaming app no longer drops a broadcast when a streamer walks indoors. Underneath: forty fixes from the October report thread.",
     "Business owners: the ledger no longer counts a sale twice when the buyer reconnects mid-purchase. Balances were not touched."], 6),
  p("vice-nights", 3, "event", "Open floor at city hall",
    "Bring your gripes and your permits. The council answers, in character.",
    ["Once a month the council leaves the chamber and takes the floor: permit disputes, business grants, a complaint about the tow company. Five minutes each, a bell at four.",
     "It is RP, not a town hall script — come as your character, and the minutes go in the city record."], 4),

  // Leonida Life — careers, housing, the living legal system, faction wars
  p("leonida-life", 1, "news", "Housing: mortgage rates drop to 4.1% on Monday",
    "The central bank's first cut this season. Pre-approvals open at 09:00.",
    ["The player-run central bank voted six to two to cut the mortgage rate from 5.6% to 4.1%, the first move since the spring. Pre-approvals open Monday at 09:00 at city hall; bring two weeks of payslips from your career.",
     "Landlords: the rental cap moves with it. Contracts signed before Monday keep their old rate until renewal."], 1.2),
  p("leonida-life", 2, "event", "Court in session: jury call Thursday",
    "Player judges, real cases. Only whitelisted members sit the bench.",
    ["Thursday's docket: a fraud case from the property office, an appeal against a towing fine, and the first reading of the new business-zoning rule. Jurors are called at 19:30 sharp.",
     "The bench is whitelisted members only; the public gallery is open to any character with a reason to be there."], 3),
  p("leonida-life", 3, "patch", "5.2.0: faction turf now shifts by the hour",
    "Turf is no longer a weekly paint job — it moves as people actually hold it.",
    ["Faction territory now updates every game hour from who is standing on it, not from a Sunday snapshot. A crew that holds a corner all week keeps it; a crew that logs off loses it by degrees.",
     "Also in 5.2.0: the job list gained eight careers, including paramedic and court clerk, and the mortgage paperwork no longer eats the first page."], 9),

  // Ocean Drive Freeroam — cruise nights, car meets, the garage anywhere
  p("ocean-drive", 1, "event", "Friday: the neon strip cruise is back",
    "Meet at the marina, roll out at 20:15. Custom cars welcome, stock tolerated.",
    ["This Friday's route is the old one: marina, the strip, the causeway, back for the sunset. Roll-out is 20:15 sharp and nobody waits for a stock sedan, sorry.",
     "The DJ booth is on the north pier from 19:00. If you are bringing something loud, tell the marshals at the gate."], 0.6),
  p("ocean-drive", 2, "news", "Car meets get a permanent home on the pier",
    "Every Saturday from this week: the north pier, a live DJ, no whitelist.",
    ["The Saturday meets were drifting between parking lots all summer. From this week they have a home: the north pier, a booth, a DJ, and a marshal who will tell you to turn it down exactly once.",
     "Stock cars are fine. What is not fine is bumping the line at the exit."], 5),
  p("ocean-drive", 3, "patch", "1.9.4: the garage-anywhere menu gets a search box",
    "Finally. Also: twelve cars added, three retired.",
    ["The garage menu — all twelve pages of it — now has a search box. Type the name, press enter, the car is behind you. Twelve cars were added and three that nobody drove were retired to make room.",
     "Spawn limits per district stay: four cars in ten minutes. The marshals can still see the counter."], 11),

  // Keys Racing League — ranked series, stewards, telemetry, a season
  p("keys-racing", 1, "event", "Season 3 finale: the decider, tonight",
    "A grid of twenty-four, stewards on, one race to settle the championship.",
    ["It comes down to one race: forty-nine points between the top two, a grid of twenty-four, and a trophy that has never left the Keys. Qualifying is one shot, one lap; the race is thirty.",
     "Stewards are on for the whole session. Track limits are a warning, then a three-second penalty, then a stop-and-go."], 0.2),
  p("keys-racing", 2, "news", "Season 4: prizes, a bigger grid, and a slower kerb",
    "Sign-ups open after the finale. The kerb at the chicane is being lowered.",
    ["Season 4 starts in three weeks. Sign-ups open right after tonight's race, the grid grows from twenty-four to thirty, and the prize fund is real this time — details with the entry list.",
     "The chicane kerb is being lowered. It has ended four races this season; it will not end the next one."], 4),
  p("keys-racing", 3, "patch", "2.1.0: telemetry now exports to the lap archive",
    "Every ranked lap is downloadable, with the steward's notes.",
    ["Telemetry from every ranked session now writes to the lap archive at the end of the race, not the end of the week. You can download any of your own laps, and the stewards' notes come with them.",
     "The archive search also accepts a car name now, which it should have from day one."], 13),

  // Port Gellhorn MilSim — structured ops, attendance, the after-action
  p("port-gellhorn-milsim", 1, "news", "Operation Blue Heron: Saturday 19:00 UTC",
    "A two-phase op out of the port. The attendance sheet is open.",
    ["Blue Heron runs Saturday at 19:00 UTC: a convoy escort to the marsh depot, then a night defence when it goes wrong. Two phases, one life per phase, medics on both.",
     "The attendance sheet is open until Friday midnight. If you sign and do not show, it is the usual strike — three and you wait a cycle."], 1),
  p("port-gellhorn-milsim", 2, "patch", "Modset 4.0.1: a smaller download, a fixed night vision",
    "The modset drops six hundred megabytes; the tube no longer washes out indoors.",
    ["The modset is 1.5 GB this cycle, down from 2.1: the map pack was re-packed and three duplicate terrain files were removed. Night vision no longer washes out when you step indoors, and the radio now keeps its last volume.",
     "Auto-install on join covers the update. Delete your old mods folder if the launcher complains."], 8),
  p("port-gellhorn-milsim", 3, "event", "After-action: Blue Egret — the report and the fixes",
    "What went wrong on the bridge, and the two rule changes that come from it.",
    ["Blue Egret's after-action is posted in full on the forum: the bridge crossing took eleven minutes longer than planned because the lead vehicle lost its radio and nobody called the halt.",
     "Two changes: every vehicle carries a spare long-range antenna, and the halt call now belongs to anyone who sees a problem, not just the element lead."], 15),
  // Ambrosia Deathmatch — rotating arena modes, instant respawns, a ladder
  p("ambrosia-dm", 1, "news", "This week's rotation: gun game, then the shipyard only",
    "Gun game Monday to Wednesday; the shipyard, all modes, until Sunday.",
    ["The rotation this week is short on purpose: gun game takes Monday through Wednesday, then from Thursday every mode moves to the shipyard map, all day, until the ladder resets on Sunday.",
     "The shipyard got its spawn points redone last patch, so give it another chance if you quit it in October."], 0.8),
  p("ambrosia-dm", 2, "patch", "1.3.7: spawn protection now ends when you fire",
    "The two-second shield was being used to walk into rooms. Not any more.",
    ["Spawn protection still gives you two seconds, but it drops the instant you fire instead of lasting the full timer. Walking into a room behind the shield was never the plan.",
     "Also: the killfeed now shows the arena's current mode tag, so a clip can prove what it was."], 7),
  p("ambrosia-dm", 3, "event", "Ladder reset Sunday night — prizes for the top eight",
    "The season ends; the top eight get the banner and the crate.",
    ["The seasonal ladder resets Sunday at 23:59. The top eight keep the season banner on their card and get this season's crate; everyone else keeps their career stats and starts the climb again.",
     "The last thirty minutes always get busy. Expect queues."], 3),

  // Vice Underground Drift — tandem nights, deep tuning, the no-grip policy
  p("vice-drift", 1, "event", "Tandem night moves to the foundry district",
    "Thursday, 21:00. Two runs per driver, chase car on the outside.",
    ["Tandem night moves to the foundry district this Thursday: wider entries, a longer straight between the warehouses, and room for a chase car on the outside line.",
     "Two runs per driver in the first hour, then open pits. No grip tyres on the course — the policy is strict and the marshals can read a sidewall."], 1.5),
  p("vice-drift", 2, "news", "The regulars' build showcase: eight cars, no trash talk",
    "A monthly show of the builds that get driven, not just photographed.",
    ["The showcase is back: eight builds picked by the marshals for being driven hard rather than trailered. This month there is a tow truck with a turbo straight-six and a sedan on steelies that outruns both of the GT wings.",
     "The rule for the comments thread is the rule for the pits: talk about the car, not the person. We have had enough of the other kind."], 12),
  p("vice-drift", 3, "patch", "2.6.3: the no-grip check moves to the launcher side",
    "Tyre checks happen before you load in now, not after your first run.",
    ["The tyre check used to run when you crossed the timing line. Now it runs before you load in, so a build that breaks the no-grip policy is refused at the door with a reason instead of being flagged mid-run.",
     "Forty-one new parts in the tuning catalogue, mostly suspension and old-school wheels."], 20),

  // Grassrivers Survival — PvE, bases, hurricane season, the scavenge economy
  p("grassrivers", 1, "event", "Hurricane weekend: build the shelter before it lands",
    "A category three rolls in Saturday. Bring planks; leave with a base.",
    ["The storm makes landfall Saturday evening and runs through the night. Before it does, the shelter at the ranger station needs walls, a roof and a generator — materials are in the donation chest at the gate.",
     "After it passes: the wetlands get a week of storm damage, new salvage spawns, and the canoe routes close until the water drops."], 1.8),
  p("grassrivers", 2, "patch", "0.9.2: base decay is paused until a week has passed",
    "Decay now starts on the eighth day away, not the second.",
    ["Base decay was punishing people with jobs. From 0.9.2 a base starts decaying on the eighth day without its owner, not the second, and the tool cupboard shows the countdown in days rather than percent.",
     "Crafting got a queue: line up five of the same recipe and walk away."], 10),
  p("grassrivers", 3, "news", "Scavenge economy: the trader buys pelts again",
    "The fur trader is back at the north camp, with a price list.",
    ["The fur trader returns to the north camp after a long absence. Prices are posted on the cabin wall: deer, boar, gator, and the odd condor if you can get one. Pelts only, no meat.",
     "The meat stove at the same camp is a cookfire for anyone — that part never closed."], 25),

  // Kelly County Cops & Robbers — heists against the KCPD, the bounty board
  p("kelly-cnr", 1, "event", "Heist night: the Kelly County vault",
    "Both sides sign up at the courthouse. The bounty board doubles.",
    ["Friday's heist is the big one: the county vault. Robbers sign up at the courthouse by 19:00, the sheriff picks the KCPD roster at 19:30, and the plan is whatever the crew can agree on in between.",
     "The bounty board doubles for the night, and the cells stay open an hour longer for whoever gets caught."], 0.5),
  p("kelly-cnr", 2, "news", "Bounty board: wanted players now show their last known car",
    "A small change to a much-used board.",
    ["The bounty board now lists a wanted player's last known vehicle next to the reward. It is not a tracker — it is what a witness saw — but a pink Buccaneer on a county road is still a pink Buccaneer.",
     "Bounties still expire after seventy-two hours. The board no longer shows expired entries at all."], 9),
  p("kelly-cnr", 3, "patch", "3.3.0: cuffs take three seconds, not one",
    "Getting cuffed is now something you can see coming.",
    ["Cuffing takes three seconds with a progress ring, up from one instant, and breaks if the officer takes a hit. It gives the robber one last decision to make.",
     "Also: the vault door no longer opens through the wall if you stand at the wrong angle. We know who you are."], 16),

  // Mount Kalaga Adventure — trail runs, fish and camp, an owner gone quiet
  p("mount-kalaga", 1, "news", "Still here — a word about October",
    "The owner has been away; the regulars are keeping the lights on.",
    ["A short honest note. The owner has been gone since early October and has not answered messages. In the meantime the trail route markers got fixed and the Friday fish-and-camp is still running because four regulars show up to run it.",
     "If you are waiting on a whitelist application or a plot request, those are stuck until the owner returns. We are sorry. The trails are open."], 30),
  p("mount-kalaga", 2, "event", "Friday: fish and camp at the north lake",
    "The regulars' standing invite. Bring a slow car and bait.",
    ["Every Friday at 21:00 the regulars meet at the north lake: a trail run up, fishing until the box is full, a campfire, and a careful drive down. Any off-roader is welcome, stock or built.",
     "There is no prize and no sign-up. It is just the thing we do."], 34),
  p("mount-kalaga", 3, "news", "Trail markers fixed on the east switchbacks",
    "The missing markers on the east route are back, with reflectors.",
    ["The east switchbacks lost most of their route markers over the summer. They are back, with reflective plates this time, so the night runs no longer end with someone's truck in a creek.",
     "The camping site at the top has firewood in the locker again. Leave it tidier than you found it."], 60),
  // Hafen Nights Customs — de: wöchentliche Auto-Meets am Hafen
  p("hafen-nights", 1, "event", "Samstags-Show am Hafen: diese Woche offen für alle",
    "Cruising, Show-Builds, keine Whitelist. Treffpunkt 20:00 am Hauptkai.",
    ["Am Samstag ist wieder Show am Hafen: Treffpunkt 20:00 am Hauptkai, ab 21:00 Cruising durch die Hafenkurve. Jeder ist willkommen, ganz egal ob Show-Build oder Alltagsauto.",
     "Wer etwas vorführen will, meldet sich vor 20:30 an der Booth. Die Anlage ist diesmal größer."], 2),
  p("hafen-nights", 2, "news", "Crew-Garagen: die Warteliste ist weg",
    "Ab sofort bekommt jede Crew mit drei aktiven Mitgliedern eine Garage.",
    ["Die Warteliste für Crew-Garagen ist abgeschafft. Jede Crew mit mindestens drei aktiven Mitgliedern bekommt auf Antrag eine Garage mit gemeinsamem Lager und einem Dyno-Platz.",
     "Anmeldung über das Crew-Menü im Hafenbüro. Die alte Reihenfolge wird dabei nicht mehr berücksichtigt."], 8),
  p("hafen-nights", 3, "patch", "1.1.0: Der Dyno misst jetzt auch oberhalb von 300",
    "Und der Teilemarkt merkt sich eure Suche.",
    ["Der Dyno brach bisher bei 300 km/h ab. Jetzt misst er bis 400, und die Kurve lässt sich als Bild speichern. Der Teilemarkt merkt sich die letzte Suche und die Sortierung.",
     "Auf der Karte stimmten zwei Zufahrten nicht mit den Toren überein; das ist korrigiert."], 14),

  // Neon Turbo Kart — arcade karting, the Friday rotation, a rough lobby
  p("neon-kart", 1, "news", "Friday rotation: four new tracks, one old one retires",
    "The rotation lands at 18:00; the lobby chat gets a mute button.",
    ["Friday's rotation brings four new tracks — a harbour sprint, a rooftop figure-eight and two we are not spoiling — and retires the car park loop that everyone quit on sight.",
     "The lobby chat gets a mute button this time as well. Use it. We are tired of writing the same apology."], 0.7),
  p("neon-kart", 2, "patch", "1.0.2: rubber-banding is gone from ranked",
    "It was in the code. It is not any more. We are sorry.",
    ["Ranked races had a small catch-up boost for the last three karts. It was meant to keep fields together; in practice it punished clean driving. It is removed from ranked and stays only in casual lobbies, where the room is told.",
     "The standings now say so on the results screen."], 22),
  p("neon-kart", 3, "event", "Weekly league, week six: the standings",
    "Twelve points cover the top five with two weeks to go.",
    ["Week six is in the books and the top five are covered by twelve points with two weeks left. This week's tracks are the harbour sprint and the old figure-eight; races are Tuesday and Thursday at 20:00.",
     "Standings and every heat are on the league page."], 5),

  // Grand Palm Creative — plots, build contests, mentorship
  p("grand-palm", 1, "event", "Build contest: a Vice dream home, deadline Sunday",
    "Plot 12 is the canvas. Visitor voting all next week.",
    ["This month's contest is a Vice dream home on plot twelve: any style, any budget, built in a week. Entries close Sunday at midnight and the plot is frozen until judging.",
     "Visitors vote all next week at the gate board. The winner keeps the plot for the season and picks next month's brief."], 4.5),
  p("grand-palm", 2, "news", "Mentorship: twelve new builders paired this month",
    "And we are looking for six more mentors for the winter.",
    ["Twelve new builders were paired with mentors this month, and four of them have already finished a first build on their own plot. For the winter intake we need six more mentors — a couple of evenings a week, no teaching degree required.",
     "Sign the sheet at the community hall if you can spare the time."], 18),
  p("grand-palm", 3, "patch", "2.0.0: plots get a second floor without a request",
    "And the plot cap rises to four for crew builds.",
    ["Plots now include a second floor by default; the old height request form is gone. The cap rises to four plots per player for crew builds, with the crew named on each.",
     "Forty new props as well, mostly windows and railings, which is what people kept asking for."], 27),

  // Downtown Vice RP — hardcore RP, the player-run government, Season 4
  p("downtown-vice", 1, "event", "Season 4: the docks open on Friday",
    "A new district, new plots. Applications for the docks close at midnight.",
    ["Season 4 opens Friday with the docks: a new district of warehouses, container plots and a fish market that actually buys fish. Forty dockside jobs go live with it.",
     "Applications for the new plots close Thursday at midnight; the list is posted Friday morning outside city hall."], 2.5),
  p("downtown-vice", 2, "news", "Elections: candidate filing opens next week",
    "The player-run government changes hands in a month. Run, or vote.",
    ["Candidate filing for the city government opens Monday and runs for ten days. Any character with thirty days in the city can file for council; mayor needs a council term behind them.",
     "Debates are in character on the courthouse steps. The press faction moderates, as last season."], 7),
  p("downtown-vice", 3, "patch", "7.1.3: a player kill leaves a two-week mark, not a life sentence",
    "Hardcore stays hardcore; the paperwork gets shorter.",
    ["Character kills now leave a two-week entry on the record of the killer rather than a permanent one. The death is still final for the victim — that is the server — but a player killer is no longer marked for life by a single night.",
     "Also: death certificates print at the hospital, and the eighty-job list gained court clerk and dockhand."], 17),

  // Hamlet Trucking Sim — long-haul contracts, companies, convoy nights
  p("hamlet-trucking", 1, "event", "Convoy night: the coast run, Thursday 20:00",
    "Forty rigs last week. Bring a CB and patience.",
    ["Thursday's convoy is the coast run: depot to the port, the long way, with the overtaking rule relaxed for the night. Meet at the depot for 19:45 for a 20:00 roll.",
     "Forty trucks made it last week and nobody ended up in a ditch, which is a record. Company banners welcome on the trailers."], 1.1),
  p("hamlet-trucking", 2, "news", "Companies: the fleet page shows maintenance now",
    "A company's trucks, their condition, who is driving what.",
    ["Company owners get a fleet page: every truck, its condition, the last driver and the next service. No more finding out that the wheel came off on the highway.",
     "Drivers can see the same page for the trucks they are allowed to take. Maintenance costs come off the company account as before."], 14),
  p("hamlet-trucking", 3, "patch", "1.4.9: trailers stop sliding on dry roads",
    "The physics fix, plus a toll road that charges the right truck.",
    ["Trailers no longer slide as if on ice at low speed on dry tarmac; wet roads still do, as they should. The toll road on the north route was charging the wrong account — it now bills the company whose trailer it is.",
     "The job board also shows the distance to the second drop-off for multi-stop contracts."], 21),
  // Leonida Fight Club — pt-br: lutas ranqueadas, sem arma e sem desculpa
  p("fight-club", 1, "news", "Ranking da semana: duas vagas na classe média",
    "O top 8 da classe média está com duas vagas abertas até domingo.",
    ["Dois lutadores da classe média subiram de categoria e deixaram vagas no top 8. Para disputar, são precisas pelo menos cinco lutas registradas e um desafio marcado até domingo na academia.",
     "As lutas vale-vaga acontecem na terça, a partir das 21:00, no ringue de baixo. Luta livre é bem-vinda, como sempre."], 1.3),
  p("fight-club", 2, "event", "Noite de desafios abertos: quinta, todas as categorias",
    "Sem ranking em jogo. Quem quiser entrar, coloca o nome na lista.",
    ["Quinta é noite de desafios abertos: sem pontos, sem ranking, só luta. A lista abre às 20:00 no ringue principal e as categorias são montadas na hora, por peso.",
     "Leve o seu material de treino. As regras continuam as mesmas: sem arma, sem desculpa."], 3.4),
  p("fight-club", 3, "patch", "2.2.1: o placar agora mostra o que contou",
    "Cada golpe pontuado aparece no replay, com o motivo.",
    ["O placar mostrava só o total. Agora o replay mostra cada golpe que pontuou e por quê: limpo, contra-ataque ou derrubada. Dá para revisar a luta inteira depois.",
     "Corrigimos também a contagem de tempo no clinche, que passava do limite em lutas de cinco rounds."], 12),

  // Crosstown Boulevard Battles — pt-br: guerras de clã na avenida
  p("crosstown", 1, "news", "Sobre o ladder ranqueado: o que vamos fazer",
    "O reset quebrou a confiança. Aqui está o plano para consertar.",
    ["O reset do ladder apagou duas temporadas de pontos de uma hora para outra. Erro nosso. Os pontos antigos já foram restaurados a partir do backup, e a tabela de hoje é a tabela de antes do reset.",
     "O ladder volta na segunda, com regras claras postadas no fórum: quando reseta, o que conta e quem auditou. Sem surpresa desta vez."], 0.9),
  p("crosstown", 2, "event", "Guerra de bairro no fim de semana: Norte contra Sul",
    "Os clãs escolhem os cantos. Cinco contra cinco, melhor de nove.",
    ["Sábado tem guerra de bairro: os clãs do Norte contra os do Sul, melhor de nove, cinco de cada lado. O mapa é a avenida inteira e cada clã escolhe três cantos de largada até sexta.",
     "A lista de jogadores fica no posto de gasolina. Vaga reservada só com clã confirmado."], 6),
  p("crosstown", 3, "patch", "4.4.2: o respawn não deixa mais você nascer na frente da mira",
    "E o placar do time não congela mais no fim da rodada.",
    ["O ponto de renascimento agora escolhe o lugar mais longe do último atirador a te matar, dentro do seu lado do mapa. Acabou nascer de costas para o time inimigo.",
     "O placar do time congelava na última rodada; foi corrigido, e o resultado aparece certo na tela final."], 19),

  // Vice Shores Freeroam — es: freeroam con eventos nocturnos
  p("vice-shores", 1, "event", "Carreras ilegales esta noche: el malecón, 23:00",
    "Sin inscripción. La salida se anuncia por radio a las 22:45.",
    ["Esta noche hay carreras por el malecón a partir de las 23:00. No hay inscripción: la salida se anuncia por la radio del servidor a las 22:45 y el recorrido no se repite.",
     "La policía del servidor no participa, pero los del semáforo no esperan a nadie. Trae un coche que frene."], 0.3),
  p("vice-shores", 2, "news", "Quedada de barcos y aviones: domingo en la marina",
    "Un paseo tranquilo hasta las islas. Todo el mundo invitado.",
    ["El domingo quedamos en la marina con barcos y aviones para un paseo hasta las islas y vuelta. Salimos a las 19:00 y volvemos cuando se acabe la cerveza.",
     "No hace falta tener vehículo: siempre sobra un asiento en algún yate. La gente nueva es bienvenida, como siempre."], 7.2),
  p("vice-shores", 3, "patch", "1.2.0: las fiestas de la playa ya no se caen a medianoche",
    "El sonido del escenario ya no se corta y el bar sirve más rápido.",
    ["Las fiestas de la playa se caían justo a medianoche porque el escenario perdía la fuente de sonido. Arreglado. El bar de la playa también atiende más rápido: tres pedidos a la vez en vez de uno.",
     "El muelle nuevo, al norte, tiene combustible para lanchas y avionetas."], 28),

  // Rockridge Roleplay — es: RP semi-serio de bandas, policía y prensa
  p("rockridge", 1, "patch", "3.0.4: el reinicio de la economía, en detalle",
    "Qué se conserva, qué se pierde y qué pasa con tu negocio. Léelo antes de entrar.",
    ["El reinicio de la economía llega con esta versión. Se conservan las casas y los vehículos comprados; se reinician el efectivo por encima de cincuenta mil y los negocios que llevan un mes cerrados. Nada más se toca.",
     "Si tu negocio se vio afectado por error, abre un hilo en el foro antes del domingo y lo revisamos caso por caso."], 2.2),
  p("rockridge", 2, "news", "La prensa de Rockridge busca reporteros",
    "Tres plazas para el periódico de la ciudad. Se escribe en personaje.",
    ["El periódico de la ciudad abre tres plazas de reportero. Se escribe en personaje, con fuente y firma, y el periódico sale dos veces por semana en el tablón del ayuntamiento.",
     "Interesados: una nota al despacho de redacción, en el centro. No hace falta experiencia; sí puntualidad."], 5.5),
  p("rockridge", 3, "event", "Juicio en el juzgado: el caso de la banda del puerto",
    "Jurado popular el viernes a las 21:00. El público puede entrar.",
    ["El viernes a las 21:00 se juzga en el juzgado de Rockridge el caso de la banda del puerto: seis imputados, dos jueces jugador y un jurado de ocho ciudadanos sorteados entre los inscritos.",
     "La galería está abierta a cualquier personaje. La prensa tiene dos asientos reservados."], 9.5),

  // HD Universe Racing — fr: circuits classiques et rencontres hebdomadaires
  p("hd-universe", 1, "news", "Rencontre hebdomadaire : les classiques de Leonida",
    "Mercredi 21:00, trois courses, qualification en un tour.",
    ["Mercredi à 21:00, trois courses sur les classiques de Leonida : le circuit du port, la boucle du centre-ville et le tracé de nuit. Qualification en un tour, départ sur la grille.",
     "Inscriptions au tableau du club jusqu'à 20:30. Les nouveaux pilotes sont les bienvenus, et le classement repart à zéro pour eux."], 1.7),
  p("hd-universe", 2, "patch", "2.8.0 : le modset passe en HD complet",
    "Téléchargement plus long, circuits plus nets.",
    ["Le modset passe en HD complet : textures des circuits, barrières et stands refaits. Le téléchargement est plus long d'un tiers, une seule fois.",
     "Les temps de secteur s'affichent désormais sur l'écran de qualification, ce qui manquait depuis le début."], 11),
  p("hd-universe", 3, "event", "Endurance : les deux heures de Port Gellhorn",
    "Des équipages de deux, relais libre, dimanche après-midi.",
    ["Dimanche, une course d'endurance de deux heures à Port Gellhorn, par équipages de deux avec relais libre. Ravitaillement et changement de pilote au stand ; pénalité si l'un des deux roule plus d'une heure.",
     "Les équipages s'inscrivent sur le forum jusqu'à samedi soir. Il reste huit places."], 24),
];
