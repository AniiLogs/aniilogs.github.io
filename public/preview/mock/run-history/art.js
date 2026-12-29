// The pictures the site serves already (/api/sim-art, the same as the boards use). None is in this folder.
const ART_ID = { Luminelle: 10143, Minespine: 10285, Sugartini: 10594, Blazen: 10222, Rookey: 10027, Geoclaw: 10163, Sherro: 10194, Scorchhowl: 10053, Stellarys: 10012, Celestis: 10011, Emberpup: 10051 };
const ART = { head: n => `/api/sim-art/head/${ART_ID[n]}.webp`, body: n => `/api/sim-art/card/${ART_ID[n]}.webp`, back: n => `/api/sim-art/backdrop/bg-${n}.webp` };
