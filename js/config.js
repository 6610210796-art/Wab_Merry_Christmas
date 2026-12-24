/* Executive greeting cards served from the same origin in assets/img/cards/. */
window.APP_CONFIG = {
  CARDS: [
    "card-01.png",
    "card-02.png",
    "card-03.png",
    "card-04.png",
    "card-05.png",
    "card-06.png",
    "card-07.png",
    "card-08.png",
    "card-09.png",
    "card-10.png",
    "card-11.png",
    "card-12.png",
    "card-13.png",
    "card-14.png"
  ],
  HELPERS: [
    "Dog 1.png",
    "Dog 3.png",
    "Dog 4.png",
    "Dog 5.png",
    "Dog 6.png",
    "Dog 7.png",
    "Dog 8.png",
    "Dog 2 Secret.png"
  ],
  PEEKER_ENABLED: true,
  PEEKER_IN_SAVED_IMAGE: true,
  /* The 2-track Christmas playlist, played in order and looped at the
     playlist level (1 -> 2 -> 1 -> ...): Jingle Bell Rock first, then
     Last Christmas. Drop licensed recordings at these paths in
     assets/audio; a missing/unplayable file is skipped to the next track. */
  PLAYLIST: [
    "assets/audio/jingle-bell-rock.mp3",
    "assets/audio/last-christmas.mp3"
  ],
  GIFT_POSITIONS: [
    { x: 8, y: 18, anchor: "top" }, { x: 22, y: 22, anchor: "top" },
    { x: 36, y: 20, anchor: "top" }, { x: 64, y: 18, anchor: "top" },
    { x: 78, y: 22, anchor: "top" }, { x: 92, y: 20, anchor: "top" },
    { x: 4, y: 15, anchor: "balcony" }, { x: 9, y: 48, anchor: "balcony" },
    { x: 94, y: 15, anchor: "balcony" }, { x: 90, y: 48, anchor: "balcony" },
    { x: 17, y: 56, anchor: "shelf" }, { x: 27, y: 56, anchor: "shelf" },
    { x: 73, y: 56, anchor: "shelf" }, { x: 83, y: 56, anchor: "shelf" },
    { x: 9, y: 89, anchor: "ground" }, { x: 19, y: 92, anchor: "ground" },
    { x: 43, y: 91, anchor: "ground" }, { x: 56, y: 91, anchor: "ground" },
    { x: 80, y: 91, anchor: "ground" }, { x: 90, y: 89, anchor: "ground" }
  ],
  BOX_STYLES: [
    { body: "#c51e35", ribbon: "#f7d363", lid: "#e52b43" },
    { body: "#2450a0", ribbon: "#f4f3e8", lid: "#3764bd" },
    { body: "#168064", ribbon: "#f4d45b", lid: "#1da07b" },
    { body: "#773ca2", ribbon: "#f4d75b", lid: "#9151bd" },
    { body: "#e4a927", ribbon: "#fff0bc", lid: "#f2c345" },
    { body: "#e98ca5", ribbon: "#fff4df", lid: "#f6a8bb" },
    { body: "#d75232", ribbon: "#fff0ce", lid: "#ed6743" },
    { body: "#1d7950", ribbon: "#e9c749", lid: "#299566" }
  ],
  /* Realistic gold fireworks (tunable, performance-first): one small
     rocket at a time every ~3s (about 1 in 4 volleys is a pair 0.4s
     apart), max 2 on screen, burst radius 70-120px (45-80px mobile),
     rendered at half resolution. Counts are kept lean for 60fps. */
  FIREWORKS: {
    volleyIntervalMs: [2500, 3500],
    mobileVolleyIntervalMs: [3000, 4000],
    doubleLaunchChance: 0.25,
    doubleLaunchGapMs: 400,
    maxRocketsOnScreen: 2,
    burstRadiusPx: [70, 120],
    mobileBurstRadiusPx: [45, 80],
    chrysanthemumStreaks: [35, 50],
    glitterBallSparks: [45, 70],
    streakFriction: [0.95, 0.97],
    glitterFriction: [0.94, 0.96],
    streakGravity: [0.03, 0.05],
    glitterGravity: [0.015, 0.03],
    renderScale: 0.5,
    maxSparks: 160,
    palette: ["#ffd36b", "#ff9d3c", "#ffe9b0", "#c98a2b"]
  },
  DOWNLOAD_FILENAME: "christmas-card-2027.png",
  CARD_DIRECTORY: "assets/img/cards/",
  HELPER_DIRECTORY: "assets/img/helpers/",
  /* Main lobby photo (user-supplied 0c98d21d.png) converted to webp and
     stored at this path; shown cover/center on Scene 1 and blurred/dimmed
     behind Scenes 2-3. */
  LOBBY_BACKGROUND: "assets/img/bg-lobby.webp",
  GREEN_BACKGROUND: "assets/img/bg-green.webp"
};
